# Plan: a gallery of 18 named chart types, assigned from Columns (RFC 05)

Product plan: [05 Chart type gallery and catalog](05-chart-catalog.md). Technical RFC: [technical/05-chart-catalog.md](technical/05-chart-catalog.md) (reviewed). Design boards: `ChartType`, `ChartTypeTags`, `ColumnsRoles`, `ColumnsValues`, `Pickers`, `NoData`, `Phone`, `PhoneSheets`, `DataRecipe` on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), mirrored in `plans/design/mocks/`. Index of all plans: [README.md](README.md).

Skill: sprint. Profile: sprint. On resume, re-read shared/lane-dag.md before anything else. Lanes run on Codex through foreman (see Delegation), not Claude subagents.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.9/shared/scripts/plan_graph.py
Started: 2026-11-29 (epoch 1796005417), landing branch cut from main at b3e10fb (OpenChart 9.3.0); plan written against b41259a. Timebox: none. Landing branch: sprint/chart-catalog, cut from main, in the landing worktree `/Users/riley/Projects/openstudio/.claude/worktrees/chart-catalog` (created at the phase 1 scaffold).
Gate: `bun run lint && bun run typecheck && bun run test && bun run test:e2e` (140 s at b41259a per sprint-data-grid.md; re-time at the phase 1 scaffold and record it in the Log). Filtered tests: `bun run test -- <file-substring>` and `STUDIO_TEST_PORT=<port> bunx playwright test <spec> --project=studio-desktop -g "<name>"`. Typecheck: `bun run typecheck`.
Runner: plain commands. Each lane has its own `STUDIO_TEST_PORT` (column "Done when"), from 6381 up, so two e2e runs never share a port or a `test-results-<port>` folder. (sprint-data-grid.md uses 6341 up and sprint-tables.md 6361 up.)
Worktree setup: `ln -s /Users/riley/Projects/openstudio/node_modules node_modules`.
Suppressions: biome-ignore, @ts-expect-error, test.fixme
Manifests: bun.lock
Tags: `catalog-phase-N`, since this repo already has `phase-1` to `phase-4`, `ops-phase-N` and `grid-phase-N`.
Regressions: when a lane review's fixes need tests and the lane's test files are read-only, widen that lane's Owns with one new `<area>-regressions` test file and log it, rather than merging the fix untested.
Progress (updated at every landing, here and in RFC 05's row of plans/README.md): phases 1 to 3 of 5 tagged (`catalog-phase-1`: registry, derivation, assignment, suggestions, tile grid and thumbnails; `catalog-phase-2`: the Chart type tab with Columns, suggestions and the gallery, and new charts opening on a suggestion; `catalog-phase-3`: several Values as one Columns-owned stack, the Values multi-select, and small multiples).

Sprint profile: the plan critique already ran (deliver's opus critique, 8 findings applied, see Log), so step 3 does not rerun it. Lane reviews cover every `gpt-6.1-sol` lane and any lane touching operations, saved files or history; no phase boundary review; one final review on the whole diff, no fix review. The run ends at the tagged landing branch; merge to main or push only when the user asks. Agents read this file at its absolute path in the landing worktree, `/Users/riley/Projects/openstudio/.claude/worktrees/chart-catalog/plans/sprint-chart-catalog.md`.

Rules every lane brief carries (paste them with code-shape.md's Part 2 block):
- Styling, in this order: Tailwind token utilities; then an `@utility` or `@layer components` recipe in `src/styles/app.css`; then `style` only for values known at run time. Every value lives in `src/styles/tokens.css`; `src/styles/design-rules.test.ts` enforces it and must stay green. Interface work follows `DESIGN.md` and the boards named in the brief: the chart-type tile has a `line` edge, a monochrome thumbnail and an `accent` edge when selected; no primary button on the Chart type tab; Datawrapper's words for labels ("Chart type", "Labels", "Values", "Group by"); no native select.
- Build UI from the primitives in `src/ui/index.ts` (React Aria Components underneath) and read editor state through `useEditor()`. No new primitive except `TileGrid` (1/d), and no new primitive without a line in your choices report.
- Every change to the project goes through an operation in `src/core/operations/` and the editor's `apply` or `applyInDialog`; `src/editor/commands/one-path.test.ts` fails on any other write. A new control is a new operation, with a label test.
- Tests first: the scaffold has written the contracts, the failing unit and browser integration tests, the few failing e2e cases, and helper stubs (`src/test/` for browser tests, `e2e/support/` for e2e). Make them pass; add cases, do not weaken any. Follow `.claude/rules/testing.md` and `docs/testing.md`; watch each new test fail once and say in the handback what you broke.
- Vitest has two projects, both run by `bun run test`: `core` runs unit tests (`src/**/*.test.ts`) in node with no DOM; `app` runs browser integration tests (`src/**/*.browser.test.tsx`) in headless Chromium, mounting the real app with `renderStudio({ hash?, project?, viewport? })` from `src/test/studio.tsx` and driving it with the returned `userEvent`. Phone behavior uses `viewport: { width: 390, height: 844 }`. Playwright (`e2e/*.spec.ts`) runs against the built app with `STUDIO_TEST_PORT` set, only for a real reload, two tabs, a real file upload or download, deployment wiring, or layout and speed measured on the built app; each new case names its boundary.
- No new suppressions: no `biome-ignore`, `@ts-expect-error`, `test.fixme`, and no `.skip(` beyond the existing per-project `test.skip(info.project.name ...)` filters in Playwright specs.
- JSDoc on every export, with `@throws`. Files under about 250 lines, functions under about 40. No `utils` or `helpers` files; name a module for what it does.
- Must survive, unless a test is named in this plan as rewritten: the undo label of every chart type change ("Change chart type to …"); the evaluation cases in `src/core/evaluation/cases/` (only `revenue-to-bars.json` changes, see Decisions); the repeats refusal on every path (a Chart type pick and a Data edit); a saved file's chart opens with the chart it was saved with; the library's stored type labels still map to a sketch; every test passing at b41259a.
- `src/core/` imports nothing from outside `src/core/` except `@opendata-ai/openchart-core`, `@opendata-ai/openchart-engine` and `d3-dsv`, and uses no browser global; `src/core/core-boundary.test.ts` enforces it. `src/core/chart-types/` imports only `core/document`, `core/composition`, `core/spec-kind`, types from `core/chart-type` (`ChartTypeId`) and `core/operations/types` (`OperationName`), and OpenChart; phase 3 adds `core/recipe` for assign.ts. `markOf` lives in `chart-types/shape.ts` and `core/chart-type.ts` re-exports it, so `core/chart-type.ts` → `derive.ts` → `shape.ts` has no runtime cycle.

## Delegation

Every lane, test lane and review runs as a Codex run through foreman (`~/.claude/skills/foreman/SKILL.md`; run `foreman guide` once per session, then `foreman guide supervise` and `foreman guide review` before the first landing). Models: `gpt-6.1-sol` (not 6.2) for lanes that need judgment, `gpt-6.1-terra` for lanes the tables settle; the Model column names one per lane. Reviews run read-only on `gpt-6.1-sol`. The orchestrator keeps the scaffold, triage, landing and every unresolved decision.

Each lane's contract is `foreman guide contract` (test lanes: `foreman guide contract tests`) copied to the session scratchpad and filled from the lane's row and brief: Goal from the brief's Goal, Interface from Contracts, Scope's May change from Owns, Locked from Tests, Acceptance from Done when and the brief's Behavior. Start it with `foreman start catalog-<phase>-<lane> --new-worktree --setup "ln -s /Users/riley/Projects/openstudio/node_modules node_modules" --contract <path> --write --model <model> --wait`, from the landing branch, in the background. The contract's Read first section lists these files by absolute path, and the delegate says in its hand-off that it read each one, or the lane is not accepted:

- Every lane: `/Users/riley/Projects/openstudio/.claude/worktrees/chart-catalog/plans/sprint-chart-catalog.md` (Contracts, Decisions, its phase and its brief), `/Users/riley/Projects/openstudio/.claude/worktrees/chart-catalog/.claude/rules/testing.md`, `/Users/riley/Projects/openstudio/.claude/worktrees/chart-catalog/docs/testing.md`, `/Users/riley/Projects/openstudio/.claude/worktrees/chart-catalog/docs/architecture.md`, `/Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.9/shared/code-shape.md` (Part 2), and the shared rules block above, pasted in.
- Test lanes add `/Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.9/skills/writing-tests/SKILL.md`.
- Chart family and derivation lanes (1/a, 1/b) add `/Users/riley/.claude/plugins/cache/opendata-skills/openchart/1.1.7/skills/openchart/SKILL.md` for the spec shapes.
- Lanes that write operations, refusals or the file format (1/c, 2/a, 2/c, phases 3 to 5) add `/Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.9/skills/handling-errors/SKILL.md`.
- Interface lanes (1/d, 2/b, 3/b, 4/a) add `/Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.9/skills/design/SKILL.md`, `/Users/riley/Projects/openstudio/.claude/worktrees/chart-catalog/DESIGN.md` and the boards the brief names in `/Users/riley/Projects/openstudio/.claude/worktrees/chart-catalog/plans/design/mocks/`.

Each brief in this plan is the contract's plan: numbered steps in order, the files each step touches, and the check that ends it. A delegate question that the plan does not answer goes back as `foreman defer` and to the user, never a guessed answer. Before landing, the orchestrator reads the diff and `git status` in the run's worktree, runs the lane's Done when and the gate itself, and archives the run after the merge.

## Spec

An author picks one of 18 named chart types from a grouped gallery, with arrow keys or the mouse, and assigns columns to the type's roles (Labels, Values, Group by, End, X, Y, Size) in a Columns section above it. Tiles the data cannot make are dimmed with a reason that keyboard and screen reader users reach too. A new chart made from pasted or imported data opens on its first suggestion, undoable in one step. Later phases add several Values columns as series, safe switching that keeps notes and settings, a question that narrows suggestions, one-click fixes for repeated categories, and the Should types. Users are newsroom authors; the assistant (RFC 19) and scripts (RFC 16) get the same operations.

In scope (RFC 05 phases 1 to 4; this plan's phases 1 and 2 are the RFC's phase 1):
- The registry in `src/core/chart-types/`: 18 Must types, each with roles, a fit rule, a build function and a gallery group (phase 1).
- `chartType` derived from the spec by one decision table, re-derived on every v2 read (phases 1 and 2).
- Automatic column assignment and a fixed suggestion ranking (phase 1).
- `TileGrid`, the gallery's keyboard grid primitive, and the 18 thumbnails from the `ChartType` board (phase 1).
- The Chart type tab: Columns, suggestions as a row, grouped tiles, the refusal line; `chartType.choose` widened, `columns.set`, `chartType.applyFirstSuggestion`; new charts open on their first suggestion (phase 2).
- Several Values as a Columns-owned stack step, and small multiples for line, column, pie and donut (phase 3; needs RFC 04 phase 4, see "RFC 04 work that phase 3 needs").
- Safe switching (`carryOver`), the question select, the repeats fixes on the tab, the Data notice row and a canvas banner, and a Publish check for too many slices or categories (phase 4).
- Should types: the election donut now; waterfall, dual axis, arrow plot, bullet bars, bar list and beeswarm as RFC 21 verifies them (phase 5).

Out of scope:
- Refine. Every `refine` list stays empty; RFC 06 phase 1 fills them and removes Refine's field pickers; RFC 06 phase 2 replaces `mark.setAreaComparison` with `mark.setStack`. `axis.setField`, `axis.setIntervalEndpoint`, `colors.setField` and `mark.setSmallMultiples` stay registered and untouched.
- Maps (RFC 08). `map` and `custom` stay ids with no tile.
- Widening `SupportedSpec` before phase 5.
- Hole size for donuts (waits for tryopendata/openchart#146).

Assumptions (defaulted; the user can override):
- Tile names follow the `ChartType` board, which wins over the RFC's examples: Bar, Stacked bar, Grouped bar, Split bars, Lollipop, Dot plot, Range plot; Column, Stacked column, Grouped column; Line, Area, Stacked area; Pie, Donut; Histogram; Scatter; Table. Undo labels read "Change chart type to Stacked bar".
- `CHART_TYPE_LABELS` keeps today's strings for today's ids ("Bar chart", "Line chart", "Area chart", "Scatter plot", "Lollipop chart", "Range chart", "Histogram", "Table", "Map", "Custom chart") and adds "Stacked bar chart", "Grouped bar chart", "Split bar chart", "Dot plot", "Column chart", "Stacked column chart", "Grouped column chart", "Stacked area chart", "Pie chart", "Donut chart".
- Ports 6381 to 6399 belong to this plan.

Error model:
- Operations never throw to a control (RFC 20's model, unchanged): `applyOperation` returns `{ ok: false, reason, message }`; a refusal leaves the project as it was and shows its sentence. Refusals are `OperationRefusedError`; a build that cannot use the assignment throws `CompositionError`, which `chartType.choose` and `columns.set` turn into a refusal with the same sentence and the cause kept (today's `applyComposition` pattern, `src/core/operations/chart-type.ts:120-130`).
- Fit is computed, never thrown: `fits(profile)` returns a reason or undefined; the dimmed tile shows it and it is the refusal sentence when an agent chooses that type anyway.
- Derivation never fails: a shape no row of the decision table expects derives to `custom`, which renders and shows the Custom chart notice. An unknown or stale stored `chartType` is never an error; it is re-derived on read.
- A build function that throws anything other than `CompositionError` is unexpected: `apply.ts` reports `UNEXPECTED_FAILURE_MESSAGE` with the cause kept (`apply.ts:46-52`), and `run-operation.ts` logs it once. Nothing in `src/core/chart-types/` catches.
- The first suggestion on a new chart is a convenience: it runs through `applyInDialog`, so a refusal (no suggestion builds, or a viewer tab) leaves the table with nothing shown, and an unexpected failure is logged once by `run-operation.ts` and also shows nothing; the author picks a type themselves.
- Each refusal has exactly one surface: the tab's alert line for a pick or a Columns change (`CommitAlert`), the editor notice row for a Data edit (phase 4 adds the fixes there), a canvas banner for an opened file whose rows already repeat (phase 4).

### Decisions, each with what was checked

- Matching is one decision table, `typeOfShape(shape)` in `src/core/chart-types/derive.ts`, implemented in the phase 1 scaffold, instead of a `matches` function on each entry. The RFC already calls matching "a decision table, not one rule per entry"; with one function, "exactly one type matches each shape" holds by construction, the table is one contract every lane reads, and the two family lanes never depend on each other's `matches`. `ChartTypeDef` has no `matches`. The exactly-one test becomes "every build output and every fixture derives to the expected id".
- The RFC's phase 1 is two phases here. Its operations and every browser test need the registry's `build` functions, and its four lanes would wait on each other (lane-dag: a lane never waits on a sibling). Phase 1 builds the registry, assignment, suggestions, the tile grid and thumbnails, all testable alone; phase 2 wires them into the tab. Phase 1's demo is the specimen page and the registry's node tests.
- `deriveChartType` (`src/core/chart-type.ts:59-63`) switches to the registry in the phase 2 scaffold, not in phase 1. Switching earlier breaks today's gallery: `updateSpec` re-derives on every change (`src/core/project.ts:112`), so the revenue sample's bars would read as `grouped-column` while the old gallery's tiles compare against composition ids.
- `revenue-to-bars.json` cannot keep `"/chartType": "bar"`. The revenue fixture is a line with `color: company` and 30 rows of year by company (`src/core/evaluation/fixtures/revenue.studio.json`). Keeping Group by makes a bar with a series, which the decision table reads as Stacked or Grouped bar; dropping it makes years repeat, which `assertCompositionObservations` refuses. The case becomes `{ "type": "grouped-bar" }` with `"/chartType": "grouped-bar"` and `"/spec/mark": "bar"`, and a node case pins that `bar` on the revenue fixture is refused with the repeats sentence. Plain Bar and Column have no Group by role, so a type always derives to itself. `revenue-bars.studio.json` (vertical bar, `color: company`, `stack: null`) re-derives to `grouped-column` on read; its case `revenue-bars-to-lines.json` asserts only `line`, and keeps its expectations.
- A new chart opens on its first suggestion through the opening history state, not `startEditorChart`. Pasted or uploaded data on the new-chart screen goes through `useStartChart` in `src/library/NewChartScreen.tsx:94-115` (`createChart`, then `location.hash`), not `src/editor/commands/start-chart.ts:88`. Both start paths for delimited data (that one, and the editor import's `startNew(project, delimited)` in `src/editor/commands/commands.ts:174-178`, which already passes `showChartType` to `openHash`, `EditorProvider.tsx:230-233`) set `history.state.firstSuggestion = true` (details under phase 2). A hook in `src/editor/first-suggestion.ts`, called from `EditorProvider`, runs once when the chart session is ready: it clears the flag with `history.replaceState` and calls `applyInDialog({ name: 'chartType.applyFirstSuggestion', input: {} })` (no notice on refusal), so the table that `tableProject` made is the history's first entry and Undo returns to it. A reload never re-applies it. Samples, duplicates and JSON imports set no flag and keep their type.
- `chartType.applyFirstSuggestion` applies the first suggestion whose build succeeds, not only the first in the ranking: a pasted long table (year, company, revenue) has repeats for some types, and "Choose a chart type." should mean nothing fits at all.
- Optional roles are filled by `autoAssign` only when needed: Group by (min 0 on Line, Area, Lollipop, Dot plot, Scatter) is filled only when Labels values repeat and the first unassigned text column makes every Labels and Group by pair unique. So a pasted year, company, revenue table opens as a Line with Group by company.
- Fit counts the columns an author could assign: `profileColumns(spec)` profiles the visible fields of `encodingRows(spec)` typed by `fieldType`, today's `columnCounts` (`gallery.ts:84-92`), so authored transform outputs count (the browser case "suggestions can use an authored transform output", `src/steps/data/authoring.browser.test.tsx:91`). It is pure and never throws; it does not call `prepareSpec`, whose `checkVisualization` throws when a step is left out (`src/core/prepare-spec.ts:118-150`). Until phase 3 no Columns-owned step exists, so the prepared rows are the author's columns. Phase 3, which adds the Columns stack, changes it to profile `runRecipe(project.source, Data-owned steps)` with the spec's authored transform, so the stack's key and value columns never count; `runRecipe` is the recipe's own runner and runs no visualization checks.
- Suggestions (phase 2) are the row from the `ChartType` board, from `suggestChartTypes`; the question select arrives in phase 4 with `suggest.ts`'s question filter. `Suggestions.tsx` is rewritten in phase 2, not phase 3 as the RFC lists, because phase 2 retires `chartType.applySuggestion` and `recommendCompositions`, which it calls today (`Suggestions.tsx:36-39`).
- The e2e rewrites move to phase 2. `e2e/studio.spec.ts:96-98` chooses the "Categories" and "Measure" role selects and `:170-179` the "Date" select, which phase 2 removes, so they break in phase 2, not phase 3.
- Repeated-category fixes (phase 4) are lists of existing operations run through `applyAll` (`src/core/operations/repeat-fixes.ts`); the earlier `columns.sumRepeats` operation was dropped when phase 4 was re-checked.
- Thumbnails copy the path data from the `ChartType` board (`plans/design/mocks/ChartType.dc.html`, one SVG per tile), so they are not a new batch of drawings.
- `chartTypeDef('map' | 'custom')` returns undefined; `chartType.choose` refuses those ids with "Choose a chart type from the gallery."
- Engine facts the RFC checked against 9.2.2 hold on 9.2.3 (a patch with the watermark rebrand and bar label timing); phase 1's build test validates and compiles each type on the installed engine.
- Integration with RFC 04's branch: `deliver/data-grid` (phases 1 to 3 landed there, not on main) also edits `src/core/new-chart.ts`, `src/core/operations/registry.ts`, `src/core/project.ts`, `src/library/NewChartScreen.tsx`, `src/steps/data/authoring.browser.test.tsx` (moved to grid helpers) and `e2e/studio.spec.ts`. Phases 1 and 2 cut from main as it is; the phase 2 scaffold and lanes keep their edits to those files to the hunks named in the briefs, and whichever branch merges to main second resolves the merge. Phase 3 starts only after RFC 04 phase 4 is merged to main and main is merged into `sprint/chart-catalog`.

### RFC 04 work that phase 3 needs (for the grid session)

Phase 3 (several Values) builds on RFC 04 phase 4's stack step. `plans/sprint-data-grid.md` on `deliver/data-grid` already lists items 1 to 4 under "Requirements from RFC 05 (added 2026-11-29)"; this plan does not edit it. Status checked on `deliver/data-grid` at 31e804e:
1. `recipe.stack` (grid 4/b) accepts `owner: 'columns'`; a Columns-owned stack always sits after every other non-summary step and before the summary; `recipe.moveStep` (4/c) refuses to move it, and `recipe.removeStep` refuses to remove it, with "This step is managed in Columns." Pending (grid phase 4).
2. `data.deleteColumn` and `data.setColumnHidden` refuse a column a Columns-owned step reads with "Rate is a value in Columns. Remove it there first." Done in grid 3/c (`src/core/operations/source-columns.ts:106` on that branch).
3. `brokenSteps` reports a broken Columns-owned step, and the replace notice says "1 column in Columns is missing: Rate. Choose its values again in Chart type." Pending (grid scaffold 4).
4. 4/a's `withDataSteps` change keeps refusing a second summary (`src/core/project-format/parse.ts:53-54` allows one); the phase 4 Sum and Average fixes rely on it. Pending (grid 4/a).
5. New, not yet in the grid plan: the placement rule in item 1 is a pure exported function in `src/core/recipe/` (for example `withColumnsStack(recipe, step | null): RecipeStep[]`, which inserts, replaces or removes the one Columns-owned stack at its position), called by both `recipe.stack` and this plan's `columns.set`, so the rule has one owner and `columns.set` never calls another operation.
6. New, not yet in the grid plan: `renameColumn` (`src/core/rename-column.ts`) renames a column inside a Columns-owned stack's `columns`. The grid's 3/c log already notes the stack step must be renamed; this makes Columns-owned stacks part of it.
7. New, not yet in the grid plan: grid 4/b's `StackStep` contract keeps `{ kind: 'stack'; columns; key; value }` as scaffold 4 states, since phase 3 writes it directly.

The hand-over note for the grid session is in the shared notes folder (`rfc05-phase3-deps.md`).

## Contracts (scaffold commit)

Layout after this run. Each scaffold adds its own stubs; lanes own the files named.

    src/
      core/chart-types/types.ts          ChartTypeDef, RoleDef, RoleId, ColumnAssignment, ColumnProfile, ChartShape, GalleryGroup, RefineSection; types only (scaffold 1)
      core/chart-types/registry.ts       CHART_TYPES (ordered, static metadata joined with each family's behavior), GALLERY_GROUPS, chartTypeDef(id); wiring and data only (scaffold 1)
      core/chart-types/shape.ts          chartShape(spec) and seriesField(chart): the five facts derivation reads (scaffold 1, implemented)
      core/chart-types/derive.ts         typeOfShape(shape) and deriveType(spec): the decision table (scaffold 1, implemented)
      core/chart-types/build-base.ts     chartBase, roleField, requireRole, roleChannel, rowKeyOf, keyEncoding: what every build shares (scaffold 1, implemented)
      core/chart-types/bars.ts           fits and build for the seven Bars types (1/a)
      core/chart-types/columns.ts        fits and build for the three Columns types (1/a)
      core/chart-types/lines.ts          fits and build for Line, Area, Stacked area (1/b)
      core/chart-types/parts.ts          fits and build for Pie, Donut (1/b)
      core/chart-types/distribution.ts   fits and build for Histogram (1/b)
      core/chart-types/points.ts         fits and build for Scatter (1/b)
      core/chart-types/table.ts          fits and build for Table, from today's composeTable (1/b)
      core/chart-types/assign.ts         profileColumns, autoAssign, readAssignment, checkAssignment (1/c; phase 3 adds stacked Values)
      core/chart-types/suggest.ts        suggestChartTypes(profile, question?) (1/c ranking; phase 4 adds the question)
      core/chart-types/carry-over.ts     carryOver(previous, next) (scaffold 2 stub returning next; phase 4)
      core/chart-type.ts                 ChartTypeId, CHART_TYPE_LABELS, markOf, deriveChartType re-exported from the registry (scaffold 1 widens ChartTypeId and labels; scaffold 2 switches derivation)
      core/composition.ts                keeps visibleFields, encodingRows, encodingFields, fieldChannel, CompositionError, assertCompositionObservations; compose, compositionNames, CompositionRoles, defaultRoles go after phase 2 lands (phase 2 inline cleanup); phase 4 adds RepeatedObservationsError
      core/operations/chart-type.ts      chartType.choose (widened), chartType.applyFirstSuggestion (scaffold 2, implemented)
      core/operations/columns.ts         columns.set (scaffold 2, implemented for one column per role); columns.setSmallMultiples and stacked Values (phase 3)
      core/operations/repeat-fixes.ts    repeatFixes (phase 4): Sum, Average and Show a table as operation lists
      core/project-format/parse.ts       re-derives chartType on every v2 read (2/c)
      ui/TileGrid.tsx                    one React Aria GridList per group of tiles (1/d)
      shared/ChartThumbnail.tsx          the 18 tile drawings and map and arc (1/d)
      library/ChartThumb.tsx             sketchFor over the registry's labels (2/c)
      steps/visualize/chart-type/ChartTypeTab.tsx   wiring: CustomChartNotice, ColumnsSection, Suggestions, TypeGallery, CommitAlert (scaffold 2)
      steps/visualize/chart-type/ColumnsSection.tsx the Columns pickers for the current type (2/b)
      steps/visualize/chart-type/TypeGallery.tsx    the grouped tiles on TileGrid (2/b)
      steps/visualize/chart-type/Suggestions.tsx    the suggestion row (2/b; phase 4 adds the question)
      steps/visualize/chart-type/CommitAlert.tsx    the tab's refusal line (scaffold 2 shows the message; phase 4 adds the fixes)
      steps/visualize/chart-type/ValuesPicker.tsx   several Values (phase 3)
      editor/first-suggestion.ts         applies the first suggestion once on a new chart's first open (2/c)

Deleted in phase 2: `CompositionFields.tsx`, `useCompositionRoles.ts`, `roles.ts`, `gallery.ts` and `gallery.test.ts` in `src/steps/visualize/chart-type/` (scaffold 2; 2/a re-adds the kept cases), `pickedSpec`, `suggestionSpec` and `TILE_NAMES` in `core/chart-type.ts`, `chartType.compose` and `chartType.applySuggestion` (scaffold 2), and `compose`, `compositionNames`, `CompositionRoles`, `defaultRoles`, `isComposition` in `core/composition.ts` once nothing calls them (inline after phase 2's lanes merge).

### Types (`src/core/chart-types/types.ts`, scaffold 1)

```ts
/** A chart type the project records: one of the 18 gallery types, `map`, or `custom`. Defined in core/chart-type.ts. */
export type GalleryTypeId =
  | 'bar' | 'stacked-bar' | 'grouped-bar' | 'split-bars' | 'lollipop' | 'dot' | 'range'
  | 'column' | 'stacked-column' | 'grouped-column'
  | 'line' | 'area' | 'stacked-area'
  | 'pie' | 'donut' | 'histogram' | 'point' | 'table';
export type GalleryGroup = 'Bars' | 'Columns' | 'Lines and areas' | 'Parts of a whole' | 'Distribution' | 'Correlation' | 'Tables and maps';
export type RoleId = 'labels' | 'values' | 'end' | 'groupBy' | 'x' | 'y' | 'size';
/** One picker in Columns. `accepts` is in preference order; autoAssign tries types in that order. */
export interface RoleDef {
  id: RoleId; label: string; accepts: readonly FieldType[]; min: number; max: number;
  /** Two or more columns in this role become one Columns stack step. False for every role until phase 3. */
  stacks: boolean;
}
/** Columns assigned to each role, in order. An absent or empty role is unassigned. */
export type ColumnAssignment = Partial<Record<RoleId, string[]>>;
/** The columns an author could assign, in data order, with their counts. */
export interface ColumnProfile {
  columns: readonly { field: string; type: FieldType }[];
  numbers: number; texts: number; dates: number;
}
/** What derivation reads from a spec. */
export interface ChartShape {
  kind: 'chart' | 'table' | 'map';
  mark: string | null;                  // markOf, null for a table or map
  orientation: 'horizontal' | 'vertical' | 'other';
  series: boolean;
  stacked: boolean;
  facet: 'column' | 'facet' | 'row' | null;
  /** Arc only: whether the sweep is a full circle (no startAngle/endAngle, or a 2π span). */
  fullSweep: boolean;
  /** Arc only: innerRadius above zero. */
  hole: boolean;
  /** Point marks only: one positional axis is nominal or ordinal. */
  categoryAxis: boolean;
}
export type RefineSection = 'axes' | 'colors' | 'labels' | 'bars' | 'lines' | 'areas' | 'slices' | 'points' | 'sorting' | 'legend';
/** The part of a type each family module implements. */
export interface ChartTypeBehavior {
  /** Why `profile` cannot make this type, as the tile shows it ("Needs two numeric columns"), or undefined. */
  fits(profile: ColumnProfile): string | undefined;
  /**
   * The spec for this type from `spec`'s data and settings and `assignment`.
   * @throws {CompositionError} With a sentence when the assignment cannot build this type.
   */
  build(spec: SupportedSpec, assignment: ColumnAssignment): SupportedSpec;
}
/** One named chart type: static metadata from the registry plus its family's behavior. Nothing here is saved. */
export interface ChartTypeDef extends ChartTypeBehavior {
  id: GalleryTypeId;
  name: string;            // tile name and undo label: 'Stacked bar'
  plural: string;          // refusal subject: 'Stacked bar charts', 'Pie charts', 'Range plots'
  group: GalleryGroup;
  roles: readonly RoleDef[];
  /** Which encoding channel each role writes; readAssignment reads them back. */
  channels: Partial<Record<RoleId, 'x' | 'y' | 'x2' | 'color' | 'theta' | 'size' | 'column'>>;
  smallMultiples: boolean; // offers the switch (line, column, pie, donut); used from phase 3
  /** Membership only, filled by RFC 06. Empty for every type in this plan. */
  refine: readonly { section: RefineSection; operations: readonly OperationName[] }[];
}
```

### Registry (`src/core/chart-types/registry.ts`, scaffold 1)

`CHART_TYPES` lists every type in gallery order; `GALLERY_GROUPS` is `{ name: GalleryGroup; types: GalleryTypeId[] }[]` in the order below; `chartTypeDef(id: ChartTypeId): ChartTypeDef | undefined` is undefined for `map` and `custom`. The static rows (everything but `fits` and `build`) and `GALLERY_GROUPS` live in `metadata.ts` (`CHART_TYPE_METADATA`, `chartTypeMetadata(id)`, type `ChartTypeMetadata`), which family modules import for their names and role labels; `registry.ts` joins them with the behaviors and re-exports `GALLERY_GROUPS`. Family modules never import `registry.ts` (it imports them). Each family module exports a `Record<id, ChartTypeBehavior>` (for example `barBehaviors`), committed by the scaffold with bodies that throw `new Error('not implemented')`.

Roles (L = Labels, V = Values, G = Group by; "min-max"; accepts in preference order). Role labels: `labels` "Labels", `values` "Values" (range: "Start"), `end` "End", `groupBy` "Group by", `x` "X", `y` "Y", `size` "Size".

| Group | id | Name | Plural | Roles | Channels |
| --- | --- | --- | --- | --- | --- |
| Bars | `bar` | Bar | Bar charts | L 1-1 text, date; V 1-1 number | labels y, values x |
| Bars | `stacked-bar` | Stacked bar | Stacked bar charts | L 1-1 text, date; V 1-1 number; G 1-1 text | labels y, values x, groupBy color |
| Bars | `grouped-bar` | Grouped bar | Grouped bar charts | same as stacked-bar | same |
| Bars | `split-bars` | Split bars | Split bar charts | same as stacked-bar | labels y, values x, groupBy column |
| Bars | `lollipop` | Lollipop | Lollipop charts | L 1-1 text; V 1-1 number; G 0-1 text | labels y, values x, groupBy color |
| Bars | `dot` | Dot plot | Dot plots | L 1-1 text; V 1-1 number; G 0-1 text | labels y, values x, groupBy color |
| Bars | `range` | Range plot | Range plots | L 1-1 text; Start (`values`) 1-1 number; End 1-1 number | labels y, values x, end x2 |
| Columns | `column` | Column | Column charts | L 1-1 text, date; V 1-1 number | labels x, values y |
| Columns | `stacked-column` | Stacked column | Stacked column charts | L 1-1 date, text; V 1-1 number; G 1-1 text | labels x, values y, groupBy color |
| Columns | `grouped-column` | Grouped column | Grouped column charts | same as stacked-column | same |
| Lines and areas | `line` | Line | Line charts | L 1-1 date, text, number; V 1-1 number; G 0-1 text | labels x, values y, groupBy color |
| Lines and areas | `area` | Area | Area charts | same as line | same |
| Lines and areas | `stacked-area` | Stacked area | Stacked area charts | L 1-1 date, text, number; V 1-1 number; G 1-1 text | same |
| Parts of a whole | `pie` | Pie | Pie charts | L 1-1 text; V 1-1 number | labels color, values theta |
| Parts of a whole | `donut` | Donut | Donut charts | same as pie | same |
| Distribution | `histogram` | Histogram | Histograms | V 1-1 number | values x |
| Correlation | `point` | Scatter | Scatter plots | X 1-1 number; Y 1-1 number; Size 0-1 number; G 0-1 text | x x, y y, size size, groupBy color |
| Tables and maps | `table` | Table | Tables | none | none |

`smallMultiples` is true for `line`, `column`, `pie` and `donut`. Every `stacks` is false and every `refine` list is empty.

### Derivation (`src/core/chart-types/shape.ts`, `derive.ts`, scaffold 1, implemented)

`chartShape(spec)` per RFC 05 "Matching is a decision table": `orientation` is horizontal when x is quantitative and y is not, vertical when y is quantitative and x is nominal, ordinal or temporal, else other; `series` is true when `color` is a field channel whose field differs from the category field (y for horizontal, x for vertical, the arc's own color for arcs), never for a `detail` field or `color: { value }`; `stacked` reads the value channel's `stack` (undefined, `true`, `'zero'`, `'normalize'`, `'center'` are stacked; `false` and `null` are not); `facet` is whichever of `encoding.column`, `facet`, `row` is set. `seriesField(chart)` returns the series field or undefined, and is what `readAssignment` uses for Group by.

`typeOfShape(shape): ChartTypeId`, first row that holds:

| mark | Shape | Type |
| --- | --- | --- |
| table | any | `table` |
| map | any | `map` |
| `bar` | horizontal, facet `column` | `split-bars` |
| `bar` | horizontal, series, stacked | `stacked-bar` |
| `bar` | horizontal, series, not stacked | `grouped-bar` |
| `bar` | horizontal | `bar` |
| `bar` | vertical, series, stacked / not stacked / no series | `stacked-column` / `grouped-column` / `column` |
| `area` | series and stacked | `stacked-area` |
| `area` | otherwise | `area` |
| `line`, `lollipop`, `range`, `histogram` | any | the type of the same name |
| `point`, `circle`, `beeswarm` | `categoryAxis` | `dot` |
| `point`, `circle`, `beeswarm` | otherwise | `point` |
| `arc` | full sweep, no hole / hole | `pie` / `donut` |
| anything else | for example a bar with two quantitative axes, a vertical bar facetted on `column`, or a partial arc | `custom` |

A `facet` or `row` facet never changes the type. `deriveType(spec) = typeOfShape(chartShape(spec))`.

### Building (`src/core/chart-types/build-base.ts`, scaffold 1, implemented)

```ts
/** The settings every chart build keeps from `spec`: data, fields, chrome, theme, watermark, animation, the chart's transform, and responsive { preserveEnd, labelSummary } (today's compose, composition.ts:93-128). */
export function chartBase(spec: SupportedSpec): Omit<ChartSpec, 'mark' | 'encoding'>;
/** The one field assigned to `role`, or undefined. */
export function roleField(assignment: ColumnAssignment, role: RoleId): string | undefined;
/** @throws {CompositionError} "<plural> need <role label>." when a role with min 1 is unassigned, or "<field> is not in the data." */
export function requireRole(def: Pick<ChartTypeDef, 'plural' | 'roles'>, spec: SupportedSpec, assignment: ColumnAssignment, role: RoleId): string;
/** fieldChannel(spec, field, previous channel of that field); no key. */
export function roleChannel(spec: SupportedSpec, field: string): EncodingChannel;
/** The row key: the previous chart's encoding.key field, else the table's rowKey, else the first identity field (today's compose lookup). */
export function rowKeyOf(spec: SupportedSpec): string | undefined;
/** { key: { field, type: 'nominal' } } when rowKeyOf gives a field, else {}; every chart build spreads it into its encoding. */
export function keyEncoding(spec: SupportedSpec): Pick<Encoding, 'key'>;
```

Build rules every type follows (1/a and 1/b): encode each assigned role on its channel from the Roles table; Values is `quantitative`; Labels keeps `fieldChannel`'s type (text nominal, date temporal), except a line or area whose Labels is not temporal is `ordinal` (today's rule, `composition.ts:163-164`); stacked types write `stack: 'zero'` on the value channel, grouped types `stack: null`, plain Area writes `stack: null` only when it has a Group by, Stacked area `stack: 'zero'`; split bars encode Group by on `column`; a dot plot is mark `point` with Labels nominal on y; a range is mark `range` with Start on `x`, End on `x2`, Labels on y; pie and donut are mark `arc` (donut `{ type: 'arc', innerRadius: 0.6 }`); a scatter is mark `point` with two quantitative axes and optional `size`; the table is today's `composeTable` (`composition.ts:130-145`). Every chart build then calls `assertCompositionObservations(mark, encoding, encodingRows(spec))`, so repeats are refused with today's sentence. Today that check finds a category only for `bar`, `line`, `area`, `range` and `lollipop` (`composition.ts:234-248`), so the phase 1 scaffold extends it: `arc` uses its `color` field as the category (no series), and mark `point` with a nominal or ordinal axis uses that axis field with `color` as the series. `beeswarm` and `circle` stay unchecked, since the distribution sample (`src/samples/patterns.ts:141`) is a beeswarm with many points per category. `prepareSpec` already reruns the check on Data edits (`prepare-spec.ts:144-150`), so pie, donut and dot plot repeats are refused on every path. Each build output validates with `validateSpec` and derives to its own id.

Fit rules (n numbers, t texts, d dates in the profile), checked in this order:

| Types | Fits when | Reason |
| --- | --- | --- |
| `table` | always | |
| every other type | n ≥ 1 | Needs one numeric column |
| `point` | n ≥ 2 | Needs two numeric columns |
| `range` | n ≥ 2 and t ≥ 1 | Needs two numeric columns and a category column |
| `bar`, `column` | t + d ≥ 1 | Needs a category or date column |
| `lollipop`, `dot`, `pie`, `donut` | t ≥ 1 | Needs a category column |
| `stacked-bar`, `grouped-bar`, `split-bars`, `stacked-column`, `grouped-column`, `stacked-area` | t ≥ 1 and t + d ≥ 2 | Needs several series |
| `line`, `area` | t + d ≥ 1 or n ≥ 2 | Needs a category or date column |
| `histogram` | (n ≥ 1 is enough) | |

Today's reasons for `bar`, `lollipop`, `range`, `point` and "Needs one numeric column" keep their wording (`gallery.ts:118-127`). Phase 3 widens "Needs several series" to also fit when n ≥ 2 and t + d ≥ 1 (several Values).

### Assignment and suggestions (`src/core/chart-types/assign.ts`, `suggest.ts`, 1/c)

```ts
/** The columns an author could assign: visible fields of encodingRows(spec), typed by fieldType, in data order. Never throws. */
export function profileColumns(spec: SupportedSpec): ColumnProfile;
/**
 * An assignment for `def`: `keep` first (each kept role the type has, when its columns still fit the role),
 * then each unfilled role with min ≥ 1 in role order takes the first unassigned column whose type is the
 * earliest in `accepts` that has one; Group by with min 0 is filled only when Labels values repeat in `rows`
 * and the first unassigned text column makes every Labels and Group by pair unique. A role that cannot be
 * filled stays empty; build or checkAssignment refuses it.
 */
export function autoAssign(def: ChartTypeDef, profile: ColumnProfile, rows: readonly DataRow[], keep?: ColumnAssignment): ColumnAssignment;
/** The assignment the spec shows, read through the derived type's `channels`. A Group by on `color` is read through seriesField, so a color equal to the Labels field is not Group by; split bars' Group by is read from `column`. {} for a table, map or custom chart. */
export function readAssignment(spec: SupportedSpec): ColumnAssignment;
/** The refusal sentence for setting `role` to `columns` on `def` given `current`, or undefined. */
export function checkAssignment(def: ChartTypeDef, current: ColumnAssignment, role: RoleId, columns: readonly string[], profile: ColumnProfile): string | undefined;

/** Gallery types in suggestion order for `profile`; each fits by the Fit rules. */
export function suggestChartTypes(profile: ColumnProfile, question?: DesignQuestion): GalleryTypeId[];
```

`checkAssignment` sentences, checked in this order (examples use the RFC's): a role the type lacks "Pie charts have no Group by."; an unknown column "Region is not in the data."; a column already in another role "Region is already in Labels."; the wrong type "Values takes numeric columns. Region is text." (`accepts` names: number "numeric", text "text", date "date"; the column's type as text, number, date); more columns than `max` "Range plots take one end column." (role label lowercased; "Pie charts take one Values column." for Values, keeping its capital); clearing a role with min ≥ 1 "Pie charts need Labels.".

Suggestion ranking (`suggestChartTypes`, phase 1 ignores `question`), first rule that holds. Every type in a rule fits any profile that matches the rule (check it against the Fit rules), so the ranking does not call `fits` and needs no family module:
- d ≥ 1 and n ≥ 1: Line, Area, Column.
- t ≥ 1 and n ≥ 1: Bar, Column, Donut.
- n ≥ 2: Scatter, Histogram.
- n = 1: Histogram.
- otherwise: none.

### Operations (phase 2 scaffold, implemented)

There are no new project fields. The format stays at version 2 and `chartType` gains the new ids.

| Name | Input | Label | Refusals |
| --- | --- | --- | --- |
| `chartType.choose` (widened) | `{ type: ChartTypeId; assignment?: ColumnAssignment }`; without `assignment`, `autoAssign(def, profile, rows, readAssignment(spec))` | "Change chart type to Stacked bar" | the type's `fits` reason; `map` or `custom`: "Choose a chart type from the gallery."; an unknown type is an input error listing the ids; a `CompositionError` from `build` as a refusal with its sentence |
| `columns.set` | `{ role: RoleId; columns: string[] }`; an empty list clears an optional role | "Show Revenue as values"; "Group by Region"; "Clear Group by"; "Use Year as labels"; "Use Profit as end" (role label lowercased after "as") | `checkAssignment`'s sentence; a table, map or custom chart: "Choose a chart type first."; a `CompositionError` from `build` |
| `chartType.applyFirstSuggestion` | `{}` | "Change chart type to Line" | no suggestion builds: "Choose a chart type." |

`chartType.choose` builds with `def.build(spec, assignment)`, then `carryOver(previous, next)` (phase 2: returns `next`), then `updateSpec`, which re-derives `chartType`; it no longer writes `chartType` itself. A choose of the type already in use with no assignment records nothing. `columns.set` rebuilds the current derived type with the role replaced. `chartType.compose` and `chartType.applySuggestion` are removed; no evaluation case uses either.

## Phases

### Phase 1: the registry, assignment, suggestions and the tile grid (MVP of the registry)

Scaffold: fbd045c
Tag: catalog-phase-1

Demo: `bun run test -- src/core/chart-types` passes (every type builds, validates, compiles and derives to itself; fits, assignment and suggestions match the tables). `bun run dev`, open `http://127.0.0.1:6007/#/specimen`: the Tile grid section shows the seven groups and 18 thumbnails at 320 px, arrow keys move between tiles, Tab moves between groups, and the dimmed Scatter tile takes focus and reads "Needs two numeric columns". The editor's Chart type tab is unchanged.

**Scaffold brief (one agent on the landing branch, then test lanes).**
1. `git worktree add /Users/riley/Projects/openstudio/.claude/worktrees/chart-catalog -b sprint/chart-catalog main`, link `node_modules`, commit this plan.
2. `src/core/chart-types/types.ts`, `registry.ts` (the full static table above, joined with the family behaviors), `shape.ts`, `derive.ts`, `build-base.ts`, implemented, with JSDoc. Family modules (`bars.ts`, `columns.ts`, `lines.ts`, `parts.ts`, `distribution.ts`, `points.ts`, `table.ts`), `assign.ts` and `suggest.ts` as stubs that throw "not implemented" with complete signatures. `src/ui/TileGrid.tsx` as a stub exporting its props (Interface in 1/d's brief), exported from `src/ui/index.ts`. In `src/core/chart-type.ts`, widen `ChartTypeId` to `GalleryTypeId | 'map' | 'custom'` and `CHART_TYPE_LABELS` to every id (Assumptions); `deriveChartType` and the rest stay as they are. Fix anything the typecheck flags from the widened id (for example `sketchFor`'s switch in `src/library/ChartThumb.tsx`, `ThumbnailKind` in `src/shared/ChartThumbnail.tsx`) with the smallest change that keeps today's behavior, and widen `src/core/chart-type.test.ts`'s label assertion to the new labels.
3. Node cases for the scaffold's own code, passing: `src/core/chart-types/derive.test.ts` (every row of the decision table, the near misses below) and `registry.test.ts` (18 types, unique ids, every id in exactly one group, group order, every role's channel listed, `chartTypeDef('map')` undefined).
4. In `src/core/composition.ts`, extend `assertCompositionObservations` for `arc` and `point` (Build rules), with node cases in `src/core/composition-repeats.test.ts`: a pie with a repeated label is refused with today's sentence; a dot plot with a repeated category and no series is refused, and with a series that makes pairs unique it is not; the distribution sample (beeswarm) and a scatter with two quantitative axes are not checked; every existing chart in `src/samples/patterns.ts` and the evaluation fixtures still passes. Move `markOf` into `src/core/chart-types/shape.ts` and re-export it from `core/chart-type.ts`.
5. DESIGN.md: add the "Tile grid" row to the component table (one grid per group; arrow keys within a group, Tab between groups; a dimmed tile keeps focus and its reason; selected tile `accent` edge) next to "Chart-type tile".
6. Commit contracts and stubs; run typecheck; then dispatch the test lanes below (`gpt-6.1-terra`, the `foreman guide contract tests` contract with the cases pasted in, each owning only its test files), land them, read them against the cases, and record the SHA after them as `Scaffold:`. Time the full gate once and log it with the scaffold SHA.

Test lanes (scaffold, before the implementation lanes): T1 writes `src/core/chart-types/bars.test.ts`, `columns.test.ts`, `families.test.ts`; T2 writes `lines.test.ts`, `parts.test.ts`, `points.test.ts`, `distribution.test.ts`, `table.test.ts`, `fits.test.ts`; T3 writes `assign.test.ts`, `suggest.test.ts`, `src/core/chart-types/fixtures.ts` (the 20 assignment fixtures); T4 writes `src/ui/TileGrid.browser.test.tsx` and the specimen case in `e2e/specimen.spec.ts`. Each runs its tests once and reports them failing for "not implemented". Name each `describe` block after the type's gallery group ("Bars", "Columns", "Lines and areas", "Parts of a whole", "Distribution", "Correlation", "Tables and maps") so lanes can filter with `-t`.

Test cases:
- Derivation (node, `derive.test.ts`, scaffold, passing): each table row; near misses: a bar and a grouped bar with one series; a bar colored by its own Labels field reads `bar`; `color: { value }` with a `detail` field on a bar reads `bar`; area with and without a series under each `stack` value (undefined, true, 'zero', 'normalize', 'center', false, null); split bars with and without `stack`; a vertical bar faceted on `column` reads `custom`; `facet` and `row` never change the type; pie, donut (`innerRadius: 0.6`), a half arc (`startAngle: -π/2, endAngle: π/2`) reads `custom`; dot (nominal y) and scatter; beeswarm and circle read `point`; a bar with two quantitative axes reads `custom`; table and map.
- Every type builds (node, per family file, T1 and T2): for each of the 18 types, `build` on a fixture spec with a full assignment gives a spec that `validateSpec` accepts, `compileChart` (or the table compile) draws without throwing, and `deriveType` reads back as that id; the whole encoding is asserted against the Build rules (channels, types, `stack`, `innerRadius`, `x2`, `column`). Kept settings: `data`, `fields`, `chrome`, `theme`, `watermark`, `animation`, the chart `transform` and the `key` channel equal the input's. A role field's channel settings (format, axis title) are kept when the same field stays on the same role. Missing required role: "Stacked bar charts need Group by." (and one per family). Repeats: `bar` with Labels `year` on the revenue fixture throws `CompositionError` with today's sentence; `grouped-bar` with Group by `company` builds. Line with a text Labels is ordinal; with a date Labels temporal.
- Exactly one type (node, `families.test.ts`, T1, run whole at the phase gate): every `src/core/evaluation/fixtures/*.studio.json` spec and every `src/samples/patterns.ts` spec derives to an id from a written expected list (revenue `line`, revenue-bars `grouped-column`, visits `line`, each pattern by id); every build output in the family tests derives to its own id (one table of all 18).
- Fits (node, `fits.test.ts`, T2): every row of the Fit rules at its boundary, for every type (one record per profile asserted whole): profiles {n0}, {n1}, {n1,t1}, {n1,d1}, {n2}, {n2,t1}, {n1,t2}, {n1,t1,d1}, {n1,d2}; "Needs several series" at t1 d1 (fits) and t1 d0 (does not) and t0 d2 (does not).
- Assignment (node, `assign.test.ts`, T3; every spec in this file is hand-written, none comes from a family `build`): `profileColumns` counts the visible columns in data order, excludes the identity field and the row key, includes an authored transform's output (a spec with a summarize `transform` giving `average`), types numeric strings from CSV as numbers through `fieldType`, and does not throw for a spec whose encoding names a field the rows lack; `autoAssign` for each type on the revenue fixture's profile (whole assignment: line `{ labels: [year], values: [revenue], groupBy: [company] }` because years repeat; bar `{ labels: [company], values: [revenue] }`; pie `{ labels: [company], values: [revenue] }`; scatter `{ x: [revenue] }` with Y empty; table `{}`); `keep` wins when it still fits and is dropped when it does not (a kept Group by on a type without Group by); `readAssignment` reads one hand-written spec per type, shaped as the Build rules say that type's build writes (range's `x2` as End, split bars' `column` as Group by, pie's `color` as Labels), and gives no Group by for a bar colored by its own Labels or a bar with only a `detail` field; every `checkAssignment` sentence in its order. The 20 fixtures (`fixtures.ts`): each a small dataset with an expected first suggestion and whole assignment that the ranking and `autoAssign` give: four date plus number (one long with a series), four category plus number (one with repeats), three two-numbers, two one-number, two category plus date plus number, one text-only (no suggestion), one with numeric strings from CSV, one with an identity column, one with 10 numeric columns, one with an authored summarize; the test runs `suggestChartTypes` then `autoAssign` for the first type and asserts both whole. The fixture for category plus number with repeats expects Bar with Labels and Values (its build is refused, which phase 2's `applyFirstSuggestion` cases cover). `families.test.ts` (T1) also builds each fixture's first type with its assignment and checks it validates, at the phase gate.
- Suggestions (node, `suggest.test.ts`, T3): the full ranked list for each profile in the ranking rules, and none for text only; a table-driven check that every suggested type's Fit rule holds for its profile (from the Fit rules table written as data in the test, not from the family modules).
- Tile grid (browser, `TileGrid.browser.test.tsx`, T4): renders one `grid` per group named by the group heading, each tile a `row`/`gridcell` named by its tile name (check React Aria GridList's roles in `node_modules/react-aria-components` and assert those); Right and Left move focus within a group and stop at the ends; Tab moves to the next group's selected or first tile; Enter or Space or a click calls `onSelect(id)` once; a disabled tile takes focus, has `aria-describedby` reading its reason, and Enter and click do not call `onSelect`; the selected tile has `aria-selected="true"` and its hint; at 320 px wide the grid shows three tiles per row (bounding boxes). e2e `specimen.spec.ts`: the Tile grid specimen section renders on studio-desktop and studio-phone (layout boundary, measured on the built app).

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/core/chart-types/bars.ts, src/core/chart-types/columns.ts, src/core/chart-types/bars-regressions.test.ts | contracts, src/core/composition.ts | src/core/chart-types/bars.test.ts, src/core/chart-types/columns.test.ts, src/core/chart-types/families.test.ts, src/core/chart-types/derive.test.ts | gpt-6.1-terra | merged | foreman/catalog-1-a | listed tests and `bun run typecheck` pass; port 6381 unused |
| b | M | src/core/chart-types/lines.ts, src/core/chart-types/parts.ts, src/core/chart-types/distribution.ts, src/core/chart-types/points.ts, src/core/chart-types/table.ts, src/core/chart-types/lines-regressions.test.ts | contracts, src/core/composition.ts | src/core/chart-types/lines.test.ts, src/core/chart-types/parts.test.ts, src/core/chart-types/points.test.ts, src/core/chart-types/distribution.test.ts, src/core/chart-types/table.test.ts, src/core/chart-types/fits.test.ts | gpt-6.1-terra | merged | foreman/catalog-1-b | listed tests and `bun run typecheck` pass; port 6382 unused |
| c | M | src/core/chart-types/assign.ts, src/core/chart-types/suggest.ts, src/core/chart-types/assign-regressions.test.ts | contracts, src/core/recipe/data-steps.ts | src/core/chart-types/assign.test.ts, src/core/chart-types/suggest.test.ts | gpt-6.1-sol | merged | foreman/catalog-1-c | listed tests and `bun run typecheck` pass; port 6383 unused |
| d | M | src/ui/TileGrid.tsx, src/shared/ChartThumbnail.tsx, src/specimen/StatusSpecimens.tsx, src/ui/TileGrid-regressions.browser.test.tsx | contracts, src/ui/Tile.tsx, plans/design/mocks/ChartType.dc.html | src/ui/TileGrid.browser.test.tsx, e2e/specimen.spec.ts | gpt-6.1-sol | merged | foreman/catalog-1-d | listed tests and `bun run typecheck` pass; `STUDIO_TEST_PORT=6384 bunx playwright test e2e/specimen.spec.ts --project=studio-desktop --project=studio-phone` passes; a 320 px screenshot of the specimen grid checked against the board by the orchestrator |

Order: all four start from the scaffold and share no file, and no lane's tests need a sibling's code except `families.test.ts`, which is checked whole at the phase gate. 1/a and 1/b split the 18 types by group (10 and 8) and run on `gpt-6.1-terra` because the Roles, Build rules and Fit tables settle every case and wrong output fails the build-and-derive tests. 1/c runs on `gpt-6.1-sol` because `autoAssign`'s keep and repeat rules need judgment. 1/d runs on `gpt-6.1-sol` because it designs a primitive every later tab uses and its keyboard behavior is checked by eye too. `families.test.ts` passes only once 1/a and 1/b both merge (it derives 1/b's builds too); 1/a runs only its own part with `-t "Bars|Columns"`, and the full file is checked at the phase gate.

#### Lane a brief

- Goal: the seven Bars types and three Columns types build ordinary OpenChart specs from an assignment, and say why a profile cannot make them.
- Interface: `barBehaviors: Record<'bar' | 'stacked-bar' | 'grouped-bar' | 'split-bars' | 'lollipop' | 'dot' | 'range', ChartTypeBehavior>` in `bars.ts` and `columnBehaviors` in `columns.ts` (Contracts, Types), built on `chartBase`, `roleField`, `requireRole`, `roleChannel` from `build-base.ts` and `assertCompositionObservations` from `core/composition`; each type's static metadata comes from `chartTypeDef(id)` (registry), never copied.
- Behavior: every "Every type builds" case for these ten types, the Build rules and the Fit rules. Lollipop keeps today's "Lollipops require a numeric X field and a category Y field." through `assertCompositionObservations`; Range keeps "Choose a numeric interval endpoint." for a non-numeric End (`composition.ts:200-210`).
- Decisions already made: plain Bar and Column have no Group by; stacked writes `stack: 'zero'`, grouped `stack: null`; split bars facet on `column`; Labels on y for every Bars type.
- Out of scope: `stack: 'normalize'` and `'center'` (RFC 06); small multiples (phase 3); anything in `registry.ts`, `derive.ts` or `build-base.ts` (report a needed change instead).
- Done when: `bun run test -- src/core/chart-types/bars src/core/chart-types/columns src/core/chart-types/derive`, `bun run test -- src/core/chart-types/families -t "Bars|Columns"` and `bun run typecheck` pass.

#### Lane b brief

- Goal: Line, Area, Stacked area, Pie, Donut, Histogram, Scatter and Table build ordinary specs from an assignment, and the fit rules hold for every type.
- Interface: `lineBehaviors` (`lines.ts`), `partBehaviors` (`parts.ts`), `distributionBehaviors` (`distribution.ts`), `pointBehaviors` (`points.ts`), `tableBehaviors` (`table.ts`) as in lane a. The table build moves today's `composeTable` body (`composition.ts:130-145`) into `table.ts` unchanged; `composition.ts` keeps its own copy until phase 2's cleanup, so do not edit `composition.ts`.
- Behavior: every "Every type builds" case for these eight types, the Build rules, and every "Fits" case (the fits test covers all 18 types; lane a's types read the same rules, so if a Bars or Columns case fails only because 1/a has not merged, say so and run `-t` on your types).
- Decisions already made: Area writes `stack: null` only with a Group by; Stacked area `stack: 'zero'`; Donut is `{ type: 'arc', innerRadius: 0.6 }`; Scatter's Size is optional; Table has no roles.
- Out of scope: the half-ring election donut (phase 5); small multiples (phase 3); anything in `registry.ts`, `derive.ts` or `build-base.ts`.
- Done when: `bun run test -- src/core/chart-types/lines src/core/chart-types/parts src/core/chart-types/points src/core/chart-types/distribution src/core/chart-types/table`, `bun run test -- src/core/chart-types/fits -t "Lines|Parts|Distribution|Correlation|Tables"` and `bun run typecheck` pass.

#### Lane c brief

- Goal: the columns an author could assign, an automatic assignment for any type, reading the assignment back from a spec, the Columns refusals, and the fixed suggestion ranking.
- Interface: `profileColumns`, `autoAssign`, `readAssignment`, `checkAssignment` in `assign.ts`; `suggestChartTypes` in `suggest.ts` (Contracts, Assignment and suggestions). `readAssignment` reads the derived type with `deriveType` and the role channels from `chartTypeDef(type).channels`, and Group by through `seriesField`. `profileColumns` uses `encodingRows`, `visibleFields` and `fieldType` and never throws.
- Behavior: every "Assignment" and "Suggestions" case. Columns are considered in profile order (data order). Distinct pairs for the Group by repeat rule compare `String(value)`. `suggestChartTypes` is the ranking table alone and never calls `fits`; `autoAssign` never calls `build`, so none of your tests need 1/a or 1/b.
- Decisions already made: `profileColumns` reads the spec, not the recipe (phase 3 changes that); optional Group by is filled only on repeats; `keep` wins when its columns still fit the role's `accepts` and are distinct; `question` is ignored until phase 4.
- Out of scope: several Values and the stack step (phase 3); any operation (phase 2).
- Done when: `bun run test -- src/core/chart-types/assign src/core/chart-types/suggest` and `bun run typecheck` pass.

#### Lane d brief

- Goal: a keyboard grid of chart-type tiles, one per gallery group, where a dimmed tile can be focused and announces its reason, and the 18 tile drawings from the board.
- Interface: `TileGrid<K extends string>({ label, tiles, selected, onSelect }: { label: string; tiles: readonly { id: K; name: string; thumbnail: ReactNode; hint?: string; disabledReason?: string }[]; selected: K | null; onSelect(id: K): void })` in `src/ui/TileGrid.tsx`, on React Aria `GridList` with `layout="grid"`, `selectionMode="single"`, `disabledBehavior="selection"`, the dimmed tile's reason in an element referenced by `aria-describedby`; three tiles per row in a 320 px inspector. Tiles look like today's `Tile` (`src/ui/Tile.tsx`): reuse its classes or extract its look into an `@layer components` recipe in `src/styles/app.css` only if `Tile` keeps rendering the same; do not edit `Tile.tsx`. `ThumbnailKind` in `ChartThumbnail.tsx` becomes `GalleryTypeId | 'map' | 'arc'`, with each new type's shapes copied from the board's tile SVG path data (read `plans/design/mocks/ChartType.dc.html`); keep the existing drawings byte for byte. Add a "Tile grid" section to `StatusSpecimens.tsx` with all 18 tiles in their seven groups, one selected and Scatter dimmed with "Needs two numeric columns".
- Behavior: every "Tile grid" case. `onSelect` fires for pointer and keyboard selection, never for a disabled tile; focus follows arrow keys inside a group only.
- Decisions already made: GridList, not ToggleButtons; DESIGN.md's Tile grid row (scaffold) is the rule.
- Out of scope: the gallery itself and any editor state (phase 2); thumbnails for Should types.
- Done when: `bun run test -- src/ui/TileGrid`, `bun run typecheck` and `STUDIO_TEST_PORT=6384 bunx playwright test e2e/specimen.spec.ts --project=studio-desktop --project=studio-phone` pass. Put a 320 px screenshot of the specimen section in your report's path list.

### Phase 2: the Chart type tab: Columns, suggestions and the gallery, and new charts open on a suggestion

Demo: `bun run dev`, New chart, paste `year,company,revenue` rows for two companies over three years: the chart opens as a Line grouped by company; Undo shows the table. Visualize, Chart type: Columns shows Labels year, Values revenue, Group by company; the suggestion row shows Line (In use), Area, Column; the gallery shows seven groups with Line selected; arrow to Stacked bar and press Enter: "Change chart type to Stacked bar" in Undo. Press Bar: refused on the tab's alert line with the repeats sentence, because Bar has no Group by and the years repeat. Back on Line, set Group by to None: refused with the same sentence. Scatter is dimmed with "Needs two numeric columns" and Tab and arrow keys reach it.
Depends on: phase 1
Scaffold: 1a643b4
Tag: catalog-phase-2

**Scaffold brief.** Kept to the operations and the wiring; everything else is a lane.
1. Implement the three operations in Contracts, Operations: `src/core/operations/chart-type.ts` rewritten (`chartType.compose` and `chartType.applySuggestion` removed) and new `src/core/operations/columns.ts` (`columnOperations`, registered in `AREA_OPERATIONS` after `chartTypeOperations`), with `carry-over.ts`'s stub returning `next`. Switch `deriveChartType` in `src/core/chart-type.ts` to `deriveType` and delete `pickedSpec`, `suggestionSpec`, `TILE_NAMES` and `compositionOf` there.
2. Delete what the new tab retires and nothing calls once its callers go: `gallery.ts`, `gallery.test.ts` (2/a re-adds its kept cases), `CompositionFields.tsx`, `useCompositionRoles.ts`, `roles.ts` in `src/steps/visualize/chart-type/`. `TypeGallery.tsx`, `Suggestions.tsx` and new `ColumnsSection.tsx` become stubs that render null; `CommitAlert.tsx` a stub that renders `failure?.message` on an alert line (today's markup, `TypeGallery.tsx:51-55`). Rewrite `ChartTypeTab.tsx` as wiring: `CustomChartNotice`, `ColumnsSection`, `Suggestions`, `TypeGallery`, `CommitAlert`, with one `useCommitFailure` result passed down. `src/editor/first-suggestion.ts`: `useFirstSuggestion(session, commands)` doing nothing.
3. Typecheck must pass on this commit: every file that imported a deleted name is in this list, or is fixed here by deleting the import and the dead code around it (for example `src/core/operations/chart-type.test.ts`, rewritten here for the new operations). `compose` and `CompositionRoles` stay until 2/a moves their test callers (`src/core/project.test.ts`, `src/core/document.test.ts`), then go in the inline cleanup. Run the typecheck and list every file it flagged in the Log.
4. Then the contracts-and-stubs commit, and test lanes (`gpt-6.1-terra`, test contracts), since the list is over 30: T1 writes the node operation cases (`src/core/operations/chart-type.test.ts`, `src/core/operations/columns.test.ts`) and, as one more file, `src/core/operations/first-suggestion.test.ts`; T2 the Tab cases (`ChartTypeTab.browser.test.tsx`, `chart-type-operations.browser.test.tsx`, `CustomChartNotice.browser.test.tsx`, new `ColumnsSection.browser.test.tsx`, the chart type cases in `src/steps/data/authoring.browser.test.tsx`, `e2e/studio.spec.ts:96-99` and `:170-179`, and helpers in `e2e/support/chart-type.ts`: `chooseChartType(page, name)`, `setColumn(page, role, column)`, `pickSuggestion` kept); T3 the Format and new charts cases. Grep `src` and `e2e` for "Categories", "Measure", "Date", "Horizontal field", "Vertical field", "Apply composition" and "Bars and columns" and give each hit to a test lane. Record the SHA after they land as `Scaffold:`.

**Re-checked at 870eb37 (main b3e10fb plus phase 1's scaffold); these override the line numbers and lists above where they differ.**
- `src/core/operations/source-reading.ts` also imports `pickedSpec` (:11) and `compose`, `isComposition` (:12). The scaffold rewrites it in step 1: `preparedTable` (:152-156) builds with `chartTypeDef('table')!.build(spec, {})`; `preparedAgain` (:165-179) refuses with today's sentence when `chartTypeDef(type)` is undefined (map, custom) and otherwise builds `def.build(table.spec, autoAssign(def, profileColumns(table.spec), encodingRows(table.spec), readAssignment(previous.spec)))`, keeping `FIELDS_CHOSEN_AGAIN`.
- Operation calls are typed (`TypedOperationCall`, `src/core/operations/registry.ts:56-61`), so the scaffold gives `chartType.applyFirstSuggestion` and `columns.set` a `callInput`, and step 3's typecheck flags every `chartType.compose` and `chartType.applySuggestion` call. Besides the files above, the scaffold rewrites these to `chartType.choose` with an `assignment` (Labels for the old x category, Values for the measure, Group by for the series), asserting the same project: `src/core/replace-notice.test.ts:30`, `src/core/prepare-broken-steps.test.ts:153`, `src/core/recipe/stack.test.ts:217`, `src/core/operations/replace-notice.test.ts:22`, `src/core/operations/source-columns.test.ts:208`, `src/core/operations/source-reading.test.ts:204,240`, `src/core/operations/recipe-filter.test.ts:97`, `src/test/fixtures/broken-recipe.ts:49`, `src/steps/data/reading-controls.browser.test.tsx:30`, `src/steps/data/recipe-wording.browser.test.tsx:86`, `src/steps/data/broken-steps.browser.test.tsx:34`, `src/steps/data/import-replace-workbook.browser.test.tsx:21`, `src/steps/data/replace-notice.browser.test.tsx:22`, and `src/core/operations/input.test.ts:70-91` (which 2/a then owns). The evaluation cases `filter-then-summary.json`, `hide-table-search.json` and `revenue-bars-to-lines.json` call `chartType.choose` with only `type` and stay valid.
- Today's names: `TypeGallery.tsx` exports `Gallery`; its alert markup is :54-58; `useCommitFailure(spec)` (`useCommitFailure.ts`) returns `{ failure, attempt(edit) }`. `AREA_OPERATIONS` is `registry.ts:27`, `chartTypeOperations` :37. `logUnexpected` is `run-operation.ts:27-31`, called from `applyOperationResult` at :54.
- Tests: `commands.test.ts`'s compose case is :295-318 ("records the new chart type when a composition changes"); `document.test.ts` calls `compose` at :158 and :172; `project.test.ts` at :87 through :515. `chart-type-operations.browser.test.tsx:41-62` ("applying a suggestion uses the selected measure…") is question-driven and is dropped until phase 4 with `ChartTypeTab.browser.test.tsx:68-81`. `ChartTypeTab.browser.test.tsx:149-158` ("chart type choices survive leaving for Data and coming back", where the test trim moved the phone dismissal case) becomes a Columns case: Labels set in Columns is still set after visiting Data. `authoring.browser.test.tsx`'s cases are :59-67, :92-132 (Categories :109, Measure :110, suggestion :111-116) and :186-197 (Bars tile :193-196). `e2e/studio.spec.ts` is 159 lines: the keep-list journey is :48 ("imports, corrects data, recommends a chart…", Categories :60, Measure :61, `pickSuggestion` :62) and is the only e2e chart-type case; the phone dismissal e2e case no longer exists, so T2 writes none. `e2e/support/chart-type.ts` exports only `pickSuggestion`.
- T2 also owns the old picker names in `src/steps/data/hidden-columns.browser.test.tsx:27-30` and `src/steps/data/stack-columns.browser.test.tsx:42` (Horizontal field, Vertical field, Bars and columns), moved to Columns with the same assertions.
- New charts (2/c): `useStartChart` (`NewChartScreen.tsx:86`) has `start(buildProject)` (:100), which creates the chart and sets `location.hash` to the chart's Data route (:111); paste calls it at :164 and :201, file at :175, sample at :211. `start` takes a second argument `{ firstSuggestion: boolean }` and, after setting the hash, calls `history.replaceState({ ...history.state, firstSuggestion: true }, '')` when it is true. `openHash(hash, showChartType)` (`EditorProvider.tsx:231-234`) replaces `history.state` with `{ visualizeTab: 'chart-type' }`; it becomes `openHash(hash, { showChartType, firstSuggestion })` writing both keys that are true, and `startEditorChart` (`src/editor/commands/start-chart.ts:88`, `chartDestination` :68-80) passes `firstSuggestion` equal to its `showChartType` (only the delimited editor import sets it, `importing.ts:108`), so 2/c owns `start-chart.ts`. `isJsonDocument` is `new-chart.ts:12`; the subtitle is :58; `importFormat` is `new-chart-import.ts:37`, private, used at :74.

Test cases (written while phase 1 runs):
- Operations (node, T1): each label and refusal in Contracts, Operations; `chartType.choose` with no assignment keeps the current roles the new type has (line to grouped-bar keeps Labels year, Values revenue, Group by company) and fills the rest with `autoAssign`; the result's `chartType` is the derived type, never the input when they differ; a choose of the type in use records nothing; `bar` on the revenue fixture is refused with the repeats sentence; `columns.set` on each role of each family, every refusal sentence, and a rebuild that keeps the type. `first-suggestion.test.ts`: `chartType.applyFirstSuggestion` on a pasted `year,company,revenue` table gives a Line with Group by company; on `region,product,sales` with repeats it skips each suggestion whose build is refused (Bar, Column, Donut) and refuses "Choose a chart type." when none builds; on text-only data it refuses "Choose a chart type.".
- Migration (node, 2/a): `src/core/chart-type.test.ts` derives through the registry (pie and donut no longer `custom`); `src/core/operations/input.test.ts` and `src/editor/commands/commands.test.ts` call `chartType.choose` with `assignment` instead of `roles`, and `commands.test.ts:430-445`'s `chartType.compose` case uses `chartType.choose` with an assignment and asserts the same project; `src/core/project.test.ts` (calls from `:87`) and `src/core/document.test.ts:156,170` build their charts with `chartTypeDef(id).build` instead of `compose`, asserting the same; `revenue-to-bars.json` becomes `grouped-bar` (Decisions); `src/core/evaluation/run.test.ts:27-38` expects `/chartType` as the first differing pointer (`grouped-bar` against `bar`) and `:49-54`'s "Choose Bars" case uses `grouped-bar` with "Change chart type to Grouped bar"; `gallery.test.ts`'s kept cases move to `src/core/chart-types/gallery-moved.test.ts` (groups and fits are already covered in phase 1's files and are listed as covered, not copied). List every moved or dropped case in the commit message with where it went.
- Tab (browser, T2, every case the rewritten files assert today kept unless named here): picking a tile in each group redraws the chart (the canvas SVG changes) and selects that tile; arrow keys move across tiles; a dimmed tile takes focus, announces its reason, and does not apply; the caption reads "Notes that no longer fit the chart are removed. Undo brings them back."; a refused pick shows its sentence on the tab's alert line and leaves the chart; the suggestion row shows up to three tiles in ranking order with "In use" on the current type, and pressing one applies it with its undo label; a custom chart shows the Custom chart notice. Columns: Labels, Values and Group by pickers for a bar chart, with help "Choose several columns to draw one series for each." under Values; Scatter shows X, Y, Size and Group by; Range shows Labels, Start and End; Histogram shows only Values; Group by Region on a line draws one line per region and records "Group by Region"; "None" clears it ("Clear Group by"); Values lists only numeric columns; a column in Labels is not offered for Values; clearing Group by when Labels repeat shows the repeats sentence on the alert line. Rewritten: `ChartTypeTab.browser.test.tsx:110-147` ("Bars explains why…" and "Apply composition updates the fields…") become Columns cases (setting Labels to a numeric column on Bar is refused with its sentence; changing Values on a Bar chart redraws it with no Apply button); `chart-type-operations.browser.test.tsx:26-39` moves to Columns with the same assertions. Dropped until phase 4, which restores them with the question select: the question-driven cases (`ChartTypeTab.browser.test.tsx:68-81`, "Give every series its own space"); list them in the commit message. `authoring.browser.test.tsx` `:61`, `:91-114` (suggestion after an authored transform, through Columns) and `:189-196` (the Bars tile becomes the Bar tile); e2e: the keep-list journey sets Labels and Values in Columns and picks a suggestion; the phone dismissal case keeps the Labels choice across a step change (reload and sheet boundaries).
- Format and new charts (T3): `parse.test.ts` and `parse-v2-refusals.test.ts`: every v2 file re-derives `chartType`: an unknown id, a vertical saved `bar` (reads `column`), and pie and donut files stored as `custom` read back as `pie` and `donut`; the old refusal of an unknown `chartType` becomes a derivation case. `ChartThumb`: every label in `CHART_TYPE_LABELS` maps to its own sketch, an unknown label to `arc`. Browser (`src/library/new-chart-suggestion.browser.test.tsx`): pasting `year,company,revenue` on the new-chart screen opens a line chart grouped by company and Undo shows the table; uploading the same rows as a CSV file does the same; pasting text-only data and pasting `region,product,sales` with repeats both stay a table with no notice; a JSON chart spec and a sample open as their own type with no extra undo step; reload after the suggestion does not add a second step; the editor's Import data dialog with pasted CSV and "Start a new chart" opens the new chart on Chart type with a line. `tableProject`'s subtitle is gone (`src/core/new-chart.ts:42`, "Choose a question to explore a composition.", names the select phase 2 removes): a new table has no subtitle.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/core/chart-type.test.ts, src/core/operations/input.test.ts, src/editor/commands/commands.test.ts, src/core/project.test.ts, src/core/document.test.ts, src/core/evaluation/run.test.ts, src/core/evaluation/cases/revenue-to-bars.json, src/core/chart-types/gallery-moved.test.ts | contracts, src/core/operations/chart-type.ts | src/core/operations/chart-type.test.ts | gpt-6.1-terra | merged | foreman/catalog-2a | listed and owned tests and `bun run typecheck` pass; port 6385 unused |
| b | L | src/steps/visualize/chart-type/TypeGallery.tsx, src/steps/visualize/chart-type/Suggestions.tsx, src/steps/visualize/chart-type/ColumnsSection.tsx, src/steps/visualize/chart-type/tab-regressions.browser.test.tsx | contracts, src/ui/TileGrid.tsx, plans/design/mocks/ChartType.dc.html | src/steps/visualize/chart-type/ChartTypeTab.browser.test.tsx, src/steps/visualize/chart-type/chart-type-operations.browser.test.tsx, src/steps/visualize/chart-type/CustomChartNotice.browser.test.tsx, src/steps/visualize/chart-type/ColumnsSection.browser.test.tsx, src/steps/data/authoring.browser.test.tsx, e2e/studio.spec.ts | gpt-6.1-sol | merged | foreman/catalog-2b | listed tests and `bun run typecheck` pass; `STUDIO_TEST_PORT=6386 bunx playwright test e2e/studio.spec.ts --project=studio-desktop --project=studio-phone` passes |
| c | M | src/core/project-format/parse.ts, src/core/new-chart.ts, src/library/ChartThumb.tsx, src/library/NewChartScreen.tsx, src/library/new-chart-import.ts, src/editor/EditorProvider.tsx, src/editor/commands/start-chart.ts, src/editor/first-suggestion.ts, src/editor/first-suggestion-regressions.browser.test.tsx | contracts | src/core/project-format/parse.test.ts, src/core/project-format/parse-v2-refusals.test.ts, src/library/new-chart-suggestion.browser.test.tsx, src/core/operations/first-suggestion.test.ts, src/charts/chart-record.test.ts, src/library/NewChartScreen.browser.test.tsx | gpt-6.1-sol | merged | foreman/catalog-2c | listed tests and `bun run typecheck` pass; port 6388 unused |

Order: all three start from the scaffold, and no lane's tests need a sibling's code. 2/a is a mechanical migration of tests the scaffold's operations already satisfy (`gpt-6.1-terra`). 2/b is the whole tab (gallery, suggestion row and Columns) in one lane, because the tab's browser cases cross all three components (a Columns change asserts the selected tile; a suggestion case sets Columns first); it is L by the sizing table but one capability with about 300 lines outside tests, under the 600-line split point. 2/c holds the format and the new-chart path, which touch no tab file. After all three merge, delete `compose`, `compositionNames`, `CompositionRoles`, `defaultRoles` and `isComposition` from `composition.ts` inline once `grep -rn` shows no caller, then run the gate. Briefs are written while phase 1 runs, with the stubs' exact props and the Columns picker states read from `ColumnsRoles.dc.html` and `Pickers.dc.html` (single-select Values here; the multi-select is phase 3).

2/c's new-chart path, settled now: `useStartChart.start` in `NewChartScreen.tsx` takes `{ project, firstSuggestion }`; paste sets `firstSuggestion` when `!isJsonDocument(text)` (`new-chart.ts:16`), a file when `importFormat(file)` (exported from `new-chart-import.ts:20`, today private) is not `json`, a sample never. It navigates with `history.replaceState({ ...history.state, firstSuggestion: true }, '')` after setting the hash (merged, so `visualizeTab` survives), as `openHash` does for `visualizeTab` (`EditorProvider.tsx:230-233`); the editor import's `startNew(project, delimited)` passes the flag the same way through `openHash`. `useFirstSuggestion` runs once when the session is ready and `history.state.firstSuggestion` is true: it clears the flag, and only when `suggestChartTypes(profileColumns(spec))` is not empty calls `commands.applyInDialog({ name: 'chartType.applyFirstSuggestion', input: {} })`, which logs an unexpected failure once (`run-operation.ts:45-53`) and shows no notice; a refusal leaves the table with nothing shown. `new-chart.ts` changes only `tableProject`'s chrome (no subtitle), one hunk, since `deliver/data-grid` edits the same file elsewhere; `new-chart-import.ts` changes only the `export` keyword.

### Phase 3: several Values, and small multiples

Demo: paste `year,Apple,Microsoft,Alphabet,Amazon,Meta`; Chart type, Line; Values: tick all five companies: five lines in one step ("Show Apple, Microsoft, Alphabet, Amazon and Meta as values"); Data lists "Stacked: 5 columns into Series / Value", "Managed in Columns", with no Remove; untick Meta and the chart redraws with four. Turn on Small multiples under Group by: one panel per company. Pie with five Values and small multiples: five pies.
Depends on: phase 2
Scaffold: 89ec80a
Tag: catalog-phase-3

Starts only after RFC 04 phase 4 is merged to main with items 1, 3, 4, 5, 6 and 7 of "RFC 04 work that phase 3 needs", and main is merged into `sprint/chart-catalog` (its gate green). Files: `src/core/chart-types/assign.ts` (stacked Values read from the Columns stack's `columns`), `src/core/chart-types/registry.ts` (`stacks: true` on Values for the types with a Group by role and for pie and donut; the widened "Needs several series" rule), the family modules whose `fits` changes, `src/core/operations/columns.ts` (`columns.set` with several Values writes the stack through item 5's function, with key "Series" and value "Value", each suffixed " 2" and up when a source column has that name, and rebuilds with the key as Group by; one Value removes the step; several Values and a Group by together: "Use several Values or a Group by column, not both."; `columns.setSmallMultiples { on }`, "Split into small multiples" / "Combine small multiples", refusing a type without the switch and "Choose a Group by column or several Values first."), `src/steps/visualize/chart-type/ValuesPicker.tsx`, the `src/ui` multi-select (React Aria `Select` with `selectionMode="multiple"`, its DESIGN.md row first and the design system artifact at the phase landing), and `ColumnsSection.tsx` (the small multiples switch).

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/core/chart-types/assign.ts, src/core/operations/columns.ts | contracts | src/core/operations/columns.test.ts, src/core/chart-types/assign.test.ts | gpt-6.1-sol | merged | foreman/catalog-3a | T1's files, src/core and the typecheck pass |
| b | M | src/steps/visualize/chart-type/ValuesPicker.tsx, src/steps/visualize/chart-type/ColumnsSection.tsx, src/ui/MultiSelect.tsx | contracts, plans/design/mocks/ColumnsValues.dc.html, plans/design/mocks/Pickers.dc.html | src/steps/visualize/chart-type/ValuesPicker.browser.test.tsx, src/steps/visualize/chart-type/ColumnsSection.browser.test.tsx, src/ui/MultiSelect.browser.test.tsx | gpt-6.1-sol | merged | foreman/catalog-3b | T2's files, src/steps/visualize/chart-type, src/ui and the typecheck pass |

Gate checked 2026-11-29 on the landing branch (main merged at 6a4f43c): items 1 and 3 to 7 are in (`owner: 'columns'` refusals in `recipe-steps.ts`, `recipe-filter.ts` and `recipe-stack.ts`; the replace notice sentence in `replace-notice.ts`; one summary enforced in `parse.ts:24` and `recipe/run.ts:38`; `withColumnsStack` in `src/core/recipe/columns-stack.ts`; `renameColumn` renames any stack's folded `columns`, whatever its owner; `StackStep` is `{ kind: 'stack'; columns; key; value }` in `recipe/types.ts:68`).

**Scaffold brief.**
1. Registry and fits: `stacks: true` on Values for every type with a Group by role and for `pie` and `donut` (`metadata.ts`); "Needs several series" also fits when n ≥ 2 and t + d ≥ 1. Update `registry.test.ts` and `fits.test.ts` rows for exactly these changes.
2. Assignment reads the recipe: `readAssignment(spec, recipe?: RecipeStep[]): ColumnAssignment`. When `recipe` holds a Columns-owned stack whose `key` is the chart's Group by field and whose `value` is its Values field, it returns `values: stack.columns` and no `groupBy`. The scaffold changes the signature, passes `project.recipe` at every caller (`columns.ts`, `chart-type.ts`, `source-reading.ts`), and leaves the stack reading to 3/a (it returns what it does today until then).
3. `columns.setSmallMultiples { on: boolean }` registered after `columns.set` with its `callInput`, labels "Split into small multiples" and "Combine small multiples", and a `run` that throws "not implemented" until 3/a. On: `encoding.facet` is `groupChannel` of the Group by field (the stack key when Values are stacked), color kept; off: `facet` removed. A facet never changes the derived type.
4. `src/ui/MultiSelect.tsx`: a stub exporting `MultiSelect` and its props (`label`, `options: readonly { id: string; name: string }[]`, `selected: readonly string[]`, `onChange(ids: string[])`, `description?`), React Aria `Select` with `selectionMode="multiple"` (check the installed version supports it; if not, a `DialogTrigger` with a `ListBox` in `selectionMode="multiple"`, and say which), exported from `src/ui/index.ts`; its DESIGN.md row next to "Select". `src/steps/visualize/chart-type/ValuesPicker.tsx`: a stub with the props `ColumnsSection` will pass.
5. Then test lanes T1 (node, `gpt-6.1-terra`) and T2 (browser, `gpt-6.1-sol`), and the `Scaffold:` SHA after them.

Test cases:
- Several Values (node, T1, `src/core/operations/columns.test.ts` and `src/core/chart-types/assign.test.ts`): `columns.set` Values with two or more columns on Line writes one Columns-owned stack (`columns` in the order given, key "Series", value "Value") after every other non-summary step and before a summary, and rebuilds with Series as Group by; a source column named Series makes the key "Series 2", and "Series 2" too makes it "Series 3" (same for Value); back to one Value removes the step and the Group by; changing the set replaces the step in place; the label is "Show Apple, Microsoft, Alphabet, Amazon and Meta as values" (two: "Show Revenue and Profit as values"); a text column is refused "Values takes numeric columns. Region is text."; several Values with a Group by set, and a Group by while Values are stacked, are refused "Use several Values or a Group by column, not both."; Pie with five Values builds as small multiples on the stack key (a pie cannot show repeated Labels in one panel): arc, color on Labels, theta on Value, `facet` on the key, type still pie; turning small multiples off on a stacked pie or donut is refused with the repeats sentence; `readAssignment(spec, recipe)` returns the stack's columns as Values with no Group by, and the plain reading when the stack is Data-owned or names other fields; `chartType.choose` from a stacked Line to Stacked column keeps the five Values.
- Small multiples (node, T1): on for Line with a Group by writes `facet` on it and keeps the type; on for stacked Values facets on the key; off removes it; each label; refused for Bar ("Bar charts have no small multiples.", matching the plural wording of the other refusals) and with nothing to split ("Choose a Group by column or several Values first.").
- Tab (browser, T2, `src/steps/visualize/chart-type/ValuesPicker.browser.test.tsx` and `ColumnsSection.browser.test.tsx`): the demo end to end: tick five companies in Values on a Line and five lines draw in one undo step with its label; the Data step lists "Stacked: 5 columns into Series / Value" under "Managed in Columns" with no Remove; untick Meta and four lines draw; the small multiples switch under Group by shows one panel per company and Undo restores one panel; Pie with five Values and the switch on draws five pies; the switch is absent for Bar; Values help text and the multi-select's checked state read back after leaving and returning to the tab. MultiSelect (browser, T2, `src/ui/MultiSelect.browser.test.tsx`): keyboard toggling, the selected count in the trigger, and `onChange` with the full set each time.

#### Lane 3/a brief (`gpt-6.1-sol`)
- Goal: several Values become one Columns-owned stack step, and the small multiples switch facets on the Group by or the stack key.
- Interface: `readAssignment(spec, recipe)` (stack reading), `columns.set` (stacking, labels, refusals above), `columns.setSmallMultiples`; the stack is written only through `withColumnsStack`, never another operation.
- Done when: T1's files, `src/core/chart-types`, `src/core/operations` and `bun run typecheck` pass.

#### Lane 3/b brief (`gpt-6.1-sol`)
- Goal: a multi-select in `src/ui` and a Values picker built on it, plus the small multiples switch under Group by, to the `ColumnsValues` and `Pickers` boards.
- Interface: `MultiSelect` props from the scaffold; `ValuesPicker` commits `columns.set` with the full set on each change, and stays a single select (picking replaces) while a Group by is set, since several Values and a Group by are refused together; the switch commits `columns.setSmallMultiples` and shows only when `def.smallMultiples`.
- Done when: T2's files, `src/steps/visualize/chart-type`, `src/ui` and `bun run typecheck` pass; a 320 px screenshot of Columns with five Values ticked is compared with the board.

### Phase 4: safe switching, the question, and repeated categories

Demo: a line with a title, series colors, a description and a note on 2019; switch to Stacked area: title, colors, description and the note stay; switch to Pie: the note goes and the caption's Undo brings it back. Choose "Parts of a whole" in "What do you want to show?": the row shows Donut, Pie and Stacked column. Make a Data cell edit that repeats a year: the notice row says "2 categories repeat. Sum them, average them, or show a table." with Sum, Average and Show a table; Sum applies the edit and the summary as one undo step. Open a saved file whose rows repeat: the canvas banner offers the same fixes. Publish shows a check for a pie with 14 slices.
Depends on: phase 2

Re-checked at catalog-phase-3 (2f9b4b9), and these facts change the brief from the earlier sketch:
- `chartBase` (`build-base.ts:9-21`) already copies `chrome`, so title, description (`chrome.subtitle`) and source survive every switch; it drops `annotations` and `a11y`. `roleChannel` and `groupChannel` reuse the previous channel object, so series colors (`encoding.color.scale`) already carry when Group by keeps its field. `carryOver` (`carry-over.ts:8`) is still the phase 2 stub; the caption "Notes that no longer fit the chart are removed. Undo brings them back." (`TypeGallery.tsx:52-54`) has nothing behind it.
- Editor state keeps `question: DesignQuestion` (OpenChart's type) defaulting to `'comparison'` with a `questionChanged` action (`state.ts:85,141,174`), but nothing renders or reads it since phase 2.
- `assertCompositionObservations` (`composition.ts:48-83`) throws one sentence and counts nothing. A Data cell edit that repeats rows is refused into the notice row with only Dismiss; a saved file with repeats opens with no warning (`prepare-spec.ts:160-165` skips the check when data is unchanged).
- `EditorCommands.applyAll(calls, label)` already records several operations as one undo step, all or nothing, each call validated in turn.
- The engine's `diagnoseChart` already emits `color.crowded` ("14 series compete for color. Highlight an authored focus or use small multiples.") for more than six nominal colors, which covers a pie with 14 slices; Publish lists it.
- So `columns.sumRepeats` and `columns-repeats.ts` are dropped: each fix is a list of existing operations (`data.setSummary`, `chartType.choose`, and the change the author tried) run through `applyAll`, so Sum and Average are a Data summary the author can remove like any other.

Contracts (the scaffold writes them, signatures final):

```ts
// src/core/composition.ts
export class RepeatedObservationsError extends CompositionError {
  readonly count: number;            // categories (category + facet) with more than one row per series
  readonly groupby: readonly string[]; // category, then facet, then series fields that exist
  readonly field: string;            // the value field to summarize
}
// assertCompositionObservations throws it, message `${n} categories repeat. Sum them, average them, or show a table.` ("1 category repeats. ..." for one); the lollipop sentence is unchanged.
export function repeatedObservations(spec: SupportedSpec): RepeatedObservationsError | undefined; // the same check without throwing

// src/core/operations/repeat-fixes.ts
export interface RepeatFix { label: 'Sum' | 'Average' | 'Show a table'; calls: TypedOperationCall[]; undoLabel: string }
export function repeatFixes(error: RepeatedObservationsError, retry?: TypedOperationCall): RepeatFix[];
// retry is a data edit (data.*) or a chartType.choose; Columns callers pass a choose of the current type with the full intended assignment.
// Sum (undo "Sum repeated categories"), Average (op 'mean', "Average repeated categories"):
//   choose retry: [chartType.choose {type:'table'}, data.setSummary {groupby, field, op}, retry] (the summary never validates against the chart being left)
//   data-edit retry: [data.setSummary, retry]; no retry: [data.setSummary]
// Show a table (undo "Show a table"): choose retry or none: [chartType.choose {type:'table'}]; data-edit retry: [chartType.choose {type:'table'}, retry].
// columns.setSmallMultiples refusals carry no repeats. repeatedObservations propagates what encodingRows throws; RepeatsBanner catches it and renders nothing.

// src/core/chart-types/carry-over.ts
export function carryOver(previous: SupportedSpec, next: SupportedSpec): SupportedSpec;
// keeps previous `a11y`; keeps each annotation whose anchors fit next's axes (below); copies previous color scale pairs whose domain value is among next's color field values when next's color channel has no scale.
// suggest.ts
export function suggestChartTypes(profile: ColumnProfile, question?: DesignQuestion): GalleryTypeId[];
```

Anchor fit (carryOver): a chart without `x`/`y` channels (pie, donut, table) keeps no annotation. Otherwise each anchor value an annotation sets (`x`, `y`, `x1`, `x2`, `y1`, `y2`) must fit the channel of that axis in `next`: nominal or ordinal, the value is among that field's values in `encodingRows(next)` (compared as strings); temporal, it parses as a date within the field's min and max; quantitative, a number within them. An annotation with any anchor that does not fit is dropped; Undo of the switch brings it back because the switch is one operation.

Question filter (`suggestChartTypes` with a question): candidates in this order, kept when `chartTypeDef(id).fits(profile)` is undefined, first three: comparison `bar, column, grouped-bar, dot, lollipop`; change `line, area, column, stacked-area`; distribution `histogram, dot, range`; composition `donut, pie, stacked-column, stacked-bar`; relationships `point`; geography gives none. With no question, today's ranking. Editor state `question` becomes `DesignQuestion | null`, default `null`. The select "What do you want to show?" above the suggestion row offers "Anything" (null) then Comparison, Change over time, Distribution, Parts of a whole, Relationship; geography is not offered. The question is editor state, not saved.

Where the fixes appear: (1) Chart type tab: a refusal whose cause chain holds a `RepeatedObservationsError` shows the sentence and three buttons on the alert line; `retry` is the call that was refused. (2) Data notice row: `commands.apply`'s refusal notice carries the error and the refused call, and `EditorNotice` shows the buttons. (3) Canvas banner (`src/editor/canvas/RepeatsBanner.tsx`): when `repeatedObservations(present.spec)` finds repeats (a saved file), a notice above the paper with the buttons and no retry. Each button runs `commands.applyAll(fix.calls, fix.undoLabel)`; a refusal from that shows on the same surface.

Scaffold brief (`gpt-6.1-sol`):
1. `composition.ts`: `RepeatedObservationsError` with the count and sentence, thrown by `assertCompositionObservations`; `repeatedObservations(spec)` implemented. Update every test that asserts the old sentence to the new one with its real count (list them).
2. `repeat-fixes.ts` implemented as the contract says (pure). `carryOver` and the question filter stay stubs (`carryOver` returns `next`; `suggestChartTypes` ignores the question).
3. Editor state: `question: DesignQuestion | null`, default `null`. `CommitFailure` gains `repeats?: { error: RepeatedObservationsError; retry?: TypedOperationCall }`, filled by `useCommitFailure.attempt` from the result's cause chain (the attempted call passed in by callers); `EditorNotice` state gains the same `repeats`, set by `commands.apply`'s refusal path. `RepeatsBanner.tsx` is a stub returning `null`, mounted in `Canvas.tsx`.
4. Typecheck and lint; existing tests green.

Test cases (T1 node, `gpt-6.1-terra`; T2 browser, `gpt-6.1-sol`):
- carryOver (T1, `src/core/chart-types/carry-over.test.ts`): through `chartType.choose` on a project made with real operations: a text note on 2019 and a refline at y=100 survive Line → Stacked area (whole `annotations`); a note on a category that Bar's Labels lack is dropped while one on a present category stays; Line → Pie drops all notes and keeps `chrome` and `a11y`; temporal note outside the new range dropped, inside kept; series colors set on Line carry to Stacked area (whole `color.scale`) and, after Group by changes to a field sharing two of three values, only those two pairs carry; Undo of the switch restores every dropped note (editor command test).
- Question (T1, `suggest.test.ts`): each question's whole list on the revenue fixture and on a category-plus-number profile, the fits filter dropping a candidate, geography empty, no question equal to today's ranking.
- Repeats (T1, `composition-repeats.test.ts`, `repeat-fixes.test.ts`): the count over categories, facets and series (two series repeating in one category counts one); singular sentence; `repeatedObservations` matches the thrown error and returns undefined on clean data; each fix's whole calls and undo labels with a data-edit retry, a choose retry and none; Sum after a refused Line → Bar choose (revenue fixture) through `applyAll` builds the bar on summed rows in one undo step; Sum through `applyAll` after a refused `data.setCells` gives one undo step whose undo restores the original project.
- Browser (T2): switch keeps notes and colors and the caption's Undo restores a dropped note (`ChartTypeTab.browser.test.tsx`); the question select lists its six options and "Parts of a whole" narrows the row to Donut, Pie, Stacked column, "Anything" restores the ranking, and pressing a narrowed suggestion applies it with its undo label and keeps `chrome` (restores the two cases dropped in phase 2, rewritten for tiles); a refused pick on the tab shows the three buttons and Sum applies the summary and the pick as one step; a Data cell edit that repeats a year shows the notice with the buttons and Average applies both, Show a table switches to a table and keeps the edit; a saved file with repeats shows the banner and Sum clears it (`src/editor/canvas/repeats-banner.browser.test.tsx`, opening the file through the library import); Publish lists "14 series compete for color…" for a 14-slice pie (`publish.browser.test.tsx`).

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/core/chart-types/carry-over.ts, src/core/chart-types/suggest.ts, src/steps/visualize/chart-type/Suggestions.tsx | contracts | src/core/chart-types/carry-over.test.ts, src/core/chart-types/suggest.test.ts, src/steps/visualize/chart-type/ChartTypeTab.browser.test.tsx | gpt-6.1-sol | merged | foreman/catalog-4a | T1's carry-over and suggest files, T2's tab cases and the typecheck pass |
| b | M | src/steps/visualize/chart-type/CommitAlert.tsx, src/steps/visualize/chart-type/useCommitFailure.ts, src/steps/visualize/chart-type/ChartTypeTab.tsx, src/editor/EditorNotice.tsx, src/editor/canvas/RepeatsBanner.tsx, src/editor/RepeatFixes.tsx | contracts | src/editor/canvas/repeats-banner.browser.test.tsx, src/steps/data/data-edits.browser.test.tsx, src/steps/visualize/chart-type/chart-type-operations.browser.test.tsx | gpt-6.1-sol | merged | foreman/catalog-4b | T2's repeats cases and the typecheck pass |

### Phase 5: Should types

Demo: the election donut (an arc with `startAngle: -π/2, endAngle: π/2`) is a tile in Parts of a whole and reads back as its own type.
Depends on: phase 2

Election donut now. Waterfall, dual axis, arrow plot and bullet bars follow as RFC 21 verifies them; bar list and beeswarm once `SupportedSpec` (`src/core/spec-kind.ts:6`), `Preview.tsx`'s compile paths, thumbnails and export are widened.

Scoped at 470f9da. OpenChart 9.2.3 lays out `{ type: 'arc', innerRadius: 0.6, startAngle: -π/2, endAngle: π/2 }` correctly: `validateSpec` accepts it and `compileChart` gives one arc per row across the half sweep in proportion to the values (220 of 435 seats spans 1.589 rad), so RFC 21's row is verified and no engine work is needed. Phase 5 shares no file with phase 4's lanes, so it runs beside them. It is one lane that writes its own tests, since it is one type.
- Type: id `election-donut`, name "Election donut", plural "Election donuts", group Parts of a whole after Donut, roles and channels as Donut's (Labels on `color`, Values on `theta`, `stacks: true`, `smallMultiples: true`), fits as Pie and Donut. Build writes `mark: { type: 'arc', innerRadius: 0.6, startAngle: -Math.PI / 2, endAngle: Math.PI / 2 }` and keeps the rows in data order (the parliament reading is left to right).
- Derivation: `arcShape` gains `halfSweep` (the span is π within 1e-10); an arc with `halfSweep` and a hole derives to `election-donut`. A half sweep with no hole and any other partial sweep stay unmatched (custom chart), as today.
- The pie and donut checks by id (`assign.ts:152`, `columns.ts:126`) become a check on the Parts of a whole group, so the new type stacks and facets the same way (the final review item).
- Thumbnail: an `election-donut` kind in `src/shared/ChartThumbnail.tsx` (a half ring in the donut's style), wired in `src/library/ChartThumb.tsx` and `CHART_TYPE_LABELS` ("Election donut chart").
- Tests (lane writes them; watch each fail): `parts.test.ts` builds it on the parties fixture (whole encoding and mark, validates, compiles, derives back); `shape.test.ts` or `derive.test.ts` the half sweep with and without a hole and a quarter sweep near miss; `registry.test.ts` 19 types; `families.test.ts` the derivation table row; a new `src/steps/visualize/chart-type/election-donut.browser.test.tsx`: the tile is in Parts of a whole after Donut, picking it on a party/seats paste draws the half ring and selects the tile, and reopening the tab reads it back as Election donut.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | S | src/core/chart-types/parts.ts, src/core/chart-types/types.ts, src/core/chart-types/metadata.ts, src/core/chart-types/shape.ts, src/core/chart-types/derive.ts, src/core/chart-types/assign.ts, src/core/operations/columns.ts, src/core/chart-type.ts, src/shared/ChartThumbnail.tsx, src/library/ChartThumb.tsx | contracts | src/core/chart-types/parts.test.ts, src/core/chart-types/registry.test.ts, src/core/chart-types/families.test.ts, src/steps/visualize/chart-type/election-donut.browser.test.tsx | gpt-6.1-terra | merged | foreman/catalog-5a | its tests, src/core, src/library and the typecheck pass |

## Log

- 2026-11-29: plan written from the reviewed RFC against main at b41259a (OpenChart 9.2.3). No scaffold. Open decisions 1 to 4 of the RFC were already decided (Columns above the gallery, suggestions as a row, "Series" and "Value", open new charts on the first suggestion). Decisions this plan settled by convention are under Decisions: one central `typeOfShape` table, the RFC's phase 1 split into plan phases 1 and 2, `revenue-to-bars.json` becoming `grouped-bar`, the first suggestion through `history.state`, Group by auto-filled only when Labels repeat, thumbnails from the board's SVG paths.
- 2026-11-29: plan critique (devils-advocate, opus) returned 8 findings; each was checked against the code and all 8 held and were applied. (1) `profileColumns` took rows the spec does not expose; it now takes the spec and reads `encodingRows`, `visibleFields` and `fieldType`, and phase 3 moves it to `runRecipe`. (2) Arc and point marks were not checked by `assertCompositionObservations`; scaffold step 4 extends it, with `composition-repeats.test.ts`, and moves `markOf` to shape.ts. (3) Phase 2's gallery and Columns lanes each needed the other's code for their browser cases; they are one opus lane (2/b), phase 2 has three lanes, and the question-driven cases are dropped until phase 4 restores the question select. (4) Phase 2's scaffold would not typecheck and was too large; it now deletes the retired files, stubs the components, keeps only the operations, the derive switch and the tab wiring (judged about one S), and test lanes write the operation and e2e helper cases. (5) `run.test.ts`, `project.test.ts`, `document.test.ts` and `commands.test.ts:438-440` broke with no owner; 2/a owns them, and `compose` goes inline only after they move. (6) Suggest called fits, which made 1/c wait on 1/a and 1/b; suggest ranks shapes only, and the fixtures' build check moves to `families.test.ts` at the gate. (7) The first-suggestion hook would show a notice on refusal and did not say how files are told apart; it uses `applyInDialog` behind a `suggestChartTypes` check, and 2/c exports `importFormat` and owns `new-chart.ts`'s subtitle hunk (merge risk with `deliver/data-grid` logged under Integration notes). (8) The chart-types import rule missed `src/charts/`; it is widened. Nothing was rejected. `plan_graph.py validate` ok.
- 2026-11-29: execution switched from ce:deliver to ce:sprint at the user's request, with lanes, test lanes and reviews delegated to Codex through foreman: `gpt-6.1-sol` (not 6.2) for the former opus lanes, `gpt-6.1-terra` for the former sonnet lanes. Landing branch renamed `sprint/chart-catalog`. Delegation section added with the skill files each contract's Read first lists. The deliver critique stands in for sprint's plan critique.
- 2026-11-29: sprint started. Main had moved from b41259a to b3e10fb (RFC 04 merged through `grid-phase-4`, RFC 09 Tables, the architecture and test cleanup; OpenChart 9.3.0). Phase 1's files are unchanged there except line numbers (`assertCompositionObservations` now at `composition.ts:218`) and `core-boundary.test.ts`, which now also checks core test files (they may import `src/test` and `src/samples`). Phase 2's references (`NewChartScreen.tsx`, `new-chart.ts`, `parse.ts`, `operations/chart-type.ts`, `prepare-spec.ts`, typed operation calls, the trimmed `studio.spec.ts`) changed and are re-checked when phase 2's briefs are written. RFC 04 being merged means phase 3 waits only on items 1, 3 to 7 being on main; checked then. The phase 1 scaffold runs as one `gpt-6.1-sol` run in the landing worktree (the plan's "one agent on the landing branch"), reviewed by the orchestrator before commit.
- 2026-11-29: phase 1 contracts and stubs committed as 48aa5b2 (one `gpt-6.1-sol` run; one question settled: the row key moved out of `roleChannel` into `rowKeyOf`/`keyEncoding`). Its own review found two bugs, fixed with regressions: `roleChannel` could pick the key channel, and categorical points ignored temporal color series. The scaffold also added `build-base.test.ts`. `bun run test` alone (201 files, 2127 tests) 29s; the full gate is `rr gate` (lint, typecheck, vitest and Playwright in three shards), green on 48aa5b2 in 140s with a cold first sync. Test lanes T1 to T4 started on `gpt-6.1-terra` from 48aa5b2. Their output is the quality check for terra: if two or more need substantial rework, 1/a, 1/b, 2/a and 5/a move to `gpt-6.1-sol` (user's instruction).
- 2026-11-29: T1, T2, T3 landed (gpt-6.1-terra; 1 question each at most, from a gap in the orchestrator's T1 contract). Read against the case list: whole-result assertions, real engine calls, every listed case present; no rework, so terra stays on 1/a and 1/b. The four `families.test.ts` derivation rows pass on the scaffold, so each was watched failing: forcing `series: false` in `deriveType` failed revenue-bars and the pattern list; dropping the `line` row failed revenue, visits and the pattern list; restored. The text-only fixture row returned early and could never fail, so it was dropped (assign.test.ts covers its empty ranking).
- 2026-11-29: phase 2 references re-checked at 870eb37 by a read-only agent. Changes written into phase 2 under "Re-checked at 870eb37": `source-reading.ts` used `pickedSpec`/`compose` and is now rewritten by the scaffold; 13 more test files called `chartType.compose` and are rewritten by the scaffold (typed calls make them typecheck failures); the e2e chart-type cases shrank to the one keep-list journey and the phone dismissal case now lives at `ChartTypeTab.browser.test.tsx:149-158`; `useStartChart` opens Data and `openHash` replaces `history.state`, so 2/c's flag goes through a new `openHash` options argument and 2/c owns `start-chart.ts`; `hidden-columns` and `stack-columns` browser tests go to T2; `chart-type-operations.browser.test.tsx:41-62` joins the question-driven cases dropped until phase 4.
- 2026-11-29: 1/a, 1/b (gpt-6.1-terra) and 1/c (gpt-6.1-sol) merged; `src/core` green (96 files, 1365 tests). Terra lanes needed no rework: today's sentences kept, 1/a found `metadata.ts` itself and asked before departing from its contract. Found in passing, pre-existing and out of scope: `inferField` in `src/core/document.ts:57` calls `String` on every cell, so a JSON cell whose `toString` is not a function (`{ category: { toString: 'West' }, amount: 1 }`) throws `TypeError: Cannot convert object to primitive value` from every `fieldType` caller (profiling, `prepareSpec`, the Data step). OpenStudio code, not OpenChart; left for a separate fix.
- 2026-11-29: 1/d (gpt-6.1-sol) merged; its screenshot at 320 px checked by eye. Phase 1 gate (`rr gate`) green in 72s; tagged `catalog-phase-1`. For the final review: `TileGrid.tsx` copies `Tile.tsx`'s class string and content markup, since the lane could not edit `Tile.tsx`.
- 2026-11-29: the `inferField` crash fixed on main (19ffee3: a column holding plain JSON objects types as text; lists keep `String()`'s reading) and main merged into the landing branch (6a4f43c). Phase 2 scaffold committed as cd6deb8 (one `gpt-6.1-sol` run): the three operations implemented, compose and applySuggestion removed with every caller moved to `chartType.choose`, the retired gallery files deleted, the tab rewired over stubs. Failing until the test and implementation lanes land: node `chart-type.test.ts`, `run.test.ts` (2/a), `parse.test.ts` (2/c), `one-path.test.ts` (T1); browser ChartTypeTab, chart-type-operations, CustomChartNotice, authoring, hidden-columns, stack-columns (T2) and `project-format.browser.test.tsx` (T3). Test lanes started from 6a4f43c: T1 and T3 on `gpt-6.1-terra`, T2 on `gpt-6.1-sol` since its tests set the tab's visible contract.
- 2026-11-29: phase 2 test lanes landed (T1 28dd404, T3 0eafdc6, T2 1a643b4, recorded as `Scaffold:`); 2/a (gpt-6.1-terra) and 2/c (gpt-6.1-sol) started from 0eafdc6 and merged. 2/a's lollipop fixture retyped a date column to text to get past a false repeats refusal, which exposed a phase 1 bug: Bars, Columns and Lines passed a date or number Group by through as a temporal color, which the repeats check ignores and OpenChart draws as a gradient; fixed with `groupChannel` (75e5e3f, nominal unless ordinal; Scatter keeps temporal color) and the fixture restored. With 2/c in, the editor's Import data opens on the first suggestion, so twelve Data step tests written for a table now undo it first through `importTable` in `src/test/data-step.ts`. T3's deferred near misses checked after 2/c: the JSON and sample cases used the composition sample, whose suggestions all refuse, and the reload case re-applied a suggestion to a chart already showing it, so none could fail; moved to the ranking sample and to undo-then-reload, then watched failing (1e39fd5). Questions this phase came from contract gaps (reload boundary, temporary mutation, sibling-lane tests in an acceptance command, `openHash`'s declared type, the hook's missing spec), not from the models. 2/b started from 1a643b4.
- 2026-11-29: 2/b (gpt-6.1-sol) merged: Columns, the suggestion row and the gallery; screenshots at 320 px and 390x844 checked by eye against the boards (the question and repeats fixes are phase 4; the Pickers board's search and icons in Select are not in the existing Select). Its review found a column named `__none__` colliding with None: fixed in ColumnsSection; the same collision in the shared `fieldOptions`/`withNone` (`src/steps/field-options.ts`) that Refine uses is a follow-up. Inline cleanup: `compose`, `compositionNames`, `isComposition`, `CompositionRoles`, `defaultRoles` and their helpers deleted (40ebd3e). Phase 2 gate (`rr gate`, 2,469 vitest tests and Playwright) green in 78s; tagged `catalog-phase-2`. Phase 3 scaffold brief, test cases and lane briefs written (a3a1835).
- 2026-11-29: phase 3 landed. Scaffold c839527 (gpt-6.1-sol; one question: the plan's `Recipe` type is `RecipeStep[]`). T1 (terra) and T2 (sol) test lanes merged as 81c22f0 and 89ec80a (recorded as `Scaffold:`); T1's two phase 2 cases expecting Pie to refuse two Values moved to Bar. Settled during the phase and written above: a stacked pie or donut is always faceted on the stack key, and turning that off is refused with the repeats sentence; one Value on a type that needs Group by keeps its refusal (Columns never changes the type); a calculated column is refused from several Values ("... comes from a calculation, so it can't be stacked with other Values. Choose columns from the data."); Values stays a single select while a Group by is set, because the multi-select made swapping a Value impossible there. 3/a (sol) also took `chart-type.ts` so switching type restacks from the rows before the stack; 3/b (sol) also took `Suggestions.tsx` and `TypeGallery.tsx` after its review found both profiled the stacked rows (a suggested Area dropped the stack; Scatter was dimmed). Screenshot at 320 px checked by eye. Gate green; tagged `catalog-phase-3`. For the final review: `applyFirstSuggestion`'s label builds a throwaway operation context; pie and donut are named by id in `columns.ts` and `assign.ts`; `ValuesPicker` reads the project from `useEditor` beside its `spec`/`recipe` props; faceted x labels sit 12px apart at panel edges ("20242023" at tablet width, OpenChart 9.3.0 lays them out correctly, so this is spacing). Follow-up: several Values that include calculated columns need the stack to run after authored transforms.
- 2026-11-30: phase 4 scaffold 470f9da (gpt-6.1-sol): `RepeatedObservationsError` with count, groupby and field; `repeatFixes` and a shared `repeatsCause`; refusals keep the repeats and the refused call on the tab and in the notice; `question` is `DesignQuestion | null`. Test lanes T1 (terra, 8ede2e9) and T2 (sol) merged; Scaffold: 5cc215a. The test contract template now carries the fix-the-product rule too (it only reached implementation briefs before). T1 loads a range note from a saved file and calls `carryOver` directly for a destination scale, since no operation makes either. Phase 5 scoped and run beside phase 4: OpenChart 9.2.3 draws the half sweep correctly, so RFC 21's election donut row is verified. 5/a (terra) merged: the 19th type, `halfSweep` in the shape, the pie/donut id checks replaced by the Parts of a whole group (a final review item); catalog-wide test lists gained the type with approval, and the Custom chart notice fixture moved to a quarter sweep. Screenshot at 320 px checked by eye. 4/a and 4/b (sol) started from 5cc215a.
