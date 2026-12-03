# OpenStudio

A browser-based visualization editor and interactive demo of [OpenChart](https://github.com/tryopendata/openchart). Import your data, prepare it, design a chart, table or map, and download the result. The hosted editor runs the complete editor locally in your browser, with no account or backend.

**[Open OpenStudio](https://studio.steamfield.io/)** · [Authoring guide](docs/authoring.md) · [Changelog](CHANGELOG.md) · [OpenChart library](https://github.com/tryopendata/openchart)

## What you can do

- Explore eight sample documents or import CSV, TSV, OpenChart JSON and Studio project backups.
- Search public datasets on the new-chart screen and have the assistant shape one into a chart, using an OpenData account and your own model key.
- Edit values and field types, filter rows, calculate explicit grouped summaries, and replace a dataset while retaining its design.
- Compose bars, lines, areas, scatterplots, lollipops, intervals, histograms and tables; edit axes, colors, labels, facets and annotations.
- Configure table columns, inline visuals, search and phone layouts; inspect map joins, palettes and zoom.
- Inspect exact observations, compare values, preview Phone, Tablet and Desktop widths, and use chart suggestions and the Publish step's checks.
- Undo and redo named edits, keep charts in your browser library, and download project backups, JSON, SVG, PNG and CSV.

The editor has three steps, Data, Visualize and Publish. Each chart edit runs as a validated operation. The Undo and Redo controls name the edit, for example “Undo: change chart type to Lines.” If an imported spec falls outside the editor's chart types, **Custom chart** appears in Chart type and Refine. The chart still draws, and Annotate and Layout remain available. [Authoring guide](docs/authoring.md)

## Your data

OpenStudio parses CSV, TSV and JSON files locally and keeps your chart library in this browser's IndexedDB (`openstudio`) for the current profile and origin. On the first save, OpenStudio requests persistent storage (`navigator.storage.persist()`) so the browser is less likely to evict saved charts, though private browsing, clearing site data or switching browsers or hosts can still remove or hide the library. If IndexedDB cannot open, OpenStudio falls back to in-memory storage and warns that charts are not being kept.

Use **Back up all** on the library to download a `.zip` archive of every non-deleted chart (in several parts, `-part-2.zip` and on, when the library is over 500 charts or 100 MB) (`.studio.json` for readable charts and `.raw.json` for damaged or newer ones), and **Import projects** to restore `.studio.json`, `.json` and backup `.zip` files as new charts (up to 500 files and 100 MB per zip, the same for loose files together, and 20 MB per file). Use **Download project** to keep a single chart's source data, recipe, visualization and published-data policy in a version 2 `.studio.json` file. OpenStudio upgrades version 1 projects when it opens them. A damaged chart's library row offers **Download raw file** to recover its original text.

One tab owns an open chart at a time; opening the same chart in a second tab shows it read-only until you choose **Take over** or close the first tab, and open library tabs refresh when another tab saves. Hiding a tab flushes pending edits, but closing a tab mid-save can lose the last edit.

Publish shows which columns and prepared rows the CSV download contains. For example, it can say “What leaves with the chart: the Year and Rate columns, 10 rows. The Note column stays in this project.”

Plain CSV/TSV/JSON imports accept up to **5 MB and 20,000 rows**. Studio project backups accept **20 MB**. There are no cloud projects, accounts, collaborative sessions, public share links or publishing APIs. You can publish downloaded artifacts through your own tools.

## Local mode

Run `bunx @opendata-ai/openstudio local` to save charts in `~/OpenStudio` as files.
See [local mode](docs/local-mode.md) for installation, Docker and shared-machine access.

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
STUDIO_TEST_PORT=6403 bunx playwright test   # another port, for a parallel run
```

On Linux CI, install browsers with `bunx playwright install --with-deps chromium`. The suite builds the static artifact and serves it, beneath `/openstudio/` when `STUDIO_TEST_BASE_PATH` is set, in one Playwright project, `studio-desktop`. Port 6008 must be free unless `STUDIO_TEST_PORT` names another. Browser reports and traces are written to ignored `playwright-report/` and `test-results/` directories.

## Deployment

The hosted editor is served by Cloudflare Workers static assets at [studio.steamfield.io](https://studio.steamfield.io/), from the root of its own host. A host of its own matters: browser storage is per origin, and the editor only remembers connected services (OpenRouter, OpenData) on an origin that serves nothing else. On a shared `*.github.io` origin it keeps them for the tab only.

Charts live in the browser's storage for the address they were made at, so charts made at the earlier `tryopendata.github.io/openstudio/` address don't appear here. To move them, open the old address, use **Back up all** on the library, then **Import projects** with that `.zip` at the new address. Keep the old address up until people have moved.

Cloudflare Workers Builds, connected to `steamfield/openstudio`, builds and deploys `main`. The Worker has no script: [`wrangler.jsonc`](wrangler.jsonc) serves `apps/web/dist` as static assets. Worker settings:

| Setting | Value |
| --- | --- |
| Build command | `bun run build` |
| Deploy command | `npx wrangler deploy` (reads `wrangler.jsonc`) |
| Root directory | (repository root) |
| Build variables | `BUN_VERSION=1.4.2`, `NODE_VERSION=24` |
| Custom domain | `studio.steamfield.io` |

The build needs no `STUDIO_CSP_SCRIPT_SRC`: at the root of its own host the default `script-src 'self'` is the editor's own files. [`apps/web/public/_headers`](apps/web/public/_headers) sets response headers. It adds no long-lived cache rule for `assets/`; Workers answers a missing file with a real 404 (there is no `index.html` fallback), and its default revalidation with an ETag keeps repeat loads cheap. The [CI workflow](.github/workflows/ci.yml) still checks every pull request and push to `main`; Cloudflare deploys independently of it, so keep `main` green. Roll back from the Worker's Deployments list in Cloudflare, or revert the commit on `main`.

Vite keeps `base: './'`: scripts, styles and the bundled font use relative URLs, so the build also works beneath a path. To serve it from another static host, serve the whole `apps/web/dist/` directory over HTTPS, cache hashed assets immutably and revalidate HTML. Beneath a path on a shared host, build with `STUDIO_CSP_SCRIPT_SRC=https://host/path/` so scripts are limited to the editor's own directory. Development, preview and QA servers are local tools.

## License

Application code is licensed under [Apache-2.0](LICENSE). The bundled fonts are licensed under the SIL Open Font License 1.1: [Inter](public/Inter-LICENSE.txt), [Schibsted Grotesk](public/SchibstedGrotesk-LICENSE.txt), [Newsreader](public/Newsreader-LICENSE.txt), [IBM Plex Mono](public/IBMPlexMono-LICENSE.txt) and eleven chart fonts listed in [NOTICE](NOTICE); those licenses are also included in the deployed site. See [NOTICE](NOTICE) for attribution.
