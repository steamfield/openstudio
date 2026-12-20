# 04. Data input and the data grid

> **Status:** DONE (2026-11-29): shipped through `plans/archive/sprint-data-grid.md`, phases tagged `grid-phase-1` to `grid-phase-4`, merged to main
> **Technical RFC:** none; the technical design is in the execution plan
> **Execution plan:** [sprint-data-grid.md](sprint-data-grid.md) (critiqued, not started)
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 1 (core editor, no server)
> **Depends on:** 02 (Data step), 20 (project format). Blocks 05 (multi-column series) and 14 (live data).
> **Size:** L
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `NewChart` (New chart, no data yet); `Data` (Data, column menu open); `DataError` (Data, paste not read); `DataMixed` (Column mixing numbers and text); `DataRange` (Data, cells selected and the row menu open); `DataRecipe` (Data, a recipe step broken after a replace); `DataDates` (Dates that read two ways); `DataDialogs` (Filter, stack and sheet dialogs); `ColumnsValues` (Chart type, five series and the Values picker open).

## TL;DR

Accept data the way people have it: an Excel file or a block pasted from a spreadsheet, with formatted numbers, non-ISO dates and one column per series. Replace the paginated input table with a real grid, add transpose, wide-to-long reshape and computed columns, and record every step in a replayable recipe so "replace the data, keep the design" keeps working.

## Problem

### Who

A reporter or analyst whose data is in Excel or Google Sheets. They do not know what "tidy data" means and should not have to.

### What

Authors cannot get an ordinary spreadsheet into a chart without cleaning it in another tool first, so the editor fails at step one for most real data.

### Evidence

| Gap | Where |
| --- | --- |
| Upload accepts `.csv`, `.tsv` and `.json` only. Datawrapper accepts XLSX, XLS, ODS, CSV, TSV, TXT and DBF, plus a Google Sheet link and an external URL | `src/Workbench.tsx:752` |
| A number is detected only if it matches a strict pattern. `1,234`, `$5.2`, `12%` and `1.234,5` all become text | `src/document.ts:42-54` |
| A date is detected only as ISO `YYYY-MM-DD` or a zoned timestamp. `2024`, `Jan 2024`, `3/14/2024` and `Q1 2024` become text | `src/document.ts:20-30` |
| Series must be in long form (`year, company, revenue`). A sheet with one column per company cannot produce a multi-line chart, because a chart takes one value field and one series field | `src/composition.ts:49-54` |
| The grid is one `<input>` per cell, 20 rows per page. No add or delete of rows or columns, no rename, no sort, no range selection, no paste into cells | `src/DataEditor.tsx` |
| Preparation is one equality filter and one aggregate | `src/project.ts:19-26` |
| No transpose, no computed columns, no hide column | whole app |

OpenChart already has the transforms: `FoldTransform` (wide to long), `CalculateTransform`, `WindowTransform`, `FilterTransform` and `AggregateTransform`. The editor uses only the last, through `runTransforms` at `src/project.ts:85`.

### Why now

The chart gallery (RFC 05) is only as useful as the data that reaches it. Wide data is the default shape in newsrooms, and without reshape most of the new chart types would be unreachable from a pasted sheet.

## Solution

### Jobs to be done

When I have numbers in a spreadsheet, I want to paste or upload them as they are and see them understood correctly, so I can move on to the chart.

- **Functional:** Import, check, fix.
- **Emotional:** Trust that the tool read my numbers the way I meant them.

### Core experience

The Data step has a source bar (Paste, Upload, Link, Sample) above a grid. After import the grid shows every column with a detected type and format, for example "Number · 1,234.5" or "Date · MMM YYYY". A column menu changes the type and format, renames, hides or deletes the column, and sorts by it. A toolbar offers "First row is header", "Swap rows and columns", "Stack columns into series" and "Add column".

Every operation after import is appended to a recipe shown as a short list beside the grid ("Stacked 5 columns into company / revenue", "Filtered: year ≥ 2019"). Steps can be removed or reordered. A step created by a control in Visualize, such as choosing several Values columns, appears in the list as owned by that control and is changed there. Hiding a column also keeps it out of anything published (RFC 20). The source rows are never modified by a recipe step, which is the promise the current preparation panel already makes.

#### Entry point

The Data step, which is where "New chart" lands.

#### Happy path

1. The author copies a range from Excel and pastes it onto the page.
2. The grid shows 6 columns. `Year` is detected as a date with format `YYYY`; five company columns are numbers in a `$1,234` format.
3. The five company columns stay as they are. Each becomes a series in Visualize (RFC 05), so nothing needs reshaping.
4. The author presses Proceed. The recipe is empty, because nothing needed changing.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| A column mixes numbers and text | The column is typed as text with "42 of 60 values look like numbers"; the odd cells are marked | Fix cells in the grid, or force the type and accept blanks |
| Ambiguous dates (`03/04/2024`) | A format picker with both readings and the first three parsed values | Choose one |
| Workbook has several sheets | A sheet picker before import | Choose one |
| File is over the limit | The size, the limit and the row count | Trim the file; limits stay at 5 MB and 20,000 rows in v1 |
| A recipe step refers to a column that no longer exists after replacing data | The step is marked broken and the chart keeps its last good data | Remap the column or remove the step |

### What this is not

- Not a data cleaning tool. No joins, no pivot tables, no fuzzy deduplication.
- Not live data. A link is fetched once here; scheduled refresh is RFC 14.
- Not a database client.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | Paste or upload, then a "Check & Describe" grid with per-column type and format, "Swap rows and columns", "First row as label" and "Add column" with spreadsheet-style formulas | Wide data works as is, because each column is a series | Little reshaping; long data needs outside work |
| Flourish | A Data tab with a sheet and column bindings typed as letter ranges ("A-E,G"); help articles for transpose, unpivot and merge | Explicit bindings handle unusual shapes | Letter ranges are easy to get wrong |
| Google Sheets | The source of most data | Everyone knows it | Not a chart publishing tool |

### User expectations

Authors expect paste to work, expect each column to be a series, and expect to be shown how each column was read. OpenStudio should meet all three. It can go further than both products with the recipe list, because OpenChart's transforms are data, so a recipe replays on new data.

## Scope

### Must have (v1)

- [ ] Paste from a spreadsheet anywhere on the Data step
- [ ] Upload CSV, TSV and XLSX with a sheet picker
- [ ] Number detection for thousands separators, decimal commas, currency symbols and percent; date detection for year, month-year, quarter and common day formats, with an explicit picker when ambiguous
- [ ] Grid with virtual scrolling, cell editing, range selection, copy and paste, add and delete rows and columns, rename, hide, and sort
- [ ] First row as header, transpose, stack columns into series
- [ ] Multi-condition filter (equals, not equals, greater or less than, is one of, is empty)
- [ ] Recipe list with remove and reorder; project format version 2 with migration from version 1

### Should have

- [ ] Computed columns with a small formula language
- [ ] One-time import from a CSV URL or a link-shared Google Sheet
- [ ] Find and replace; ODS upload

### Won't have (this version)

- [ ] Merging two datasets. Needs a multi-table model, which RFC 18 introduces for networks.
- [ ] Raising the 20,000 row limit. Revisit after the grid is virtualized and measured.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Real-world import | 18 of 20 spreadsheets collected from public newsroom repos import with correct types and no manual retyping | Fixture suite in `src/__tests__/` |
| Wide data | A sheet with one column per series becomes a multi-line chart in 3 actions or fewer | e2e test |
| Grid speed | Scrolling 20,000 rows by 30 columns stays above 50 fps on the throttled phone profile CI already runs | Playwright trace |
| Replace keeps design | Replacing data replays the recipe with no manual remapping when headers match | Existing replace tests extended |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| Lenient parsing with a visible format beats strict parsing | High | Datawrapper does this; the fixture suite measures false positives |
| Authors rarely need to stack columns by hand once Values accepts several columns (RFC 05) | Medium | Mock test in RFC 02; Stack stays in the grid toolbar for the cases that need it |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Lenient parsing silently misreads a column (US vs European decimals) | Medium | High | Always show the detected format and three parsed samples in the column header; never coerce without a visible format |
| The grid becomes a multi-week project | High | Medium | Use a grid library; do not build selection and clipboard handling by hand |
| An XLSX parser adds hundreds of KB to the bundle | High | Low | Load it on demand when an XLSX file is chosen |
| The recipe model breaks the careful identity and aggregation rules in `src/project.ts` | Medium | High | Port the existing `Preparation` to the new step list first, with `src/__tests__/authoring.test.ts` unchanged and passing, before adding step types |

## Open questions

- [x] Grid library. Decided 2026-11-29: React Aria Components `Table` with `Virtualizer` and our own range selection, with RevoGrid as the fallback if the phase 3 spike fails (`sprint-data-grid.md`, open decision 1). Candidates are Glide Data Grid and TanStack Table with a virtualizer. Decide on range selection, clipboard support, keyboard access, license and maintenance status after a one-day spike.
- [x] Decided 2026-11-29: `read-excel-file` from npm (MIT, `.xlsx` only). XLSX parser choice and its license and distribution terms.
- [x] Decided 2026-11-29: spreadsheet-style, since that is what newsroom authors already type: column names, arithmetic, and Excel function names such as `ROUND` and `IF`, compiled to `CalculateTransform` expressions. The project keeps the formula text the author wrote, so the language can grow without migrating saved charts. Computed columns stay a deferred Should. Formula language for computed columns: OpenChart's `CalculateTransform` expression syntax, or spreadsheet-style formulas as Datawrapper uses?

## Handoff

### For technical planning

**Problem:** only clean, long-form CSV imports correctly.
**Goal:** ordinary spreadsheets import as they are, are reshaped in the editor, and the steps replay on new data.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** real-world import, wide data, grid speed, replace keeps design (targets in the table above).

Where to start:

1. Split `src/document.ts`. Move `importDelimited` behind an importer interface returning `ImportedData`, and add an XLSX importer beside it.
2. Replace `inferField` and `coerceField` (`src/document.ts:42-74`) with a format-aware parser that returns the detected format along with the type. Store the format in field metadata next to `type`.
3. Turn `Preparation` (`src/project.ts:19-26`) into an ordered list of steps that compile to OpenChart `Transform` objects. `prepareRows` already calls `runTransforms`; fold, calculate and filter are additional step types on the same path.
4. Bump the envelope to version 2. `parseProject` rejects any version other than 1 at `src/project.ts:218`, so add a migration there. RFCs 08 and 18 also change the envelope; design version 2 once for all three.
5. Replace `src/DataEditor.tsx` and `src/PreparationPanel.tsx` with the grid and the recipe list.

Technical constraints: Parsing and reshaping run in the browser; today's limits of 5 MB and 20,000 rows are the floor, and the grid stays responsive at that size.

Dependencies: a grid library, an XLSX parser, a date-format parser.

### For design (ce:design)

Experience qualities: obvious, transparent.
Reference products: Datawrapper's Check & Describe for column formats, Google Sheets for grid behavior.
Key interactions: paste, the column header with type and format, the recipe list.
