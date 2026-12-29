# Test map

Where every test lives. Find a feature in the first table, open the folders it names, then search inside them by the behavior's visible text or operation name. To add a test, put it in the folder that already covers the feature, at the layer `.claude/rules/testing.md` picks.

`scripts/test-layout.test.ts` keeps this page true: it fails when a folder holds tests and is missing from "Every folder", when a listed folder holds none, when a test file passes 800 lines, or when two test files in one app or package share a name (unless outside the editor and each is named for the module beside it).

## How files are laid out

- In `packages/*/src`, `apps/web/src` and `apps/site/src` a test sits beside the module or component it covers and is named for it: `operations/columns.ts` is tested in `operations/columns-*.test.ts`, `ui/Dialog.tsx` in `ui/Dialog.browser.test.tsx`. Editor flows that drive the whole app sit in the folder of the feature whose screen they use.
- `apps/api/tests`, `apps/site/tests`, `apps/site/e2e` and `e2e` hold only tests, grouped one folder per domain (`e2e` stays flat, with domain prefixes).
- No test file is over 800 lines. A feature with more cases has several files that share its name as a prefix, one per group of behaviors: `assistant-session-edits`, `assistant-session-keys`, `assistant-session-recovery`. Search for the prefix to see them all.
- Setup that several of a feature's files share is in `<feature>.test-support.ts(x)` beside them. Harness helpers shared across features are in `apps/web/src/test/`, `apps/api/tests/helpers/`, `apps/site/src/test/`, `e2e/support/` and `packages/core/test/`.
- There are no `*-regressions` files. A case found in review goes in the feature's own file.

Suffixes say how a file runs: `*.test.ts` is Vitest in Node (or `bun test` under `apps/api` and `scripts`), `*.browser.test.tsx` is Vitest in Chromium, `*.spec.ts` is Playwright against a build. `docs/testing.md` has the commands.

## Find tests by feature

| Feature | Node | Browser | Server (`bun test`) | Playwright |
| --- | --- | --- | --- | --- |
| Import, paste and reading cells | `packages/core/src/import`, `packages/core/src/reading`, `packages/core/src/table` | `apps/web/src/steps/data`, `apps/web/src/library` | | `e2e/studio.spec.ts`, `e2e/xlsx-upload.spec.ts` |
| Opening a chart from a link | `packages/core/src/chart-link`, `apps/web/src/app` (`routes`) | `apps/web/src/library` (`OpenLinkScreen`), `apps/web/src/app` (`link-after-sign-in`) | `apps/api/tests/pages`, `apps/api/tests/public-mode` | `e2e/open-link.spec.ts`, `e2e/open-link-sign-in.spec.ts`, `apps/site/e2e/routes.spec.ts` |
| Operations, the recipe and undo | `packages/core/src/operations`, `packages/core/src/recipe`, `packages/core/src/refine`, `packages/core/src` (history, project), `apps/web/src/editor/state` | `apps/web/src/editor`, `apps/web/src/editor/commands`, `apps/web/src/steps/data`, `apps/web/src/steps/visualize/*` | | |
| Chart types and the gallery | `packages/core/src/chart-types` | `apps/web/src/steps/visualize/chart-type`, `apps/web/src/editor/canvas` | | |
| Refine, Annotate and Layout | `packages/core/src` (`annual-continuity`), `packages/core/src/refine`, `packages/core/src/operations` (`refine-*`, `annotat*`, `axis-*`) | `apps/web/src/steps/visualize/refine`, `.../annotate`, `.../layout` | `apps/api/tests/mcp` (`chart-tools-annual`) | |
| Maps and boundaries | `packages/core/src/geography`, `packages/core/src/operations` (`map-*`), `packages/geography/src`, `packages/geography/test` | `apps/web/src/steps/visualize/refine/map`, `apps/web/src/charts` (`geography-*`), `packages/mount/src` (`map-*`) | `apps/api/tests/mcp` (`map-*`, `uploaded-*`) | `e2e/maps.spec.ts` |
| Timed sequences | `packages/core/src/operations/sequence.test.ts`, `packages/core/src/embed-document.test.ts`, `packages/core/src/assistant/context-settings.test.ts`, `packages/core/src/assistant/figures.test.ts`, `packages/assistant/src/loop-suggestions-and-operations.test.ts` | `apps/web/src/editor/SequenceSteps.browser.test.tsx`, `apps/web/src/editor/SequenceViewEditor.browser.test.tsx`, `apps/web/src/steps/publish/ImageSectionMeasurement.browser.test.tsx`, `apps/web/src/assistant/hand-editable.browser.test.tsx`, `packages/mount/src/mount-drawing-and-export.browser.test.ts`, `packages/embed/src/runtime-charts-and-tables.browser.test.ts` | `apps/api/tests/mcp/change-tools.test.ts`, `apps/api/tests/mcp/render.test.ts` | `e2e/embed.spec.ts` |
| The canvas and preview | `packages/core/src` (`canvas-edit`, `spec-kind`) | `apps/web/src/editor/canvas`, `packages/mount/src` | | |
| Library, projects, saving and storage | `packages/library/src`, `packages/library/test`, `apps/web/src/store`, `packages/core/src/project-format` | `apps/web/src/library`, `apps/web/src/charts` | `apps/api/tests/file-store`, `apps/api/tests/http-store`, `apps/api/tests/backup` | `e2e/library.spec.ts`, `e2e/local-mode.spec.ts`, `e2e/backup.spec.ts` |
| Autosave, live sync and outside changes | `apps/web/src/editor/state` | `apps/web/src/editor` (`autosave-*`, `live-*`, `outside-change-*`), `apps/web/src/charts` (`chart-session-*`, `events-stream`) | `apps/api/tests/events` | `e2e/two-tabs.spec.ts`, `e2e/local-mode.spec.ts` |
| Social sizes and saved placements | `packages/core/src/social-*`, `packages/core/src/operations/social-*`, `packages/core/src/project-format/social-*`, `apps/web/src/editor/state/social-*` | `apps/web/src/editor/Social*`, `apps/web/src/editor/commands/social-render*` | `apps/api/tests/http/chart-size-layouts.test.ts`, `apps/api/tests/mcp/social-layouts.test.ts`, `packages/library/test/describe-chart-store.ts` | `e2e/social-sizes.spec.ts` |
| Saved charts in site builds | `packages/reader/src` | | `apps/api/tests/release/reader-package.test.ts` | |
| Publish: image, embed and data | `packages/embed/src`, `packages/embed/test`, `packages/core/src` (`embed-*`, `export-options*`, `shipped-data`, `publication`), `packages/core/src/render-report` | `apps/web/src/steps/publish`, `apps/web/src/editor/commands` (`image-export-*`, `embed-maps`) | `apps/api/tests/mcp` (`chart-tools-read`) | `e2e/local-mode.spec.ts` (MCP and actual downloads), `e2e/embed.spec.ts`, `e2e/embed-themes.spec.ts`, `e2e/table-export.spec.ts` |
| Themes and fonts | `packages/core/src/theme`, `apps/web/src/store` (`theme-contract`, `folder-theme-store`) | `apps/web/src/theme-editor`, `apps/web/src/themes` | `apps/api/tests/theme-store`, `apps/api/tests/theme-routes`, `apps/api/tests/http-theme-store` | `e2e/themes.spec.ts`, `e2e/theme-files.spec.ts` |
| The assistant | `packages/assistant/src`, `packages/assistant/src/adapters`, `packages/assistant/eval`, `packages/core/src/assistant` | `apps/web/src/assistant`, `apps/web/src/admin/assistant` | `apps/api/tests/assistant-proxy` | `e2e/assistant-*.spec.ts` |
| Find public data (OpenData) | `packages/core/src/opendata`, `apps/web/src/opendata` (`client-*`, `tools-*`) | `apps/web/src/opendata`, `apps/web/src/assistant` (`find-data-*`), `apps/web/src/library`, `apps/web/src/steps/data`, `apps/web/src/steps/publish` | `apps/api/tests/mcp` (`pending-data`, `chart-tools-read`), shared store contract | `e2e/opendata-connect.spec.ts`, `e2e/accounts.spec.ts` (private search after sign-out or a session change) |
| MCP server | | | `apps/api/tests/mcp` | |
| Accounts, members and admin | | `apps/web/src/accounts`, `apps/web/src/admin`, `apps/web/src/library/account-menu` | `apps/api/tests/accounts`, `apps/api/tests/routes/accounts`, `apps/api/tests/pages`, `apps/api/tests/presence` | `e2e/accounts.spec.ts`, `e2e/account-pages.spec.ts`, `e2e/account-menu.spec.ts` |
| Local server, CLI and release | | | `apps/api/tests/cli`, `apps/api/tests/local-mode`, `apps/api/tests/http`, `apps/api/tests/release`, `apps/api/tests/docker` | `e2e/local-mode.spec.ts` |
| Shared UI components | | `apps/web/src/ui` | | |
| Site, docs and landing demos | `apps/site/src/lib`, `apps/site/tests` | `apps/site/src/components`, `apps/site/src/demo`, `apps/site/src/docs-demos` | | `apps/site/e2e`, `e2e/docs-demo-labels.spec.ts` |
| Import and folder rules | `packages/*/src/*-boundary.test.ts`, `apps/web/src/test` (`folder-boundary`, `workspace-boundary`), `apps/site/src/site-boundary.test.ts` | | `apps/api/tests/boundaries` | |

## Assistant journeys

These tests use scripted model and OpenData responses. Browser file names below are in `apps/web/src/assistant/` unless a path is given.

| Starting chart | Tests that cross the steps |
| --- | --- |
| New accounts draft | `e2e/opendata-connect.spec.ts` checks “the same tab restores its question and waits for Send” and separate popups. `apps/web/src/opendata/find-data-screen-draft.browser.test.tsx` counts drafts. `request-disclosure.browser.test.tsx` compares the first request and follow-up to the preview. `find-data-session-plan.browser.test.tsx` accepts fetched rows once. These use simulated consent. A real OpenData login and the full unemployment search still need a provider pass. |
| U, monthly unemployment with rows off | “U shares only for the April note” in `author-journey.browser.test.tsx` checks sharing, the 36-to-48-month extension, title history and automatic alt text. `find-data-continuation.browser.test.tsx` covers reopening, `assistant-rows-default.browser.test.tsx` covers a shared public refresh and `apps/web/src/steps/visualize/annotate/TextSection.browser.test.tsx` checks the embed fallback. |
| I2, income without a year column | “I2 uses the accepted filter” in `income-journey.browser.test.tsx` checks the suggestion and reopens the optional revision without repeating the query. `find-data-continuation.browser.test.tsx` covers the original request and confirmed follow-up. |
| I3, income with a year column | “I3 keeps the five bars” in `income-journey.browser.test.tsx` follows the same states into a table and edits the selected heading. `find-data-cohort.browser.test.tsx` blocks different states. `find-data-import-options.browser.test.tsx` covers line conversion and removal approval. |
| R, regional sales with rows off | “R restores the color draft” in `regional-journey.browser.test.tsx` follows a local tie through a title edit, reopening and canceling a highlight. `assistant-compare.browser.test.tsx` covers all four rows and sharing recovery, `assistant-proposed-edit.browser.test.tsx` covers exact colors and `assistant-draft.browser.test.tsx` checks chart isolation. |

See [provider checks](testing.md#assistant-provider-checks) for model wording and tool choice.

## Every folder

### packages/core (node)

| Folder | Covers |
| --- | --- |
| `packages/core/src` | Root modules: the project and its fidelity, history and undo, documents, new charts, prepare, embed documents, export options, shipped data, number formats, spec kinds, canvas edits, axis ticks, annotation placement, and `core-boundary` (core imports none of our packages). |
| `packages/core/src/assistant` | The assistant's context, the `compute_rows` and `compare_values` tools, figure checks, withheld columns, suggestions, find-data, the transcript and tool schemas. |
| `packages/core/src/assistant/tool-specs` | Operation tool schemas for the refine and structure groups. |
| `packages/core/src/changed-parts` | Naming what differs between two versions of a chart: every operation, every saved key, the wording and what only looks different. |
| `packages/core/src/chart-link` | Reading a chart out of a link: its parameters, both encodings, the size limit and every refusal. |
| `packages/core/src/chart-types` | The chart-type registry, assignment, carry-over, derive, the gallery and suggestions, bars, lines, columns, choropleth (`maps-*`) and symbol maps (`symbol-map-*`). |
| `packages/core/src/evaluation` | Assistant evaluation cases and their runner. |
| `packages/core/src/geography` | Matching places to regions and Region id keys, map data checks (`data-checks-*`), coverage (`map-data`) and legend values (`colored-rows`), attaching and saving bundled boundaries (`reference-*`), the feature index and shipped keys. |
| `packages/core/src/import` | Importing delimited and pasted tables, and import limits. |
| `packages/core/src/opendata` | OpenData query outlines, accepted source fingerprints, period evidence, import plans and result validation. |
| `packages/core/src/operations` | Every operation, one family per file prefix: `map-*`, `columns-*`, `annotat*`, `axis-*`, `refine-*`, `recipe-*`, `should-*`, `source-*`, `table-*`, chart type, layout, publish, plus `apply` and refusals. |
| `packages/core/src/project-format` | Parsing, migrating (v1, render) and saving project files, annotation ids, data origin and source reading. |
| `packages/core/src/reading` | Reading cells and columns: dates, numbers, alternatives, column detection, summary and usage. |
| `packages/core/src/recipe` | Recipe steps and the runner: filter, stack, sort, summarize, parser and legacy steps. |
| `packages/core/src/recipe/kinds` | The step-kind registry and the derive kind. |
| `packages/core/src/refine` | Refine controls, category order, label examples, orientation, readers and round trips. |
| `packages/core/src/render-report` | The text report of a render: layout, validation, text and panels, sizes and symbol-map warnings. |
| `packages/core/src/table` | Table columns, cell fit, image links and phone fit. |
| `packages/core/src/theme` | Built-in themes, the chart theme, theme files, locales and theme checks. |
| `packages/core/test` | The JSON-pointer helper and the theme sample sheet. |
| `packages/core/test/fixtures` | The Refine project fixtures stay valid. |
| `packages/core/test/generate` | The fixture generator: seeds, data tables and their CSV, every chart type as a valid project, map places and themes. |

### Other packages (node unless marked)

| Folder | Covers |
| --- | --- |
| `packages/assistant/src` | The reply loop (`loop-*`: streaming and abort, suggestions and operations, refusals, unknown tools, `compute_rows`, limits, candidates and find-data modes), the proxy client, schema lowering and the package's import boundary. |
| `packages/assistant/src/adapters` | The OpenAI chat, Anthropic messages and Gemini adapters: errors, finish reasons, streaming, models and keys, recorded streams. |
| `packages/assistant/test` | Provider list, the scripted client and SSE replay helpers. |
| `packages/assistant/eval` | The model-evaluation CLI: case files, patch specs, review commands and runner, `run-model-case` and the report. |
| `packages/geography/src` | Loading bundled boundary sets (US counties, Europe), name tables and the names index, arc subsets, uploaded boundaries and the package's import boundary. |
| `packages/geography/test` | Matching places against real boundary sets end to end: columns, match rate, near matches, warnings, uploaded projects, a full choropleth, and the fixture generator's places held to the real sets. |
| `packages/library/src` | Chart and theme stores over HTTP and in memory, the wire format and errors, events, derived meta, locations and thumbnails. `packages/library/test` holds the shared store contracts the stores run (`describe-chart-store.ts`, `describe-theme-store.ts`). |
| `packages/mount/src` | Browser: `mountVisualization` for charts, tables and maps: drawing and export, dark mode, mark click handling, selection focus, map kinds, region focus and names, size key, upload fit. |
| `packages/embed/src` | Browser: the embed runtime (charts and tables, maps, display options, height) and the loader. |
| `packages/embed/test` | The built embed folder: manifest, hashes and gzip budgets. |
| `packages/reader/src` | Node tests for saved chart projection, query origin, alt text, theme, sequences, maps and typed refusals. |

### apps/web (browser unless the file is `*.test.ts`)

| Folder | Covers |
| --- | --- |
| `apps/web/src/accounts` | The accounts API client, the signed-in account hook and the accounts server's sessions and proxy isolation. |
| `apps/web/src/admin` | Members, invitations, access requests, organization sign-in and publication controls. |
| `apps/web/src/admin/assistant/settings` | Admin assistant settings: catalogs, keys, model allowances, policy refusals. |
| `apps/web/src/admin/assistant/usage` | Assistant usage views, limits and refusals. |
| `apps/web/src/admin/system` | The system admin screen: storage sizes, backup refresh and refusals. |
| `apps/web/src/app` | The app shell: routes, lazy surfaces, preload reload and startup failures. |
| `apps/web/src/assistant` | The assistant panel and session (`assistant-session-*`: edits, copy, connection, keys, requests, recovery, autosave), conversation, setup card, organization keys, candidates, new-chart suggestions and find-data (`find-data-*`). |
| `apps/web/src/assistant/keys` | The key vault, OpenRouter sign-in and the OpenData key. |
| `apps/web/src/charts` | Chart sessions (`chart-session-*`: open and save, failures, outside and agent changes), the chart lock, bootstrap, reversible project and batch actions, import and backup, library events and the events stream, and loading boundaries (`geography-*`). |
| `apps/web/src/editor` | Editor-wide flows: autosave, outside and live changes, Last agent edit, notices, navigation and leaving a chart, viewer and local mode, storage full, undo shortcuts, the top bar and panel layout. |
| `apps/web/src/editor/canvas` | The chart preview: zoom, resize, clicked marks, selection, focus, observations, the repeats banner, renderer identity and symbol names. |
| `apps/web/src/editor/commands` | Running operations and commands: `one-path` (the single writer), the assistant call, boundary presses, image export of maps, embed maps, importing, repeat fixes and the seeded theme. |
| `apps/web/src/editor/state` | The editor reducer (Node): document, UI and saving, assistant, per-chart reset, personal size persistence, boundaries attached, selectors and source data. |
| `apps/web/src/library` | The library and new-chart screens, project filing, search and filters, selection, Trash, the quick switcher, backup of projects and themes, OpenData snapshot review, opening a chart from a link, import links, public titles, same-title copies, thumbnails, notices and locked charts. |
| `apps/web/src/library/account-menu` | The account menu: password, tokens and assistant usage. |
| `apps/web/src/library/publication` | Library publication status and the unpublish-before-delete guard. |
| `apps/web/src/opendata` | The OpenData client and host tools (Node, `client-*`, `tools-*`), Find public data (`find-data-screen-*`, `find-data-search-*`), connecting and sandbox links. |
| `apps/web/src/steps` | The shared text field and field options used by every step. |
| `apps/web/src/steps/data` | The Data step: import dialog, xlsx, paste, the grid, columns, the recipe and its wording, filters, stacking, cell errors, refusals and waiting controls. |
| `apps/web/src/steps/data/grid` | Grid selection and cell draft identity. |
| `apps/web/src/steps/publish` | The Publish step: hosted publication, corrections, reader links, takedowns, Embed (`EmbedSection*`), Image (`ImageSection*`), Get the data, checks and alt text, export errors, uploaded fonts and fixing with the assistant. |
| `apps/web/src/steps/visualize/annotate` | The Annotate tab: notes, placement tools, tooltips, text and source. |
| `apps/web/src/steps/visualize` | Switching Visualize tabs after scrolling the inspector. |
| `apps/web/src/steps/visualize/chart-type` | The Chart type tab: the gallery, Columns and Values, the geography picker, uploaded boundaries and the symbol-map picker. |
| `apps/web/src/steps/visualize/layout` | The Layout tab covers theme, dark mode, sequence requirements and output. |
| `apps/web/src/steps/visualize/refine` | The Refine tab: axes, labels, bars, lines, mark actions, colors, sorting, legend, table columns and the format builder. |
| `apps/web/src/steps/visualize/refine/map` | Refine for maps: the Color, Match, Symbols, Readers and Geography sections. |
| `apps/web/src/steps/visualize/refine/map/match` | Match helpers and duplicate repair previews, including source edits and reader columns (Node). |
| `apps/web/src/store` | The IndexedDB chart and theme stores, capacity, the store contract, and the served folder's settings and theme (Node). |
| `apps/web/src/styles` | Design rules over the app's CSS. |
| `apps/web/src/test` | The harness's own checks and repo-wide checks: folder and workspace import rules, workspace versions, refusal agreement, the CSP and embed assets, the local server and `renderStudio` seeding. |
| `apps/web/src/theme-editor` | The theme editor: editing, brand, fonts, the import dialog, conflicts, apply to all and typography. |
| `apps/web/src/themes` | The theme library, server themes, theme assets, backup and events. |
| `apps/web/src/ui` | Shared UI components: dialogs, menus, inputs, grids, overlays, palettes and status. |

### apps/api (`bun test`)

| Folder | Covers |
| --- | --- |
| `apps/api/src` | Error and logging helpers beside their source. |
| `apps/api/tests/accounts` | Publication rendering, disk and S3 storage, cache purge and recovery, SMTP delivery and accounts mode's clock through server startup, purge, backups and MCP, streams, stream pruning and the shared fixture. |
| `apps/api/tests/accounts/attribution` | Attributed chart writes: authors, the attributed store, assistant records, events, maps, pruning and purge races. |
| `apps/api/tests/accounts/config` | Accounts configuration: SMTP, OpenID Connect, the database, start lines and the process. |
| `apps/api/tests/accounts/identity` | Users, sessions, setup, password rules, backoff and input checks. |
| `apps/api/tests/accounts/links` | Invite links, invite revocation and agent tokens. |
| `apps/api/tests/accounts/member-scope` | What a member's MCP tools can reach. |
| `apps/api/tests/accounts/mode` | The server in accounts mode: charts, publishing, public reader headers, events, the guard, routes, pages, OpenAPI, MCP links, sign-out and logging. |
| `apps/api/tests/assistant-proxy` | The assistant proxy's keyring and usage week. |
| `apps/api/tests/assistant-proxy/settings` | Proxy settings: access, catalogs, keys, limits, policy, requests and validation. |
| `apps/api/tests/assistant-proxy/turn` | A proxied turn: streams, lifecycle, concurrency, refusals, error logging, usage limits and reports. |
| `apps/api/tests/background` | A folder's background server: finding, starting, joining and stopping it, and stopping when idle. |
| `apps/api/tests/backup` | Backup and restore: the command, routes, snapshots, streams, holds and recovery. |
| `apps/api/tests/boundaries` | Probes the server's Biome import-rule plugin. |
| `apps/api/tests/cli` | The CLI: arguments, help pages, startup, lifecycle, asset checks, the local token and folder failures. |
| `apps/api/tests/db` | Database migrations and the Better Auth schema. |
| `apps/api/tests/deploy` | The image workflow's tags, and the Compose file, example settings, Kubernetes manifest and AWS template. |
| `apps/api/tests/docker` | The Docker image (outside the gate, `bun run test:docker`). |
| `apps/api/tests/docs` | Docs that name CLI flags match the CLI. |
| `apps/api/tests/events` | The events stream: writes, the stream, the folder watcher and lifecycle. |
| `apps/api/tests/file-store` | The file chart store: the folder lock, large uploads, origins, transient agent edit summaries, the record of what a person set, review and assistant files. |
| `apps/api/tests/folder-settings` | Folder defaults, theme paths, replacement saves and recovery after invalid settings. |
| `apps/api/tests/helpers` | Process and polling helpers, declared upstream requests and refusals. |
| `apps/api/tests/http` | The public HTTP contract through `app.request()` and the real server on a socket. |
| `apps/api/tests/http-store` | The HTTP chart store contract over the file store, and keepalive. |
| `apps/api/tests/http-theme-store` | The HTTP theme store contract over the file theme store. |
| `apps/api/tests/local-mode` | Local mode: guards, assets, the dev proxy and the token flag. |
| `apps/api/tests/logs` | Log files: requests, rotation and arguments. |
| `apps/api/tests/mcp` | The MCP server: chart tools (`chart-tools-*`), pinned chart copies (`duplicate-chart-*`), change tools, maps (`map-*`, `uploaded-*`), rendering, transport, guards, budgets, protocol versions, the parts a person set (`person-parts-tools`) and the query a chart was made from (`query-input`). |
| `apps/api/tests/pages` | The server-rendered pages: password and organization sign-in with a local identity provider, setup, invite, reset, demo access requests, fonts and styles. |
| `apps/api/tests/presence` | Who has a chart open: the route, member scope and the presence list. |
| `apps/api/tests/public-mode` | Public mode: config, startup, sign-in and rate limits. |
| `apps/api/tests/release` | The packed server and binaries, and the reader tarball in an isolated Node and TypeScript project (outside the gate, `bun run test:release`). |
| `apps/api/tests/routes` | Chart and assistant routes and the admin requirement. |
| `apps/api/tests/routes/accounts` | Account routes: members, invites, profile, tokens and their contract. |
| `apps/api/tests/stdio` | `openstudio mcp`: listing without a server, finding the folder from roots, data files, forwarding, retries and one run of the real command. |
| `apps/api/tests/system` | The system routes: status, storage and the guard. |
| `apps/api/tests/theme-routes` | Theme routes: validation, preconditions, fonts, OpenAPI and file safety. |
| `apps/api/tests/theme-store` | The file theme store: integrity, lifetimes, publishing and workspace settings. |

### apps/site

| Folder | Covers |
| --- | --- |
| `apps/site/e2e` | Playwright on the built site: analytics, blog figures, docs home, landing maps, the phone landing, layout shift and resting fit, routes, search, the walkthrough. Helpers in `apps/site/e2e/support`. |
| `apps/site/tests/build` | Acceptance over `dist/`: docs pages, site pages, blog, CSP and analytics in the build. |
| `apps/site/tests/docs` | Docs guides, island records and the reference pages. |
| `apps/site/tests/walkthrough` | The walkthrough's build and Markdown. |
| `apps/site/src` | `site-boundary`: the site imports the studio packages only through `src/lib/studio-*.ts`. |
| `apps/site/src/components/blog` | The blog post list. |
| `apps/site/src/components/blog/demos` | Blog figure demos: embed comparisons, stills, toggles and vision figures. |
| `apps/site/src/components/docs/home` | The docs home charts and data. |
| `apps/site/src/components/landing/agents` | Landing: the agents section. |
| `apps/site/src/components/landing/annotate` | Landing: the annotate demo (stacked, pinned, highlight, note drag, keyboard). |
| `apps/site/src/components/landing/data` | Landing: the data demo (chart, paste, stacked docking and controls, contract). |
| `apps/site/src/components/landing/desk` | Landing: the hero desk (stacked, pinned keyboard, title and chart, demo contract). |
| `apps/site/src/components/landing/hero` | Landing: the hero. |
| `apps/site/src/components/landing/maps` | Landing: the maps section. |
| `apps/site/src/components/landing/publish` | Landing: the publish section (widths, narrow column). |
| `apps/site/src/components/landing/refine` | Landing: the refine demo (stacked docking and focus, pinned, contract). |
| `apps/site/src/components/landing/tables` | Landing: the tables section. |
| `apps/site/src/components/landing/themes` | Landing: the themes section. |
| `apps/site/src/components/shared` | Shared components: the published figure and the install command. |
| `apps/site/src/content` | Content collection schemas. |
| `apps/site/src/demo` | The demo registry and blog islands. |
| `apps/site/src/demo/editor-look` | The editor lookalike components the demos draw with, one file per component. |
| `apps/site/src/demo/player` | The demo player: captions, hover, scripts and scrolling. |
| `apps/site/src/demo/react` | Demo React islands: controls, frames, stills, notes, gates and the walkthrough island (`WalkthroughIsland-*`). |
| `apps/site/src/demo/react/pinned-chart` | The pinned chart layout. |
| `apps/site/src/demo/state` | Demo state: field binding, history and the demo project. |
| `apps/site/src/demo/test` | The pointer player on the fixture island (`demo-pointer-*`: playback, restarts, captions, dock, press and drag, chapters, input, seeking, offscreen replay) and the playbar. |
| `apps/site/src/demo/test/fixture` | The fixture island and the landing and takeover harnesses. |
| `apps/site/src/docs-demos` | Hydration of the docs demos. |
| `apps/site/src/docs-demos/add-data/check-columns` | Docs demo: check columns. |
| `apps/site/src/docs-demos/add-data/find-public-data` | Docs demo: find public data. |
| `apps/site/src/docs-demos/add-data/paste-a-table` | Docs demo: paste a table. |
| `apps/site/src/docs-demos/add-data/shape-your-data` | Docs demo: shape your data. |
| `apps/site/src/docs-demos/add-data/upload-a-file` | Docs demo: upload a file. |
| `apps/site/src/docs-demos/assistant/ask-the-assistant` | Docs demo: ask the assistant. |
| `apps/site/src/docs-demos/get-started` | Docs demo: get started. |
| `apps/site/src/docs-demos/make-the-chart/axes-labels-sorting` | Docs demo: axes, labels and sorting. |
| `apps/site/src/docs-demos/make-the-chart/choose-a-chart-type` | Docs demo: choose a chart type. |
| `apps/site/src/docs-demos/make-the-chart/highlight-and-color` | Docs demo: highlight and color. |
| `apps/site/src/docs-demos/make-the-chart/maps` | Docs demo: make a map. |
| `apps/site/src/docs-demos/make-the-chart/notes-and-text` | Docs demo: notes and text. |
| `apps/site/src/docs-demos/make-the-chart/tables` | Docs demo: tables. |
| `apps/site/src/docs-demos/share/embed-on-your-site` | Docs demo: embed on your site. |
| `apps/site/src/docs-demos/share/export-an-image` | Docs demo: export an image. |
| `apps/site/src/docs-demos/style/use-a-theme` | Docs demo: use a theme. |
| `apps/site/src/integrations` | The CSP integration. |
| `apps/site/src/lib` | Site logic: analytics (`analytics-*`), consent, blog, docs, Markdown, search index, OG images and the studio bridges (`studio-*`). |
| `apps/site/src/lib/search` | Search state, ranking, groups and shortcuts. |
| `apps/site/src/scripts` | Reader scroll. |
| `apps/site/src/scripts/inline` | Inline style hashing for OpenChart. |
| `apps/site/src/scripts/motion` | Motion scripts and page-height refresh. |
| `apps/site/src/styles` | Design tokens. |
| `apps/site/src/test` | The site's browser setup and its network-hold test list. |

### Root

| Folder | Covers |
| --- | --- |
| `e2e` | Playwright against the built editor: journeys and browser boundaries (accounts, assistant, backup, chart links, embed, library, local mode, maps, themes, two tabs, uploads). Helpers in `e2e/support`. |
| `deploy/edge` | The optional demo router, including missing secrets and origin forwarding. |
| `deploy/publishing` | A real S3-compatible service on loopback, through the storage contract and server lifecycle. |
| `scripts` | The deploy assembly, the Vitest duration sequencer and shared-host passes, the timing report and this layout check. |
| `.claude/hooks` | The guard that asks before a branch switch in the primary checkout. |
