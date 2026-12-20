# RFC 05 technical design: chart type gallery and catalog

> **Status:** REVIEWED (2026-11-29, devil's-advocate); IMPLEMENTED (2026-11-30); amended 2026-11-30 for calculated Values (see "The fold as a `FoldTransform`")
> **Product plan:** [05 Chart type gallery and catalog](../05-chart-catalog.md)
> **Execution plan:** [sprint-chart-catalog.md](../sprint-chart-catalog.md) (critiqued, not started)
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `NoData` (Visualize before any data); `ChartType` (Chart type, suggestions in a row); `ChartTypeTags` (Chart type, suggestions as tags); `Phone` (Visualize on a phone); `Pickers` (Field and color pickers); `DataRecipe` (Data, a recipe step broken after a replace); `ColumnsValues` (Chart type, five series and the Values picker open); `ColumnsRoles` (Columns roles, repeated categories and tile focus); `PhoneSheets` (Chart type, Annotate and Publish on a phone).
> **Depends on:** RFC 04 phase 4, for phase 2 only, with these changes to `plans/archive/sprint-data-grid.md`: (1) `recipe.stack` accepts `owner: 'columns'` from `columns.set`, and a Columns stack always sits after every other non-summary step and before the summary; `recipe.moveStep` refuses to move it ("This step is managed in Columns."). (2) `data.deleteColumn` and `data.setColumnHidden` refuse a column that a Columns step reads with "Rate is a value in Columns. Remove it there first." instead of "Remove that step first". (3) `brokenSteps` reports a broken Columns step, and the replace notice says "1 column in Columns is missing: Rate. Choose its values again in Chart type." (4) The `withDataSteps` change in lane 4/a keeps refusing a second summary (`parse.ts:53-54` allows one). RFC 06 (`plans/archive/technical/06-refine-controls.md`) owns the contents of each type's `refine` list and the section order (its `SECTION_ORDER`), removes Refine's field pickers in its phase 1, and replaces `mark.setAreaComparison` with `mark.setStack` in its phase 2. RFC 07 relies on `carryOver` keeping `a11y`, `description`, `tooltip` and whole notes. RFC 21's verification row covers the Should types.
> **Written against:** main at bde4f6f, OpenChart 9.2.2

## Summary

The eight compositions become a chart-type registry in `src/core/chart-types/`. It holds one entry per named type (18 for the Must list), and each entry declares:
- its column roles,
- the rule that dims its tile,
- a pure build function to an ordinary `ChartSpec` or `TableSpec`,
- a `matches` test that reads the type back from a spec,
- which Refine sections and operations it offers, a list that RFC 06 fills in.

The Chart type tab renders the registry as a grouped gallery under a Columns section. When Values has several columns, they are stored as a recipe stack step owned by Columns. Every type on the Must list compiles in OpenChart 9.2.2 as a single-mark chart, so the Must list needs no engine work and no widening of `SupportedSpec`.

## Current state

- **Compositions.** `compositionNames` lists bar, line, area, point, lollipop, range, histogram and table (`src/core/composition.ts:14-23`). `compose()` builds each one from four roles: `x`, `y`, `series` and `end` (`:65-71`, `:98-117`).
  - It keeps only the data, fields, chrome, theme, watermark and animation (`:119-128`), so a switch drops `a11y`, `description`, `tooltip`, labels, legend and annotations. The tab says so (`TypeGallery.tsx:21-23`).
  - A bar with a series is always grouped (`:177-180`). An area never gets `stack`, so it uses the engine's default, which stacks (`openchart-core/dist/index.d.ts:3712-3724`).
  - `assertCompositionObservations` refuses a category and series pair that repeats (`:218-262`). `prepareSpec` reruns it whenever a recipe or source change alters the data (`src/core/prepare-spec.ts:144-150`), so a Data edit that creates repeats is refused with that sentence. Opening a saved file skips the check (`checkedPreparedSpec`, `:181-186`).
- **Chart type ids.** `ChartTypeId` is a composition, `map` or `custom` (`src/core/chart-type.ts:16`), labelled at `:19-30`.
  - `deriveChartType` reads only the mark (`:50-63`). `updateSpec` re-derives the type on every spec change (`src/core/project.ts:112`). `chartType.choose` and `chartType.compose` then overwrite it with the type that was picked (`src/core/operations/chart-type.ts:114-126`).
  - `checkV2Fields` refuses an unknown `chartType` (`src/core/project-format/parse.ts:102-105`).
  - The library stores the label (`src/charts/chart-record.ts:25`) and maps it back to a sketch (`src/library/ChartThumb.tsx:8-24`).
- **The handoff's starting points, checked.** The handoff predates the structure refactor and the error-handling pass.
  - `isSupported` and `SupportedSpec` already live in core (`src/core/spec-kind.ts:6-11`). Nothing needs moving.
  - `CompositionControl` and `src/ChartControls.tsx` are gone. `ChartTypeTab` already renders `CompositionFields`, `Suggestions` and `Gallery` (`src/steps/visualize/chart-type/ChartTypeTab.tsx:18-28`). Groups and fit rules sit in the steps layer (`gallery.ts:29-35`, `:103-127`).
  - Thumbnails are hand-drawn and keyed by composition (`src/shared/ChartThumbnail.tsx:12`, `:25-50`), which answers the product plan's question about thumbnails.
  - `StepOwner = 'data' | 'columns'` already exists (`src/core/recipe/types.ts:7`). The Data step keeps Columns steps on restore (`src/core/recipe/data-steps.ts:75`) and lists them apart (`src/steps/data/Recipe.tsx:35`). The missing piece is a fold, and RFC 04 contracts one as `StackStep`.
  - Widening `SupportedSpec` to `LayerSpec` and `BarListSpec` is only needed for the Should list.
- **Suggestions.** The tab uses `recommendCompositions(rows, question, roles)` (`Suggestions.tsx:36-39`, `openchart-engine/dist/index.d.ts:1962`). Given a repeated category, it returns nothing for comparison or composition, and only `line`, `point` or `histogram` otherwise. It never suggests stacked, pie or donut types.
- **Refine.** These operations set fields: `axis.setField`, `axis.setIntervalEndpoint`, `colors.setField` and `mark.setSmallMultiples` (`src/core/operations/refine-chart.ts:89`, `:136`, `:161`, `:177`). `mark.setAreaComparison` (`:186`) writes `stack`; it stays until RFC 06 phase 2 replaces it with `mark.setStack`.
- **New charts start as tables** (`src/core/new-chart.ts:25`).

## Design

### Modules and boundaries

| Module | Holds | May import |
| --- | --- | --- |
| `src/core/chart-types/types.ts` | `ChartTypeDef`, `RoleDef`, `ColumnAssignment`, `ColumnProfile`, `RefineSection` | `core/spec-kind`, OpenChart types |
| `src/core/chart-types/registry.ts` | `CHART_TYPES` (ordered), `GALLERY_GROUPS`, `chartTypeDef(id)` | the family modules |
| `bars.ts`, `columns.ts`, `lines.ts`, `parts.ts`, `points.ts`, `distribution.ts`, `table.ts` (same folder) | One `ChartTypeDef` per type | `core/composition` helpers, `core/document` |
| `src/core/chart-types/shape.ts` | `chartShape(spec)`: the facts `matches` reads (see the decision table) | OpenChart types |
| `src/core/chart-types/assign.ts` | `profileColumns`, `autoAssign`, `readAssignment`, `checkAssignment` | `core/recipe`, `core/document` |
| `src/core/chart-types/derive.ts` | `deriveChartType(spec)`: the single entry whose `matches` holds, else `custom` | `registry`, `shape` |
| `src/core/chart-types/suggest.ts` | `suggestChartTypes(profile, question?)` | `registry` |
| `src/core/chart-types/carry-over.ts` | `carryOver(previous, next)` | OpenChart types |
| `src/core/operations/columns.ts` | The `columns.*` operations, added to `AREA_OPERATIONS` (`src/core/operations/registry.ts:17-26`) | `core/chart-types`, `core/recipe` |
| `src/steps/visualize/chart-type/` | `ColumnsSection`, `ValuesPicker`, `Suggestions`, `TypeGallery`, `CommitAlert` | `editor`, `ui`, `core` |
| `src/ui/TileGrid.tsx` | The gallery's keyboard grid (see Interface) | nothing of ours |

- `src/core/chart-type.ts` keeps `ChartTypeId`, `CHART_TYPE_LABELS` and `markOf`. Its labels are built from the registry.
- `composition.ts` keeps `visibleFields`, `encodingRows`, `fieldChannel`, `CompositionError` and `assertCompositionObservations`. `compose`, `compositionNames` and `CompositionRoles` are deleted once nothing calls them.
- Fit rules move into core, so the assistant and the API (RFC 16, 19) see the same reasons the tiles show.
- The registry is a plain array, not a class hierarchy.

```ts
/** One named chart type. Entries build ordinary OpenChart specs; nothing here is saved. */
export interface ChartTypeDef {
  id: ChartTypeId;                 // 'stacked-bar'
  name: string;                    // 'Stacked bars' (tile and undo label)
  group: GalleryGroup;             // 'Bars' | 'Columns' | 'Lines and areas' | 'Parts of a whole' | 'Distribution' | 'Correlation' | 'Tables and maps'
  roles: readonly RoleDef[];       // the pickers Columns shows, in order
  smallMultiples: boolean;         // offers the switch (line, column, pie, donut)
  /** Why `profile` cannot make this type ("Needs two numeric columns"), or undefined. */
  fits(profile: ColumnProfile): string | undefined;
  /** @throws {CompositionError} with a sentence when the assignment cannot build this type. */
  build(spec: SupportedSpec, assignment: ColumnAssignment): SupportedSpec;
  /** Whether a spec with this shape is drawn as this type. Exactly one entry matches any shape. */
  matches(shape: ChartShape): boolean;
  /** Membership only, filled by RFC 06: which sections the type shows and the operations their controls call. RFC 06's SECTION_ORDER sets the order. */
  refine: readonly { section: RefineSection; operations: readonly OperationName[] }[];
}
export type RoleId = 'labels' | 'values' | 'end' | 'groupBy' | 'x' | 'y' | 'size';
/** `stacks`: two or more columns in this role become one Columns stack step (only Values does). */
export interface RoleDef { id: RoleId; label: string; accepts: readonly FieldType[]; min: number; max: number; stacks: boolean }
export type ColumnAssignment = Partial<Record<RoleId, string[]>>;
export type RefineSection = 'axes' | 'colors' | 'labels' | 'bars' | 'lines' | 'areas' | 'slices' | 'points' | 'sorting' | 'legend';
```

The Must types. Each was compiled and validated against 9.2.2 (see Engine work).

| Group | Types (id) | Roles | Built as |
| --- | --- | --- | --- |
| Bars | `bar`, `stacked-bar`, `grouped-bar`, `split-bars`, `lollipop`, `dot`, `range` | Labels, Values, Group by; range is Labels, Start (`values`, one column), End (`end`, one column) | `bar` with Labels on y and Values on a quantitative x. Stacked bars use `stack: 'zero'`, grouped bars `stack: null`, and split bars facet on `column`. A dot plot is a `point` with a nominal y. A range is `range` with Start on `x` and End on `x2` |
| Columns | `column`, `stacked-column`, `grouped-column` | Labels, Values, Group by | `bar` with Labels on x (nominal, ordinal or temporal) and Values on y |
| Lines and areas | `line`, `area`, `stacked-area` | Labels, Values, Group by | Stacked area writes `stack: 'zero'`; Area writes `stack: null` only when it has a series |
| Parts of a whole | `pie`, `donut` | Labels, Values | `arc` with `theta`; a donut sets `innerRadius: 0.6` |
| Distribution | `histogram` | Values (one) | `histogram` |
| Correlation | `point` (Scatter) | X, Y, Size, Group by | `point` with two quantitative axes |
| Tables and maps | `table` | none | today's `composeTable` (`composition.ts:130-145`) |

`map` and `custom` stay as ids with no tile. Ids and labels that exist today keep their label strings ("Bar chart", "Scatter plot"), so the library's stored labels still map to a sketch. `sketchFor` becomes a lookup over the registry's labels, with `arc` as the fallback.

**Matching is a decision table, not one rule per entry.** `chartShape(spec)` reduces a spec to five facts:
- **mark:** the string from `markOf`.
- **orientation:** `horizontal` when x is quantitative and y is not; `vertical` when y is quantitative and x is nominal, ordinal or temporal.
- **series:** true when `color` is a field channel whose field differs from the category field (Labels). A `detail` field (`openchart-core/dist/index.d.ts:3866`) is not a series: in 9.2.2 the engine groups by `detail` only for density marks (`distributionGroupFields`, `openchart-engine/dist/index.js:771-777`), and bars, lines and areas draw one series whatever it holds. A `color` field equal to the category field, which RFC 06's highlight writes on bar and column with `legend: null`, is not a series, and neither is a lone `color = { value }`.
- **stacked:** read from the value channel's `stack`. Undefined, `true`, `'zero'`, `'normalize'` and `'center'` count as stacked, since the engine stacks bars and areas by default (`index.d.ts:3712-3724`). `false` and `null` count as not stacked.
- **facet:** `column`, `facet`, `row` or none.

| mark | Shape | Type |
| --- | --- | --- |
| `bar` | horizontal, facet `column` | `split-bars`, whatever `stack` says: each panel holds one series, so the stack value draws nothing different |
| `bar` | horizontal, series, stacked | `stacked-bar` |
| `bar` | horizontal, series, not stacked | `grouped-bar` |
| `bar` | horizontal, no series | `bar` |
| `bar` | vertical: the same three cases | `stacked-column`, `grouped-column`, `column` |
| `area` | series and stacked | `stacked-area` |
| `area` | otherwise (no series means nothing to stack, whatever `stack` says) | `area` |
| `line`, `lollipop`, `range`, `histogram` | any | the type of the same name |
| `point`, `circle`, `beeswarm` | one nominal or ordinal axis | `dot` |
| `point`, `circle`, `beeswarm` | otherwise | `point` (beeswarm and circle derive to `point` today) |
| `arc` | full sweep, `innerRadius` 0 or absent | `pie` |
| `arc` | full sweep, `innerRadius > 0` | `donut` |
| table | any | `table` |
| anything else | for example a bar with two quantitative axes from `axis.setField`, a partial arc, or a map | `custom` or `map` |

- `'normalize'` and `'center'` count as stacked in both stacked families, so RFC 06's "share of total" stays in Stacked bars, Stacked columns or Stacked area. For bars with a series, `false` or `null` is grouped and every other value is stacked. For areas with a series, `false` or `null` is Area and every other value is Stacked area. Without a series, the stack value is ignored.
- A `facet` or `row` facet never changes the type, so the small-multiples switch, `mark.setSmallMultiples` and `colors.setField` keep the type, or move it between series and no series.
- `revenue-to-bars.json` still holds: `chartType.choose` with `bar` puts the temporal `year` in Labels on y, and the chart reads back as `bar`.

**`chartType` is a cache of `deriveChartType(spec)`.**
- `chartType.choose` stops overwriting it, because the type it builds derives to itself.
- Every v2 file re-derives it on read, not only unknown ids. Files imported before this RFC store pie and donut as `custom` (`chart-type.ts:50-63`) and read back as their real type. An unknown or stale id is never an error.
- A file written by this build therefore always records the type RFC 06's `requireRefineOperation` expects.

**Columns.**
- **What `fits` counts.** `profileColumns` counts the columns in the data, not the assigned ones. It takes the visible columns of the rows after the Data-owned steps and before any Columns step, and counts each by `fieldType` (`core/document`). These are the columns an author could assign.
- **Reading the assignment back.** `readAssignment(project)` takes Labels, End and Size from the encoding (`x2` for End). It takes Group by from the same series rule `chartShape` uses: a `color` field equal to the category field is not Group by, and neither is a `detail` field. Values come from the Columns stack's `columns`, or from the measure channel when there is no stack. A chart made by an agent or imported as JSON shows its Columns correctly.

### Project format and operations

There are no new fields. The format stays at version 2, and `chartType` gains the new ids. Every operation runs through `applyOperation` (`src/core/operations/apply.ts:78-101`). Refusals are `OperationRefusedError` or `CompositionError` (`apply.ts:32-40`).

| Name | Input | Label | Refusals |
| --- | --- | --- | --- |
| `chartType.choose` (widened) | `{ type: ChartTypeId; assignment?: ColumnAssignment }`. Without an assignment, it keeps each current role the new type has, then fills the rest with `autoAssign` | "Change chart type to Stacked bars" | the type's `fits` reason; `map` or `custom`: "Choose a chart type from the gallery." |
| `columns.set` | `{ role: RoleId; columns: string[] }`; an empty list clears an optional role | "Show Revenue and Profit as values", "Group by Region", "Clear Group by" | a role the type lacks: "Pie charts have no Group by."; an unknown column: "Region is not in the data."; a column already in another role: "Region is already in Labels."; the wrong type: "Values takes numeric columns. Region is text."; more columns than the role allows: "Range plots take one end column."; clearing a required role: "Pie charts need Labels."; several Values and a Group by together: "Use several Values or a Group by column, not both." |
| `columns.setSmallMultiples` | `{ on: boolean }` | "Split into small multiples", "Combine small multiples" | a type without the switch; nothing to split: "Choose a Group by column or several Values first." |
| `columns.sumRepeats` | `{ op: 'sum' \| 'mean' }` | "Sum repeated categories", "Average repeated categories" | a summary already in the recipe: "The data is already summarized. Change it in Data."; range or scatter: "Range plots need one row per category. Filter the rows in Data." |
| `chartType.applyFirstSuggestion` | `{}` | "Change chart type to Line chart" | no suggestion fits: "Choose a chart type." |

**Values with several columns** (phase 2). `columns.set` on a role with `stacks: true` and two or more columns writes one Columns-owned `StackStep`.
- The step uses key "Series" and value "Value", each suffixed " 2" and up when a source column already has that name.
- It sits after every other non-summary step, so filters and sorts the author adds in Data read source columns.
- The spec is rebuilt with the key as Group by. Going back to one column removes the step.
- RFC 04's `recipe.removeStep` refuses to delete it ("This step is managed in Columns.").
- Series colors survive switches, because the key field and its values (the column names) do not change.
- No other role stacks. Range's Start and End are two single-column roles, which phase 1 can assign.

**`columns.sumRepeats`** adds a Data-owned summarize step through `withDataSteps` (`data-steps.ts:69-117`). It groups by Labels and Group by, or by Labels and the stack key, so the author can remove it in Data. It works whether or not the rows repeat yet, which lets a fix run before the edit it rescues (see Errors).

**`chartType.applyFirstSuggestion`** is called by `startEditorChart` (`src/editor/commands/start-chart.ts:88`) right after a chart is created from imported or pasted data. It is a separate history entry, so Undo returns to the table that `tableProject` made. Samples and duplicated charts keep their type.

**Retired operations.** `chartType.compose` and `chartType.applySuggestion` go; no evaluation case uses either. `axis.setField`, `axis.setIntervalEndpoint`, `colors.setField` and `mark.setSmallMultiples` stay registered. RFC 06 phase 1 removes their pickers from Refine. Until then, Columns and Refine can both set fields, and derivation keeps `chartType` right either way. `mark.setAreaComparison` stays as it is until RFC 06 phase 2 replaces it with `mark.setStack`. Both move a chart between Area and Stacked area, and `mark.setStack` also moves bars between grouped and stacked, by derivation alone.

**Switching keeps work.** `carryOver(previous, next)` decides what survives a type change.
- It carries every top-level key of the previous spec except `mark`, `encoding` and keys only one family has: `columns`, `rowKey`, `search`, `pagination` and `mobileLayout` for tables, and `transform` when the new type is a table. That keeps `a11y`, `description`, `chrome`, `theme`, `labels`, `legend`, `locale` and anything later RFCs add.
- `encoding` is rebuilt by the type, then gets:
  - `tooltip` channels whose fields still exist;
  - the previous `color` channel's `scale`, `legend` and `highlight` when its field is unchanged;
  - `key`.
- Annotations are matched by field, not by channel. Each anchored coordinate belonged to the field on that channel before the switch, and moves to whichever positional channel carries that field afterwards. A bar to column switch therefore swaps x and y instead of dropping the note. A note whose field is no longer on a positional channel is dropped, and so is every note when the new type is a table or an arc. Kept notes are copied whole (RFC 07).

### Engine work

Checked against 9.2.2 by running `validateSpec` and `compileChart` from `@opendata-ai/openchart-engine` on one spec per type. All of these validate and compile:
- bars and columns: plain, stacked, grouped and split;
- lollipop, dot plot and range plot;
- line, area and stacked area;
- pie and donut;
- scatter and bubble (`size`);
- histogram;
- faceted lines and pies;
- a fold in `spec.transform`.

Stacked and grouped bars give different geometry, and `encoding.column` gives a faceted layout. The relevant types are `EncodingChannel.stack` (`openchart-core/dist/index.d.ts:3736`), `theta`, `facet`, `row` and `column` (`:3914`, `:3921`, `:3928`, `:3935`), `MarkDef.innerRadius` (`:3278`) and `FoldTransform` (`:6527`).

| Item | Status | Where |
| --- | --- | --- |
| Must types | None needed | |
| Election donut | Already expressible: an `arc` with `startAngle: -π/2, endAngle: π/2` validates and compiles to a half ring | RFC 21's verification row can mark it verified |
| Any `innerRadius` above zero compiles to 0.6 of the outer radius (0.2, 0.9 and 20 all do) | The donut tile works; RFC 06's hole-size control waits | tryopendata/openchart#146 |
| Waterfall, dual axis, arrow plot, bullet bars | Need `LayerSpec` or new marks | RFC 21 row, as listed |
| Mounting `LayerSpec` and `BarListSpec` | Should phase only: widen `SupportedSpec` (`spec-kind.ts:6`), and add `compileLayer` and `createBarList` paths to `Preview.tsx:141-160`, thumbnails and export | This RFC, phase 4 |

The editor draws tile thumbnails, which are chrome, and never chart output.

### Interface

The tab follows `ChartType.dc.html` from top to bottom: Columns, then "What do you want to show?", then "Suggested for your data", then the grouped tiles. The product plan puts the gallery first; the board wins (Open decision 1).

| Component | State | Board |
| --- | --- | --- |
| `ColumnsSection` (replaces `CompositionFields`) | Labels, Values, Group by, with help "Choose several columns to draw one series for each." | `ChartType.dc.html` |
| | Scatter's X, Y and Size; range's Start and End; histogram's single Values | `ColumnsRoles.dc.html` |
| | Small multiples switch under Group by | `ColumnsValues.dc.html` |
| `ValuesPicker` | One column selected | `ChartType.dc.html`, `Pickers.dc.html` |
| | Several columns selected, listbox open, each selected option with a trailing check (phase 2) | `ColumnsValues.dc.html`. `src/ui` has no multi-select, so it is added to the design system artifact and DESIGN.md first (React Aria `Select` with `selectionMode="multiple"`) |
| `Suggestions` | Question select ("Any" until chosen) and up to three tiles with an "In use" hint | `ChartType.dc.html` (row), `ChartTypeTags.dc.html` (hints on tiles) |
| `TypeGallery` on `TileGrid` | Groups, the selected tile with an `accent` edge, dimmed tiles showing their reason | `ChartType.dc.html` |
| | All seven groups and 18 tiles at 320px width | no board yet |
| `CommitAlert` | A refusal on the tab's alert line; for repeats, with "Sum", "Average" and "Show a table" | `ColumnsRoles.dc.html` |
| Repeats banner on the canvas for an opened file | | `ColumnsRoles.dc.html` |
| No data | | `NoData.dc.html` |
| Phone sheet | This tab inside the sheet | `PhoneSheets.dc.html` |

**Keyboard.** Today each tile is a `ToggleButton`, so 18 tiles mean 18 Tab stops. A disabled tile cannot take focus, so its reason reaches only mouse users, through `title` (`src/ui/Tile.tsx:47-55`). `TileGrid` replaces this with one React Aria `GridList` per group:
- `layout="grid"` and single selection, so arrow keys move between tiles and Tab moves between groups;
- `disabledBehavior="selection"` (`react-aria/dist/types/src/gridlist/useGridList.d.ts:16`), so a dimmed tile still takes focus and announces its reason through `aria-describedby` but cannot be selected.

This is a design-system addition and goes to DESIGN.md's chart-type tile row first.

DESIGN.md rules that apply:
- the chart-type tile: a `line` edge, a monochrome thumbnail, an `accent` edge when selected;
- no primary button added on this tab;
- Datawrapper's words for labels ("Chart type", "Labels", "Values", "Group by");
- no native select.

The caption at `TypeGallery.tsx:21-23` becomes "Notes that no longer fit the chart are removed. Undo brings them back."

**Suggestions** come from `suggestChartTypes`, a fixed ranking over the column profile:
- a date column with numbers: Line, Area, Column;
- one category and one number: Bar, Column, Donut;
- two or more numbers and no category: Scatter, Histogram.

A chosen question reorders and filters the ranking. The engine's `recommendCompositions` and its role selects (`Suggestions.tsx:61-72`) go, since Columns supplies the roles.

### Errors

| Failure | Kind | Surface |
| --- | --- | --- |
| A type the data cannot make | Expected, shown before any action | The dimmed tile's reason, which can be focused |
| A Columns choice or pick the type refuses | `OperationRefusedError` | `CommitAlert` on the tab's alert line (`useCommitFailure.ts:28-42`) |
| A pick or Columns change that makes repeats | Refusal: `RepeatedObservationsError extends CompositionError`, thrown by `assertCompositionObservations` with the count ("12 categories repeat.") | `CommitAlert`, with "Sum", "Average" and "Show a table". Each runs the fix and then the refused call as one history entry through `applyOperations` (`apply.ts:109-123`) |
| A Data edit that makes repeats | The same refusal, from `prepareSpec` | The editor notice row, where the Data step already shows refusals, with the same three fixes, each run before the refused edit as one entry |
| An opened file whose rows already repeat | Standing condition: a check on open, since `checkedPreparedSpec` skips it | A canvas banner with the three fixes, `isLive={false}` |
| Too many slices or categories | Standing condition | A Publish check (`src/steps/publish/checks.ts`) |
| A build function throws anything else | Unexpected | `UNEXPECTED_FAILURE_MESSAGE` with the cause kept (`apply.ts:46-52`), logged once by `run-operation.ts` |

Each cause has exactly one surface. Today's dead-end sentence (`composition.ts:258-260`) becomes "12 categories repeat. Sum them, average them, or show a table."

## Testing

- **Node tests, `src/core/chart-types/*.test.ts`:**
  - **Exactly one match.** Exactly one entry matches the shape of each of the following, and each validates:
    - every type's `build` output, including near-miss pairs (bar and grouped bar with one series; bar colored by its own category field, which must read as `bar` with no Group by; `color: { value }` with a `detail` field on a bar, which must read as `bar` with no Group by; area with and without a series under each `stack` value; split bars with and without `stack`; pie and donut; dot and scatter);
    - every output of the kept or RFC 06 operations that write `stack`, `color` or `facet` (`mark.setStack` in all three modes, `colors.setField`, `mark.setSmallMultiples`, highlight, single color);
    - every `src/core/evaluation/fixtures/*.studio.json` and every pattern in `src/samples/patterns.ts`.
  - `fits` at each boundary.
  - **Auto-assignment, the product plan's 15-of-20 metric.** For each of 20 fixture datasets: profile, take the first suggestion, run `chartType.choose`, check that `validateSpec` passes, and assert the whole assignment against the fixture's expected one.
  - `readAssignment` round-trips each `columns.set`, including range's `x2`.
  - **`carryOver`, through `chartType.choose`.** Use a spec carrying `a11y`, `description`, `tooltip`, `labels`, `legend` and two notes, switch bar to column and line to pie, and assert the whole resulting spec.
  - `suggestChartTypes` returns the full ranked list for each profile.
  - Parse re-derives `chartType` for every v2 file, covering an unknown id, a vertical saved `bar`, and pie and donut files stored as `custom` before this RFC.
  - Watch each test fail by breaking `chartShape`'s series rule or inverting one `fits` rule.
- **Browser tests, `src/steps/visualize/chart-type/`:**
  - Picking a tile in each group redraws the chart and selects that tile.
  - Arrow keys move across tiles. A dimmed tile takes focus, announces its reason, and does not apply.
  - Pasting data on the new-chart screen opens a line chart, and Undo shows the table.
  - Three Values on wide data draw three series, and Data lists a Columns step it cannot remove.
  - Removing a Value redraws a chart that already showed it.
  - Small multiples on and off.
  - A Data cell edit that makes a repeat shows the notice with fixes, and "Sum" applies the edit and the summary as one undo step.
  - Switching line to stacked area keeps the title, series colors and a note.
  - The tab works in the phone sheet.
- **Rewritten tests.** Every case they assert today is kept.
  - Browser: `ChartTypeTab`, `chart-type-operations`, `CustomChartNotice`, `authoring.browser.test.tsx`.
  - Node: `gallery.test.ts`, which moves to core, plus `src/core/chart-type.test.ts`, `src/core/operations/chart-type.test.ts`, `src/core/operations/input.test.ts`, `parse.test.ts`, `parse-v2-refusals.test.ts` (the `chartType` refusal becomes a derivation) and `commands.test.ts`.
  - Evaluation: `revenue-to-bars.json` and `revenue-bars.studio.json`, which keep their expectations.
- **Playwright.** No new case. The keep-list journey in `e2e/studio.spec.ts:97-98` (role selects and a suggestion) and the phone dismissal case at `:170-179` (the "Date" role select) are rewritten, along with `e2e/support/chart-type.ts`, because they cover the reload and sheet boundaries. The product plan's "one e2e per type" becomes the node build-and-match test plus one browser case per group.

## Phases

1. **Registry and gallery (MVP).** The author picks any of the 18 types with arrow keys or the mouse and assigns Labels, one Values column, End and Group by. A new chart opens on its first suggestion, and stacked and grouped types work through Group by.
   - Scaffold: `types.ts` (with `'areas'` in `RefineSection`), `registry.ts`, `shape.ts`, `carry-over.ts` (a stub that returns `next`), `CommitAlert.tsx` (shows the message only) and the failing tests.
   - Lanes:
     - the family modules;
     - `assign.ts`, `derive.ts`, `suggest.ts` (ranking only), `core/chart-type.ts`, `parse.ts`, `core/operations/chart-type.ts`, `core/operations/columns.ts`;
     - `src/ui/TileGrid.tsx`, `TypeGallery.tsx`, `ColumnsSection.tsx`, `shared/ChartThumbnail.tsx`, `library/ChartThumb.tsx`;
     - `editor/commands/start-chart.ts`.
   - Every `refine` list is empty and Refine is not touched. RFC 06 phase 1 fills the lists and removes the field pickers.
2. **Several Values.** Five numeric columns in Values give five series; small multiples for line, column, pie and donut. Files: `assign.ts`, `core/operations/columns.ts`, `ValuesPicker.tsx` and the `src/ui` multi-select. Needs RFC 04 phase 4 with the changes under Depends on.
3. **Safe switching, question, repeats.** A switch keeps notes and settings, the question narrows suggestions, and repeats get one-click fixes. Files, none of them owned by phase 1: `carry-over.ts`, `Suggestions.tsx`, `CommitAlert.tsx`, `composition.ts` (the typed error and sentence), `editor/EditorNotice.tsx`, a new `editor/canvas/RepeatsBanner.tsx`, `steps/publish/checks.ts`, `e2e/support/chart-type.ts`, `e2e/studio.spec.ts`.
4. **Should types.** Election donut now. Waterfall, dual axis, arrow plot and bullet bars follow as RFC 21 verifies them, and bar list and beeswarm once `SupportedSpec`, `Preview.tsx` and export are widened.

## Alternatives considered

- **The fold as a `FoldTransform` in `spec.transform`.** Rejected: `checkVisualization` refuses a summary next to an authored transform (`prepare-spec.ts:128-131`), the Data step would not show the fold, and RFC 20 settled that steps created in Visualize are recipe steps owned by Columns. Amended 2026-11-30: when a chosen Value is calculated by the chart's own authored transforms, Columns writes the stack as a fold appended after them, since the recipe runs before those transforms and cannot see the column. The three reasons don't hold there: such a chart already refuses a Data summary, and its authored pipeline is already outside the Data step. Stacks of source columns stay recipe steps.
- **Storing the assignment as a project field.** Rejected: the spec and recipe already record it, and a second copy could disagree with charts edited by scripts.
- **Keeping `recommendCompositions`.** Rejected: it needs a question and roles, and it names four marks.
- **Repeats as a standing condition the engine draws through.** Rejected: the engine would draw overlapping marks, which is exactly what the "never summed silently" rule exists to stop.

## Risks

| Risk | Mitigation |
| --- | --- |
| A spec shape no row of the decision table expects | It derives to `custom`, which renders and shows the Custom chart notice; the exactly-one-match test covers every operation that writes the deciding fields |
| Older 2.x builds refuse new `chartType` ids | Accepted, as RFC 04 accepts new step kinds; the library keeps the raw file. Re-deriving on read stops a repeat |
| RFC 04 phase 4 slips | Only phase 2 waits |
| Columns and Refine both set fields until RFC 06 phase 1 removes the pickers; `mark.setAreaComparison` stays until RFC 06 phase 2 | Derivation keeps `chartType` consistent; both write through operations |
| 18 tiles crowd a 320px inspector | Three per row (`TypeGallery.tsx:34`) and a board requested |

## Open decisions

Decided 2026-11-29, under the user's direction to take the conventional default where one exists: all four defaults below stand. Columns above the gallery and a suggestion row match how Datawrapper and Excel's recommended charts lead with the data and the top picks; opening on the first suggestion keeps the happy path one step, and Undo reverses it.

1. **Order of the tab.** Default: Columns above the gallery, as the `ChartType` board shows.
2. **Suggestions as a row or as hints on tiles.** Default: the row (`ChartType`), since it still works when the suggested tiles sit in different groups.
3. **Names for the stack's key and value.** Default: "Series" and "Value"; RFC 06's axis title control renames what readers see.
4. **Open new charts on the first suggestion, or keep the table until the author picks.** Default: the first suggestion, as the product plan's happy path says, undoable in one step.
