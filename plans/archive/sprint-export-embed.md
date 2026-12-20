# Plan: export-embed

Skill: sprint. Profile: sprint. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.10/shared/scripts/plan_graph.py
Status: DONE 2026-12-01, tag `export-embed-final`; merged to main (fast-forward to 3d088c8) 2026-12-01. Started: 2026-11-30 (epoch 1796073478). Timebox: none. Landing branch: sprint/export-embed.
Gate: `bun run lint && bun run typecheck && bun run test && bun run test:e2e` (about 240s), or `rr gate` (70 to 85s across hosts). Filtered tests: `bunx vitest run <path or pattern>`; one Playwright spec: `bunx playwright test e2e/<name>.spec.ts`. Typecheck: `bun run typecheck`.
Runner: `rr gate` for the full gate; plain commands inside lanes.
Worktree setup: `bun install --frozen-lockfile && bunx playwright install chromium`.
Suppressions: biome-ignore, @ts-expect-error, test.fixme
Manifests: bun.lock

Lanes run as Codex delegates through foreman (`foreman start <name> --new-worktree --from <scaffold sha> --setup "<worktree setup>" --contract <file> --write --model <model>`). Models: `gpt-6.1-sol` for lanes that need judgment, `gpt-6.1-terra` for settled ones, never a 6.2 model. Each contract carries the lane brief below and `.claude/rules/testing.md`, and drops foreman's in-run Codex review. Every lane gets a lane review by a `ce:code-reviewer` agent on opus, and the final review is opus too; the orchestrator also reads every diff and runs `check-lane` and the gate before merging. Files and folders move only with `git mv` or a script looping it, never by rewriting contents at a new path; a lane that moves files reports its rename count.

## Spec

Lands RFC 11 phases 1 to 3 (`plans/technical/11-export-and-embed-bundle.md`): the editor's chart drawing moves into a React-free mount module; Publish gets sized image export (PNG, SVG, JPG, presets, scale, background, chart only) and "Download data"; "Download embed" zips a self-contained folder whose runtime is a separate build, with "Test locally"; and "Get the data" plus the reader's URL parameters. First, the repo moves to the conventional workspace layout per the local-mode RFC's phase 0 (`plans/archive/technical/16-local-mode.md`, Phases 0 and "Modules and boundaries"), because the embed runtime is a package that the editor and, later, the local server both ship.

In scope: local-mode phase 0; RFC 11 phases 1, 2 and 3; every RFC 11 open decision as signed off (ship the runtime at its measured size with a ratchet, CSV as "Download data", no PDF, image settings not saved, no project file in the zip, table fallback is its first-page image, a "Site address" field remembered per browser, reader off in the embed).
Out of scope: RFC 11 phase 4 (dark mode and theme fonts after RFC 10, the HTML table fallback); local mode phase 1a onward; RFC 13 hosting; new OpenChart features (gaps get an upstream issue on tryopendata/openchart).
Assumptions:
- Layout follows RFC 16: `apps/web` (`@openstudio/web`, private), `packages/core` (`@openstudio/core`, private). RFC 11's `src/mount/` becomes `packages/mount` (`@openstudio/mount`, private) and `src/embed/` becomes `packages/embed` (`@openstudio/embed`, private), because the embed runtime imports mount and a package must not import from `apps/`. RFC 11 paths below are re-pathed accordingly.
- Inside `packages/core`: today's `src/core/*` becomes `packages/core/src/*`, `src/samples` becomes `packages/core/samples`, and the core-only fixtures become `packages/core/test/`, so every relative import inside them keeps its text. `exports`: `"./*": "./src/*.ts"`, `"./samples/*": "./samples/*.ts"`, `"./test/*": "./test/*.ts"`, all TypeScript source; app code imports `@openstudio/core/<module>`.
- RFC 11's phase-1 lanes are re-cut by dependency so no lane waits on a sibling: mount and the pure core functions land first, then the Publish UI and the runtime build, then Download embed, then Get the data and the Playwright suite.
- Lanes write their own tests from the test-case lists below (Codex delegates, each watching every new test fail once), rather than the scaffold holding them; the orchestrator reads them against the lists before merging.
- The `PublishVariants` board is not redrawn first; phase 3 uses the copy in RFC 11's Interface table, and the board redraw is logged as a follow-up.
Error model: as RFC 11 "Errors". Standing problems disable controls with their reason in words; unexpected failures show one `exportFailed` notice and log once; the embed keeps its fallback image on any reader-side failure.

## Contracts (scaffold commit)

Layout after phase 1 (phase 2 adds `packages/mount` and `packages/embed` stubs):

    package.json             openstudio-workspace, private: workspaces, catalog, root scripts only
    tsconfig.base.json       shared compiler options
    vitest.config.ts         projects: packages/core, apps/web (one invocation, so --shard still works)
    playwright.config.ts     cross-package suite over the built editor
    biome.json               root formatter and linter over apps/ and packages/
    e2e/                     Playwright specs and support, unchanged in place
    scripts/serve-dist.mjs   serves apps/web/dist
    apps/web/                the editor: src/, index.html, public/, vite.config.ts, vitest.config.ts
    packages/core/           src/ (today's src/core), samples/, test/ (core-only fixtures)
    packages/mount/          phase 2: mountVisualization; chart.ts, table.ts, map.ts, export.ts
    packages/embed/          phase 2 stub, phase 3: runtime.ts, loader.ts, scripts/build-embed.mjs

Phase 2 contracts: `MountOptions`, `MountedVisualization` and `mountVisualization` (RFC 11 "Mount contract") in `packages/mount/src/index.ts`; `ImageOptions`, presets, `imageSpec`, `fileName`, `largestScale`, `MAX_CANVAS_AREA` in `packages/core/src/export-options.ts`; `EmbedDocument`, `embedDocument`, `readEmbedDocument`, `EmbedRefusedError` in `packages/core/src/embed-document.ts`; `EmbedFolderInput`, `embedFolder`, the `files.json` manifest type in `packages/core/src/embed-folder.ts`. Each a stub that throws "not implemented" until its lane lands.

## Phases

### Phase 1: workspace layout (MVP)

Tag: export-embed-phase-1
Demo: `bun run dev` opens the editor at http://127.0.0.1:6007 from `apps/web`, unchanged; `bun run build` writes `apps/web/dist` with the same file list as before; `rr gate` passes.
Checkpoint: none (no timebox)
Test cases:
- The full gate passes with every existing test, none skipped, none deleted.
- `core-boundary.test.ts` lives in `packages/core/src/` and passes: core source imports only its own files, `@opendata-ai/openchart-core`, `-engine`, `d3-dsv`, and its own `package.json`; core tests may also import `packages/core/test` and `packages/core/samples`.
- A new boundary test fails if any file under `packages/` imports from `apps/` or names `@openstudio/web`, and fails if `apps/web` reaches into a package by relative path instead of its package name. Seen failing once by adding such an import.
- A new workspace test asserts every `package.json` under `apps/*` and `packages/*` carries the root's `version`. Seen failing once by changing one.
- `APP_VERSION` still reads the version (now from `packages/core/package.json`).
- `bun run build` output lists the same files as main's build, hashes normalized; the Pages build under `/openstudio/` passes e2e (`STUDIO_TEST_BASE_PATH=/openstudio/ bun run test:e2e`).
- `bunx vitest run --shard=1/2` and `--shard=2/2` from the root together run every test once (the `.rr.yaml` gate tasks).
- `bun run lint` checks `apps/` and `packages/` with the same rules and fixture exclusions as today; `bun run typecheck` checks every workspace.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | package.json, bun.lock, tsconfig.json, tsconfig.base.json, vite.config.ts, vitest.config.ts, playwright.config.ts, biome.json, index.html, .rr.yaml, .github/, scripts/, src/, public/, apps/, packages/, docs/, AGENTS.md, README.md, .claude/rules/, .gitignore, e2e/ | plans/archive/technical/16-local-mode.md (Phases 0; Modules and boundaries) | | gpt-6.1-sol | merged | foreman/ee-p1-migration | full gate green, same dist file list |

#### Lane a brief

- Goal: move the repo to `apps/web` and `packages/core` with no user-visible change, per RFC 16 phase 0, in two commits worth of change: first the moves with `git mv` only, then the path, config and specifier fixes. (The delegate leaves both uncommitted; the orchestrator splits them into the two commits by staging the renames first.)
- Interface: `packages/core/package.json` is `@openstudio/core`, private, `"type": "module"`, version equal to the root's, `exports` as in Assumptions, dependencies `@opendata-ai/openchart-core`, `@opendata-ai/openchart-engine`, `d3-dsv`, `world-atlas` (samples) from the root catalog. `apps/web/package.json` is `@openstudio/web`, private, depending on `@openstudio/core` as `workspace:*` and the app's current dependencies. Root `package.json`: name `openstudio-workspace`, private, `"workspaces": ["apps/*", "packages/*"]`, a `catalog` holding every shared version (exact pins as today), `packageManager` unchanged, and the scripts `dev`, `build`, `preview`, `typecheck`, `lint`, `test`, `test:e2e` keeping their names and working from the root. `bun run test` stays one `vitest run` over a root `vitest.config.ts` with projects for `packages/core` (node) and `apps/web` (node `*.test.ts` and browser `*.browser.test.tsx`), so `.rr.yaml`'s `bunx vitest run --shard=N/2` keeps working unchanged.
- Behavior:
  - What moves to `apps/web/`: `src/` except `src/core` and `src/samples` and the core-only fixtures; `index.html`; `public/`; `vite.config.ts`; the app's Vitest project config. `base: './'` and `cacheDir: '.vite'` stay, relative to `apps/web`.
  - What moves to `packages/core/`: `src/core/*` to `src/`, `src/samples` to `samples/`, and to `test/`: `src/test/fixtures/{broken-recipe,operation-assertions,phase-3-projects,refine-assertions,refine-inputs,refine-projects,refine-projects.test,v1-fixtures}.ts`, `src/test/fixtures/spreadsheets` if a core test reads it, `src/test/table-fixtures.ts`, `src/test/json-pointers.ts` and its test. `editor-state-fixtures.ts` stays in the app (it imports editor state); `annotate-projects.ts` stays unless only core tests use it. Check each with grep rather than this list alone.
  - Specifier rewrite in `apps/web`: every relative import that reaches into old `src/core`, `src/samples` or a moved fixture becomes `@openstudio/core/<path>` (`@openstudio/core/samples/patterns`, `@openstudio/core/test/fixtures/operation-assertions`). Relative imports inside `packages/core` keep their text.
  - `core-boundary.test.ts` moves with core; its `REPO` and allowed-outside paths are updated so the allowance is the package's own `samples/` and `test/`, and its "catches each kind of violation" cases still pass and still catch an import of `../../editor/canvas/Preview`.
  - `src/styles/design-rules.test.ts` (now in `apps/web`) still scans the app source and anything it scanned under old `src/core`; say in the handback which paths it covers.
  - Biome: the root `biome.json` covers `apps/**` and `packages/**`, keeps `!**/test/fixtures` style exclusions for both moved and remaining fixture folders, and `lint` runs `biome check apps packages`.
  - Typecheck: `tsconfig.base.json` with today's compiler options; each workspace's `tsconfig.json` extends it; the root `typecheck` covers every workspace and the root config files.
  - Playwright stays at the root; its `webServer` builds the editor and `scripts/serve-dist.mjs` serves `apps/web/dist`. CI: Pages uploads `apps/web/dist`; the cache and report paths still work. `.rr.yaml` commands keep working from the root.
  - `.gitignore` covers `apps/web/dist`, `apps/web/.vite` and any new per-package outputs.
  - Docs: `docs/architecture.md` gains the workspace map (apps and packages, import direction: `packages/core` imports nothing of ours; `apps/web` imports packages by name; nothing imports `apps/`), and folder names under `apps/web/src/`. `docs/testing.md`, `AGENTS.md`, `README.md` and `.claude/rules/testing.md` paths updated (`src/**/*.browser.test.tsx` becomes `apps/web/src/**/*.browser.test.tsx`, and so on). `plans/` is not edited.
- Decisions already made: conventional `apps/` and `packages/` names; core exports TypeScript source (no build step for packages); the root keeps `e2e/` and `playwright.config.ts`; history follows each file through `git mv`.
- Out of scope: `apps/api`, `packages/library`, `packages/mount`, `packages/embed`; any behavior change; renaming modules inside `src/`; upgrading any dependency; changing a test's assertions (only its import paths).
- Done when: `bun run lint`, `bun run typecheck`, `bun run test` and `bun run test:e2e` pass from the root; `STUDIO_TEST_BASE_PATH=/openstudio/ bun run test:e2e` passes; the build's file list matches main's with hashes normalized (report both lists' counts and the diff); the two new tests were each seen failing once.

### Phase 2: mount module and the pure export and embed functions

Scaffold: 5ff1e00
Tag: export-embed-phase-2
Demo: the editor canvas behaves as before (edit, select, place notes, replay, live typing, table column select) now drawn by `@openstudio/mount`; `bunx vitest run packages/core/src/export-options.test.ts packages/core/src/embed-document.test.ts packages/core/src/embed-folder.test.ts` passes.
Depends on: phase 1
Checkpoint: none

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | packages/mount/src/, docs/architecture.md, apps/web/src/editor/canvas/Preview.tsx, apps/web/src/editor/canvas/preview-contract.ts, apps/web/src/editor/canvas/mountRenderer.ts, apps/web/src/editor/canvas/preview-export.ts, apps/web/src/editor/canvas/useChartInteraction.ts, apps/web/src/editor/canvas/useReplay.ts, apps/web/src/editor/canvas/useControlledSelection.ts, apps/web/src/editor/canvas/useTableColumnSelect.ts, apps/web/src/editor/canvas/useTableDefaultSort.ts, apps/web/src/editor/canvas/mount-regressions.browser.test.tsx, apps/web/src/steps/visualize/refine/AxisSection.browser.test.tsx | RFC 11 Mount contract, apps/web/src/editor/canvas/Preview.tsx | apps/web/src/editor/canvas/preview-contract.browser.test.tsx, apps/web/src/editor/canvas/preview-regressions.browser.test.tsx, apps/web/src/editor/canvas/renderer-regressions.browser.test.tsx, apps/web/src/editor/canvas/replay.browser.test.tsx, apps/web/src/editor/live-typing.browser.test.tsx, apps/web/src/editor/table-header-select.browser.test.tsx, apps/web/src/editor/export-failure.browser.test.tsx | gpt-6.1-sol | merged | foreman/ee-p2a-mount | every canvas test listed in RFC 11 Testing passes unchanged |
| b | M | packages/core/src/export-options.ts, packages/core/src/export-options.test.ts, packages/core/src/embed-document.ts, packages/core/src/embed-document.test.ts, packages/core/src/embed-folder.ts, packages/core/src/embed-folder.test.ts, apps/web/src/styles/design-rules.test.ts | RFC 11 Bundle build, The folder, Testing (node) | | gpt-6.1-sol | merged | foreman/ee-p2b-core | node tests for the three modules pass |

#### Lane a brief

- Goal: move chart, table and map mounting out of React into `packages/mount` (`@openstudio/mount`), and make `Preview.tsx` a thin wrapper over it, with no change a user can see. RFC 11 "Modules and boundaries" and "Mount contract".
- Interface: implement `mountVisualization(container, spec: SupportedSpec, options: MountOptions): MountedVisualization` exactly as declared in the scaffold's `packages/mount/src/index.ts` (RFC 11 "Mount contract"); `chart.ts`, `table.ts`, `map.ts` hold one kind each and are loaded with dynamic `import()` so a bundle can split them; `export.ts` holds the export mapping. `@openstudio/mount` imports only OpenChart packages and `@openstudio/core`; nothing of `apps/`.
- Behavior:
  - Built from `mountRenderer.ts`, `preview-export.ts`, `useTableDefaultSort.ts`, `useReplay.ts` and the reader and interaction half of `useChartInteraction.ts`; those files are deleted or reduced to the React glue that stays in the editor.
  - `selectionColor` is an option; `Preview.tsx` reads `--accent` and passes it (`mountRenderer.ts:42` today).
  - `update` never remounts or replays (live typing); on a failed update it destroys the renderer and reports through `onError`, then a later good spec mounts fresh (`Preview.tsx:225-233` today).
  - `onDrawn` fires after each draw, resize and replay with `{ layout, width, height }`; for charts and maps it keys off `data-oc-render-gen`, for tables when `createTable` or `update` returns. `whenDrawn()` awaits `document.fonts.ready` and then the next draw.
  - `export({ format, scale, fonts })`: `svg` becomes `'svg-with-fonts'`, `scale` becomes `dpi` (OpenChart's pixel multiplier, so dpi = scale), `fonts` passes through, each `onFontWarning` family is logged once with `console.warn`. A table exports with `state: 'initial'` and refuses `jpg` with an Error naming the format.
  - `PreviewHandle.export` stays for now and delegates to the mounted instance's `export` at scale 1 (phase 3 replaces it with an off-screen render). The current export tests keep passing.
  - `reader: true` starts `createReader` only in read mode, as `useChartInteraction.ts:49-56`.
- Decisions already made: the editor keeps the reader (`reader: true`); the embed later passes `false`. `darkMode` is `'off'` from the editor until RFC 10.
- Out of scope: image sizing, the off-screen render, `ImageOptions`, any Publish UI, the embed runtime.
- Done when: every file in Tests passes unchanged, plus `apps/web/src/editor/canvas/mount-regressions.browser.test.tsx` for anything the review finds; `bunx vitest run apps/web/src/editor packages/mount`, lint and typecheck pass. New tests in `packages/mount` (browser mode) for: `update` does not remount (the container's first child is the same node after an update), a failed update calls `onError` with the engine's message and the next good update draws and calls `onError(null)`, `export` maps `svg` to an SVG string with an embedded `@font-face`, a table `jpg` export rejects, `whenDrawn` resolves after the draw.

#### Lane b brief

- Goal: the three pure core modules the image export and the embed build on. RFC 11 "Modules and boundaries" (rows for `export-options`, `embed-document`, `embed-folder`), "The folder", "Errors" and "Testing" (node).
- Interface: implement the scaffold's stubs in `packages/core/src/export-options.ts` (`ImageOptions`, `SIZE_PRESETS`, `imageSpec(spec, options)`, `fileName(title, ext)`, `largestScale(width, height)`, `MAX_CANVAS_AREA = 16_777_216`), `embed-document.ts` (`EmbedDocument`, `embedDocument(project, input)`, `readEmbedDocument(json)`, `EmbedRefusedError`) and `embed-folder.ts` (`EmbedManifest`, `EmbedFolderInput`, `EmbedFolderFile`, `embedFolder(input)`, `DEFAULT_EMBED_WIDTH = 640`). Only core imports; `core-boundary.test.ts` must still pass.
- Behavior: the node test cases in RFC 11 "Testing" for `export-options.test.ts`, `embed-document.test.ts` and `embed-folder.test.ts`, each one a test. Plus: `readEmbedDocument` rejects a wrong `format`, a newer `version` and malformed JSON with a message naming the problem; `fileName` never returns a path separator, a leading dot or an empty stem; `embedFolder`'s `index.html` contains no `</script` sequence inside the JSON block for any input; the iframe snippet's height is the document's measured height.
- Decisions already made: the alt text order (authored, then `generateAltText` for charts, then title and subtitle); `darkMode` from `project.theme.darkMode ?? 'off'`; withheld key columns are removed from `encoding.key`, `rowKey` and `points.key`; the refusal text is RFC 11's "The chart reads the Region column, which is not published. Publish it, or publish the columns the chart reads."
- Out of scope: fetching files, zipping, any DOM, any UI.
- Done when: `bunx vitest run packages/core/src/export-options.test.ts packages/core/src/embed-document.test.ts packages/core/src/embed-folder.test.ts packages/core/src/core-boundary.test.ts`, lint and typecheck pass.

### Phase 3: sized image export, Download data, and the embed runtime build

Demo: on Publish, export a Social card PNG at 2x of a chart with notes (2400 × 1260, named from the title), a table's SVG, and "Download data"; `bun run build` writes `apps/web/dist/embed/files.json` and the runtime.
Depends on: phase 2
Scaffold: 16a61d1
Tag: export-embed-phase-3
Checkpoint: none

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | apps/web/src/editor/commands/image-export.ts, apps/web/src/editor/commands/downloads.ts, apps/web/src/editor/canvas/Preview.tsx, apps/web/src/editor/canvas/preview-contract.ts, apps/web/src/editor/Canvas.tsx, apps/web/src/editor/EditorProvider.tsx, apps/web/src/steps/publish/, apps/web/src/editor/state/, apps/web/src/styles/design-rules.test.ts, e2e/support/publish.ts, e2e/studio.spec.ts, e2e/table-export.spec.ts | RFC 11 Interface, Errors, Testing (Image, Download data, migrated) | | gpt-6.1-sol | merged | foreman/ee-p3a-image | image and data browser tests and migrated e2e pass |
| b | M | packages/embed/src/, packages/embed/scripts/, apps/web/vite.config.ts, apps/web/package.json | RFC 11 Bundle build and output contract, runtime paragraph | | gpt-6.1-sol | merged | foreman/ee-p3b-runtime | runtime browser tests and files.json fetch test pass |

#### Lane a brief

- Goal: the Publish aside's Image section and "Download data", per RFC 11 "Interface", "Errors" and phase 1, with images made from an off-screen render at the chosen size.
- Interface: `exportImage(project, spec, options: ImageOptions, previewWidth)` in `apps/web/src/editor/commands/image-export.ts` mounts the `imageSpec(...)` result off-screen through `mountVisualization` (`reader: false`, `interaction: 'read'`), awaits `whenDrawn()`, calls `export({ format, scale })`, destroys the mount and downloads `fileName(title, ext)`. A measuring helper in the same module returns the off-screen `size()` for the caption and `largestScale`. `PreviewHandle.export` and its delegation are removed. Editor state replaces `exportFormat` with `imageOptions: ImageOptions` (default `DEFAULT_IMAGE_OPTIONS`) and an `imageOptionsChanged` action; `selectExportFormat` goes. `ImageSection.tsx` replaces `ExportSection.tsx` and `export-formats.ts` (`git mv` where a file becomes its successor). "Download data" sits after the published-data sentence in `PublishedData.tsx` and downloads `shippedData` rows as `<slug>.csv`.
- Behavior: the Image controls, table refusals, scale-limit refusal, render-error state and copy exactly as RFC 11's Interface and Errors tables say ("Tables export as PNG or SVG.", "A table's height follows its rows. Choose a width.", "Too large at 3x. Largest available: 2x", "Fix the chart in Visualize to export it.", "The image could not be made. Try again."). The caption shows the file name and pixel size, recomputed on each option change. The image follows the preview year (`selectPreviewSpec`). Image settings are not saved with the chart. One primary button (Download embed later; for now Export image stays secondary and `primaryAction` keeps its current target until phase 4). Verify the transparent background on a chart with labels; if label contrast breaks, file it upstream per RFC 11 "Engine work" and keep the option.
- Tests: RFC 11 "Testing", browser cases for Image and Download data, and every migrated assertion it lists (publish, export-failure, `e2e/support/publish.ts` callers in `studio.spec.ts` and `table-export.spec.ts`, which keep their checks). Design-rules exception for `font-chart` in `image-export.ts`, with its reason.
- Out of scope: the Embed section, the live thumbnail, PDF, saving options.
- Done when: the browser tests above, `bunx vitest run apps/web/src/steps/publish apps/web/src/editor`, `bunx playwright test e2e/studio.spec.ts e2e/table-export.spec.ts`, lint and typecheck pass.

#### Lane b brief

- Goal: the embed runtime and loader, built separately from the editor, per RFC 11 "Bundle build and output contract" and the runtime and loader paragraph under "The folder".
- Interface: `packages/embed/src/runtime.ts` (the page script: reads `#openstudio-chart`, `readEmbedDocument`, mounts with `interaction: 'read'`, `reader: false`, the document's `darkMode`, replaces the fallback after `whenDrawn()`, posts `{ type: 'openstudio:height', height }` to its parent on size changes); `packages/embed/src/loader.ts` (`embed.js`: each `div[data-openstudio]` not yet `data-openstudio-ready`, marks it, creates a titled borderless full-width iframe at `new URL('index.html', withSlash(value))`, accepts height messages only from that iframe's window with type `openstudio:height` and a finite positive height at most 10,000); `packages/embed/scripts/build-embed.mjs <outDir>` (two Vite builds with `configFile: false`: the runtime as an ES app build with `entryFileNames: 'runtime.js'`, hashed chunks and `base: './'`; the loader as one IIFE `embed.js`; copies OpenChart's stylesheet to `runtime/openchart.css`; writes `files.json` per `EmbedManifest`). A Vite plugin in `apps/web/vite.config.ts` runs the script into `.vite/embed` for dev and Vitest, rebuilds on changes under `packages/mount`, `packages/embed` and the core modules they import, and serves any request path ending in `/embed/<file>`. `apps/web/package.json`'s `build` becomes `vite build && node ../../packages/embed/scripts/build-embed.mjs dist/embed` (the one manifest line this lane may change).
- Behavior: RFC 11's runtime test cases in Vitest browser mode from an inline document (draws, replaces the fallback, posts a height, keeps the fallback and logs once with "OpenStudio embed:" on a broken document, follows `prefers-color-scheme` under `auto`, shows the authored tooltip on hover); loader cases (ignores another frame's message, an unknown type, an infinite or oversized height; a second loader does not mount twice); a browser test that fetches `embed/files.json` through the plugin from the editor's base URL and finds every listed file.
- Out of scope: the Get the data link and URL parameters (phase 5), the folder and zip (phase 4), size reductions beyond what the build gives.
- Done when: `bunx vitest run --project embed`, the plugin fetch test, `bun run build` producing `apps/web/dist/embed/files.json`, lint and typecheck pass. Report the gzip size of a chart page's runtime.

### Phase 4: Download embed and Test locally

Tag: export-embed-phase-4
Demo: "Download embed" on a chart, unzip, serve the folder with any static server, paste the snippet into a page; "Test locally" opens a working tab.
Depends on: phase 3
Checkpoint: none

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | apps/web/src/steps/publish/EmbedSection.tsx, apps/web/src/steps/publish/EmbedSection.browser.test.tsx, apps/web/src/steps/publish/PublishStep.tsx, apps/web/src/editor/commands/embed-download.ts, apps/web/src/editor/commands/test-embed.ts, apps/web/src/editor/state/selectors.ts | RFC 11 Interface, Errors, Test locally | | gpt-6.1-sol | merged | sprint/export-embed | Download embed and Test locally browser tests pass |
| b | S | packages/core/src/operations/publish.ts, packages/core/src/operations/publish.test.ts | RFC 11 Project format and operations | | gpt-6.1-terra | merged | foreman/ee-p4b-ops | operation tests pass |

#### Lane a brief

- Goal: the Publish aside's Embed section with "Download embed" and "Test locally", per RFC 11 "Interface" (Embed rows), "Errors" (embed rows) and "Test locally".
- Interface: `downloadEmbed(project, width)` in `apps/web/src/editor/commands/embed-download.ts` fetches `embed/files.json` and every listed file from the editor's base URL, renders the fallback PNG through the same off-screen path as `image-export.ts` (reference width `state.width`, 2x; a table draws its first page), reads Inter's bytes from an `?url` import of `apps/web/src/assets/InterVariable.woff2`, calls `embedDocument` and `embedFolder`, zips the result with fflate and downloads `<slug>.zip`. `openTestEmbed(project, width)` in `test-embed.ts` builds `index.html` with `embedFolder`, `runtimeBase` the absolute URL of the editor's `embed/runtime/`, stylesheet, fonts and fallback as `blob:` URLs, opens it as a `blob:` URL without `noopener`, then sets `opener = null`; blob URLs are revoked when the editor leaves the chart. `EmbedSection.tsx` renders the sentence, "Download embed" (the screen's primary button: `primaryAction`'s `'export'` now points at it, and Export image stays secondary), "Test locally", Segmented "Code" (Responsive, Iframe) over `CodeBlock` "Embed code", and the help line. The aside order becomes Checks, Embed, Image, footer.
- Behavior: the snippets exactly as RFC 11's Interface rows (responsive `div[data-openstudio]` plus `embed.js`; iframe with title, `width="100%"`, the measured height and `style="border:0"`), with `https://YOUR-SITE/<slug>/`. "Making embed…" while working. `EmbedRefusedError` shows its sentence inline under Download embed. A failed fetch or fallback render shows "The embed could not be made. Reload the page and try again.", logs once with the path, and downloads nothing. A blocked tab shows "Your browser blocked the new tab. Allow pop-ups for this site, then try again." inline.
- Tests: RFC 11 "Testing", Download embed and Test locally cases (fflate unzip with the full path list; withheld column absent from every file for a chart and a map with points; snippet names the slug; table `fallback.png` decodes at twice the reference width; inline refusal; `files.json` 404 notice through a fetch route the test controls; the `</script><img onerror>` cell opens a tab that draws and runs no injected code; blocked `window.open` message). Move the dependency on fflate only if it is already in `apps/web/package.json`; otherwise ask.
- Out of scope: Get the data (phase 5), URL parameters, dark mode beyond `'off'`.
- Done when: those browser tests, `bunx vitest run apps/web/src/steps/publish apps/web/src/editor`, lint and typecheck pass.

#### Lane b brief

- Goal: the two operation changes in RFC 11 "Project format and operations".
- Interface: `published.turnOffGetTheData` (new, input `{}`, label "Turn off Get the data", refused with `OperationRefusedError` "Get the data is already off." when already off); `published.setGetTheData` now requires at least one column and refuses an empty list with `OperationInputError` "“columns” must name at least one column. Turn off Get the data instead."
- Tests: `operations/publish.test.ts` cases for the new operation's result, label and refusal, and the empty-list refusal, through the public operation registry the existing tests use.
- Out of scope: the switch UI (phase 5 lane b).
- Done when: `bunx vitest run packages/core/src/operations/publish.test.ts`, lint and typecheck pass.

### Phase 5: Get the data, URL parameters, and the built embed across hosts

Tag: export-embed-phase-5
Demo: turn on "Get the data" with two columns; the embed shows the link and downloads only those; `?plain&transparent&dark&static` change the reader's page; `bunx playwright test e2e/embed.spec.ts` passes.
Depends on: phase 4
Checkpoint: none

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/embed/src/runtime.ts, packages/embed/src/runtime.browser.test.ts | RFC 11 phase 3 | | gpt-6.1-terra | merged | sprint/export-embed | runtime tests for the link and each parameter pass |
| b | S | apps/web/src/steps/publish/GetTheData.tsx, apps/web/src/steps/publish/GetTheData.browser.test.tsx | RFC 11 Interface (Get the data) | | gpt-6.1-terra | merged | sprint/export-embed | switch and column list browser tests pass |
| c | M | e2e/embed.spec.ts, e2e/support/embed.ts, playwright.config.ts | RFC 11 Testing (Playwright) | | gpt-6.1-sol | merged | sprint/export-embed | each case names its boundary and passes |

#### Lane a brief

- Goal: the reader-side "Get the data" link and the URL parameters in the runtime, per RFC 11 phase 3 and `project/EmbedPage.dc.html`.
- Interface: `runtime.ts` shows a "Get the data" link to `data.csv` beside the chart when the document's `getTheData` is true, and reads `plain`, `transparent`, `dark` and `static` from the page URL's query: `plain` hides the title and footer chrome, `transparent` clears the page and chart background, `dark` forces dark mode, `static` mounts without hover or animation.
- Tests: runtime browser cases from an inline document, one per parameter plus the link on and off, each asserting the whole visible result.
- Out of scope: the editor switch (lane b), Playwright (lane c).
- Done when: `bunx vitest run --project embed`, lint and typecheck pass.

#### Lane b brief

- Goal: the "Get the data" switch and column list in the Embed section, per RFC 11 Interface and `project/PublishVariants.dc.html`.
- Interface: `GetTheData.tsx` renders a `Switch` "Get the data" and, when on, a checkbox list of the shipped columns; turning it on calls `published.setGetTheData` with every shipped column, unticking the last column is disabled with its reason, and turning it off calls `published.turnOffGetTheData`. `EmbedSection.tsx` mounts it (one line; ask if more is needed).
- Tests: browser cases for on, off, choosing two columns, the disabled last column, and that the downloaded folder's `data.csv` holds only the chosen columns.
- Done when: those browser tests, lint and typecheck pass.

#### Lane c brief

- Goal: RFC 11's Playwright cases in `e2e/embed.spec.ts`, each naming its boundary: built runtime across origins and hosts (root, subpath, object-storage emulation with exact paths only; host page on a second origin; iframe height matches content; 390px host width redraws), no-script fallback, fidelity screenshot against the editor's paper within an anti-aliasing tolerance, and deployment wiring (`dist/embed/files.json`, every file served, OpenChart's stylesheet applied, gzip sizes under a ratchet budget recorded in the spec).
- Interface: helpers in `e2e/support/embed.ts`; static servers started per test and closed in a finalizer; `playwright.config.ts` changes only to add what the servers need.
- Done when: `bunx playwright test e2e/embed.spec.ts` passes three times in a row, lint and typecheck pass.

## Log

- 2026-11-30: plan written; RFC 11 lanes re-cut into phases 2 to 5 by dependency (see Assumptions).
- 2026-11-30: plan critique (sonnet DA, five findings). Applied to phase 1 by steering the running lane: (1) tests that resolve paths from `import.meta.dirname` (`parse.test.ts:261`, `core-boundary.test.ts`, `one-path.test.ts`, `design-rules.test.ts`) get their depth fixed and every scanner reports files scanned before and after; (2) non-TS fixtures (`test/fixtures/v1/*.studio.json?raw`, `spreadsheets/`) move with an export entry and are confirmed byte-identical; (4) the root keeps `"version"` for the workspace-version test. Rejected: (3) build check by names only, because the `/openstudio/` e2e run exercises `base` and `serve-dist.mjs`; (5) publish operations missing from contracts, because `published.getTheData` already exists in the project format and phase 4 (operations) tags before phase 5 (the switch and link).
- 2026-11-30: lane 1/a dispatched to Codex (`foreman/ee-p1-migration`, gpt-6.1-sol) from 526e990.
- 2026-11-30: owner direction: reviews are opus agents (no Codex in-run review), and moves use `git mv` or scripting, never hand copies. Lane 1/a steered accordingly before it had moved any file.
- 2026-11-30: phase 1 tagged `export-embed-phase-1` (d715cdb). Commits: 7c314eb (813 `git mv` renames only), 1cf4b2e (paths, configs, imports), 25ec968 (review fixes). Opus lane review: five findings, all fixed (e2e scanned by the boundary test with a test-helper exception; scanner count floors replaced by per-folder checks; bars import check given a cwd; REPO renamed PACKAGE; stale paths in DESIGN.md and fixtures.test.ts). Gate: rr 7/7. Tests 4,162 to 4,170; build file list unchanged (21).
- 2026-11-30: lane 2/a q2: lazy chart loading makes the first draw async; authorized turning a synchronous placeholder read in AxisSection.browser.test.tsx into a condition wait with the same expected value (the behavior is eventually correct; a timing assumption, not a product bug). No preload API.
- 2026-11-30: lane 2/a q1: dpi is OpenChart's pixel multiplier, so dpi = scale; the preview delegation keeps PNG at 2 and SVG at 1 to leave today's downloads unchanged.
- 2026-11-30: lane 2/b merged (1fd33e0, fixes 14caccb). Opus review: five findings, all fixed (map point keys kept and refused when withheld but required; combining marks kept in file names; specific readEmbedDocument errors; missing CSV refused; subtitle path and shippedSpec split). imageSpec lost its unused previewWidth. Two full-suite click timeouts during the lane were load from the parallel lane; both files passed alone.
- 2026-11-30: flaky tests: the two lane failures were whole-test timeouts against vitest browser mode's 15 s default (tick-five's last click had 422 ms left). Two concurrent full browser runs passed 807/807 twice; tick-five was the outlier at 4.3 s alone and 9.2 s under double load. Split it into an Undo case and a Redo case with every assertion kept (97c2d7a): about 2 s each alone, 6.6 s and 5.2 s under double load, level with the suite's slow tail (7.4 s max). authoring replacement-remaps (2.4 s alone, 6.2 s doubled) left as is. The overload came from the shared contract tail, which had each lane run the full suite; from phase 3 lanes run their filtered tests only and the full suite runs in `rr gate`.
- 2026-11-30: lane 2/a opus review: five findings, all accepted and sent to the lane (column select announced and cleared pins; cached rejected import and onError after destroy; whenDrawn redraw through public update; split index.ts into load.ts and draws.ts with doc blocks; whenDrawn and pre-load update tests that could pass broken).
- 2026-11-30: lane 2/a merged (5f232b1, fixes f8eb32f, merge e360be1). Review fixes verified by reading the diff: column changes call select; failed imports are evicted in load.ts; draw signals stop after destroy (draws.ts); whenDrawn redraws privately. The lane kept the first-mount error guard with a reason (a placement cancellation can fail before the chunk loads). Gate found the studio.spec SVG export check failing: svg-with-fonts embeds base64 font bytes that can spell NaN; the check now strips data URLs first (a NaN injected into the failed run's geometry still fails it). Gate rr 7/7. Phase 2 tagged `export-embed-phase-2`.
- 2026-11-30: lane 3/a q1: EditorProvider.tsx derives exportFormat from selectExportFormat; added to 3/a's owned files for removing that field only (no other lane touches it).
- 2026-11-30: lane 3/a q2: export-failure and editor-notice browser tests migrate their old Export cases to the Image controls, keeping all other assertions.
- 2026-11-30: lane 3/a q3: authoring.browser.test.tsx and any other test using the old Export controls migrate those parts only, listed in the hand-off.
- 2026-11-30: lane 3/a opus review: 22 findings, all accepted and sent to the lane (uncancellable off-screen mounts, stuck Export after a failed measurement, SVG scale caption, Download data without failure handling, orphaned CommandDeps.preview, resize churn, tests that could pass broken including the dropped table fallback transition). Scope widened for the fixes to commands.ts and its test stubs, canvasReducers.ts, export-options.ts, docs/authoring.md and Select.tsx's doc example.
- 2026-11-30: lane 3/b opus review: 23 findings, all accepted and sent to the lane (plugin captured every /embed/ path including Vite module URLs; awaited first build; uncoalesced and racing rebuilds; untitled responsive iframes; fallback cropped at 150px; bfcache teardown; post-draw errors leaving an empty stage; loader import side effects; weak table, map and draw-failure tests). Size cuts routed to the same lane: readEmbedDocument split out of embed-document.ts, lazy createReader in mount. Measured runtime before fixes: 351,741 bytes gzip plus 10,256 for the stylesheet. Engine packaging (d3-geo and topojson in every chart page) is an upstream OpenChart item.
- 2026-11-30: lane 3/a q4: a table's static export layout is taller than the live mount (60 rows at 16384: 3088 vs 3102.5), so table captions and area checks measure from a 1x SVG export; charts and maps keep size().
- 2026-11-30: lane 3/a merged (7e45514, fixes 80465dd). Spot-checked cancellation (abort and a 10 s deadline destroy the mount and remove the host) and per-frame rounded width updates. Table PNG at 2x measured at exactly twice its SVG viewBox (1538 by 1660 from 769 by 830). Contrast on transparent: axis-label fill equal to the Theme export, decoded corner alpha 0.
- 2026-11-30: lane 3/b merged (d8669c3, fixes 4465962, merge 4402ddf). Spot-checked the plugin: Vite's /@ and /node_modules/ URLs, non-files and traversal fall through to Vite. Runtime 329,205 bytes gzip for a chart page (339,461 with the stylesheet), down 22,542 after splitting readEmbedDocument out and loading the reader lazily. First gate after the merge: 16 browser files failed to load because the changed vite.config.ts gave the gate host a cold optimizer cache and Vite discovered react-dom/client mid-run and reloaded; react-dom/client is now pre-bundled for the browser project (cold local run shows no re-optimization). Gate rr 7/7. `bun run build` writes dist/embed/files.json with 13 files. Phase 3 tagged `export-embed-phase-3`.
- 2026-11-30: lane 4/b merged: published.turnOffGetTheData and the empty-list refusal, reviewed by reading (45 lines through the public operation interface; an empty saved list counts as on and can be turned off). 903 operation tests pass.
- 2026-11-30: lane 4/a opus review: 30 findings; 29 accepted and sent to the lane (uncancellable Download embed, no shared busy state, an injection test that could not fail, empty copyable snippets while refused or measuring, string-patched Test locally page, no canvas-limit check on the fallback, no CSP on the blob tab, blob URL growth, self-referential zip assertions). The scope finding is a record gap: EditorProvider.tsx, commands.ts and image-export.ts were in the lane contract's May change. Fix scope widened to embed-folder.ts, export-options.ts and test/document-menu.ts.
- 2026-11-30: lane 4/a q1: state.ts, overlayReducers.ts and state-ui.test.ts added for a new exportStopped action (clears exporting, no notice) used by refusals, blocked tabs and cancellation; exportEnded keeps its required message.
- 2026-11-30: lane 4/a merged (302b2e0, fixes ec0c503, merge 0d39d1b). Test locally opens a blob page with a CSP limited to the runtime origin for scripts. First gate after the merge: shell.spec's no-page-scroll check got 19 px on Publish. The Embed section pushed a Switch below the fold, and React Aria's absolute hidden input had no positioned ancestor, so it escaped the aside's scroll container. Switch, Checkbox and RadioGroup labels are now `relative`, as Segmented already was (347d127).
- 2026-11-30: gate rr 7/7 after 347d127. Phase 4 tagged `export-embed-phase-4`.
- 2026-11-30: lane 5/c q1: the fidelity case found the editor paper cropping the chart footer while the "Your embed is ready" notice shortened the desk (the overflow-hidden paper shrank as an auto grid row). Fixed on the landing branch (5ca0a89, desk rows auto-rows-max); the assertion stays.
- 2026-11-30: lane 5/a opus review: 11 findings, all accepted and sent to the lane (static missed map and table animation and blocked table controls for the mouse; default-blue link failing contrast in dark; no download attribute; dead link in Test locally's blob page; URL parameters unreachable through the responsive loader; three tests that could not fail). Scope widened to loader.ts, embed-folder.ts and test-embed.ts.
- 2026-11-30: lane 5/b opus review: 7 findings, all accepted and sent to the lane. Decision on the data-exposure finding: RFC 20 and RFC 11 give Get the data its own column list, so core keeps offering any prepared visible column; the UI lists all of them and the Publish sentence names columns Get the data adds beyond the chart (it said they stayed in the project). Scope widened to shipped-data.ts and a Switch aria-describedby prop.
- 2026-11-30: lane 5/a merged (f279718, fixes 7cfaa42, merge 42b74d8). Read the fix diff: the link sits absolute in the positioned container beside `.oc-source` when it fits and resets on each redraw; the loader forwards only the four flags; Test locally's page carries a CSV alternate link to a text/csv blob.
- 2026-11-30: lane 5/b merged (eb37a05, fixes on top, merge 92edc5c). shippedData exposes offerableColumns; publishedSentence separates staying columns from those Get the data offers.
- 2026-11-30: lane 5/c merged (6c2fbba, merge df6bd73). Swapped the helper's system `unzip` for fflate (root devDependency from the catalog). On the merged branch the loader budget failed at 770 gzip bytes against 730 because lane 5/a added parameter forwarding after 5/c measured; budget re-measured and set to 800 (d9bb475). Opus review of the spec running alongside the gate.
- 2026-11-30: first phase 5 gate: two Get the data browser cases timed out waiting 1 s for an embed download on the busy gate host (300 to 900 ms locally). Download waits in the Publish tests now use the export's 10 s deadline (fcc107e). Gate rr 7/7. Phase 5 tagged `export-embed-phase-5`.
- 2026-11-30: lane 5/c opus review: 15 findings, all accepted, sent to a follow-up run (ee-p5c-fix) from the phase 5 tag: per-host repetition, same-site hosts, iframe found by markup and title unasserted, fallback-gone and no-script checks that cannot fail, unproven height change, Get the data's real download uncovered, loose fidelity tolerance with an unexplained 0.33% difference, unverified runtime hash, loose budgets, a stylesheet check that passes by minifier accident, cwd-relative dist, undecoded host paths, server teardown order, and a possible shared-dist race between shards.
- 2026-12-01: lane 5/c fix q1: AA detection leaves 644 differing pixels in the fidelity case: the embed's plot is 0.65px narrower than the editor's at the same 768px viewBox. Ruled out font load timing (a forced redraw changes nothing) and font registration (the same text measures 59.97px in both). Left open as a sub-pixel difference; the limit is set from the measured residual.
- 2026-12-01: final review (two opus reviewers, packages and editor): 16 findings, 14 after merging two pairs, all accepted and sent to one run (ee-final-fix) because they share files: image export not cancelled on leaving the chart and a different busy rule from the embed; an empty Get the data list still shipping a link and blank data.csv; the iframe snippet height leaving out the link row; the missing Site address field (open decision 7); too-large scale reported as a generic failure; a second Test locally tab revoking the first's blobs; a non-responsive fallback page with body margin; unused manifest entry and styles; two title definitions; untested font warnings and static maps; a long startEmbed; a leftover mountRenderer.ts; missing doc blocks; and a readEmbedDocument re-export that could undo the runtime split.
- 2026-12-01: 5/c review fixes merged (f1acdf4). 8 cases, three runs in a row. Fidelity limits 680 (runtime) and 745 (fallback) pixels after pixelmatch AA detection, measured 644 and 706, both from the open 0.65px plot-width difference; an inverted-colour mutation fails both by ~390,000. The run's per-port build folder in playwright.config.ts was dropped: it copied the app's build command inline, and rr runs gate tasks one at a time per host so the shared-dist race does not occur there.
- 2026-12-01: final review fixes merged (739e916, merge 4d8bf3f). Read the diff: one export lifecycle (reportExport) for image, embed and Test locally; DATA_LINK_ROW_HEIGHT shared by core and runtime without growing the runtime (229,215 bytes gzip); Site address in localStorage behind a module that never throws; Test locally frees each tab's blobs on close (1 s poll) or on leaving the chart. embed, studio and table-export Playwright specs pass 14/14 after the merge.
- 2026-12-01: gate rr 7/7 after the final review fixes. Tagged `export-embed-final`. Open: the embed's plot is 0.65px narrower than the editor's at 768px (fidelity limits sized to it); OpenChart packs d3-geo and topojson into every chart page (upstream); the PublishVariants board needs redrawing for table export.
- 2026-12-01: merged to main by fast-forward (3d088c8) after the full Playwright suite passed under `/openstudio/`. Open items filed: tryopendata/openstudio#32 (0.65px plot width), #33 (PublishVariants redraw), #34 (runtime entry carries OpenChart's geo code). Correction: the geo code is not an OpenChart packaging bug. A Vite build that draws one line chart with openchart-vanilla 9.6.1 holds no d3-geo or topojson-client, so one of the runtime's own imports pulls it in; #34 tracks finding it.
