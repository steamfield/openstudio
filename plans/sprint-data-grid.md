# Plan: data that reads as meant, in a grid you can work in (RFC 04)

Product plan: [04 Data input and grid](04-data-input-and-grid.md). Index of all plans: [README.md](README.md).

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.8/shared/scripts/plan_graph.py
Started: 2026-11-29, landing worktree `/Users/riley/Projects/openstudio/.claude/worktrees/data-grid` cut from main at b41259a (plan written 2026-11-28 against 535292a, re-checked against b41259a by the second critique). Timebox: none. Landing branch: deliver/data-grid (cut from main).
Gate: `bun run lint && bun run typecheck && bun run test && bun run test:e2e` (140 s at b41259a, measured 2026-11-29 in the landing worktree; re-time at the phase 1 scaffold and record it in the Log). Filtered tests: `bun run test -- <file-substring>` and `STUDIO_TEST_PORT=<port> bunx playwright test <spec> --project=studio-desktop -g "<name>"`. Typecheck: `bun run typecheck`.
Runner: plain commands. Each lane has its own `STUDIO_TEST_PORT` (column "Done when"), from 6341 up, so two e2e runs never share a port or a `test-results-<port>` folder. (The RFC 09 plan, `plans/sprint-tables.md`, uses 6361 up.)
Worktree setup: `ln -s /Users/riley/Projects/openstudio/node_modules node_modules`.
Suppressions: biome-ignore, @ts-expect-error, test.fixme
Manifests: bun.lock
Tags: `grid-phase-N`, since this repo already has `phase-1` to `phase-4` from the editor-shell sprint and `ops-phase-1` to `ops-phase-7`.
Regressions: when a lane review's fixes need tests and the lane's test files are read-only, widen that lane's Owns with one new `<area>-regressions` test file and log it, rather than merging the fix untested.
Progress (updated at every landing, here and in RFC 04's row of plans/README.md): phase 1 tagged `grid-phase-1` (spreadsheet values read as meant); phase 2 tagged `grid-phase-2` (columns say how they were read, paste anywhere); phase 3 next.

Reviews, per the user's instruction on 2026-11-29 to keep review light: each lane gets the orchestrator's inline check (check-lane and a read of the diff against its brief), and a code-reviewer lane review only when that check finds a concern; phase 1 gets a phase boundary review before its tag; the run ends with a final review, at most one fix review, and a local merge to main after the user approves. Agents read this file at its absolute path in the landing worktree, `/Users/riley/Projects/openstudio/.claude/worktrees/data-grid/plans/sprint-data-grid.md`.

Rules every lane brief carries:
- Styling, in this order: Tailwind token utilities; then an `@utility` or `@layer components` recipe in `src/styles/app.css`; then `style` only for values known at run time. Every value lives in `src/styles/tokens.css`; `src/styles/design-rules.test.ts` enforces it and must stay green. The grid follows DESIGN.md's data grid rules: cell hairlines in `line`, a `line-strong` rule under the header, numbers in mono and right-aligned, a selected range in `accent-wash`, the active cell with a 2px `accent` edge, column-type icons `text-t`, `hash` and `calendar-blank`.
- Build UI from the primitives in `src/ui/index.ts` (React Aria Components underneath) and read editor state through `useEditor()`. No native `<select>` or file input. No new primitives without a line in your choices report.
- Every change to the project goes through an operation in `src/core/operations/` and the editor's `apply` or `applyInDialog`; `src/editor/commands/one-path.test.ts` fails on any other write. A new control is a new operation, with a label test.
- Tests first: the scaffold has written the contracts, the failing unit and browser integration tests, the few failing e2e cases, and helper stubs (`src/test/` for browser tests, `e2e/support/` for e2e). Make them pass; add cases, do not weaken any. Follow `.claude/rules/testing.md` and `docs/testing.md`; watch each new test fail once and say in the handback what you broke.
- Vitest has two projects, both run by `bun run test`: `core` runs unit tests (`src/**/*.test.ts`) in node with no DOM; `app` runs browser integration tests (`src/**/*.browser.test.tsx`) in headless Chromium, mounting the real app with `renderStudio({ hash?, project?, viewport? })` from `src/test/studio.tsx` and driving it with the returned `userEvent`. Phone behavior uses `viewport: { width: 390, height: 844 }`. Playwright (`e2e/*.spec.ts`) runs against the built app with `STUDIO_TEST_PORT` set, only for a real reload, two tabs, a real file upload or download, deployment wiring, or layout and speed measured on the built app; each new case names its boundary.
- No new suppressions: no `biome-ignore`, `@ts-expect-error`, `test.fixme`, and no `.skip(` beyond the existing per-project `test.skip(info.project.name ...)` filters in Playwright specs.
- JSDoc on every export, with `@throws`. Files under about 250 lines, functions under about 40. No `utils` or `helpers` files; name a module for what it does.
- Must survive, unless a test is named in this plan as rewritten: "Replace data · keep this design" keeps the design; the limits (5 MB import, 20,000 rows, 20 MB project) and their checks on every path (paste, file, XLSX, replace, cell paste, row insert); undo history (100 steps) with a named step for every data change; the identity and aggregation rules (`groupIdentityField`, `summaryField`, the `_rowId` key); a source column is never silently dropped or retyped without a named step; every test passing at b41259a.
- `src/core/` imports nothing from outside `src/core/` except `@opendata-ai/openchart-core`, `@opendata-ai/openchart-engine` and `d3-dsv`, and uses no browser global; `src/core/core-boundary.test.ts` enforces it. The XLSX reader lives outside `src/core/` for that reason.

## Spec

Authors bring real spreadsheets (copied cells, CSV and TSV in any locale, Excel workbooks) and get columns read as the numbers and dates they mean, in a grid they can edit, select, copy and paste like a spreadsheet, with every reshaping step listed in a recipe they can remove or reorder. Users are newsroom chart authors; the source rows they bring are never changed by a recipe step, and only the columns the chart uses ever ship.

In scope (RFC 04 Must have, all of it):
- Paste anywhere: on the new-chart screen a paste creates a chart; on the Data step a paste into a selected cell writes cells, and a paste elsewhere opens the import dialog in replace mode with the text filled in.
- Upload CSV, TSV and XLSX; a workbook with more than one sheet asks which sheet.
- Number detection: thousands separators (`,` `.` space, narrow and non-breaking space, `'`), decimal commas, currency symbols and codes before or after, percent, parenthesized and Unicode-minus negatives.
- Date detection: year, month and year, quarter, and day formats, with an explicit choice when a column fits two readings (day first or month first).
- A grid with virtual scrolling over 20,000 rows by 30 columns, cell editing, range selection, copy and paste with spreadsheets, add and delete rows and columns, and a column menu with read as, format, rename, sort, hide and delete.
- First row as header, swap rows and columns, stack columns into series.
- A multi-condition filter: equals, not equals, greater than, greater or equal, less than, less or equal, is one of, is empty, is not empty, matched all or any.
- A recipe list with remove and reorder, steps managed by Visualize marked as such, and broken steps marked after a replace.
- Project format v2 with migration from v1: already done by RFC 20 (`src/core/project-format/`); this sprint fills the reserved `columns` field and adds step kinds, with no version bump.
- The RFC's error states: a mixed column, ambiguous dates, a multi-sheet workbook, a file over a limit, a broken recipe step after a replace.

Out of scope:
- RFC 04 Should haves, deferred: computed columns and a formula language; CSV URL and Google Sheet import (the mock's "Link" source segment); find and replace; ODS files.
- RFC 04 Won't haves: merging datasets; raising the 20,000 row limit.
- From the mocks, deferred: the Data aside's "Preview" section with "Open in Visualize" (`Data.dc.html`; it needs the thumbnail renderer wired for live specs, a separate piece of work); the source caption that names the origin ("Pasted table, 3 columns and 10 rows" needs an origin field nobody else uses yet; the toolbar keeps today's "N rows, M fields"); "Keep 14.8 in a new column" and the editable raw text on `DataError.dc.html` (the parse error message follows the mock; the repair actions wait).
- Two-digit years, month names in languages other than English, time-of-day formats beyond today's ISO timestamps.
- Number formats for display in the chart (RFC 06 owns axis and label formats); this sprint's formats say how a column's text is read and how the grid shows it.

Assumptions (defaulted; the user can override):
- A value like `1,234` alone reads as one thousand two hundred thirty-four (comma groups thousands); `1.234` alone reads as one point two three four. Any value in the same column that proves the other convention (`1,5`, `1.234,5`, `1.234.567`) switches the whole column. The chosen format is shown in the column header, so a wrong guess is visible and one menu choice away.
- A column reads as a number or a date only when every non-empty value reads; otherwise it is text. A text column gets the mixed-column notice when at least half of its non-empty values read as one format.
- Placeholders `-`, `–`, `—`, `n/a`, `N/A`, `NA`, `..` and `…` count as empty in number and date columns and are stored as null, like an empty cell today.
- Ambiguous dates import as text and keep their text until the author picks a reading, so nothing is guessed silently.
- Dates are stored in the source at the precision they were read, as ISO 8601: `2020`, `2020-03`, `2020-03-04`, and today's full timestamps. A quarter is stored as its first month (`2021-04` for Q2 2021) with the quarter pattern in the column format. Checked: OpenChart 9.2.2 `compileChart` reads `2015` and `2020-01` as temporal and labels the ticks "2015" and "2020, Feb 2020", so no engine change is needed.
- Currency is kept in the column format only; it does not set `FieldMetadata.unit`, since chart formatting is RFC 06's. Percent sets `representation: 'percent'` (values stay 0 to 100, as typed).
- First row as header and swap rows and columns apply to the current source. A later "Replace data" reads the new data fresh (first row as header, not swapped).
- A replace keeps each column's hidden flag and takes the reading format from the new data.
- Excel cells that are numbers or dates keep their Excel type without detection; text cells in a workbook go through the same detection as pasted text. A boolean cell reads as the text `TRUE` or `FALSE`.

Error model:
- Reading never throws per value. `readColumn` returns how a column was read with counts and the rows that did not read; the UI shows that as the mixed-column notice. Whole-table problems throw the typed errors in `src/core/errors.ts`, never a bare `Error`: `ImportRefusedError` for headings, limits, binary input and the XLSX reader failing to load, and `ProjectFormatError` for ragged rows, bad quotes and empty data, matching what `src/core/document.ts:182-198` throws today. A wrapped failure keeps `cause`. Only these reach the author's sentence, because `isRefusal` (`src/editor/commands/importing.ts:30-36`), `isExpectedRefusal` (`src/core/operations/apply.ts:32-40`) and the new-chart screen (`src/library/NewChartScreen.tsx:73-79`) report anything else as a bug with a fixed sentence. They show where the import was started (the import dialog's error line, or the new-chart screen's danger notice), and nothing changes.
- Table errors, exact text: "Give every column a unique, nonempty heading."; "Rename the reserved column heading before importing."; "Add at least one data row below the headings."; "Row 7 has 4 values and the header has 3 columns." (replaces today's "Every row must have the same number of columns as the headings..." to match `DataError.dc.html`; no test asserts the old text); "Check quoted values: ..." (today's, unchanged).
- Limit errors: pasted text and every path through `importDelimited` keep today's sentences, "Choose a document smaller than 5 MB." (`checkImportSize`, `src/core/document.ts:46-49`, which runs first) and "Studio accepts up to 20,000 rows." (asserted exactly, as an `ImportRefusedError`, by `src/core/format-errors.test.ts:31-38`, unchanged). Files get the sized sentence in phase 3, where 3/d owns the file paths (`src/charts/read-data-file.ts`, `src/library/new-chart-import.ts`, `src/steps/data/ImportDialog.tsx`): a CSV, TSV or XLSX file over 5 MB reads "This file is 7.2 MB and has about 48,000 rows. Studio accepts up to 5 MB and 20,000 rows." (bytes from `file.size`, rows counted from line breaks or from the sheet), and a sheet within 5 MB with more than 20,000 rows reads "This sheet has 48,112 rows. Studio accepts up to 20,000 rows.". Both come from `limitMessage` and throw `ImportRefusedError`. A file over 20 MB, and any project file, keeps today's "Choose a project smaller than 20 MB …" sentences (`new-chart-import.ts:49-53`, `ImportDialog.tsx:28`).
- Operations refuse with a sentence through `OperationRefusedError` (RFC 20's model; the editor shows it in the notice row, or the dialog keeps it on its error line). The sentences for each operation are in Contracts.
- A cell edit or paste that does not read in the column's format is refused as a whole, naming the first value: "“8.1*” is not a number in Rate (1,234.5). Correct the value or read Rate as text." A column with no stored `format` (today's strict reading) leaves out the parenthesis: "“8.1*” is not a number in Rate. Correct the value or read Rate as text." `readCell` throws `CellReadError`, which extends `ProjectFormatError` and lives in `src/core/errors.ts`, so an operation that lets it propagate is refused with the sentence and not reported as a bug. Nothing is written.
- A replace sorts each current column the new data lacks (after mapping) into one of three cases, in `replaceSource` (`src/core/project.ts:137-141` refuses all of them today with "Map the replacement fields: …"):
  - used by the chart (`chartColumns(spec)`): still refused, "Map the replacement fields: value." The chart cannot draw without it.
  - used only by recipe steps: the replace succeeds and those steps are broken. The chart keeps its last good data (the prepared rows already in `spec.data`), each step is marked "Broken: Region is missing" in the recipe, and the notice says "The new data has no Region column. 1 recipe step is broken: remap or remove it."
  - used by nothing: dropped from the source with its `columns` entry kept, and the notice says "Note was not in the new data and was removed." (Open decision 5).
  The chart's own field checks (`checkVisualization`, "The X axis needs numeric data...") still refuse as today.
- Notices on success: a successful `OperationResult` carries only `project` and `label` today (`src/core/operations/types.ts:50-58`), so it gains `notice?: string`. `replaceSource` returns the sentence, `data.replaceData` (and `data.setHeaderRow` and `data.transpose`, below) put it there, and the editor shows it with `noticeShown` after `apply` or `applyInDialog` succeeds; `importDocument` (`src/editor/commands/importing.ts:93-110`) passes it on after a replace. The phase 4 scaffold implements this channel in `types.ts`, `apply.ts`, `importing.ts` and `commands.ts`, with node and browser cases. The editor notice is one dismissable slot that the next notice replaces and a reload clears (`src/editor/state/overlayReducers.ts:51-55`), so the notice is said once. The recipe's "Broken: …" marks, derived from `brokenSteps` on every render, are what lasts.
- Broken steps in `prepareSpec` (`src/core/prepare-spec.ts`): before `checkRecipeFields`, `brokenSteps(project.source, recipe)` runs; when any step is broken, `prepareSpec` does not run the recipe and returns the current spec with `spec.data` unchanged (the last good rows), so it never throws for a broken step. Because `parseProject` (`src/core/project.ts:70-79`) reruns preparation on every v2 load through `checkedPreparedSpec` (`src/core/prepare-spec.ts:181`), a saved chart with a broken step reopens with its last good data and the broken marks. Source edits while a step is broken (`data.editSource`, `data.setCells` and the rest, which re-prepare through `prepareProject`) are recorded and leave `spec.data` as it was until the step is remapped or removed; the broken marks stay in the recipe. A step that reads a column the source does have but that is the wrong type is not broken: it refuses as today.
- XLSX: a file that is not a workbook reads "This file is not an Excel workbook. Choose an .xlsx file, or save it as one first."; a workbook with no rows reads "This workbook has no rows to import."; a failed lazy load of the reader reads "The Excel reader could not load. Check the connection and try again." with the cause logged.

Decisions, each with what was checked:
- Readers are hand-written over a fixed list of formats in `src/core/reading/`, with no parsing library. Checked: `src/core/document.ts` already reads numbers and dates with strict regexes (`inferField`, `coerceField`, `validDate`); the RFC's formats are a closed list; a date library (date-fns, dayjs) would guess formats from locale settings the browser has rather than from the column, which is the opposite of "explicit picker when ambiguous".
- Source rows stay typed at import (numbers as numbers, dates as ISO text), and the reading format lives beside them in `project.columns[name]` (RFC 20 reserved that field for "format, hidden, detection": `src/core/project-format/types.ts`). Checked: `prepareRows`, `runRecipe`, `summarizeTransform` and `shippedData` all read typed source values; keeping them typed leaves every identity and aggregation rule in `src/core/recipe/` and `src/core/project.ts` untouched. Field type stays in `sourceFields` (`FieldMetadata.type`), so nothing that reads it changes.
- Retyping a column, first row as header and swap rows and columns are named operations on the source, not recipe steps. Checked: chart encodings and recipe steps name columns (`checkRecipeFields` and `checkVisualization` in `src/core/prepare-spec.ts`); a header-row or transpose step would rename every column after it, so every later reference would break on a replace. They are undoable like every operation. Stack, filter and sort are recipe steps, because they keep column names stable and must survive a replace.
- Header row and transpose state is a new optional top-level key `sourceReading: { headerRow: boolean; transposed: boolean }`, absent meaning `{ headerRow: true, transposed: false }`. Checked: `parseEnvelope` keeps unknown top-level keys verbatim (RFC 20's 2.x rule, `src/core/project-format/parse.ts`), so an older 2.x build round-trips it; RFC 20 reserved `columns` for per-column data only.
- New recipe step kinds (`sort`, `stack`) and the wider filter extend `RecipeStep` and `isRecipeStep` in `src/core/project-format/parse.ts`. Checked: `isRecipeStep` accepts only filter (`op: 'equals'`, `match: 'all'`) and summarize today, so a file with new steps opened in a build from before this sprint is refused with the recipe message rather than the newer-version message. Accepted: RFC 20 settled "no version bump" for v2, and the library keeps the raw file for any chart it cannot open.
- Hidden columns are dropped in `prepareSpec` after `runRecipe` (`src/core/prepare-spec.ts:167`), so a filter or sort on a hidden column still works, and they never reach `spec.data` or the shipped rows; they stay in the source. Checked: `prepareRows` in `src/core/project.ts:48` is a v1 helper with no caller outside tests, so it is not the place; `shippedData` (`src/core/shipped-data.ts:226`) projects `spec.data` for shipped columns and lists every other prepared or source column in `withheld`, so a hidden column is correctly named in Publish's "stays in this project" clause with no change there. Hiding a column the chart reads is refused.
- Grid: React Aria Components `Table` inside `Virtualizer` with `TableLayout`, all from the installed `react-aria-components` 1.22.1, with no new dependency. Range selection is a pure module and copy and paste are TSV through d3-dsv on native `copy` and `paste` events. Checked: RAC 1.22.1 exports `Table`, `Column`, `Row`, `Cell`, `ColumnResizer`, `Virtualizer` and `TableLayout`; DESIGN.md requires components "built on one headless library so keyboard and touch behavior is never hand-rolled", and `src/ui/` is built on RAC. The alternatives checked on npm: Glide Data Grid 6.0.3 declares React up to 18 and has shipped only alphas since 2025; AG Grid Community 36.3.0 keeps range selection and clipboard in Enterprise; TanStack Table 9.3.1 is headless with no selection or clipboard, so it adds nothing over RAC; react-datasheet-grid 4.11.6 has one maintainer; RevoGrid 4.32.1 (MIT, weekly releases) has range selection, Excel copy and paste and virtual scroll in its free core, but it is a Stencil web component with its own focus, keyboard and styling system. RevoGrid is the fallback in Open decisions, and the phase 3 scaffold measures RAC at 20,000 by 30 before any lane starts.
- XLSX: `read-excel-file` 9.3.17 (MIT, released 2026-11-13; depends on `fflate` ^0.8.3, already installed at 0.8.3, plus `saxen`, `worker-f` and `unzipper-esm`; 2.5 MB unpacked), loaded with a dynamic `import()` from `src/charts/xlsx.ts` so it is a separate chunk. Checked: SheetJS's `xlsx` on npm is frozen at 0.18.5 (2022) with two published advisories (prototype pollution CVE-2023-30533, ReDoS CVE-2024-22363), and newer SheetJS builds ship only from the SheetJS CDN, which dependabot and `bun audit` cannot track; `@e965/xlsx` 0.20.3 is a third-party repackaging last updated in 2024; `exceljs` 4.4.0 (MIT) is from 2023, 21 MB unpacked, with Node stream dependencies. read-excel-file reads `.xlsx` only, which is the RFC's ask (ODS is a Should). Newer 9.3.18 to 9.3.20 shipped on 2026-11-19, under two weeks ago, so 9.3.17 is the pin.
- Operations names: source changes use the `data.` area (`data.setCells`, `data.renameColumn`), recipe changes the `recipe.` area (`recipe.setFilter`, `recipe.stack`). Each group gets its own module under `src/core/operations/` registered in `AREA_OPERATIONS` (`registry.ts`) by a scaffold, because `data.ts` is at 232 lines and lanes never edit the registry. Today's `data.setFilter`, `data.clearFilter`, `data.setSummary`, `data.clearSummary`, `data.setPreparation` and `data.editSource` stay registered (evaluation cases and the summarize control use them); the new filter control calls `recipe.setFilter`.
- Cells: each cell is a `gridcell` named "<column>, row <n>" whose text is the value as written in the column's format; Enter, F2, double click or typing opens a textbox with the same name, and Enter commits. Today every cell is a textbox (`DraftTextField` in `src/steps/data/DataGrid.tsx`), and about 40 assertions in 9 files use `getByRole('textbox', { name: '<column>, row <n>' })` with `fill` or `toHaveValue`, so they break. The phase 3 scaffold rewrites them through shared helpers `cell(scope, column, row)`, `editCell(scope, column, row, text)` and `expectCell(scope, column, row, text)` in `src/test/grid.ts` and `e2e/support/grid.ts`, with the same values asserted: `e2e/studio.spec.ts` (lines 88 to 94, 183, 223), `e2e/library.spec.ts` (25 to 28), `src/steps/data/grid.browser.test.tsx`, `data-operations.browser.test.tsx`, `authoring.browser.test.tsx`, `import-dialog.browser.test.tsx`, `src/library/NewChartScreen.browser.test.tsx`, `src/steps/publish/publish.browser.test.tsx` and `src/editor/navigation.browser.test.tsx`. The per-column "Type of <column>" select moves into the column menu ("Read as"); the tests that use it are rewritten by the phase 2 scaffold.
- Viewer mode keeps the Data section `inert` (`src/editor/Shell.tsx:48`, asserted by `src/editor/viewer-mode.browser.test.tsx:70`): a viewer cannot select, copy, edit or paste in the grid, and "Take over" is the way in. The grid therefore has no read-only mode. The Data step's paste listener (2/c) checks viewer mode itself, since `inert` does not stop a document-level `paste` event.
- Filter values are stored canonical, not as typed: a number as `String(n)` (`1234.5`), a date as its stored ISO text (`2020-03`), text as written. The filter UI shows and reads them in the column's current format, so changing a column's format later never changes which rows a saved filter keeps.
- Replace keeps the current column's reading when the new values read under it: for each mapped column with a current `format` (or a current `number` or `date` type with none), every new value's text (`cellText` under the new reading) is re-read with `readCell` under the current one; if all read, the column keeps its current type and format, otherwise it takes the new reading. Checked: `replaceSource` takes `imported.fields[from]` as the type (`src/core/project.ts:156-162`) and then refuses a quantitative axis whose column is not a number (164 to 179), so without this a chart from before this sprint with a numeric Year, or an author who chose Number, would be refused on a replace once the year rule reads the new Year as a date.
- Replace keeps the design: `replaceSource` (`src/core/project.ts`) maps by current column name, falling back to `columns[name].importedAs` (the heading as first imported), so a renamed column still matches the same heading in a new file with no remapping.
- The XLSX fixtures for tests are generated at test time by `src/test/xlsx-fixture.ts` (a minimal workbook written with `fflate`'s `zipSync`), so no binary files and no downloads are needed.

Dependency direction (what may import what):

    steps/data/, library/      -> editor, charts, core, ui (docs/architecture.md: steps reach charts through what editor may import)
    charts/xlsx.ts, read-data-file.ts -> read-excel-file (dynamic import only), core/import, core/reading, core/errors; no React
    editor/                    -> core, ui
    core/operations/           -> core/reading, core/import, core/recipe, core/project
    core/import/               -> core/reading, d3-dsv
    core/reading/              -> core/errors only

Risks:
| Risk | Mitigation |
| --- | --- |
| RAC's Table selects rows, not cell ranges, so range selection is partly ours | Selection math is a pure, unit-tested module; RAC keeps focus, arrow keys and virtualization; the phase 3 scaffold spike checks keyboard, touch and speed before any lane starts, and stops for the user's call on RevoGrid if it falls short |
| 20,000 by 30 cells scroll under 50 fps on the throttled phone profile | The spike measures it on studio-phone (4x CPU throttle, `e2e/support/fixtures.ts`) first; lane 3/a keeps the case in its Done when |
| Lenient reading misreads a column silently | The format is always visible in the header ("Number, as 1.234,5"); every reading is one menu choice to change; the fixture suite asserts every column of every fixture |
| Reading year columns as dates ripples through filters, summaries and tests | Dates are stored as `2024`, so `filterPredicate`'s `String(value)` comparison still matches "2024"; the affected tests are named and rewritten mechanically by the phase 1 scaffold; Open decision 3 can turn the rule off |
| The XLSX reader grows the main bundle | Dynamic `import()` from `src/charts/xlsx.ts` only; the phase 3 scaffold records the main and lazy chunk sizes in the Log, and the main chunk must not grow by more than 2 KB |
| read-excel-file's browser entry needs a worker or a Node module under Vite | The phase 1 scaffold builds and runs a one-sheet read in both Vite (`bun run build`) and node before any lane depends on it, and picks the entry (`/browser`, `/universal`) that works in both |
| Older builds refuse files with the new step kinds | Accepted (see Decisions); the library's damaged row keeps the raw file |
| RFC 09 (`plans/sprint-tables.md`) also owns `src/core/document.ts` | Do not run both sprints at once; the second to start cuts from main after the first merges |
| A replace with broken steps leaves the chart on stale data unnoticed | The one-time notice names the missing columns and the count of broken steps; the recipe marks each one, recomputed from `brokenSteps`, until it is remapped or removed, including after a reload |

Open decisions (Decided 2026-11-29: all five take the default below. Conventional UX and the existing component system decided 1, 3 and 5; 2 keeps the dependency on npm; 4 needs no downloads or license checks):
1. Grid: React Aria Table and Virtualizer with our own range selection (no new dependency, one interaction system, DESIGN.md's rule kept), or RevoGrid 4.32.1 (range selection, clipboard and virtual scroll already built, but a second component system with its own keyboard and styles). Default: React Aria, with RevoGrid only if the phase 3 spike fails on speed or keyboard.
2. XLSX parser: `read-excel-file` 9.3.17 (MIT, npm, active, `.xlsx` only) or SheetJS from its CDN (reads more formats, Apache-2.0 but outside npm and dependabot). Default: read-excel-file.
3. Year columns: a column of whole numbers from 1000 to 2999 with a year-like heading (`year`, `yr`, `fy`, `date`, `period`, `time`, case-insensitive, whole word) reads as "Date, as YYYY", as `Data.dc.html` shows and the RFC lists. The other choice keeps such columns as numbers, as today. Default: read as dates. If the user picks numbers, the phase 1 scaffold skips the test rewrites named for this rule and lane 1/b drops it.
4. Fixture spreadsheets for the "18 of 20 newsroom spreadsheets" criterion: 20 synthesized files shaped like real newsroom exports (written by the scaffold, no licensing question), or 20 real public files the user picks (downloads need the user's approval and a license check each). Default: synthesized now; the user can drop real files into `src/test/fixtures/spreadsheets/` later and add their expected readings.
5. A replace whose new data lacks a column nothing uses (not the chart, not a recipe step): drop it and say so in the notice ("Note was not in the new data and was removed."), or keep refusing with "Map the replacement fields: Note." as today. Default: drop it, since the author already chose to replace the data and the column's `columns` entry is kept if it comes back.

Mock against spec disagreements (the mock wins unless it drops a Must):
- `Data.dc.html`'s recipe help says "Reshaping, filtering or retyping a column adds a step here". Retyping, header row and swap are source operations here (see Decisions), so the help text becomes "Nothing has been changed. Stacking, filtering or sorting adds a step here that you can remove. The source rows are never changed." Retyping still leaves a named undo step.
- `Data.dc.html` has no summarize control; the RFC 20 summary step is a Must kept from today, so "Summarize rows" stays in the recipe section below the list.
- `Data.dc.html`'s source segment "Paste / Upload / Link / Sample" and caption: deferred (Out of scope); "Import data" stays and the toolbar keeps today's count.
- `DataMixed.dc.html` says "9 of 10 values look like numbers"; the RFC says "42 of 60 values look like numbers". Same sentence shape; the mock's copy with real counts.
- `NewChart.dc.html` reads "CSV, TSV, XLSX or JSON data, up to 5 MB and 20,000 rows." and "Copy cells from a spreadsheet and paste them anywhere on this page."; both adopted in phases 2 and 3.
- `DataError.dc.html` shows the ragged-row message plus repair buttons; the message is adopted in phase 1, the repair buttons are deferred.

## Contracts (scaffold commit)

Layout after this sprint. Each phase's scaffold adds its own stubs; "(scaffold N)" marks who writes a file, "(N/x)" the lane that implements it.

    src/
      core/
        reading/types.ts            NumberFormat, DatePattern, ColumnFormat, ColumnReading (scaffold 1)
        reading/numbers.ts          detectNumberFormat, readNumber, numberText; strict plain numbers in scaffold 1 (1/a)
        reading/dates.ts            detectDatePatterns, readDate, dateText; strict ISO in scaffold 1 (1/b)
        reading/detect.ts           readColumn: one column of text to a ColumnReading (1/c)
        reading/cells.ts            readCell and cellText: one value in a column's format, both ways (1/c)
        reading/format-label.ts     formatLabel: "Number, as 1,234.5", "Date, as YYYY", "Text" (2/a)
        reading/alternatives.ts     dateReadings: both readings of an ambiguous column with sample values (2/b)
        import/delimited.ts         delimited text to cells: delimiter sniffing, quote checks (1/c)
        import/table.ts             tableFromCells: cells to ImportedData with readings and limits (1/c)
        import/limits.ts            limitMessage: the size, limit and row-count sentence for files and sheets (scaffold 3)
        import/reading.ts           rereadSource: header row on or off, transposed, through cellText and readColumn (4/d)
        document.ts                 ImportedData gains columns; importDelimited delegates to import/ (1/c)
        project-format/types.ts     ColumnMeta and SourceReading replace Reserved for `columns`; `sourceReading` added (scaffold 1, scaffold 4)
        project-format/column-meta.ts  validates `columns` and `sourceReading` on parse (1/d; 4/d adds sourceReading)
        recipe/types.ts             FilterCondition widened; SortStep, StackStep (scaffold 4)
        recipe/filter.ts (4/a), recipe/stack.ts (4/b), recipe/sort.ts (4/c)
        recipe/labels.ts            stepLabel: "Filtered: year ≥ 2019", "Stacked 5 columns into company / revenue" (scaffold 3 for equality filters and summarize, scaffold 4 widens; implemented)
        recipe/broken.ts            brokenSteps and the step-to-columns lookup: steps whose columns the source lacks (scaffold 3 for equality filters and summarize, scaffold 4 widens; implemented)
        rename-column.ts            renames a column everywhere a project names it (3/c)
        operations/source-cells.ts    data.setCells (3/a)
        operations/source-rows.ts     data.insertRows, data.deleteRows (3/b)
        operations/source-columns.ts  data.addColumn, data.renameColumn, data.deleteColumn, data.setColumnHidden (3/c)
        operations/source-reading.ts  data.setHeaderRow, data.transpose (4/d)
        operations/recipe-filter.ts   recipe.setFilter, recipe.clearFilter (4/a)
        operations/recipe-stack.ts    recipe.stack (4/b)
        operations/recipe-steps.ts    recipe.setSort, recipe.removeStep, recipe.moveStep (4/c)
        operations/data.ts            data.setColumnType gains format and unreadable (scaffold 2); replaceData gains columns (1/d)
        prepare-spec.ts               drops hidden columns after the recipe (3/c); per-kind field checks and broken steps (scaffold 4); stack identity and fields (4/b)
        recipe/data-steps.ts          which steps the Data step edits; equality filters only, summary after the last step (4/a)
      charts/xlsx.ts                the only importer of read-excel-file, by dynamic import (3/d); in charts/ beside import-projects.ts and import-limits.ts, so docs/architecture.md's import rules hold unchanged
      charts/read-data-file.ts      a dropped or chosen file to text or a workbook's sheets (3/d)
      editor/commands/importing.ts  importTable: the import command for an ImportedData, which importDocument's text path also uses (scaffold 3)
      steps/data/
        ColumnHeader.tsx            name, type icon, format summary, three samples, menu trigger (2/a); "Hidden" marker (3/c)
        ColumnMenu.tsx              Read as and format (2/a); rename, hide, delete (3/c); sort (4/c)
        ColumnNotices.tsx           the mixed-column and ambiguous-date notices (2/b)
        DateReadingPicker.tsx       the two readings with the first three parsed values (2/b)
        usePasteData.ts             paste on the Data step outside a cell (2/c)
        DataGrid.tsx                the virtualized grid; wiring of cells, headers, row menu (scaffold 3 skeleton, 3/a)
        grid/types.ts               CellAddress, CellRange, GridColumn, DataGridProps (scaffold 3)
        grid/selection.ts           pure range math (3/a)
        grid/clipboard.ts           range to TSV and TSV to a setCells input (3/a)
        grid/GridCell.tsx           one cell: view, edit, active and selected states (3/a)
        grid/RowMenu.tsx            row header with insert and delete (3/b)
        RenameColumnDialog.tsx (3/c), SheetPicker.tsx (3/d)
        TableBar.tsx                the second deskbar: renders AddColumn, ReadingControls, FilterRows, StackColumns (scaffold 3, scaffold 4)
        AddColumn.tsx (3/c), ReadingControls.tsx (4/d), FilterRows.tsx (4/a), StackColumns.tsx (4/b)
        Recipe.tsx                  the recipe list with remove, reorder and broken marks, and Summarize rows (4/c)
      test/clipboard.ts             dispatches real ClipboardEvent paste and copy with a DataTransfer (scaffold 2)
      test/xlsx-fixture.ts          builds a minimal .xlsx in memory with fflate (scaffold 3)

### Reading (`src/core/reading/types.ts`)

```ts
/** How a column's numbers are written. Detection picks one per column. */
export interface NumberFormat {
  decimal: '.' | ',';
  /** Thousands separator; '' for none. ' ' covers U+0020, U+00A0 and U+202F. */
  group: '' | ',' | '.' | ' ' | "'";
  /** Text before the number as written, such as "$", "€", "USD ". */
  prefix: string;
  /** Text after it, such as "%", " €", " kr". A suffix of "%" means a percent, stored 0 to 100. */
  suffix: string;
  /** "(1,234)" reads as -1234. */
  parensNegative: boolean;
}
/** The fixed list of date formats. ISO covers today's YYYY-MM-DD and timestamps with a zone. */
export type DatePattern =
  | 'YYYY' | 'YYYY-MM' | 'MM/YYYY' | 'MMM YYYY' | 'MMMM YYYY'
  | 'YYYY Qq' | 'Qq YYYY' | 'YYYY-Qq'
  | 'ISO' | 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'DD.MM.YYYY' | 'D MMM YYYY' | 'MMM D, YYYY';
export type ColumnFormat =
  | { type: 'text' }
  | { type: 'number'; number: NumberFormat }
  | { type: 'date'; date: DatePattern };
/** What reading one column found. Rows are 0-based indexes into the data rows. */
export interface ColumnReading {
  format: ColumnFormat;
  /** Non-empty values that read under `format`, and all non-empty values. */
  matched: number;
  total: number;
  /** Rows whose value did not read, at most 20, in row order. Empty unless the column is text. */
  unread: number[];
  /** For a text column: the format at least half its values read under, with its count. */
  nearMiss?: { format: ColumnFormat; matched: number };
  /** Two date readings that fit every value; the column stays text until one is chosen. */
  ambiguous?: [DatePattern, DatePattern];
}
```

`src/core/reading/numbers.ts`: `detectNumberFormat(values: readonly string[]): { format: NumberFormat; matched: number } | null` (the format most values read under; null when none read); `readNumber(text: string, format: NumberFormat): number | null` (null when the text does not read; empty and placeholders are handled by the caller); `numberText(value: number, format: NumberFormat): string` (the grid's display and edit text, `numberText(1234.5, de)` is "1.234,5").

`src/core/reading/dates.ts`: `detectDatePatterns(values: readonly string[], heading: string): { patterns: DatePattern[]; matched: number } | null` (every pattern that reads the most values; two means ambiguous); `readDate(text: string, pattern: DatePattern): string | null` (the ISO text at the pattern's precision); `dateText(iso: string, pattern: DatePattern): string`.

`src/core/reading/detect.ts`: `readColumn(heading: string, values: readonly string[]): ColumnReading`. `src/core/reading/cells.ts`: `readCell(text: string, format: ColumnFormat | undefined, column: string): number | string | null` (`@throws CellReadError` with the sentence from the Error model) and `cellText(value: unknown, format: ColumnFormat | undefined): string`. `export class CellReadError extends ProjectFormatError {}` is added to `src/core/errors.ts` by scaffold 1, implemented. Added by the phase 1 boundary fixes, and the only way later phases pick a column's format or read one value: `columnFormat(type, stored?)` in `cells.ts` (the stored format, else today's strict plain number, ISO date or text, for columns with no `format`); `readValue(text, format)` in `cells.ts` (null for empty or a placeholder, undefined when it does not read; `readCell` is `readValue` plus the throw); `isEmptyValue` in `cells.ts`; `isPercentFormat(format)` in `numbers.ts` (the one percent rule, used by `tableProject`, `replaceSource` and `data.setColumnType`). `Cell` and `ImportedData` live in `src/core/import/types.ts`, re-exported from `document.ts`.

### Import (`src/core/import/`, `src/core/document.ts`)

```ts
/** One cell as an import source hands it over: text from delimited data, typed values from Excel. */
export type Cell = string | number | boolean | Date | null;
/** Today's shape plus how each column was read. `columns` is optional so existing callers still type-check. */
export interface ImportedData {
  rows: DataRow[];
  fields: Record<string, FieldType>;
  key: string;
  columns?: Record<string, ColumnMeta>;
}
/** @throws {ImportRefusedError} or {ProjectFormatError} with a sentence from the Error model when the table cannot be read or is over a limit. */
export function tableFromCells(cells: readonly (readonly Cell[])[], id?: () => string): ImportedData;
/** Delimited text to cells: tab when the first line has an unquoted tab, else semicolon when it has more unquoted semicolons than commas, else comma. @throws on bad quotes. */
export function delimitedCells(text: string): string[][];
/** "This file is 7.2 MB and has about 48,000 rows. Studio accepts up to 5 MB and 20,000 rows." */
export function limitMessage(what: 'file' | 'sheet', bytes: number | null, rows: number): string;
```

`importDelimited(text, id?)` keeps its signature and returns `tableFromCells(delimitedCells(text), id)` after `checkImportSize`. `inferField` and `coerceField` stay for today's callers.

### Column metadata (`src/core/project-format/types.ts`)

```ts
/** RFC 04's per-column data, in `project.columns[name]`. Every key is optional; unknown keys are kept. */
export interface ColumnMeta {
  [key: string]: unknown;
  /** How the column's text is read and shown. Absent: today's strict reading. */
  format?: ColumnFormat;
  /** Kept out of the prepared rows, so out of the chart and of everything published. */
  hidden?: boolean;
  /** The heading as first imported, so a replace matches a renamed column. */
  importedAs?: string;
}
/** Scaffold 4. Absent means { headerRow: true, transposed: false }. */
export interface SourceReading { headerRow: boolean; transposed: boolean }
// StudioProjectV2: columns?: Record<string, ColumnMeta>; sourceReading?: SourceReading;
```

Parse refusals: "The column metadata for “Rate” is invalid." and "The source reading settings are invalid.". A `columns` entry for a column not in the source is kept (a later replace may bring it back). What the import found (counts, unread rows, near misses, ambiguous dates) is not stored: row indexes would go stale after any row insert, delete or cell edit. The notices recompute it with `readColumn` over the column's current values, which in a text column are the strings as written.

### Operations

Every input is parsed by hand with the readers in `src/core/operations/define.ts`; a bad field gives `OperationInputError` naming it. Labels are sentence case with no final period.

| Name | Input | Label | Refusals |
| --- | --- | --- | --- |
| `data.setColumnType` (widened, scaffold 2) | `{ column; type: FieldType; format?: ColumnFormat; unreadable?: 'refuse' \| 'empty' }` | "Read Rate as number" (no format, today's); "Read Rate as number, as 1.234,5"; with `empty`: "Read Rate as number and leave 1 value empty" | today's identity and missing-column refusals; a value that does not read with `refuse`: the cell sentence |
| `data.replaceData` (widened, 1/d) | today's `{ imported; mapping? }`, `imported.columns` optional | "Replace data" | today's |
| `data.setCells` | `{ start: { row: number; column: string }; cells: string[][] }` (row is a source index; cells past the last row add rows, past the last column add columns "Column N") | "Edit Rate, row 6"; "Paste 12 cells"; "Clear 4 cells" (all empty) | the cell sentence; over 20,000 rows: "Studio accepts up to 20,000 rows."; the identity column: "The row identity cannot be edited." |
| `data.insertRows` | `{ at: number; count: number }` (1 to 1000) | "Add a row"; "Add 3 rows" | over 20,000 rows |
| `data.deleteRows` | `{ rows: string[] }` (identity values) | "Delete row 4"; "Delete 3 rows" | all rows: "Keep at least one data row."; an unknown id: "Row … is not in the data." |
| `data.addColumn` | `{ at?: number; name?: string }` | "Add the column “Column 4”" | a duplicate or reserved name: today's heading sentences |
| `data.renameColumn` | `{ column; name }` | "Rename Rate to Unemployment rate" | empty, duplicate, reserved or the identity key: "Give every column a unique, nonempty heading." / "Rename the reserved column heading before importing."; unknown column |
| `data.deleteColumn` | `{ column }` | "Delete the column Note" | used by the chart: "Rate is used by the chart. Choose another field first."; used by a step: "Rate is used by the recipe step “Filtered: Rate ≥ 5”. Remove that step first."; used by a step owned by Columns (RFC 05): "Rate is a value in Columns. Remove it there first."; the last column: "Keep at least one column." |
| `data.setColumnHidden` | `{ column; hidden: boolean }` | "Hide Note from the chart and from readers"; "Show Note" | used by the chart, or by a step owned by Columns (same sentences as delete) |
| `data.setHeaderRow` | `{ on: boolean }` | "Use the first row as the header"; "Read the first row as data" | on with a first row that has empty or repeated values: the heading sentence; a recipe step reads a column the new headings lack: that step's sentence from `data.deleteColumn` |
| `data.transpose` | `{}` | "Swap rows and columns" | over 1,000 rows (they would become columns): "Swapping would make 4,800 columns. Studio swaps tables of up to 1,000 rows."; a first column with empty or repeated values: the heading sentence; a recipe step reads a column the new headings lack: that step's sentence from `data.deleteColumn` |

Both `data.setHeaderRow` and `data.transpose` rename every column, so they cannot keep the chart's fields. When the chart reads a column the new headings lack, the operation keeps the chart type and picks its fields again the way choosing that type in Chart type does (`pickedSpec`, `src/core/chart-type.ts:69`), in the same undo step, with the notice "The chart's fields were chosen again for the new headings." A table chart, which drops missing columns silently today (`src/core/prepare-spec.ts:98`, `124-125`), gets the same rule. A recipe step that reads such a column refuses the operation, since a step cannot be re-picked; the author removes the step first.
| `recipe.setFilter` | `{ id?: string; match: 'all' \| 'any'; conditions: FilterCondition[] }` (1 to 10 conditions) | "Filter rows: year ≥ 2019"; "Filter rows: 3 conditions" | a missing column (today's "The filter field is missing from the source."); a value that does not read in the column's format: the cell sentence |
| `recipe.clearFilter` | `{ id: string }` | "Remove the filter" | unknown id |
| `recipe.stack` | `{ id?: string; columns: string[]; key: string; value: string }` | "Stack 5 columns into company / revenue" | under 2 columns: "Choose at least two columns to stack."; mixed types: "Stack columns of one type. Rate is a number and Note is text."; key or value names taken: the heading sentence |
| `recipe.setSort` | `{ by: { column: string; direction: 'ascending' \| 'descending' }[] }` (empty clears) | "Sort by Rate, largest first"; "Sort by Rate, smallest first"; "Remove the sort" | missing column |
| `recipe.removeStep` | `{ id }` | "Remove the step “Filtered: year ≥ 2019”" | owner `columns`: "This step is managed in Columns." |
| `recipe.moveStep` | `{ id; to: number }` | "Move “Filtered: year ≥ 2019” up" / "down" | out of range; moving a summarize step before a step that reads a column it removes: that step's missing-column sentence |

### Requirements from RFC 05 (added 2026-11-29)

`plans/technical/05-chart-catalog.md` builds its multi-column Values on this plan's stack step. These hold for the lanes named:

- `recipe.stack` (4/b) accepts `owner: 'columns'` when RFC 05's `columns.set` creates the step. A Columns-owned stack always sits after every other non-summary step and before the summary; `recipe.moveStep` (4/c) refuses to move it with "This step is managed in Columns."
- `data.deleteColumn` and `data.setColumnHidden` (3/c) use the Columns sentence in the Operations table for a column a Columns-owned step reads.
- `brokenSteps` (scaffold 4) reports broken Columns-owned steps too, and the replace notice names them: "1 column in Columns is missing: Rate. Choose its values again in Chart type."
- 4/a's `withDataSteps` change keeps refusing a second summary (`parse.ts:53-54` allows one); RFC 05's `columns.sumRepeats` relies on it.

### Recipe steps (`src/core/recipe/types.ts`, scaffold 4)

```ts
export type FilterCondition = { column: string } & (
  | { op: 'equals' | 'notEquals' | 'gt' | 'gte' | 'lt' | 'lte'; value: string }
  | { op: 'oneOf'; values: string[] }
  | { op: 'isEmpty' | 'isNotEmpty' }
);
export interface FilterStep { kind: 'filter'; match: 'all' | 'any'; conditions: FilterCondition[] }
export interface SortStep { kind: 'sort'; by: { column: string; direction: 'ascending' | 'descending' }[] }
/** Fold: each listed column becomes a row with `key` holding its name and `value` its value. */
export interface StackStep { kind: 'stack'; columns: string[]; key: string; value: string }
export type RecipeStep = { id: string; owner: StepOwner } & (FilterStep | SummarizeStep | SortStep | StackStep);
```

Today's `{ column, op: 'equals', value }` and `match: 'all'` are members, so every saved recipe still parses. Comparisons read `value` in the column's format: numbers numerically, dates by ISO text, text with `localeCompare` for order and exact text for equality (today's `String(value ?? '')`). A stack adds the identity field `_studioStack` (JSON of the source row id and the column name), as summarize adds `_studioGroup`.

### Grid (`src/steps/data/grid/types.ts`, scaffold 3)

```ts
/** View indexes: row in the rows shown, column in the visible columns. */
export interface CellAddress { row: number; column: number }
/** Where a selection started and where it ends now; a single cell has anchor equal to focus. */
export interface CellRange { anchor: CellAddress; focus: CellAddress }
export interface GridColumn { key: string; label: string; type: FieldType; format?: ColumnFormat; hidden: boolean }
export interface DataGridProps {
  rows: readonly DataRow[];
  rowKey: string;
  columns: readonly GridColumn[];
  /** One operation per edit, paste, clear, insert or delete; false when refused (the notice shows why). */
  onApply(call: OperationCall): boolean;
}
```

`grid/selection.ts`: `bounds(range): { top; left; bottom; right }`, `moveFocus(range, key, extend: boolean, size: { rows; columns }): CellRange`, `selectAll(size)`, `contains(range, cell)`. `grid/clipboard.ts`: `rangeText(rows, columns, range): string` (TSV of `cellText` values) and `pasteCall(text, at: CellAddress, rows, columns): OperationCall` (a `data.setCells` call).

## Phases

### Phase 1: spreadsheet values read as meant (MVP)

Demo: `bun run dev`, open `http://127.0.0.1:6007/#/new`, and paste this into "Or paste data": a header `Month;Rate;Change;Budget;Year` and rows such as `Mar 2020;4,4 %;(1,2);€1.234,50;2020`. "Create chart" opens the Data step, where the Type selects read Date, Number, Number, Number, Date; Download project shows `"columns": { "Rate": { "format": { "type": "number", "number": { "decimal": ",", "group": "", "prefix": "", "suffix": " %", "parensNegative": false } }, … } }`, and Rate has `representation: "percent"`. Pasting a column with `8.1*` among numbers keeps it text ("Type of Rate" reads Text). `bun run test -- src/core/reading src/core/import` passes, including the 20-file fixture suite. Useful on its own: real spreadsheet exports import correctly typed today, through the existing UI.

Scaffold: 3d445f7eb63517458b627ec1409786b83b984e10
Tag: grid-phase-1

**Scaffold brief (one agent on the landing branch, one commit).**
1. Dependencies, exact: `read-excel-file` 9.3.17 (used from phase 3; added now so `bun.lock` changes once). `bun install` in the main checkout so lane symlinks see it. Check the entry point: write a throwaway one-sheet workbook with `src/test/xlsx-fixture.ts`'s approach, read it in node and in `bun run build` output, record which entry (`read-excel-file/browser` or `/universal`) works in both, and the lazy chunk size, in the Log. Delete the throwaway.
2. Type files, complete, with JSDoc: `core/reading/types.ts`; `ColumnMeta` in `core/project-format/types.ts` (replacing `Reserved` for `columns`); `Cell` and the widened `ImportedData` in `core/document.ts`.
3. Implemented now, so lanes stay independent: `CellReadError` in `src/core/errors.ts`; in `core/reading/numbers.ts` and `dates.ts` the strict subset only (plain numbers as today's `inferField` regex, format `{ decimal: '.', group: '', prefix: '', suffix: '', parensNegative: false }`; ISO dates as today's `validDate`); lanes a and b extend these files.
4. Stubs that throw "not implemented": `core/reading/detect.ts`, `core/reading/cells.ts`, `core/import/delimited.ts`, `core/import/table.ts`, `core/project-format/column-meta.ts`.
5. Fixtures: 20 synthesized spreadsheets in `src/test/fixtures/spreadsheets/` (CSV, TSV and semicolon CSV, shaped like newsroom exports: BLS-style unemployment with `Mar 2020`, a German budget with decimal commas, a UK poll with `£` and `%`, quarterly GDP with `2021 Q1`, election results with thousands commas, a US daily series `03/14/2020`, an ambiguous `03/04/2020` series, a ZIP-code column with leading zeros, footnoted values `8.1*`, `n/a` placeholders, Swiss `1'234.5`, `(1,234)` negatives, and others), with `expected.json` giving every column's expected `ColumnReading` format, matched and total. Assert all 20 (synthesized files have no excuse for misses; the RFC's 18 of 20 is the bar for real files).
6. Rewritten for Open decision 3 (year columns as dates), mechanically: in each named test, year-column values imported from text change from numbers to strings (`2024` to `'2024'`), their field type from `number` to `date`, and nothing else: `src/core/document.test.ts` (the `Year: 2024` case at line 48, and the `place,year,value,upper` table), `src/core/project.test.ts` (the `place,year,...` fixture at line 21 and the replacements at lines 183 and 327), `src/core/operations/data.test.ts` (the `place,period,amount` imports at lines 204 and 239), `src/steps/data/recipe.browser.test.tsx` (REGIONS) and `src/test/data-step.ts` (`SUMMARY_ROWS`, which feeds the summary cases in `recipe.browser.test.tsx` and `src/steps/data/authoring.browser.test.tsx:187`). Run each and record which fail only because of the rule; any other failure is a scaffold bug.
7. Failing tests, from the cases below, at the colocated paths the lane tables name: `src/core/reading/numbers.test.ts`, `src/core/reading/dates.test.ts`, `src/core/reading/columns.test.ts`, `src/core/import/table.test.ts`, `src/core/project-format/column-meta.test.ts`, `src/core/reading/fixtures.test.ts`; browser `src/library/paste-readings.browser.test.tsx`. Vitest filters by path substring, so the Done-when filters below are path prefixes.
8. Lint, typecheck and every test passing at b41259a green except the step 6 and step 7 files; record the scaffold SHA, the gate time and the `dist` JS size in the Log.

Test cases (node unit tests unless marked browser):
- Numbers, one per format: `1234.5`; `1,234.5`; `1,234,567`; `1.234,5`; `1.234.567,89`; `1 234,5` with U+0020, U+00A0 and U+202F; `1'234.5`; `$1,234`; `-$5` and `$-5`; `€1.234,50`; `1.234,50 €`; `USD 12`; `12%` stores 12; `12,5 %` stores 12.5; `(1,234)` stores -1234; `−3.2` (U+2212) stores -3.2; `+3.2`; `1e6` (plain only).
- Number near misses: `1,23` is not grouping (decimal comma, 1.23, only when no value proves comma grouping); `1,2345` does not read under comma grouping; `007` and `02134` stay text (leading zeros); `1.234` alone is 1.234; `1,234` alone is 1234; a column with `1,234` and `1,5` reads decimal comma and `1,234` as 1.234; `$1,234` and `€5` in one column is not one format (text, near miss); `12%` beside `12` reads as text with a near miss; `8.1*` does not read.
- Dates, one per pattern: `2020` (heading "Year"); `2020-03`; `03/2020`; `Mar 2020`; `March 2020`; `2021 Q1`, `Q1 2021`, `2021-Q1` (stored `2021-01`, Q2 stored `2021-04`); ISO `2020-03-04` and a zoned timestamp (today's output); `14/03/2020` (DD/MM); `03/14/2020` (MM/DD); `14.03.2020`; `4 March 2020`, `4 Mar 2020`; `March 4, 2020`; `dateText` gives back the written form for each.
- Date near misses: `2020` under heading "Count" stays a number; `999` and `3000` under "Year" stay numbers; `31/02/2020` does not read; `03/04/2020` and `05/06/2021` alone fit DD/MM and MM/DD, so `ambiguous` is both and the format is text; adding `14/03/2020` settles DD/MM; `Mar 20` (two-digit year) stays text; `Marzo 2020` stays text.
- Columns: placeholders `-`, `–`, `—`, `n/a`, `N/A`, `NA`, `..`, `…` count as empty; all-empty is text with total 0; 9 of 10 readable numbers gives text, `nearMiss` number with matched 9, `unread` [5]; 4 of 10 gives no near miss; more than 20 unread rows keeps the first 20.
- Table: delimiter sniffing (tab, semicolon, comma, a quoted comma in a semicolon file); headings trimmed; duplicate, empty and reserved headings refused with today's sentences; a ragged row refused with "Row 7 has 4 values and the header has 3 columns." (row numbers count the header as row 1); a blank line is skipped; 20,001 rows refused; the identity key is `_rowId`, or `__rowId` when a column is called `_rowId`; typed Excel cells (number, Date, boolean, null) keep their type; a column mixing number cells and text cells is read from their text; `columns[name]` holds `format` and `importedAs` for every column, and nothing else.
- Limits and error types: 20,001 rows is an `ImportRefusedError` reading "Studio accepts up to 20,000 rows." and text over 5 MB one reading "Choose a document smaller than 5 MB.", both through `tableFromCells` and `importDelimited`; a ragged row and bad quotes are `ProjectFormatError`s; binary input is an `ImportRefusedError`; `readCell` on `8.1*` in a number column throws a `CellReadError` that is `instanceof ProjectFormatError`, with the no-format sentence; no path in `src/core/reading/` or `src/core/import/` throws a bare `Error` (assert the class of every refusal case above).
- Column metadata in the project: `tableProject` writes `columns` and percent `representation`; `data.replaceData` with `imported.columns` stores them under the project's column names through the mapping, keeps `hidden`, and without `imported.columns` behaves as today; a project with valid `columns` round-trips byte-equal; `format` with an unknown type, a number format with `decimal: ';'` and `hidden: "yes"` are refused with "The column metadata for “Rate” is invalid."; unknown keys inside an entry are kept; an entry for a column not in the source is kept.
- Fixtures: every column of all 20 files reads as `expected.json` says.
- Browser (`paste-readings.browser.test.tsx`): pasting the Demo table on the new-chart screen and choosing "Create chart" opens Data with the Type selects reading Date, Number, Number, Number, Date and the grid showing the numbers as read; pasting the `8.1*` column keeps "Type of Rate" at Text.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/core/reading/numbers.ts | contracts, src/core/document.ts | src/core/reading/numbers.test.ts | sonnet | merged | deliver/data-grid-1a | `bun run test -- src/core/reading/numbers` and `bun run typecheck` pass; port 6341 unused |
| b | M | src/core/reading/dates.ts, src/core/reading/dates-regressions.test.ts | contracts, src/core/document.ts | src/core/reading/dates.test.ts | sonnet | merged | deliver/data-grid-1b | `bun run test -- src/core/reading/dates` and `bun run typecheck` pass; port 6342 unused |
| c | M | src/core/reading/detect.ts, src/core/reading/cells.ts, src/core/import/delimited.ts, src/core/import/table.ts, src/core/document.ts, src/core/reading/columns.test.ts, src/core/import/table.test.ts | contracts, src/core/reading/numbers.ts, src/core/errors.ts | src/core/reading/columns.test.ts, src/core/import/table.test.ts, src/core/format-errors.test.ts, src/core/document.test.ts | opus | merged | deliver/data-grid-1c | `bun run test -- src/core/reading/columns src/core/import/table` and `bun run typecheck` pass; `STUDIO_TEST_PORT=6343 bunx playwright test e2e/library.spec.ts --project=studio-desktop` passes |
| d | S | src/core/project-format/column-meta.ts, src/core/project-format/fields.ts, src/core/new-chart.ts, src/core/project.ts, src/core/operations/data.ts | contracts, src/core/project-format/parse.ts | src/core/project-format/column-meta.test.ts, src/core/project-format/parse.test.ts | opus | merged | deliver/data-grid-1d | `bun run test -- src/core/project-format` and `bun run typecheck` pass; port 6344 unused |

Order: a, b, c and d start from the scaffold and run in parallel. `src/core/reading/fixtures.test.ts`, `paste-readings.browser.test.tsx` and the step 6 year-column rewrites (`document.test.ts`, `src/core/project.test.ts`, `src/core/operations/data.test.ts`, `recipe.browser.test.tsx`, the summary cases fed by `src/test/data-step.ts`, including `authoring.browser.test.tsx`) pass only once a, b, c and d have all merged; they are the phase gate's check, in no lane's Done when. c's own tests use plain numbers, ISO dates and `8.1*`, which the scaffold's strict readers already handle.

#### Lane a brief

- Goal: `numbers.ts` reads every number format in the Spec and says which format a column uses.
- Interface: `detectNumberFormat`, `readNumber`, `numberText` as in Contracts (Reading); `NumberFormat` from `core/reading/types.ts`.
- Behavior: every "Numbers" and "Number near misses" case. Group separators must fall every three digits from the decimal point; a format with `group: '.'` requires `decimal: ','` and the reverse; the currency list is `$ € £ ¥ ₹` and the codes `USD EUR GBP JPY CHF CAD AUD`, before or after, with or without a space, kept verbatim in `prefix` or `suffix`; a minus may sit before or after the symbol; `numberText` writes the grouping back. Input is a string already trimmed by the caller; placeholders never reach this module.
- Decisions already made: `1,234` alone is comma grouping and `1.234` alone a decimal point (Assumptions); percent is stored 0 to 100; no exponent outside the plain format.
- Out of scope: column-level rules (unread rows, near misses, placeholders: 1/c); dates; any UI; locale data from the browser (`Intl` must not decide a reading).
- Done when: `bun run test -- src/core/reading/numbers` and `bun run typecheck` pass.

#### Lane b brief

- Goal: `dates.ts` reads every date pattern in the Spec, detects which fit a column, and writes dates back in the pattern.
- Interface: `detectDatePatterns`, `readDate`, `dateText` as in Contracts (Reading); `DatePattern` from `core/reading/types.ts`.
- Behavior: every "Dates" and "Date near misses" case. `readDate` returns ISO at the pattern's precision (`2020`, `2020-03`, `2020-03-04`; quarters as their first month; `ISO` returns today's `toISOString()` for timestamps and `YYYY-MM-DD` for days); invalid calendar days do not read; English month names and three-letter abbreviations, any case; separators `/`, `-`, `.` and space only where the pattern has them; `YYYY` is offered only for whole numbers 1000 to 2999 under a year-like heading (Open decision 3: `year`, `yr`, `fy`, `date`, `period`, `time`, whole word, any case). When DD/MM and MM/DD fit equally, return both, day first listed first.
- Decisions already made: two-digit years and other languages stay text; no date library; nothing reads the browser's locale or time zone (all dates are UTC calendar values).
- Out of scope: picking between ambiguous readings (phase 2); column-level rules (1/c); UI.
- Done when: `bun run test -- src/core/reading/dates` and `bun run typecheck` pass.

#### Lane c brief

- Goal: delimited text and Excel-style cells become `ImportedData` with every column read by the rules in the Spec, and `importDelimited` uses that path.
- Interface: `readColumn` (detect.ts), `readCell`, `cellText`, `CellReadError` (cells.ts), `delimitedCells` (delimited.ts), `tableFromCells` (table.ts), all as in Contracts; `importDelimited(text, id?)` keeps its signature.
- Behavior: every "Columns", "Table" and "Limits" case. `readColumn` normalizes placeholders to empty, tries dates first (so `2020` under "Year" is a date), then numbers, and builds `unread` and `nearMiss` from the best candidate; `ambiguous` columns are text. `tableFromCells` keeps every check `importDelimited` has today in the same order (headings, reserved names, empty data, row limit, ragged rows with the new sentence, repeated-headings size check, `checkImportSize` on the result) and writes `columns[name] = { format, importedAs }`. Line endings: `\r\n`, `\n` and `\r` all end a row; a leading BOM is dropped. Binary input (a NUL byte in the first 1 KB) is refused with "This is not text. Choose a CSV, TSV or XLSX file."
- Decisions already made: Assumptions on placeholders, mixed columns and Excel cells; dates stored at read precision; the ragged-row sentence.
- Out of scope: storing the metadata in the project (1/d); the readers' formats (1/a, 1/b: extend nothing in their files); the XLSX reader (3/d); UI.
- Done when: `bun run test -- src/core/reading/columns src/core/import/table`, `bun run typecheck`, and `STUDIO_TEST_PORT=6343 bunx playwright test e2e/library.spec.ts --project=studio-desktop` pass (the paste path on the built app is unchanged).

#### Lane d brief

- Goal: column metadata lives in the project, survives a round trip and a replace, and new charts get it from the import.
- Interface: `checkColumnMeta(value: unknown): void` in `column-meta.ts`, called from `checkProjectExtensions` in `fields.ts` (`@throws` the refusal sentences in Contracts); `tableProject(imported)` writes `columns` and `representation: 'percent'` for percent columns; `replaceSource(project, imported, mapping)` carries `imported.columns` through the mapping; `data.replaceData`'s parser accepts optional `imported.columns`.
- Behavior: every "Column metadata in the project" case. A replace keeps the current `hidden` flag per mapped column, takes `format` from the new data (2/c later keeps the current format when the new values read under it), and keeps `importedAs` from the current project when the column was renamed. `parseProject` on a file without `columns` gives no `columns` key (unchanged files stay byte-equal).
- Decisions already made: currency does not set `unit`; `columns` is keyed by the project's column names; an entry for a column not in the source is kept.
- Out of scope: reading values (1/a to 1/c: the tests build `ImportedData` literally); hidden columns in prepared rows (3/c); `sourceReading` (4/d).
- Done when: `bun run test -- src/core/project-format` and `bun run typecheck` pass; the `replaceData` cases live in `column-meta.test.ts`, because `src/core/operations/data.test.ts` and `src/core/project.test.ts` carry the year-rule rewrites until the gate.

### Phase 2: columns say how they were read, and paste works anywhere

Demo: paste the `DataMixed.dc.html` table; the Rate header reads "Text, 9 of 10 look like numbers", and the notice above the grid reads "Rate is read as text. 9 of 10 values look like numbers. Row 6 holds “8.1*”. A chart cannot use this column for values until it is a number." "Go to row 6" pages to the row and focuses the cell; "Read as number, leave row 6 empty" leaves the undo step "Read Rate as number and leave 1 value empty". A `03/04/2020` column shows "Dates in Day could be read two ways" with "Day first: 3 April 2020, 5 June 2021, 7 August 2022" against "Month first: March 4, 2020, …"; choosing one reads the column. The header button for Year reads "Year column, Date, as YYYY. Open column menu", and its menu offers Read as Number, Text, Date and the format. On the new-chart screen, Cmd/Ctrl+V anywhere creates the chart; on the Data step, a paste with no cell in edit opens "Start with your data" in replace mode with the text filled in.
Depends on: phase 1
Scaffold: a59ea411fee1090e5d28aab5e477de705f9b271c
Tag: grid-phase-2

**Scaffold brief.** `data.setColumnType` gains `format` and `unreadable` (implemented, about 30 lines in `core/operations/data.ts`, because 2/a and 2/b both call it; it re-reads with `cellText` under `columnFormat(type, current)` then `readValue` under the new format, and sets or drops `representation: 'percent'` with `isPercentFormat`), with its cases in `src/core/operations/data.test.ts`. Editor state gains `revealedCell: { row: string; column: string } | null` with actions `dataCellRevealed` and `dataCellRevealHandled` (`src/editor/state/state.ts`, `overlayReducers.ts`), and `DataGrid.tsx` honors it (page to the row, focus the cell), implemented. The import dialog gains `importDraft: string | null` in its open action so a paste can prefill it (`state.ts`, implemented; the dialog reads it in 2/c). Header rendering moves from `DataGrid.tsx` into a `ColumnHeader.tsx` stub that renders today's name and "Type of" select unchanged; `DataStep.tsx` renders `ColumnNotices.tsx` (stub returning null) and calls `usePasteData()` (stub doing nothing). `src/test/clipboard.ts` implemented. Rewritten, failing until 2/c: `grid.browser.test.tsx`'s "an invalid number is announced and keeps both committed values" (lines 40 to 52) expects the no-format cell sentence, "“not a number” is not a number in value. Correct the value or read value as text.", still in the grid's alert (it moves to the notice row in phase 3). The replace-keeps-reading cases go into `src/core/operations/data.test.ts` (failing until 2/c). Rewritten for the column menu, failing until 2/a: the "Type of …" cases in `src/steps/data/grid.browser.test.tsx`, `src/steps/data/data-operations.browser.test.tsx` (the Year ISO case at lines 65 to 74) and `src/editor/storage-full.browser.test.tsx`, and the "Type of value" step in `e2e/studio.spec.ts`, each through a new `readAs(studio, column, type)` helper in `src/test/data-step.ts` and `e2e/support/data.ts`; same assertions otherwise. Failing tests from the cases below.

Test cases (browser integration unless marked):
- Header: each column's button has the name "<column> column, <format label>. Open column menu" and shows the type icon (`text-t`, `hash`, `calendar-blank`), the format label and the first three non-empty values as written; numbers right-aligned in mono.
- Format labels (unit): "Text"; "Number"; "Number, as 1,234.5"; "Number, as 1.234,5"; "Number, as $1,234"; "Number, as 12%"; "Date, as YYYY"; "Date, as Mar 2020"; "Date, as Q1 2021"; "Date, as DD/MM/YYYY"; "Text, 9 of 10 look like numbers".
- Read as: choosing Number on a text column whose values all read in the near-miss format gives one undo step "Read Rate as number, as 1,234.5" and the grid shows numbers; choosing Date on a column that does not read refuses with the cell sentence in the notice row and changes nothing; choosing Text on a number column keeps the values as written in the format ("1.234,5").
- Format: changing a number column's format to decimal comma re-reads from its written text and records "Read Rate as number, as 1.234,5"; changing a date column's pattern re-reads likewise; undo restores the old values and format together.
- Mixed notice: the exact sentence from the Demo with real counts; "Go to row 6" focuses the "Rate, row 6" cell on the page that holds it (start on page 1 with row 26 to prove paging); "Read as number, leave row 6 empty" empties only that row; the notice is gone afterwards and comes back on undo; a fully numeric column shows no notice (assert the notice region's absence after it was present for another column).
- Notices follow the current values, not the import: editing row 6 to `8.1` removes the notice (it was there before the edit); editing row 3 to `x` afterwards brings it back as "8 of 10 values look like numbers. Row 3 holds “x”." and "Go to row 3" focuses that cell.
- Ambiguous dates: both readings with the first three values parsed under each; choosing "Day first" reads the column and the grid shows its dates (the header reading "Date, as DD/MM/YYYY" is asserted in 2/a's `column-header.browser.test.tsx`, which has the real header); undo returns to text with the picker.
- Phone (390 by 844): both notices work and the picker's two options fit without horizontal scroll (2/b's `column-notices.browser.test.tsx`); the header menu works (2/a's `column-header.browser.test.tsx`, which has `formatLabel`, the real `ColumnHeader` and the column menu).
- Paste anywhere: on `#/new`, a paste event on the page body with spreadsheet text creates the chart and opens Data (no click on the text area first); a paste of JSON text on `#/new` behaves like today's JSON import; a paste while typing in the search or title field pastes into that field only; on the Data step, a paste with focus outside a cell editor opens the import dialog in replace mode with the text in "Or paste data" and "Replace data · keep this design" selected; a paste into a cell editor stays in the cell; on a chart open read-only in a second tab (viewer mode, seeded the way `viewer-mode.browser.test.tsx` does), a paste on the Data step opens no dialog and changes nothing.
- Replace keeps the reading (unit, `src/core/operations/data.test.ts`, and browser): a chart whose Year is a number with a quantitative x axis, replaced with text whose Year is `2023`, `2024`, keeps Year a number and is not refused (the year rule alone would read it as a date and hit "The Year axis needs numeric data"); a decimal-comma Rate column replaced with `1,5`, `2,25` keeps the decimal-comma format; a number column replaced with values that do not read as numbers takes the new reading (and is refused only if the chart needs a number, as today).
- Cell edits in format: typing `1.234,5` into a decimal-comma column stores 1234.5 and shows "1.234,5"; typing `abc` refuses with "“abc” is not a number in Rate (1.234,5). Correct the value or read Rate as text."; typing `Apr 2020` into a "Mar 2020" column stores `2020-04`.
- New-chart copy (unit or browser): the drop zone caption reads "Copy cells from a spreadsheet and paste them anywhere on this page." above the existing "CSV, TSV or JSON data, up to 5 MB and 20,000 rows." (XLSX is added to the caption in 3/d).

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/steps/data/ColumnHeader.tsx, src/steps/data/ColumnMenu.tsx, src/core/reading/format-label.ts, src/core/reading/format-label.test.ts, src/steps/data/column-header.browser.test.tsx | contracts, src/ui/Menu.tsx | src/core/reading/format-label.test.ts, src/steps/data/column-header.browser.test.tsx, src/steps/data/grid.browser.test.tsx, src/steps/data/data-operations.browser.test.tsx, src/editor/storage-full.browser.test.tsx | opus | merged | deliver/data-grid-2a | listed tests and `bun run typecheck` pass; `STUDIO_TEST_PORT=6345 bunx playwright test e2e/studio.spec.ts --project=studio-desktop` passes |
| b | M | src/steps/data/ColumnNotices.tsx, src/steps/data/DateReadingPicker.tsx, src/core/reading/alternatives.ts, src/core/reading/alternatives.test.ts, src/steps/data/column-notices.browser.test.tsx | contracts, src/ui/Notice.tsx | src/core/reading/alternatives.test.ts, src/steps/data/column-notices.browser.test.tsx | sonnet | merged | deliver/data-grid-2b | listed tests and `bun run typecheck` pass; port 6346 unused |
| c | M | src/steps/data/usePasteData.ts, src/steps/data/ImportDialog.tsx, src/library/NewChartScreen.tsx, src/steps/data/DataGrid.tsx, src/steps/data/grid.ts, src/core/project.ts, src/steps/data/paste.browser.test.tsx, src/library/NewChartScreen.browser.test.tsx | contracts, src/test/clipboard.ts | src/steps/data/paste.browser.test.tsx, src/library/NewChartScreen.browser.test.tsx, src/steps/data/data-edits.browser.test.tsx, src/steps/data/import-dialog.browser.test.tsx, src/core/operations/data.test.ts, src/editor/viewer-mode.browser.test.tsx | opus | merged | deliver/data-grid-2c | listed tests and `bun run typecheck` pass; `STUDIO_TEST_PORT=6347 bunx playwright test e2e/library.spec.ts --project=studio-desktop` passes |

#### Lane 2a brief

- Goal: each column header says how the column is read, and its menu changes the reading.
- Interface: `formatLabel(format: ColumnFormat | undefined, type: FieldType, nearMiss?: { format: ColumnFormat; matched: number; total: number }): string` in `src/core/reading/format-label.ts`; `ColumnHeader` (props from the scaffold stub) and `ColumnMenu` in `src/steps/data/`, built from `src/ui/` Menu primitives; the menu's "Read as" and format choices call `data.setColumnType` (scaffold 2) through `onApply`.
- Behavior: every "Header", "Format labels", "Read as" and "Format" case, and the phone case for the header menu. The button's accessible name is "<column> column, <format label>. Open column menu". Format choices offered: for numbers, the detected format plus plain, "1,234.5" and "1.234,5"; for dates, every `DatePattern` whose `readDate` reads the column's written text. Re-reading uses `cellText` under the old format, then `readCell` under the new one.
- Decisions already made: the "Type of <column>" select is gone; the rewritten tests use `readAs` from `src/test/data-step.ts` and `e2e/support/data.ts`; percent stays 0 to 100.
- Out of scope: notices and the date picker (2/b); rename, hide, delete (3/c) and sort (4/c) menu items; paste (2/c).
- Done when: the lane table's row.

#### Lane 2b brief

- Goal: the mixed-column notice and the ambiguous-date picker, computed from the current values.
- Interface: `dateReadings(heading: string, values: readonly string[]): { pattern: DatePattern; samples: string[] }[]` in `src/core/reading/alternatives.ts` (two entries, day first first, three samples each formatted as in the Demo); `ColumnNotices` (rendered by `DataStep.tsx`, scaffold 2) reads the source through `useEditor()`, runs `readColumn` per text column over current values, and dispatches `dataCellRevealed` for "Go to row N"; `DateReadingPicker` applies `data.setColumnType` with the chosen pattern.
- Behavior: every "Mixed notice", "Notices follow the current values", "Ambiguous dates" and phone-notices case, with the exact sentences from the Demo. "Read as number, leave row 6 empty" calls `data.setColumnType` with `unreadable: 'empty'`. Notices use `src/ui/Notice.tsx`.
- Decisions already made: nothing about detection is stored (Contracts, Column metadata); a column with no text values shows no notice.
- Out of scope: the header (2/a); paste (2/c); row insert interplay (phase 3).
- Done when: the lane table's row.

#### Lane 2c brief

- Goal: paste works anywhere, cell edits read in the column's format, and a replace keeps the current reading when the new values fit it. It also adds the `importedAs` fallback to `replaceSource` (Decisions, Replace keeps the design): an unmapped current column matches a new heading equal to its `columns[name].importedAs`, with a node case in `src/core/operations/data.test.ts`.
- Interface: `usePasteData()` in `src/steps/data/usePasteData.ts` (document-level `paste` listener on the Data step); `ImportDialog` reads `importDraft` from editor state; `NewChartScreen` listens for page-level paste; `replaceSource` in `src/core/project.ts` gets the keep-reading rule from Decisions.
- Behavior: every "Paste anywhere", "Replace keeps the reading", "Cell edits in format" and "New-chart copy" case, and the rewritten invalid-number grid test. A paste whose target is an input, textarea or contenteditable is left to the browser; a viewer-mode chart ignores the paste. Cell edits in `DataGrid.tsx`/`grid.ts` show and accept text through `cellText` and `readCell`; a `CellReadError` shows its message in the grid's alert, as today, and nothing is written.
- Decisions already made: Decisions (Replace keeps the column's reading); viewer mode check in the listener; JSON pastes on `#/new` go through today's JSON import.
- Out of scope: the virtualized grid and range paste into cells (phase 3); XLSX (3/d).
- Done when: the lane table's row.

### Phase 3: the grid, and Excel files

Demo: a 20,000 by 30 project scrolls smoothly on a phone; click a cell and Shift+click another to select a range, Cmd/Ctrl+C, and paste into a spreadsheet as a table; copy a block from a spreadsheet and Cmd/Ctrl+V into the grid ("Paste 12 cells", one undo step); Enter edits, Escape cancels, Delete clears; the row header menu inserts and deletes rows; the column menu renames ("Rename Rate to Unemployment rate", the chart's axis follows), hides ("Hide Note from the chart and from readers", Publish's sentence drops Note) and deletes (refused while the chart uses the column); "Add column" in the table bar adds "Column 4". Dropping `budget.xlsx` with sheets "2023" and "2024" asks "Which sheet?" and imports the chosen one with typed numbers and dates.
Depends on: phase 2

**Scaffold brief.** First a spike, on throwaway branch `deliver/data-grid-spike` that is never merged: RAC `Table` in `Virtualizer` with `TableLayout`, 20,000 rows by 30 columns, arrow-key focus, a Shift+arrow range drawn from a pure range module, touch scroll; run the speed case below on studio-phone. Record the frame rate, the keyboard result and screen reader roles (`grid`, `row`, `gridcell`, `columnheader`) in the Log. Under 50 fps or broken keyboard: stop and bring Open decision 1 back to the user before going on. Then on the landing branch: `grid/types.ts`; a `DataGrid.tsx` skeleton on RAC Virtualizer, implemented to the cell design in Decisions (Cells) except selection, clipboard and range: it renders each cell as a `gridcell` named "<column>, row <n>", Enter, F2, double click or typing opens a textbox of the same name, Enter commits through `onApply` as a `data.setCells` call, and Escape restores; it renders `ColumnHeader`, reads `GridColumn.hidden` to dim a hidden column's cells, takes `DataGridProps`, and renders a `grid/RowMenu.tsx` stub showing the row number that receives the row's identity value and `onApply` (3/b only fills in the menu); `TableBar.tsx` rendering an `AddColumn.tsx` stub (null) under the toolbar in `DataStep.tsx`; empty `source-cells.ts`, `source-rows.ts`, `source-columns.ts` operation lists registered in `registry.ts`; stubs for `grid/selection.ts`, `grid/clipboard.ts`, `core/rename-column.ts`, `src/charts/xlsx.ts`, `src/charts/read-data-file.ts`; `src/test/xlsx-fixture.ts` implemented; in `recipe/labels.ts` `stepLabel` and in `recipe/broken.ts` the step-to-columns lookup `brokenSteps` is built on, both implemented for equality filters and summarize (so 3/c's delete refusal can name "Filtered: Rate ≥ 5"; scaffold 4 widens them to the new kinds). `importTable(deps, imported: ImportedData, options: ImportOptions, edits): Promise<Result>` in `src/editor/commands/importing.ts`, implemented, with `importDocument`'s delimited path calling it after `importDelimited` and `EditorCommands` exposing it (`src/editor/commands/commands.ts`), so 3/d's workbook import gets the same Result, `imported` dispatch and navigation as text, and its node and browser cases; `core/import/limits.ts` (`limitMessage`) implemented, with its cases. Rewritten, failing until 3/a: `grid.browser.test.tsx`'s "an invalid number is announced and keeps both committed values" (lines 40 to 52) asserts "“not a number” is not a number in value. Correct the value or read value as text." in the editor notice row instead of the grid's alert, with both committed values unchanged. Helpers `src/test/grid.ts` and `e2e/support/grid.ts` (`cell`, `editCell`, `expectCell`) implemented against the gridcell design in Decisions. Rewritten and passing against the skeleton: the "pages through rows with Next and Previous" case in `grid.browser.test.tsx` becomes "scrolls to the last row and edits it"; every textbox-per-cell assertion in the nine files named in Decisions (Cells) moves to the helpers with the same values asserted. Only selection, clipboard and range cases wait for 3/a's merge, at the phase gate. Record main and lazy chunk sizes in the Log. Failing tests from the cases below.

Test cases (browser integration unless marked):
- Speed (e2e `e2e/data-grid.spec.ts`, studio-phone; boundary: frame rate measured on the built app with 4x CPU throttle): a seeded 20,000 by 30 project, scripted scroll of 2,000 px/s for 3 s from the top, frame times from `requestAnimationFrame`, median frame rate at least 50 and no frame over 100 ms, and rows visible in the viewport at the end (no blank area). This also guards the windowed layout against react-aria-components upgrades.
- Grid roles: one `grid` named "Data editor" with `columnheader`s for visible columns and `gridcell`s with "<column>, row <n>"; only rows near the viewport are in the DOM (fewer than 200 rows rendered for 20,000).
- Selection (unit `src/steps/data/grid/selection.test.ts`): arrow moves, Shift+arrow extends, edges clamp, Cmd/Ctrl+A selects all, Home and End, Page Up and Page Down by the visible row count; bounds of a reversed range.
- Selection (browser): click then Shift+click selects the block (cells carry `aria-selected`); the active cell keeps focus.
- Copy: Cmd/Ctrl+C on a 2 by 3 range puts exactly the TSV of the shown text (as formatted: "1.234,5") in the clipboard event; a single cell copies its text; a hidden column stays in the grid (dimmed, its header marked "Hidden") and in the copy, since the grid is the author's own data.
- Paste: a 3 by 4 TSV block at a cell writes all 12 cells in one undo step "Paste 12 cells" and the full row list matches; a block past the last row adds rows; past the last column adds "Column N" columns; a block with one unreadable value is refused whole with the cell sentence and nothing changes; a paste over 20,000 rows is refused; text copied from Excel with a trailing newline and `\r\n` lines pastes the same block.
- Editing: Enter or typing opens the editor; Enter commits ("Edit Rate, row 6"); Escape restores; Tab moves right; Delete on a range clears it ("Clear 4 cells"); in viewer mode the Data section stays inert, as `viewer-mode.browser.test.tsx` already asserts (unchanged).
- Rows: "Insert row above" and "Insert row below" add an empty row there ("Add a row"); "Delete row" (3/b's `rows.browser.test.tsx`); deleting a selected range of rows ("Delete 3 rows") is 3/a's, in `grid.browser.test.tsx`, because it needs 3/a's selection model; deleting all rows is refused with "Keep at least one data row."; inserted rows get new identity values; undo restores the rows with their old identities.
- Columns: "Add column" adds "Column 4" at the end, then "Column 5"; Rename opens a dialog, renames across the chart encoding, the recipe steps, `columns`, `sourceFields` and the published policy in one step, and a replace with the old heading still maps without remapping (`importedAs`); a duplicate or empty name is refused in the dialog; Hide keeps the column in the grid, marked "Hidden", removes it from `spec.data` and the Data step's "Prepared data" view, and with a published policy that lists Note, Publish's full sentence moves Note from the shipped columns to "stays in this project" (assert the sentence before and after); a filter on a hidden column still filters (hide after filtering, then check the full prepared row list); "Show" brings it back; hiding or deleting a column the chart uses is refused with "Rate is used by the chart. Choose another field first."; deleting a column a filter uses is refused naming the step.
- Notices after row changes: with the `8.1*` text column, "Insert row above" on row 6 makes the notice read "Row 7 holds “8.1*”" and "Go to row 7" focuses it; deleting row 7 removes the notice.
- Phone (390 by 844): tap selects a cell, double tap edits, the row and column menus open as sheets; no horizontal page scroll outside the grid's own scroller.
- XLSX (unit `src/charts/xlsx.test.ts` in node with the fixture builder): one sheet reads to cells with numbers, dates and text; several sheets list their names in order; an empty sheet gives "This workbook has no rows to import."; a non-workbook gives the not-a-workbook sentence; a 21,000-row sheet gives the sheet limit sentence.
- XLSX (browser): dropping a one-sheet workbook on `#/new` creates the chart; a two-sheet workbook shows "Which sheet?" with both names as a radio group and imports the chosen one; the same in the import dialog with "Replace data · keep this design" keeps the design, through `importTable`; dismissing "Which sheet?" (Escape or Cancel) imports nothing, leaves the import dialog open with no file chosen and no error, and on `#/new` leaves the screen unchanged; a CSV over 5 MB gives the file limit sentence; the drop zone captions read "CSV, TSV, XLSX or JSON data, up to 5 MB and 20,000 rows.".
- XLSX (e2e `e2e/xlsx-upload.spec.ts`, studio-desktop; boundary: a real file chooser upload on the built app under the `/openstudio/` base path, loading the lazy reader chunk): choosing a workbook through "Choose a file" opens the Data step with its rows.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/steps/data/DataGrid.tsx, src/steps/data/grid.ts, src/steps/data/grid/WindowedTableLayout.ts, src/steps/data/grid/selection.ts, src/steps/data/grid/clipboard.ts, src/steps/data/grid/GridCell.tsx, src/core/operations/source-cells.ts, src/steps/data/grid/selection.test.ts, src/core/operations/source-cells.test.ts, e2e/data-grid.spec.ts | contracts, src/steps/data/grid/types.ts | src/steps/data/grid.browser.test.tsx, src/steps/data/data-edits.browser.test.tsx, src/steps/data/data-operations.browser.test.tsx, src/steps/data/authoring.browser.test.tsx, src/steps/data/import-dialog.browser.test.tsx, src/library/NewChartScreen.browser.test.tsx, src/steps/publish/publish.browser.test.tsx, src/editor/navigation.browser.test.tsx, src/steps/data/grid/selection.test.ts, src/core/operations/source-cells.test.ts, e2e/data-grid.spec.ts | opus | pending | | listed unit and browser tests and `bun run typecheck` pass; `STUDIO_TEST_PORT=6348 bunx playwright test e2e/data-grid.spec.ts --project=studio-phone` and `e2e/studio.spec.ts e2e/library.spec.ts --project=studio-desktop` pass |
| b | S | src/steps/data/grid/RowMenu.tsx, src/core/operations/source-rows.ts, src/core/operations/source-rows.test.ts, src/steps/data/rows.browser.test.tsx | contracts, src/steps/data/grid/types.ts | src/core/operations/source-rows.test.ts, src/steps/data/rows.browser.test.tsx | sonnet | pending | | listed tests and `bun run typecheck` pass; port 6349 unused |
| c | M | src/steps/data/ColumnMenu.tsx, src/steps/data/ColumnHeader.tsx, src/steps/data/RenameColumnDialog.tsx, src/steps/data/AddColumn.tsx, src/core/operations/source-columns.ts, src/core/rename-column.ts, src/core/prepare-spec.ts, src/core/operations/source-columns.test.ts, src/steps/data/columns.browser.test.tsx | contracts, src/core/shipped-data.ts | src/core/operations/source-columns.test.ts, src/steps/data/columns.browser.test.tsx, src/core/project.test.ts, src/core/shipped-data.test.ts | opus | pending | | listed tests and `bun run typecheck` pass; port 6350 unused |
| d | M | src/charts/xlsx.ts, src/charts/read-data-file.ts, src/steps/data/SheetPicker.tsx, src/steps/data/ImportDialog.tsx, src/library/new-chart-import.ts, src/library/NewChartScreen.tsx, src/charts/xlsx.test.ts, src/steps/data/xlsx-import.browser.test.tsx, e2e/xlsx-upload.spec.ts | contracts, src/test/xlsx-fixture.ts, src/editor/commands/importing.ts | src/charts/xlsx.test.ts, src/steps/data/xlsx-import.browser.test.tsx, src/steps/data/import-dialog.browser.test.tsx, src/library/NewChartScreen.browser.test.tsx, e2e/xlsx-upload.spec.ts | opus | pending | | listed tests and `bun run typecheck` pass; `STUDIO_TEST_PORT=6351 bunx playwright test e2e/xlsx-upload.spec.ts e2e/library.spec.ts --project=studio-desktop` passes |

Order: a, b, c and d start from the scaffold and run in parallel. 3/a's scope beyond the skeleton is selection, clipboard, range, Delete on a range, the "Delete 3 rows" case and keeping `GridCell.tsx`'s dimming of hidden columns; 3/b fills in `RowMenu.tsx` only, from the row id and `onApply` the skeleton passes; 3/c owns the "Hidden" marker in `ColumnHeader.tsx` (3/a's `DataGrid.tsx` only renders the header); the `renderStudio` cases that need two lanes' work (hidden column dimmed with its marker, range delete through the row menu) run at the phase gate.

#### Lane 3a brief

- Goal: the grid selects ranges, copies and pastes TSV with spreadsheets, clears ranges, and writes every cell change through `data.setCells`.
- Interface: `grid/selection.ts` and `grid/clipboard.ts` as in Contracts (Grid); `data.setCells` in `src/core/operations/source-cells.ts` as in the Operations table (registered by scaffold 3); `GridCell.tsx` renders one cell's view, edit, active and selected states; `DataGrid.tsx` wires native `copy` and `paste` events on the grid and keyboard selection into RAC focus.
- Behavior: every "Grid roles", "Selection", "Copy", "Paste", "Editing" and "Speed" case, the range "Delete 3 rows" case, and the rewritten invalid-number test (the refusal shows in the editor notice row). Cells that read go through `readCell` in each column's format; one unreadable value refuses the whole call with the cell sentence. Rows past the end get new identity values the way `data.insertRows` will (`_rowId` values from the project's id source); columns past the end are "Column N" with the next free N.
- Decisions already made: Decisions (Grid, Cells); selection is view-index based; a hidden column stays in the grid, dimmed, and in copies. Speed (from the tuning spike, `deliver/data-grid-spike3` 9f3465d, `src/spike/WindowedTableLayout.ts`): port that subclass to `grid/WindowedTableLayout.ts`, with its module doc naming the React Aria internals it depends on (`layoutIfNeeded`, `buildRowGroup`, `requestedRect`, the private `lastPersistedKeys`). It indexes rows by `offset / rowHeight`, keeps the requested rect at the viewport plus one viewport of overscan, persists the focused row, and falls back to the stock layout without fixed heights. Fixed `rowHeight` and `headingHeight`, no gap; per-cell work small (memoized cells, no prop objects that change every render). The Speed case's bar is the realistic flick: 2,000 px/s for 3 s on studio-phone throttled, median at least 50 fps and no frame over 100 ms (the spike measured 120 fps). The full-height sweep is recorded but not asserted.
- Out of scope: the row menu (3/b); column menu items and the Hidden marker (3/c); XLSX (3/d).
- Done when: the lane table's row.

#### Lane 3b brief

- Goal: each row header has a menu that inserts rows above or below and deletes the row.
- Interface: `RowMenu` (props from the scaffold stub: the row's identity value, its view row number, `onApply`); `data.insertRows` and `data.deleteRows` in `src/core/operations/source-rows.ts` as in the Operations table.
- Behavior: every "Rows" case except range delete, and the row half of "Notices after row changes" in node form (row indexes shift). Inserted rows are empty in every column with fresh identity values; delete takes identity values, so undo restores the same identities. Limits: 20,000 rows, the sentences in the Operations table.
- Decisions already made: menus open as sheets on phone through `src/ui/` primitives.
- Out of scope: selection and range delete (3/a); columns (3/c).
- Done when: the lane table's row.

#### Lane 3c brief

- Goal: the column menu renames, hides, shows and deletes columns, the table bar adds columns, and hidden columns never reach the chart or published data.
- Interface: `renameColumn(project, from, to)` in `src/core/rename-column.ts` (every place a project names a column: chart encodings, recipe steps, `columns`, `sourceFields`, `sourceColumns`, the published policy); `data.addColumn`, `data.renameColumn`, `data.deleteColumn`, `data.setColumnHidden` in `src/core/operations/source-columns.ts`; `RenameColumnDialog`, `AddColumn`; menu items in `ColumnMenu.tsx`; the "Hidden" marker in `ColumnHeader.tsx`; `prepareSpec` drops hidden columns after `runRecipe`.
- Behavior: every "Columns" case, with the Operations table's labels and refusal sentences (the step sentence names the step with `stepLabel`, the step-to-columns lookup is `recipe/broken.ts`'s). Rename keeps `importedAs`. Publish's withheld sentence needs no change (Decisions, Hidden columns).
- Decisions already made: hiding or deleting a column the chart uses is refused; the identity key cannot be renamed.
- Out of scope: sort (4/c); cell editing (3/a).
- Done when: the lane table's row.

#### Lane 3d brief

- Goal: XLSX files import on the new-chart screen and in the import dialog, with a sheet picker for workbooks with several sheets, and data files over 5 MB get the sized limit sentence.
- Interface: `readWorkbook(bytes: ArrayBuffer): Promise<{ sheets: { name: string; cells: Cell[][] }[] }>` in `src/charts/xlsx.ts` (the only importer of `read-excel-file/universal`, by dynamic `import()`); `readDataFile(file: File): Promise<{ kind: 'text'; text: string } | { kind: 'workbook'; sheets: … }>` in `src/charts/read-data-file.ts`; `SheetPicker` (a radio group in a dialog, "Which sheet?"); the dialog and new-chart screen call `importTable` (scaffold 3) with `tableFromCells(sheet.cells)`.
- Behavior: every "XLSX" case, the file limit sentence through `limitMessage`, and the errors from the Error model as `ImportRefusedError` (a failed lazy load keeps `cause` and is logged once). Dismissing the picker imports nothing. The drop zone captions read "CSV, TSV, XLSX or JSON data, up to 5 MB and 20,000 rows.".
- Decisions already made: Decisions (XLSX); Excel cells keep their type (Assumptions); the main chunk grows by at most 2 KB.
- Out of scope: ODS; the grid; paste.
- Done when: the lane table's row.

### Phase 4: the recipe: filter, sort, stack, header row and swap

Demo: paste a wide table (`year,Apple,Microsoft,Alphabet,Amazon,Meta`); "Stack columns into series" with the five companies, names "company" and "revenue", then Line chart: five lines, three actions after the paste. "Filter rows" with "year ≥ 2019" and "company is one of Apple, Meta" (match all) lists "Filtered: year ≥ 2019 and company is one of 2 values" in the recipe; sort from the column menu adds "Sorted: revenue, largest first"; drag or "Move up" reorders; "Remove" drops a step. Unticking "First row is header" turns the headings into row 1 with "Column 1" to "Column 6" headings; "Swap rows and columns" transposes. Replacing with data that has no `company` column marks the stack step "Broken: Apple is missing", keeps the chart's last good data, and says so in the notice.
Depends on: phase 3

**Scaffold brief.** Widened `recipe/types.ts` and `isRecipeStep` in `project-format/parse.ts` for the new kinds (implemented, with parse cases); `recipe/labels.ts` and `recipe/broken.ts` widened to every step kind (scaffold 3 wrote them for equality filters and summarize), still implemented; `recipe/run.ts` dispatches `sort` and `stack` to stubs in `recipe/sort.ts` and `recipe/stack.ts`; `SourceReading` in `project-format/types.ts`; in `src/core/prepare-spec.ts`, implemented: `checkRecipeFields` checks each step by kind (today every non-filter step is treated as summarize, lines 31 to 39), and the broken-step path from the Error model (skip the recipe and keep `spec.data` when `brokenSteps` is non-empty), with node cases for prepare, reload through `parseProject`, and a source edit while broken; the success-notice channel from the Error model (`notice?` on `OperationResult` in `src/core/operations/types.ts`, carried by `apply.ts`, shown by `src/editor/commands/commands.ts` and `importing.ts`), implemented, with a node case and a browser case that a replace's notice appears once and is gone after the next edit's notice or a reload; empty `recipe-filter.ts`, `recipe-stack.ts`, `recipe-steps.ts`, `source-reading.ts` operation lists registered; `TableBar.tsx` renders `ReadingControls.tsx`, `FilterRows.tsx` and `StackColumns.tsx` stubs (null) before `AddColumn`. Rewritten for the new filter control, failing until 4/a: the single-filter cases in `src/steps/data/data-operations.browser.test.tsx` ("applying a filter leaves a named undo step" at line 36 and "a summary and its downstream filter can change together" at line 148) and `src/steps/data/recipe.browser.test.tsx`, through a `filterRows(studio, conditions)` helper in `src/test/data-step.ts`; the same rows asserted. Failing tests from the cases below.

Test cases (browser integration unless marked; each step kind also has node cases for `runRecipe` with the full output rows):
- Filter: each operator once on a number, a date and a text column (equals, not equals, greater, greater or equal, less, less or equal, is one of, is empty, is not empty); match all against match any on the same two conditions gives different full row lists; a value typed in the column's format ("1.234,5") compares as the number; a filter on a hidden column still works and the column still does not ship; editing a condition updates the existing step (same id, one undo step); a saved v2 file with today's single equality filter still opens and shows it as one condition.
- Sort: smallest first and largest first from the column menu; numbers numerically, dates by date, text alphabetically with `localeCompare`; a second sort replaces the first; empty values last in both directions.
- Stack: five number columns into company and revenue gives 5 rows per source row in source order with `_studioStack` identities; mixed types refused with the sentence; key or value names that collide refused; the wide-to-multi-line journey in three actions after the paste, asserting five series (the RFC's success criterion, as a browser test: it crosses no boundary).
- Recipe list: steps in order with their labels; "Remove" and "Move up" and "Move down" record named steps; a `columns`-owned step shows "Managed in Columns" with no remove; the help text from Mock disagreements when empty; "Summarize rows" still works under the list.
- Broken steps: a replace that drops a column a step uses succeeds, keeps `spec.data` equal to the previous prepared rows, marks that step "Broken: Apple is missing", and shows the notice; remapping (editing the step) or removing it re-prepares the chart; a replace whose headers all match replays the recipe with no remapping and no broken step (the RFC's success criterion).
- Broken steps on reload: a project saved with a broken step reopens from the library with its last good data and the broken mark (no damaged row), and editing a cell while it is broken records the edit and leaves the chart's rows unchanged. A replace missing a column the chart uses is still refused with "Map the replacement fields: …" (`src/core/operations/data.test.ts:217` and `src/core/project.test.ts:62` keep passing unchanged: the columns they leave out are chart columns). A replace missing an unused column drops it with the notice.
- Data step view: a single `gt` or `oneOf` filter is not shown as the Data step's equality filter in `dataStepsView`, the toolbar summary or `preparationLabel` (assert the label before and after); setting a summary with a stack step first inserts the summary after the stack, not at index 0: 4/a's `src/core/recipe/data-steps.test.ts` checks only the insert index with a literal stack step in the recipe, and the full prepared rows match is a phase gate check (it needs 4/a's insert and 4/b's stack).
- Canonical filter values: a filter "Rate ≥ 1.234,5" on a decimal-comma column stores `1234.5`; changing Rate's format to "1,234.5" afterwards keeps exactly the same prepared rows and shows the condition as "Rate ≥ 1,234.5".
- Stack in prepare: after a stack, `prepareSpec`'s identity is `_studioStack` (not the source key, which repeats), the chart can use the key and value columns, and a line chart over them passes `checkVisualization` with five series.
- Header row: off turns the headings into the first data row and names columns "Column 1" onward, re-reading types; on again restores the original headings; a first row with repeats refuses with the heading sentence; the state round-trips in `sourceReading`; with a line chart on `year` and `value`, turning the header off keeps the chart type, re-picks its fields from "Column 1" onward, shows the notice, and one undo restores headings, fields and chart together; with a table chart, the same (no column silently dropped); with a filter on `year`, it is refused with the step sentence and nothing changes.
- Swap: transposes a 3 by 4 table into 4 by 3 with the first column's values as headings, re-reading types; swap twice returns the original table and readings; refused when the first column has repeats or empty values, and with 1,001 rows (1,000 swaps); with a chart on the old columns it re-picks the fields as header-row does, and with a recipe step on an old column it is refused with the step sentence.
- Phone (390 by 844): the filter and stack dialogs fit; the recipe list's reorder works with buttons (no drag needed).

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/core/recipe/filter.ts, src/core/recipe/data-steps.ts, src/core/operations/recipe-filter.ts, src/steps/data/FilterRows.tsx, src/steps/data/FilterConditionRow.tsx, src/core/recipe/filter.test.ts, src/core/recipe/data-steps.test.ts, src/steps/data/filter-rows.browser.test.tsx | contracts, src/core/recipe/labels.ts | src/core/recipe/filter.test.ts, src/core/recipe/data-steps.test.ts, src/steps/data/filter-rows.browser.test.tsx, src/steps/data/data-operations.browser.test.tsx, src/steps/data/recipe.browser.test.tsx | opus | pending | | listed tests and `bun run typecheck` pass; port 6352 unused |
| b | M | src/core/recipe/stack.ts, src/core/prepare-spec.ts, src/core/operations/recipe-stack.ts, src/steps/data/StackColumns.tsx, src/core/recipe/stack.test.ts, src/steps/data/stack-columns.browser.test.tsx | contracts, src/core/recipe/summarize.ts | src/core/recipe/stack.test.ts, src/steps/data/stack-columns.browser.test.tsx | opus | pending | | listed tests and `bun run typecheck` pass; port 6353 unused |
| c | M | src/core/recipe/sort.ts, src/core/operations/recipe-steps.ts, src/steps/data/Recipe.tsx, src/steps/data/preparation.ts, src/steps/data/ColumnMenu.tsx, src/core/operations/recipe-steps.test.ts, src/steps/data/recipe-list.browser.test.tsx | contracts, src/core/recipe/broken.ts | src/core/operations/recipe-steps.test.ts, src/steps/data/recipe-list.browser.test.tsx | opus | pending | | listed tests and `bun run typecheck` pass; port 6354 unused |
| d | M | src/core/import/reading.ts, src/core/operations/source-reading.ts, src/core/project-format/column-meta.ts, src/core/project.ts, src/steps/data/ReadingControls.tsx, src/core/operations/source-reading.test.ts, src/steps/data/reading-controls.browser.test.tsx | contracts, src/core/import/table.ts | src/core/operations/source-reading.test.ts, src/steps/data/reading-controls.browser.test.tsx, src/core/project.test.ts, src/core/operations/data.test.ts | opus | pending | | listed tests and `bun run typecheck` pass; `STUDIO_TEST_PORT=6355 bunx playwright test e2e/project-format.spec.ts --project=studio-desktop` passes |

Order: a, b, c and d start from the scaffold and run in parallel. `src/steps/data/broken-steps.browser.test.tsx` (the "Broken steps" and "Broken steps on reload" cases) passes only once b, c and d have merged (it needs 4/b's stack runner, 4/c's `Recipe.tsx` and `recipe.removeStep`, and 4/d's replace path); it is the phase gate's check, in no lane's Owns or Done when. The scaffold writes it failing.

#### Lane 4a brief

- Goal: a multi-condition filter control and its recipe step, with values stored canonical.
- Interface: `filterPredicate(step: FilterStep, formats)` and the filter runner in `src/core/recipe/filter.ts`; `recipe.setFilter` and `recipe.clearFilter` in `src/core/operations/recipe-filter.ts`; `FilterRows` and `FilterConditionRow` in `src/steps/data/`; `withDataSteps`/`dataStepsView` in `src/core/recipe/data-steps.ts` keep showing only an equality filter as the Data step's filter and insert a summary after the last non-summary step.
- Behavior: every "Filter", "Canonical filter values" and "Data step view" case, and the rewritten single-filter browser tests through `filterRows` in `src/test/data-step.ts`. Typed values go through `readCell` in the column's format (a refusal is the cell sentence) and are stored as `String(n)` or ISO text. Labels come from `stepLabel`.
- Decisions already made: Contracts (Recipe steps); a second summary stays refused.
- Out of scope: stack (4/b), sort and the recipe list (4/c), header row and swap (4/d).
- Done when: the lane table's row.

#### Lane 4b brief

- Goal: stack columns into series, as a recipe step the chart can use.
- Interface: `stackRows(rows, step, key)` in `src/core/recipe/stack.ts` (dispatched by `recipe/run.ts`, scaffold 4); `recipe.stack` in `src/core/operations/recipe-stack.ts`, accepting `owner: 'columns'` per "Requirements from RFC 05"; `StackColumns` dialog in `src/steps/data/`; in `src/core/prepare-spec.ts`, the identity after a stack is `_studioStack` and the key and value columns are available fields.
- Behavior: every "Stack" and "Stack in prepare" case. Rows come out per source row in source order, one per listed column, with `_studioStack` JSON of the source row id and column name; other columns carry over.
- Decisions already made: a Columns-owned stack sits after every other non-summary step and before the summary.
- Out of scope: filter (4/a), sort and reorder (4/c), the broken-step path (scaffold 4).
- Done when: the lane table's row.

#### Lane 4c brief

- Goal: sort from the column menu, and a recipe list that removes and reorders steps and shows broken ones.
- Interface: `sortRows` in `src/core/recipe/sort.ts`; `recipe.setSort`, `recipe.removeStep`, `recipe.moveStep` in `src/core/operations/recipe-steps.ts`; `Recipe.tsx` lists steps with labels, "Remove", "Move up" and "Move down" buttons, "Managed in Columns" for columns-owned steps, "Broken: <column> is missing" from `brokenSteps`, the empty help text from Mock disagreements, and "Summarize rows" below; sort items in `ColumnMenu.tsx`; `preparation.ts` labels.
- Behavior: every "Sort" and "Recipe list" case. Empty values sort last both ways; numbers numerically, dates by ISO text, text with `localeCompare`. `recipe.moveStep` refuses moves the Operations table names.
- Decisions already made: reorder works with buttons on phone; drag is optional and not required.
- Out of scope: the filter and stack controls (4/a, 4/b); replace (4/d).
- Done when: the lane table's row.

#### Lane 4d brief

- Goal: first row as header and swap rows and columns, as source operations, and the replace path with broken steps and dropped unused columns.
- Interface: `rereadSource(project, reading: SourceReading)` in `src/core/import/reading.ts` (rebuilds the source from the cells as written, through `cellText`, `tableFromCells` and `readColumn`); `data.setHeaderRow` and `data.transpose` in `src/core/operations/source-reading.ts` with the refusals and the field re-pick rule under the Operations table (`pickedSpec`); `sourceReading` validated in `column-meta.ts`; `replaceSource` in `src/core/project.ts` sorts missing columns into the three cases from the Error model and returns the notice sentence through the scaffold's `notice` channel; `ReadingControls.tsx` ("First row is header" switch, "Swap rows and columns" button).
- Behavior: every "Header row" and "Swap" case, and the replace cases the broken-steps tests need (used by chart refused, used only by steps succeeds with steps broken, used by nothing dropped with its notice). Undo restores headings, readings and chart fields together.
- Decisions already made: a later replace reads the new data fresh (Assumptions); a recipe step on a vanished column refuses header and swap.
- Out of scope: the recipe list's broken marks (4/c); the stack runner (4/b).
- Done when: the lane table's row.

## Log

- 2026-11-28: plan written against main at 535292a (operations sprint merged). Not critiqued; no scaffold. Dependency check, npm metadata only: read-excel-file 9.3.17 chosen; RAC 1.22.1 already installed for the grid. Checked in node that OpenChart 9.2.2 draws `2015` and `2020-01` as temporal values.
- 2026-11-29: plan critique applied (8 findings, all accepted after checking): broken steps get a contract for prepare, reload and source edits, plus an unused-column rule (Open decision 5); `checkRecipeFields` per kind and broken steps go to the phase 4 scaffold, `prepare-spec.ts` to 4/b for the stack identity; the grid's cells become gridcells with a textbox on edit, and the ten files of textbox assertions are rewritten through `src/test/grid.ts` and `e2e/support/grid.ts` by the phase 3 scaffold; viewer mode keeps the Data section inert, and 2/c's paste listener checks viewer mode; hidden columns drop in `prepareSpec` after the recipe (3/c owns `prepare-spec.ts`, not `project.ts`), and Publish names them as withheld; `data-steps.ts` goes to 4/a with cases, and filter values are stored canonical; replace keeps the current reading when new values read under it (2/c owns `project.ts`); `ColumnMeta.detection` is dropped and the notices recompute from current values.
- 2026-11-29: Sibling-lane check: phase 3 scaffold skeleton `DataGrid.tsx` now renders `gridcell`s named "<column>, row <n>" with the textbox editor on Enter, F2, double click or typing, so 3/b, 3/c and 3/d's rewritten cell assertions pass without 3/a; selection, clipboard and range stay with 3/a.
- 2026-11-29: Sibling-lane check: `stepLabel` and the step-to-columns lookup in `recipe/labels.ts` and `recipe/broken.ts` move into the phase 3 scaffold (equality filters and summarize), so 3/c's delete refusal names the step; scaffold 4 widens them.
- 2026-11-29: Sibling-lane check: the "Delete 3 rows" range case moves to 3/a's `grid.browser.test.tsx` (it needs 3/a's selection model); the scaffold's `RowMenu` stub gets the row id and `onApply`, so 3/b only fills in the menu.
- 2026-11-29: Sibling-lane check: `ColumnHeader.tsx` added to 3/c's Owns for the "Hidden" marker (no other phase 3 lane owns it); the scaffold skeleton reads `GridColumn.hidden` for the dimming.
- 2026-11-29: Sibling-lane check: phase 2 assertions that need 2/a's `formatLabel`, `ColumnHeader` and column menu (header reads "Date, as DD/MM/YYYY"; phone header menu) move out of 2/b's cases to 2/a's `column-header.browser.test.tsx`.
- 2026-11-29: Sibling-lane check: `broken-steps.browser.test.tsx` leaves 4/d's Owns, Tests and Done when and becomes a phase 4 gate check (needs 4/b's stack, 4/c's `Recipe.tsx` and `recipe.removeStep`).
- 2026-11-29: Sibling-lane check: the stack-first summary case in `src/core/recipe/data-steps.test.ts` is cut to an insert-index check with a literal stack step in 4/a; the full prepared rows match goes to the phase 4 gate, not 4/b, because the insert logic is 4/a's `data-steps.ts` and 4/b would otherwise wait on 4/a.
- 2026-11-29: RFC 05's technical design (`plans/technical/05-chart-catalog.md`, reviewed) needs four things from this plan; they are under Contracts, "Requirements from RFC 05", and in the `data.deleteColumn` and `data.setColumnHidden` rows.
- 2026-11-29: the design boards say "columns" in every row count ("10 rows, 3 columns"), and `src/steps/data/DataToolbar.tsx:35` still says "fields". The lane that owns `DataToolbar.tsx` changes it to match.
- 2026-11-29: open decisions 1 to 5 settled on their defaults. RFC 09's table sprint now keeps a hidden column's settings in `project.columns[key].tableColumn`, so its 3/a adds an optional `tableColumn` field to this plan's `ColumnMeta` after phase 1 lands; nothing in this plan changes.
- 2026-11-29: run started. Landing branch `deliver/data-grid` in `.claude/worktrees/data-grid` from b41259a; plan_graph path moved to ce 6.0.8. Gate green at b41259a in 140 s (62 e2e passed, 16 skipped by the per-project filters).
- 2026-11-29: second plan critique (opus devils-advocate), run because the first predates the structure refactor (6f29302) and the typed error model (8f3d945). All 8 findings checked against the code and accepted: (1) new failures are typed: `CellReadError extends ProjectFormatError` in `core/errors.ts`, table refusals are `ImportRefusedError` or `ProjectFormatError`, and 1/c's Tests add `format-errors.test.ts` and `document.test.ts`; (2) pasted text keeps today's limit sentences, since `checkImportSize` runs first and `format-errors.test.ts:31-38` pins the row sentence, and the sized sentence is for files only, moved to 3/d with `limitMessage` in scaffold 3; (3) success notices get a channel (`notice?` on `OperationResult`, scaffold 4), said once, and the recipe's broken marks are the lasting signal; (4) XLSX readers go in `src/charts/` (no `import/` folder in docs/architecture.md), scaffold 3 adds `importTable` so workbooks use the import command's Result path, and sheet-picker dismissal is defined; (5) test paths and Done-when filters now match the colocated files; (6) line references, `src/test/data-step.ts`, the `authoring.browser.test.tsx` summary case, the nine-file cell list and the b41259a baseline updated; (7) the grid's invalid-number test is named as rewritten in scaffolds 2 and 3, and the no-format cell sentence is defined; (8) header row and swap re-pick the chart's fields with `pickedSpec` in the same undo step and refuse when a recipe step reads a vanished column (decided here; refusing whenever the chart uses a column would block both on any real chart). Also fixed: `project.test.ts:62` and the filter cases' locations in `data-operations.browser.test.tsx`.
- 2026-11-29: user asked to land the whole RFC efficiently without over-reviewing. Lane reviews become conditional (see header); phase 1 boundary review and the final review stay. Scaffolds are dispatched to opus builders on `deliver/data-grid-s<N>` branches and fast-forwarded onto the landing branch.
- 2026-11-29: user asked for sonnet wherever a lane is settled by its contract and tests, with output quality checked. 1/b and 2/b move to sonnet (1/a and 3/b already were); the orchestrator reads each sonnet lane's diff against its brief before merging.
- 2026-11-29: phase 1 scaffold 3d445f7eb63517458b627ec1409786b83b984e10 (opus builder, cherry-picked from 9f5298b). read-excel-file entry `/universal` (no worker; lazy chunk 54.4 kB, 14.7 kB gzip); dist JS 2,265.6 kB, main chunk 2,233.9 kB (713.5 kB gzip). Gate about 153 s. Expected failures: the 7 step 7 files, plus `document.test.ts` and `project.test.ts` (year rule); `data.test.ts`, `recipe.browser.test.tsx` and `SUMMARY_ROWS` needed no rewrite (checked by running the suite with the year rule on). Plan corrections accepted: `document.test.ts:26` did assert the old ragged sentence and now asserts the new one. Choices accepted and binding on lanes: a text column has matched = total and `unread` only with a near miss, and an ambiguous column has no near miss; `readCell` with no format reads text; an Excel Date at UTC midnight is `YYYY-MM-DD`, otherwise a full timestamp; `MMM YYYY` takes abbreviations only and `MMMM YYYY` full names only, and the day patterns take both and write the abbreviation back (so "March 4, 2020" displays as "Mar 4, 2020"); a number format with no decimal evidence is `.`, with no grouping evidence `''`; `PLAIN_NUMBER` is exported from numbers.ts.
- 2026-11-29: 1/b sent back once: slash and dot day patterns required two-digit day and month, so US exports like `3/14/2020` would stay text. They now accept one or two digits; `dateText` writes the padded form. 1/b's Owns gains `src/core/reading/dates-regressions.test.ts`. Accepted from 1/b: ties other than DD/MM against MM/DD take the first pattern in list order; quarters need an uppercase Q; year-like headings match whole words ("Fiscal year" yes, "FY2020" no).
- 2026-11-29: 1/d merged. Accepted: `checkColumnMeta` runs in `parseProject`, not `checkProjectExtensions`, because `parse.test.ts`'s read-only `fullV2` fixture keeps a reserved `columns` value that `parseEnvelope` must round-trip; every real load still goes through `parseProject`. Bad `imported.columns` is an `OperationInputError` with `cause`; a replace without `imported.columns` leaves `columns` as it was; a replace does not change `representation`. The `importedAs` fallback in a replace was in no lane; it goes to 2/c (owns `project.ts`).
- 2026-11-29: phase 1 boundary review (opus), 4 findings, all accepted: `columnFormat` as the one fallback for unformatted columns, and a frozen `PLAIN_NUMBER`; `readValue`, `isEmptyValue` and the placeholders move into `cells.ts`, so `detect.ts` depends on `cells.ts` one way and `readsUnder` is gone, and a value that fails under the format `readColumn` chose is reported as a bug rather than as a refusal; `isPercentFormat` in `numbers.ts`, used by `replaceSource` to set or drop `representation`; `Cell` and `ImportedData` move to `core/import/types.ts`, which removes the type cycle with `document.ts`. Fixed by a sonnet builder on `deliver/data-grid-p1fix`.
- 2026-11-29: phase 2 scaffold a59ea411fee1090e5d28aab5e477de705f9b271c (opus, cherry-picked from bb628b8). Accepted: `setColumnType`'s re-read lives in a new `src/core/operations/column-type.ts` with `column-type.test.ts`, because `data.ts` would reach 322 lines. Labels leave out ", as …" for the plain number and ISO formats. Three existing cases changed under the re-read contract: a date refusal is now the cell sentence, ISO dates stay `2025-01-01`, and reading `001` as Number refuses. The notices case reads "9 of 10", since row 6 is already fixed by then. The stub contracts lanes are bound to: `ColumnHeaderProps { column; type; format?; rows; onApply }` (the header cell's contents; DataGrid keeps the th); `ColumnNotices()` reads `useEditor` and renders the region "Column notices" only when there is a notice; the picker is two buttons named with their samples; `usePasteData(): void`; `dialogOpened` takes an optional `importDraft`; `formatLabel(format, type, nearMiss?)`; `dateReadings` returns [] when not ambiguous; Read as and Format are menu sections (no submenus). `paste-readings.browser.test.tsx` was rewritten for the header button and written values and is now a phase 2 gate check, in no lane's Tests. `navigation.browser` "browser Back undoes a Proceed" fails in full runs once history passes Chromium's 50-entry cap; fix at the gate if it reddens.
- 2026-11-29: 2/b merged. Accepted: picker buttons show "Day first" and "Month first" with the full sample name in aria-label, and wrapping muted samples below them, because the ui Button is nowrap and would overflow at 390px; date samples are formatted with fixed en-GB and en-US locales in UTC (display only, never a reading); a date near miss gets the same notice worded for dates. To fix at the phase 2 gate: `identityField` is duplicated in ColumnNotices.tsx and DataGrid.tsx.
- 2026-11-29: 2/a merged. Accepted: Read as Number or Date passes the format a fresh `readColumn` finds (a full reading, else the near miss), and without one the strict reading refuses with the cell sentence; format items are named by example, with "Current" marking the active one; the format-choice logic is private to ColumnMenu.tsx. To clean at the gate: `TYPE_OPTIONS` in `grid.ts` has no product caller. Phase 3 spike: React Aria at 8 fps median on studio-phone under the plan's full-height sweep (39 fps unthrottled), with keyboard and roles fine; a fair comparison with RevoGrid at a realistic flick speed is running on `deliver/data-grid-spike2` before Open decision 1 goes back to the user.
- 2026-11-29: 2/c merged. Accepted: a text reading is never kept on replace; the `importedAs` fallback is skipped when that heading names another current column; Data-step pastes are ignored while a dialog is open; dates in columns with no stored format store as `YYYY-MM-DD`. Scaffold bug: `data.test.ts:310` used a line mark with a quantitative x, which OpenChart refuses, so it becomes `point` at the gate. Gate cleanups: `project.ts` is 333 lines, so replace moves out; `identityField` and the text-entry check are duplicated; `TYPE_OPTIONS` is orphaned.
- 2026-11-29: phase 2 fixes merged (data.test.ts fixture mark `point`; `replaceSource` moved to `src/core/replace-source.ts` (224 lines; project.ts 124); `sourceIdentityField` in project.ts; `isTextEntry` in `src/shared/text-entry.ts`, the union of the three copies, so a select now stands aside for paste and contenteditable="" for undo; `TYPE_OPTIONS` removed). Gate green in 138 s (1,450 tests, 62 e2e). Tagged `grid-phase-2`.
- 2026-11-29: Open decision 1 back to the user with measurements. On studio-phone throttled, a realistic flick (2,000 px/s) runs React Aria at about 30 fps and RevoGrid 4.32.0 at 120 fps; unthrottled, both hold 120 fps. RevoGrid exposes `treegrid` and adds 116 kB gzip. User chose React Aria, with one timeboxed tuning pass (`deliver/data-grid-spike3`); if it falls short of 50 fps, React Aria is taken as measured. The Speed case's bar becomes the realistic flick, and the full-height sweep is informational. User also chose split scaffolds for phases 3 and 4: an opus agent writes contracts and stubs, parallel sonnet agents write the failing tests per file, and scaffold agents skip e2e.
- 2026-11-29: tuning spike met the bar. Profiling showed 57% of scroll CPU in TableLayout walking all 20,000 rows per frame; a windowed subclass took the throttled flick from about 35 to 120 fps (vsync cap) and the full sweep from 8 to 30 fps, keeping gridcells, arrow focus after far scrolls, Shift+arrow ranges, and 39 rows in the DOM. It goes to 3/a as `grid/WindowedTableLayout.ts`; react-aria-components stays at an exact pin because the subclass uses internals.
- 2026-11-29: phase 3 cell-assertion migration landed (sonnet, cherry-picked from 4369f35 as 840070b): 13 test files and the studio and library e2e specs moved to the grid helpers with the same values; refusals now read in the Notification region, edits commit with Enter. Gap found and given to 3/a: `data.setCells` must keep `data.editSource`'s interval refusal ("Row 2 must supply finite interval bounds…" when lower exceeds upper), pinned by `data-operations.browser.test.tsx` "the grid refuses invalid interval bounds on a filtered-out source row".
