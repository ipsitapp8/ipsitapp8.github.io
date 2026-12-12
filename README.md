# ipsita-site

Personal portfolio: selected projects, every open-source contribution, and technical write-ups.

- `npm run sync` pulls PRs, issues and repositories from GitHub (needs the `gh` CLI, logged in)
- `npm run build` builds the static site into `dist/`
- `npm run dev` builds and serves it at http://localhost:4173
- `npm test` builds, then checks data, links and the filters in a headless browser

The home page also refreshes its numbers and contribution list from GitHub's public API when opened.
A scheduled GitHub Action re-runs the sync and rebuilds the site every 6 hours.
Content lives in `content/`, settings in `site.config.json`.
