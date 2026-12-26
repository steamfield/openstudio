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
Tag: deliver-charts-in-a-repo-phase-1

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/reader/, apps/api/tests/release/, docs/architecture.md, docs/test-map.md | contracts, packages/core/src/embed-document.ts, apps/api/scripts/bundle.ts | | gpt-6.3-astra | merged | deliver/charts-in-a-repo | the packed reader runs in plain Node outside the checkout |
| b | M | apps/api/src/, apps/api/tests/folder-settings/, apps/api/tests/mcp/, apps/api/tests/routes/, apps/api/tests/cli/, apps/api/tests/helpers/, apps/api/biome-plugins/boundaries.grit, apps/api/tests/boundaries/, docs/local-mode.md, docs/agents.md | contracts, apps/api/src/file-store/watch.ts, apps/api/src/mcp/chart-tools.ts | | gpt-6.3-astra | merged | deliver/charts-in-a-repo | a chart made over MCP starts in the folder's theme, width and height |
| c | M | apps/web/src/ | contracts, apps/web/src/themes/theme-library.ts, apps/web/src/store/open-store.ts | | opus | merged | deliver/charts-in-a-repo | a chart made in the editor starts in the folder's theme, width and height |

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
Scaffold: 68d5044d8ab6bc849923b77c5557a478ac39ea3b
Tag: deliver-charts-in-a-repo-phase-2

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/main.ts, apps/api/src/background/, apps/api/src/cli/args.ts, apps/api/src/cli/environment.ts, apps/api/src/presence.ts, apps/api/src/server.ts, apps/api/src/app.ts, apps/api/src/routes/system.ts, apps/api/src/routes/health.ts, apps/api/tests/background/, apps/api/tests/cli/cli-arguments.test.ts, apps/api/tests/cli/cli-lifecycle.test.ts, apps/api/tests/cli/cli-startup.test.ts, apps/api/tests/system/, apps/api/tests/routes/, docs/local-mode.md | contracts, apps/api/src/file-store/folder-lock.ts, apps/api/tests/cli/cli.test-support.ts | | opus | merged | deliver/charts-in-a-repo | two starts at once end with one server that stops when idle |
| b | M | apps/api/src/stdio/, apps/api/tests/stdio/, apps/api/biome-plugins/boundaries.grit, apps/api/tests/boundaries/ | contracts, apps/api/src/mcp/server.ts, apps/api/src/mcp/tools.ts | | gpt-6.3-astra | merged | deliver/charts-in-a-repo | a tool call on stdio reaches the folder's server with the file's rows |
| c | M | apps/api/src/mcp/, apps/api/tests/mcp/, packages/core/src/chart-link/, packages/core/src/reading/, docs/agents.md, docs/mcp-architecture.md, apps/api/docs/mcp.md | contracts, packages/core/src/chart-link/linked-chart.ts, packages/core/src/chart-link/linked-years.ts | | gpt-6.3-astra | merged | deliver/charts-in-a-repo | an id, a spec and integer years work in create_chart |
| d | M | apps/api/src/cli/init.ts, apps/api/src/cli/help.ts, apps/api/tests/cli/init.test.ts, apps/api/tests/cli/cli-help.test.ts, scripts/install-local.ts, scripts/install-local.test.ts, apps/web/src/, README.md, apps/api/README.md | contracts, apps/web/src/store/folder-settings.ts, DESIGN.md | | opus | merged | deliver/charts-in-a-repo | init sets up a repository, and Publish copies the line for the page |

Contracts for this phase, in its scaffold:

- `apps/api/src/background/server-record.ts`: `ServerRecord { url, pid, folder, version, build, startedBy: 'person' | 'agent' }`, stored as `.openstudio/server.json`; `readServerRecord(folder)`.
- `apps/api/src/background/ensure.ts`: `ensureServer(folder, processes): Promise<EnsuredServer>`, throwing `ServerStartError` with a sentence. `attach(server, processes): Attachment`. `ServerProcesses` holds what only `main.ts` may touch: fetch, the clock, pids, stopping and starting a process.
- `apps/api/src/stdio/command.ts`: `runStdio(argv, streams, deps)`. `apps/api/src/cli/init.ts`: `runInit(argv, deps)`. `apps/api/src/background/command.ts`: `runEnsure`, `runStop`. Each returns its exit status and gets the whole `argv`, the command's name included. `main.ts` dispatches `mcp`, `init`, `stop` and `local --ensure --json` to them, so only lane a edits it afterwards.
- `ToolContext.folder` (from phase 1) gives lane c the path and the `place` line.

#### Lane a brief

- Goal: a folder's server can be found, started without a terminal, joined, stopped, and stops itself when nobody uses it.
- Interface: the contracts above; `--port auto`; `openstudio local <folder> --ensure --json`; `openstudio stop <folder>`.
- Behavior:
  - The server writes `server.json` (mode 0600) after it listens and removes it on every shutdown path, forced exits included, only while it still owns the folder lock, as the backup key does.
  - `--port auto` tries the port of the folder's last `server.json`, then 6170, then any free one. The port is bound by the server, never probed first. Links, `mcpOrigin` and the start lines use the bound port. A numeric port behaves as today.
  - The health route returns `folder` (real path) and `build` in local and shared-token mode. Accounts mode returns what it returns today.
  - `ensureServer`: read the record, check that the pid runs and that health answers within 2 s and names this folder's real path, and join. Otherwise start `local <folder> --no-open --port auto` detached with the same executable (source, bundle and compiled binary all work), its output going to a log under `.openstudio/logs`, and wait up to 10 s for a record. Losing the folder lock to another starter means joining the winner.
  - A joined server with another version or build is refused: "OpenStudio <a> is running for this folder and this command is <b>. Run openstudio stop <folder>, then try again."
  - A folder locked by a live process with no record after 2 s: "This folder is open in an older OpenStudio (process N). Run openstudio stop <folder>."
  - A start that takes over 10 s: "OpenStudio didn't start in 10 seconds. Its log is <path>."
  - A background server stops after 30 minutes with no open editor event stream, no MCP or chart request and no attached command. Attached commands beat once a minute and count as gone after three minutes. A server a person started never stops itself. The clock is injected.
  - `stop` ends the server of that folder by its record, or by the lock's pid for an older one, after checking that the pid belongs to a server of this folder. It waits for the exit and says "Stopped." With none running it says "Nothing is running for this folder." and exits 0.
  - `local --ensure --json` prints `{"url","pid","folder","version","started"}` on one line on stdout and nothing else there. Failures go to stderr with exit 1.
  - Shutdown becomes one function that signals, idle stop and `stop` all use. Its five-second deadline stays.
- Entry points: every place that reads `args.port` or prints a URL, both exits in `main`, `forceExit`, `stopWithoutFolder`, `folderGone`.
- Invalid inputs: a `server.json` that is damaged, names a dead pid, a reused pid, or another folder; a port taken between two starts; a folder that doesn't exist (ensure and stop never create one).
- Mutations: leave the record on SIGTERM. Join without comparing the folder. Count an editor stream as idle. Let a person's server stop itself.
- Decisions already made: shared-token mode puts the token file's path in no reply; the stdio command reads the folder's token file itself.
- Out of scope: stdio, data files, `init`.
- Done when: `bun test apps/api/tests/background apps/api/tests/cli apps/api/tests/system apps/api/tests/routes`, typecheck and lint pass. Process tests kill every child in a finalizer and use no fixed ports.

#### Lane b brief

- Goal: `openstudio mcp <folder>` is an MCP server on stdio that lists tools at once and forwards each call to the folder's server.
- Behavior:
  - It answers the handshake and `tools/list` itself from `MCP_TOOLS`, with `dataFile` added to the schemas of `create_chart` and `replace_data` and their "exactly one of" sentences. Listing starts nothing.
  - On each `tools/call`, find the folder: the argument when absolute; otherwise relative to the git root of the client's first root, when it declares roots, or of the working directory. Not in a git checkout: relative to that directory. Keep the roots until the client says they changed. Claude Code keeps one server when a session enters a worktree and only its roots change, so this is what sends a chart to the right checkout. Check that roots still arrive in the protocol era the client negotiates; if the newer era has none, offer only the handshake era.
  - A folder without `openstudio.json`: "No openstudio.json in <path>. Run openstudio init there." Nothing is created.
  - Then `ensureServer(folder)` once per folder, and forward over HTTP with the client's name, so a person sees who edited. Under a token, read the folder's token file. Send a beat every minute while attached.
  - A dropped connection: ensure again once and retry only tools that read. For a write: "The connection dropped. Read the chart before trying again."
  - `dataFile` is replaced by `csv`, `rows` or `columnar` before forwarding, and never reaches the server. With another source beside it, or a relative path, a folder, or a file that isn't there, refuse with a sentence that names the path and never its contents.
  - Files: `.csv` and `.tsv` as `csv`. JSON by shape: an OpenData result bare or under `body`, as `columnar`; a list of objects as `rows`; a saved result with `ok: false` is "That query failed, so there is nothing to chart: <path>". Anything else is refused by shape. The fixture is a real saved response: `/Users/riley/Projects/opendata/plans/articles/2026-09-17-stisd/results/` holds some; copy a small one in and remove nothing from its envelope but rows.
  - Limits: 5 MB for a file, 20,000 rows, 4 MiB for the request, each with its own sentence before anything is sent.
  - Stdout is protocol only. Everything else goes to stderr. Closing stdin ends the command within a second and leaves the server running.
- Interface: `runStdio(argv, streams, deps)`, with `ensureServer`, `fetch`, the clock and the filesystem passed in; tests pass an `ensureServer` that returns a real local app started by the test support, not a mock.
- Entry points: `create_chart`, `replace_data`. Every other tool passes through untouched, unknown ones included.
- Invalid inputs: a BOM, CRLF, an empty file, a symlink to a regular file (allowed), a device file, 20,001 rows.
- Mutations: start the server on `tools/list`. Retry a write. Ignore roots. Leave `dataFile` in the forwarded call.
- Out of scope: `origin` (phase 3), starting servers, resources and prompts.
- Done when: `bun test apps/api/tests/stdio apps/api/tests/boundaries`, typecheck and lint pass, and one test runs the real command as a child process with the SDK's stdio client.

#### Lane c brief

- Goal: an agent names its chart, may start from an OpenChart spec, gets years read as years, and is told where the file is and what to put in the page.
- Behavior:
  - `create_chart` and `duplicate_chart` take `id` (`CHART_ID_PATTERN`). In use: "A chart called <id> exists. Read it with read_chart and use change_chart." In Trash: "<id> is in Trash. The author can restore it in the editor, or choose another id." Decide both from the store before any work, and turn a lost race on `expectedRevision: null` into the first sentence.
  - `spec` is a fourth source, through `linkedChart`. An unsupported graphic gets the sentence a link gets. `linkedChart` takes an optional `StartingTheme`: a spec without a theme starts in it, and one with its own keeps it. Its own height is kept, otherwise the folder's applies. `type` with `spec` applies after import, as it does for a JSON document.
  - `suppliesOneSource`, `DATA_SOURCE_MESSAGE` and every description name the four sources.
  - A columnar or rows column of integers is read as years when its name says so (`year`, `fiscal_year`, `school_year`, in any case and with separators) and every value is from 1000 to 2999 (values missing allowed). Put the rule beside `linked-years.ts` and share its naming rule. Columnar input types every column, so a declared integer type must not stop it. A column named `year` holding 1 to 12 stays a number. `{year, value}` rows with `type: "column"` work, and with no type suggest a time chart, not a scatter plot.
  - `COLUMNAR_KEYS` gains `execution_time_ms`.
  - With a folder: write replies gain "File: <absolute path>", and `create_chart` and `duplicate_chart` gain "For the page: <place line>" when the settings have one. Without a folder nothing is added.
  - `list_charts` matches `query` against ids too.
  - A reply for a chart that became a table because no type fits says to name a type.
- Entry points: `createChart`, `duplicateChart`, `replaceData` for years and keys, `writeResult`.
- Invalid inputs: an id with a dot, a slash, 65 characters or an empty string; two sources; a spec over the size limit; a spec with a remote `data.url`; a prototype key in a spec.
- Mutations: check the id after saving. Drop the Trash case. Type a 1 to 12 `year` column as a year. Give a spec with its own theme the folder's.
- Decisions already made: `docs/agents.md` says integer years stay numbers, and changes with this. `docs/mcp-architecture.md` and `apps/api/docs/mcp.md` describe these tools too.
- Out of scope: `origin`, `accept`, data files.
- Done when: `bun test apps/api/tests/mcp`, `bun run test -- packages/core/src/chart-link packages/core/src/reading`, typecheck and lint pass.

#### Lane d brief

- Goal: one command sets a repository up, one installs the build from this checkout, and the person can copy the page's line from the editor.
- Behavior:
  - `openstudio init <folder>`: creates the folder with `openstudio.json` (`{}` plus nothing it can't know) and `charts/` when missing, and adds an `openstudio` server to `.mcp.json`. Use the nearest one from the folder up to the git root, or create one at the root. The entry is `{"command":"openstudio","args":["mcp","<folder relative to the git root>"]}`. Other servers, key order and indentation stay.
  - It prints what it changed, one line each, then the Codex command that does the same. A second run says "Already set up." and changes no bytes.
  - It refuses a `.mcp.json` it can't parse, an existing `openstudio` entry that points elsewhere (it names both), a folder outside a git checkout, and a link that leaves it.
  - When `openstudio` isn't on the PATH, it says so and how to install, and still finishes.
  - `bun run install:local [--dir <bin>]` builds the binary and links it into `~/.local/bin`. It says when that folder isn't on the PATH, replaces only a link or file it made, and prints the version.
  - `openstudio --help` and each command's page cover `mcp`, `init`, `stop` and `--ensure`.
  - In the editor, Publish shows "For your page" with the folder's `place` line filled in for this chart and a Copy button, only when the folder sets one. Follow the row that copies a link. Copying says "Copied", as elsewhere.
- Invalid inputs: a folder path with spaces, `.`, a trailing slash, a file where the folder should be; `.mcp.json` with comments, or `mcpServers` as a list.
- Mutations: rewrite `.mcp.json` on a second run. Use an absolute path. Show the row with no `place`.
- Out of scope: installing from npm, Windows.
- Done when: `bun test apps/api/tests/cli/init.test.ts apps/api/tests/cli/cli-help.test.ts`, `bun run test -- scripts/install-local.test.ts` and the Publish tests in `apps/web/src/` pass, with typecheck and lint.

### Phase 3: what a person set (M3)

Demo: an agent makes a chart, a person retitles it, and the agent's next title is refused until it names the title in `accept`.
Depends on: phase 2
Scaffold: b88d9d109fd0071b161aa89f58cdb0a6d250fe49
Tag: deliver-charts-in-a-repo-phase-3

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/changed-parts.ts, packages/core/src/changed-parts/ | contracts, packages/core/src/project-format/types.ts, packages/core/src/operations/registry.ts | | opus | merged | | every operation reports exactly the parts it changed |
| b | M | apps/api/src/file-store/, apps/api/src/attribution/, apps/api/tests/file-store/, apps/api/tests/accounts/attribution/ | contracts | | gpt-6.3-astra | merged | deliver/charts-in-a-repo | a person's parts survive undo, a delete and a branch switch |
| c | M | apps/api/src/mcp/, apps/api/tests/mcp/, docs/agents.md, docs/mcp-architecture.md, apps/api/docs/mcp.md | contracts | | opus | merged | | an agent's change to a person's part is refused until accepted |
| d | S | packages/core/src/opendata/, packages/core/src/operations/, apps/api/src/stdio/, apps/api/tests/stdio/ | contracts, packages/core/src/project-format/data-origin.ts | | gpt-6.3-astra | merged | deliver/charts-in-a-repo | a chart made from a saved query keeps the query, and a hand edit drops it |

Contracts for this phase, in its scaffold:

- `packages/core/src/changed-parts.ts`: `CHART_PARTS`, `ChartPart` (one of the list, or `note:<id>`), `isChartPart`, `changedParts(before, after): ChartPart[]` in list order, `partGroups(parts): PartGroup[]` (`{ part, includes }`, the table of what a part stands for), `describeParts(parts): string`. The scaffold's version compares the text parts and the chart type and calls everything else `other`, so lanes b and c can test with titles from the start.
- `apps/api/src/file-store/person-parts.ts`: `PersonPart { part, at, revision }`; `PersonParts` is `{ status: 'none' }`, `{ status: 'known', parts: PersonPart[] }` or `{ status: 'unreadable' }`. `FileStore.personParts(id)`, optional on `RouteStore`. No reader on the store means `none`.
- `packages/core/src/opendata/query-origin.ts`: `QueryOriginInput { sql, title?, params?, retrievedAt? }`, `queryOrigin(input, now): { ok: true, origin } | { ok: false, reason }`. The reason is a sentence for the reply.
- `PutOptions.origin` with an empty `changes` list means an agent saved and nothing needs announcing.

#### Lane a brief

- Goal: given two versions of a chart, name what differs in words an agent and a person share.
- Behavior:
  - The names and what each stands for are in the RFC under "M3: what a person set". Every key of `StudioProject` and of each spec type maps to one name. `writtenBy`, `version` and differences that only normalize (absent against default, key order, a rebuilt snapshot of the same theme) are ignored.
  - `changedParts` returns full names, never groups. `partGroups` groups for wording only: a head part that is present takes the parts it usually drags along; those without their head stand alone.
  - Notes are compared by id. A note that moved, changed or went is `note:<id>`. Annotations without ids are matched by position and named by it.
  - Prepared rows inside the spec follow from the source and the recipe, so they never report on their own. `dataOrigin` belongs to `data`.
  - `describeParts` reads as a phrase: "title, chart type (with its columns and legend), note “2020 peak”" when the note's text is known from the group's input, otherwise its id. Keep it to words an author uses.
- Tests: one table over every operation in the registry, with a real project, the call and the exact set. The test fails when an operation is missing from the table. A second test walks the saved keys (from the parser's own field lists, and from the types if the lists don't cover them) and fails on one without a name. Opening and saving each sample unchanged reports nothing.
- Invalid inputs: a chart that became a table; a different theme with the same colors; two projects in different saved versions; a spec with unknown extension keys (`other`).
- Mutations: return the groups. Drop `legend` from a type change. Report `data` when only the recipe changed. Report `theme` after a rebuild of the same theme.
- Out of scope: storing or refusing anything.
- Done when: `bun run test -- packages/core/src/changed-parts`, typecheck and lint pass.

#### Lane b brief

- Goal: the folder's store knows which parts of a chart a person set since an agent last saved it, without asking who made each save.
- Behavior:
  - One file for each chart, `.openstudio/person-parts/<chart id>.json`: `{ agentSave, held, seen }`. `agentSave` is the project text the last agent save left. `held` is the parts kept from before it. `seen` is when the store first saw each later difference. Both map a part to `{ at, revision }`.
  - A person's parts are `held` plus `changedParts(agentSave, current)`. A difference the person undid is gone. A `seen` entry for it goes too.
  - A put with `origin` starts the record when there is none, creation and duplication included. Otherwise it works out the person's parts from the version it replaces, takes away `changedParts(previous, saved)`, stores the rest as `held`, and replaces `agentSave`. Do this in the chart's queue, with the save, so a failed or stale put changes nothing.
  - A put without `origin` never starts a record. When there is one, it updates `seen`, and writes the file only if the set of parts changed, because the editor saves often and `agentSave` can be large.
  - An edit in a text editor, a checkout and an edit while the server was off are found the next time the chart is read or refreshed. Their time is then.
  - `personParts(id)` compares with the version on disk now, not a cached one. The tools call it between reading a chart and a save guarded by that revision.
  - Delete keeps the record and so does a file that vanishes. Restore finds it again. Only purging removes it, `purgeRemoved` and `only` included. A new chart under a purged id starts with none.
  - A record that can't be read or parsed is logged once with its cause and answers `unreadable`. The next agent save replaces it.
  - A record that can't be written is logged and doesn't fail the chart's save. The chart is already saved, and the agent would retry it.
  - `memberStore` forwards `personParts`. The record is about the chart, not a member.
- Entry points: `put`, `writeRecord`, `refresh`, `changed`, `purge`, `purgeRemoved`, `restore`, the shadow file rules in trash.
- Invalid inputs: an `agentSave` in an older saved version, a record with an unknown part name (kept, since a newer OpenStudio may have written it), a record for a damaged chart (`unreadable`, nothing thrown), an id that differs only in case.
- Mutations: work out `held` from the new version instead of the replaced one. Drop the record on delete. Start a record on a person's save. Update it before the chart's write succeeds.
- Out of scope: refusing changes, reply wording, the editor.
- Done when: `bun test apps/api/tests/file-store apps/api/tests/accounts/attribution`, typecheck and lint pass, with the cases above run against a real folder.

#### Lane c brief

- Goal: an agent can't undo a person's work by accident, and can when the person asks it to.
- Behavior:
  - `create_chart` and `duplicate_chart` always save with `origin`, its list empty when no operations ran.
  - `read_chart` lists what a person set, with times: "A person set: title (26 Dec, 14:05 UTC), legend. Ask before changing these." With `unreadable`: "OpenStudio can't tell what a person changed on this chart." With none, or no store reader, it adds nothing.
  - `change_chart` takes `accept`, a list of part names. Inside `saveBatch`, on each attempt, compare the live project with the result. A part that is a person's and isn't accepted stops the save: "A person set the title and the legend. Nothing was saved. If they asked for this, send the same call with accept: ["title","legend"]." The list holds every blocked part, so one retry is enough.
  - Accepting a part also accepts what it stands for in `partGroups`. A name that the change doesn't touch is refused and named: "accept lists labels, which this change doesn't touch." A name that isn't a part is refused with the valid ones.
  - `replace_data` runs the same check on its result. Its `accept` holds consequence codes and part names: split them first, match codes exactly as today, and check parts as above. When both are needed, one reply lists both, and one retry carries both. Today `accept` needs the chart's id and revision. Keep that for codes and for parts here. `change_chart` doesn't need a revision to accept.
  - `preview_changes` and `preview: true` report which parts would be refused, and never fail over it.
  - `create_chart` and `replace_data` take `origin` (`sql`, `title`, `params`, `retrievedAt`). `queryOrigin` completes it and the project stores it with the save. When it can't, the chart is saved without one and the reply gives the reason. A replacement without `origin` clears the old one, as today. Say what the input is for in the schema: the query behind the rows.
  - `mcp/columnar.ts` and `docs/agents.md` tell agents to leave the SQL out. Both change.
  - The tool call's log record gains `refusedParts` and `acceptedParts`, whatever the log settings. Names only, never values. An accepted part counts only when it was a person's.
- Entry points: `applyAndSave`, `saveBatch`, `replacementFeedback`, `previewChanges`, `saveCopy`, `createChart`, `readChart`, `recordToolCall`. Sequence tools go through `change_chart`.
- Invalid inputs: `accept: []`, a duplicate name, `note:` with an unknown id, a code where a part belongs; `origin` with an empty `sql`, a bad date, SQL that reads no dataset.
- Mutations: check once before the retry loop. Accept everything when one part is accepted. Save `origin` on a refused replacement. Log an accepted part nobody set.
- Decisions already made: refusing, not warning, until two articles show how often a refusal is then accepted.
- Out of scope: how parts are found or stored, data files.
- Done when: `bun test apps/api/tests/mcp`, typecheck and lint pass, with these run end to end over a real folder: create, a person's retitle, a refused title, an accepted one; an edit between the agent's read and its write; a type change that would drop a legend a person set.

#### Lane d brief

- Goal: a chart made from a query says which query, and stops saying so once its rows are no longer that query's.
- Behavior:
  - `queryOrigin`: `kind: 'opendata'`; datasets from `outlineQuery(sql).sources`, without a `:view`, once each; `title` as given or the first dataset's name; `params` as given or empty; `retrievedAt` as given or now, in ISO form; `url` the first dataset's page on tryopendata.ai, built as the editor builds it for a query it runs itself (find that code and share it). SQL that names no dataset, and a date that isn't one, give a reason. The result passes `checkDataOrigin`.
  - Operations that change the imported rows drop `dataOrigin`: editing cells, adding or deleting rows or columns, `data.editSource`, the header row and transpose. Reading a column as another type, renaming or hiding one, filters and recipe steps keep it. The query's rows are still there under those.
  - The stdio command fills `origin` from a `dataFile` that holds SQL, for both tools, unless the agent sent its own. `retrievedAt` is the saved result's own (a top-level `retrievedAt` beside `sql`, which the Labs scripts will write), or the file's modified time. `params` come from the file when it has them.
- Entry points: every operation in `source-cells.ts`, `source-rows.ts`, `source-columns.ts`, `source-reading.ts` and `editSource` in `data.ts`, which `data.setColumnType` also uses.
- Invalid inputs: SQL with a comment or a string naming a dataset, a CTE named like one, two statements, quotes around `"provider/dataset:view"`, a saved result whose `sql` is empty.
- Mutations: leave the origin on after a cell edit. Drop it on a rename. Use now when the file has a time.
- Decisions already made: undo restores the origin with the rest of the project, so nothing special is needed.
- Out of scope: the tools' schemas (lane c), showing the origin anywhere new.
- Done when: `bun run test -- packages/core/src/opendata packages/core/src/operations`, `bun test apps/api/tests/stdio`, typecheck and lint pass.

## Log

- 26 December. The M1 go/no-go check ran before the scaffold, on a throwaway script: 648 of 648 layouts of 324 Labs charts matched. The plan goes ahead. Findings are in the RFC under "M1: the reader and the look".
- 26 December. `docs/architecture.md` and `docs/test-map.md` belong to lane 1a. Lanes 1b and 1c report the rows they need, and the orchestrator adds them at landing.
- 26 December. The lanes share the landing checkout instead of a worktree each. The orchestrator runs from the opendata repository, and its delegate tool only makes worktrees of that one. The lanes' files don't overlap, so the orchestrator commits each lane by path.
- 1a. The brief asked that no withheld value appear in the query's own fields. The lane did it by refusing such a file. Dropped: filtering by a state and then hiding the state column is ordinary, and the SQL names the value anyway. The README says what printing the query publishes.
- Phase 1 review. Five findings, all fixed: a changed brand line now makes a chart out of date, a backup holds the browser's own themes and default, a map on uploaded shapes starts at the folder's height, a changed number no longer announces a theme change, and one function in core turns a folder's theme into a starting theme. A theme that drops its brand line doesn't mark charts out of date, because a chart can carry a line of its own.
- Phase 3 got a fourth lane, d, for the query behind a chart. It was spread over the tools lane and `operations/data.ts`, and it touches neither the store nor the refusals.
- 2c. The brief named the copy's id `id`, which `duplicate_chart` already uses for the source. The lane let `id` mean either, depending on a new `sourceId`. Changed at landing: `id` stays the source and `newId` names the copy.
- Phase 2 review. Fixed: `stop` no longer ends a backup that has the folder's lock, a background server ignores `OPENSTUDIO_TOKEN`, and `init` refuses an `.openstudio` that links out of the checkout. The stdio command now looks up the folder's server for every call, because a remembered address can belong to another folder's by then. Rejected: the same link check in `openstudio mcp`, because a repository that could plant that link also writes the `.mcp.json` that runs commands; `install:local` replacing a hand-made link to another checkout's built binary, because that link is what the script itself makes, and builds from source sharing the build name `source`, because a checkout's files change under a running server anyway.
- 3a. Two false reports fixed at landing. Any edit to a chart whose recipe names a missing column also reported `data`, and new data on a map in equal steps with a total beside its regions also reported `colors`.
- Final review, 21 findings in three reviews. Fixed 17. In the background server: `stop` works after the computer's hostname changes, a started server ignores a shell's public, accounts and Docker settings, closing stdin ends `openstudio mcp` during a pending call, and a start waits 30 seconds while another host's old lock is checked. In saved work: an edit that lands between an agent's revision check and its write refuses the agent, writing back the same rows keeps their query, and a query with odd params costs a note instead of the chart. In themes: applying to all charts leaves a brand line written since confirmation, rule colors count as dark colors, a `darkMode` key in a theme file is ignored, and the theme sheet draws the brand line. The sequence preview draws at the folder's width.
- Final review, rejected: `type` covering `map` and `table` settings, because a chart that leaves either form always loses them.
- Fix review. Four gaps fixed: a server that has just taken over another host's old lock gets its full ten seconds, a zoom no longer hides typed map breaks, a theme stored in the browser can't bring a `darkMode` key either, and two tests expected whole themes. Rejected: `stop` signalling the wrong process for a container that mounts the folder at the same path and publishes the same port. A container's server has a pid of a few units, which on this computer belongs to the system, so the signal is refused.

## Follow-ups

- A map in equal counts, or in two equal steps, with a row that matches no region still reports `colors` when its data changes. The saved file has no boundaries, so its breaks can't be told from ones an author typed. An agent has to accept one part more than it should.
- `.openstudio/person-parts` follows a symlink out of the folder, as every other private folder there does. Refuse links for all of them together.
- `accept: ["theme"]` also lets an agent change a color the theme doesn't set.
- A chart whose id differs only in capitals from one on another branch can't start its own record of a person's edits until the old record is removed.
- `folder-settings/read.ts` words every filesystem error as a permissions problem, including ones that aren't.
