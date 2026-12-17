// Builds the static site into dist/. Run: npm run build
//
// Structure of this file:
//   1. data layer      load GitHub data + content, derive groups and the single `stats` object
//   2. components      small render functions (card, row, filter bar, article card, ...)
//   3. pages           home (one scrolling page), project pages, article pages, redirects
import { readFileSync, writeFileSync, mkdirSync, existsSync, cpSync, rmSync, readdirSync } from "node:fs";
import { marked } from "marked";

/* ------------------------------------------------------------------ 1. data layer */

const config = JSON.parse(readFileSync("site.config.json", "utf8"));
const readJson = (p, fallback) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : fallback);
const activity = readJson("data/activity.json", { items: [], fetched: null });
const repoMeta = readJson("data/repos.json", {});
const items = activity.items;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ownerOf = (repo) => repo.split("/")[0];
const fmtDate = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const slug = (s) => s.toLowerCase();
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

// External links open in a new tab; markdown links get the same treatment.
marked.use({
  renderer: {
    link({ href, title, tokens }) {
      const text = this.parser.parseInline(tokens);
      const external = /^https?:/.test(href);
      return `<a href="${esc(href)}"${title ? ` title="${esc(title)}"` : ""}${external ? ' target="_blank" rel="noopener noreferrer"' : ""}>${text}</a>`;
    },
  },
});

// "key: value" front matter between --- lines
function readMarkdown(path) {
  if (!existsSync(path)) return { meta: {}, body: "" };
  const raw = readFileSync(path, "utf8");
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: raw };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { meta, body: m[2] };
}

// group everything by repository owner
const owners = new Map();
const bucket = (owner) => {
  if (!owners.has(owner)) owners.set(owner, { owner, items: [] });
  return owners.get(owner);
};
for (const it of items) bucket(ownerOf(it.repo)).items.push(it);
for (const f of config.featured) bucket(f);

const isPersonal = (o) => config.personalOwners.includes(o);
const mergedPrs = (o) => o.items.filter((i) => i.type === "pr" && i.status === "merged");
const issuesOf = (o) => o.items.filter((i) => i.type === "issue");

// "Projects" = featured orgs, plus any other open-source org where a PR of mine was merged.
const projects = [...owners.values()]
  .filter((o) => !isPersonal(o.owner) && (mergedPrs(o).length > 0 || config.featured.includes(o.owner)))
  .sort((a, b) => {
    const ia = config.featured.indexOf(a.owner), ib = config.featured.indexOf(b.owner);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    return mergedPrs(b).length - mergedPrs(a).length;
  });
const projectOwners = new Set(projects.map((p) => p.owner));
const orgName = (o) => config.orgs[o]?.name || o;
const contactLinks = () => [
  [config.github, "GitHub"], [config.linkedin, "LinkedIn"], [config.email && `mailto:${config.email}`, config.email],
].filter(([u]) => u).map(([u, t]) => `<a href="${esc(u)}"${u.startsWith("mailto:") ? "" : ' target="_blank" rel="noopener noreferrer"'}>${esc(t)}</a>`).join(" &middot; ");

// Descriptions come from GitHub; drop community-invite links (Discord) that make no sense on a portfolio card.
const cleanDescription = (d) => String(d || "").replace(/[,;.]?\s*(?:join (?:the|our) community\s*)?https?:\/\/(?:discord\.gg|discord\.com\/invite)\/\S+/gi, "").trim();

// The ONE place the headline numbers come from. The hero, the contributions header and the
// project cards all read from this object; nothing else counts things.
const stats = {
  mergedPrs: projects.reduce((n, p) => n + mergedPrs(p).length, 0),
  projects: projects.length,
  issues: projects.reduce((n, p) => n + issuesOf(p).length, 0),
  tracked: items.length,
};

// writing content
const writeupState = (owner) => {
  const { meta, body } = readMarkdown(`content/orgs/${owner}.md`);
  if (!body.trim()) return "none";
  return meta.draft === "true" ? "draft" : "ready";
};
// Only a finished write-up gets a label; empty or draft ones are simply not announced on the cards.
const stateLabel = { ready: "write-up available" };

const articles = existsSync("content/articles")
  ? readdirSync("content/articles").filter((f) => f.endsWith(".md")).map((f) => {
      const { meta, body } = readMarkdown(`content/articles/${f}`);
      const words = body.replace(/```[\s\S]*?```/g, "").split(/\s+/).filter(Boolean).length;
      return { slug: f.replace(/\.md$/, ""), meta, body, external: meta.url || "", minutes: Number(meta.minutes) || Math.max(1, Math.round(words / 200)) };
    }).sort((a, b) => (b.meta.date || "").localeCompare(a.meta.date || ""))
  : [];

// Selected Work: your own repositories, as ranked by `npm run sync` (see site.config.json "projects")
const ownAll = readJson("data/projects.json", []);
const pcfg = config.projects || {};
const ownPicked = (pcfg.pin?.length
  ? pcfg.pin.map((n) => ownAll.find((p) => p.name === n)).filter(Boolean)
  : ownAll.filter((p) => p.eligible && !(pcfg.hide || []).includes(p.name)).slice(0, pcfg.count || 6)
).map((p) => ({ ...p, ...(pcfg.overrides?.[p.name] || {}) }));

// language/stack, description and links for a project, taken only from GitHub metadata
function projectInfo(p) {
  const counts = new Map();
  for (const it of p.items) counts.set(it.repo, (counts.get(it.repo) || 0) + (it.status === "merged" ? 10 : 1));
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([r]) => r).filter((r) => repoMeta[r]);
  const main = ranked[0];
  const stack = [];
  const seen = new Set();
  for (const r of ranked) {
    const langs = repoMeta[r].languages.filter((l) => l.share >= 5);
    for (const l of (r === main ? langs : langs.slice(0, 1))) if (!seen.has(l.name)) { seen.add(l.name); stack.push(l); }
  }
  return {
    main, stack: stack.slice(0, 4),
    description: main ? cleanDescription(repoMeta[main].description) : "",
    repoUrl: main ? repoMeta[main].url : `https://github.com/${p.owner}`,
    prsUrl: `https://github.com/pulls?q=${encodeURIComponent(`is:pr author:${config.user} org:${p.owner}`)}`,
  };
}

/* ------------------------------------------------------------------ 2. components */

const NAV = [["top", "Home", ""], ["projects", "Projects", "#projects"], ["contributions", "Contributions", "#contributions"], ["writing", "Writing", "#writing"], ["about", "About", "#about"]];

// `active` is set server-side for sub pages; on the home page the script moves it while scrolling.
function shell({ title, depth, body, active = "", mermaid = false, description = "", reading = false }) {
  const root = depth ? "../.." : ".";
  const nav = NAV.map(([key, label, hash]) =>
    `<a href="${root}/index.html${hash}" data-spy="${key}"${active === key ? ' aria-current="true"' : ""}>${label}</a>`).join("") +
    `<a href="${esc(config.github)}" target="_blank" rel="noopener noreferrer">GitHub</a>`;
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description || config.tagline)}">
<script>document.documentElement.className = "js";</script>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600&display=swap">
<link rel="stylesheet" href="${root}/style.css">
</head><body${reading ? ' data-reading="article"' : ""} id="top">
<a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap bar">
  <a class="brand" href="${root}/index.html"><span class="mark">IP</span>${esc(config.title)}</a>
  <button class="menu" aria-label="Menu" aria-expanded="false" aria-controls="nav"><span></span><span></span></button>
  <nav id="nav" aria-label="Main">${nav}</nav>
</div>
<div class="pstrip" aria-hidden="true"><div class="wrap pin"><div class="track"><div class="progress"></div></div></div></div></header>
<main id="main" class="wrap">${body}</main>
<footer class="wrap foot"><span>Contribution data from the GitHub API${activity.fetched ? `, fetched ${fmtDate(activity.fetched)}` : ""}.<span id="live-status"></span></span><span>${contactLinks()}</span></footer>
<script src="${root}/site.js" defer></script>
${mermaid ? `<script type="module">import mermaid from "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs";
document.querySelectorAll("pre > code.language-mermaid").forEach((c) => { const d = document.createElement("div"); d.className = "mermaid"; d.textContent = c.textContent; c.parentElement.replaceWith(d); });
mermaid.initialize({ startOnLoad: false, theme: "neutral" }); await mermaid.run();</script>` : ""}
</body></html>`;
}

// Status tag. Merged = filled, open = outlined with a dot, closed = dashed and muted.
// Each tag is text as well as style, so it never relies on colour or fill alone.
const TAG_TEXT = { merged: "merged", open: "open", closed: "closed" };
function statusTag(it) {
  const kind = it.type === "pr" ? "PR" : "Issue";
  const label = it.type === "pr" && it.draft && it.status === "open" ? "draft" : TAG_TEXT[it.status];
  return `<span class="tag ${it.status}"><b>${kind}</b> ${label}</span>`;
}
const dateTitle = (it) => `${{ merged: "Merged", open: "Opened", closed: "Closed" }[it.status]} ${fmtDate(it.date)}`;

// one contribution row (used in the contributions list, and on project pages)
function row(it, { filterable = false } = {}) {
  const kind = it.type === "issue" ? "issue" : it.status; // merged | open | closed | issue
  const o = ownerOf(it.repo);
  const attrs = filterable
    ? ` data-owner="${esc(o)}" data-scope="${isPersonal(o) ? "personal" : "oss"}" data-kind="${kind}" data-status="${it.status}" data-text="${esc((it.repo + " " + it.title).toLowerCase())}"`
    : "";
  const what = it.type === "pr" ? "Pull request" : "Issue";
  const label = it.type === "pr" && it.draft && it.status === "open" ? "draft" : it.status;
  const date = new Date(it.date).toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric", timeZone: "UTC" });
  return `<li class="row"${attrs}><a class="rlink noext" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer" aria-label="${what} ${it.number}, ${label}: ${esc(it.title)}. Opens on GitHub.">
<span class="rrepo">${esc(it.repo).replace(/([/-])/g, "$1<wbr>")}</span>
<span class="rnum">${it.type === "pr" ? ICON_PR : ICON_ISSUE}#${it.number}</span>
<span class="rt"><span class="rtitle">${esc(it.title)}</span><small>${what} &middot; ${esc(dateTitle(it))}</small></span>
<span class="rtype"><span class="badge ${it.status}">${STATUS_ICON[it.status]}${label}</span></span>
<time class="rdate" datetime="${esc(it.date)}">${date}</time>
<span class="rext" aria-hidden="true">${ICON_EXT}</span></a></li>`;
}
const svg = (inner, s = 16) => `<svg viewBox="0 0 16 16" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const ICON_PR = svg('<circle cx="4" cy="3.5" r="1.7"/><circle cx="4" cy="12.5" r="1.7"/><circle cx="12" cy="12.5" r="1.7"/><path d="M4 5.2v5.6M12 10.8V6.5a2 2 0 0 0-2-2H8.2"/><path d="M9.6 3 8 4.5 9.6 6"/>');
const ICON_ISSUE = svg('<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r=".8" fill="currentColor"/>');
const ICON_EXT = svg('<path d="M9 2.5h4.5V7M13.5 2.5 7.5 8.5M12 9.5v3a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3"/>', 18);
const ICON_GH = `<svg viewBox="0 0 16 16" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>`;
const STATUS_ICON = {
  merged: svg('<path d="m3.5 8.5 3 3 6-7"/>', 14),
  open: svg('<circle cx="8" cy="8" r="4.2"/>', 14),
  closed: svg('<path d="m4 4 8 8M12 4l-8 8"/>', 14),
};
const byDateDesc = (a, b) => b.date.localeCompare(a.date);

// A line on the card for chosen items (numbers in site.config.json). Status words come from the data, so they
// cannot go stale; the "whileOpen" note is only shown while every listed item is still open.
function highlightLine(p, h) {
  const found = h.numbers.map((n) => p.items.find((i) => i.number === n)).filter(Boolean);
  if (!found.length) return "";
  const part = (i) => `<a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${i.type === "pr" ? "PR" : "issue"} #${i.number}</a> (${i.status})`;
  const allOpen = found.every((i) => i.status === "open");
  return `<p class="hl">${found.map(part).join(" and ")}: ${esc(h.note)}${allOpen && h.whileOpen ? " " + esc(h.whileOpen) : ""}</p>`;
}

// project card: the whole card is one link (stretched title link); the reveal panel's own links sit above it
function projectCard(p, i) {
  const info = projectInfo(p), cfg = config.orgs[p.owner] || {}, st = writeupState(p.owner);
  const stack = info.stack.map((l) => `<li>${esc(l.name)} <i>${l.share}%</i></li>`).join("");
  const mp = mergedPrs(p).length, is = issuesOf(p).length;
  const hl = cfg.highlight && highlightLine(p, cfg.highlight);
  const hlLinks = (cfg.highlight ? cfg.highlight.numbers.map((n) => p.items.find((i) => i.number === n)).filter(Boolean) : [])
    .map((i) => `<a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${i.type === "pr" ? "PR" : "Issue"} #${i.number}</a>`).join("");
  const extra = hlLinks + (cfg.links || []).map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a>`).join("");
  return `<article class="card reveal" data-owner="${esc(p.owner)}" style="--d:${i * 70}ms">
<span class="num">${String(i + 1).padStart(2, "0")}</span>
<h3><a class="card-link" href="./orgs/${slug(p.owner)}/index.html">${esc(orgName(p.owner))}</a></h3>
<p>${esc(cfg.blurb || "")}</p>
<p class="meta"><span class="mcount"><strong>${mp}</strong> merged PR${mp === 1 ? "" : "s"} &middot; ${is} issue${is === 1 ? "" : "s"}</span> ${stateLabel[st] ? ` &middot; <span class="state">${stateLabel[st]}</span>` : ""}</p>
${hl || ""}
<span class="arrow" aria-hidden="true">&#8594;</span>
<div class="more-info">
  ${info.description ? `<p class="desc">${esc(info.description)}</p>` : ""}
  ${stack ? `<ul class="stack" aria-label="Languages">${stack}</ul>` : ""}
  <p class="links"><a href="${esc(info.repoUrl)}" target="_blank" rel="noopener noreferrer">Repository</a><a href="${esc(info.prsUrl)}" target="_blank" rel="noopener noreferrer">My PRs on GitHub</a>${extra}</p>
</div></article>`;
}

function chip(filterName, value, label, count, on = false) {
  return `<button type="button" class="chip${on ? " on" : ""}" data-${filterName}="${esc(value)}" aria-pressed="${on}">${esc(label)} <i data-count-for="${esc(value)}">${count}</i></button>`; // CSS wraps the count in ( )
}

// the contributions list with search, type filters and project filters (behaviour lives in site.js)
function contributionsComponent() {
  const sorted = [...items].sort(byDateDesc);
  const oss = items.filter((i) => !isPersonal(ownerOf(i.repo)));
  const count = (f) => oss.filter(f).length; // the type chips start in open-source mode
  const typeChips = [
    chip("type", "all", "All", oss.length, true),
    chip("type", "merged", "Merged PRs", count((i) => i.type === "pr" && i.status === "merged")),
    chip("type", "open", "Open PRs", count((i) => i.type === "pr" && i.status === "open")),
    chip("type", "closed", "Closed PRs", count((i) => i.type === "pr" && i.status === "closed")),
    chip("type", "issue", "Issues", count((i) => i.type === "issue")),
  ].join("");
  const otherOwners = [...owners.values()].filter((o) => !isPersonal(o.owner) && !projectOwners.has(o.owner) && o.items.length);
  const opt = (value, label, n, on = false) => `<option value="${esc(value)}" data-label="${esc(label)}"${on ? " selected" : ""}>${esc(label)} (${n})</option>`;
  const projOptions = [
    opt("oss", "All open source", oss.length, true),
    ...projects.map((p) => opt(p.owner, orgName(p.owner), p.items.length)),
    ...otherOwners.map((o) => opt(o.owner, orgName(o.owner), o.items.length)),
  ].join("");
  const ghUrl = `https://github.com/pulls?q=${encodeURIComponent(`is:pr author:${config.user}`)}`;
  return `
<div class="fbar reveal">
  <label class="fl"><span>Repository</span><select id="project-select">${projOptions}</select></label>
  <label class="fl toggle"><input type="checkbox" id="personal-toggle"><span>Personal and team projects <i>(${items.length - oss.length})</i></span></label>
  <div class="fl"><span id="type-label">Type</span><div class="seg" id="type-chips" role="group" aria-labelledby="type-label">${typeChips}</div></div>
  <label class="fl grow"><span class="sr">Search</span><span class="search">${svg('<circle cx="7" cy="7" r="4.5"/><path d="m10.500 10.500 3.500 3.500"/>', 16)}<input id="q" type="search" placeholder="Search contributions…" aria-label="Search contributions"></span></label>
  <label class="fl"><span>Sort by</span><select id="sort"><option value="new">Recent</option><option value="old">Oldest</option></select></label>
</div>
<ul class="prs rows" id="list">${sorted.map((it) => row(it, { filterable: true })).join("")}</ul>
<div class="tfoot"><p id="shown" class="count" role="status" aria-live="polite"></p><nav class="pager" id="pager" aria-label="Pagination" hidden></nav></div>
<p id="empty" class="draft" hidden>Nothing matches those filters.</p>
<p class="center"><a class="btn" href="${esc(ghUrl)}" target="_blank" rel="noopener noreferrer">View all on GitHub</a></p>`;
}

// article card in the writing section
function articleCard(a, i) {
  const draft = a.meta.status !== "published";
  const date = a.meta.date ? new Date(a.meta.date).toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric", timeZone: "UTC" }) : "";
  const href = a.external ? esc(a.external) : `./articles/${a.slug}/index.html`;
  const out = a.external ? ' target="_blank" rel="noopener noreferrer"' : "";
  const tail = a.external ? `Published on ${esc(a.meta.site || "the web")} &middot; ${date}` : date;
  return `<a class="acard reveal" style="--d:${i * 70}ms" href="${href}"${out}>
<span class="atop"><span class="acatbox">${esc(a.meta.category || "Article")}</span><span class="amin">${a.minutes} min read</span></span>
<h3>${esc(a.meta.title)}</h3>
<p>${esc(a.meta.description || "")}</p>
<span class="afoot"><span>${tail}</span><span class="aarr" aria-hidden="true">&#8594;</span></span></a>`;
}

// Selected Work card: your own repository, from GitHub data only
function workCard(p, i) {
  const live = p.homepage || p.url;
  const stack = p.languages.map((l) => `<li>${esc(l.name)}</li>`).join("");
  return `<article class="pcard">
<div class="ptop"><span class="num">${String(i + 1).padStart(2, "0")}</span><span class="picons noext-wrap">
  <a class="noext" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(p.title)} on GitHub">${ICON_GH}</a>
  ${p.homepage ? `<a class="noext" href="${esc(p.homepage)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(p.title)} live demo">${ICON_EXT}</a>` : ""}
</span></div>
<h3>${esc(p.title)}</h3>
<p class="pdesc">${esc(p.description)}</p>
${stack ? `<ul class="chipl" aria-label="Languages">${stack}</ul>` : ""}
<p class="pmeta">${plural(p.commits, "commit")}${p.stars ? ` &middot; ${plural(p.stars, "star")}` : ""} &middot; updated ${new Date(p.pushedAt).toLocaleDateString("en-US", { month: "short", year: "numeric" })}</p>
<a class="pview noext" href="${esc(live)}" target="_blank" rel="noopener noreferrer"><span>${p.homepage ? "View Project" : "View Repository"}</span><span aria-hidden="true">&#8594;</span></a>
</article>`;
}

/* ------------------------------------------------------------------ 3. pages */

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });
cpSync("src/style.css", "dist/style.css");
cpSync("src/site.js", "dist/site.js");
if (existsSync("static")) cpSync("static", "dist", { recursive: true });
writeFileSync("dist/.nojekyll", "");
const write = (path, html) => { mkdirSync(path.replace(/[^/]*$/, "") || ".", { recursive: true }); writeFileSync(path, html); };

// ---- project pages ----
projects.forEach((p, idx) => {
  const { body } = readMarkdown(`content/orgs/${p.owner}.md`);
  const state = writeupState(p.owner);
  const cfg = config.orgs[p.owner] || {};
  const merged = mergedPrs(p), others = p.items.filter((i) => !(i.type === "pr" && i.status === "merged")).sort(byDateDesc);
  const byRepo = new Map();
  for (const it of merged.sort(byDateDesc)) { if (!byRepo.has(it.repo)) byRepo.set(it.repo, []); byRepo.get(it.repo).push(it); }
  const repoLists = [...byRepo.entries()].map(([repo, list]) => `
<section class="repo reveal"><h3><a href="https://github.com/${esc(repo)}" target="_blank" rel="noopener noreferrer">${esc(repo)}</a> <span class="count">${list.length}</span></h3>
<ul class="prs">${list.map((it) => row(it)).join("")}</ul></section>`).join("");
  const pn = (x, label, cls) => x ? `<a class="pn ${cls}" href="../${slug(x.owner)}/index.html"><small>${label}</small><span>${esc(orgName(x.owner))}</span></a>` : "<span></span>";
  const info = projectInfo(p);
  const html = `
<p class="crumb reveal"><a href="../../index.html#oss">&larr; All open-source projects</a></p>
<h1 class="reveal">${esc(orgName(p.owner))}</h1>
${cfg.blurb ? `<p class="lede reveal">${esc(cfg.blurb)}</p>` : ""}
<div class="statrow reveal">
  <div><b data-count="${merged.length}">${merged.length}</b><span>merged PR${merged.length === 1 ? "" : "s"}</span></div>
  <div><b data-count="${issuesOf(p).length}">${issuesOf(p).length}</b><span>issue${issuesOf(p).length === 1 ? "" : "s"} opened</span></div>
  <div><a href="${esc(info.repoUrl)}" target="_blank" rel="noopener noreferrer">${esc(info.main || p.owner)}</a></div>
</div>
<h2 class="reveal">What I understand about it</h2>
${state === "draft" ? `<p class="draft reveal">Draft: this write-up has not been checked yet.</p>` : ""}
<article class="prose">${body.trim() ? marked.parse(body) : `<p class="draft">Technical writing for this project is not written yet.</p>`}</article>
<h2 class="reveal">Merged pull requests</h2>
${merged.length ? repoLists : "<p>No merged pull requests yet.</p>"}
${others.length ? `<h2 class="reveal">Open and closed pull requests, and issues</h2><ul class="prs reveal">${others.map((it) => row(it)).join("")}</ul>` : ""}
<nav class="prevnext reveal" aria-label="Other projects">${pn(projects[idx - 1], "Previous", "l")}${pn(projects[idx + 1], "Next", "r")}</nav>`;
  write(`dist/orgs/${slug(p.owner)}/index.html`,
    shell({ title: `${orgName(p.owner)} | ${config.title}`, depth: 2, body: html, active: "contributions", description: cfg.blurb }));
});

// ---- article pages ----
for (const a of articles.filter((x) => !x.external)) {
  const draft = a.meta.status !== "published";
  const project = a.meta.project && projectOwners.has(a.meta.project) ? a.meta.project : "";
  const html = `
<p class="crumb reveal"><a href="../../index.html#writing">&larr; All writing</a></p>
<p class="acat reveal" style="margin-top:2.4rem">${esc(a.meta.category || "Article")}<span class="dot">&middot;</span>${a.minutes} min read${a.meta.date ? `<span class="dot">&middot;</span>${fmtDate(a.meta.date)}` : ""}${draft ? `<span class="tag closed">draft</span>` : ""}</p>
<h1 class="article-title reveal">${esc(a.meta.title)}</h1>
${a.meta.description ? `<p class="lede reveal">${esc(a.meta.description)}</p>` : ""}
${draft ? `<p class="draft reveal">Draft: not yet reviewed by the project's maintainers, and not published anywhere else. Check the linked sources before relying on a detail.</p>` : ""}
<article class="prose article" id="article">${marked.parse(a.body)}</article>
${project ? `<p class="reveal"><a class="more" href="../../orgs/${slug(project)}/index.html">${esc(orgName(project))}: contributions and notes &#8594;</a></p>` : ""}`;
  write(`dist/articles/${a.slug}/index.html`,
    shell({ title: `${a.meta.title} | ${config.title}`, depth: 2, body: html, active: "writing", mermaid: /```mermaid/.test(a.body), description: a.meta.description, reading: true }));
}

// ---- home: one scrolling page ----
const about = readMarkdown("content/about.md");
const aboutHtml = marked.parse(about.body || "").replace(/<(\/?)h2/g, "<$1h3");
const inProgress = articles.filter((a) => a.meta.status !== "published");
const noteRows = projects.filter((p) => writeupState(p.owner) === "ready").map((p) => {
  const st = writeupState(p.owner), cfg = config.orgs[p.owner] || {};
  return `<li class="reveal"><a class="wrow" href="./orgs/${slug(p.owner)}/index.html"><span class="wn">${esc(orgName(p.owner))}</span><span class="wd">${esc(cfg.blurb || "")}</span><span class="tag ${st === "ready" ? "merged" : "closed"}">${stateLabel[st]}</span></a></li>`;
}).join("");

// decorative line drawing for the hero (no data in it)
const petal = "M0 0C14-8 34-34 28-66 10-48-6-24 0 0Z";
const flower = (x, y, rot, s = 1) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">${[-66, -33, 0, 33, 66].map((a) => `<path d="${petal}" transform="rotate(${a})"/>`).join("")}<path d="M0 0 0-52M0 0-14-46M0 0 14-46" opacity=".6"/></g>`;
const HERO_ART = `<svg viewBox="0 0 360 420" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="">
<circle cx="190" cy="200" r="150" stroke-width=".8" opacity=".35" stroke-dasharray="560 400"/>
<path d="M170 412C176 330 196 250 236 150" /><path d="M200 300C170 280 140 282 118 296 150 310 180 312 200 300Z"/><path d="M214 240C246 226 270 232 288 250 258 258 232 256 214 240Z"/>
${flower(236, 150, 8, 1)}${flower(150, 196, -62, .8)}${flower(300, 128, 52, .85)}
<path d="M24 210l5-12 5 12 12 5-12 5-5 12-5-12-12-5z" fill="currentColor" stroke="none" transform="translate(4 -6) scale(.9)"/>
</svg>`;

const home = `
<section class="hero" id="hero">
  <div class="hero-text">
    <p class="eyebrow reveal">Open-source contributor &middot; B.Tech AI/ML</p>
    <h1 class="hero-title"><span class="line"><span>Hi, I&rsquo;m</span></span> <span class="line"><span class="uline">Ipsita.</span></span></h1>
    <p class="lede reveal" style="--d:300ms">${esc(config.intro || config.tagline)}</p>
    <div class="cta reveal" style="--d:400ms"><a class="btn solid" href="#projects">See the projects <span aria-hidden="true">&rarr;</span></a><a class="btn" href="#contributions">All contributions</a></div>
    <p class="contact reveal" style="--d:480ms">${contactLinks()}</p>
  </div>
  <div class="hero-art reveal" style="--d:300ms" aria-hidden="true">${HERO_ART}</div>
</section>
<div class="statrow big reveal">
  <div><b data-stat="mergedPrs" data-count="${stats.mergedPrs}">${stats.mergedPrs}</b><span>merged PRs in open-source orgs</span></div>
  <div><b data-stat="projects" data-count="${stats.projects}">${stats.projects}</b><span>open-source orgs</span></div>
  <div><b data-stat="issues" data-count="${stats.issues}">${stats.issues}</b><span>issues opened</span></div>
</div>
<script type="application/json" id="live-cfg">${JSON.stringify({
  user: config.user, featured: config.featured, personal: config.personalOwners,
  icons: { pr: ICON_PR, issue: ICON_ISSUE, ext: ICON_EXT, merged: STATUS_ICON.merged, open: STATUS_ICON.open, closed: STATUS_ICON.closed },
}).replace(/</g, "\\u003c")}</script>

<section id="projects" data-section class="bigsec">
  <div class="sec-head split reveal">
    <div><p class="seyebrow">Projects</p><h2>Selected Work</h2></div>
    <p class="lede">A few projects I built myself, picked from my GitHub by commits, depth and activity.</p>
    <div class="arrows"><button type="button" id="c-prev" aria-label="Previous projects">&larr;</button><button type="button" id="c-next" aria-label="Next projects">&rarr;</button></div>
  </div>
  <div class="carousel" id="carousel" role="region" aria-label="Selected projects" tabindex="0">${ownPicked.map(workCard).join("")}</div>
  <div class="dots" id="dots"></div>
  <p class="center"><a class="more" href="${esc(config.github)}?tab=repositories&type=source" target="_blank" rel="noopener noreferrer">All ${ownAll.length} repositories on GitHub</a></p>
</section>

<section id="contributions" data-section class="bigsec">
  <div class="sec-head split reveal"><div><p class="seyebrow">Open source</p><h2>Contributions</h2></div>
  <p class="lede">Fixes, improvements and documentation across open-source projects. Every status comes straight from GitHub.</p></div>
  ${contributionsComponent()}
  <h3 class="reveal subhead" id="oss">Where I contribute</h3>
  <div class="cards">${projects.map(projectCard).join("")}</div>
</section>

<section id="writing" data-section class="bigsec">
  <div class="sec-head split reveal"><div><p class="seyebrow">Writing</p><h2>Technical Writing</h2></div>
  <p class="lede">Notes and write-ups of what I understood while building and contributing.</p></div>
  <div class="acards">${articles.filter((a) => a.meta.status === "published").map(articleCard).join("")}</div>
  ${inProgress.length ? `<h3 class="reveal subhead">In progress</h3>
  <div class="acards">${inProgress.map(articleCard).join("")}</div>` : ""}
  ${noteRows ? `<h3 class="reveal subhead">Project write-ups</h3>
  <ul class="wlist">${noteRows}</ul>` : ""}
  <p class="draft reveal">These are learning notes written as I go. If something is wrong, the project's own documentation wins, and I would like to know.</p>
</section>

<section id="about" data-section>
  <h2 class="reveal">About</h2>
  <div class="prose about reveal">${aboutHtml}</div>
  <p class="reveal">${contactLinks()}</p>
</section>`;
write("dist/index.html", shell({ title: config.title, depth: 0, body: home, active: "top" }));

// ---- old standalone pages now redirect to their section on the home page ----
for (const [file, hash] of [["contributions", "contributions"], ["writing", "writing"], ["about", "about"]]) {
  write(`dist/${file}.html`, `<!doctype html><meta charset="utf-8"><title>Redirecting</title>
<meta http-equiv="refresh" content="0; url=index.html#${hash}"><link rel="canonical" href="index.html#${hash}">
<script>location.replace("index.html#${hash}")</script><p>Moved to <a href="index.html#${hash}">${hash}</a>.</p>`);
}

console.log(`Built home + ${projects.length} project pages + ${articles.length} article page(s). Stats: ${stats.mergedPrs} merged PRs, ${stats.projects} projects, ${stats.issues} issues; ${stats.tracked} items tracked.`);
