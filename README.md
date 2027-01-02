# OpenStudio

A browser-based visualization editor and interactive demo of [OpenChart](https://github.com/tryopendata/openchart). Import your data, prepare it, design a chart, table or map, and download the result. The hosted editor runs the complete editor locally in your browser, with no account or backend.

**[Open OpenStudio](https://studio.steamfield.io/app/)** · [Authoring guide](docs/authoring.md) · [Changelog](CHANGELOG.md) · [OpenChart library](https://github.com/tryopendata/openchart)

![The OpenStudio editor on its Visualize step: a line chart of annual revenue for five tech companies, 2019 to 2024, with each line labeled directly and a source line, beside the Refine panel for its axes and colors](docs/images/openstudio-editor.png)

To run it for your organization, with accounts, a shared library and published charts, see [Set it up for a team](https://studio.steamfield.io/docs/self-hosting/set-up-for-a-team/).

## What you can do

- Explore eight sample documents or import CSV, TSV, OpenChart JSON and Studio project backups.
- Search public datasets on the new-chart screen and have the assistant shape one into a chart, using an OpenData account and your own model key.
- Edit values and field types, filter rows, calculate explicit grouped summaries, and replace a dataset while retaining its design.
- Compose bars, lines, areas, scatterplots, lollipops, intervals, histograms, tables, choropleth maps and symbol maps; edit axes, colors, labels, facets and annotations.
- Configure table columns, inline visuals, search and phone layouts.
- Match place names or codes to world countries, US states, US counties, Europe countries or your own GeoJSON or TopoJSON boundaries, fix what did not match, and color the map on a continuous or stepped scale.
- Inspect exact observations, compare values, preview Phone, Tablet and Desktop widths, and use chart suggestions and the Publish step's checks.
- Undo and redo named edits, keep charts in your browser library, and download project backups, JSON, SVG, PNG and CSV.

The editor has three steps, Data, Visualize and Publish. Each chart edit runs as a validated operation. The Undo and Redo controls name the edit, for example “Undo: change chart type to Lines.” If an imported spec falls outside the editor's chart types, **Custom chart** appears in Chart type and Refine. The chart still draws, and Annotate and Layout remain available. [Authoring guide](docs/authoring.md)

## Your data

In the browser version, OpenStudio parses CSV, TSV and JSON files locally and keeps your chart library in this browser's IndexedDB (`openstudio`) for the current profile and origin. On the first save, OpenStudio requests persistent storage (`navigator.storage.persist()`) so the browser is less likely to evict saved charts, though private browsing, clearing site data or switching browsers or hosts can still remove or hide the library. If IndexedDB cannot open, OpenStudio falls back to in-memory storage and warns that charts are not being kept.

Start in **All charts**. Paste a table, drop a file, find public data or open a sample. Sample copies live in **Examples**. Use **New project** to group charts for a story. Moving a chart leaves its last edit time and history alone. Search by title, notes, source or column name. Press Cmd K or Ctrl K to jump to a chart or project from the editor.

**Back up all** downloads live charts, projects, filing and saved themes. Each zip holds up to 500 files and 100 MB of uncompressed data. Select all parts together in **Import projects** to restore the groups. Imported charts and projects get new IDs. **Download project** on a chart saves a single editable `.studio.json` file, including source data, recipe, visualization and published-data policy. A damaged or newer chart keeps its original text in a `.raw.json` backup. Deleted charts stay in **Trash** for 30 days unless removed sooner.

One tab owns an open chart at a time; opening the same chart in a second tab shows it read-only until you choose **Take over** or close the first tab, and open library tabs refresh when another tab saves. Hiding a tab flushes pending edits, but closing a tab mid-save can lose the last edit.

Publish shows which columns and prepared rows the CSV download contains. For example, it can say “What leaves with the chart: the Year and Rate columns, 10 rows. The Note column stays in this project.”

Plain CSV/TSV/JSON imports accept up to **5 MB and 20,000 rows**. Studio project backups accept **20 MB**. The browser library belongs to one browser profile. With a folder or self-hosted server, charts live in `charts/` and project membership lives in `.openstudio/projects.json`. In accounts mode the workspace shares projects. Only the creator or an admin can rename, archive or delete a project. A server with accounts can publish a chart to a public link. Everywhere else, download the chart and host it with your own tools.

## Local mode

Save charts in `~/OpenStudio` as files with Bun 1.4.2 and Node.js 24, building from a clone:

```sh
git clone https://github.com/steamfield/openstudio.git
cd openstudio
bun install --frozen-lockfile
bun run --cwd apps/api build
bun apps/api/dist/main.js local
```
See [local mode](docs/local-mode.md) for installation, Docker and shared-machine access.

### Charts in a site's repository

An agent can make charts in the repository of the site that draws them. Install the `openstudio` command from this clone, then set the site up once:

```sh
bun run install:local          # builds the binary and links it into ~/.local/bin
cd ~/my-site
openstudio init site/charts
```

`init` creates the chart folder with an `openstudio.json`, adds the `openstudio` server to the nearest `.mcp.json` and prints the command for Codex. Running it again changes nothing. Set `place` in `openstudio.json` to the line your pages use, such as `<ChartFigure chart="{id}" />`, and the Publish step offers it to copy with the chart's id filled in. The site reads the chart files with [the reader package](packages/reader/README.md).

`bun run install:local --dir <bin>` links the command into another folder. The link points into this clone, so keep the clone, and run the command again after pulling.

## Develop

Install Bun 1.4.2 and Node.js 24, then run:

```sh
bun install --frozen-lockfile
bun run dev                    # http://127.0.0.1:6007/
```

The interface is React with React Aria Components primitives in `apps/web/src/ui`, styled with Tailwind v4. `apps/web/src/styles/tokens.css` holds every design value; utilities in the TSX come first, then `@layer components` in `apps/web/src/styles/app.css`, then a `style` prop only for runtime values. [DESIGN.md](DESIGN.md) has the rules, and `#/specimen` (for example `http://127.0.0.1:6007/#/specimen`) shows every primitive in its states.

OpenStudio consumes pinned public OpenChart packages. It builds independently; an OpenChart checkout or library build is not required.

To add an edit, define it in its operation area under `packages/core/src/operations/` and test its undo label. To evaluate a sequence, add a project fixture and a JSON case, then run `bun run test -- evaluation`. [Adding an operation and an evaluation case](docs/authoring.md#add-an-operation)

```sh
bun run lint
bun run typecheck
bun run test
bun run build                  # apps/web/dist/
bun run preview                # http://127.0.0.1:6008/
```

For the production browser suite:

```sh
bunx playwright install chromium
STUDIO_TEST_BASE_PATH=/openstudio/ bun run test:e2e
STUDIO_TEST_PORT=6403 bunx playwright test   # a fixed port, to look at the build yourself
```

On Linux CI, install browsers with `bunx playwright install --with-deps chromium`. The suite builds the static artifact and serves it, beneath `/openstudio/` when `STUDIO_TEST_BASE_PATH` is set, in one Playwright project, `studio-desktop`. The server takes a free port, or the one in `STUDIO_TEST_PORT`, so several runs can go at once; `STUDIO_TEST_RUN_NAME` then gives each its own report folders. Browser reports and traces are written to ignored `playwright-report/` and `test-results/` directories.

## Deployment

To host OpenStudio yourself, follow [Set it up for a team](https://studio.steamfield.io/docs/self-hosting/set-up-for-a-team/). It links to the Kubernetes, AWS and CDN pages, and the files they use are in [`deploy/`](deploy/). Running a separate instance for each of several customers is covered in [Hosting for customers](docs/hosting-for-customers.md). The rest of this section is about this project's own site.

[studio.steamfield.io](https://studio.steamfield.io/) is one Cloudflare Workers static assets deploy: the site (`apps/site`: landing page, `/docs/`, `/blog/`) at the root and the editor at [`/app/`](https://studio.steamfield.io/app/). They share the origin on purpose: browser storage is per origin, so charts saved when the editor was at the root still open at `/app/`. The editor only remembers connected services (OpenRouter, OpenData) on an origin that runs nothing but our own code, so no page on the host loads a third-party script: every site page's policy is `script-src 'self'` plus a hash for each inline script (and `'wasm-unsafe-eval'` for search), and the editor keeps its own policy, limited to `/app/`. On a shared `*.github.io` origin the editor keeps connected services for the tab only.

Charts live in the browser's storage for the address they were made at, so charts made at the earlier `tryopendata.github.io/openstudio/` address don't appear here. To move them, open the old address, use **Back up all** on the library, then **Import projects** with that `.zip` at the new address. Keep the old address up until people have moved.

Links from before the editor moved keep working. `/#/chart/<id>` and every other editor hash route land on `/app/#/...` through a small script at the top of the landing page's head, right after its script policy (`apps/site/src/scripts/legacy-hash.ts`), since the hash never reaches the server. A forwarded visit sends no analytics. Sign-ins started before the move that return to `/opendata-callback.html` or `/openrouter-callback.html`, or the same paths without `.html`, are redirected (301) to the same page under `/app/` with their query.

Cloudflare Workers Builds, connected to `steamfield/openstudio`, builds and deploys `main`. The Worker has no script: [`wrangler.jsonc`](wrangler.jsonc) serves `apps/site/dist` as static assets, with the site's `404.html` for an unknown path. Worker settings:

| Setting | Value |
| --- | --- |
| Build command | `bun run build:deploy` |
| Deploy command | `npx wrangler deploy` (reads `wrangler.jsonc`) |
| Root directory | (repository root) |
| Build variables | `BUN_VERSION=1.4.2`, `NODE_VERSION=24`, `PUBLIC_POSTHOG_KEY=<the PostHog project key>` (a build variable, not a Worker variable: the site reads it at build time). Workers Builds sets `WORKERS_CI_BRANCH` itself, and a `main` build without the key fails. CI builds the same way with a probe key. |
| Custom domain | `studio.steamfield.io` |

Neither sign-in needs registering. OpenData's connect flow accepts any https callback and binds the key to the callback's origin, which is still `https://studio.steamfield.io`, so keys connected before the move keep working. OpenRouter's PKCE sign-in takes the callback with each request.

Preview and version URLs (`*.workers.dev`) serve the site, but the editor there loads no script: its policy allows scripts from `https://studio.steamfield.io/app/` only. Check the editor on `studio.steamfield.io` itself, or locally with the routes spec below.

`bun run build:deploy` builds the editor with `STUDIO_CSP_SCRIPT_SRC=https://studio.steamfield.io/app/`, builds the site with its acceptance tests, then runs [`scripts/assemble-deploy.ts`](scripts/assemble-deploy.ts), which copies `apps/web/dist` into `apps/site/dist/app/`. Workers reads `_headers` and `_redirects` only at the root of the deployed folder, so the script leaves out the editor's `_headers`, and [`apps/site/public/_headers`](apps/site/public/_headers) carries the editor's rules for `/app/*`: `X-Frame-Options: SAMEORIGIN` in place of the site's `DENY`, and `X-Robots-Tag: noindex`, since the site's pages are the canonical ones. Redirects are in [`apps/site/public/_redirects`](apps/site/public/_redirects). Neither file adds a long-lived cache rule for the editor's `assets/`; Workers answers a missing file with a real 404 (there is no `index.html` fallback), and its default revalidation with an ETag keeps repeat loads cheap.

`bun test scripts/assemble-deploy.test.ts` covers the assembly. To check the whole deploy before pushing, build it as production does, `WORKERS_CI_BRANCH=main PUBLIC_POSTHOG_KEY=phc_ci_probe bun run build:deploy`, then run `bunx playwright test -c playwright.routes.config.ts` from `apps/site`. It serves the assembled folder with `wrangler dev` over HTTPS and points Chromium's `studio.steamfield.io` at it, so the production script policies apply unchanged; nothing reaches the real host, and PostHog is stubbed. The [CI workflow](.github/workflows/ci.yml) still checks every pull request and push to `main`; Cloudflare deploys independently of it, so keep `main` green. Roll back from the Worker's Deployments list in Cloudflare, or revert the commit on `main`.

Vite keeps `base: './'`: scripts, styles and the bundled font use relative URLs, so the editor's build works at the root or beneath a path. To host the editor yourself, `bun run build` and serve the whole `apps/web/dist/` directory over HTTPS, cache hashed assets immutably and revalidate HTML; it needs no `STUDIO_CSP_SCRIPT_SRC` at the root of its own host, where the default `script-src 'self'` is the editor's own files. [`apps/web/public/_headers`](apps/web/public/_headers) sets its response headers on a Workers deploy of the editor alone. Beneath a path on a shared host, build with `STUDIO_CSP_SCRIPT_SRC=https://host/path/` so scripts are limited to the editor's own directory. Development, preview and QA servers are local tools.

## License

Application code is licensed under [Apache-2.0](LICENSE). The bundled fonts are licensed under the SIL Open Font License 1.1: [Inter](public/Inter-LICENSE.txt), [Schibsted Grotesk](public/SchibstedGrotesk-LICENSE.txt), [Newsreader](public/Newsreader-LICENSE.txt), [IBM Plex Mono](public/IBMPlexMono-LICENSE.txt) and eleven chart fonts listed in [NOTICE](NOTICE); those licenses are also included in the deployed site. See [NOTICE](NOTICE) for attribution.
