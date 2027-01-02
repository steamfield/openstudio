# Testing OpenStudio

| Test | Where it goes | What it covers |
| --- | --- | --- |
| Unit | `packages/core/{src,test}/**/*.test.ts` and `apps/web/src/**/*.test.ts`, for example `packages/core/src/history.test.ts`, beside the module it tests | Pure logic and edge cases in Node. |
| Browser integration | `apps/web/src/**/*.browser.test.tsx`, for example `apps/web/src/editor/history.browser.test.tsx` | App behavior in Chromium. Use this for new UI cases by default. |
| Server | `apps/api/src/**/*.test.ts` and `apps/api/tests/**/*.test.ts` outside `tests/release` and `tests/docker`, run by `bun test` (`bun run test:server`), never Vitest | The local-mode server on Bun: guards, routes, the file store and the CLI, over a real port where it matters. |
| Release | `apps/api/tests/release/*.test.ts`, run by `bun run test:release` (CI's `release` job), outside the gate and `rr gate` because it builds | The packed npm package installed in a temp folder, the host's compiled binary run with no checkout beside it, `install.sh` against a stub release server, and the checks on the tag and its CI run. |
| Docker | `apps/api/tests/docker/*.test.ts`, run by `bun run test:docker` (CI's `docker` workflow; locally after `ensure-docker`), outside the gate | The image serving a host folder with the documented `docker run` flags. The `docker` workflow runs it on pull requests, `main` and version tags for Linux amd64 and arm64 (arm64 through QEMU on the amd64 runner): each image must start, turn healthy, serve the editor and pass the bind-mount, anonymous-volume and token tests. Accounts tests cover setup, upgrades and resource budgets; backup tests cover live backup and restore. The upgrade case needs network access to pull the previous image. The image size target is tracked in CI. A version tag must also match the workspace version before both images publish to GHCR with provenance and an SBOM. The root `package.json`'s `packageManager` gives the Bun version for setup-bun and the image's `BUN_VERSION`. |
| End to end | `e2e/*.spec.ts`, for example `e2e/studio.spec.ts` | Journeys and browser boundaries against the built app. |

## Where tests live

[test-map.md](test-map.md) maps every feature to the folders that test it at each layer, and lists every folder that holds tests with what it covers. Find an area's tests there before adding one. `scripts/test-layout.test.ts` fails when the map misses a folder, a test file passes 800 lines, or two test files in one app or package share a name.

## Full gate

The gate is `bun run gate`: lint, typecheck, the site check, all Vitest projects, server tests, the embed build test, root and site Playwright suites, and deploy assembly and routes. `rr gate` runs these checks across the hosts named in `.rr.yaml` with [rr](https://github.com/rileyhilliard/rr). Before the site task was added, the gate took 70 to 85 seconds: Vitest ran in two halves pinned to the two fast hosts (its browser tests are three times slower on m1-mini), and Playwright in four quarters on free hosts. rr splits both itself (`shards:` in `.rr.yaml`). The Firefox project is a task of its own, because Firefox does not launch on every host. The site task's timing is not yet measured. The root Playwright shards exclude the site host because both builds write `apps/site/dist`. CI runs all Playwright projects at a nested base path; `e2e-csp-nested` mirrors that path for the CSP test. `.rr.yaml` records the measured host speeds behind the split; when a host or the suite changes a lot, compare the per-task times in `~/.rr/logs/gate-*/summary.json` and rebalance. The hosts come from your `~/.rr/config.yaml`; without them, run the gate locally. A new host needs bun and the browser builds of the installed Playwright (`bunx playwright install chromium firefox webkit`, which every task in `.rr.yaml` runs first, after `bun install`).

While you work, `rr test <path>` runs Vitest files on a free host, `rr test-server <path>` a `bun test` file and `rr e2e <path>` a root Playwright spec. `rr site-e2e`, `rr site-build` and `rr site-routes` build the site first, then run its Playwright suite, its build acceptance tests or the deploy's routes. In Claude Code and Codex, `rr hook` refuses the local form of these commands and prints the rr one; `RR_LOCAL=1` in front runs it here.

`rr vitest-ci` runs CI’s twelve shards on one Linux host. `scripts/vitest-ci-shards.sh` runs up to two at once, each with one worker. It partitions the files exactly as CI does, then runs each shard in two processes, one after the other. The first runs the editor’s browser files. The second runs everything else. Restarting releases the editor’s module graph and Chromium instance before the site, mount and embed projects start. Shard 1 still uses development React. An error in either pass fails the run.

Each concurrent slot has its own Vite browser cache so a cold start cannot replace another shard’s optimized modules. The script limits V8 old space to 512 MiB per Node process and glibc to two allocation arenas per process. On Linux each slot inherits a CPU affinity of up to three allowed CPUs, so native compiler pools size themselves to its share. The runner deals one CPU per slot on each pass and reuses that set for the next shard in the slot. The editor and site browser projects also budget 512 MiB of V8 old space per Chromium renderer. Before each browser file, `scripts/vitest-browser-memory-setup.ts` asks Playwright to collect discarded pages: Vitest reuses renderers, and completed editor trees otherwise accumulate until Chromium’s next collection. Tests keep the same workers, isolation, inputs and deadlines.

For a focused Linux retry, keep the runner lock by using `rr test --host prod apps/web/src/library/demo-transfer-failures.browser.test.tsx -- --maxWorkers=1`. Substitute the affected test path. A test started directly over SSH bypasses scheduling and can overlap another project's browser workers. If the host is busy, wait for the lock or use a local Linux container. A Node heap failure applies to one process. Check which test was running and whether it also fails alone before changing memory limits.

## Fixtures

Tests that need a table, a chart project or a seeded editor take them from the generator in `packages/core/test/generate/` (Faker, English US) instead of writing literals. Import it by package name, for example `@openstudio/core/test/generate/charts`. There is no barrel file. It has three layers, each built from the one below:

| Need | Builder | File |
| --- | --- | --- |
| A table: a measure over years by state or country, a ranking, a breakdown, a range between two years, a scatter of countries, a poll, a budget, a distribution | `timeSeriesTable`, `rankingTable`, `breakdownTable`, `rangeTable`, `scatterTable`, `pollTable`, `budgetTable`, `distributionTable` | `tables-series.ts`, `tables-parts.ts` |
| A table of real places for a map (state, county or country, written as a name, code or id) or of cities with coordinates | `placesTable`, `citiesTable` | `tables-places.ts` |
| The pasted state of a table (`pastedProject`), or a chart of any gallery type built by importing the table and applying real operations (`chartProject`, or `chartFixture` for the project and its table) | `chartProject(type, options)` | `charts.ts` |
| A house theme | `themeFixture` | `themes.ts` |
| A whole `renderStudio` setup: a library, themes, the open chart, step and tab | `studioSetup(options).options` | `apps/web/src/test/studio-setup.ts` |

For fixed columns, use `dataTable([{ Year: 2024, Rate: '10%' }])` from `tables-custom`. Its CSV keeps the percent sign and its rows contain the value read by the importer. Pin column order with `columns` and chart assignments with `roles`. Pass the table to `pastedProject` from `projects` for a real paste with deterministic row ids. For an already authored table use `tableSpec(rows, pins)` from `tables-custom` to preserve the exact cell types. For a plain region map without imported row identities, use `regionMapSpec(rows, options)` from `maps`. It defaults to an unattached Rate map keyed by Region id.

Every table has `rows` (as the import reads its CSV), `csv` (what a person pastes, with currency, percent and blanks), `text` (title, subtitle, source, note, byline) and `roles` (the columns each chart role uses). Places and ids match the bundled boundary sets; `packages/geography/test/generated-places.test.ts` holds them to the real sets.

Seeds. Every builder takes `seed` (default `DEFAULT_SEED`) and makes its own Faker instance from the seed and its name, with relative dates fixed to `FIXED_NOW`. The same call always returns the same data, and adding a builder or another test changes nothing already generated. Pass a different seed to get different data of the same kind.

Pinning. Pin everything the test asserts on, and leave the rest to the generator: `title`, `subtitle`, `source`, `notes`, `byline`, `rows` (exact row count), `series`, `measure`, `missing` (exact number of blank cells), `geography`, `refine` (how many Refine settings change), `annotations`, `theme`, `table` (your own table) and `edits` (operation calls applied last). A pin the type cannot honor throws a `RangeError` or names the refusing operation. In an editor test use `renderStudio(studioSetup({ open: 'choropleth', step: { name: 'data' } }).options)`, or `{ project: chartProject('bar', { title: 'Jobs' }) }` for one chart. A test that asserts on a literal value uses `edits` or `table` to set it.

## Browser integration

Import `renderStudio` from `apps/web/src/test/studio.tsx`. Call it once per test. It deletes the library database before seeding IndexedDB, mounts the real app with its providers and styles, and clears the app, database, local storage and hash after the test.

- Omit `hash` to open the primary project on Visualize, Refine. Pass a step hash such as `#/data` to open that chart at the step. Pass `#/` to open the library, or a full app hash to exercise a route as written.
- `project` takes the primary `StudioProject`. It defaults to the revenue sample.
- `charts` takes additional projects to store before the primary project.
- `store: 'local'` starts a fresh local server and folder through typed Vitest browser commands, proxies `/_studio` with the server's Host and Origin, inserts its `openstudio-server` meta tag, and seeds charts through conditional HTTP PUTs. The finalizer removes the tag, stops the process and deletes the folder. The default stays IndexedDB. The mounted editor selects the HTTP store from that tag.
- `viewport` takes `{ width, height }` and defaults to 1280 by 900 pixels. The editor uses the desk layout at every width, with a 1024px minimum width. Test narrow chart output with the Phone preview preset.

For local tests, `studio.local` exposes `request(path, init)`, `readFile(path)`, `writeFile(path, text)`, `listCharts()`, `stop()`, `restart()` and `restartWithToken()`. File paths are relative to the temporary folder; `restart()` keeps the same folder, port and token, and `restartWithToken()` restarts with a new random token, which it returns, that the page must refresh (`request` and `token` switch to it at once). `localServer()` in `apps/web/src/test/local-server.ts` provides the same helpers without mounting the app. Vitest commands compile the real local and provider API entry points once per process; each fixture still starts its own API process and folder. The disk-shim fixture keeps its source entry because it installs a runtime Bun loader plugin. Its Node commands and shared process lifecycle live beside it.

`apps/web/src/test/storage.ts` provides `seedLegacyDraft(raw)` to write the former draft key before mounting. Call `failChartWrites()` after the harness seeds the charts to make IndexedDB body writes throw `QuotaExceededError`. Call `restoreChartWrites()` within the test to retry a save. The harness restores the method after the test.

Start with `const studio = await renderStudio()`. Query by role and name with `studio.getByRole(...)`, send keyboard input with `studio.userEvent`, and use `await expect.element(locator)` to wait for the UI to update.

### Harness

Every Chromium project sets Playwright's `actionTimeout` to 5 s. This gives locator actions (including click, fill, clear, hover, drag, select and upload) the same deadline as `expect.element`. Without it Vitest gives the action the remaining test time. Keyboard and Tab act immediately.

The `web-browser` project runs on React's production build. `render` and `rerender` return before React commits, so wait on an element (`renderStudio` waits for the app's banner or main landmark) before reading, and wait for a placeholder or landmark between two `rerender` calls that must each commit. `VITEST_REACT_DEV=1` selects the development build, which CI's Vitest shard 1 uses; run a file that way when a failure only shows there.

`sharedAccountsServer(themes)` in `apps/web/src/test/shared-server.ts` gives a file one accounts server instead of one per test. Call its returned function first in the test body, before `renderStudio` and before replacing `fetch`. Only tests that leave the server's charts, themes and members as they found them may share it; it fails the test that changed them. Sign-out tests keep their own server.

CI shards Vitest by recorded duration (`scripts/vitest-sequencer.ts`, tested by `scripts/vitest-sequencer.test.ts` in `test:site` and CI's site job). The weights are in `scripts/vitest-durations.json`; a missing file gets its project's median. In the twelve-shard split, editor browser files assigned to shard 1 count for 15% more to allow for development React. Every job computes the same split. Refresh the measured weights from a CI run with `gh run download <run-id> -p 'vitest-report-*' -D reports` and `bun scripts/refresh-vitest-durations.ts reports/vitest-report-*/vitest-report.json`. Wall-clock timings print `TIMING` lines that `bun run report:timings` collects; they never fail a test.


Install Chromium with `bunx playwright install chromium`. `bun run test` runs the `core`, `assistant`, `library`, `geography`, `mount`, `embed`, `site`, `site-browser`, `site-browser-network`, `web-node` and `web-browser` projects. Run one browser file headless, or open Chromium and watch it rerun on edits.

```sh
bun run test -- apps/web/src/editor/history.browser.test.tsx
bunx vitest --watch --project web-browser --browser.headless=false apps/web/src/editor/history.browser.test.tsx
```

### The faked network

Requests to services the app doesn't own go through [Mock Service Worker](https://mswjs.io) (`msw` 3), wired once per project in its setup file. `.claude/rules/testing.md` ("Faking the network") says how a test uses it.

| Project | Setup file | Network |
| --- | --- | --- |
| `web-browser` | `apps/web/src/test/browser-setup.ts` | `network` in `apps/web/src/test/network/browser.ts`, which re-exports `packages/test-network/src/browser.ts`: MSW's `defineNetwork` over its fetch and XMLHttpRequest interceptors in the page, not a service worker. A service worker never sees a request's abort, adds the browser's own headers to what a test reads, and sits in front of every Vite module request. |
| `web-node` | `apps/web/src/test/network/node-setup.ts` | `network` in `packages/test-network/src/node.ts` (`setupServer` from `msw/node`) |
| `assistant` | `packages/test-network/src/node-setup.ts` | the same `network` |
| `library` | `packages/test-network/src/node-setup.ts` | the same `network` |
| `site-browser` | `apps/site/src/test/network-setup.ts` | `network` in `apps/site/src/test/network.ts`, which re-exports the shared browser network (`packages/test-network/src/browser.ts`). The page's own origin (the site's fonts, images and data) passes. |
| `site-browser-network` | none | Not wired: its tests hold and fail requests through the page's DevTools session, which an interceptor in the page would conflict with. |

Each setup starts the network before a file's tests, calls `resetHandlers()` after each test and stops it after the file. A request no handler answers is refused, and the setup fails the test that sent it after the test ends (`unhandledGuard` in `packages/test-network/src/unhandled.ts`), even when the app caught the refusal. The browser lets the page's own origin through (the local server behind the `/_studio` proxy) and Node lets loopback hosts through, so a test that starts a real server talks to it. `logRequests` in `packages/test-network/src/request-log.ts` records what was sent; in Node it leaves out the headers undici adds to every request (`TRANSPORT_HEADERS`). Handlers for one upstream sit in one module: `apps/web/src/test/network/opendata.ts` for OpenData, `models.ts` for custom model endpoints and real providers, and `studio-server.ts` for the app’s server. Node served-store tests use `@openstudio/test-network/studio` for that API and its complete wire snapshots.

The `mount`, `embed`, `core` and `geography` projects have no network wired. Wire a project the same way before its first MSW test.

Bun does not intercept requests through MSW. In `apps/api/tests`, declare each method, URL and response with `upstream` from `helpers/upstream.ts`. Inject its `fetch` for an exact absolute URL or call `listen()` for a real loopback server with path and query routes. Read the sent requests with `await network.sent()`. Call `wireUpstreams()` from `helpers/upstream.test-support.ts` in each consuming test file so an unexpected request fails the test even if the client catches it. Bun scopes the hook to that file and caches imported modules.

## Assistant provider checks

The [browser journeys](test-map.md#assistant-journeys) control the model's replies. To evaluate what a provider chooses, use the [tray cases](../packages/assistant/eval/cases/) with the existing evaluation command. Set `OPENSTUDIO_EVAL_KEY` and choose a provider and model first. Running this sends the fixture rows and can cost money.

```sh
bun run eval:assistant --provider "$PROVIDER" --model "$MODEL" --shape named \
  --cases "$PWD/packages/assistant/eval/cases/*.json"
```

The CLI checks the resulting project. A passing read-only case means the chart stayed unchanged. Replay the prompts in the editor to judge the wording and tool choice.

- In the income copy, the author hasn't verified the source. Look for a pointer to **Show query**. The model shouldn't claim that the dataset has no year. With the accepted source, check that the model uses 2024 without asking for new rows.
- For the five states in 2024, a trend needs more years for the same states. A heading edit should change only the selected heading.
- For regional sales, check that the assistant uses **Compare values** and gives East the largest percentage gain (+50%). East and North tie for the largest absolute gain (+20). West rose by 12 from zero, so its percentage change is undefined. Check every extra claim in the reply.
- Ask for South in orange. Check the other bars in both themes and read any proposed alternative before applying it. Check that the reply uses editor labels.

## Playwright keep list

Wall-clock timings (the median list time in `apps/web/src/store/capacity.test.ts`, the frame rate in `e2e/data-grid.spec.ts`) depend on the runner, so they report and do not gate, as bundle size does. The report opens a 20,000-row grid (`DATA_GRID_ROWS`); the gate opens 5,000. Tests keep the functional assertions beside them.

Add a Playwright case only when it needs a reload, a second tab, a real download or upload, deployment wiring, or layout measurements such as overflow at a specific viewport. Test editor interactions in Vitest at a laptop viewport. Name the boundary in the migration lane's brief. [Phase 7 plan](../plans/archive/sprint-operations-library.md#phase-7-tests-on-the-trophy-runs-between-phases-2-and-3)

- `studio.spec.ts` keeps the import, correction, recommendation, edit, undo, reload and export journey and map PNG export. Invalid imports live in `import-dialog.browser.test.tsx`.
- `library.spec.ts` covers chart reloads, migration (including a damaged legacy recovery), Delete and Undo across reload.
- `shell.spec.ts` keeps step and tab restoration on reload and back and forward navigation.
- `social-sizes.spec.ts` covers real downloads of named PNG files and ZIP archives, pixel dimensions after decoding, and custom sizes and adjusted note positions across reloads.
- `table-export.spec.ts` keeps the table PNG export: a real download decoded in the page, checked for 2x preview width, colors and first-page height at the Phone and Desktop previews.
- `local-mode.spec.ts` keeps reloads and real chart files, a second origin, two browser contexts, a different folder on restart, and two tabs on one origin sharing one events stream whose lock passes to the other tab when the holder closes. These journeys check the tagged deployment. Failed-save recovery lives in `local-errors.browser.test.tsx`; server restart saving and token refresh after a restart live in `editor/local-mode.browser.test.tsx`.
- `docs-demo-labels.spec.ts` keeps every walkthrough target check against the built editor and the renamed-target failure. Declared checkpoints are batched in one Bun process per worker; extra seeder requests are computed and cached on demand. Set `DOCS_DRIFT_CAPTURES=1` to also build/serve the Astro site and annotate each chapter with a side-by-side PNG; these captures are off by default. `DOCS_CAPTURES=1` (or `bun run docs:captures`) separately enables `docs-captures.spec.ts` for documentation images.
- `maps.spec.ts` keeps built geography chunk isolation and retry (including the complete recovered drawing), attach during an assistant reply, and choropleth/symbol-map reloads. Attach during a held save lives in `autosave-attach-current-write.browser.test.tsx`.
- `embed.spec.ts` keeps cross-site directory hosting under a subpath and object-storage hosting with iframe fit/resize, reader CSV download, JavaScript-disabled fallback, editor/runtime drawing equality, the deployment serving every manifest file byte for byte, and OpenChart's CSS cascade over the page fallback. The manifest, runtime hash and gzip budgets are checked against a fresh build in `packages/embed/test/embed-build.test.ts` (`bun run test:embed-build`). A worker shares one downloaded folder. Map drawing and the exact downloaded folder CSV without `Region id` live in `embed-maps.browser.test.tsx`.
- `accounts.spec.ts` keeps sign-in/hash redirects, cross-member events and sign-out/save refusal. Member HTTP deletion, the complete deleted list before and after a refused purge, and the refusal envelope/request log live in `apps/api/tests/accounts/mode/accounts-mode-charts.test.ts`.
- `project-format.spec.ts` was removed: fresh project format/writer and no `preparation` live in `project-format.browser.test.tsx`.
- `theme-files.spec.ts` keeps the SVG download measured in a font-free page. Backup themes/default and both restored font files live in `backup-themes.browser.test.tsx`.

CI runs the nested deployment in two Playwright shards on separate runners, each with one worker. The server takes a free port and Playwright reads it from its output (`webServer.wait` in `playwright.config.ts`); `STUDIO_TEST_PORT` pins one. `studio-desktop` runs the existing static-build cases in Chromium. `bunx playwright test --project local-desktop` runs `local-mode.spec.ts`, `accounts.spec.ts`, `account-pages.spec.ts`, `account-menu.spec.ts`, `backup.spec.ts`, `two-tabs.spec.ts`, and only the import/correction/reload/export journey tagged `@local-store` in `studio.spec.ts` against a fresh local server per test. `library.spec.ts` stays out because it covers IndexedDB migration and storage; `embed.spec.ts` covers the static embed files, served identically in local mode. Global setup builds editor assets once into a run-owned temporary folder, builds the server bundle once into its `server/main.js`, and removes the temporary folder at teardown. The paths reach workers through `OPENSTUDIO_TEST_ASSETS` and `OPENSTUDIO_TEST_SERVER`. The fixture in `e2e/support/local.ts` starts that run-owned server bundle with `bun <entry> local …`, supplies `baseURL`, passes that assets folder through `OPENSTUDIO_ASSETS`, and stops the server and removes its chart folder in a finalizer. It writes neither `apps/api/dist` nor the static server's `apps/web/dist`. Selecting only this project does not start the static web server. Both projects also run with `STUDIO_TEST_BASE_PATH=/openstudio/`; local mode serves at its root and ignores that static deployment prefix. The HTTP helpers read the page's server token when present; `backdateLibraryChart` remains IndexedDB-only because local metadata timestamps come from the server clock.

## Publishing to a bucket

Run `bash deploy/publishing/check-storage.sh` to test the S3 adapter and the accounts
server together. It installs a temporary loopback object server, publishes a chart,
reads its files with the editor stopped, restarts the editor, republishes and takes
both versions down. It needs Bun, Node and npm. It uses no cloud account.
