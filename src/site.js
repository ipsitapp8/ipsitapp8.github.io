// Progressive enhancements. The site is readable without this file; it adds:
//   reveal on scroll, count-up numbers, reading progress, mobile menu,
//   scroll-spy navigation, and the contributions filters.
// Each feature is a small function below; init() wires them up.
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  function reveal() {
    const items = $$(".reveal");
    if (reduce || !("IntersectionObserver" in window)) return items.forEach((el) => el.classList.add("in"));
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }, { threshold: 0.08, rootMargin: "0px 0px -6% 0px" });
    items.forEach((el) => io.observe(el));
  }

  function countUp() {
    const run = (el) => {
      const end = Number(el.dataset.count);
      if (reduce || !Number.isFinite(end) || end < 2) return;
      const t0 = performance.now(), dur = 1100;
      const tick = (t) => {
        const p = Math.min(1, (t - t0) / dur);
        el.textContent = Math.round(end * (1 - Math.pow(1 - p, 3)));
        if (p < 1) requestAnimationFrame(tick);
      };
      el.textContent = "0";
      requestAnimationFrame(tick);
    };
    if (!("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { run(e.target); io.unobserve(e.target); }
    }, { threshold: 0.6 });
    $$("[data-count]").forEach((n) => io.observe(n));
  }

  // thin bar at the top; on article pages it tracks the article, elsewhere the page
  function progress() {
    const bar = $(".progress"), label = $(".plabel");
    if (!bar) return;
    const article = document.body.dataset.reading ? $("#article") : null;
    const update = () => {
      let p;
      if (article) {
        const r = article.getBoundingClientRect();
        const total = r.height - innerHeight * 0.6;
        p = total > 0 ? (-r.top + innerHeight * 0.2) / total : 0;
      } else {
        const h = document.documentElement, max = h.scrollHeight - h.clientHeight;
        p = max > 0 ? h.scrollTop / max : 0;
      }
      p = Math.min(1, Math.max(0, p));
      bar.style.transform = `scaleX(${p})`;
      if (label) label.textContent = `${Math.round(p * 100)}%`;
    };
    addEventListener("scroll", update, { passive: true });
    addEventListener("resize", update);
    update();
  }

  function menu() {
    const btn = $(".menu"), nav = $(".top nav");
    if (!btn || !nav) return;
    const set = (open) => { nav.classList.toggle("open", open); btn.setAttribute("aria-expanded", String(open)); };
    btn.addEventListener("click", () => set(!nav.classList.contains("open")));
    nav.addEventListener("click", (e) => { if (e.target.closest("a")) set(false); });
    addEventListener("keydown", (e) => { if (e.key === "Escape") set(false); });
  }

  // highlight the nav item for the section in view (home page only)
  function scrollSpy() {
    const sections = $$("section[data-section]");
    const links = new Map($$("nav [data-spy]").map((a) => [a.dataset.spy, a]));
    if (!sections.length) return;
    const set = (key) => links.forEach((a, k) => (k === key ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
    // active = the last section whose top has passed a line 35% down the viewport; above all of them = home
    const update = () => {
      let current = "top";
      for (const s of sections) if (s.getBoundingClientRect().top <= innerHeight * 0.35) current = s.id;
      set(current); // cheap (five rects), so no throttling needed
    };
    addEventListener("scroll", update, { passive: true });
    addEventListener("resize", update);
    update();
  }

  // contributions: search + type chips + project chips, all combined with AND.
  // Counts on the chips update to show how many results each chip would give.
  function contributions() {
    const list = $("#list");
    if (!list) return;
    let rows = $$(".row", list);
    const q = $("#q"), shown = $("#shown"), empty = $("#empty");
    const state = { type: "all", project: "oss", page: 1 };
    let order = rows; // newest first, as built; "Oldest" reverses it
    const PAGE_SIZE = 5, pager = $("#pager"), select = $("#project-select"), personal = $("#personal-toggle");

    // [‹] 1 2 3 … 17 [›]  (previous is hidden on the first page, next on the last)
    function renderPager(pages) {
      pager.hidden = pages <= 1;
      if (pages <= 1) return pager.replaceChildren();
      const cur = state.page, nums = new Set([1, pages, cur - 1, cur, cur + 1]);
      const btn = (label, page, { current = false, aria } = {}) => {
        const b = document.createElement("button");
        b.type = "button"; b.textContent = label;
        b.setAttribute("aria-label", aria);
        if (current) b.setAttribute("aria-current", "page");
        else b.addEventListener("click", () => goTo(page));
        return b;
      };
      const parts = [];
      if (cur > 1) parts.push(btn("‹", cur - 1, { aria: "Previous page" }));
      let last = 0;
      for (const p of [...nums].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b)) {
        if (p - last > 1) { const s = document.createElement("span"); s.textContent = "…"; s.setAttribute("aria-hidden", "true"); parts.push(s); }
        parts.push(btn(String(p), p, { current: p === cur, aria: `Page ${p}` }));
        last = p;
      }
      if (cur < pages) parts.push(btn("›", cur + 1, { aria: "Next page" }));
      pager.replaceChildren(...parts);
    }
    function goTo(p) {
      state.page = p; apply();
      $(".fbar").scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }

    const typeOk = (r) => state.type === "all" || r.dataset.kind === state.type;
    const projectOk = (r) => state.project === "oss" ? r.dataset.scope === "oss"
      : state.project === "personal" ? r.dataset.scope === "personal" : r.dataset.owner === state.project;
    const term = () => q.value.trim().toLowerCase();
    const textOk = (r, t) => !t || r.dataset.text.includes(t);

    // count helpers use the other filters, so each chip shows what it would add
    const countType = (value, t) => rows.filter((r) => projectOk(r) && textOk(r, t) && (value === "all" || r.dataset.kind === value)).length;
    const countProject = (value, t) => rows.filter((r) => typeOk(r) && textOk(r, t) &&
      (value === "oss" ? r.dataset.scope === "oss" : value === "personal" ? r.dataset.scope === "personal" : r.dataset.owner === value)).length;

    function apply() {
      const t = term();
      const matches = order.filter((r) => typeOk(r) && projectOk(r) && textOk(r, t));
      const n = matches.length;
      const pages = Math.max(1, Math.ceil(n / PAGE_SIZE));
      state.page = Math.min(Math.max(1, state.page), pages);
      const start = (state.page - 1) * PAGE_SIZE, visible = new Set(matches.slice(start, start + PAGE_SIZE));
      for (const r of rows) r.hidden = !visible.has(r);
      renderPager(pages);
      $$("#type-chips .chip").forEach((c) => { c.querySelector("i").textContent = countType(c.dataset.type, t); });
      for (const o of select.options) o.textContent = `${o.dataset.label} (${countProject(o.value, t)})`;
      if (personal) personal.nextElementSibling.querySelector("i").textContent = `(${countProject("personal", t)})`;
      shown.dataset.total = n;
      const kind = state.project === "personal" ? " in my personal and team projects (not open source)" : "";
      shown.textContent = n ? `Showing ${start + 1}–${start + visible.size} of ${n} contributions${kind}` : `No contributions${kind}`;
      empty.hidden = n !== 0;
    }
    $$("#type-chips .chip").forEach((c) => c.addEventListener("click", () => {
      state.type = c.dataset.type; state.page = 1;
      $$("#type-chips .chip").forEach((x) => { const on = x === c; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); });
      apply();
    }));
    select.addEventListener("change", () => { state.project = select.value; state.page = 1; apply(); });
    // Personal and team repositories are never mixed into the open-source list: this switches to them and back.
    if (personal) personal.addEventListener("change", () => {
      state.project = personal.checked ? "personal" : select.value; select.disabled = personal.checked;
      state.page = 1; apply();
    });
    $("#sort").addEventListener("change", (e) => {
      order = e.target.value === "old" ? [...rows].reverse() : rows;
      list.append(...order); // keep the DOM order = reading order for keyboard and screen readers
      state.page = 1; apply();
    });
    q.addEventListener("input", () => { state.page = 1; apply(); });
    apply();
    // Swap in fresh rows (from the live GitHub refresh), keep the current filters, sort and page.
    function setRows(fresh) {
      rows = fresh;
      const old = $("#sort").value === "old";
      order = old ? [...rows].reverse() : rows;
      list.replaceChildren(...order);
      apply();
    }
    // exposed for the live refresh and for tests
    window.__contrib = { state, apply, setRows, get rows() { return rows; } };
  }

  // Live refresh: the page is built from a snapshot, then asks GitHub's public API for the current
  // state and updates the numbers, the rows and the status badges. If the request fails (offline,
  // rate limit), the snapshot simply stays; nothing breaks.
  function live() {
    const cfgEl = $("#live-cfg"), api = window.__contrib;
    if (!cfgEl || !api) return;
    const cfg = JSON.parse(cfgEl.textContent);
    const TTL = 5 * 60 * 1000, KEY = "live:v1:" + cfg.user, t0 = performance.now();
    const ownerOf = (r) => r.split("/")[0];
    const personal = new Set(cfg.personal), featured = new Set(cfg.featured);
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

    async function pull(type) {
      const out = [];
      let total = Infinity;
      for (let page = 1; out.length < total && page <= 10; page++) {
        const res = await fetch(`https://api.github.com/search/issues?q=${encodeURIComponent(`author:${cfg.user} type:${type}`)}&per_page=100&page=${page}`,
          { headers: { Accept: "application/vnd.github+json" } });
        if (!res.ok) throw new Error("GitHub API " + res.status);
        const j = await res.json();
        total = j.total_count;
        if (!j.items.length) break;
        for (const i of j.items) {
          const merged = type === "pr" && i.pull_request && i.pull_request.merged_at;
          const status = merged ? "merged" : i.state === "open" ? "open" : "closed";
          out.push({
            type, status, repo: i.repository_url.split("/repos/")[1], number: i.number, title: i.title, url: i.html_url,
            date: status === "open" ? i.created_at : i.closed_at || i.created_at, draft: Boolean(i.draft),
          });
        }
      }
      return { items: out, complete: out.length >= total };
    }
    async function source() {
      if (window.__liveSource) return window.__liveSource();
      try { const c = JSON.parse(localStorage.getItem(KEY)); if (c && Date.now() - c.t < TTL) return c.data; } catch {}
      const [prs, issues] = await Promise.all([pull("pr"), pull("issue")]);
      const data = { items: [...prs.items, ...issues.items], complete: prs.complete && issues.complete };
      try { localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), data })); } catch {}
      return data;
    }

    const fmt = (d, o, loc = "en-US") => new Date(d).toLocaleDateString(loc, { ...o, timeZone: "UTC" });
    function makeRow(it) {
      const o = ownerOf(it.repo), kind = it.type === "issue" ? "issue" : it.status;
      const what = it.type === "pr" ? "Pull request" : "Issue";
      const label = it.type === "pr" && it.draft && it.status === "open" ? "draft" : it.status;
      const verb = { merged: "Merged", open: "Opened", closed: "Closed" }[it.status];
      const li = document.createElement("li");
      li.className = "row";
      Object.assign(li.dataset, { owner: o, scope: personal.has(o) ? "personal" : "oss", kind, status: it.status, text: (it.repo + " " + it.title).toLowerCase() });
      li.innerHTML = `<a class="rlink noext" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer" aria-label="${what} ${it.number}, ${label}: ${esc(it.title)}. Opens on GitHub.">
<span class="rrepo">${esc(it.repo).replace(/([/-])/g, "$1<wbr>")}</span>
<span class="rnum">${it.type === "pr" ? cfg.icons.pr : cfg.icons.issue}#${it.number}</span>
<span class="rt"><span class="rtitle">${esc(it.title)}</span><small>${what} &middot; ${verb} ${fmt(it.date, { day: "numeric", month: "short", year: "numeric" }, "en-GB")}</small></span>
<span class="rtype"><span class="badge ${it.status}">${cfg.icons[it.status]}${label}</span></span>
<time class="rdate" datetime="${esc(it.date)}">${fmt(it.date, { month: "short", day: "2-digit", year: "numeric" })}</time>
<span class="rext" aria-hidden="true">${cfg.icons.ext}</span></a>`;
      return li;
    }

    function apply(data) {
      const items = data.items;
      if (!items.length) return;
      // rows: fresh rows for everything GitHub returned; if the answer was incomplete, keep rows it did not mention
      const fresh = items.map(makeRow);
      if (!data.complete) {
        const seen = new Set(items.map((i) => i.url));
        for (const r of api.rows) if (!seen.has(r.querySelector("a").href)) fresh.push(r);
      }
      const when = (r) => r.querySelector("time").getAttribute("datetime");
      fresh.sort((a, b) => when(b).localeCompare(when(a)));
      api.setRows(fresh);

      // numbers: same rules as the build (featured orgs, plus any other org where a PR of mine was merged)
      const merged = new Set(items.filter((i) => i.type === "pr" && i.status === "merged" && !personal.has(ownerOf(i.repo))).map((i) => ownerOf(i.repo)));
      const projects = new Set([...featured, ...merged]);
      const inP = (i) => projects.has(ownerOf(i.repo));
      const stats = {
        mergedPrs: items.filter((i) => i.type === "pr" && i.status === "merged" && inP(i)).length,
        projects: projects.size,
        issues: items.filter((i) => i.type === "issue" && inP(i)).length,
      };
      const paint = () => {
        for (const [k, v] of Object.entries(stats)) $$(`[data-stat="${k}"]`).forEach((el) => { el.dataset.count = v; el.textContent = v; });
        $$(".card[data-owner]").forEach((card) => {
          const o = card.dataset.owner, mp = items.filter((i) => i.type === "pr" && i.status === "merged" && ownerOf(i.repo) === o).length,
            is = items.filter((i) => i.type === "issue" && ownerOf(i.repo) === o).length;
          const m = card.querySelector(".mcount");
          if (m) m.innerHTML = `<strong>${mp}</strong> merged PR${mp === 1 ? "" : "s"} &middot; ${plural(is, "issue")}`;
        });
        const s = $("#live-status");
        if (s) s.textContent = ` Live from GitHub, updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`;
      };
      // let the count-up animation finish before the numbers are replaced
      const wait = reduce ? 0 : Math.max(0, 1400 - (performance.now() - t0));
      wait ? setTimeout(paint, wait) : paint();
    }

    async function refresh() {
      try { apply(await source()); } catch (e) { /* offline or rate-limited: keep the snapshot */ }
    }
    refresh();
    setInterval(() => { if (!document.hidden) { try { localStorage.removeItem(KEY); } catch {} refresh(); } }, TTL);
  }

  // Selected Work: scroll-snap carousel with arrows, dots and arrow keys
  function carousel() {
    const c = $("#carousel");
    if (!c) return;
    const cards = $$(".pcard", c), prev = $("#c-prev"), next = $("#c-next"), dots = $("#dots");
    const perView = () => Math.max(1, Math.round(c.clientWidth / cards[0].offsetWidth));
    const pages = () => Math.max(1, Math.ceil(cards.length / perView()));
    const step = () => (cards[perView()] ? cards[perView()].offsetLeft - cards[0].offsetLeft : c.clientWidth);
    const current = () => Math.min(pages() - 1, Math.max(0, Math.round(c.scrollLeft / step())));
    const goto = (page) => c.scrollTo({ left: page * step(), behavior: reduce ? "auto" : "smooth" });
    function build() {
      dots.replaceChildren(...Array.from({ length: pages() }, (_, i) => {
        const b = document.createElement("button");
        b.type = "button"; b.setAttribute("aria-label", `Show projects ${i + 1} of ${pages()}`);
        b.addEventListener("click", () => goto(i));
        return b;
      }));
      dots.hidden = pages() <= 1;
      update();
    }
    function update() {
      const cur = current();
      [...dots.children].forEach((d, i) => (i === cur ? d.setAttribute("aria-current", "true") : d.removeAttribute("aria-current")));
      prev.disabled = c.scrollLeft < 4;
      next.disabled = c.scrollLeft + c.clientWidth >= c.scrollWidth - 4;
    }
    prev.addEventListener("click", () => goto(current() - 1));
    next.addEventListener("click", () => goto(current() + 1));
    c.addEventListener("scroll", update, { passive: true });
    c.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") { e.preventDefault(); goto(current() + 1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); goto(current() - 1); }
    });
    addEventListener("resize", build);
    build();
  }

  reveal(); countUp(); progress(); menu(); scrollSpy(); contributions(); carousel(); live();
})();

// Gemara layer explorer: tap a number to show that layer's panel (all panels stay visible without JS)
(function () {
  const root = document.getElementById("layers");
  if (!root) return;
  const tabs = [...root.querySelectorAll("[role=tab]")], panels = [...root.querySelectorAll(".layer-panel")];
  const show = (n) => {
    tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.layer === n)));
    panels.forEach((p) => p.classList.toggle("on", p.dataset.layer === n));
  };
  tabs.forEach((t) => t.addEventListener("click", () => show(t.dataset.layer)));
  show("1");
})();
