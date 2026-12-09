# OpenStudio agent notes

Before writing or changing any test, read `.claude/rules/testing.md` and follow it. The test harness is described in `docs/testing.md`.

Source layout and import direction: `docs/architecture.md`. The editor is in `apps/web`,
the pure domain in `packages/core`, and cross-package imports use package names.
Run the root scripts from the worktree root. Vitest covers core, assistant, library, geography, mount, embed, site, site-browser, site-browser-network (the site's request-holding tests, one file at a time), web-node and web-browser.
Local mode's server is in `apps/api` (Hono on Bun, tested with `bun test`); `plans/technical/16-local-mode.md` is its RFC. Its MCP endpoint: `docs/mcp-architecture.md` (design), `apps/api/docs/mcp.md` (dev loop), `docs/agents.md` (for authors).
How to add an operation, recipe or chart type: `docs/authoring.md`. Visual rules: `DESIGN.md`.

Sessions, sprint landing branches included, work in `.claude/worktrees/<name>` (`git worktree add .claude/worktrees/<name> -b <branch> main`, then `bun install --frozen-lockfile`). The primary checkout stays on main, and merges to main happen there (`.claude/hooks/guard-primary-checkout.sh` asks before a branch switch in it).
Work whose goal is how something looks or feels (landing demos, docs walkthroughs, editor UI polish) follows `.claude/rules/ux-polish.md`.

## Commands

| Command | What it does |
| --- | --- |
| `bun install --frozen-lockfile` | Install; a fresh worktree needs it before anything else |
| `bunx playwright install chromium` | Browser for the browser projects and Playwright, once per machine |
| `bun run lint` | Biome over `apps` and `packages` |
| `bun run typecheck` | `tsc --noEmit`, then `tsc -p apps/api --noEmit` |
| `bun run test` | Every Vitest project |
| `bun run test -- <path>` | One test file; `--project web-browser` (or core, geography, mount, embed, library, web-node) for one project |
| `rr vitest-ci` | Vitest as CI runs it (six shards at two workers), all six at once on the Linux rr host; `scripts/vitest-ci-shards.sh` runs the same anywhere |
| `bun run test:server` | `bun test` over `apps/api` (never Vitest), without the release and Docker suites |
| `bun run dev:local` | Local mode against the Vite dev server (start `bun run dev` first) |
| `bun run test:release` | Builds the npm package and binaries and runs them; outside the gate |
| `bun run test:docker` | Builds and runs the image; needs Docker (`ensure-docker`); outside the gate |
| `bun run test:e2e` | Builds, then Playwright (`e2e/`); only for the cases `docs/testing.md` keeps there |
| `(cd apps/site && bun run build && bun run e2e)` | The site's own Playwright suite (`apps/site/e2e/`: search, analytics, walkthroughs) against a fresh site build; CI runs it, so the gate does |
| `bun run build:deploy` | The studio.steamfield.io deploy: editor and site builds, assembled into `apps/site/dist` with the editor in `app/` (README "Deployment"); `bun run build` stays the editor alone. Build it as production does with `WORKERS_CI_BRANCH=main PUBLIC_POSTHOG_KEY=phc_ci_probe` in front |
| `bun test scripts/assemble-deploy.test.ts` | The deploy assembly and the editor's `/app/*` headers; in the gate |
| `bunx playwright test -c apps/site/playwright.routes.config.ts` | The assembled deploy's routes, headers, redirects and CSPs under `wrangler dev`, after `build:deploy` with the key; in the gate |

The full gate is `bun run lint && bun run typecheck && (cd apps/site && bun run check) && bun run test && bun run test:server && bun run test:e2e && (cd apps/site && bun run build && bun run e2e) && bun test scripts/assemble-deploy.test.ts && WORKERS_CI_BRANCH=main PUBLIC_POSTHOG_KEY=phc_ci_probe bun run build:deploy && bunx playwright test -c apps/site/playwright.routes.config.ts`.

## Invariants

These hold across the code. A change that touches one of them covers every path listed.

- One writer for edits. Every project change goes through an operation in `packages/core/src/operations/` and reaches the editor only through `applyOperationResult` in `apps/web/src/editor/commands/run-operation.ts`. The one exception is a chart file changed outside the editor in local mode: `outsideChartChanged` records it as one undo step from a parsed project, dispatched only from `editor/autosave.ts`. `apply.ts` never throws, validates the result with `validateSpec`, and applies a batch all or nothing as one undo step. `apps/web/src/editor/commands/one-path.test.ts` enforces the single writer and that every registered operation has a test. An operation's `run` returns a new project and never mutates its input.
- Per-chart editor state is reset in two places: `chartOpened` (through `openedProject`) and `imported` in `apps/web/src/editor/state/state.ts`. New per-chart state goes in both. `outsideChartChanged` replaces the project like an undo step: it keeps dialogs and tools, clears the fix preview, and re-checks the table-column and part selection; new per-chart state also decides what it does there. Undo and redo re-check the table-column selection. The find-data request exists only while the chart has no source columns, and `editorReducer` enforces it.
- One mount path. The editor preview (`editor/canvas/Preview.tsx`), image export (`editor/commands/image-export.ts`) and the embed runtime (`packages/embed/src/runtime.ts`) all draw through `mountVisualization` in `packages/mount`. A mounting change covers all three, and all three kinds (chart, table, map). Thumbnails are separate: `charts/thumbnail.ts` renders charts statically. So is the MCP server's picture: `apps/api/src/mcp/render.ts` draws SVG and PNG with OpenChart's static renderers, from `imageSpec` for `write` results and `render_chart`.
- A mount's public methods never throw; failures go to `onError`. A failed update destroys the renderer and the next good spec mounts fresh. State that survives `update`: the selected element, an armed placement tool, dark mode and the font-warning set. A table interaction change remounts the table and keeps only the selection. Dark mode changes in place through `setDarkMode`.
- A bundled map's boundaries are attached at prepare time and never saved. `withoutBundledGeometry` (`packages/core/src/geography/reference.ts`) puts `UNATTACHED_TOPOLOGY` in their place; `serializeProject`, the file store, the HTTP chart routes and `saveChart` all call it, so an attached and an unattached project save the same text. An unattached project is a valid state: it parses, takes operations and saves. Every path that draws or exports checks it (the canvas, `editor/commands/image-export.ts`, `embedDocument`, and the MCP picture through `attachedCopy` in `apps/api/src/geography.ts`), and an uploaded (`embedded`) map keeps its geometry. The editor attaches only through `attachGeography`; a set that loads late arrives through the `boundariesAttached` action, which adds no undo step and is constructed only in `editor/autosave.ts`. Pinned by `packages/core/src/geography/reference.test.ts`, `apps/web/src/editor/commands/one-path.test.ts`, `apps/web/src/editor/state/boundaries-attached.test.ts` and `apps/api/tests/mcp/map.test.ts`.
- `Region id` (`REGION_KEY_FIELD`) is a prepared column that `withRegionKeys` writes from the match settings and nothing saves. It is not a Column, a published column, in the CSV or in the Get the data picker; `shippedData` returns the keys as `regionKeys` and only `embedDocument` writes them back onto the embed's rows. Pinned by `packages/core/src/geography/shipped-keys.test.ts` and `reference.test.ts`.
- A press whose operation cannot run without a bundled set goes through `runOperationWithBoundaries` (`editor/commands/boundary-press.ts`), which loads the set first and applies as one undo step. `geographyNeededBy` (`packages/core/src/operations/geography-needs.ts`) is the one list of calls that need a set, and the server's tools use it too; a new operation that reads `context.geography` is added there. Pinned by `geography-needs.test.ts` and `boundary-press.browser.test.tsx`.
- What in a table stops or weakens a map is one list, `mapDataChecks` in `packages/core/src/geography/data-checks.ts`; the tile, the picker, the Chart type tab and Refine read it, so a surface does not write its own check. `packages/core/src/geography/data-checks.test.ts` pins each check's sentence and fixes.
- Specs given to OpenChart are `structuredClone`d first. Published output derives from `imageSpec` (image export and embed) and `shippedData` (CSV, embed and publish); change the shared function, not one caller.
- Library writes happen in `chart-session.ts`, `library-actions.ts`, `legacy-migration.ts` and `bootstrap.ts`, and on the server in the HTTP chart routes and `saveChart` in `apps/api/src/mcp/chart-target.ts` (the MCP tools), which mirrors the routes' derived-meta and caller-meta branches. They build metadata with `recordFor` or `newChartMeta` (in a folder the server derives it with `deriveMeta` instead) and call `announceChartWrite` with the store's location, which tells this tab and, outside a folder, the other tabs; in a folder the events stream relays the server's changes through `announceLibraryChange`. Every store runs the shared contract `describeChartStore` in `packages/library/test/describe-chart-store.ts`: the memory and IndexedDB stores its caller-meta variant in Vitest, the file store and the HTTP store over `createApp` its derived-meta variant in `bun test`.
- Saved projects: `parseEnvelope` in `packages/core/src/project-format/parse.ts` migrates v1, validates v2 and refuses newer versions with `NewerProjectError`. A new optional field gets a checker in `parseProject`; a shape change needs a migration. `geography` is checked by `checkGeography` in `packages/core/src/geography/reference.ts`, which refuses an unknown boundary set with `ProjectFormatError`.
- Autosave runs 350 ms after an edit, on pagehide or a hidden tab, and when leaving the chart, and only in the tab that owns the chart lock. Viewer tabs can't change history.
- Expected refusals are typed (`ProjectFormatError`, `CellReadError`, `ImportRefusedError` and `Result` in `packages/core/src/errors.ts`, store errors in `packages/library/src/errors.ts` with their wire statuses in `packages/library/src/wire.ts`, `OperationInputError` and `OperationRefusedError` for operations) and their message is shown as is. Anything else shows a fixed sentence and logs. The refusal lists in `operations/apply.ts`, `editor/commands/importing.ts`, `charts/chart-session.ts`, `charts/library-failure.ts`, `packages/library/src/wire.ts` (`statusFor` and `errorFor`) and `thrownFailure` in `apps/api/src/mcp/results.ts` must agree. `GeographyLoadError` (in `errors.ts`, a bundled boundary set that failed to load) is shown as is where the map shows it and in the server's words by `thrownFailure`; the other lists never see it, because only `loadGeography` throws it and no operation, import, store or HTTP route loads boundaries.
- Chart types are listed in `GalleryTypeId`, `CHART_TYPE_METADATA` and `GALLERY_GROUPS`, `BEHAVIORS` and `CHART_TYPE_LABELS`; `packages/core/src/chart-types/registry.test.ts` pins the set.
- Imports follow `docs/architecture.md`. `apps/web/src/test/workspace-boundary.test.ts`, `packages/core/src/core-boundary.test.ts` (with a `noRestrictedImports` override in `biome.json` that stops core importing any `@openstudio/` package at lint time), `packages/library/src/library-boundary.test.ts`, `packages/assistant/src/assistant-boundary.test.ts`, `packages/geography/src/geography-boundary.test.ts` (its imports, and that only apps import it) and `apps/api`'s Biome plugin (`apps/api/biome-plugins/boundaries.grit`, probed by `apps/api/tests/boundaries.test.ts`) enforce the package rules; the folder rules inside `apps/web` are by convention.

## Code Review Rules

- Every invariant above that the change touches is covered on every path it lists, not only the one the task named.
- Inputs a user can supply (imported files, spec values, saved projects) get a defined result: a typed refusal with its message, never a crash.
- Tests follow `.claude/rules/testing.md`: the real store, operations and OpenChart, no mocks of our modules, queries by role and visible text, condition waits, whole-result assertions, each new test seen failing once. No test-only exports or branches in product code.
- A changed operation's test asserts the exact undo label.
- UI changes follow `DESIGN.md`; its "Do not" rows not checked by `design-rules` are checked by eye in review.
- No new `.skip`, `.only`, `biome-ignore` or `@ts-expect-error`, and no shorter wait than the 5 s default.
- An editor change that fails `e2e/docs-demo-labels.spec.ts` updates the demo's script or lookalike in the same PR.
