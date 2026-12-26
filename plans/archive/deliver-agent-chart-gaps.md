# Plan: close the gaps an agent hits making charts for a site

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.4.0/shared/scripts/plan_graph.py
Started: 2026-12-26. Timebox: none. Landing branch: deliver/ax-gaps.
Gate: `rr gate` (about 90s), then `bun run test:release` outside it. Filtered tests: `bun run test -- <path>` for packages, `bun test <path>` for apps/api. Typecheck: `bun run typecheck`.
Runner: rr for the orchestrator's full gate. Lanes run named test files locally.
Worktree setup: `bun install --frozen-lockfile`.
Suppressions: biome-ignore, @ts-expect-error

## Spec

A trial on 26 December made four charts for a Labs article through the MCP server. The charts were quick to make, but a map could not be drawn on the site, titles were attached to the wrong column, and unreadable charts were reported as fine. This plan closes those gaps for agents and for sites that read chart files. The Labs half is `plans/2026-12-26-deliver-studio-chart-gaps.md` in the opendata repository, on `deliver/studio-ax-gaps`.

In scope:
- A site's build can draw a map on bundled boundaries from its chart file.
- `create_chart` takes the value column and operations, so one call makes a finished chart. Its reply names the plotted column for maps too.
- The report warns about category labels that overlap and about a table that hides columns on a phone. It stops warning about color on a chart with a highlight.
- New tables start readable: every column on a phone when they fit, and one number of decimals per column.
- `list_operations` with no arguments is a short index. Schemas come by area or by name.

Out of scope: layered charts, timed sequences on a site, npm publishing, hosted publishing, any change to OpenChart. Two cosmetic faults seen in the trial belong to OpenChart and are follow-ups: a percent map legend prints a separate "%" line, and a table's page count sits against the left edge.
Assumptions: breaking `readChart` (it becomes async) is fine, since Labs is its only user and vendors a packed copy. A saved table keeps the settings it was saved with; new defaults apply only when a table is built.
Error model: a refused `value` or operation refuses the whole `create_chart` call, names what was wrong and saves nothing. A boundary set that fails to load rejects `readChart` with `GeographyLoadError`, whose message a site can show. Report warnings never block a save.

## Contracts (scaffold commit)

    packages/core/src/geography/drawn-map.ts   prepares a map for any renderer: region names, symbol labels, size key

- `drawnMap(map: GeoMapSpec): GeoMapSpec` moves there from `packages/mount/src/map.ts`, so the mount and the reader prepare a map the same way.

- `@openstudio/reader` may import `@openstudio/geography`: the dependency, the lockfile and the boundary test change in the scaffold.

Nothing else is shared between lanes. A lane whose change breaks a test another lane owns reports it, and the orchestrator fixes it when landing.

## Phases

### Phase 1: charts an agent can finish in one call and a site can draw (MVP)

Demo: `openstudio mcp <folder>`, then `create_chart` with `type: "choropleth"`, `value` and `operations`; then `readChart` on the saved file.
Scaffold: 6d7ead03488bc9956046599fa63574a525938912
Test cases: listed as Behavior in each brief. Each lane writes the tests for its own cases, since no lane depends on another's code.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/mcp/, apps/api/tests/mcp/, apps/api/docs/mcp.md, docs/agents.md, apps/web/src/steps/data/, packages/core/src/chart-types/measure.ts, packages/core/src/chart-types/measure.test.ts, packages/core/src/chart-types/value-column.ts, packages/core/src/chart-types/value-column.test.ts | this plan | | opus | merged | deliver/ax-gaps | its tests and typecheck pass |
| b | M | packages/reader/, docs/architecture.md, apps/api/tests/release/reader-package.test.ts | packages/geography/src/load.ts, packages/core/src/geography/attach.ts | | gpt-6.3-astra | merged | deliver/ax-gaps | its tests and a packed copy work |
| c | M | packages/core/src/render-report/, apps/web/src/editor/canvas/design-review.ts, apps/web/src/editor/canvas/design-review.test.ts | packages/core/src/table/phone-fit.ts, packages/core/src/table/static-image.ts | | gpt-6.3-astra | merged | deliver/ax-gaps | its tests and typecheck pass |
| d | M | packages/core/src/table/, packages/core/src/new-chart.ts, packages/core/src/new-chart.test.ts, packages/core/src/chart-types/table.ts, packages/core/src/chart-types/table.test.ts, packages/core/src/chart-types/unit-defaults.ts, packages/core/src/chart-types/unit-defaults.test.ts, packages/core/src/operations/, packages/core/src/project-authoring.test.ts, packages/core/src/changed-parts/, packages/core/src/replace-source.test.ts, packages/core/src/replace-notice.test.ts, packages/core/src/project-format/, packages/core/src/recipe/, packages/core/src/geography/, packages/core/test/, apps/web/src/library/, apps/web/src/steps/visualize/, apps/web/src/steps/publish/, apps/web/src/editor/state/, apps/web/src/editor/commands/, packages/embed/src/ | this plan | | opus | merged | deliver/ax-gaps | its tests and typecheck pass |

#### Lane a brief

- Goal: `create_chart` can make a finished chart in one call, and `list_operations` is cheap to call.
- Interface:
  - `create_chart` gains `value?: string` ("The number column to plot, exactly as the data names it. Omit it only when there is one.") and `operations?` (the shape and handling `duplicate_chart` uses: `readCalls`, `applyCalls`, `replyChanges`).
  - `packages/core/src/chart-types/value-column.ts` holds the rule that turns a value column into operation calls for a chart type, as a pure function. The API applies the calls. It uses existing operations only: `chartType.choose` with an `assignment` for types with roles, and `map.setMeasure` or the symbol size operation for the two map types.
  - `list_operations` takes `area?` or `names?: string[]`.
- Behavior:
  - Order in `create_chart`: type, value, title, operations, query, save. All in memory; any refusal saves nothing and creates no file.
  - `value` with a named type plots that column: the `values` role where the type has one, `y` for `point`, the color for `choropleth`, the size for `symbolMap`. Other roles fill as they do today (`autoAssign` with the value kept), so labels, a line's date and a needed group still come out right.
  - `value` with no `type` keeps the suggested type and plots that column in it.
  - `value` refusals, each naming the column: one that doesn't exist lists the number columns; one that isn't numeric says so; a table (named or the only fit) says a table shows every column; a `spec` or JSON document with no `type` says to use `operations`. Never name a hidden or identity column in a list.
  - `operations` refusals read as `change_chart`'s do, with the call's number and name. Boundary sets load as they do for `change_chart`. Replies list each operation's label and notice after the "Created" line.
  - `measureSummary` covers maps: "price_2019 by state. price_2025, pct_change are available." for a choropleth (color by its match columns), and the size column for a symbol map. Withheld columns keep the whole sentence out, as today.
  - The editor's Data step shows `measureSummary` as the chart's caption, so a map there now reads like the other charts instead of "Choropleth". Keep the sentence right for both readers and test the caption.
  - When `create_chart` was called without `value` and other number columns are available, its note ends with how to choose: "Pass value to plot another." Not on `read_chart` or `change_chart`.
  - `list_operations` with neither argument: grouped by area, each operation's name and the first sentence of its description, then one line on how to get inputs. Under 20,000 characters. With `area`: as today. With `names`: those operations' full entries in the order asked; an unknown name is refused, naming it. Both together are refused.
  - The tool descriptions and `docs/agents.md` say all of this; `change_chart`'s description points at `names`.
- Entry points: `createChart` (csv, rows, columnar, spec, `dataFile` through `apps/api/src/stdio/`, which turns the file into `columnar` or `csv` before the server sees it: check it forwards new arguments unchanged). `measureSummary` callers: grep for them.
- Invalid inputs: `value` empty, unknown, text column, withheld column; `operations` empty, unknown name, refused halfway; `names` empty or unknown.
- Mutations: apply `value` after saving; ignore `value` when no type is named; keep the first number column for a choropleth; save the chart when the second operation is refused.
- Decisions already made: `value` is one column. Several go through `operations` with `chartType.choose`.
- Out of scope: changing which column is picked when `value` is omitted; new operations.
- Done when: `bun test apps/api/tests/mcp` and the two core tests pass, and `bun run typecheck`.
- Review: `lane`, since it changes a public tool contract.

#### Lane b brief

- Goal: `readChart` draws maps that use bundled boundaries.
- Interface: `readChart(text: string): Promise<ReadChart>`, in `src/index.ts` and `public.d.ts`. It exports `GeographyLoadError`. The reader's package gains `@openstudio/geography` as a workspace dependency; the orchestrator has already added it to the manifest and lockfile.
- Behavior:
  - A bundled map (choropleth or symbols) gets its boundaries from `loadGeography` through `attachGeography`, from the saved form (`withoutBundledGeometry`), as `attachedCopy` in `apps/api/src/geography.ts` does. The result's spec is what `embedDocument` gives for the attached project.
  - Every map the reader returns, uploaded ones included, goes through `drawnMap`, so regions and symbols are named as they are in OpenStudio.
  - Only the set a map names is loaded. A chart or table loads none.
  - All the existing refusals still apply, as rejections. An unknown set is still `ProjectFormatError`.
  - The packed copy works outside the workspace: installed in an empty folder with only its own dependencies, it reads a US states map and a US counties map under Node. Atlases are separate chunks loaded on demand, so reading a bar chart doesn't parse them.
- Entry points: `src/index.ts`, `public.d.ts`, `apps/api/tests/release/reader-package.test.ts` (calls `readChart` without awaiting, inside strings typecheck can't see, and pins the packed files and exports), `scripts/pack.ts` (one `--outfile` today; splitting needs an output folder), `README.md`.
- Invalid inputs: a bundled map whose file carries other geometry under the bundled id (the named set wins), a set that fails to load, a map with no matched place.
- Mutations: skip `drawnMap`; attach without stripping carried geometry; load every set up front.
- Decisions already made: one async function, not a second one for maps.
- Out of scope: simplifying boundaries, timed sequences, any change under `packages/geography` or `packages/core`.
- Done when: `bun run test -- packages/reader` passes, `bun run pack:reader --out <temp folder>` gives a package that passes the outside check, `bun test apps/api/tests/release/reader-package.test.ts` passes with the two maps added to it, and `bun run typecheck`.
- Review: `lane`, since it changes a published package's contract.

#### Lane c brief

- Goal: the report tells an agent when a chart or table can't be read.
- Interface: new checks are ordinary `SizeReport['checks']` entries with severity `warning`, a message that says what is wrong at that size, and the operation that fixes it. Each rule is its own module in `packages/core/src/render-report/`.
- Behavior:
  - `labels.overlap`: category labels on a vertical band axis spaced closer than their line height. The message counts the labels and gives a height that would fit them, rounded up to 10 px and no more than `CHART_HEIGHT_RANGE.max`; past that it says to keep fewer rows. Name `layout.setHeight` and `recipe.setFilter`. 51 states at 766 x 500 warns; 15 doesn't. Small multiples are checked per panel. A number or date axis never warns, nor does an axis whose labels OpenChart already thinned.
  - `table.hidden-columns`: at a size where the table shows some columns only behind a row's details. The message names up to five hidden headings, then counts the rest, and names `table.setPhoneLayout` and `tableColumn.setPriority`. Withheld column names never appear.
  - `color.crowded` is dropped when the color channel has a highlight, because the highlight is what it asks for. It stays otherwise. The editor's own review (`design-review.ts`) runs the same diagnosis: both use one exported rule.
- Entry points: `chartReport` (single chart and small multiples), `tableReport`, `designReview`.
- Invalid inputs: a chart with one category, a horizontal band axis, a table with no columns, a table whose layout is `scroll`.
- Mutations: count every tick axis, not only band axes; warn at every size; drop `color.crowded` always; list visible columns as hidden.
- Decisions already made: warnings, not automatic height changes.
- Out of scope: OpenChart, table defaults (lane d), `apps/api` (report any test there the new warnings break).
- Done when: the tests in `packages/core/src/render-report` and for `design-review.ts` pass, and `bun run typecheck`.

#### Lane d brief

- Goal: a new table can be read as it starts.
- Interface: two new pure modules. `packages/core/src/table/starting-layout.ts` picks the phone layout and priorities from a table's columns and rows. `packages/core/src/table/starting-decimals.ts` gives a number column its format or nothing. Everything that builds a table calls them.
- Behavior:
  - A new table uses `mobileLayout: 'scroll'` when its columns fit the phone width without scrolling, by `overflowsPhone`'s measure over its first page of rows. Otherwise `priority`, with the first two columns shown. `tableProject` and the table build give the same answer for the same data.
  - A number column with fractions and no unit format gets one format from its values: as many decimals as the longest, at most two, with thousands separators. Whole-number columns keep the automatic format, and so does a column whose smallest nonzero size would round to zero. Identity and hidden columns are left alone.
  - `pendingTableProject` has no columns, so it keeps `priority` and no formats. When its data arrives (`importedTable` in `operations/import-open-data.ts`), a layout still on `priority` is replaced by the imported table's own starting layout; an author's `scroll` or `cards` stays.
  - Opening a saved table changes nothing in it. A type switch builds a table afresh, as today: the layout is chosen again, and a column whose stored format is set keeps it.
- Entry points: `tableProject`, `newChartFromText`, `pendingTableProject`, `importedTable`, `tableBehaviors.table.build`, `tableUnits`, `withUnitDefaults`. Replacing data in a table that already has columns keeps its settings.
- Invalid inputs: no rows, one column, 20,000 rows (measure only the first page; decimals may scan all rows once), non-finite numbers, numbers held as text, a very long heading.
- Mutations: treat the empty placeholder as fitting; overwrite an author's `scroll` on import; take the decimals from the first row only; format a whole-number column.
- Decisions already made: existing tests that pin the old defaults change; list them in the report.
- Out of scope: OpenChart, chart number formats, the report, `apps/api` and `apps/site` (report any test there the new defaults break).
- Done when: the tests for every file changed pass, and `bun run typecheck`.

## Log

- Plan critique (2026-12-26): six findings on this plan, all applied. Lane c was split into warnings and table defaults; lane b took the release test and a lane review; a pending table's default layout and the type-switch rule are now written down.
- Lane a review: four blocks and a follow-up. Fixed: `value` is reserved before the named type is built; a spec that already plots it is left alone; maps whose symbols have their own rows; a refused operation keeps its call number; a table made by an operation is not called a suggestion. Rejected: carrying an authored width when the measure changes, since the editor's column picker drops it too.
- Gate: the embed's chart file grew 8 kB, because the mount imported one text helper from `sequence.ts`, which brings the whole report. The helper now has its own file and the embed is its old size.
- Final review: one block and two follow-ups, all fixed. The hidden-column warning also fired for the cards layout, which shows every column. A misspelled `value` could be refused for a reason of the named type instead. `tableReport` had a default project only tests used.
- Exercise: one `create_chart` call each made a map, a bar chart and a table with the asked column; each warning's suggested fix cleared the warning.

## Follow-ups

- Percent and dollar map legends print the symbol on its own line: tryopendata/openchart#258.
- A table's pagination row sits 16 px outside its cells: tryopendata/openchart#259.
- `create_chart` refuses grouped and stacked types for wide data: steamfield/openstudio#67.
- A symbol map's size key can cover part of the map on a phone. OpenChart chose this in tryopendata/openchart#202.
