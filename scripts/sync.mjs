// Pulls your pull requests and issues from GitHub into data/activity.json,
// plus public metadata (description, languages) for the repositories you contributed to
// in data/repos.json. Everything comes from the GitHub API; nothing is typed in by hand.
// Needs the GitHub CLI (`gh`), logged in. Run: npm run sync
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const config = JSON.parse(readFileSync("site.config.json", "utf8"));
const user = config.user;

function gh(args) {
  const out = execFileSync("gh", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(out);
}

const PR_FIELDS = "repository,number,title,url,createdAt,closedAt,isDraft";
const searchPrs = (...extra) => gh(["search", "prs", "--author", user, "--limit", "1000", "--json", PR_FIELDS, ...extra]);

// merged: closed and merged. open: still open. closed: closed without being merged.
const mergedRaw = searchPrs("--merged");
const openRaw = searchPrs("--state", "open");
const closedRaw = searchPrs("--state", "closed");
const mergedUrls = new Set(mergedRaw.map((p) => p.url));

// GitHub's search index can lag and list a merged PR as merely "closed" (it did for CurvineIO/curvine#1776).
// So every closed PR is checked once against the pull-request API, which is the source of truth for merged_at.
const mergedAtOf = {};
for (const p of closedRaw.filter((p) => !mergedUrls.has(p.url))) {
  try {
    const at = gh(["api", `repos/${p.repository.nameWithOwner}/pulls/${p.number}`, "--jq", "{m: .merged_at}"]).m;
    if (at) { mergedAtOf[p.url] = at; mergedUrls.add(p.url); }
  } catch (e) { console.warn(`Could not verify ${p.url}: ${e.message.split("\n")[0]}`); }
}

const toItem = (p, status, date) => ({
  type: "pr", status, repo: p.repository.nameWithOwner, number: p.number,
  title: p.title, url: p.url, date, draft: Boolean(p.isDraft),
});

const items = [
  ...mergedRaw.map((p) => toItem(p, "merged", p.closedAt)),
  ...openRaw.map((p) => toItem(p, "open", p.createdAt)),
  ...closedRaw.filter((p) => mergedAtOf[p.url]).map((p) => toItem(p, "merged", mergedAtOf[p.url])),
  ...closedRaw.filter((p) => !mergedUrls.has(p.url)).map((p) => toItem(p, "closed", p.closedAt)),
];

const issuesRaw = gh([
  "search", "issues", "--author", user, "--limit", "1000",
  "--json", "repository,number,title,url,state,createdAt,closedAt",
]);
for (const i of issuesRaw) {
  items.push({
    type: "issue", status: i.state === "open" ? "open" : "closed", repo: i.repository.nameWithOwner,
    number: i.number, title: i.title, url: i.url,
    date: i.state === "open" ? i.createdAt : i.closedAt || i.createdAt, draft: false,
  });
}

// Repository metadata for repositories that are not yours or your teammates' (the personal owners).
const personal = new Set(config.personalOwners);
const repos = {};
for (const repo of [...new Set(items.map((i) => i.repo))].filter((r) => !personal.has(r.split("/")[0]))) {
  try {
    const meta = gh(["api", `repos/${repo}`]);
    const langs = gh(["api", `repos/${repo}/languages`]);
    const total = Object.values(langs).reduce((a, b) => a + b, 0) || 1;
    repos[repo] = {
      url: meta.html_url,
      description: meta.description || "",
      language: meta.language || "",
      languages: Object.entries(langs).sort((a, b) => b[1] - a[1]).slice(0, 4)
        .map(([name, bytes]) => ({ name, share: Math.round((bytes / total) * 100) })),
      topics: meta.topics || [],
    };
  } catch (e) {
    console.warn(`Could not read metadata for ${repo}: ${e.message.split("\n")[0]}`);
  }
}

/* ---- your own (non-fork) public repositories, ranked so the site can show the most worthy ones ---- */
function ghText(args) {
  return execFileSync("gh", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
}
function commitCount(repo) {
  try {
    const out = ghText(["api", "-i", `repos/${repo}/commits?per_page=1`]);
    const last = out.match(/^link:.*[?&]page=(\d+)>; rel="last"/im);
    return last ? Number(last[1]) : 1;
  } catch { return 0; }
}
// first real paragraph of a README (or its front-matter short_description), as plain text
function readmeSummary(md) {
  const fm = md.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  let short = fm && fm[1].match(/^short_description:\s*(.+)$/m)?.[1]?.replace(/^["']|["']$/g, "").trim();
  const noFm = md.replace(/^---[\s\S]*?---\s*/, "");
  const h1 = noFm.match(/^#\s+(.+)$/m)?.[1] || "";
  const title = h1.replace(/[^\p{L}\p{N}\s:\u2014\-'.&]/gu, "").split(/\s+[\u2014-]\s+|:\s/)[0].trim();
  const body = noFm.replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, "").replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/<[^>]+>/g, " ");
  const paras = body.split(/\r?\n\s*\r?\n/).map((p) => p.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_`]/g, "").replace(/\s+/g, " ").trim());
  const good = paras.find((p) => p.length > 50 && !/^[#>|\-\d]/.test(p) && !/^(this is a|first, run|welcome to)/i.test(p));
  let text = good || short || "";
  text = text.replace(/\s+(See|Read|Refer to)\s+\S.*$/, ""); // "See CLAUDE.md for ..." is a pointer, not a description
  if (text.length > 210) { const cut = text.slice(0, 210); text = cut.slice(0, Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(", "), 120)).replace(/[,.\s]+$/, "") + "."; }
  return { summary: text, short: short || "", title: title.length > 1 && title.length <= 32 ? title : "" };
}
const TEMPLATE_README = /create-next-app|Welcome to your Lovable project/i;
const own = gh(["repo", "list", user, "--source", "--no-archived", "--visibility", "public", "--limit", "200",
  "--json", "name,description,url,homepageUrl,stargazerCount,primaryLanguage,pushedAt,createdAt,diskUsage"]);
const projects = [];
for (const r of own) {
  if (r.name === user || r.name === `${user}.github.io`) continue;
  const full = `${user}/${r.name}`;
  let readme = "";
  try { readme = Buffer.from(ghText(["api", `repos/${full}/readme`, "--jq", ".content"]).trim(), "base64").toString("utf8"); } catch {}
  const { summary, short, title } = readmeSummary(readme);
  const commits = commitCount(full);
  let languages = [];
  try {
    const langs = gh(["api", `repos/${full}/languages`]);
    const total = Object.values(langs).reduce((a, b) => a + b, 0) || 1;
    languages = Object.entries(langs).sort((a, b) => b[1] - a[1]).map(([name, bytes]) => ({ name, share: Math.round((bytes / total) * 100) })).filter((l) => l.share >= 4).slice(0, 4);
  } catch {}
  const eligible = readme.length >= 300 && !TEMPLATE_README.test(readme.slice(0, 600)) && commits >= 3;
  const daysSincePush = (Date.now() - new Date(r.pushedAt).getTime()) / 864e5;
  // transparent ranking: effort (commits, size), a live demo, stars, a real README, recent activity
  const score = Math.round((Math.log2(1 + commits) * 2 + Math.log2(1 + r.diskUsage / 100) + (r.homepageUrl ? 2 : 0)
    + r.stargazerCount * 2 + (readme.length > 1500 ? 1.5 : 0) + (daysSincePush < 120 ? 1 : 0)) * 10) / 10;
  projects.push({
    name: r.name, title: title || r.name, url: r.url, homepage: r.homepageUrl || "", stars: r.stargazerCount, commits,
    description: r.description || short || summary, language: r.primaryLanguage?.name || "", languages,
    pushedAt: r.pushedAt, createdAt: r.createdAt, sizeKb: r.diskUsage, readmeChars: readme.length, eligible, score,
  });
}
projects.sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.score - a.score);

mkdirSync("data", { recursive: true });
writeFileSync("data/projects.json", JSON.stringify(projects, null, 2));
writeFileSync("data/activity.json", JSON.stringify({ user, fetched: new Date().toISOString(), items }, null, 2));
writeFileSync("data/repos.json", JSON.stringify(repos, null, 2));

const c = (t, s) => items.filter((i) => i.type === t && i.status === s).length;
console.log(`Saved ${items.length} items: PRs merged ${c("pr", "merged")}, open ${c("pr", "open")}, closed ${c("pr", "closed")}; issues open ${c("issue", "open")}, closed ${c("issue", "closed")}. Metadata for ${Object.keys(repos).length} repos.`);
