# 27 Content inventory and URL map

> **Status:** PLANNED (2026-12-05). The phase 3 layout change moves pages; phases 4 to 7 write and rewrite them.
> **Product plan:** [README.md](README.md). **Layout:** [03-docs-platform.md](03-docs-platform.md).

This file lists every docs page today and where each one goes. Paths are under `apps/site/src/content/docs/` unless marked as repo docs (`docs/*.md`, published through their `section` frontmatter). URLs are `/docs/<section>/<slug>/`.

## Today's 18 pages

| Today (URL) | Source, lines | Reader | Goes to | Action | Phase |
| --- | --- | --- | --- | --- | --- |
| `/docs/get-started/introduction/` | `get-started/introduction.mdx`, 19 | Author | `/docs/get-started/what-openstudio-is/` | Rewrite (Educator, explanation) | 5 |
| `/docs/get-started/your-first-chart/` | `get-started/your-first-chart.mdx`, 34 | Author | `/docs/get-started/make-your-first-chart/` | Rewrite as the tutorial with W1 (sample walkthrough built in phase 3) | 3, 5 |
| `/docs/get-started/where-your-charts-are-saved/` | `get-started/where-your-charts-are-saved.mdx`, 48 | Author | same URL | Rewrite with captures | 5 |
| `/docs/editor/data/` | `editor/data.mdx`, 58 | Author | Split into `add-data/*` (five pages) | Split and rewrite | 5 |
| `/docs/editor/public-data/` | `editor/public-data.mdx`, 29 | Author | `/docs/add-data/find-public-data/` | Rewrite with W4 | 5 |
| `/docs/editor/visualize/` | `editor/visualize.mdx`, 55 | Author | Split into `make-the-chart/*` (chart type; highlight and color; axes, labels and sorting) | Split and rewrite | 6 |
| `/docs/editor/annotate/` | `editor/annotate.mdx`, 46 | Author | `/docs/make-the-chart/notes-and-text/` | Rewrite with W10 | 6 |
| `/docs/editor/tables/` | `editor/tables.mdx`, 38 | Author | `/docs/make-the-chart/tables/` | Rewrite with W11 | 6 |
| `/docs/editor/themes/` | `editor/themes.mdx`, 38 | Author | `/docs/style/use-a-theme/` and `/docs/style/make-your-house-theme/` | Split and rewrite | 6 |
| `/docs/editor/publish-and-embed/` | `editor/publish-and-embed.mdx`, 39 | Author | `/docs/share/export-an-image/` and `/docs/share/embed-on-your-site/` | Split and rewrite | 6 |
| `/docs/editor/assistant/` | `editor/assistant.mdx`, 48 | Author | `/docs/assistant/ask-the-assistant/` and `/docs/assistant/what-is-sent-where/` | Split and rewrite | 7 |
| `/docs/agents/working-with-an-agent/` | repo `docs/agents.md`, 114 | Automator | `/docs/agents/connect-an-agent/` (area Run) | Move the section to Run; keep the repo doc as source; add Codex and Cursor | 3 (move), 4 (content) |
| `/docs/local-mode/overview/` | repo `docs/local-mode.md`, 91 | Self-hoster | same URL (area Run) | Keep the source; add `--host`, folder layout, backups | 4 |
| `/docs/self-hosting/static-build/` | `self-hosting/static-build.mdx`, 71 | Self-hoster | same URL | Extend with per-host headers and the CSP header | 4 |
| `/docs/self-hosting/docker/` | `self-hosting/docker.mdx`, 55 | Self-hoster | same URL | Extend: compose example, domain limitation, plan 26 marker | 4 |
| `/docs/chart-types/list/` | `chart-types/list.mdx`, 20 | Reference | same | Unchanged | none |
| `/docs/operations/list/` | `operations/list.mdx`, 26 | Reference | same | Unchanged | none |
| `/docs/project-format/studio-json/` | `project-format/studio-json.mdx`, 88 | Reference | same | Unchanged | none |

## New pages

| URL | Area, section | Kind (Diátaxis) | Walkthrough or captures | Phase |
| --- | --- | --- | --- | --- |
| `/docs/add-data/paste-a-table/` | Use, add-data | How-to | W2 | 5 |
| `/docs/add-data/upload-a-file/` | Use, add-data | How-to | W3 | 5 |
| `/docs/add-data/find-public-data/` | Use, add-data | How-to | W4 | 5 |
| `/docs/add-data/check-columns/` | Use, add-data | How-to | W5 | 5 |
| `/docs/add-data/fix-cells-and-columns/` | Use, add-data | How-to | Captures | 5 |
| `/docs/add-data/shape-your-data/` | Use, add-data | How-to | W6, W6b | 5 |
| `/docs/add-data/prepare-your-data/` | Use, add-data | Explanation | One before-and-after table | 5 |
| `/docs/make-the-chart/choose-a-chart-type/` | Use, make-the-chart | How-to | W7 | 6 |
| `/docs/make-the-chart/highlight-and-color/` | Use, make-the-chart | How-to | W8 and captures | 6 |
| `/docs/make-the-chart/axes-labels-sorting/` | Use, make-the-chart | How-to | W9 | 6 |
| `/docs/style/make-your-house-theme/` | Use, style | How-to | Captures | 6 |
| `/docs/assistant/what-is-sent-where/` | Use, assistant | Explanation | One diagram | 7 |
| `/docs/choose-how-to-run/compare/` | Run, choose-how-to-run | Explanation | Comparison table | 4 |
| `/docs/local-mode/security-model/` | Run, local-mode | Explanation | none | 4 |
| `/docs/configuration/reference/` | Run, configuration | Reference | Generated flags table | 4 |
| `/docs/self-hosting/back-up-and-upgrade/` | Run, self-hosting | How-to | none | 4 |
| `/docs/configuration/troubleshooting/` | Run, configuration | How-to | none | 4 |

Totals after phase 7: 33 pages. Use OpenStudio has 21, of which 15 have a walkthrough (W1 to W15). Run OpenStudio has 9, counting the two repo docs. Reference has 3.

## Redirects

Every URL that changes gets a `301` in `apps/site/public/_redirects`, which `scripts/assemble-deploy.ts` copies to the deploy root. The entries are written in phase 3 for the moves and in the phase that splits a page for the splits. A split page redirects to its first successor. `apps/site/e2e/routes.spec.ts` (run by `playwright.routes.config.ts`) gets one case per redirect. The blog post's `related` ids and `DOCS_HOME` in `src/config.ts` move with them.

| From | To | Phase |
| --- | --- | --- |
| `/docs/get-started/introduction/` | `/docs/get-started/what-openstudio-is/` | 5 |
| `/docs/get-started/your-first-chart/` | `/docs/get-started/make-your-first-chart/` | 3 |
| `/docs/editor/data/` | `/docs/add-data/paste-a-table/` | 5 |
| `/docs/editor/public-data/` | `/docs/add-data/find-public-data/` | 5 |
| `/docs/editor/visualize/` | `/docs/make-the-chart/choose-a-chart-type/` | 6 |
| `/docs/editor/annotate/` | `/docs/make-the-chart/notes-and-text/` | 6 |
| `/docs/editor/tables/` | `/docs/make-the-chart/tables/` | 6 |
| `/docs/editor/themes/` | `/docs/style/use-a-theme/` | 6 |
| `/docs/editor/publish-and-embed/` | `/docs/share/export-an-image/` | 6 |
| `/docs/editor/assistant/` | `/docs/assistant/ask-the-assistant/` | 7 |
| `/docs/agents/working-with-an-agent/` | `/docs/agents/connect-an-agent/` | 3 |
| `/docs/<page>.md` (each above) | the new `.md` | same as the page |

Until a phase rewrites a page, the old page stays where it is with its old content. Each phase moves only the pages it rewrites, so no URL is ever empty.

## Things outside `/docs/` that link in

| Where | Link | Update in |
| --- | --- | --- |
| `src/config.ts` `DOCS_HOME`, footer "Make your first chart" | `/docs/get-started/make-your-first-chart/` (the page phase 3 rewrites with W1) | 3 |
| Landing `copy.ts` run section and CTAs | docs URLs | the phase that moves the target |
| Blog `introducing-openstudio.md` `related` | docs ids | same |
| Editor `apps/web` | none today (grep for `steamfield.io/docs` and `'/docs/` found nothing on 2026-12-05) | none |
| `e2e/search.spec.ts` | the local-mode page title and ranking | 3 |
| `llms.txt`, sitemap | generated | none |
