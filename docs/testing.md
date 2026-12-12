# Testing OpenStudio

| Test | Where it goes | What it covers |
| --- | --- | --- |
| Unit | `packages/core/{src,test}/**/*.test.ts` and `apps/web/src/**/*.test.ts`, for example `packages/core/src/history.test.ts`, beside the module it tests | Pure logic and edge cases in Node. |
| Browser integration | `apps/web/src/**/*.browser.test.tsx`, for example `apps/web/src/editor/history.browser.test.tsx` | App behavior in Chromium. Use this for new UI cases by default. |
| Server | `apps/api/src/**/*.test.ts` and `apps/api/tests/**/*.test.ts` outside `tests/release` and `tests/docker`, run by `bun test` (`bun run test:server`), never Vitest | The local-mode server on Bun: guards, routes, the file store and the CLI, over a real port where it matters. |
| Release | `apps/api/tests/release/*.test.ts`, run by `bun run test:release` (CI's `release` job), outside the gate and `rr gate` because it builds | The packed npm package installed in a temp folder, the host's compiled binary run with no checkout beside it, `install.sh` against a stub release server, and the tag check. |
| Docker | `apps/api/tests/docker/*.test.ts`, run by `bun run test:docker` (CI's `docker` workflow; locally after `ensure-docker`), outside the gate | The image serving a host folder with the documented `docker run` flags. The `docker` workflow runs it on pull requests, `main` and version tags for Linux amd64 and arm64 (arm64 through QEMU on the amd64 runner): each image must start, turn healthy, serve the editor and pass the bind-mount, anonymous-volume and token tests. Accounts tests cover setup, upgrades and resource budgets; backup tests cover live backup and restore. The upgrade case needs network access to pull the previous image. The image size target is tracked in CI. A version tag must also match the workspace version before both images publish to GHCR with provenance and an SBOM. The root `package.json`'s `packageManager` gives the Bun version for setup-bun and the image's `BUN_VERSION`. |
| End to end | `e2e/*.spec.ts`, for example `e2e/studio.spec.ts` | Journeys and browser boundaries against the built app. |

## Coverage map

Find an area's tests here before adding one, and put a new case in the layer and folder named for it. Paths are folders under the repo root; `e2e/` names the specs. Layers: node is Vitest in Node (`core`, `web-node` and the package projects), browser is `web-browser`, server is `bun test` over `apps/api`, Playwright is `e2e/` and `apps/site/e2e/`.

| Area | Node | Browser | Server | Playwright |
| --- | --- | --- | --- | --- |
| Import | `packages/core/src/import`, `packages/core/src/reading`, `packages/core/src/table` | `apps/web/src/steps/data`, `apps/web/src/library` | | `e2e/studio.spec.ts`, `e2e/xlsx-upload.spec.ts` |
| Operations and the recipe | `packages/core/src/operations`, `packages/core/src/recipe`, `packages/core/src/refine`, `packages/core/src/evaluation`, `apps/web/src/editor/state` | `apps/web/src/editor`, `apps/web/src/editor/commands`, `apps/web/src/steps/visualize/refine`, `apps/web/src/steps/visualize/annotate`, `apps/web/src/steps/visualize/layout` | | |
| Chart types | `packages/core/src/chart-types` | `apps/web/src/steps/visualize/chart-type`, `apps/web/src/editor/canvas` | | |
| Maps | `packages/core/src/geography`, `packages/geography`, `packages/mount` | `apps/web/src/steps/visualize/refine/map`, `apps/web/src/editor/canvas` | `apps/api/tests/mcp` | `e2e/maps.spec.ts` |
| Library and storage | `packages/library`, `apps/web/src/store`, `packages/core/src/project-format` | `apps/web/src/library`, `apps/web/src/charts` | `apps/api/tests/file-store`, `apps/api/tests/http-store`, `apps/api/tests/backup` | `e2e/library.spec.ts`, `e2e/local-mode.spec.ts`, `e2e/backup.spec.ts` |
| Autosave and live sync | `apps/web/src/editor/state` | `apps/web/src/editor`, `apps/web/src/library` | `apps/api/tests/events` | `e2e/two-tabs.spec.ts`, `e2e/local-mode.spec.ts` |
| Export and embed | `packages/embed`, `packages/core/src/render-report` | `apps/web/src/steps/publish`, `apps/web/src/editor/commands` | | `e2e/embed.spec.ts`, `e2e/table-export.spec.ts`, `e2e/embed-themes.spec.ts` |
| Themes | `packages/core/src/theme`, `apps/web/src/themes` | `apps/web/src/theme-editor`, `apps/web/src/themes` | `apps/api/tests/theme-store`, `apps/api/tests/theme-routes`, `apps/api/tests/http-theme-store` | `e2e/themes.spec.ts`, `e2e/theme-files.spec.ts` |
| Assistant | `packages/assistant`, `packages/core/src/assistant` | `apps/web/src/assistant`, `apps/web/src/admin/assistant` | `apps/api/tests/assistant-proxy` | `e2e/assistant-connect.spec.ts`, `e2e/assistant-csp.spec.ts`, `e2e/assistant-lazy.spec.ts`, `e2e/assistant-signin.spec.ts` |
| MCP and accounts | | `apps/web/src/accounts`, `apps/web/src/admin`, `apps/web/src/library/account-menu` | `apps/api/tests/mcp`, `apps/api/tests/accounts`, `apps/api/tests/accounts-mode`, `apps/api/tests/attribution`, `apps/api/tests/member-scope` | `e2e/accounts.spec.ts`, `e2e/account-pages.spec.ts` |
| Site and demos | `apps/site/src/lib`, `apps/site/src/demo`, `apps/site/tests` | `apps/site/src/components`, `apps/site/src/demo`, `apps/site/src/docs-demos` | | `apps/site/e2e`, `e2e/docs-demo-labels.spec.ts` |

Where an area has no entry in a column, nothing is meant to be tested there. When a case needs a layer the area doesn't list, check the placement rules in `.claude/rules/testing.md` first.

## Full gate

The gate is `bun run gate`: lint, typecheck, the site check, all Vitest projects, server tests, root and site Playwright suites, and deploy assembly and routes. `rr gate` runs these checks across the hosts named in `.rr.yaml` with [rr](https://github.com/rileyhilliard/rr). Before the site task was added, the gate took 70 to 85 seconds: Vitest ran in two halves pinned to the two fast hosts (its browser tests are three times slower on m1-mini), and Playwright in four quarters on free hosts, each on its own `STUDIO_TEST_PORT`. The site task's timing is not yet measured. The root Playwright shards exclude the site host because both builds write `apps/site/dist`. CI runs all Playwright projects at a nested base path; `e2e-csp-nested` mirrors that path for the CSP test. `.rr.yaml` records the measured host speeds behind the split; when a host or the suite changes a lot, compare the per-task times in `~/.rr/logs/gate-*/summary.json` and rebalance. The hosts come from your `~/.rr/config.yaml`; without them, run the gate locally. A new host needs bun and the browser builds of the installed Playwright (`bunx playwright install chromium webkit`, which the task's setup runs).

## Browser integration

Import `renderStudio` from `apps/web/src/test/studio.tsx`. Call it once per test. It deletes the library database before seeding IndexedDB, mounts the real app with its providers and styles, and clears the app, database, local storage and hash after the test.

- Omit `hash` to open the primary project on Visualize, Refine. Pass a step hash such as `#/data` to open that chart at the step. Pass `#/` to open the library, or a full app hash to exercise a route as written.
- `project` takes the primary `StudioProject`. It defaults to the revenue sample.
- `charts` takes additional projects to store before the primary project.
- `store: 'local'` starts a fresh local server and folder through typed Vitest browser commands, proxies `/_studio` with the server's Host and Origin, inserts its `openstudio-server` meta tag, and seeds charts through conditional HTTP PUTs. The finalizer removes the tag, stops the process and deletes the folder. The default stays IndexedDB. The mounted editor selects the HTTP store from that tag.
- `viewport` takes `{ width, height }` and defaults to 1280 by 900 pixels. The editor uses the desk layout at every width, with a 1024px minimum width. Test narrow chart output with the Phone preview preset.

For local tests, `studio.local` exposes `request(path, init)`, `readFile(path)`, `writeFile(path, text)`, `listCharts()`, `stop()`, `restart()` and `restartWithToken()`. File paths are relative to the temporary folder; `restart()` keeps the same folder, port and token, and `restartWithToken()` restarts with a new random token, which it returns, that the page must refresh (`request` and `token` switch to it at once). `localServer()` in `apps/web/src/test/local-server.ts` provides the same helpers without mounting the app. Its Node commands and shared process lifecycle live beside it.

`apps/web/src/test/storage.ts` provides `seedLegacyDraft(raw)` to write the former draft key before mounting. Call `failChartWrites()` after the harness seeds the charts to make IndexedDB body writes throw `QuotaExceededError`. Call `restoreChartWrites()` within the test to retry a save. The harness restores the method after the test.

Start with `const studio = await renderStudio()`. Query by role and name with `studio.getByRole(...)`, send keyboard input with `studio.userEvent`, and use `await expect.element(locator)` to wait for the UI to update.

### Harness

The `web-browser` project runs on React's production build. `render` and `rerender` return before React commits, so wait on an element (`renderStudio` waits for the app's banner or main landmark) before reading, and wait for a placeholder or landmark between two `rerender` calls that must each commit. `VITEST_REACT_DEV=1` selects the development build, which CI's Vitest shard 1 uses; run a file that way when a failure only shows there.

`sharedAccountsServer(themes)` in `apps/web/src/test/shared-server.ts` gives a file one accounts server instead of one per test. Call its returned function first in the test body, before `renderStudio` and before replacing `fetch`. Only tests that leave the server's charts, themes and members as they found them may share it; it fails the test that changed them. Sign-out tests keep their own server.

CI shards Vitest by recorded duration (`scripts/vitest-sequencer.ts`, tested by `scripts/vitest-sequencer.test.ts` in `test:site` and CI's site job). The weights are in `scripts/vitest-durations.json`; a missing file gets its project's median. Refresh them from a CI run's `vitest-shard-*.json` reports with `bun scripts/refresh-vitest-durations.ts <reports>`. Wall-clock timings print `TIMING` lines that `bun run report:timings` collects; they never fail a test.


Install Chromium with `bunx playwright install chromium`. `bun run test` runs the `core`, `assistant`, `library`, `geography`, `mount`, `embed`, `site`, `site-browser`, `site-browser-network`, `web-node` and `web-browser` projects. Run one browser file headless, or open Chromium and watch it rerun on edits.

```sh
bun run test -- apps/web/src/editor/history.browser.test.tsx
bunx vitest --watch --project web-browser --browser.headless=false apps/web/src/editor/history.browser.test.tsx
```

## Playwright keep list

Wall-clock timings (the median list time in `apps/web/src/store/capacity.test.ts`, the frame rate in `e2e/data-grid.spec.ts`) depend on the runner, so they report and do not gate, as bundle size does. Tests keep the functional assertions beside them.

Add a Playwright case only when it needs a reload, a second tab, a real download or upload, deployment wiring, or layout measurements such as overflow at a specific viewport. Test editor interactions in Vitest at a laptop viewport. Name the boundary in the migration lane's brief. [Phase 7 plan](../plans/sprint-operations-library.md#phase-7-tests-on-the-trophy-runs-between-phases-2-and-3)

- `studio.spec.ts` keeps the import, correction, recommendation, edit, undo, reload and export journey and map PNG export. Invalid imports live in `import-dialog.browser.test.tsx`.
- `library.spec.ts` covers chart reloads, migration (including a damaged legacy recovery), Delete and Undo across reload.
- `shell.spec.ts` keeps step and tab restoration on reload and back and forward navigation.
- `table-export.spec.ts` keeps the table PNG export: a real download decoded in the page, checked for 2x preview width, colors and first-page height at the Phone and Desktop previews.
- `local-mode.spec.ts` keeps reloads and real chart files, a second origin, two browser contexts, a different folder on restart, and two tabs on one origin sharing one events stream whose lock passes to the other tab when the holder closes. These journeys check the tagged deployment. Failed-save recovery lives in `local-errors.browser.test.tsx`; server restart saving and token refresh after a restart live in `editor/local-mode.browser.test.tsx`.
- `docs-demo-labels.spec.ts` keeps every walkthrough target check against the built editor and the renamed-target failure. Declared checkpoints are batched in one Bun process per worker; extra seeder requests are computed and cached on demand. Set `DOCS_DRIFT_CAPTURES=1` to also build/serve the Astro site and annotate each chapter with a side-by-side PNG; these captures are off by default. `DOCS_CAPTURES=1` (or `bun run docs:captures`) separately enables `docs-captures.spec.ts` for documentation images.
- `maps.spec.ts` keeps built geography chunk isolation and retry (including the complete recovered drawing), attach during an assistant reply, and choropleth/symbol-map reloads. Attach during a held save lives in `autosave-attach-current-write.browser.test.tsx`.
- `embed.spec.ts` keeps cross-site directory hosting under a subpath and object-storage hosting with iframe fit/resize, reader CSV download, JavaScript-disabled fallback, editor/runtime drawing equality, the deployment serving every manifest file byte for byte, and OpenChart's CSS cascade over the page fallback. The manifest, runtime hash and gzip budgets are checked against a fresh build in `packages/embed/test/embed-build.test.ts` (`bun run test:embed-build`). A worker shares one downloaded folder. Map drawing and the exact downloaded folder CSV without `Region id` live in `embed-maps.browser.test.tsx`.
- `accounts.spec.ts` keeps sign-in/hash redirects, cross-member events and sign-out/save refusal. Member HTTP deletion, the complete deleted list before and after a refused purge, and the refusal envelope/request log live in `apps/api/tests/accounts-mode/charts.test.ts`.
- `project-format.spec.ts` was removed: fresh project format/writer and no `preparation` live in `project-format.browser.test.tsx`.
- `theme-files.spec.ts` keeps the SVG download measured in a font-free page. Backup themes/default and both restored font files live in `backup.browser.test.tsx`.

Set `STUDIO_TEST_PORT` to an unused port when running Playwright. `studio-desktop` runs the existing static-build cases in Chromium. `bunx playwright test --project local-desktop` runs `local-mode.spec.ts`, `accounts.spec.ts`, `account-pages.spec.ts`, `account-menu.spec.ts`, `backup.spec.ts`, `two-tabs.spec.ts`, and only the import/correction/reload/export journey tagged `@local-store` in `studio.spec.ts` against a fresh local server per test. `library.spec.ts` stays out because it covers IndexedDB migration and storage; `embed.spec.ts` covers the static embed files, served identically in local mode. Global setup builds editor assets once into a run-owned temporary folder, builds the server bundle once into its `server/main.js`, and removes the temporary folder at teardown. The paths reach workers through `OPENSTUDIO_TEST_ASSETS` and `OPENSTUDIO_TEST_SERVER`. The fixture in `e2e/support/local.ts` starts that run-owned server bundle with `bun <entry> local …`, supplies `baseURL`, passes that assets folder through `OPENSTUDIO_ASSETS`, and stops the server and removes its chart folder in a finalizer. It writes neither `apps/api/dist` nor the static server's `apps/web/dist`. Selecting only this project does not start the static web server. Both projects also run with `STUDIO_TEST_BASE_PATH=/openstudio/`; local mode serves at its root and ignores that static deployment prefix. The HTTP helpers read the page's server token when present; `backdateLibraryChart` remains IndexedDB-only because local metadata timestamps come from the server clock.
