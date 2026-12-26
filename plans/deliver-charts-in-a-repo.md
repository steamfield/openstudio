# Plan: charts in a site's repository

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-26. Timebox: none. Landing branch: deliver/charts-in-a-repo.
Gate: `rr gate` (about 90s when the hosts are free). Filtered tests: `bun run test -- <path>` (Vitest), `bun test apps/api/tests/<path>` (server). Typecheck: `bun run typecheck`.
Runner: plain commands for lanes; `rr gate` for the orchestrator only.
Worktree setup: `bun install --frozen-lockfile`.
Suppressions: biome-ignore, @ts-expect-error

## Spec

An agent and a person make a chart together in OpenStudio, and a site draws the same file from its repository. The specs are [plan 35](35-charts-in-a-repo.md) and [its RFC](technical/35-charts-in-a-repo.md). Both were reviewed twice against the code, so this conversion gets no critique of its own.

In scope: milestones M1, M2 and M3 of plan 35. The Labs half runs beside it from `plans/deliver-studio-charts-in-labs.md` in the opendata repository, on its own landing branch. Its first phase needs this plan's phase 1, its second needs phase 2, its third needs phase 3.
Out of scope: M4 (two real articles, done by people), npm publishing (not set up yet), uploaded fonts in folder themes, everything in plan 36.
Assumptions: OpenChart is 10.0.0 in both repositories. A theme's footer may carry a brand line. Lanes write their own tests from the case lists here, and prove them with the mutations, because the behavior is spread over existing test files.
Error model: a refusal a person or agent can act on is a typed error with its sentence, shown where they are (tool text, notice, thrown to the site's build). A damaged `openstudio.json` or theme is a standing condition: the server runs with defaults and says so on the start line, in the library and in create replies. Anything unexpected is logged with its cause and shown as the existing fixed sentence.

## Contracts (scaffold commit)

In the scaffold, implemented and tested, because the server and the editor both need them:

- `StartingTheme` and `StudioTheme.footer.brand` (`packages/core/src/theme/types.ts`), `startedInTheme` and `hasDarkColors` (`theme/chart-theme.ts`)
- `OperationContext.newChartHeight`, applied by `chartType.choose` and `chartType.applyFirstSuggestion` when a table becomes a chart or map
- `reportSizes(project, width)` and `DEFAULT_CHART_WIDTH`
- `packages/library/src/folder-settings.ts`: `FolderSettings`, `FolderSettingsState`, `NO_FOLDER_SETTINGS`, `parseFolderSettings`, `readFolderSettingsState`, `FolderSettingsError`, `FolderOnServerError`
- `ChartEvent` `{ type: 'folderSettings' }`, relayed in the browser as `onFolderSettingsChanged`
- `ThemeMeta.source: 'folder'`
- `packages/reader`: the public types, `readChart` and `OPENCHART_VERSION` as stubs, the Vitest project and `bun run pack:reader`

Layout:

    packages/reader/
      src/index.ts                 public interface; readChart
      scripts/pack.ts              builds the bundle, its types and the tarball
    apps/api/src/folder-settings/
      read.ts                      reads openstudio.json and its theme inside the folder
      watch.ts                     holds the current state, watches the files, tells subscribers
    apps/api/src/routes/folder-settings.ts   GET /_studio/v1/folder-settings
    apps/web/src/store/folder-settings.ts    fetches the state and refetches on the event
    apps/web/src/store/folder-theme-store.ts a ThemeStore with the folder's theme on top

## Phases

### Phase 1: the reader and the look (M1)

Demo: a folder with an `openstudio.json` gives a new chart its theme, width and height in the editor and over MCP, and `readChart` from the packed tarball draws it in plain Node.
Scaffold: d3356285c470d8c86c342bf790773a8a7c8343cf

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/reader/, apps/api/tests/release/, docs/architecture.md, docs/test-map.md | contracts, packages/core/src/embed-document.ts, apps/api/scripts/bundle.ts | | gpt-6.3-astra | running | deliver/charts-in-a-repo-1a | the packed reader runs in plain Node outside the checkout |
| b | M | apps/api/src/, apps/api/tests/folder-settings/, apps/api/tests/mcp/, apps/api/tests/routes/, apps/api/tests/cli/, apps/api/tests/helpers/, apps/api/biome-plugins/boundaries.grit, apps/api/tests/boundaries/, docs/local-mode.md, docs/agents.md | contracts, apps/api/src/file-store/watch.ts, apps/api/src/mcp/chart-tools.ts | | gpt-6.3-astra | running | deliver/charts-in-a-repo-1b | a chart made over MCP starts in the folder's theme, width and height |
| c | M | apps/web/src/ | contracts, apps/web/src/themes/theme-library.ts, apps/web/src/store/open-store.ts | | opus | running | deliver/charts-in-a-repo-1c | a chart made in the editor starts in the folder's theme, width and height |

#### Lane a brief

- Goal: a package that turns the text of a saved chart into what a site draws, and a script that packs it into a tarball a site can commit.
- Interface: `readChart(text): ReadChart` and `OPENCHART_VERSION` in `packages/reader/src/index.ts`, as the scaffold declares them. `bun run pack:reader [--out <folder>]` writes `opendata-ai-openstudio-reader-<version>-<commit>.tgz` (seven-character commit, `-dirty` appended when the tree has changes) to `packages/reader/dist/` by default and prints the path as its last line.
- Behavior:
  - `readChart` is `parseProject`, then `embedDocument` (any runtime string and width; neither reaches the result), then the fields of `ReadChart`. `theme` is `chartTheme(project).ref`. `origin` is `project.dataOrigin`. `altWritten` is whether `altTextOf(project.spec)` found text. Optional fields are absent, not undefined.
  - `spec` equals `embedDocument(...).spec` for every sample in `packages/core/samples`.
  - A withheld column's values are nowhere in `JSON.stringify(readChart(text))`, including in `origin`'s own fields other than the SQL text.
  - The typed errors pass through unchanged: `ProjectFormatError`, `NewerProjectError`, `EmbedRefusedError`, `ImportRefusedError`. Export the four classes so a site can tell them apart. Text that isn't JSON throws `ProjectFormatError` "This is not a chart saved by OpenStudio.", with the cause kept. Valid JSON that isn't an OpenStudio project (a bare spec) gets the same sentence: a site must not publish an unprojected spec by accident.
  - A map on a bundled set is refused with `ProjectFormatError` "This map can't be drawn from its file yet. Export it as an image, or embed it." instead of the sentence that tells the reader to press a button. A map with uploaded boundaries is read.
  - `OPENCHART_VERSION` is the exact installed version of `@opendata-ai/openchart-core`, baked in at pack time and correct in the source tree too.
  - The tarball holds `package.json`, `README.md`, `LICENSE`, one ESM `index.js`, its declarations and nothing else. The bundle includes `@openstudio/core` and what it needs. It runs in Node 22 with no DOM. The packed `package.json` has no workspace or catalog ranges, no scripts and no devDependencies. Its only dependency is `@opendata-ai/openchart-core` at the exact version, for the types.
  - The declarations name no `@openstudio/*` module, so a site's typecheck needs nothing else. `SupportedSpec` is written there as the OpenChart types it stands for.
  - The README says what the package is for (build steps, not browsers), shows one example, lists the errors, says `origin.sql` becomes public if printed, and says to draw with OpenChart `OPENCHART_VERSION`.
- Entry points: only `readChart` and the pack script. The release workflow is out of scope: npm isn't set up.
- Invalid inputs: empty text, `null`, an array, a bare spec, a newer project, a recipe that no longer runs, a published list that leaves out a column the chart reads.
- Mutations: return `project.spec` instead of the embed's spec. Set `altWritten` from `alt` being non-empty. Leave the catalog range in the packed manifest. Skip the "not an OpenStudio project" check.
- Decisions already made: one ESM file; pack, don't publish; the version and commit are in the file name because package managers cache a tarball by name.
- Out of scope: loading boundaries, a browser build, a CLI, watching files.
- Tests: `packages/reader/src/index.test.ts` for reading. The packed package is tested in `apps/api/tests/release/reader-package.test.ts`, beside the other release tests: pack to a temp folder, unpack outside the checkout with a `node_modules` holding only its declared dependency, run it with plain `node`, and typecheck a file that imports it. Children are killed in a finalizer.
- Done when: `bun run test -- packages/reader`, `bun test apps/api/tests/release/reader-package.test.ts`, `bun run typecheck` and `bun run lint` pass, and `docs/architecture.md` (Workspaces table and import rules) and `docs/test-map.md` have the package.
- Review: `lane`. A public API contract.

#### Lane b brief

- Goal: the local server reads the folder's settings, serves them, and gives them to charts agents make.
- Interface:
  - `readFolderSettings(folder: string): Promise<FolderSettingsState>` in `folder-settings/read.ts`.
  - `createFolderSettings(folder, options): Promise<{ current(): FolderSettingsState; subscribe(listener: () => void): () => void; close(): void }>` in `folder-settings/watch.ts`. `subscribe` fires only when the state differs from the last.
  - `GET /_studio/v1/folder-settings` returns `FolderSettingsState`, declared with `createRoute`. Local and shared-token modes only; accounts mode answers 404 as for any unknown path.
  - `ToolContext.folder: { path: string; settings(): FolderSettingsState } | null`, null in accounts mode.
- Behavior:
  - No file: `NO_FOLDER_SETTINGS`, no problem.
  - A file that `parseFolderSettings` refuses: empty settings, no theme, `problem` is its sentence.
  - `theme` is resolved from the folder, with links resolved, and must stay inside it: "openstudio.json: "theme" must be inside this folder." A missing file: "openstudio.json: <path> isn't there. New charts use the default theme." An invalid one: "openstudio.json: <path>: <the ThemeFormatError sentence>". In each case the other settings still apply.
  - A theme whose id is a built-in's is refused: "openstudio.json: <path> has the id of a built-in theme. Give it another id."
  - A theme that names a font family OpenStudio doesn't bundle keeps working and sets `problem` "openstudio.json: <path> uses <family>, which OpenStudio doesn't have. Charts draw in a fallback font." Look at the first family of `config.fonts.family` and of each `config.chrome.*.fontFamily`. `render.ts`'s `families` already splits a stack.
  - A folder with `server` stops the start with a `UsageError` carrying the sentence of `FolderOnServerError`. When the key appears while the server runs, it becomes the problem.
  - The settings file, the theme file it names and a change of which file it names are all watched. An editor that saves by replacing the file is one change. A half-written file must not leave a lasting problem.
  - A change sends `{ type: 'folderSettings' }` on the event stream.
  - The start lines gain "Folder settings: <problem>" when there is one.
  - Over MCP, `create_chart` from `csv`, `rows` and `columnar` starts in the folder's theme, with `darkMode: 'auto'` when `hasDarkColors(theme.config)`. A JSON document keeps its own theme. Every operation context the MCP tools build carries `newChartHeight`. Reports, pictures and their sizes use the folder's width for a chart without its own, in every tool that calls `reportSizes`.
  - A create reply carries `problem` as a note while there is one.
- Entry points: `createChart`, `duplicateChart`, `change_chart` (`applyAndSave`), `replace_data`, previews, `render_chart`, `check_chart`, `measuredReport`, `pngResult`, `exportProof`, settled sequence pictures. Search for `reportSizes(`, `newId: () =>` and `applyOperation(` in `apps/api/src` for the rest. HTTP chart routes don't run operations and need nothing.
- Invalid inputs: `openstudio.json` is a directory, is unreadable, is a link out of the folder; `theme` is absolute, contains `..`, or links outside; the theme file is over 12 MB.
- Mutations: resolve the path without resolving links. Pass the width to the report but not the picture. Watch `openstudio.json` but not the theme file. Set `newChartHeight` in create but not in change.
- Decisions already made: the folder's state is read through a function because it changes while the server runs. `apps/api/src/mcp/` keeps its rule of no filesystem access.
- Out of scope: `place` and file paths in replies (phase 2), theme fonts from the folder, the editor.
- Done when: `bun test apps/api/tests/folder-settings apps/api/tests/mcp apps/api/tests/routes apps/api/tests/cli apps/api/tests/boundaries`, typecheck and lint pass; `docs/local-mode.md` documents `openstudio.json` and corrects "Themes and uploaded fonts stay in this browser's storage"; `docs/agents.md` says what a new chart starts with.

#### Lane c brief

- Goal: a person opening the folder in any browser gets its theme, width and height on new charts, and is told when the settings can't be used.
- Interface:
  - `store/folder-settings.ts`: loads `GET /_studio/v1/folder-settings` for a `folder` location through the served token, holds the state, refetches on `onFolderSettingsChanged` and on reconnect, and offers `currentFolderSettings()`, `onFolderSettings(listener)` and a React hook.
  - `store/folder-theme-store.ts`: `withFolderTheme(store: ThemeStore, settings): ThemeStore`. It lists and gets the folder's theme on top of the browser's, with `editable: false` and `source: 'folder'`, and answers `getDefaultId` with its id while there is one. `theme-library.ts` then needs no special case for lists, the default or opening one.
- Behavior:
  - `defaultTheme` returns the folder's theme, with `darkMode: 'auto'` when it has dark colors, so its type becomes `StartingTheme | null`. Without a folder theme everything works as today.
  - Every way to start a chart from data or a sample takes it: file, sheet, paste, sample, find-data's pending chart, and the assistant's. A saved project, spec or chart result keeps its own theme.
  - The folder's theme shows once in every theme list as "From this folder". A browser theme with the same id is hidden behind it. It can be applied, duplicated and exported. It can't be edited, deleted or replaced by an import; say why where the control would be.
  - Choosing another default in the browser is refused while the folder sets one: "This folder's openstudio.json sets the theme for new charts."
  - The canvas starts at the folder's width when a chart opens, and the width handle's reset (Enter) goes back to it. `previewWidth` and the sequence preview start there too. A width the person dragged stays for that chart until it closes, as today.
  - `newChartHeight` is in every operation context the editor and the assistant build, so choosing the first type gives the folder's height and one Undo takes back both.
  - A problem shows as a `Notice` at the top of the library, with the server's sentence and nothing to press. It goes away when the file is fixed, without a reload.
  - If the request fails, the library opens with defaults and one `console.warn`. It never blocks opening.
  - A settings change reaches open tabs: theme lists update, and the next new chart uses the new theme. An open chart is not restyled.
- Entry points: search for `defaultTheme(`, `listThemes(`, `768`, `newId:`, `initialEditorState` and `widthChanged`. The browser library, the demo and accounts mode never make the request.
- Invalid inputs: a 404, a body `readFolderSettingsState` refuses, a theme that fails to parse.
- Mutations: refetch on the event but don't tell the theme lists. Apply the width on first open but not on reset. Give the height to the editor's context but not the assistant's. Return the browser's default when both exist.
- Decisions already made: the folder wins over the browser's default. An open chart is never changed by a settings file.
- Out of scope: the Copy line in Publish (phase 2), editing `openstudio.json` in the app.
- Done when: `bun run test -- apps/web/src/store apps/web/src/themes apps/web/src/library apps/web/src/editor apps/web/src/theme-editor apps/web/src/assistant apps/web/src/test`, typecheck and lint pass. Browser tests use the real local server where `apps/web/src/test/local-server.ts` can start one with an `openstudio.json` in its folder. Follow `DESIGN.md` and `.claude/rules/ux-polish.md`.

### Phase 2: the agent's path (M2)

Demo: with one `.mcp.json` entry and nothing running, `create_chart` with a data file and an id makes `charts/<id>.studio.json` and answers with the line for the page.
Depends on: phase 1

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/stdio/, apps/api/tests/stdio/ | contracts | | opus | pending | | one call on stdio starts or joins the folder's server |
| b | M | apps/api/src/mcp/, apps/api/tests/mcp/, packages/core/src/chart-link/, packages/core/src/reading/ | contracts | | gpt-6.3-astra | pending | | an id, a spec and integer years work in create_chart |
| c | M | apps/api/src/cli/, apps/api/tests/cli/, scripts/ | contracts | | gpt-6.3-astra | pending | | init sets up a repository and a second run changes nothing |

### Phase 3: what a person set (M3)

Demo: an agent makes a chart, a person retitles it, and the agent's next title is refused until it names the title in `accept`.
Depends on: phase 2

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/changed-parts.ts, packages/core/src/changed-parts.test.ts, packages/core/src/changed-parts-operations.test.ts | contracts | | opus | pending | | every operation reports exactly the parts it changed |
| b | M | apps/api/src/file-store/, apps/api/src/attribution/, apps/api/tests/file-store/, apps/api/tests/attribution/ | contracts | | gpt-6.3-astra | pending | | a person's parts survive undo, a delete and a branch switch |
| c | M | apps/api/src/mcp/, apps/api/tests/mcp/, packages/core/src/operations/data.ts | contracts | | opus | pending | | an agent's change to a person's part is refused until accepted |

## Log

- 26 December. The M1 go/no-go check ran before the scaffold, on a throwaway script: 648 of 648 layouts of 324 Labs charts matched. The plan goes ahead. Findings are in the RFC under "M1: the reader and the look".
- 26 December. `docs/architecture.md` and `docs/test-map.md` belong to lane 1a. Lanes 1b and 1c report the rows they need, and the orchestrator adds them at landing.

## Follow-ups
