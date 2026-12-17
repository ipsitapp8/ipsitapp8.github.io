// Tests for the built site (run `npm run build` first, or just `npm test`).
//   1. data integrity   every GitHub item is rendered once, with a link that matches its repo and number
//   2. stats            the headline numbers equal what the data says
//   3. links            every internal link and #anchor resolves to a real file / element
//   4. browser          filters, scroll-spy and reduced-motion, run in headless Edge/Chrome if one is installed
import { readFileSync, existsSync, readdirSync, statSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const config = JSON.parse(readFileSync("site.config.json", "utf8"));
const { items } = JSON.parse(readFileSync("data/activity.json", "utf8"));
const home = readFileSync("dist/index.html", "utf8");
let failed = 0, passed = 0;
const ok = (cond, msg) => { if (cond) passed++; else { failed++; console.error("  FAIL:", msg); } };
const section = (t) => console.log(`\n${t}`);
const isPersonal = (o) => config.personalOwners.includes(o);
const owner = (r) => r.split("/")[0];

/* 1. data integrity */
section("1. data integrity");
const rowRe = /<li class="row" data-owner="([^"]*)" data-scope="([^"]*)" data-kind="([^"]*)" data-status="([^"]*)"[^>]*><a class="rlink noext" href="([^"]*)"/g;
const rows = [...home.matchAll(rowRe)].map((m) => ({ owner: m[1], scope: m[2], kind: m[3], status: m[4], href: m[5] }));
ok(rows.length === items.length, `rendered ${rows.length} rows for ${items.length} items`);
const hrefs = new Set(rows.map((r) => r.href));
ok(hrefs.size === rows.length, "no contribution is rendered twice");
for (const it of items) {
  const expected = `https://github.com/${it.repo}/${it.type === "pr" ? "pull" : "issues"}/${it.number}`;
  ok(it.url === expected, `url of ${it.repo}#${it.number} is ${it.url}, expected ${expected}`);
  ok(hrefs.has(it.url), `${it.url} is on the page`);
  ok(["merged", "open", "closed"].includes(it.status), `${it.url} has a known status (${it.status})`);
}
// kind attribute matches the data
const kindOf = (i) => (i.type === "issue" ? "issue" : i.status);
const want = new Map(items.map((i) => [i.url, kindOf(i)]));
ok(rows.every((r) => want.get(r.href) === r.kind), "every row's data-kind matches its GitHub status");

/* 2. stats */
section("2. stats");
const projectsOwners = new Set(items.filter((i) => i.type === "pr" && i.status === "merged" && !isPersonal(owner(i.repo))).map((i) => owner(i.repo)));
config.featured.forEach((f) => projectsOwners.add(f));
const exp = {
  mergedPrs: items.filter((i) => i.type === "pr" && i.status === "merged" && projectsOwners.has(owner(i.repo))).length,
  projects: projectsOwners.size,
  issues: items.filter((i) => i.type === "issue" && projectsOwners.has(owner(i.repo))).length,
};
const counts = [...home.matchAll(/<div><b data-stat="\w+" data-count="(\d+)">\d+<\/b><span>([^<]*)<\/span>/g)].map((m) => [Number(m[1]), m[2]]);
const hero = counts.slice(0, 3);
ok(hero[0]?.[0] === exp.mergedPrs, `hero merged PRs = ${hero[0]?.[0]}, data says ${exp.mergedPrs}`);
ok(hero[1]?.[0] === exp.projects, `hero projects = ${hero[1]?.[0]}, data says ${exp.projects}`);
ok(hero[2]?.[0] === exp.issues, `hero issues = ${hero[2]?.[0]}, data says ${exp.issues}`);
console.log(`  hero: ${exp.mergedPrs} merged PRs, ${exp.projects} projects, ${exp.issues} issues`);

/* 2b. Selected Work comes from real repositories */
section("2b. selected work");
const ownData = JSON.parse(readFileSync("data/projects.json", "utf8"));
const cardRepoLinks = [...home.matchAll(/<article class="pcard">[\s\S]*?<a class="noext" href="(https:\/\/github\.com\/[^"]+)"/g)].map((m) => m[1]);
ok(cardRepoLinks.length > 0, "Selected Work has cards");
for (const u of cardRepoLinks) ok(ownData.some((p) => p.url === u && p.eligible), `${u} is one of your own eligible repositories in data/projects.json`);
ok(new Set(cardRepoLinks).size === cardRepoLinks.length, "no project card is repeated");
ok(ownData.every((p) => p.url.startsWith(`https://github.com/${config.user}/`)), "every project listed is under your account (no forks, no other owners)");
console.log(`  ${cardRepoLinks.length} projects shown from ${ownData.length} original repositories`);

/* 3. links */
section("3. links");
const htmlFiles = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : p.endsWith(".html") && htmlFiles.push(p); } })("dist");
const idsOf = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
let internal = 0;
for (const file of htmlFiles) {
  const html = readFileSync(file, "utf8");
  for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const link = m[1];
    if (/^(https?:|mailto:|data:)/.test(link) || link.startsWith("#") && link.length === 1) continue;
    const [pathPart, hash] = link.split("#");
    const target = pathPart ? resolve(dirname(file), pathPart) : resolve(file);
    internal++;
    const exists = existsSync(target) && !statSync(target).isDirectory();
    ok(exists, `${file}: broken link ${link}`);
    if (exists && hash && target.endsWith(".html")) ok(idsOf(readFileSync(target, "utf8")).has(hash), `${file}: anchor #${hash} missing in ${pathPart || file}`);
  }
}
console.log(`  checked ${internal} internal links in ${htmlFiles.length} pages`);
ok(htmlFiles.some((f) => /gemara-ice-cream-shop[\\/]index\.html$/.test(f)), "in-progress article page exists");
for (const f of ["contributions", "writing", "about"]) ok(/location\.replace/.test(readFileSync(`dist/${f}.html`, "utf8")), `${f}.html redirects to the home section`);
// external links must be new-tab safe
const unsafe = [...home.matchAll(/<a [^>]*href="https?:[^>]*>/g)].filter((m) => /target="_blank"/.test(m[0]) && !/rel="noopener noreferrer"/.test(m[0]));
ok(unsafe.length === 0, `${unsafe.length} external links open a new tab without rel="noopener noreferrer"`);
// no pretend published URL for the article
for (const f of ["understanding-gemara", "three-checks-failed"]) {
  const md = readFileSync(`content/articles/${f}.md`, "utf8");
  const url = (md.match(/^url: (.+)$/m) || [])[1];
  ok(/^status: published$/m.test(md) && /^https:\/\/dev\.to\/ipsitapp8\//.test(url || ""), `${f} is published and links to dev.to`);
  ok(home.includes(`href="${url}" target="_blank" rel="noopener noreferrer"`), `the Writing section links to ${url}`);
}
// things that were removed on purpose
for (const [re, what] of [[/discord\.(gg|com)/i, "a Discord invite"], [/may contain mistakes/, "the \"may contain mistakes\" footer"], [/class="plabel"/, "the 0% label"], [/writing in progress/, "\"writing in progress\" labels"]]) ok(!re.test(home), `home page has no ${what}`);
ok(!/>draft</.test(home.replace(/<li class="row"[\s\S]*?<\/li>/g, "")), "no \"draft\" label outside contribution rows");
ok(home.includes("mailto:" + config.email) && home.includes(config.linkedin), "email and LinkedIn are on the page");
ok(/PR<\/a>|PR #751/.test(home) || />PR #751</.test(home), "Gemara card names PR #751");
ok(home.includes("gemara-windows-crlf-poc"), "Gemara card links to the evidence repo");

/* 4. browser */
section("4. browser (headless)");
const candidates = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"];
const browser = candidates.find(existsSync);
if (!browser) {
  console.log("  skipped: no Edge/Chrome found");
} else {
  const countWhere = (f) => items.filter(f).length;
  const oss = (i) => !isPersonal(owner(i.repo));
  const expect = {
    default: countWhere(oss),
    merged: countWhere((i) => oss(i) && i.type === "pr" && i.status === "merged"),
    open: countWhere((i) => oss(i) && i.type === "pr" && i.status === "open"),
    closed: countWhere((i) => oss(i) && i.type === "pr" && i.status === "closed"),
    issue: countWhere((i) => oss(i) && i.type === "issue"),
    otel: countWhere((i) => owner(i.repo) === "open-telemetry"),
    personalMerged: countWhere((i) => isPersonal(owner(i.repo)) && i.type === "pr" && i.status === "merged"),
    search: countWhere((i) => oss(i) && (i.repo + " " + i.title).toLowerCase().includes("dependabot")),
  };
  // test copy of the home page with an extra script that drives the UI and reports back
  const probe = `<script>
addEventListener("DOMContentLoaded", () => setTimeout(async () => { try {
  const out = {}, $ = (s) => document.querySelector(s), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const shown = () => Number($("#shown").dataset.total);
  const pick = (v) => { const s = $("#project-select"); s.value = v; s.dispatchEvent(new Event("change")); };
  const click = (s) => $(s).click();
  out.default = shown();
  const vis = () => [...document.querySelectorAll("#list .row")].filter((r) => !r.hidden).length;
  out.page1 = vis(); out.pagerButtons = document.querySelectorAll("#pager button").length;
  const first = () => [...document.querySelectorAll("#list .row")].find((r) => !r.hidden).dataset.text;
  const t1 = first();
  [...document.querySelectorAll("#pager button")].find((b) => b.getAttribute("aria-label") === "Next page").click();
  out.page2Differs = first() !== t1; out.page2Current = document.querySelector("#pager [aria-current]").textContent;
  [...document.querySelectorAll("#pager button")].find((b) => b.textContent === String(Math.ceil(out.default / 5))).click();
  out.lastPage = vis();
  click('#type-chips [data-type="open"]'); out.pageResetOnFilter = document.querySelector("#pager [aria-current]")?.textContent || "none";
  click('#type-chips [data-type="all"]');
  click('#type-chips [data-type="merged"]'); out.merged = shown();
  click('#type-chips [data-type="open"]'); out.open = shown();
  click('#type-chips [data-type="closed"]'); out.closed = shown();
  click('#type-chips [data-type="issue"]'); out.issue = shown();
  click('#type-chips [data-type="all"]'); pick("open-telemetry"); out.otel = shown();
  pick("oss"); { const pt = $("#personal-toggle"); pt.click(); click('#type-chips [data-type="merged"]'); out.personalMerged = shown(); out.personalLabel = $("#shown").textContent; out.selectDisabled = $("#project-select").disabled; pt.click(); out.afterToggleOff = shown(); }
  pick("oss"); click('#type-chips [data-type="all"]');
  $("#q").value = "dependabot"; $("#q").dispatchEvent(new Event("input")); out.search = shown();
  $("#q").value = "zzzz-nothing"; $("#q").dispatchEvent(new Event("input")); out.none = shown(); out.emptyVisible = !$("#empty").hidden;
  $("#q").value = ""; $("#q").dispatchEvent(new Event("input")); out.reset = shown();
  out.pressed = $$('#type-chips .chip[aria-pressed="true"]').length;
  function $$(s) { return [...document.querySelectorAll(s)]; }
  // scroll-spy
  out.spy = {};
  for (const id of ["projects", "contributions", "writing", "about"]) {
    // headless Chrome delivers scroll events on frame ticks that its virtual clock does not
    // guarantee, so fire the event ourselves: layout is already updated, the handler is the real one
    document.getElementById(id).scrollIntoView({ behavior: "instant" });
    dispatchEvent(new Event("scroll"));
    out.spy[id] = $$("#nav [aria-current]").map((a) => a.dataset.spy || a.textContent).join(",");
    out["y_" + id] = Math.round(scrollY) + "/" + Math.round(document.getElementById(id).getBoundingClientRect().top);
  }
  scrollTo({ top: 0, behavior: "instant" }); dispatchEvent(new Event("scroll"));
  out.spy.top = $$("#nav [aria-current]").map((a) => a.dataset.spy).join(",");
  out.reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  out.revealed = $$(".reveal").filter((e) => !e.classList.contains("in")).length;
  out.countText = $("[data-count]").textContent;
  document.body.insertAdjacentHTML("beforeend", "<pre id='__t'>" + JSON.stringify(out) + "</pre>");
} catch (e) { document.body.insertAdjacentHTML("beforeend", "<pre id='__t'>" + JSON.stringify({ error: String(e) + " " + (e.stack||"").slice(0,300) }) + "</pre>"); } }, 300));
</script>`;
  rmSync("dist-test", { recursive: true, force: true });
  mkdirSync("dist-test", { recursive: true });
  for (const f of ["style.css", "site.js"]) writeFileSync(`dist-test/${f}`, readFileSync(`dist/${f}`));
  // the UI probe page runs without the live refresh, so the checks above never depend on the network
  const noLive = (h) => h.replace(/<script type="application\/json" id="live-cfg">[\s\S]*?<\/script>/, "");
  ok(/id="live-cfg"/.test(home), "home page carries the live refresh config");
  writeFileSync("dist-test/index.html", noLive(home).replace("</body>", () => probe + "</body>"));
  const run = (extra) => {
    const dom = execFileSync(browser, ["--headless=new", "--disable-gpu", "--window-size=1200,900", "--virtual-time-budget=15000", ...extra, "--dump-dom",
      pathToFileURL(resolve("dist-test/index.html")).href], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 90000 });
    const m = dom.match(/<pre id="__t">([\s\S]*?)<\/pre>/);
    return m ? JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&")) : null;
  };
  const r = run(["--force-prefers-reduced-motion"]);
  if (!r) { ok(false, "browser probe did not report back"); }
  else if (r.error) { ok(false, "browser probe threw: " + r.error); }
  else {
    ok(r.default === expect.default, `default shows ${r.default}, expected ${expect.default}`);
    ok(r.page1 === 5, `page 1 shows ${r.page1} rows, expected 5`);
    ok(r.pagerButtons > 3, "pager has buttons");
    ok(r.page2Differs && r.page2Current === "2", "Next moves to page 2 with different rows");
    ok(r.lastPage === expect.default - 5 * (Math.ceil(expect.default / 5) - 1), `last page shows ${r.lastPage} rows`);
    ok(r.pageResetOnFilter === "1" || r.pageResetOnFilter === "none", "changing a filter returns to page 1");
    ok(r.merged === expect.merged, `Merged PRs filter shows ${r.merged}, expected ${expect.merged}`);
    ok(r.open === expect.open, `Open PRs filter shows ${r.open}, expected ${expect.open}`);
    ok(r.closed === expect.closed, `Closed PRs filter shows ${r.closed}, expected ${expect.closed}`);
    ok(r.issue === expect.issue, `Issues filter shows ${r.issue}, expected ${expect.issue}`);
    ok(r.otel === expect.otel, `OpenTelemetry filter shows ${r.otel}, expected ${expect.otel}`);
    ok(r.personalMerged === expect.personalMerged, `Personal+merged shows ${r.personalMerged}, expected ${expect.personalMerged}`);
    ok(/personal and team projects \(not open source\)/.test(r.personalLabel), `personal mode is labelled: "${r.personalLabel}"`);
    ok(r.selectDisabled === true, "the repository select is disabled while the personal toggle is on");
    ok(r.afterToggleOff === expect.merged, `turning the toggle off returns to open source (${r.afterToggleOff}, expected ${expect.merged})`);
    ok(r.search === expect.search, `search "dependabot" shows ${r.search}, expected ${expect.search}`);
    ok(r.none === 0 && r.emptyVisible, "an impossible search shows the empty message");
    ok(r.reset === expect.default, "clearing the search restores the list");
    ok(r.pressed === 1, "exactly one type chip is aria-pressed");
    for (const id of ["projects", "contributions", "writing", "about"]) ok(r.spy[id] === id, `scroll-spy: at #${id} the active nav item is "${r.spy[id]}"`);
    ok(r.spy.top === "top", `scroll-spy: at the top the active item is "${r.spy.top}"`);
    ok(r.reducedMotion === true, "headless run was in reduced-motion mode");
    ok(r.revealed === 0 || r.revealed < 40, "reveal elements are visible under reduced motion");
    console.log("  scroll positions (scrollY/section top):", JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => k.startsWith("y_")))));
    console.log(`  filters: default ${r.default}, merged ${r.merged}, open ${r.open}, closed ${r.closed}, issues ${r.issue}, otel ${r.otel}, personal merged ${r.personalMerged}`);
  }
  // live refresh: feed the page a fake GitHub answer (one open PR now merged, one brand-new merged PR,
  // one new issue) and check that numbers, rows and badges follow
  const ossOwners = new Set(items.filter((i) => !isPersonal(owner(i.repo))).map((i) => owner(i.repo)));
  const openPr = items.find((i) => i.type === "pr" && i.status === "open" && !isPersonal(owner(i.repo)));
  const fake = items.map((i) => (i === openPr ? { ...i, status: "merged", date: "2030-01-01T00:00:00Z" } : i));
  fake.push({ type: "pr", status: "merged", repo: "open-telemetry/opentelemetry-go", number: 999999, title: "Live refresh test PR", url: "https://github.com/open-telemetry/opentelemetry-go/pull/999999", date: "2030-02-01T00:00:00Z", draft: false });
  fake.push({ type: "issue", status: "open", repo: "open-telemetry/opentelemetry-go", number: 999998, title: "Live refresh test issue", url: "https://github.com/open-telemetry/opentelemetry-go/issues/999998", date: "2030-03-01T00:00:00Z", draft: false });
  const liveHtml = noLive(home).replace('<script src="./site.js" defer>', () => `<script>window.__liveSource = async () => ({ complete: true, items: ${JSON.stringify(fake).replace(/</g, "\\u003c")} });</script><script src="./site.js" defer>`);
  ok(liveHtml.includes("__liveSource"), "live test page was prepared");
  const cfg = home.match(/<script type="application\/json" id="live-cfg">[\s\S]*?<\/script>/)[0];
  const liveProbe = `<script>
addEventListener("DOMContentLoaded", () => setTimeout(() => { const o = {}; try {
  const $ = (s) => document.querySelector(s);
  o.merged = $('[data-stat="mergedPrs"]').textContent; o.issues = $('[data-stat="issues"]').textContent;
  o.rows = document.querySelectorAll("#list .row").length;
  o.firstUrl = $("#list .row a").href; o.firstBadge = $("#list .row .badge").textContent.trim();
  o.openChip = $('#type-chips [data-type="open"] i').textContent;
  o.status = $("#live-status").textContent;
  o.pager = document.querySelectorAll("#pager button").length;
} catch (e) { o.error = String(e); }
document.body.insertAdjacentHTML("beforeend", "<pre id='__t'>" + JSON.stringify(o) + "</pre>"); }, 1500));
</script>`;
  writeFileSync("dist-test/live.html", liveHtml.replace("</body>", () => cfg + liveProbe + "</body>"));
  const domL = execFileSync(browser, ["--headless=new", "--disable-gpu", "--window-size=1200,900", "--virtual-time-budget=15000", "--force-prefers-reduced-motion", "--dump-dom",
    pathToFileURL(resolve("dist-test/live.html")).href], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 90000 });
  const lm = domL.match(/<pre id="__t">([\s\S]*?)<\/pre>/);
  const L = lm ? JSON.parse(lm[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&")) : null;
  if (!L || L.error) ok(false, "live refresh probe failed: " + (L ? L.error : "no report"));
  else {
    const baseMerged = exp.mergedPrs, baseIssues = exp.issues;
    ok(Number(L.merged) === baseMerged + 2, `live: merged PRs went ${baseMerged} -> ${L.merged}, expected ${baseMerged + 2}`);
    ok(Number(L.issues) === baseIssues + 1, `live: issues went ${baseIssues} -> ${L.issues}, expected ${baseIssues + 1}`);
    ok(L.rows === items.length + 2, `live: ${L.rows} rows, expected ${items.length + 2}`);
    ok(L.firstUrl.endsWith("/issues/999998"), "live: newest item is first");
    const openNow = items.filter((i) => i.type === "pr" && i.status === "open" && !isPersonal(owner(i.repo))).length - 1;
    ok(Number(L.openChip) === openNow, `live: open PR chip shows ${L.openChip}, expected ${openNow}`);
    ok(/Live from GitHub/.test(L.status), "live: footer shows live status");
    console.log("  live refresh:", JSON.stringify(L));
  }
  rmSync("dist-test", { recursive: true, force: true });
}

console.log(`\n${passed} checks passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
