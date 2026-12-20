# Plan: one project format and one kind of change, then many charts (RFC 20 and RFC 03)

Product plan: [20 Project format and operations](20-project-format-and-operations.md) and [03 Local chart library](03-chart-library.md). Index of all plans: [README.md](../README.md).

Skill: deliver. Profile: deliver. (Switched from sprint on 2026-11-28 after 1/a merged; branch name kept.) On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.6/shared/scripts/plan_graph.py
Started: 2026-11-28 (epoch 1795874875). Timebox: none. Landing branch: sprint/operations-library (cut from main at fc6e634, which is cd70c7e merged plus the commit that tracks plans/).
Gate: `bun run lint && bun run typecheck && bun run test && bun run test:e2e` (`bun run test` runs the node `core` project and the Chromium browser `app` project; typecheck under 1s; e2e builds dist and runs the phase 7 keep list on studio-desktop, studio-phone, studio-webkit and studio-narrow (overflow and fit cases only) on one worker; at the phase 7 scaffold unit was 456 cases and e2e 6.1 min, not re-timed since the phase 7 lanes). Filtered tests: `bun run test -- <file-substring>` and `STUDIO_TEST_PORT=<port> bunx playwright test <spec> --project=studio-desktop -g "<name>"`. Typecheck: `bun run typecheck`.
Runner: plain commands. Each lane has its own `STUDIO_TEST_PORT` (column "Done when"), from 6321 up, so two e2e runs never share a port or a `test-results-<port>` folder.
Worktree setup: `ln -s /Users/riley/Projects/openstudio/node_modules node_modules`.
Suppressions: biome-ignore, @ts-expect-error, test.fixme
Manifests: bun.lock
Progress (updated at every landing): phase 1 tagged ops-phase-1; phase 2 tagged ops-phase-2; phase 7 tagged ops-phase-7; phase 3 tagged ops-phase-3; phase 4 tagged ops-phase-4; phases 1 to 4 and 7 merged to main on 2026-11-28 at the user's request, before the final review; phase 5 tagged ops-phase-5 and merged to main on 2026-11-28; phase 6 tagged ops-phase-6 and merged to main on 2026-11-28. All phases are done. Final review ran 2026-11-29 and its fixes, the structure refactor and the error-handling pass are merged to main (see Log). Not pushed.

Lanes run as Codex agents through foreman, one git worktree each, on disjoint files. For this run (user instruction, 2026-11-28) every delegated step is Codex: scaffolds are foreman runs, lane, boundary and final reviews are read-only `codex exec` runs with the lane-dag prompts. Plan critique: the sonnet critique already ran this session, so deliver's critique is skipped. Every lane is `codex` in the Model column. Every lane gets a lane review before it merges (deliver profile); phase 1 also gets a phase boundary review before its tag; the run ends with a final review, at most one fix review, and a local merge to main after the user approves. At most four lanes are in flight at once across phases 3 and 4, which run side by side. `plans/` is tracked since fc6e634; agents still read this file at its absolute path in the main checkout, `/Users/riley/Projects/openstudio/plans/archive/sprint-operations-library.md`.

Rules every lane brief carries (foreman pastes them with code-shape.md's Part 2 block):
- Styling, in this order: Tailwind token utilities; then an `@utility` or `@layer components` recipe in `src/styles/app.css`; then `style` only for values known at run time. Every value lives in `src/styles/tokens.css`; `src/__tests__/design-rules.test.ts` enforces it and must stay green.
- Build UI from the primitives in `src/ui/index.ts` and read editor state through `useEditor()`. No new primitives without a line in your choices report.
- Tests first: the scaffold has written the contracts, failing unit and browser integration tests, the few failing e2e cases, and helper stubs (`src/test/` for browser tests, `e2e/support/` for e2e). Make them pass; add cases, do not weaken any. Follow `.claude/rules/testing.md` and `docs/testing.md`.
- Vitest has two projects, both run by `bun run test`: `core` runs unit tests (`src/**/*.test.ts`) in node with no DOM; `app` runs browser integration tests (`src/**/*.browser.test.tsx`) in headless Chromium, mounting the real app with `renderStudio({ hash?, project?, viewport? })` from `src/test/studio.tsx` and driving it with the returned `userEvent`. Playwright (`e2e/*.spec.ts`) runs against the built app with `STUDIO_TEST_PORT` set, in projects studio-desktop, studio-phone, studio-webkit and studio-narrow, and only for cross-app boundaries: a real reload or page load, two tabs (BroadcastChannel, locks, storage events), a real file download or upload, layout measured on the built app, and touch on WebKit. Specs use roles and names through `e2e/support/` helpers, never markup.
- No new suppressions: no `biome-ignore`, `@ts-expect-error`, `test.fixme`, and no `.skip(` beyond the existing per-project `test.skip(info.project.name ...)` filters in Playwright specs.
- JSDoc on every export. Files under about 250 lines. No `utils` or `helpers` files; name a module for what it does.
- Must survive, unless a test is named below as rewritten: "Replace data · keep this design" keeps the design; the unreadable-draft guard (never overwrite what could not be read); the limits (5 MB import, 20,000 rows, 20 MB project); undo history (100 steps); the phone sheet; every test passing at cd70c7e.
- `src/core/` imports nothing from outside `src/core/` except `@opendata-ai/openchart-core`, `@opendata-ai/openchart-engine` and `d3-dsv`, and uses no browser global; `src/__tests__/core-boundary.test.ts` enforces it.

## Spec

Every change to a chart becomes a named, validated, undoable operation in one registry, over a project file at version 2 that already has room for the next seven specs; then the app gets a library of many charts stored in this browser, saving version 2 projects. Users are chart authors in a newsroom; the indirect users are the assistant (RFC 19) and scripts (RFC 16), which will call the same operations. The roadmap (`plans/README.md`, "The specs, in order") puts RFC 20 in phase 0 before RFC 04, so RFC 04 waits for the next sprint.

In scope (RFC 20 Must have, all of it):
- Project format version 2, migrated automatically from version 1 on every read (file import, the old draft, library bodies), and a refusal that explains itself for a newer version.
- `chartType` recorded in the project, set by the chart-type operations and by `deriveChartType(spec)` for imports and migration; a spec that matches no type opens as "Custom chart" with a notice.
- Reserved room in the format for column metadata (04), a theme reference with snapshot (10), a geography reference (08), a linked source (14), story steps (17) and named tables (18), kept verbatim on a round trip. The recipe (04) is filled now with today's two step kinds.
- The published-data policy in the project (which columns and rows ship, and a separate "Get the data" list), one `shippedData(project)` function that every export path calls, and the Publish sentence.
- One operation shape (a name, typed input, a plain-language label, a pure function from project to project or a refusal) covering the spec, the recipe, the source and the text fields, in one registry.
- Every existing control in `src/steps/**` and `src/editor/**` that changes the chart routed through an operation, with a test that fails on any other path.
- One stable reference scheme for chart parts (a series by name, an annotation by id, an axis, a chrome text, a column, an observation), used by operation inputs and by canvas edits.
- Named history entries and named undo and redo.
- Recipe steps carry an owner. Today's `Preparation` (one equality filter, one summary) is ported to the step list with `src/__tests__/authoring.test.ts` unchanged and green before the format switch.
- An evaluation runner with a first set of fixture projects, operation lists and expected results.
- RFC 20's "Where to start": `src/project.ts`, `src/document.ts` and `src/composition.ts` (with `spec-kind.ts` and `edit.ts`, and `isSupported` out of `Preview.tsx` first) move into `src/core/`, which has no React or DOM imports.

In scope (RFC 03 Must have): the `ChartStore` interface with IndexedDB and in-memory implementations; migration of the `localStorage` draft and its recovery copies into the library (version 1 upgraded on the way in, old keys never deleted); the library screen per `Library.dc.html` (thumbnail, title, type, edited time, search, new, open, duplicate, rename, download, delete with Undo, damaged rows); generated thumbnails; per-chart autosave keyed by the id in the route, with a revision check; "Back up all" as one zip and "Import projects" for many files or a zip; `navigator.storage.persist()` on the first save; a second tab opens a chart read-only with "Take over".

Should-have items included because they are nearly free: none from RFC 20 (the JSON Schema and the exportable operation log are left out). From RFC 03, importing a backup zip as well as loose files (the same `fflate` call that writes the backup).

Out of scope:
- All of RFC 04: the grid, XLSX and paste, lenient number and date reading, new recipe step kinds (multi-condition filter, stack, transpose and the rest), column metadata values, the recipe list UI. The Data step keeps today's grid, filter and summary, now on operations.
- From RFC 20: opening a newer-version file read-only (this sprint refuses with the version; the library lists such charts and offers their raw file), the published JSON Schema, an operation log export, third-party operations, merging two people's operations, a "Get the data" control (the policy field and its operation exist; nothing publishes an embed until RFC 11 or 13, and no mock shows the control).
- From RFC 03: a trash screen (deleted charts are kept 30 days in the store so Undo survives a reload), folders, sort options, storage usage display, sync, version history.
- New operations beyond today's controls. RFC 06 and later add theirs to the registry.

Assumptions (defaulted; the user can override):
- Undo keeps the accessible name "Undo" and carries the operation's label as its accessible description and tooltip, because eight e2e specs find the button by that exact name and the RFC asks only that undo "say what it will do".
- On a first run with an empty library and nothing to migrate, the library seeds one chart from the revenue sample, once, so the public demo opens on a finished chart. A marker in `localStorage` key `openchart.studio.library.v1` stops it coming back.
- Starting a new document from anywhere (the import dialog's "Start a new chart", a sample, the new-chart screen, a JSON project import) creates a new chart and never changes the open one. Only operations change the open chart, and they are not library actions: duplicate, delete and restore are store actions with their own Undo notice, outside the chart's history.
- Old `#/data`, `#/visualize/<tab>` and `#/publish` links open the most recently edited readable chart at that step; with no charts they open the library. `e2e/support/shell.ts` keeps working through them.
- The default published-data policy is "the columns the chart reads, from the prepared rows". Columns used only by the recipe (a filter field) do not ship.
- Annotations without an id get one on migration (`annotation-1`, `annotation-2`, in array order) so every annotation has a stable reference.

Error model:
- Operations never throw to a control. `applyOperation` returns `{ ok: true, project, label }` or `{ ok: false, reason, message }` with `reason` one of `unknown` (no such operation), `input` (the input does not parse, naming the field), `refused` (the operation's own rule, in a sentence, such as "Rate is used by the chart. Choose another field first."), `invalid` (the engine's `validateSpec` messages, joined, or today's project-size and unsupported-type messages). A refused change leaves the chart as it was and shows the message in the notice row, as `commit` does today; a dialog keeps its own error line, as today.
- Project parsing keeps today's messages and adds: newer version, "Saved by OpenStudio <writtenBy>. Update this install to open it." (or "Saved by a newer OpenStudio." when the field is absent); a v1 file that fails to migrate, "This project could not be upgraded: <part>. The original file is unchanged." The original is never written: an imported file stays on disk, a library body is kept as raw text behind "Download raw file".
- Store failures are typed errors from `src/store/errors.ts`, each with the original `DOMException` as `cause`: `StoreFullError`, `StaleWriteError` (carries the stored `ChartMeta`), `StoreUnavailableError`, `ChartNotFoundError`. No store function returns a default in place of a failure. When IndexedDB cannot open, the app runs on the memory store with the danger notice "This browser is not keeping charts. Download projects to save your work." and the save badge never reads "Saved".
- Opening a chart returns `ready`, `damaged`, `newer` or `missing`; only `ready` reaches the editor, and nothing writes a damaged or newer body. Saving returns `saved`, `conflict` ("This chart was changed in another tab." with "Load the newer version" and "Keep this tab's version"), `full` (the `StorageFull.dc.html` notice) or `failed` (danger notice with the reason and Download project).
- The evaluation runner reports each failing case by name with the first differing JSON pointer, expected and actual values.

Decisions, each with what was checked:
- `src/core/` folder with an enforced import rule, not a workspace package, for now. Checked: one `package.json`, one `tsconfig.json` (`include: ["src", …]`), Vite and vitest configs at the root, vitest already runs in node (`vitest.config.ts`), 52 files import the three modules today. A bun workspace would add a second `package.json`, change `bun.lock` and the root manifest in the first commit, need TypeScript project references or path mapping, and change how Vite and the e2e build resolve the package, all for one consumer. The RFC's real requirements are no React, no DOM and "runs with no browser"; `core-boundary.test.ts` checks the first two on every file and the node test run proves the third. Because `src/core/` imports nothing outside itself, RFC 12's move to `packages/core` is a `git mv` plus an import-specifier rewrite. Revisit when the server (RFC 12) or local mode (RFC 16) becomes a second consumer.
- Operation shape: `{ name, parse(input: unknown), label(input, project), run(project, input, context) }`, registered in one `operations` record keyed by name (`area.verb`, such as `layout.setMotion`). `parse` is hand-written per operation (no schema library: the repo has none, and the inputs are small); `run` is pure and gets ids and time from `context`, so evaluation is deterministic. `applyOperation` does lookup, parse, run and the same validation `commit` does today (`serializeProject` size, `isSupported`, `validateSpec`). A raw-patch escape hatch is not added (RFC 20 assumption). `applyOperations` runs a list as one history entry, for composite changes.
- Named history: `src/core/history.ts` replaces `editDocument`'s anonymous snapshots with entries `{ project, label }`, same 100-step cap, same "identical project is not an entry" rule. Undo's description is the label ("Change chart type to Lines"); the tooltip reads "Undo: change chart type to Lines". No mock shows this; the existing ghost icon buttons in `Main.dc.html` and the phone's text "Undo" stay as drawn, with the label added as description and tooltip (`Tooltip` in `src/ui` says it repeats a name and never holds the only copy, which a description satisfies).
- Chart type ids: `bar`, `line`, `area`, `point`, `lollipop`, `range`, `histogram`, `table` (today's `compositionNames`), plus `map` and `custom`. `deriveChartType` is today's `compositionOf` (moved from `gallery.ts`) with `map` for maps and `custom` otherwise. RFC 05 adds ids additively (stacked and grouped bars).
- "Custom chart" notice: no mock shows it. Chosen: a neutral `Notice` titled "Custom chart" at the top of the Chart type and Refine tabs, text "This chart was made outside the chart types here. It draws as it is, and the Annotate and Layout settings work. Choose a type to get its settings." The gallery shows no tile pressed, and Refine shows the notice in place of its sections.
- Stable references: a small tagged union with a string form (`chrome:title`, `axis:x`, `series:Acme`, `annotation:annotation-2`, `legend`, `column:Rate`, `observation:<id>`), converted from OpenChart's `ElementRef` (which uses annotation index) and `ObservationIdentity`. Annotations are referred to by id, never index, so a reference survives reordering. Canvas element edits become the operation `canvas.edit` whose input names its target by reference.
- Published data: `published: { columns: 'chart' | string[]; getTheData?: string[] }`, absent meaning `'chart'`. `shippedData(project)` projects the prepared rows onto the shipped columns, never identity fields. Export CSV in Publish now goes through it, so it holds the shipped columns only; "Download source CSV" and "Download plotted CSV" in the Data step are the author's own copies and stay as they are. The Publish sentence follows `Publish.dc.html`: "What leaves with the chart: the Year and Rate columns, 10 rows. The Note column stays in this project." rather than the RFC's "publishes 3 of 9 columns and 48 of 212 rows" (the mock wins on copy).
- Migration check, "render identically": `renderStaticSVG` in node on each v1 fixture and each migrated v2 spec, compared as text, instead of the RFC's screenshot comparison. Checked: it renders every chart sample without a DOM in 2 to 18 ms and throws for tables, so tables and maps compare the migrated spec deep-equal (with only the annotation ids added) instead. Deterministic, and it runs in the unit suite.
- Evaluation runner: JSON cases in `src/core/evaluation/cases/`, each `{ name, project: <fixture file>, operations: [{ name, input }], expect: { refused?: string } | { pointers: { "/spec/mark": "line", … } } | { project: <expected file> } }`, run by `src/__tests__/evaluation.test.ts` in node. RFC 19 and RFC 16 add model-driven cases in the same shape.
- IndexedDB: `idb` 8.0.4 (ISC, about 1 KB, released 6 October 2026; promises over requests with explicit transactions). Tests: `fake-indexeddb` 6.2.8 (Apache-2.0, dev), so one contract suite runs against the memory store and the real IndexedDB code, and the capacity benchmark exercises the real list path.
- Zip: `fflate` 0.8.3 (MIT), `zipSync` for the backup and `unzipSync` for importing one.
- Trash versus undo: `Library.dc.html` has no trash, so delete shows an Undo notice; the record keeps `deletedAt` and is purged after 30 days, so Undo survives a reload and a trash screen later needs no format change.
- Thumbnails: SVG text from `renderStaticSVG` (checked: all chart samples render in node, 5 to 13 KB at 128 by 80; tables throw), no chrome, `precision: 1`, shown as an `<img>` data URL in the mock's 64 by 40 frame; over 16 KB, a table, or a render error falls back to the `ChartThumbnail` drawing for the chart type.
- Two tabs: Web Locks (`openstudio.chart.<id>`) own a chart, released by the browser when a tab closes or crashes; "Take over" requests with `steal: true` after a `BroadcastChannel('openstudio.library')` flush request (1 s wait); the same channel refreshes other library tabs. The revision check on every put is the safety net.
- Routes: `#/` library, `#/new` new-chart screen, `#/chart/<id>/data`, `#/chart/<id>/visualize/<tab>`, `#/chart/<id>/publish`, `#/specimen`; old step links as in Assumptions; an unknown id opens the library with "That chart is not in this browser."; parsing never throws.

Dependency direction (what may import what):

    App.tsx, app/            -> library, editor, charts, store, core
    library/  (screens)      -> charts, store (types), core, ui, steps/ChartThumbnail
    editor/, steps/          -> core (operations, project, chart-type, refs, shipped-data), charts, ui
    charts/   (chart domain) -> store, core; no React; browser APIs only in chart-lock.ts and library-events.ts, injected
    store/    (persistence)  -> idb, fflate; knows nothing about projects
    core/                    -> OpenChart core and engine, d3-dsv; nothing else in src/

Risks:
| Risk | Mitigation |
| --- | --- |
| The operations port turns into a rewrite of every control | Each lane moves the existing `with*` spec functions into `src/core/operations/<area>.ts` unchanged and wraps them; the controls' markup does not change; existing e2e specs are the regression net |
| Labels are vague ("Change setting") or drift from what changed | Each operation has a label test with real input; phase 5's review lists every label; `label` receives the project so it can name the series or column |
| The v2 switch breaks the identity and aggregation rules in `project.ts` | Lane 1/a ports to the step list with `authoring.test.ts` unchanged first; 2/a's rewrite of that test is mechanical and changes no expected value |
| An export path skips `shippedData` | Phase 5's one-path test also fails on `exportCSV(` or `spec.data` read in `src/editor/downloads.ts` and `src/steps/publish/` |
| IndexedDB writes do not finish on `pagehide` the way synchronous `localStorage` did | Save on `visibilitychange` to hidden (already done), keep the 350 ms debounce, and say in docs/authoring.md that closing mid-save may lose the last edit |
| Migration drops or doubles the old draft | Deterministic ids written add-if-absent, read back before the marker is set, old keys never deleted |
| Phases 3 and 4 run side by side and collide | Owns lists are disjoint by construction; the phase 1 scaffold moves all shared wiring (`start-chart.ts`, the `apply` command) in first; phase 5 waits for both |
| WebKit's Web Locks or BroadcastChannel behave differently in Playwright | The two-tab spec runs on desktop and webkit; the revision check covers a missed lock |

Open questions (each with the default taken):
- Is the assistant's conversation part of the project file (RFC 20)? Default: no field this sprint; it waits for RFC 19, beside the chart in the library rather than in exported files, as the RFC recommends.
- Should hidden columns leave the saved project on publish? Default: no; only what ships omits them (the RFC's recommendation; hiding arrives with RFC 04).
- Should the first run seed a sample chart? Default: yes, once.
- Should operations accept a raw spec patch for the assistant? Default: no; RFC 19's evaluation decides, and it would be one more registered operation.
- Should a deleted chart's 30-day copy go into the backup zip? Default: no.

Mock against spec disagreements (the mock wins unless it drops a Must):
- Publish sentence: RFC 20's "This chart publishes 3 of 9 columns and 48 of 212 rows" against `Publish.dc.html`'s "What leaves with the chart: the Year and Rate columns, 10 rows. The Note column stays in this project." The mock's copy.
- Named undo and the Custom chart notice: no mock. Chosen as in Decisions.
- Newer-version files: RFC 20 says "Open read-only, or update this install"; its Must says "a refusal that explains itself". The refusal, with the version; read-only viewing waits for its own work.
- Trash (RFC 03 "delete with trash") against no trash in `Library.dc.html`: Undo notice plus a 30-day soft delete.
- Thumbnails: the mock draws type sketches; RFC 03 requires generated thumbnails. Generated SVG, sketches as the fallback.
- Storage full: RFC 03 shows sizes; `StorageFull.dc.html` shows the time edits began and "Open library". The mock's copy.
- Document menu: `DocMenu.dc.html` has Name, Duplicate, Download project (.studio.json), Version history, Back to all charts, Delete chart. Kept from today: View JSON (no spec contradicts it). Moved: Import project to the library. Dropped: Reopen draft and the recovery downloads (damaged charts download from their library row). Left out: Version history (RFC 13).
- Samples: today in the Data aside; `NewChart.dc.html` lists them under "Try a sample". Both, until RFC 04 rebuilds the Data aside.

## Contracts (scaffold commit)

Layout after this sprint. The phase 1 scaffold moves the core files and commits every type file and the registry; later scaffolds add their own stubs.

    src/
      core/                              no React, no DOM (core-boundary.test.ts)
        spec-kind.ts                     SupportedSpec, isSupported (from Preview.tsx), chartOf, tableOf, mapOf (scaffold 1, moved)
        project.ts                       newProject, prepareRows, prepareProject, updateSpec, replaceSource, parseProject, serializeProject (scaffold 1, moved; 1/a, 2/a)
        document.ts                      import limits, importDelimited, inferField, coerceField (scaffold 1, moved; history leaves in 1/c)
        composition.ts                   compose and field helpers (scaffold 1, moved)
        edit.ts                          applyElementEdit (scaffold 1, moved)
        series-style.ts                  seriesColors, changeSeriesColor (scaffold 1, moved)
        chart-type.ts                    ChartTypeId, CHART_TYPE_LABELS, deriveChartType (scaffold 1, implemented from compositionOf)
        history.ts                       NamedHistory, recordOperation, undo, redo, undoLabel, redoLabel (1/c)
        chart-ref.ts                     ChartRef, formatRef, parseRef, refFromElement, refFromObservation, refLabel (types scaffold 1; 3/e)
        shipped-data.ts                  chartColumns, shippedData, publishedSentence (types scaffold 1; 3/f)
        project-format/types.ts          StudioProjectV2, PublishedDataPolicy, Reserved (scaffold 1)
        project-format/parse.ts          validates any version and dispatches (1/b)
        project-format/migrate-v1.ts     v1 to v2 (1/b)
        project-format/version.ts        APP_VERSION, NewerProjectError (1/b)
        recipe/types.ts                  RecipeStep, StepOwner (scaffold 1)
        recipe/run.ts, legacy.ts, filter.ts, summarize.ts (1/a)
        operations/types.ts              OperationDef, OperationCall, OperationResult, OperationContext (scaffold 1)
        operations/registry.ts           the one `operations` record, importing every area module (scaffold 1; areas add entries only through their own module)
        operations/apply.ts              applyOperation, applyOperations (1/c)
        operations/define.ts             defineOperation and the input readers shared by parse functions (1/c)
        operations/layout.ts, document.ts (1/c); data.ts (3/a); chart-type.ts (3/b); refine-chart.ts (3/c); refine-table-map.ts (3/d); annotate.ts (3/e); publish.ts (3/f)
        evaluation/run.ts, evaluation/cases/*.json, evaluation/fixtures/*.json (5/b)
      store/types.ts, errors.ts          ChartStore and its errors (scaffold 1, types only)
      store/memory-store.ts, indexeddb-store.ts, open-store.ts, persistence.ts (4/a)
      charts/chart-record.ts             ChartMeta from a project (scaffold 3, implemented)
      charts/legacy-migration.ts, bootstrap.ts (4/a); chart-session.ts (4/b); library-actions.ts (4/c)
      charts/library-events.ts (scaffold 5); chart-lock.ts (6/a); thumbnail.ts (6/b); backup.ts, import-projects.ts (6/c)
      library/                           LibraryScreen, ChartRow, DamagedRow, RenameDialog, NewChartScreen, library-list.ts, useLibraryCharts.ts (4/c; 6/b, 6/c)
      app/StoreProvider.tsx              opens the library once, provides useChartStore() (scaffold 3)
      editor/run-operation.ts            the editor's one writer: applyOperation on the present, dispatch, or notice (1/c)
      editor/start-chart.ts              starting a new document; today's behavior until 4/b makes it a new chart (scaffold 1)
      editor/routes.ts                   AppRoute (scaffold 3)
      Preview.tsx                        re-exports SupportedSpec and isSupported for one phase; emits EditTransaction (3/e)

### Project format version 2 (`src/core/project-format/types.ts`)

```ts
/** Room reserved for a later spec: any plain object, preserved verbatim, never written by this sprint. */
export type Reserved = { readonly [key: string]: unknown };
/** RFC 20: what ships with a published chart or embed. Absent means `{ columns: 'chart' }`. */
export interface PublishedDataPolicy {
  /** 'chart': the columns the chart reads. Or an explicit list of prepared-row columns. */
  columns: 'chart' | string[];
  /** Columns offered by "Get the data"; absent means the button is off. */
  getTheData?: string[];
}
export interface StudioProjectV2 {
  format: 'openchart-studio';
  version: 2;
  /** APP_VERSION of the build that last wrote the file. */
  writtenBy: string;
  /** What kind of chart this is; 'custom' when the spec matches no type. */
  chartType: ChartTypeId;
  spec: SupportedSpec;
  source: DataRow[];
  sourceKey?: string;
  sourceColumns?: TableSpec['columns'];
  sourceFields?: Record<string, FieldMetadata>;
  /** Ordered steps from the source rows to the prepared rows. */
  recipe: RecipeStep[];
  published?: PublishedDataPolicy;
  // Reserved for later specs; optional, validated only as plain objects:
  columns?: Record<string, Reserved>; // RFC 04 column metadata (format, hidden, detection)
  theme?: Reserved;                   // RFC 10 theme reference with snapshot
  geography?: Reserved;               // RFC 08 geography reference
  linkedSource?: Reserved;            // RFC 14 linked source
  story?: readonly Reserved[];        // RFC 17 story steps
  tables?: Reserved;                  // RFC 18 named tables
}
```

Rules: any other top-level key is kept and written back unchanged, so a file from a later 2.x build survives a round trip. `version > 2` throws `NewerProjectError`. `StudioProject` becomes an alias of `StudioProjectV2` in lane 2/a; until then it stays v1.

### Recipe steps (`src/core/recipe/types.ts`)

```ts
/** Who manages a step: the Data step, or a Visualize control (RFC 05's Columns). */
export type StepOwner = 'data' | 'columns';
/** v1's filter: keep rows whose field, as text, equals the value. RFC 04 adds operators. */
export interface FilterCondition { column: string; op: 'equals'; value: string }
export type SummaryOp = 'sum' | 'mean' | 'min' | 'max' | 'count';
export type RecipeStep = { id: string; owner: StepOwner } & (
  | { kind: 'filter'; match: 'all'; conditions: FilterCondition[] }
  | { kind: 'summarize'; groupby: string[]; field: string; op: SummaryOp }
);
```

Migration ids are `v1-filter` and `v1-summary`; new ids come from `OperationContext.newId()`. At most one summarize step, as today. A step owned by `columns` is shown in the Data step's recipe as "Managed in Columns" and has no remove there (nothing creates one yet; RFC 05 does).

### Operations (`src/core/operations/types.ts`)

```ts
/** `area.verb`, such as 'layout.setMotion'. */
export type OperationName = `${string}.${string}`;
/** What an operation may take from outside: ids and time, injected so runs are deterministic. */
export interface OperationContext { now(): number; newId(): string }
/** One kind of change. `run` is pure. */
export interface OperationDef<I> {
  name: OperationName;
  /** Reads input from a control, the assistant or the API. @throws {OperationInputError} naming the field. */
  parse(input: unknown): I;
  /** Sentence case, no final period, names what changed: "Change chart type to Lines", "Set the Acme series color to #c0392b". */
  label(input: I, project: StudioProject): string;
  /** @throws {OperationRefusedError} with a sentence when the change cannot apply. */
  run(project: StudioProject, input: I, context: OperationContext): StudioProject;
}
export interface OperationCall { name: OperationName; input: unknown }
export type OperationResult =
  | { ok: true; project: StudioProject; label: string }
  | { ok: false; reason: 'unknown' | 'input' | 'refused' | 'invalid'; message: string; cause?: unknown };
export class OperationInputError extends Error {}
export class OperationRefusedError extends Error {}
```

`src/core/operations/apply.ts`: `applyOperation(project, call, context): OperationResult` and `applyOperations(project, calls, context, label?): OperationResult` (all or nothing; one label, the given one or the first call's). `src/core/operations/registry.ts`: `export const operations: Readonly<Record<OperationName, OperationDef<any>>>` built from each area module's exported `xxxOperations` array; the scaffold commits every area module as an empty array, so lanes never edit the registry.

The editor gains one writer. `EditorCommands` gains `apply(call: OperationCall): boolean` (refusal to the notice row) and `applyInDialog(call: OperationCall): void` (throws the message for a dialog to show); `EditorApi` gains `undoLabel: string | null` and `redoLabel: string | null`. `EditorAction` gains `operationApplied { project; label }`. `commit`, `change`, `editSource` and `prepare` stay until phase 5 removes them.

### Chart references (`src/core/chart-ref.ts`)

```ts
export type ChartRef =
  | { kind: 'chrome'; key: ChromeKey }
  | { kind: 'axis'; axis: 'x' | 'y' }
  | { kind: 'series'; name: string }
  | { kind: 'annotation'; id: string }
  | { kind: 'legend' }
  | { kind: 'column'; field: string }
  | { kind: 'observation'; id: string; series?: string };
/** "chrome:title", "axis:x", "series:Acme", "annotation:annotation-2", "legend", "column:Rate", "observation:<id>[@<series>]". */
export function formatRef(ref: ChartRef): string;
/** @throws When the text is not a reference. Splits on the first ":" so names may hold colons. */
export function parseRef(text: string): ChartRef;
/** OpenChart's ElementRef (annotation by index) to a reference by id; null when the part has no stable identity. */
export function refFromElement(element: ElementRef, spec: SupportedSpec): ChartRef | null;
export function refFromObservation(observation: ObservationIdentity): ChartRef;
/** "the title", "the Acme series", "the note “Peak”", "the Rate column", for labels. */
export function refLabel(ref: ChartRef, project: StudioProject): string;
```

### Published data (`src/core/shipped-data.ts`)

```ts
export interface ShippedData {
  /** Shipped columns, in prepared-row order. */
  columns: string[];
  /** The prepared rows projected onto `columns`. Identity fields never ship. */
  rows: DataRow[];
  /** Prepared or source columns that stay in the project. */
  withheld: string[];
  /** The "Get the data" table, or null when it is off. */
  getTheData: { columns: string[]; rows: DataRow[] } | null;
}
/** The fields the spec reads: encoding channels, tooltip fields, table columns, map key and color, transform inputs. */
export function chartColumns(spec: SupportedSpec): string[];
export function shippedData(project: StudioProject): ShippedData;
/** "What leaves with the chart: the Year and Rate columns, 10 rows. The Note column stays in this project." */
export function publishedSentence(shipped: ShippedData): { lead: string; text: string };
```

### ChartStore (`src/store/types.ts`)

```ts
/** What the library lists about a chart; never the project body. */
export interface ChartMeta {
  id: string;
  title: string;
  /** From CHART_TYPE_LABELS: "Line chart", "Table", "Map", "Custom chart". */
  typeLabel: string;
  createdAt: number;
  updatedAt: number;
  /** 1 on first put, +1 on every put. */
  revision: number;
  /** UTF-8 bytes of the body. */
  bytes: number;
  /** The envelope version in the body, or null when unreadable. */
  formatVersion: number | null;
  status: 'ok' | 'damaged' | 'newer';
  /** Why a damaged or newer chart cannot open, in words. */
  statusReason?: string;
  /** SVG text, or absent for the type drawing. */
  thumbnail?: string;
  /** Set by delete; cleared by restore. */
  deletedAt?: number;
}
/** A chart as stored: metadata and the serialized version 2 project text. */
export interface ChartRecord { meta: ChartMeta; body: string }
export interface ListOptions { includeDeleted?: boolean }
export interface PutOptions {
  /** The revision last read; null means "must not exist yet"; omitted means unconditional. */
  expectedRevision?: number | null;
}
/** The library's storage. The RFC 12 server implements the same interface. */
export interface ChartStore {
  readonly kind: 'indexeddb' | 'memory';
  /** Metadata of every chart, newest `updatedAt` first; reads no bodies. */
  list(options?: ListOptions): Promise<ChartMeta[]>;
  /** The chart with its body, or null; deleted charts too. */
  get(id: string): Promise<ChartRecord | null>;
  /**
   * Writes meta and body in one transaction; returns the stored meta with its new revision.
   * @throws {StaleWriteError} When `expectedRevision` does not match.
   * @throws {StoreFullError} When the browser refuses the write for space.
   */
  put(record: ChartRecord, options?: PutOptions): Promise<ChartMeta>;
  /** Soft delete. @throws {ChartNotFoundError} */
  delete(id: string, at: number): Promise<void>;
  /** @throws {ChartNotFoundError} */
  restore(id: string): Promise<void>;
  /** Removes charts deleted before `before`; returns how many. */
  purge(before: number): Promise<number>;
}
```

IndexedDB layout: database `openstudio`, version 1, stores `meta` (keyPath `id`, index `updatedAt`) and `bodies` (keyPath `id`, value `{ id, body }`), both written in one `readwrite` transaction per put.

### Chart session (`src/charts/chart-session.ts`, 4/b)

```ts
export type OpenedChart =
  | { status: 'ready'; id: string; project: StudioProject; revision: number }
  | { status: 'damaged' | 'newer'; id: string; raw: string; reason: string }
  | { status: 'missing'; id: string };
/** Reads and migrates one chart; never throws for a bad body. @throws {StoreUnavailableError} */
export function openChart(store: ChartStore, id: string): Promise<OpenedChart>;
export type SaveResult =
  | { status: 'saved'; meta: ChartMeta }
  | { status: 'conflict'; current: ChartMeta }
  | { status: 'full' | 'failed'; message: string };
export interface ChartSession {
  readonly id: string;
  /** Saves if the store still holds the revision last read or written; one save at a time, latest wins. */
  save(project: StudioProject): Promise<SaveResult>;
  /** "Keep this tab's version". */
  overwrite(project: StudioProject): Promise<SaveResult>;
}
export function createChartSession(store: ChartStore, opened: Extract<OpenedChart, { status: 'ready' }>, deps?: { now(): number; thumbnail?(spec: SupportedSpec): string | null }): ChartSession;
```

### Routes (`src/editor/routes.ts`, scaffold 3)

```ts
export type AppRoute =
  | { name: 'library' } | { name: 'new' } | { name: 'specimen' }
  | { name: 'chart'; id: string; route: EditorRoute }
  | { name: 'legacy'; route: EditorRoute };
export function parseAppRoute(hash: string): AppRoute;   // unknown or malformed gives the library
export function formatAppRoute(route: AppRoute): string;
export function chartHash(id: string, route: EditorRoute): string;
```

Ids match `^[A-Za-z0-9-]{1,64}$`. `EditorRoute` and its helpers keep their shapes.

## Phases

### Phase 1: version 2 files and named undo (MVP)

Scaffold: 3dab7df
Tag: ops-phase-1

Demo: `bun run dev`, open `http://127.0.0.1:6007/`. In Layout set Motion to Off: the Undo button's tooltip reads "Undo: set motion to off"; undo, and Redo reads "Redo: set motion to off". Rename the chart from the document menu: "Undo: rename to “Jobs”". `bun run test -- core-boundary migrate-v1` passes: the core has no React or DOM imports and every version 1 fixture migrates. The phase is small on purpose: it fixes every contract and proves the path from a control to a named undo step on two areas.

**Scaffold brief (one agent on the landing branch, one commit).**
1. Dependencies, exact: `idb` 8.0.4, `fflate` 0.8.3, dev `fake-indexeddb` 6.2.8 (used from phase 4; added now so `bun.lock` changes once). `bun install` in the main checkout so lane symlinks see them.
2. Move `SupportedSpec` and `isSupported` from `src/Preview.tsx` into `src/spec-kind.ts` (Preview re-exports them). Then `git mv` into `src/core/`: `project.ts`, `document.ts`, `composition.ts`, `spec-kind.ts`, `edit.ts`, `series-style.ts`. Rewrite every import specifier (52 files, including tests); no other change. Move `compositionOf` and `markOf` from `steps/visualize/chart-type/gallery.ts` into new `src/core/chart-type.ts` (gallery re-exports `compositionOf`), add `ChartTypeId`, `CHART_TYPE_LABELS` (bar "Bar chart", line "Line chart", area "Area chart", point "Scatter plot", lollipop "Lollipop chart", range "Range chart", histogram "Histogram", table "Table", map "Map", custom "Custom chart") and `deriveChartType(spec)`. `core/document.ts` still holds the history functions until 1/c.
3. `src/__tests__/core-boundary.test.ts`, passing: every file under `src/core/` imports only relative paths that stay inside `src/core/`, `@opendata-ai/openchart-core`, `@opendata-ai/openchart-engine` and `d3-dsv`, and contains none of `window`, `document.`, `localStorage`, `navigator`, `fetch(`, `react`.
4. Type files, complete, with JSDoc: `core/project-format/types.ts`, `core/recipe/types.ts`, `core/operations/types.ts`, `core/chart-ref.ts` and `core/shipped-data.ts` (types plus functions that throw "not implemented"), `store/types.ts`, `store/errors.ts`. `core/operations/registry.ts` implemented over empty arrays exported from stub modules `layout.ts`, `document.ts`, `data.ts`, `chart-type.ts`, `refine-chart.ts`, `refine-table-map.ts`, `annotate.ts`, `publish.ts`.
5. Stubs that throw "not implemented": `core/operations/apply.ts`, `define.ts`, `core/history.ts`, `core/project-format/parse.ts`, `migrate-v1.ts`, `version.ts`, `core/recipe/run.ts`, `legacy.ts`, `filter.ts`, `summarize.ts`, `editor/run-operation.ts`.
6. Editor contract, typecheck green: `EditorCommands.apply` and `applyInDialog` delegating to `run-operation.ts`; `operationApplied` in `EditorAction` (reducer case throws until 1/c); `undoLabel` and `redoLabel` in `EditorApi`, null for now. New `editor/start-chart.ts` exporting `startDocument(deps, project, route)` with exactly today's behavior (commit as the new present, then navigate); `importing.ts` mode `new` and `chooseSample` call it. No behavior changes.
7. Critique amendments: authoring.test.ts cases that use the history functions move unchanged into `document.test.ts` (1/c owns it); `stepsFromPreparation` and `preparationFromSteps` are implemented in the scaffold, so 1/b does not wait for 1/a; `e2e/project-format.spec.ts` and its helper go on `sprint/operations-library-p2-scaffold` as phase 2's scaffold, not into phase 1; `chart-type.test.ts` (passing) covers `deriveChartType` for every sample, table, map and donut.
8. Failing tests, from the cases below: `recipe-run.test.ts`, `recipe-legacy.test.ts`, `project-format.test.ts`, `migrate-v1.test.ts` (fixtures: the eight samples wrapped by today's `serializeProject`, plus a filtered and a summarized v1 project, generated by the scaffold into `src/__tests__/fixtures/v1/*.studio.json`), `operations-apply.test.ts`, `history.test.ts`, `operations-layout.test.ts`, `operations-document.test.ts`; e2e `history.spec.ts` with helper stubs in new `e2e/support/history.ts`.
9. Lint, typecheck and every test passing at cd70c7e green; record the scaffold SHA and the `dist` JS size in the Log.

Test cases:
- Recipe port: `stepsFromPreparation({})` is `[]`; filter and summary map to the step shapes in Contracts and back through `preparationFromSteps`; `prepareRows` and `prepareProject` give exactly today's rows, identity field and field metadata for every case in `authoring.test.ts`; the filter compares `String(value ?? '')` to its text, so the number 2024 matches "2024"; a missing filter field throws "The filter field is missing from the source." (today's message).
- Format: every v1 fixture parses to v2 whose `spec` deep-equals today's parse except added annotation ids, whose `recipe` equals `stepsFromPreparation(v1.preparation)` and whose `chartType` is `deriveChartType(spec)`; a v2 file with an unknown top-level key and each reserved field round-trips byte-equal as JSON; a reserved field that is not a plain object is refused naming it; `version: 3` refuses with `writtenBy`; a v1 file with a malformed preparation refuses with "This project could not be upgraded: the saved summary is invalid. The original file is unchanged."; plain OpenChart specs still import, with a derived `chartType`; `version: 3` without `writtenBy` refuses with "Saved by a newer OpenStudio. Update this install to open it."; a missing version, `"2"`, `2.5`, `0` and `-1` are refused naming the value; a reserved field that is an array (except `story`) or `null` is refused naming it, and `story` must be an array of plain objects; id-less annotations get `annotation-<i>` (1-based index) or the next unused `annotation-<n>` above it, so ids never collide and existing ids are unchanged; `APP_VERSION` equals `package.json`'s version (the test reads the file); a donut (`mark: 'arc'`) spec derives `custom`.
- Apply: an unknown name gives `unknown`; bad input gives `input` naming the field; a run that throws `OperationRefusedError` gives `refused` with its sentence; a run that produces an invalid spec gives `invalid` with the engine's messages; a project over 20 MB gives `invalid` with today's message; `applyOperations` with a failing second call returns the failure and no partial project; the input project is never mutated (deep-frozen in the test).
- History: recording gives `undoLabel` the label; undo moves it to `redoLabel`; a new record clears the future; an identical project records nothing; 101 records keep 100; labels survive undo then redo.
- Layout and document operations: `layout.setMotion` ("Set motion to off", "Set motion to subtle"), `layout.setWatermark` ("Show the OpenChart attribution", "Hide the OpenChart attribution"), `document.rename` ("Rename to “Jobs”"; keeps an object-form title's other keys; an unchanged title records nothing), each giving today's spec for the same input.
- e2e `history.spec.ts`: after Motion Off, Undo has description "Set motion to off" and tooltip "Undo: set motion to off" on desktop and phone; with nothing to undo it is disabled with description "Nothing to undo"; Cmd/Ctrl+Z undoes the named step; the Data toolbar's Undo shows the same label.
- e2e `project-format.spec.ts` (committed with phase 2's scaffold): download gives version 2 with `chartType` and `recipe`; importing each v1 fixture opens the chart; a version 3 file shows the refusal in the import dialog and changes nothing.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/core/recipe/run.ts, src/core/recipe/legacy.ts, src/core/recipe/filter.ts, src/core/recipe/summarize.ts, src/core/project.ts | contracts, src/__tests__/authoring.test.ts | src/__tests__/authoring.test.ts, src/__tests__/recipe-run.test.ts, src/__tests__/recipe-legacy.test.ts, src/__tests__/data-preparation.test.ts | codex | merged | foreman/ops-1a | authoring.test.ts unchanged since the scaffold and green; recipe tests pass; data.spec and authoring.spec green on port 6321; opus review |
| b | M | src/core/project-format/parse.ts, src/core/project-format/migrate-v1.ts, src/core/project-format/version.ts, src/core/project-format/fields.ts, src/core/project-format/annotation-ids.ts, src/__tests__/project-format.test.ts | contracts, src/core/project.ts | src/__tests__/project-format.test.ts, src/__tests__/migrate-v1.test.ts | codex | merged | foreman/ops-1b | format and migration tests pass; opus review |
| c | M | src/editor/HistoryButtons.tsx, src/core/operations/types.ts, src/core/history.ts, src/core/document.ts, src/__tests__/document.test.ts, src/__tests__/editor-commands.test.ts, src/__tests__/editor-state-fixtures.ts, src/__tests__/editor-state.test.ts, src/ui/Button.tsx, src/core/operations/apply.ts, src/core/operations/define.ts, src/core/operations/layout.ts, src/core/operations/document.ts, src/editor/run-operation.ts, src/editor/state.ts, src/editor/EditorProvider.tsx, src/editor/effects.ts, src/editor/commands.ts, src/editor/CanvasToolbar.tsx, src/editor/PhoneSheet.tsx, src/steps/data/DataToolbar.tsx, src/steps/visualize/layout/LayoutTab.tsx, src/steps/visualize/layout/motion.ts, e2e/support/history.ts | contracts | src/__tests__/operations-apply.test.ts, src/__tests__/history.test.ts, src/__tests__/operations-layout.test.ts, src/__tests__/operations-document.test.ts, src/__tests__/document.test.ts, src/__tests__/editor-state.test.ts, src/__tests__/layout-motion.test.ts, e2e/history.spec.ts | codex | merged | foreman/ops-1c | unit files pass; history.spec on port 6323; opus review |

Order: a, b and c start from the scaffold and run in parallel. The switch of the app to version 2 is phase 2, because it re-owns `project.ts` (after a) and `commands.ts` (after c).

#### Lane a brief

- Goal: `prepareRows` and `prepareProject` run on the recipe step list, with every identity, aggregation and field-metadata rule kept, while the project is still version 1.
- Interface: `runRecipe(source: DataRow[], steps: RecipeStep[]): DataRow[]`; `stepsFromPreparation(p: Preparation): RecipeStep[]`; `preparationFromSteps(steps: RecipeStep[]): Preparation` (throws for a step v1 cannot express); `filterPredicate(step): (row: DataRow) => boolean`; `summarizeTransform(step, source): { transform: AggregateTransform; outputField: string }`; `prepareRows(source, preparation)` and `prepareProject(project, preparation)` keep their signatures and call `runRecipe(stepsFromPreparation(…))`.
- Behavior: every "Recipe port" case. Keep `groupIdentityField` and `summaryField` exactly; summarize still runs through `runTransforms`.
- Decisions already made: only filter (equality, as text) and summarize; at most one summarize; ids `v1-filter` and `v1-summary`.
- Out of scope: the version 2 envelope (1/b, 2/a); UI; new step kinds (RFC 04).
- Done when: `bun run test -- authoring`, `bun run test -- recipe-`, `bun run test -- data-preparation`, `bun run typecheck`, `STUDIO_TEST_PORT=6321 bunx playwright test e2e/data.spec.ts e2e/authoring.spec.ts --project=studio-desktop` pass, and `git diff <scaffold> -- src/__tests__/authoring.test.ts` is empty.

#### Lane b brief

- Goal: read any version of the envelope into version 2, migrate version 1, and refuse newer versions with the writer's version.
- Interface: `parseEnvelope(value: unknown): StudioProjectV2` (dispatch on `version`); `migrateV1(value: unknown): StudioProjectV2`; `APP_VERSION: string` (from `package.json` through a JSON import; `resolveJsonModule` is on); `NewerProjectError extends Error { writtenBy?: string }`; `ProjectUpgradeError extends Error { part: string }`.
- Behavior: every "Format" case. `migrateV1` reuses today's v1 checks in `core/project.ts` (read it, do not edit it), maps `preparation` with `stepsFromPreparation` (import from `core/recipe/legacy.ts`; until 1/a merges, test with the scaffold's fixture expectations), sets `chartType: deriveChartType(spec)` and `writtenBy: APP_VERSION`, and gives annotations without an id `annotation-<n>` (1-based, in array order). Unknown keys and reserved fields are kept by spreading the validated envelope.
- Decisions already made: refusal, not read-only viewing; reserved fields validated only as plain objects.
- Out of scope: wiring into `parseProject` (2/a); the library's newer rows (4/a).
- Done when: `bun run test -- project-format`, `bun run test -- migrate-v1`, `bun run typecheck` pass.

#### Lane c brief

- Goal: the operation engine, named history, and the first two operation areas, so every later lane has a working path from a control to a named undo step.
- Interface: `applyOperation`, `applyOperations` (Contracts); `defineOperation<I>(def): OperationDef<I>` and input readers in `define.ts` (`readString(input, field)`, `readOneOf(input, field, values)`, `readBoolean`, `readNumber`, `readRef`), each throwing `OperationInputError` naming the field; `NamedHistory`, `recordOperation(history, project, label)`, `undoHistory`, `redoHistory`, `undoLabel`, `redoLabel` in `core/history.ts` (remove `editDocument`, `undoDocument`, `redoDocument` and `DocumentHistory` from `core/document.ts` and move their callers); `runOperation(deps, call, report)` in `editor/run-operation.ts`, which reads the present, calls `applyOperation` with `{ now: Date.now, newId: () => crypto.randomUUID() }`, and dispatches `operationApplied` or reports the message; `layoutOperations` (`layout.setMotion`, `layout.setWatermark`) and `documentOperations` (`document.rename`).
- Behavior: every "Apply", "History", "Layout and document operations" and `history.spec` case. `state.ts`: `history` becomes `NamedHistory`; `operationApplied` records with the label; `projectCommitted` and `specChanged` record with the label "Edit the chart" until phase 5 removes them. `EditorProvider` derives `undoLabel` and `redoLabel`. Undo and Redo buttons (CanvasToolbar at every width, DataToolbar) keep their accessible names; add `aria-describedby` to a visually hidden element holding the label ("Nothing to undo" or "Nothing to redo" when disabled), and wrap each in `Tooltip` with "Undo: <label with a lowercase first letter>". `LayoutTab` calls `apply({ name: 'layout.setMotion', input: { choice } })` and the watermark operation; `commands.rename` calls `runOperation` with `document.rename`. Move `withMotion` into `core/operations/layout.ts`; `motion.ts` keeps the option list and `motionValue`.
- Rewritten tests, named: `document.test.ts` "undoes and redoes complete document edits" (history moved to `core/history.ts` and now carries labels; same assertions on projects plus label assertions); `editor-state.test.ts` cases that build `DocumentHistory` (fixture shape change only).
- Decisions already made: operation shape, hand-written parse, undo keeps its name.
- Out of scope: other control areas (phase 3); removing `commit` and `change` (phase 5).
- Done when: `bun run test -- operations-`, `bun run test -- history`, `bun run test -- document`, `bun run test -- editor-state`, `bun run test -- layout-motion`, `bun run typecheck`, `STUDIO_TEST_PORT=6323 bunx playwright test e2e/history.spec.ts e2e/refine.spec.ts e2e/color-history.spec.ts --project=studio-desktop --project=studio-phone` pass.

### Phase 2: the app on version 2

Demo: Download project shows `"version": 2`, `"chartType": "bar"`, `"recipe": []` and `"writtenBy": "0.1.0"`. Import a version 1 file saved by cd70c7e: it opens, upgraded, with no message, and the Data step's filter and summary read as before. Import one with `"version": 3`: "Saved by a newer OpenStudio. Update this install to open it." and nothing changes.
Depends on: phase 1
Scaffold: ee19b5c
Tag: ops-phase-2

**Scaffold brief.** Merge `sprint/operations-library-p2-scaffold` (written by the phase 1 scaffold agent: `e2e/project-format.spec.ts` and `e2e/support/project-format.ts`, including a plain OpenChart spec import getting a derived `chartType` and annotation ids) onto the phase 1 tag, then add the stub `src/core/recipe/data-steps.ts` (`dataStepsView(recipe): Preparation` reading only `data`-owned steps, and `withDataSteps(recipe, preparation, newId): RecipeStep[]` replacing the data-owned filter and summary in place, keeping their ids, the step order and every `columns`-owned step, with new ids from `newId`; a Data summary when a `columns` step already summarizes throws "A recipe holds one summary step.") with its failing `src/__tests__/recipe-data-steps.test.ts`; that commit is the phase 2 scaffold.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/core/project.ts, src/core/prepare-spec.ts, src/core/recipe/data-steps.ts, src/Preview.tsx, src/__tests__/recipe-data-steps.test.ts, src/__tests__/recipe-run.test.ts, src/__tests__/update-spec.test.ts, src/core/project-format/types.ts, src/core/project-format/migrate-v1.ts, src/__tests__/editor-commands.test.ts, src/__tests__/document.test.ts, src/steps/data/Recipe.tsx, src/steps/data/preparation.ts, src/steps/data/DataStep.tsx, src/editor/importing.ts, src/editor/commands.ts, e2e/support/project-format.ts, e2e/authoring.spec.ts, e2e/data.spec.ts, src/__tests__/authoring.test.ts | contracts | src/__tests__/authoring.test.ts, src/__tests__/recipe-data-steps.test.ts, e2e/project-format.spec.ts, e2e/data.spec.ts, e2e/authoring.spec.ts | codex | merged | foreman/ops-2a | full unit suite and project-format, data and authoring specs on port 6324; opus review |

#### Lane a brief

- Goal: the app reads and writes version 2: `StudioProject` is `StudioProjectV2`, `parseProject` migrates, `newProject` writes version 2, and the Data step's recipe reads and writes steps.
- Interface: `StudioProject = StudioProjectV2`; `newProject(spec)` writes `version: 2`, `writtenBy: APP_VERSION`, `chartType: deriveChartType(spec)`, `recipe: []`; `prepareProject(project, recipe: RecipeStep[])`; `parseProject(text)` keeps every existing check and calls `parseEnvelope`; `serializeProject` sets `writtenBy`; `replaceSource` keeps `recipe` and `chartType`; `commands.prepare(recipe: RecipeStep[])`.
- Behavior: every "Format" e2e case. `Recipe.tsx` keeps its `Preparation` draft, read with `dataStepsView` and written with `withDataSteps` (never `preparationFromSteps`, which is for v1 files only and throws on a `columns` step), so the Data step looks and behaves as today and step ids survive edits. A JSON spec applied from the JSON dialog re-derives `chartType`.
- Rewritten tests, named and mechanical (no expected value changes): `authoring.test.ts` (each `prepareProject(p, preparation)` becomes `prepareProject(p, stepsFromPreparation(preparation))`; each `.preparation` assertion compares `preparationFromSteps(x.recipe)`; `version: 1` expectations become 2; the malformed-preparation case uses a malformed step); `editor-commands.test.ts` `prepare` cases; `e2e/data.spec.ts` "the recipe filters and summarizes…" (`.preparation` toEqual `{}` becomes `.recipe` toEqual `[]`); `e2e/authoring.spec.ts` "summaries retain source data…" (`backup.preparation.summary.op` becomes the summarize step's `op`). List each in the commit message.
- Seam from 1/b: `migrateV1` reads version 1 through today's `parseProject` (it re-serializes the value). Before wiring `parseEnvelope` into `parseProject`, extract today's v1 body into an exported `parseV1Project(value: unknown)` in `core/project.ts` and switch `migrateV1` to it, so `parseProject` -> `parseEnvelope` -> `migrateV1` never loops.
- Out of scope: routing Data controls through operations (3/a).
- Done when: `bun run test`, `bun run typecheck`, `STUDIO_TEST_PORT=6324 bunx playwright test e2e/project-format.spec.ts e2e/data.spec.ts e2e/authoring.spec.ts --project=studio-desktop` pass.

### Phase 7: tests on the trophy (runs between phases 2 and 3)

Demo: `bun run test` runs the node core suite and a browser integration suite that renders the real app in Chromium; `bun run test:e2e` runs a short list of cross-app journeys and browser-only checks instead of 118 cases on four profiles, and the gate is faster. Every UI behavior that the removed e2e cases covered is still asserted, now through the rendered app.
Depends on: phase 2
Scaffold: 5d2c85a
Tag: ops-phase-7

Why: on 2026-11-28 the user asked for the suite to follow ce:writing-tests: integration tests by default, e2e only for journeys and boundaries only the full stack shows. Today there are no UI integration tests at all: every UI behavior is a Playwright case run on four browser profiles (about 470 runs, 7 minutes), and phases 3 to 6 would add five more e2e specs.

Decision, integration harness: Vitest browser mode (`@vitest/browser-playwright` with `vitest-browser-react`) in real Chromium, not jsdom. Checked: OpenChart measures text and lays out SVG through the real DOM, so jsdom would force mocking our own renderer; Playwright 1.59.1 is already a dependency; `@vitest/browser-playwright` 5.1.2 needs vitest 5.1.2 (we have 5.0.4, a minor bump).

What stays e2e (the keep list), run against the built app: the `studio.spec.ts` journeys (import, correct, recommend, edit, undo, reload, export; invalid imports; recovery of malformed and failed drafts; map PNG export); `shell.spec.ts` "reload keeps the step and tab", "back and forward walk steps and tabs" and "every step fits without horizontal overflow"; `phone.spec.ts` "the chart fits inside the viewport above the collapsed sheet" and "no tab and not Publish overflow the sheet sideways at the narrowest width"; `specimen.spec.ts` "Page" cases (320px overflow, 44px press targets) and "Select: a tap chooses an option on a touch device" (studio-phone and studio-webkit, added from the 7/a review); `project-format.spec.ts` "a download is version 2…" (the file download boundary). Everything else moves. A later case goes e2e only if it needs a reload, a second tab, a real download or upload, deployment wiring, or a layout measured at a viewport; the lane brief must name which.

**Scaffold brief.** Add `@vitest/browser-playwright` 5.1.2 and `vitest-browser-react` 2.3.0 as exact dev dependencies and bump `vitest` to 5.1.2. `vitest.config.ts` gets two projects: `core` (node, `src/**/*.test.ts`, today's suite) and `app` (browser, Playwright Chromium headless, `src/**/*.browser.test.tsx`), and `bun run test` runs both. Add `src/test/studio.tsx`: `renderStudio({ hash?, project?, viewport? })` mounts the real `App` with its real providers after clearing `localStorage` and resetting `location.hash`, sets the viewport through `page.viewport`, and returns the render result plus `userEvent`; `src/test/` is test-only code and `core-boundary.test.ts` ignores it. Port `e2e/history.spec.ts` whole to `src/editor/history.browser.test.tsx` through `renderStudio` as the worked example and delete the e2e spec and `e2e/support/history.ts`. Write `docs/testing.md` (where each kind of test goes, the keep list and the rule above, how to run one browser test). Trim `playwright.config.ts` to the profiles the keep list needs: `studio-desktop`, `studio-webkit` and `studio-phone`, with `studio-narrow` only for the overflow cases.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/ui/, e2e/specimen.spec.ts | contracts, docs/testing.md | src/test/studio.tsx | codex | merged | foreman/ops-7a | `bun run test -- src/ui` and `STUDIO_TEST_PORT=6340 bunx playwright test e2e/specimen.spec.ts` pass |
| b | M | src/editor/, e2e/shell.spec.ts, e2e/steps.spec.ts, e2e/canvas.spec.ts, e2e/publish.spec.ts, e2e/support/canvas.ts, src/steps/publish/ | contracts, docs/testing.md | src/test/studio.tsx, src/editor/history.browser.test.tsx | codex | merged | foreman/ops-7b | `bun run test -- src/editor src/steps/publish` and `STUDIO_TEST_PORT=6341 bunx playwright test e2e/shell.spec.ts` pass |
| c | M | src/steps/data/, e2e/data.spec.ts, e2e/project-format.spec.ts, e2e/authoring.spec.ts | contracts, docs/testing.md | src/test/studio.tsx | codex | merged | foreman/ops-7c | `bun run test -- src/steps/data` and `STUDIO_TEST_PORT=6342 bunx playwright test e2e/project-format.spec.ts` pass |
| d | M | src/steps/visualize/, e2e/chart-type.spec.ts, e2e/refine.spec.ts, e2e/annotate.spec.ts, e2e/color-history.spec.ts, e2e/phone.spec.ts, e2e/table-map.spec.ts, e2e/support/chart-type.ts, e2e/support/annotate.ts, e2e/support/refine.ts, e2e/support/table-map.ts | contracts, docs/testing.md | src/test/studio.tsx | codex | merged | foreman/ops-7d | `bun run test -- src/steps/visualize` and `STUDIO_TEST_PORT=6343 bunx playwright test e2e/phone.spec.ts` pass |

#### Lanes a to d (one recipe)

- Goal: move every case of the lane's e2e specs that is not on the keep list into `*.browser.test.tsx` files next to the code they cover, through `renderStudio`, and delete the moved e2e cases. Delete an `e2e/support/` file only if the lane owns it and nothing imports it; never edit a shared helper (`shell`, `sheet`, `steps`, `documentMenu`, `data`, `publish`, `project-format`, `fixtures`), which the orchestrator prunes after the phase. Tests only: no product code changes. A product bug a moved test exposes is reported in the hand-off, not fixed.
- Behavior: each moved case asserts the same observable behavior through roles, names and visible text (never classes or component state), entering the way a user does. Merge e2e cases that ran the same path; split a case that asserted several rules so each rule fails on its own. Cases that ran per viewport become one case per viewport the behavior differs at.
- Proof: for each new test, break the behavior once (revert the handler, invert the condition), watch the test fail with a useful message, then restore; list each in the hand-off with the line you broke.
- Out of scope: new behavior, product code, the keep-list cases (they stay in their e2e specs untouched), `e2e/studio.spec.ts`.
- Done when: the lane's command passes, `bun run test` and `bun run typecheck` pass, and `rg "^test\\(" <the lane's e2e specs>` lists only keep-list cases.

### Phase 3: every control on an operation

Demo: every control in Data, Chart type, Refine, Annotate, Layout and Publish leaves a named undo step ("Change chart type to Lines", "Show the horizontal axis", "Set the Acme series color to #c0392b", "Add the note “Peak”", "Filter to region North"). Import a donut spec as JSON: Chart type and Refine show the "Custom chart" notice. Publish reads "What leaves with the chart: the year and value columns, 30 rows." and Export CSV holds those columns.
Depends on: phase 7
Scaffold: f2e7f46
Tag: ops-phase-3

**Scaffold brief.** Add `EditorCommands.applyAll(calls: OperationCall[], label?: string): boolean` and `runOperations` in `editor/run-operation.ts` over `applyOperations`, dispatching one `operationApplied` (boundary finding 5: Apply preparation submits a filter and a summary as one undo step), with a unit case in `editor-commands.test.ts`. Stub `src/steps/visualize/chart-type/CustomChartNotice.tsx` (renders `<div data-stub="CustomChartNotice"/>`) and `src/steps/publish/PublishedData.tsx`. Failing tests: `operations-data.test.ts`, `operations-chart-type.test.ts`, `operations-refine-chart.test.ts`, `operations-refine-table-map.test.ts`, `operations-annotate.test.ts`, `chart-ref.test.ts`, `shipped-data.test.ts`, `operations-publish.test.ts`; browser integration tests, one named-undo case per area in each lane's `*-operations.browser.test.tsx` (read through the Undo button's name, as `src/editor/history.browser.test.tsx` does), plus `src/steps/visualize/chart-type/CustomChartNotice.browser.test.tsx` and `src/steps/publish/PublishedData.browser.test.tsx`. No e2e. The scaffold touches no file a phase 4 lane owns.

Test cases (each operation, in node unit tests: same spec as today's control for the same input, a label test, a parse test with bad input, and a refusal where today's control refuses; each area's named undo step and every case marked "browser" go through the rendered app):
- Data: `data.editSource` (cell edits and type changes from the grid, "Edit the data" and "Read Year as date"), `data.setFilter` ("Filter to region North") and `data.clearFilter` ("Remove the filter"), `data.setSummary` ("Summarize: sum of value by region") and `data.clearSummary` ("Remove the summary"), `data.replaceData` ("Replace data", keeping the design and mapping as today, refusing with today's messages), `document.replaceSpec` from the JSON dialog ("Edit the JSON", refusing when prepared rows would change, as today). A step owned by `columns` shows "Managed in Columns" with no remove control (browser, `src/steps/data/data-operations.browser.test.tsx`, with a fixture project).
- Chart type: `chartType.choose` (gallery tile, "Change chart type to Lines"; sets `chartType`), `chartType.compose` (composition fields, "Plot Year across and Revenue up as Lines"), `chartType.applySuggestion` (by recommendation id recomputed from the project; "Use the suggestion “…”"; refused when the id is not among the current suggestions). Every chart-type operation sets `chartType`; a donut project shows the notice in Chart type and Refine and no gallery tile pressed; choosing a tile clears the notice (browser, `CustomChartNotice.browser.test.tsx`).
- Refine, charts: one operation per control in `AxisSection`, `LabelsSection`, `ColorsSection`, `MarkSection` and `SortingSection` (field, title, show axis, format, zero baseline, interval endpoint, endpoint labels, data labels, color by, series color by `series:<name>` reference, small multiples, area comparison, category order), each labeled with the axis or series ("Show the horizontal axis", "Set the vertical axis format to 0.0%", "Set the Acme series color to #c0392b").
- Refine, tables and maps: one operation per control in `TableRefine`, `TableColumnSection` and `MapRefine` (search, rows per page, phone layout, column heading, priority, sortable, number format, cell visualization, move earlier, place identifier, feature identifier, measure, format, palette, zoom), columns named by `column:<field>` references.
- Annotate and references: `text.set` ("Set the subtitle to “…”", "Clear the byline"), `annotation.add` (id from `context.newId()`, "Add the note “Peak”"), `annotation.remove` by `annotation:<id>` ("Remove the note “Peak”"), `canvas.edit` (an `EditTransaction` with its target reference; "Move the note “Peak”", "Edit the title"). References: `formatRef` and `parseRef` round-trip every kind, including a series named "A: B"; `refFromElement` turns an annotation `ElementRef` by index into the id reference; an unknown reference in an operation is refused with "There is no Acme series in this chart."
- Publish: `publish.applyFix` (the engine's `SpecPatch` with its own `label`, refused when its precondition no longer matches, as today), `published.setColumns` and `published.setGetTheData` (no control; tested in unit). `chartColumns` for every sample; `shippedData` never includes identity fields and follows the recipe (a filtered project ships the filtered rows); `publishedSentence` reads "the Rate column, 1 row.", "the Year and Rate columns, 10 rows. The Note column stays in this project.", "the Year, Rate and Region columns, 10 rows. The Note and Source columns stay in this project."; the Publish sentence shows under Checks and Export CSV equals `exportCSV(shippedData(project).rows)` (browser, `PublishedData.browser.test.tsx`, capturing the download as `src/editor/document-menu.browser.ts` does).

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/core/operations/data.ts, src/steps/data/Recipe.tsx, src/steps/data/preparation.ts, src/steps/data/DataStep.tsx, src/steps/data/DataGrid.tsx, src/steps/data/grid.ts, src/editor/importing.ts, src/editor/JsonDialog.tsx, src/steps/data/data-operations.browser.test.tsx, src/__tests__/operations-data.test.ts, src/core/operations/data-recipe.ts, src/steps/data/data-edits.browser.test.tsx | contracts | src/__tests__/operations-data.test.ts, src/__tests__/data-preparation.test.ts, src/__tests__/data-grid.test.ts, src/steps/data/grid.browser.test.tsx, src/steps/data/recipe.browser.test.tsx, src/steps/data/authoring.browser.test.tsx | codex | merged | foreman/ops-3a | unit files and src/steps/data browser tests pass; port 6325 unused; opus review |
| b | M | src/core/operations/chart-type.ts, src/core/composition.ts, src/core/chart-type.ts, src/steps/visualize/chart-type/ChartTypeTab.tsx, src/steps/visualize/chart-type/TypeGallery.tsx, src/steps/visualize/chart-type/CompositionFields.tsx, src/steps/visualize/chart-type/Suggestions.tsx, src/steps/visualize/chart-type/gallery.ts, src/steps/visualize/chart-type/CustomChartNotice.tsx, src/steps/visualize/chart-type/chart-type-operations.browser.test.tsx, src/steps/visualize/chart-type/CustomChartNotice.browser.test.tsx | contracts | src/__tests__/operations-chart-type.test.ts, src/__tests__/chart-gallery.test.ts, src/steps/visualize/chart-type/ChartTypeTab.browser.test.tsx | codex | merged | foreman/ops-3b | unit files and chart-type browser tests pass; port 6326 unused |
| c | M | src/core/operations/refine-chart.ts, src/core/series-style.ts, src/steps/visualize/refine/ChartRefine.tsx, src/steps/visualize/refine/AxisSection.tsx, src/steps/visualize/refine/LabelsSection.tsx, src/steps/visualize/refine/ColorsSection.tsx, src/steps/visualize/refine/MarkSection.tsx, src/steps/visualize/refine/SortingSection.tsx, src/steps/visualize/refine/RefineTab.tsx, src/steps/visualize/refine/chart-options.ts, src/steps/visualize/refine/refine-operations.browser.test.tsx, src/core/operations/refine-chart-spec.ts, src/__tests__/operations-refine-chart-regressions.test.ts | contracts, src/steps/visualize/chart-type/CustomChartNotice.tsx | src/__tests__/operations-refine-chart.test.ts, src/__tests__/refine-chart-options.test.ts, src/__tests__/series-style.test.ts, src/steps/visualize/refine/ChartRefine.browser.test.tsx, src/steps/visualize/refine/SeriesColor.browser.test.tsx | codex | merged | foreman/ops-3c | unit files and chart Refine browser tests pass; port 6327 unused |
| d | M | src/core/operations/refine-table-map.ts, src/steps/visualize/refine/TableRefine.tsx, src/steps/visualize/refine/TableColumnSection.tsx, src/steps/visualize/refine/MapRefine.tsx, src/steps/visualize/refine/table-map-options.ts, src/steps/visualize/refine/table-map-operations.browser.test.tsx, src/__tests__/operations-refine-table-map-regressions.test.ts, src/core/operations/refine-table.ts | contracts | src/__tests__/operations-refine-table-map.test.ts, src/__tests__/table-map-options.test.ts, src/steps/visualize/refine/TableMapRefine.browser.test.tsx | codex | merged | foreman/ops-3d | unit files and table and map Refine browser tests pass; port 6328 unused |
| e | M | src/core/operations/annotate.ts, src/core/edit.ts, src/steps/visualize/annotate/AnnotateTab.tsx, src/steps/visualize/annotate/TextSection.tsx, src/steps/visualize/annotate/AnnotationsSection.tsx, src/steps/visualize/annotate/annotations.ts, src/editor/Canvas.tsx, src/Preview.tsx, src/steps/visualize/annotate/annotate-operations.browser.test.tsx | contracts | src/__tests__/operations-annotate.test.ts, src/__tests__/chart-ref.test.ts, src/__tests__/annotations.test.ts, src/steps/visualize/annotate/AnnotateTab.browser.test.tsx, src/editor/canvas.browser.test.tsx | codex | merged | sprint/operations-library | unit files and annotate, canvas browser tests pass; port 6329 unused |
| f | M | src/core/shipped-data.ts, src/core/operations/publish.ts, src/steps/publish/PublishStep.tsx, src/steps/publish/PublishedData.tsx, src/steps/publish/FixPreviewDialog.tsx, src/steps/publish/ChecksSection.tsx, src/editor/downloads.ts, src/steps/publish/PublishedData.browser.test.tsx, src/steps/publish/publish-operations.browser.test.tsx, src/steps/publish/publish.browser.test.tsx | contracts, plans/design/mocks/Publish.dc.html | src/__tests__/shipped-data.test.ts, src/__tests__/operations-publish.test.ts, src/__tests__/publish-checks.test.ts, src/steps/publish/publish.browser.test.tsx, e2e/studio.spec.ts | codex | merged | foreman/ops-3f | unit files and publish browser tests pass; studio.spec export cases on port 6330 |

Every lane in this phase follows one recipe: move the control's existing spec function (`withEndpointLabels`, `changeSeriesColor`, `withChromeText`, …) into the area's `core/operations/*.ts` unchanged, wrap it as an operation with `parse` and `label`, export it in the area's array, and make the control call `apply({ name, input })` from `useEditor()`; value readers and option lists stay in the step folder. Each lane's named-undo case lives in its own `*-operations.browser.test.tsx`, written failing by the scaffold; no lane in this phase adds an e2e case.

#### Lane a brief

- Goal: the Data step's grid edits, filter, summary, replace data and the JSON dialog change the chart only through operations.
- Interface: `dataOperations`: `data.editSource { source, sourceFields }`, `data.setColumnType { column, type }`, `data.setFilter { column, value }`, `data.clearFilter`, `data.setSummary { groupby, field, op }`, `data.clearSummary`, `data.replaceData { imported, mapping }`; `document.replaceSpec { spec }` (in `data.ts` too, since the JSON dialog lives with import).
- Behavior: every "Data" case. Filter and summary operations write recipe steps through `withDataSteps` (ids from `context.newId()`, `columns` steps kept) and re-prepare with `prepareProject`; "Apply preparation" calls `applyAll` with both calls; `replaceData` wraps `replaceSource`. `importing.ts`: "Replace data" calls `applyInDialog` with `data.replaceData`; a JSON spec that keeps prepared rows calls `document.replaceSpec`; starting a new document keeps calling `startDocument` from `start-chart.ts` (phase 4 owns that file).
- Out of scope: `SampleList`, `ImportDialog` markup (phase 4 owns them); new step kinds.
- Done when: `bun run test -- operations-data`, `bun run test -- data-`, `bun run test -- src/steps/data`, `bun run typecheck` pass.

#### Lane b brief

- Goal: the Chart type tab through operations that record `chartType`, and the "Custom chart" notice.
- Interface: `chartTypeOperations`: `chartType.choose { type, roles? }`, `chartType.compose { type, roles }`, `chartType.applySuggestion { id, question?, roles? }` (the optional fields carry the editor's draft roles and question; without them the operation uses the project's own encodings and its default question, and an id that isn't among those suggestions is refused); `CustomChartNotice()` (a `Notice`, neutral tone, title "Custom chart", text as in Decisions; renders nothing unless `project.chartType === 'custom'`).
- Behavior: every "Chart type" case. The gallery's pressed tile comes from `project.chartType`, not from re-deriving the spec. `compose()` stays in `core/composition.ts`; the operation sets `chartType` to the composition kind.
- Out of scope: new chart types (RFC 05); stacked or grouped variants.
- Done when: `bun run test -- operations-chart-type`, `bun run test -- chart-gallery`, `bun run test -- src/steps/visualize/chart-type`, `bun run typecheck` pass.

#### Lane c brief

- Goal: Refine for charts through operations, and the Custom chart notice in place of Refine's sections.
- Interface: `refineChartOperations`, one per control listed under "Refine, charts", names `axis.*`, `labels.*`, `colors.*`, `mark.*`, `sorting.*`, inputs naming the axis as `'x' | 'y'` and a series as a `series:<name>` reference.
- Behavior: every "Refine, charts" case; `RefineTab` renders `CustomChartNotice` alone for a custom chart. Labels name the axis as "horizontal" or "vertical" and quote formats.
- Out of scope: new Refine controls (RFC 06).
- Done when: `bun run test -- operations-refine-chart`, `bun run test -- refine-chart-options`, `bun run test -- series-style`, `bun run test -- ChartRefine SeriesColor refine-operations`, `bun run typecheck` pass.

#### Lane d brief

- Goal: Refine for tables and maps through operations.
- Interface: `refineTableMapOperations`, one per control listed under "Refine, tables and maps", names `table.*`, `tableColumn.*`, `map.*`; table columns as `column:<field>` references.
- Behavior: every "Refine, tables and maps" case; labels name the column ("Allow sorting by Rate", "Move the Rate column earlier").
- Done when: `bun run test -- operations-refine-table-map`, `bun run test -- table-map-options`, `bun run test -- TableMapRefine table-map-operations`, `bun run typecheck` pass.

#### Lane e brief

- Goal: Annotate and direct canvas edits through operations, and the reference scheme every operation uses for chart parts.
- Interface: `chart-ref.ts` (Contracts); `annotateOperations`: `text.set { key, text }`, `annotation.add { draft }`, `annotation.remove { ref }`, `canvas.edit { target, transaction }`; `Preview` gains `onEdit(target: ElementRef, transaction: EditTransaction)` in place of `onChange(spec)`, and `Canvas` turns it into `canvas.edit` with `refFromElement`.
- Behavior: every "Annotate and references" case. `canvas.edit` runs `applyElementEdit` and refuses with its reason.
- Out of scope: click-to-select (waits for RFC 21); a selection model beyond observations.
- Done when: `bun run test -- operations-annotate`, `bun run test -- chart-ref`, `bun run test -- annotations`, `bun run test -- src/steps/visualize/annotate src/editor/canvas`, `bun run typecheck` pass.

#### Lane f brief

- Goal: one function defines what ships, every export path uses it, and Publish says it in a sentence.
- Interface: `shipped-data.ts` (Contracts); `publishOperations`: `publish.applyFix { patch }`, `published.setColumns { columns }`, `published.setGetTheData { columns }`; `PublishedData()` per `Publish.dc.html`: one paragraph under Checks, `type-body`, the lead "What leaves with the chart:" in `ink` and semibold, then the sentence, with a `line` rule below.
- Behavior: every "Publish" case. `downloads.ts` CSV export uses `shippedData`; `FixPreviewDialog` applies through `publish.applyFix`.
- Rewritten tests, named: `e2e/studio.spec.ts` "mobile inspector choices survive dismissal and data-view exports retain preview geometry" CSV export if its column expectations change (row count stays 31; it stays e2e as a keep-list journey with a real download); `src/steps/publish/publish.browser.test.tsx` "table CSV export on $name hands every column and row to the browser" (moved there from `e2e/publish.spec.ts` in phase 7) keeps its header check if `ticker` is a chart column, else names the change in the commit message.
- Out of scope: a "Get the data" control; embeds (RFC 11).
- Done when: `bun run test -- shipped-data`, `bun run test -- operations-publish`, `bun run test -- publish-checks`, `bun run test -- src/steps/publish`, `bun run typecheck`, `STUDIO_TEST_PORT=6330 bunx playwright test e2e/studio.spec.ts --project=studio-desktop -g "exports"` pass (the keep-list export journeys, real downloads through `downloads.ts`).

### Phase 4: many charts in this browser

Demo: the app opens on the library with the revenue sample. New chart, paste `country,value\nJapan,84.7\nBrazil,75.8`, rename; the brand mark returns to the library with two charts; reload; both open intact and their history starts fresh. Duplicate opens "Copy of …"; Delete shows Undo. Seeding the old `openchart.studio.draft.v1` key in a fresh profile shows that draft as the first chart, upgraded to version 2.
Depends on: phase 7
Scaffold: ba3516c
Tag: ops-phase-4

**Scaffold brief.** Runs while phase 3 lanes are in flight and touches none of their files. Implement `editor/routes.ts` (`AppRoute`), `App.tsx` (library, new, specimen, chart with `<EditorProvider key={id} chartId={id}>`, legacy resolving to the newest ok chart with `location.replace`), `app/StoreProvider.tsx` (calls `bootstrapLibrary()`, a `type-body` "Opening your charts" line until it resolves, `useChartStore()`), and `charts/chart-record.ts` (`chartTitle(spec)` or "Untitled chart", `recordFor(project, previous, now): ChartMeta` with `typeLabel` from `CHART_TYPE_LABELS[project.chartType]`, `formatVersion`, `status`); `editor/selectors.ts` `selectTitle` delegates to `chartTitle`. Editor contract: `EditorProviderProps.chartId`; `EditorCommands` gains `duplicateChart`, `deleteChart`, `retrySave`, `resolveConflict(choice: 'reload' | 'keep')` as stubs; `EditorState` loses `recoveries`, `autosaveBlocked` and `sample`, `SaveStatus` gains `'conflict'`, `draftOpened` and `draftRestored` become `chartOpened { project; revision }`, `saveFailed` gains `kind: 'full' | 'failed'`, new `saveConflicted { current }`, `NoticeSource` gains `'conflict'`. Stubs: `store/memory-store.ts`, `indexeddb-store.ts`, `open-store.ts`, `persistence.ts`, `charts/legacy-migration.ts`, `bootstrap.ts`, `chart-session.ts`, `library-actions.ts`, every `library/*`. Failing tests: `store-contract.test.ts` (one suite run against the memory store and the IndexedDB store over `fake-indexeddb/auto`), `store-capacity.test.ts`, `legacy-migration.test.ts`, `bootstrap.test.ts`, `chart-session.test.ts` (replaces `drafts.test.ts`, deleted: its cases are restated per chart), `library-list.test.ts`, `library-actions.test.ts`, `chart-record.test.ts` (passes), `routes.test.ts` (rewritten for `AppRoute`; passes). Browser harness: `src/test/studio.tsx` deletes the library's IndexedDB database before mounting and after each test, stores `project` (default the revenue sample) as a chart and opens it, so a step hash such as `#/data` opens `#/chart/<id>/data`; a new `charts?: StudioProject[]` option stores more charts first, and `hash: '#/'` opens the library over what the test stored; new `src/test/storage.ts` has `seedLegacyDraft(raw)` and `failChartWrites()` / `restoreChartWrites()` (patching `IDBObjectStore.prototype.put` on `bodies` to throw `QuotaExceededError`). Failing browser tests: `src/library/LibraryScreen.browser.test.tsx`, `src/editor/storage-full.browser.test.tsx`, `src/editor/TopBar.browser.test.tsx`, `src/steps/data/import-dialog.browser.test.tsx`, and the menu-items case in `src/editor/document-menu.browser.test.tsx`. e2e, only the reload and layout cases: `library.spec.ts` with stubs in `e2e/support/library.ts`; `e2e/support/shell.ts` `openEditor(page, '')` goes to `./#/visualize/refine`; `e2e/support/fixtures.ts` gains `seedLegacyDraft(page, raw)` and loses `seedDraft` and `failStorageWrites`.

Rewritten tests, named because their behavior changes (phase 7 moved the old `shell.spec.ts`, `canvas.spec.ts` and `data.spec.ts` cases into browser tests): `routes.test.ts` (empty or unknown hash now gives the library, not Visualize); `src/editor/navigation.browser.test.tsx` "the hash "%s" opens Visualize on Refine" (opens the library), "step links and Visualize tabs write the hash and Visualize remembers the last tab" (chart id in the hash); `src/editor/editor-notice.browser.test.tsx` "a failed save shows Not saved and offers a working project download" and "the failed-save notice still offers Download project after a later save succeeds" (IndexedDB failure through `failChartWrites`), "if a malformed draft cannot be recovered, blocked autosave shows Not saved" (becomes "a damaged chart opens its library row, not the editor"); `src/editor/document-menu.browser.test.tsx` "Import project opens Start with your data from the document menu" (import moves to the library); `studio.spec.ts` "malformed chrome imports and saved drafts are recoverable" and "failed recovery preservation keeps the original…" (become migration and damaged-row cases: what the damaged row shows in `src/library/LibraryScreen.browser.test.tsx`, surviving a reload in `e2e/library.spec.ts`); `src/steps/data/grid.browser.test.tsx` "choosing a sample switches which tile is pressed" (a sample starts a new chart); `editor-state*.test.ts` and `editor-commands.test.ts` cases about drafts and recoveries (moved to `chart-session.test.ts`).

Test cases:
- Store contract (both stores): delete and restore each advance the revision; `put` never clears `deletedAt` (only `restore` does), and a conditional put against a deleted chart throws `StaleWriteError` with the deleted meta; `StaleWriteError.current` is null when the chart is gone (boundary finding 2); put then get returns body and meta; revisions go 1, 2, 3; an `expectedRevision` mismatch throws `StaleWriteError` with the stored meta and writes nothing; `expectedRevision: null` on an existing id throws; list is newest first and excludes deleted unless asked; delete and restore round-trip; purge removes only charts deleted before the cutoff, meta and body; results are copies; `QuotaExceededError` from a request or `transaction.error` becomes `StoreFullError` with the cause; get of an unknown id is null.
- Capacity: 200 charts with 1 MB bodies; `list()` returns 200 metas in under 200 ms (median of five) on the IndexedDB store; the memory store counts body reads and `list()` makes none.
- open-store: IndexedDB missing or `open` failing gives the memory store and a reason; a VersionError gives "This library was upgraded by a newer OpenStudio. Update this install to open it."; never throws.
- Migration: a readable v1 draft becomes chart `legacy-draft`, status ok, body a version 2 project; an unreadable draft becomes a damaged chart with the raw text byte for byte; a draft that fails to upgrade is damaged with the upgrade message; each `.recovery.` key becomes `legacy-recovery-<suffix>`, damaged; the old keys remain; a second run, or two tabs at once, adds nothing; a read-back mismatch leaves the marker unset and reports it.
- Bootstrap: empty store and no draft seeds the revenue sample once; after deleting it, no reseed; purge runs for deletions older than 30 days.
- Chart session: a damaged or newer body opens as such with no session; a ready chart saves with the next revision; another tab's save in between makes the next save `conflict` and leaves the store as it was; `overwrite` wins only against a live chart: it reads the current meta and puts with that revision, and a chart deleted or purged meanwhile gives `failed` with "This chart was deleted in another tab."; a `StaleWriteError` with no current meta gives `failed`; `StoreFullError` gives `full`; three saves during one in-flight save run as one more, the latest; the body is `serializeProject(project)`.
- Library list: search by title, case-insensitive and trimmed; the count line "6 charts, 1 damaged", "1 chart", "No charts yet"; edited time "Edited just now", "Edited 2 hours ago", "Edited yesterday", "Edited 3 days ago", "Edited last week", "Edited 2 weeks ago", and a date after 60 days.
- Library actions: duplicate gets "Copy of <title>", a new id, and leaves the original's revision; rename applies the `document.rename` operation to the stored project (one path) and keeps an object-form title's other keys; rename and duplicate of a damaged chart refuse; delete hides and restore returns.
- Library, browser (`src/library/LibraryScreen.browser.test.tsx`): search narrows six rows to one; Duplicate opens the copy and editing it leaves the original; Rename from the row menu; Delete and Undo; a damaged row shows "This chart's file is damaged and cannot be opened here." and "Download raw file" downloads the exact text (captured where the app hands the file to the browser, as `src/editor/document-menu.browser.ts` does); `#/chart/unknown/data` opens the library with "That chart is not in this browser."; "New chart" opens the new-chart screen.
- Library, e2e `library.spec.ts`: two new charts survive a reload, each with its own data (real reload from IndexedDB); a seeded v1 draft appears as the first chart, at version 2, not duplicated after reload (a real page load runs bootstrap and migration again); Delete and Undo after a reload while the notice shows (real reload); no horizontal overflow at 320px (layout measured on the built app).
- Editor, browser: the document menu has Name, Duplicate, Download project, View JSON, Back to all charts, Delete chart (`src/editor/document-menu.browser.test.tsx`); a failed IndexedDB write shows "Not saved" and "This browser is out of space" with Download project primary, and "Try saving again" after `restoreChartWrites` saves (`src/editor/storage-full.browser.test.tsx`); the brand returns to the library from every step (`src/editor/TopBar.browser.test.tsx`); "Start a new chart" in the import dialog adds a chart and leaves the first unchanged (`src/steps/data/import-dialog.browser.test.tsx`).

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/store/memory-store.ts, src/store/indexeddb-store.ts, src/store/open-store.ts, src/store/persistence.ts, src/charts/legacy-migration.ts, src/charts/bootstrap.ts, src/__tests__/store-regressions.test.ts | contracts, src/drafts.ts at the scaffold | src/__tests__/store-contract.test.ts, src/__tests__/store-capacity.test.ts, src/__tests__/legacy-migration.test.ts, src/__tests__/bootstrap.test.ts | codex | merged | foreman/ops-4a | the four unit files pass; opus review |
| b | M | src/charts/chart-session.ts, src/editor/start-chart.ts, src/editor/EditorProvider.tsx, src/editor/effects.ts, src/editor/commands.ts, src/editor/state.ts, src/editor/selectors.ts, src/editor/overlayReducers.ts, src/editor/canvasReducers.ts, src/editor/editor-notice.browser.test.tsx, src/editor/navigation.browser.test.tsx | contracts, src/drafts.ts at the scaffold | src/__tests__/chart-session.test.ts, src/__tests__/editor-state.test.ts, src/__tests__/editor-state-ui.test.ts, src/__tests__/editor-state-selectors.test.ts, src/__tests__/editor-commands.test.ts, e2e/shell.spec.ts | codex | merged | foreman/ops-4b | unit files and save and navigation browser tests pass; shell.spec reload case on port 6332; opus review |
| c | M | src/library/, src/library/LibraryScreen.browser.test.tsx, src/library/NewChartScreen.browser.test.tsx, src/charts/library-actions.ts, e2e/support/library.ts | contracts, plans/design/mocks/Library.dc.html, plans/design/mocks/NewChart.dc.html | src/__tests__/library-list.test.ts, src/__tests__/library-actions.test.ts, e2e/library.spec.ts | codex | merged | foreman/ops-4c | unit files pass; library browser tests and library.spec on port 6333 once 4/a and 4/b merge |
| d | S | src/editor/DocumentMenu.tsx, src/editor/EditorNotice.tsx, src/editor/TopBar.tsx, src/editor/RecoveryScreen.tsx, src/RecoveryBoundary.tsx, src/steps/data/SampleList.tsx, src/steps/data/ImportDialog.tsx, src/drafts.ts, e2e/support/documentMenu.ts, src/editor/document-menu.browser.test.tsx, src/editor/storage-full.browser.test.tsx, src/editor/TopBar.browser.test.tsx, src/steps/data/grid.browser.test.tsx, src/steps/data/import-dialog.browser.test.tsx | contracts, plans/design/mocks/DocMenu.dc.html, plans/design/mocks/StorageFull.dc.html | src/__tests__/recovery-screen.test.ts, src/__tests__/design-rules.test.ts | codex | merged | foreman/ops-4d | menu, notice, brand and sample browser tests once 4/b merges; port 6334 unused |

Order: a, b and c start from the scaffold; d starts after b merges. c's browser tests and e2e run after a and b merge. Phase 4 lanes may run beside phase 3 lanes, at most four in flight in total.

#### Lane a brief

- Goal: the two `ChartStore` implementations, opening the store with a fallback, the one-time migration of the old draft (upgraded to version 2), and the first-run bootstrap.
- Interface: `createMemoryStore(): ChartStore`; `createIndexedDbStore(db: IDBPDatabase): ChartStore`; `openStore(factory: IDBFactory | undefined = globalThis.indexedDB): Promise<{ store; unavailableReason: string | null }>`; `requestPersistence(storage = navigator.storage): Promise<boolean>` (once per page; false when absent); `migrateLegacyDraft(store, storage: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem'>, now): Promise<{ migrated: string[]; problem: string | null }>`; `bootstrapLibrary(deps?)` running open, migrate, seed, purge in that order.
- Behavior: every "Store contract", "Capacity", "open-store", "Migration" and "Bootstrap" case. Migration: `DRAFT_KEY = 'openchart.studio.draft.v1'` and the `.recovery.` prefix move here from `drafts.ts` (lane d deletes it); an ok draft is stored as `serializeProject(parseProject(raw))`; damaged keeps the raw text; the marker `openchart.studio.library.v1` holds `{ migratedDraft: <sha-256 hex of the raw draft>, seeded: boolean }`. Seeding uses `newProject(structuredClone(revenueSpec))` and `recordFor`.
- Decisions already made: `idb`; `fake-indexeddb/auto` in tests only; soft delete; old keys never deleted.
- Out of scope: React; thumbnails; locks; backup.
- Done when: `bun run test -- store-`, `bun run test -- legacy-migration`, `bun run test -- bootstrap`, `bun run typecheck` pass.

#### Lane b brief

- Goal: the editor works on one chart from the store: it opens the chart in the route, autosaves it through a `ChartSession` with the revision check, reports conflicts and full storage, and starts new charts instead of replacing the open one.
- Interface: `openChart`, `createChartSession` (Contracts); `EditorProvider({ chartId, route, children })`; `startDocument(deps, project, route): Promise<boolean>` in `start-chart.ts` creates a chart through `createChart`, then navigates to `chartHash(newId, route)`; on a store failure it resolves false after the notice, and the import dialog awaits it and stays open with the message (boundary finding 3); a `.json` project file goes through `startDocument` in either import mode, never into the open chart; the scaffold's new commands.
- Behavior: every "Chart session" case. On mount, `openChart`: `ready` dispatches `chartOpened` (history starts empty); anything else navigates to `#/` with the library notice text in `history.state`. Autosave: arm, 350 ms debounce, save on hidden, as today; results dispatch `saveSucceeded`, `saveConflicted` or `saveFailed { kind }`. The first `saved` calls `requestPersistence()`. On the memory store the badge reads "Not saved" with the store's reason. `duplicateChart` creates and opens the copy; `deleteChart` deletes and goes to the library with "Deleted <title>." and Undo. `resolveConflict('reload')` re-opens; `'keep'` calls `overwrite`. Keep `operationApplied` and the named history from 1/c exactly.
- Out of scope: locks and read-only mode (6/a); thumbnails (6/b); notice markup and menu items (d).
- Done when: `bun run test -- chart-session`, `bun run test -- editor-`, `bun run test -- src/editor/navigation`, `bun run typecheck`, `STUDIO_TEST_PORT=6332 bunx playwright test e2e/shell.spec.ts --project=studio-desktop -g "reload keeps the step and tab"` pass (a real reload reopens the chart from IndexedDB).

#### Lane c brief

- Goal: the library screen and the new-chart screen as the mocks draw them, over `library-actions`.
- Interface: `LibraryScreen()`, `ChartRow({ meta, onOpen, onDuplicate, onRename, onDownload, onDelete })`, `DamagedRow({ meta, onDownload })`, `RenameDialog({ title, isOpen, onRename, onClose })`, `NewChartScreen()`; `library-list.ts`: `matchesSearch`, `visibleCharts`, `countLine`, `editedLabel(updatedAt, now)`; `useLibraryCharts(store)`; `createChart(store, project, now)`, `duplicateChart`, `renameChart` (through `applyOperation` with `document.rename`), `deleteChart`, `restoreChart`.
- Behavior: every "Library list", "Library actions", library browser and library e2e case. Layout from `Library.dc.html`: top bar with the brand (a link to `#/`) and "New chart" as the one primary; `type-headline` "Charts"; the notice strip "Stored in this browser. Back up to keep them safe." with "Back up all" and "Import projects" disabled with the description "Arrives with backup" (6/c enables them); search "Search by title"; the count line; rows with a 64 by 40 `ChartThumbnail` drawing, the title as a link to `#/chart/<id>/visualize/refine`, the type label, the edited time, and "Actions for <title>" opening Open, Duplicate, Rename, Download project, Delete chart (danger). Damaged and newer rows show their reason and "Download raw file". The store-unavailable reason is a danger notice above the list. `NewChartScreen` per `NewChart.dc.html`, limited to what exists today: "Untitled chart", the steps with Data current, the dropzone "Paste a table or drop a file" accepting CSV, TSV and JSON with "CSV, TSV or JSON data, up to 5 MB and 20,000 rows.", a TextArea "Or paste data" with "Create chart", and "Try a sample". The mock's Source control and XLSX wait for RFC 04.
- Out of scope: thumbnails (6/b), backup and import (6/c).
- Done when: `bun run test -- library-`, `bun run test -- design-rules`, `bun run typecheck`, and after 4/a and 4/b merge `bun run test -- src/library` and `STUDIO_TEST_PORT=6333 bunx playwright test e2e/library.spec.ts --project=studio-desktop` pass (every case left in that spec needs a reload or a 320px layout).

#### Lane d brief

- Goal: the editor's chrome for a chart in a library: the document menu per `DocMenu.dc.html`, the conflict and full-storage notices, the brand link, crash recovery, and samples that start a new chart.
- Interface: existing components keep their props and call lane b's commands.
- Behavior: menu order Name, Duplicate, Download project (meta ".studio.json"), View JSON, a rule, Back to all charts, Delete chart (danger). The brand in `TopBar` is a link to `#/`, named "All charts" on phone (`Phone.dc.html`). `EditorNotice`: `save` with `kind: 'full'` shows "This browser is out of space" with the mock's text (the time clause arrives with `unsavedSince` in 6/b) and Download project (primary), Try saving again, Open library; `conflict` shows "This chart was changed in another tab." with "Load the newer version" and "Keep this tab's version". `RecoveryBoundary` offers "Download saved chart" from the store. `SampleList` rows call `chooseSample`. The import dialog's mode labels become "Start a new chart" and "Replace data · keep this design". Delete `src/drafts.ts`.
- Out of scope: the read-only notice (6/a).
- Done when: `bun run test -- recovery-screen`, `bun run test -- design-rules`, `bun run test -- src/editor/document-menu src/editor/storage-full src/editor/TopBar src/steps/data/grid src/steps/data/import-dialog`, `bun run typecheck` pass.

### Phase 5: one path, and the evaluation runner

Tag: ops-phase-5
Demo: `bun run test -- one-path evaluation migrate-render` passes: no control writes the chart except through an operation, the first evaluation cases pass, and every v1 fixture and sample renders identically after migration. `EditorCommands` no longer has `commit` or `change`.
Depends on: phase 3, phase 4

**Scaffold brief.** Failing tests: `one-path.test.ts`; `evaluation.test.ts` with stub `core/evaluation/run.ts` and one case file; `migrate-render.test.ts`. No other change.

Test cases:
- One path: no file under `src/steps/` or `src/editor/` except `editor/run-operation.ts` dispatches `operationApplied`, `projectCommitted` or `specChanged`, or calls a `commit(` or `change(` from `useEditor()`; no `.tsx` file under `src/steps/` builds a spec with an object spread of `spec`, `chart`, `table`, `map` or `project`; `src/editor/downloads.ts` and `src/steps/publish/` read rows only through `shippedData`; `EditorCommands` has no `commit`, `change`, `editSource` or `prepare` (a type-level test with `expectTypeOf`); every registered operation has a label test (the test lists `operations` keys and checks each name appears in an `operations-*.test.ts` file).
- Evaluation: cases cover at least one operation per area: revenue sample to Lines by `chartType.choose` (pointer `/chartType` is `line`, `/spec/mark` is `line`); a series color by reference; adding then removing a note (project equals the start); a filter then a summary (pointer `/recipe/1/kind`); a refused operation ("There is no Acme series in this chart."); an operation list where the second fails leaves the fixture unchanged; a v1 fixture migrated then renamed; `published.setColumns` then `shippedData` columns. The runner reports the case name and the first differing pointer.
- Render identity: for each v1 fixture and each of the eight samples, `renderStaticSVG(v1.spec)` equals `renderStaticSVG(migrated.spec)` for charts; tables and maps compare specs deep-equal except added annotation ids.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/editor/commands.ts, src/editor/importing.ts, src/editor/state.ts, src/__tests__/one-path.test.ts, src/core/preview-spec.ts | contracts, src/steps/, src/editor/ | src/__tests__/one-path.test.ts, src/__tests__/editor-commands.test.ts, src/__tests__/editor-state.test.ts | codex | merged | sprint/operations-library | one-path test and full unit suite pass; the full gate on port 6335; opus review |
| b | M | src/core/evaluation/run.ts, src/core/evaluation/cases/, src/core/evaluation/fixtures/, README.md, docs/authoring.md, src/__tests__/evaluation.test.ts | contracts, src/core/operations/ | src/__tests__/evaluation.test.ts, src/__tests__/migrate-render.test.ts | codex | merged | sprint/operations-library | evaluation and render tests pass; port 6336 unused |

#### Lane a brief

- Goal: the operation is the only way to change a chart, proven by a test.
- Interface: `EditorCommands` loses `commit`, `change`, `editSource`, `prepare`; `projectCommitted` and `specChanged` leave `EditorAction`; `startDocument` keeps its own action for a new document.
- Behavior: every "One path" case. Any write the test finds that phase 3 missed moves into an operation in the matching area module (list each in your choices). Add the type-level `expectTypeOf` case on `EditorCommands` to `one-path.test.ts` once the four commands are gone (the scaffold leaves it out, since it cannot fail there without breaking typecheck).
- Rewritten tests, named: `editor-commands.test.ts` and `editor-state.test.ts` cases for `commit`, `change`, `editSource` and `prepare` become `apply` cases with the same expectations.
- Done when: `bun run test`, `bun run typecheck`, and the full gate with `STUDIO_TEST_PORT=6335` pass.

#### Lane b brief

- Goal: the evaluation runner and its first cases, and the proof that no file is left behind.
- Interface: `runEvaluationCase(testCase, load: (file) => string): { pass: true } | { pass: false; pointer: string; expected: unknown; actual: unknown } | { pass: false; message: string }`; case and fixture JSON as in Decisions, loaded with `readFileSync` from the test (the runner takes text, so it stays free of `node:fs`).
- Behavior: every "Evaluation" and "Render identity" case. Fixed context: `newId` counts `id-1`, `id-2`, …; `now` is 0. README and docs/authoring.md: operations, named undo, version 2, the Custom chart notice, the published-data sentence, and how to add an operation and an evaluation case.
- Done when: `bun run test -- evaluation`, `bun run test -- migrate-render`, `bun run typecheck` pass.

### Phase 6: a library you can trust (thumbnails, backup, two tabs)

Tag: ops-phase-6
Demo: rows show chart thumbnails; "Back up all" downloads a zip that "Import projects" restores as new charts; the same chart in a second tab opens read-only with "Take over"; a full store shows the StorageFull notice with the time of the first unsaved edit.
Depends on: phase 4

**Scaffold brief.** Implement `charts/library-events.ts` (`announceLibraryChange(id)`, `onLibraryChange(listener): () => void` over `BroadcastChannel('openstudio.library')`, no-ops without it). Add `unsavedSince: number | null` and `access: 'owner' | 'viewer'` to `EditorState` with actions `chartLockLost` and `chartLockGained`, with reducer tests. Stubs: `charts/chart-lock.ts`, `charts/thumbnail.ts`, `charts/backup.ts`, `charts/import-projects.ts`, `editor/useChartLock.ts`, `editor/ReadOnlyNotice.tsx`, `library/BackupStrip.tsx`, `library/ImportProjects.tsx`, `library/ChartThumb.tsx`. Failing tests: `chart-lock.test.ts` (fake `LockManager` and channel), `thumbnail.test.ts`, `backup.test.ts`, `import-projects.test.ts`; browser `src/editor/viewer-mode.browser.test.tsx` and `src/library/locked-chart.browser.test.tsx` (the other tab's lock held by the test page through `navigator.locks`), `src/library/ChartThumb.browser.test.tsx`, `src/library/backup.browser.test.tsx`, storage-full cases in `src/editor/storage-full.browser.test.tsx`; e2e `two-tabs.spec.ts` (desktop and webkit), `backup.spec.ts`, and the library refresh case in `library.spec.ts`; helper stubs `e2e/support/tabs.ts`, `e2e/support/backup.ts`. If phase 5 is still running, this scaffold touches none of its files (`commands.ts`, `importing.ts`, `state.ts` reducer cases other than the two new ones are lane 5/a's; coordinate by landing phase 5 first if `state.ts` conflicts).

Test cases:
- Lock, e2e `two-tabs.spec.ts` (two real tabs sharing Web Locks and BroadcastChannel, on desktop and webkit): the first tab owns a chart, the second is viewer; closing the owner lets the viewer take over at once; "Take over" sends flush, the owner saves its pending edit and releases, and the taker re-opens from the store, so an edit typed 100 ms before take over is there; the old owner becomes viewer and stops autosave.
- Lock, browser (`src/library/locked-chart.browser.test.tsx`, lock held by the test page): renaming or deleting from the library a chart another tab owns is refused with "This chart is open in another tab. Close it there first."
- Viewer mode, browser (`src/editor/viewer-mode.browser.test.tsx`, lock held by the test page): the inspector, Data body and canvas toolbar are `inert`; Cmd/Ctrl+Z does nothing; the notice "This chart is open in another tab." offers "Take over" as the primary.
- Library refresh, e2e `library.spec.ts` (two real tabs over BroadcastChannel): a save in one tab updates the edited time and title in another tab's open library.
- Thumbnail: a chart gives SVG text under 16 KB without its title text; a table gives null; a spec that throws gives null and logs; the row shows `<img alt="">` or the type drawing (browser, `src/library/ChartThumb.browser.test.tsx`).
- Backup: one `<slug>-<id8>.studio.json` per ok chart, `<slug>-<id8>.raw.json` per damaged or newer chart, no deleted charts; unique names; ASCII slugs of at most 60 characters.
- Zip safety (critique): entries are filtered before inflating with `unzipSync`'s `filter` on the declared `originalSize` (over 20 MB refused) and the running total is capped at 100 MB; entry names with `../`, a leading `/`, backslashes, directory entries, `__MACOSX/` and `._` files are skipped or reported, never used as ids; an all-non-ASCII title gives the slug `chart`; raw file download writes the stored string as UTF-8 with no newline conversion.
- Import: three `.studio.json` files create three charts (version 1 files upgraded); a backup zip restores every entry as a new chart; a malformed file is reported by name and the rest import; over 100 MB, over 500 files or an entry over 20 MB is refused with the limit; a plain OpenChart spec imports with a derived `chartType`; existing ids are never overwritten. In the library (browser, `src/library/backup.browser.test.tsx`, files through `userEvent.upload`): the notice reads "Imported 3 charts." or "Imported 2 charts. 1 could not be read: name (reason)".
- Backup round trip, e2e `backup.spec.ts` (a real zip download, then that file uploaded): "Back up all" downloads a zip that "Import projects" restores as new charts.
- Storage full, browser (`src/editor/storage-full.browser.test.tsx`): the notice names the time of the first unsaved edit; "Open library" goes to the library.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/charts/chart-lock.ts, src/editor/useChartLock.ts, src/editor/ReadOnlyNotice.tsx, src/editor/EditorProvider.tsx, src/editor/effects.ts, src/editor/Shell.tsx, src/charts/library-actions.ts, e2e/support/tabs.ts, src/editor/viewer-mode.browser.test.tsx, src/library/locked-chart.browser.test.tsx | contracts, src/charts/library-events.ts | src/__tests__/chart-lock.test.ts, e2e/two-tabs.spec.ts | codex | merged | foreman/ops-6a | lock unit and browser tests; two-tabs.spec on port 6337 (desktop and webkit); opus review |
| b | S | src/charts/thumbnail.ts, src/charts/chart-session.ts, src/editor/state.ts, src/editor/overlayReducers.ts, src/__tests__/editor-state.test.ts, src/library/ChartThumb.tsx, src/library/ChartRow.tsx, src/editor/EditorNotice.tsx, src/library/ChartThumb.browser.test.tsx, src/editor/storage-full.browser.test.tsx | contracts, plans/design/mocks/StorageFull.dc.html | src/__tests__/thumbnail.test.ts, src/__tests__/chart-session.test.ts, src/library/LibraryScreen.browser.test.tsx | codex | merged | foreman/ops-6b | thumbnail and session tests; thumbnail, storage-full and library browser tests; port 6338 unused |
| c | M | src/charts/backup.ts, src/charts/import-projects.ts, src/library/BackupStrip.tsx, src/library/ImportProjects.tsx, src/library/LibraryScreen.tsx, src/library/useLibraryCharts.ts, e2e/support/backup.ts, e2e/support/library.ts, src/library/backup.browser.test.tsx | contracts, src/charts/library-events.ts, plans/design/mocks/Library.dc.html | src/__tests__/backup.test.ts, src/__tests__/import-projects.test.ts, e2e/backup.spec.ts, e2e/library.spec.ts | codex | merged | foreman/ops-6c | backup and import unit and browser tests; backup.spec and the library refresh case on port 6339; opus review |

#### Lane a brief

- Goal: one tab owns a chart; others view it until they take over, with no lost edit.
- Interface: `claimChart(id, deps: { locks: LockManager; channel: BroadcastChannel }): ChartClaim` with `{ role; takeOver(): Promise<void>; onLost(listener): () => void; onFlushRequest(listener: () => Promise<void>): () => void; release(): void }`; `isChartOwnedElsewhere(id, locks): Promise<boolean>`; `useChartLock(chartId, session, dispatch)`.
- Behavior: every "Lock" and "Viewer mode" case. `locks.request('openstudio.chart.<id>', { ifAvailable: true }, hold)`; null means viewer. Take over: post `{ type: 'flush', id }`, wait for `{ type: 'flushed', id }` or 1 s, then `request(name, { steal: true }, …)`; the old holder's `AbortError` means ownership lost. Without `navigator.locks` every tab owns and the revision check guards.
- Out of scope: merging edits; showing who has a chart open.
- Done when: `bun run test -- chart-lock`, `bun run test -- editor-state`, `bun run test -- viewer-mode locked-chart`, `bun run typecheck`, `STUDIO_TEST_PORT=6337 bunx playwright test e2e/two-tabs.spec.ts --project=studio-desktop --project=studio-webkit` pass (two real tabs).

#### Lane b brief

- Goal: generated thumbnails on save, and the full StorageFull notice.
- Interface: `thumbnailFor(spec: SupportedSpec): string | null`; `createChartSession` uses its `thumbnail` dep; `ChartThumb({ meta })`.
- Behavior: every "Thumbnail" and "Storage full" case. Strip `chrome`, annotations and animation, render at 128 by 80 with `precision: 1`; null for tables, over 16 KB, or a thrown render (logged with the spec kind). Render only when a save will write. `EditorNotice` formats `unsavedSince` as `HH:MM` in the browser's locale.
- Done when: `bun run test -- thumbnail`, `bun run test -- chart-session`, `bun run test -- ChartThumb storage-full src/library/LibraryScreen`, `bun run typecheck` pass.

#### Lane c brief

- Goal: "Back up all" and "Import projects" on the library, and the library refreshing across tabs.
- Interface: `backupZip(records: ChartRecord[]): Uint8Array`; `backupName(now)` ("openstudio-backup-YYYY-MM-DD.zip"); `importProjectFiles(store, files: { name; bytes }[], now): Promise<{ created: ChartMeta[]; failed: { name; reason }[] }>`.
- Behavior: every "Backup", "Import" and "Library refresh" case. `BackupStrip` enables both buttons; Import accepts `.json`, `.studio.json` and `.zip`, several at once; the notice reads "Imported 3 charts." or "Imported 2 charts. 1 could not be read: name (reason)". README and docs/authoring.md: the library, IndexedDB, the persistence request, backup, the two-tab rule, the close-mid-save caveat.
- Done when: `bun run test -- backup`, `bun run test -- import-projects`, `bun run typecheck`, `STUDIO_TEST_PORT=6339 bunx playwright test e2e/backup.spec.ts e2e/library.spec.ts --project=studio-desktop` pass (the real zip round trip, the two-tab refresh, and phase 4's reload and 320px cases, the only cases those specs hold).

## Log

- 2026-11-28: plan written against `sprint/editor-shell` at cd70c7e (tag `final`). Scope changed from RFC 03 and 04 to RFC 20 and 03 before any work (roadmap order); `sprint-library-data.md` replaced by this file. Not critiqued yet; no scaffold.
- 2026-11-28: plan critique (sonnet) triaged. Accepted: (1) authoring.test.ts used the history functions 1/c removes, so those cases move to document.test.ts in the scaffold; (2) 1/b needed `stepsFromPreparation` from a stub, so the scaffold implements legacy.ts; (3) project-format.spec.ts needs phase 2's wiring, so it moves to a phase 2 scaffold branch; (4) added format cases for missing writtenBy, bad version values, non-object reserved fields and annotation id collisions, plus chart-type coverage; (5) zip safety cases added to phase 6. Rejected: splitting 1/c, because its editor wiring needs its engine to test against and the file count is mostly one-line call-site edits; BOM handling in project files, because today's parseProject has none and RFC 20 does not ask for it.
- 2026-11-28: baseline gate on fc6e634 green: 297 e2e passed, 151 skipped, e2e 6.4 min; full gate about 7 min.
- 2026-11-28: phase 1 scaffold 3dab7df (opus agent). Unit: 7 new files fail on stubs (recipe-run, project-format, migrate-v1, operations-apply, history, operations-layout, operations-document); core-boundary, chart-type, recipe-legacy pass. Existing e2e green on desktop. dist JS 2,067,586 bytes. Phase 2 spec on `sprint/operations-library-p2-scaffold` at 2f95af2. Accepted choices: core-boundary allows `package.json` for APP_VERSION and matches banned tokens as code; v1 fixtures are raw `serializeProject` output, excluded from biome; `src/__tests__/v1-fixtures.ts` loads them; NamedHistory is `{ past, present, future }` of `{ project, label }`; inputs `layout.setMotion { choice }`, `layout.setWatermark { watermark }`, `document.rename { title }`; labels "Set motion to fluid", "Set motion to standard"; setMotion on a table refuses "Motion applies to charts. Choose a chart type first."; unsupported version message `This Studio project version is not supported: <value>.`; reserved field messages `The project's "<field>" field must be an object.` / `must be a list of objects.`; `runOperation(deps, call, report)`; `startDocument` deps `{ commit, resetDocumentState, navigate }`. Open for 2/a: the history case moved into document.test.ts still calls `prepareProject` with a Preparation; 2/a may update that call mechanically.
- 2026-11-28: scaffold test error found by 1/b: the donut case in project-format.test.ts kept the line fixture's `sourceKey: 'id'`, which today's v1 checks reject. 1/b removes the stale source keys from that one case.
- 2026-11-28: 1/a merged (opus review: sound). Accepted: summary names from the full source; missing-field checks stay in prepareProject.
- 2026-11-28: switched to the deliver profile at the user's request, after 1/a merged with its review.
- 2026-11-28: 1/c q3: a run that throws a plain Error (today's wrapped spec functions refuse that way, in sentences) gives `refused` with its message; the failure result gains optional `cause` (contract change in types.ts, owned by 1/c) and `runOperation` logs the cause with `console.error` before reporting the message.
- 2026-11-28: 1/b review (Codex) triaged, all rejected: (1) numeric table column widths pass validation and crash layout: an engine validation gap today's reader shares, belongs with RFC 21; (2) `preparation.summary: false` migrates to an empty recipe: today's v1 reader accepts it the same way and the brief reuses that reader; (3) duplicate saved annotation ids are kept: files with them open today, and refusing them is a new rule nobody specified; revisit when 3/e makes references by id; (4) field metadata refusal loses the engine's path: today's message, unchanged. Orchestrator refactor before review: `fields.ts` (shape checks) and `annotation-ids.ts` split out of version.ts and migrate-v1.ts. 1/b merged.
- 2026-11-28: 1/c sent back once (it had moved phone Undo/Redo into the sheet handle; today's placement is the canvas toolbar at every width, kept; shared buttons moved to `editor/HistoryButtons.tsx`). The plan's "PhoneSheet's text Undo" was a wrong premise and is corrected. Accepted choices: a plain Error from parse or run is `refused` with `cause` (non-enumerable, so result equality ignores it); `runOperation` logs the cause; an empty `applyOperations` list returns the project with the given label or ''; `readRef` checks object references in define.ts (3/e should move that check into chart-ref.ts beside `parseRef`). Review (Codex) triaged, both rejected: phone sheet text Undo (wrong premise, above); readRef string forms wait for 3/e's parseRef by decision. 1/c merged.
- 2026-11-28: phase 1 gate: lint, typecheck, unit 431/431 green (e2e result recorded at tag). Phase 1 boundary review (Codex) triaged, all five accepted and routed: (1) real bug at fc6e634 too: a count-summarized table, renamed, copies "Row count" into `sourceColumns` and the saved project no longer reads back ("The project field metadata is invalid."), so today's draft is unrecoverable after reload; fixed before the tag as a phase 1 boundary fix (`updateSpec` keeps only source-row columns; `update-spec.test.ts`); (2) soft delete could be undone by a stale save: delete/restore advance the revision, put never clears `deletedAt`, overwrite checks a live revision (phase 4 contract and cases); (3) `startDocument` becomes async and JSON projects always start a new chart (4/b, 4/d); (4) the v1 adapters cannot be the v2 Data editor contract: new `recipe/data-steps.ts` preserving ids and `columns` steps (2/a, 3/a); (5) filter plus summary as one undo step: `applyAll` in the phase 3 scaffold.
- 2026-11-28: phase 1 gate green on 4e1e363 (lint, typecheck, unit 433/433, e2e 317 passed, 151 skipped). Boundary fixes also covered a flaky WebKit history tooltip test: focus moves scroll the phone-width page and React Aria closes tooltips on scroll, so the helper now retries with toPass. Tagged ops-phase-1, since phase-1 to phase-4 belong to an earlier sprint; later phases use ops-phase-N.
- 2026-11-28: 2/a q1: allowed wrapping the `prepareProject` calls in recipe-run.test.ts and update-spec.test.ts with `stepsFromPreparation` (no assertion changes), and the malformed-step authoring case expecting the v2 reader's `recipe` message instead of `summary`. Owns widened.
- 2026-11-28: 2/a q2: OpenChart's `computeScales` mutates the chart spec it is given (adds `scale.zero: false`), so a migrated v1 project changed after Preview rendered it; five locked project-format cases caught it. Not reproduced on the reference patterns through `compileChart`, so it depends on the encoding. Allowed: Preview hands the renderer its own copy on mount and update. Engine bug to report upstream to OpenChart. Preview.tsx added to 2/a's Owns.
- 2026-11-28: OpenChart input-spec mutation filed upstream as tryopendata/openchart#140. 2/a q3: allowed one e2e/data.spec.ts regression case for two Data step defects with Columns-owned steps (filter over a summary output reads All rows; Restore claims all rows while Columns steps run); kept the 20 MB write guard.
- 2026-11-28: 2/a lane review (Codex) triaged, all five accepted and sent back: count step refused when field equals a groupby field; Restore left a second Data filter active; filter choices stale after a draft summary change; an unchanged migrated summary recorded an undo step through key order; project.ts split (recipe-to-spec rebuild into core/prepare-spec.ts). Owns widened for the split and the data-steps cases.
- 2026-11-28: user asked for the suite to follow ce:writing-tests (integration by default, e2e minimal). Added phase 7 (tests on the trophy) between phases 2 and 3: Vitest browser mode harness, a keep list for e2e, four migration lanes. Phases 3 and 4 now depend on phase 7. When phase 7 tags, rewrite phases 3 to 6's e2e test lists and Done-when commands to browser integration tests, keeping e2e only for reload, second-tab, download/upload and viewport-layout cases (library persistence across reload, two tabs, backup download).
- 2026-11-28: 2/a gate on the lane branch: lint, typecheck, unit, e2e 375 passed and 2 WebKit failures from innerText's trailing newline in the refusal helper (fixed, project-format 56/56 on all profiles). Merged; phase 2 has one lane, so its gate is the lane's. Tagged ops-phase-2.
- 2026-11-28: phase 7 scaffold (Codex) merged as 5d2c85a: gate green, unit 456 (core and app projects), e2e 280 passed and 104 skipped in 6.1 min (was about 8). CI installs browsers before the unit run, since the app project needs Chromium.
- 2026-11-28: phase 7 lane reviews (Codex, migration-focused prompt). 7/b: six lost-coverage findings accepted (phone-width Proceed/Back and Publish; chart SVG identity across steps; autosave reopened; resize transition for the Publish count; full CSV; obsolete-button check with the menu closed). 7/a: six accepted; the Select touch case returns to e2e as a WebKit/touch quirk and joins the keep list. 7/b also reported a product bug (Undo after a draw failure leaves the chart error showing), fixed after the phase lands. Lane runs saw intermittent browser-startup failures: four worktrees share node_modules/.vite through the node_modules symlink; fix at landing with a per-checkout Vite cacheDir.
- 2026-11-28: 7/d review: five accepted (map join phrase check, four annotation edits in one document, all data labels hidden, digit grouping, explicit aria-pressed false).
- 2026-11-28: 7/c review: six accepted (file chooser through userEvent.upload, a real JSON and reopen round trip, table resize effect, 390px table search, complete row lists, complete CSV text).
- 2026-11-28: 7/a added one test.skip project filter for the restored Select tap case (studio-phone and studio-webkit), the pattern specimen.spec already uses; accepted as within the suppression rule's viewport exception.
- 2026-11-28: 7/c merged after review fixes. Phases 3–6 test lists and Done-when commands rewritten to browser integration tests; e2e kept only for real reload, two tabs, real download plus upload, and the 320px layout. The phase 4 scaffold now owns the renderStudio IndexedDB reset and chart seeding. The brand-link case moved from 4/c to 4/d. Added .claude/rules/testing.md and AGENTS.md (bb6e04c). Landing-branch gate green twice: 646 vitest, e2e 48 passed and 12 skipped in 1.7 min.
- 2026-11-28: phase 3 scaffold merged (f2e7f46). `applyAll` uses core `applyOperations`: one undo step labeled with the given label or the first call's, and a refused batch shows its notice and changes nothing. 154 failing cases across the 16 new test files, all because the operation or the component isn't written yet. Open for 3/b: today the gallery uses draft composition roles, and suggestions depend on a question and roles held outside the project. If `{ type }` and `{ id }` can't reproduce today's result, 3/b may widen those inputs (it owns `src/core/operations/chart-type.ts`) and says so in its choices report. For 3/f: the table CSV expectation in `publish.browser.test.tsx` includes `flows`, which isn't a chart column, so it changes when export moves to `shippedData`. The `CustomChartNotice` Refine case passes only after 3/b and 3/c have both landed.
- 2026-11-28: 3/c asked for `parseRef` and `formatRef` (its `series:` inputs need them), and 3/d needs `column:` the same way, but both were 3/e stubs. The orchestrator implemented `src/core/chart-ref.ts` on the landing branch, with refusal cases added to `chart-ref.test.ts`, and copied both files into the running lane worktrees. `chart-ref.ts` leaves 3/e's Owns. 3/e only reads it, and still runs `chart-ref` in its Done when.
- 2026-11-28: 3/b and 3/d done. The approved widened inputs are now written into 3/b's Interface (`roles?` and `question?`) and 3/d's (`columnIndex?`). 3/d's Owns adds `refine-table.ts` (split out at 250 lines) and `operations-refine-table-map-regressions.test.ts`. 3/b's lane review flagged `compose()` at 104 lines, which went back for a split. On inputs that the review called undocumented, the plan and JSDoc now document them.
- 2026-11-28: Phase 4 scaffold merged (ba3516c). Its stand-in IndexedDB store is replaced by 4/a, and its temporary open and save effects by 4/b. On the landing branch 217 cases fail, all expected stubs. One run of `bun run test` showed 700 tests and 190 failures, against 918 and 217 on the next; that is being checked. 3/b merged after review fixes. 3/c and 3/d have review follow-ups running.
- 2026-11-28: 3/a's Owns adds `operations-data.test.ts`, approved for regression cases, and a narrow edit to `src/editor/commands.ts` inside `createCommands`. That edit wires `document.replaceSpec` and `applyInDialog` into the JSON and replace-data paths. `commands.ts` stays 4/b's: `validate` refuses a file owned in two phases, so the edit is logged here as an accepted exception, and check-lane's flag on it is expected.
- 2026-11-28: 3/e may remove the read-only `onChange` prop from its one Publish `<Preview>` caller, a file 3/f owns, because `onEdit` becomes optional. 3/f starts after 3/e lands, so it builds on that change.
- 2026-11-28: 3/d merged after review fixes. Its review findings were the open disclosure following a moved duplicate column, and undo labels naming the column by its heading. 3/a's review: 4 findings accepted (replaceSpec metadata that can't reopen, the clear operations and Apply disagreeing, key order in JSON rows counting as a data change, data.ts at 279 lines). The objection to setPreparation is rejected, because that is the approved decision for dependent filter-and-summary edits.
- 2026-11-28: 3/f may change the `window` detector in `core-boundary.test.ts` so property access (`transform.window`, an OpenChart WindowTransform) is allowed and the bare global is still refused, with near-miss cases on both sides.
- 2026-11-28: 3/a's review fixes also touched files that phases 1 and 2 own, all already merged. They add `sameRows` in `core/document.ts`, export `checkSource` from `project-format/parse.ts` so replaceSpec validates the way reopening does, and keep unrepresentable Data steps in `recipe/data-steps.ts`, with its test. These are accepted as an exception, and check-lane's flag on them is expected. The new files `data-recipe.ts` and `data-edits.browser.test.tsx` join 3/a's Owns.
- 2026-11-28: 4/b may edit `src/editor/importing.ts` (owned by 3/a, merged, and later by 5/a) to split new-project parsing from replace-data, keeping validation synchronous. Accepted as an exception. Two contracts were settled for 4/c and 4/d. First, `EditorCommands.importDocument(text, options): boolean | Promise<boolean>`, where false means refused and the command showed its danger notice; 4/d's ImportDialog awaits it, stays open on false, and shows that message. Second, the library notice arrives in `history.state` as `{ message: string, undoChartId?: string }`, with `undoChartId` only when the notice offers Undo for a deleted chart; 4/c reads it.
- 2026-11-28: Ruled out the suspected IndexedDB race between browser test files. Three runs at a pinned commit failed the same 142 tests every time. The earlier changing counts came from merges landing in the checkout while the suite ran.
- 2026-11-28: 3/f dropped `flows` from the stock table's CSV expectation in `publish.browser.test.tsx`. No table spec renders that field, so it is unused source data and stays out of shipped data. Owns widened to that file.
- 2026-11-28: `parseRef` refused `observation:<id>@`, which `formatRef` emits for an observation in the blank series (found by 3/e). Fixed on the landing branch in 9225bcc. 4/a's lane review found five problems (unverified migration after a draft edit, a two-tab race that could restore a deleted draft, purge blocked by a marker-write failure, `put` able to set `deletedAt`, and open failures logged without a cause). All five went back to the lane, with a new `store-regressions.test.ts` for them and for the six fixes from the lane's own review.
- 2026-11-28: Accepted exception: 4/b edits `src/editor/JsonDialog.tsx` (owned by merged 3/a) so View JSON awaits `applyJson` and shows its failure inline. 4/b saves before editor-initiated create, duplicate and delete. Bare Back, hash and brand navigation stay best-effort: edits made after the last successful save can be lost if that save fails during navigation. This is open for the final review.
- 2026-11-28: Filed tryopendata/openchart#141: notes added or dragged on a temporal axis get epoch-ms anchors that `compileChart` drops. Reproduced on openchart main 6bfe074 and on 9.2.2. 3/e works around it in `canvas.edit` by writing ISO dates. Lane reviews: 3/e found four problems (an unknown reference could delete a legacy note, an edit could hide a note while reporting success, a duplicate id on add, and a removal labeled as a move). 3/f found five (identity keys and channels the mark ignores could ship, an ignored encoding value crashed Publish, an inferred axis lost its label column, and patch failures were reported as stale documents). All went back to their lanes.
- 2026-11-28: Accepted exception: 3/e edits `src/core/project.ts` (phase 2, merged) so `newProject` and `parseProject` assign ids to legacy notes that have none, before any reference to them is exposed. `importing.ts` stays untouched because 4/b is editing it.
- 2026-11-28: 4/b lane review: four findings went back to the lane (hidden-tab flush after a failed autosave, Delete blocked by a failed body write, Duplicate copying an undisplayed revision, save failures hidden by a newer edit). The fifth, ImportDialog clearing its input before `importDocument` resolves, belongs to 4/d: its contract must await the result, keep the form on `false` and show the failure inline.
- 2026-11-28: Accepted exception: 4/a changes only the seeding in the locked `bootstrap.test.ts` (tombstones created by `put` then `delete`, as a user's deletion makes them) so `put` can refuse every incoming `deletedAt`. No assertion in that file changes.
- 2026-11-28: 4/a merged (fdec3f4). It added `PurgeOptions { keep }` to `ChartStore.purge` in `src/store/types.ts` (approved in its follow-up) so a failed marker write holds back only the legacy-draft tombstone.
- 2026-11-28: Accepted exception: 4/d changes the locked `recovery-screen.test.ts` expectation from "Download saved draft" to "Download saved chart", which the lane brief specifies now that drafts are gone. No other change to that file.
- 2026-11-28: Accepted exception: 4/d updates the import-mode locator to "Start a new chart" in `e2e/support/data.ts` and one browser test, which used the old label. ImportDialog typechecks only once 4/b's `importDocument` signature lands; 4/d gets 4/b merged into its branch before its final checks.
- 2026-11-28: 4/d decisions. The storage notice's Open library opens the library in a new tab so unsaved edits stay open. Crash recovery gains Open library. Conflict actions render from `saveStatus` so a later notice cannot hide them. The full-storage copy no longer promises that deleting charts frees space or that saving resumes on its own: deleted charts keep their data for 30 days, and only Try saving again retries. That departs from `StorageFull.dc.html`. Accepted exception: 4/d updates the "Start a new document" string in `src/core/operations/data.ts` and its assertion in `operations-data.test.ts`.
- 2026-11-28: Accepted exception: 4/d adds a helper to `src/test/storage.ts`, as a new export only, that holds an IndexedDB write open for the in-flight import and double-press regressions.
- 2026-11-28: Merged the landing branch (with 4/a) into foreman/ops-4b. chart-session passes 14/14 there. The Delete/Undo and Duplicate review fixes are covered through the public commands for now. Their UI browser cases need 4/c's Undo and 4/d's menu items, so they are written on the landing branch once 4/b, 4/c and 4/d have merged, before the phase 4 tag.
- 2026-11-28: 4/d lane review. Three findings went back to the lane: storage-failure actions lost to a transient notice, the RecoveryBoundary duplicating `startDocument`, and a missing `@throws`. The fourth went back in part: the full-storage notice now warns that closing the tab loses unsaved edits, but the free-space instruction stays out. Open for the final review: the ImportDialog reads its refusal from the shared notice slot, so an export finishing at the same moment can replace the error. Fixing it needs `importDocument` to return the refusal message instead of `false`.
- 2026-11-28: The kind of save failure (full, or failed) moves into the editor's save status, owned by 4/b, so a transient command notice can't remove the storage actions or change which one is primary. That goes to 4/b as a follow-up once its current turn ends. 4/d's findings 1 and 4 then follow, after 4/b is merged into its branch.
- 2026-11-28: 4/b removed its provisional Delete/Undo and Duplicate browser cases until 4/c and 4/d land. The versions it wrote are kept in the scratchpad as `navigation-deferred-cases.browser.test.tsx` and get restored on the landing branch before the phase 4 tag.
- 2026-11-28: 4/b merged (0316334). `EditorState.saveFailureKind: 'full' | 'failed' | null` carries the failure kind. On the landing branch, three cases wait on 4/c's library actions and damaged row: two editor-commands library cases and the damaged-chart notice case.
- 2026-11-28: 4/c built its own new-chart import (`src/library/new-chart-import.ts`) next to the editor's `tableProject` in `importing.ts`. The two give a pasted table different titles. After 4/c merges, both move into one core function used by the library and the editor.
- 2026-11-28: 4/c lane review. Three findings went back to the lane: the screen bypassed `useLibraryCharts`, `useLibraryActions` mixed rename state with row actions, and the new-chart cases go to their own `NewChartScreen.browser.test.tsx`. A fourth (pasted CSV whose first cell starts with `{` parsed as JSON) is fixed on the landing branch together with the shared new-chart import. One was rejected: a Studio project dropped on the new-chart screen may be up to 20 MB, which is the project limit. The 5 MB in the dropzone copy applies to CSV, TSV and plain JSON, and the import error says so.
- 2026-11-28: 4/c and 4/d merged (57730db, 9c73970). On the landing branch: the library's and the editor's new-chart import are now one function in `src/core/new-chart.ts` (93237c6), which also fixes pasted CSV with a leading brace and gives malformed pasted JSON a plain message. Pasted tables everywhere are titled "What does your data show?". The phone Publish sheet test reopens the sheet after the sample opens its own chart. 4/b's deferred Delete/Undo and Duplicate browser cases are restored (2c0b524), and each failed with its fix reverted. Full Vitest: 1007 passed, 14 failed, all in 3/e's Annotate stubs.
- 2026-11-28: 3/e merged (83c2494 on the lane). Its follow-up fixed the four lane-review findings (removing an unsaved note id, a transaction that strips a note's type, a new id colliding with a repaired legacy id, and the Undo label for a move then delete) and works around openchart#141 by saving ISO dates for canvas anchors on temporal axes. Legacy note ids are now repaired once in `newProject`, `parseProject` and `updateSpec`, so the canvas and inspector read the saved ids directly. Accepted exception: 3/e removed a dead `onChange` prop in `src/steps/publish/FixPreviewDialog.tsx` (3/f's file) when `Preview` dropped it. The e2e helper `createLibraryChart` now expects the imported table's title "What does your data show?" from the shared new-chart import. Full Vitest: 1030 passed.
- 2026-11-28: Stopped at the user's request after phases 3 and 4 tagged. Full gate on 7e39e52: lint, typecheck, Vitest 1030 passed, Playwright 54 passed and 12 skipped by project filters. The landing branch merged to main without the final review, which still runs over the whole sprint diff after phase 6. The phase 5 scaffold run was stopped before it wrote anything usable; its contract is saved beside this plan, with one change to the plan: the `expectTypeOf` case on `EditorCommands` moves to lane a, because it cannot fail at the scaffold without breaking typecheck. Open for the final review: the ImportDialog refusal can be replaced by a concurrent export notice (`importDocument` should return the message); bare Back, hash or brand navigation flushes are best-effort; notes authored only in a breakpoint override get the generic `refLabel`; recovery keys written by still-open legacy tabs after migration are not picked up.
- 2026-11-28: Phase 5 scaffold merged (1d619b0). Its revenue case chose Lines on a chart that is already a line chart, so it could not fail; 5/b rewrites it to change the type. Accepted exception: 5/a may edit the non-test `src/steps/` and `src/editor/` files the one-path test flags (at the scaffold, `commands.ts` and the read-only spec spreads in `FixPreviewDialog.tsx` and `Suggestions.tsx`), since `validate` refuses those files in a second phase's Owns.
- 2026-11-28: 5/b merged. Eleven evaluation cases across all eight operation areas, including real Lines-to-Bars and Bars-to-Lines changes. Lane review: `/shippedData` read a stored key before the projection (fixed: it is always `shippedData(project)`), a signed-zero case could not fail through the JSON comparison (deleted; saved projects are JSON), and a copied v1 fixture escaped the render check (the rename case now reads `src/__tests__/fixtures/v1/`). 5/b also owns `src/__tests__/evaluation.test.ts` for its loader.
- 2026-11-28: 5/a merged. `EditorCommands` lost `commit`, `change`, `editSource` and `prepare`, and `EditorAction` lost `projectCommitted` and `specChanged`; phase 3 had already moved every live write to an operation, so no new operation was needed. Import replace and View JSON edits apply `data.replaceData` and `document.replaceSpec`; preview specs for Fix preview and Suggestions are built in `src/core/preview-spec.ts`; `RefineTab`, `TableRefine` and `MapRefine` lost an unused `onChange`. Lane review: the size-refusal test now starts from a valid project, and a new browser case in `src/editor/canvas.browser.test.tsx` shows a pin clears when a filter removes its row (it already did). Rejected: making the one-path scan follow aliased action types and project variables, since the types forbid the removed commands and the scan guards ordinary code. Accepted exception: edits to `editor-state-ui.test.ts` setup and `canvas.browser.test.tsx`, outside 5/a's Owns. Full Vitest: 1069 passed.
- 2026-11-28: Phase 5 code review over `ops-phase-4..` (fixes merged as "Merge phase 5 review fixes"). 5/a's `operationApplied` had changed behavior: it armed autosave for an unchanged project, which does nothing because the save effect reruns only on a new present, and it cleared pins on every source edit, which undo and redo did not match. It is back to the phase 4 reducer; pins are kept or dropped by the chart through `onInspect`. A browser case for a pin surviving a cell edit was dropped because nothing in the reducer or a chart remount made it fail (pins come back by key). The evaluation runner now checks case shape (exactly one `expect` form, a non-empty `pointers`) before reading fixtures, its messages name what happened, and each branch has a node test except the changed-input refusal, which no real operation can trigger. `one-path.test.ts` no longer scans for `commit`, `change`, `projectCommitted` or `specChanged`, which the types reject; `docs/authoring.md` points operation tests at `operation-assertions.ts`. Full gate: lint, typecheck, Vitest 1091 passed, Playwright 54 passed and 12 skipped.
- 2026-11-28: Phase 5 merged to main at the user's request, again before the sprint's final review, which still runs over the whole sprint diff after phase 6.
- 2026-11-28: From phase 6 on, delegated work runs on Gemini 4 Neon (high) through foreman 0.4.1 and agy, at the user's request; lane reviews use agy too. A Codex scaffold run was stopped after 4.5 minutes and discarded. The phase 6 scaffold merged (3694f0d). It makes `claimChart` return a promise and adds `ChartClaim.onGained`, because a lock request is asynchronous and a waiting viewer has to hear when it is promoted. Two gaps in the lane table are closed: lane b owns the reducers that set and clear `unsavedSince` (`state.ts`, `overlayReducers.ts` and `editor-state.test.ts`), and announcing a change to other tabs falls to `chart-session.ts` after each successful save (lane b) and `library-actions.ts` after rename, duplicate, delete and restore (lane a).
- 2026-11-28: Gemini's quota ran out about 21 minutes into the phase 6 lanes (reset in about 4.4 hours). At the user's request, Claude Opus agents finished each lane in its worktree, and Opus code-reviewer agents did the lane reviews in place of agy. 6/b merged (07acdc0). Its review found that maps stored a blank thumbnail, because OpenChart drops a small map when its legend fills the frame (filed as tryopendata/openchart#142); maps and tables now get the type drawing. A failed save announcement could hang the save queue; it is now logged instead. Every save deep-copied the spec to render it; the copy stays, because `renderStaticSVG` mutates its input (tryopendata/openchart#140), but charts over 2,000 rows skip the render, measured as where a five-series line passes 16 KB. Known limitation: `unsavedSince` can name an edit that a save for an older snapshot already stored, which errs on the safe side. Accepted exception: 6/b added new cases, and only new cases, to the locked `chart-session.test.ts` and `thumbnail.test.ts`. `unsavedSince` reads `Date.now()` in the reducer, because passing the time from callers would touch files outside the lane.
- 2026-11-28: 6/c merged. Its review found five problems, all fixed. A full store mid-import now reports the charts imported and every file not tried, instead of throwing away the partial result. A dead after-inflate size check was removed: fflate inflates into a buffer of the declared size, so a lying header truncates the entry. Selecting more than 500 files gets its own notice. A zip that names an entry twice reports the repeat instead of silently dropping a chart. The backup and import logic moved to `src/library/useLibraryBackup.ts`, and LibraryScreen is down to 121 lines. A regression case proves an import never overwrites an existing id. Accepted exceptions, approved during the run: README.md and docs/authoring.md (the listed sections), `downloadBytes` in `library-download.ts`, the Import projects assertion in `document-menu.browser.test.tsx`, and the new `useLibraryBackup.ts` and `import-projects-regressions.test.ts`. With 6/b merged, the library refresh e2e passes: 6 of 6 in library.spec and backup.spec on studio-desktop.
- 2026-11-28: 6/a merged. Its review found five problems, all fixed. Leaving a chart now frees the lock only after the last save settles, capped at 1 s, so a promoted viewer reads the saved edit. An edit dropped by a lost lock reports Not saved instead of Saving forever. The viewer write guard now has a test. A failed Take over keeps the viewer queued, and each error is logged once. A comment says plainly that the lock check's microtask yields exist for the test's fake lock manager. The lock state machine moved to `src/charts/chart-lock-state.ts` (accepted exception, with the new `chart-lock-regressions.test.ts`). Open: a viewer can still rename through the document menu, an edit that is never saved and that Take over throws away. Phase 6 tagged ops-phase-6. Full gate: lint, typecheck, Vitest 1149 passed, Playwright 62 passed and 16 skipped by project filters.
- 2026-11-28: The landing branch merged to main as 817307b (lint, typecheck and Vitest 1149 passed on main), and `sprint/operations-library` was deleted after the merge; the tags `ops-phase-1` to `ops-phase-7` keep each phase. The sprint's final review over the whole diff has not run.
- 2026-11-29: Viewer rename fixed (5674526): the document menu's Name field is disabled for viewers and the reducer drops edits while the tab is a viewer. Final review ran as three opus reviewers split by area (core; charts, store and library; editor, ui and e2e), since the diff is about 23,600 lines. All 23 findings held and were fixed in three fix lanes merged to main (core eed235c, charts 7f0e8da, editor aced869): override note ids, v2 refusal tests, the v1 reader moved to project-format, shared input readers, clearer labels; backups split at 500 charts or 100 MB with per-zip import budgets, thumbnails on create, one announcement per import, a meta-only read before autosave (`ChartStore.getMeta`, which RFC 12's server store needs too), a zip that fails mid-read no longer uses budget, announcing never throws; viewer edits refused with a message, unsaved edits saved on leave with a library notice if that fails, dialogs show their own failure reason, the two-tab e2e now fails without the flush, `effects.ts` split. No fix review was run: each fix came with a test watched failing. Gate on main after the merges: lint, typecheck, Vitest 1221, Playwright 62 passed and 16 skipped by project filters. Not pushed.
- 2026-11-29: Structure refactor merged (6f29302, `plans/archive/architecture-refactor-brief.md`): app shell in `src/app/`, `samples/`, `shared/`, editor `state/` and `commands/`, node tests beside their modules, `docs/architecture.md`. Error-handling pass merged (8f3d945, `plans/archive/error-handling-brief.md`): `ProjectFormatError`, `ImportRefusedError` and `Result` in `core/errors.ts`, unexpected operation failures shown as a fixed sentence, one surface per failure, route boundaries with a full-page fallback, the `app/notices.ts` channel replacing the library remount, lost-edit notices held until a library shows them. Its review found eight problems (dropped notices, a dead Open library link on the library route, a live migration warning, raw error text in three places, two unrealistic tests, wrong `@throws` tags, long copy), all fixed. Not covered by a test: the download-project and recovery-download fallbacks and DataGrid's unexpected branch, none reachable from the UI. Gate on main: lint, typecheck, Vitest 1253, Playwright 62 passed and 16 skipped by project filters. Not pushed.
