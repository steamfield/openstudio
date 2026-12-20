# RFC 06 technical design: Refine controls

> **Status:** IMPLEMENTED (2026-11-30) through `plans/archive/sprint-refine-annotate.md`; reviewed 2026-11-29 (devil's-advocate). Where the sprint plan's Contracts differ from this RFC, the plan is what shipped
> **Product plan:** [06 Refine controls](../06-refine-controls.md)
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Main` (Refine); `Selected` (Refine, axis selected on the chart); `RenderError` (Chart could not be drawn); `Phone` (Visualize on a phone); `Pickers` (Field and color pickers); `RefineHighlight` (Refine, a series selected on the chart and highlighted); `RefineBars` (Refine, stacked columns in a hand-set order); `RefineVariants` (Refine variants: dates, invalid range, donut, scatter, color notes).
> **Depends on:** RFC 05 (`plans/archive/technical/05-chart-catalog.md`): the registry in `src/core/chart-types/`, kebab-case type ids, `ChartTypeDef.refine` as membership only (this RFC's `SECTION_ORDER` sets order), an `'areas'` value in `RefineSection`, small multiples in Columns, and its derivation rules: a `color` field equal to the category field (which highlight and per-category color write on bar and column) is not a series, `stack` values `true`, `'zero'`, `'normalize'` and `'center'` read as stacked and `false`/`null` as not, and split bars ignore `stack`. RFC 05 phase 1 leaves Refine untouched; this RFC's phase 1 fills every type's list and removes Refine's field pickers. RFC 07 (`plans/archive/technical/07-annotations-and-text.md`) for `selectedPart` and the mount contract (`onSelect`, `onDeselect`, `select`, `onDrawn`). RFC 20 (done). RFC 21: selection mode (phase 4), locale formatting, and the new engine items E1 to E5.
> **Written against:** main at bde4f6f, OpenChart 9.2.2

## Summary

Each chart type in RFC 05's registry lists which Refine sections it shows and which operations their controls may call. A core module gives every listed operation a reader that turns the spec back into the control's value, and declares the spec paths the operation may touch, so one node test round-trips every control on every type. The Refine tab renders the lists in a fixed section order, every control calls a named operation, and the same lists let core operations refuse a setting the chart's type does not offer, so the assistant and the API follow the panel's rules.

## Current state

- Refine routes by spec kind (`src/steps/visualize/refine/RefineTab.tsx:12-22`). Charts get one fixed body for every mark (`ChartRefine.tsx:18-33`): both axis sections, Colors, Labels, a mark section, and Sorting when an axis is categorical. Visibility rules are inline conditions in each section (`AxisSection.tsx:55-77`, `LabelsSection.tsx:27-45`, `MarkSection.tsx:38-47`).
- Thirteen chart Refine operations exist in `src/core/operations/refine-chart.ts:87-217`: `axis.setField`, `setTitle`, `setShown`, `setFormat`, `setZeroBaseline`, `setIntervalEndpoint`; `labels.setEndpointLabels`, `setDataLabels`; `colors.setField`, `setSeriesColor`; `mark.setSmallMultiples`, `setAreaComparison`; `sorting.setCategoryOrder`. Spec builders that spread existing objects are in `refine-chart-spec.ts:39-122`. A new area module means one more entry in `AREA_OPERATIONS` (`registry.ts:17-26`).
- Readers that map a spec back to a control value live in the steps folder (`chart-options.ts:72-104`). A core test cannot import from steps, so the round trip cannot be a core test until they move. `chart-options.ts:18-25` re-exports core builders for tests.
- Number formats are seven presets plus "Custom · <format>" (`number-formats.ts:12-29`). `axis.setFormat` accepts any string and writes the channel format and the axis format together (`refine-chart-spec.ts:50-55`).
- Series colors freeze the rendered palette into `encoding.color.scale.domain` and `range` (`src/core/series-style.ts:39-58`). Rows stop at 20 series (`ColorsSection.tsx:14`). The picker previews without history and commits one undo step on close (`SeriesColor.browser.test.tsx:40-88`). `ColorField`'s popover holds only the area and hue slider (`src/ui/ColorField.tsx:150-181`).
- Inline refusals already have a pattern: `applyInDialog` returns the `OperationResult` and the section shows it as the field's error (`ColorsSection.tsx:52-58`). Other controls use `apply`, which reports refusals on the notice row. Unexpected failures get the fixed sentence (`src/core/operations/apply.ts:28-40`).
- Selection: `ChartRef` already has `axis`, `series` and `legend` kinds (`src/core/chart-ref.ts:13-20`), but `refFromElement` maps only annotation, chrome, legend and legend entry (`chart-ref.ts:145-163`) because OpenChart's `ElementRef` has only those variants (`openchart-core/dist/index.d.ts:6691`).

## Design

### Modules and boundaries

| Module | Folder | Holds | May import |
| --- | --- | --- | --- |
| `core/refine/controls.ts` | core | `REFINE_CONTROLS` (operation name to reader and touched paths), `SECTION_ORDER`, `refineOf(spec)`, `requireRefineOperation(project, name)` | `core/chart-types`, core |
| `core/refine/readers.ts` | core | Readers moved from `chart-options.ts:72-104` and extended (range, ticks, grid, color mode, highlight, sort, stack, legend, label format, line style, spacing) | core, OpenChart types |
| `core/number-format.ts` | core | Parse a d3-format specifier subset into builder fields (decimals, thousands, percent) and back; anything else reads as custom. Validates through `buildD3Formatter` (`openchart-core` `index.d.ts:7998`, null when unparseable) and dates through `buildTemporalFormatter` (`:8039`) | core, OpenChart |
| `core/operations/refine-colors.ts`, `refine-axis-scale.ts`, `refine-marks.ts`, `refine-legend-labels.ts` | core | New operations, one area module each, each added to `AREA_OPERATIONS` | core |
| `steps/visualize/refine/RefineSections.tsx` | steps | Renders `refineOf(spec)` in `SECTION_ORDER`, passing each section component the operations its type lists | editor, core, ui |
| `steps/visualize/refine/*Section.tsx` | steps | Existing sections reworked to render only the controls they are given; new `LegendSection`, `LinesSection`, `BarsSection`, `AreasSection`, `FormatBuilder` | editor, core, ui |
| `steps/visualize/refine/refine-target.ts` | steps | `refineTargetOf(ref: ChartRef)`: the section and row a selected part opens (phase 4), read from RFC 07's `selectedPart` | core |
| `ui/ReorderList.tsx` (reused: `sprint-tables.md` lane 3/a creates it), `ui/PalettePicker.tsx`, `ui/MultiSelect` (shared with RFC 05's `ValuesPicker`), theme swatches in `ui/ColorField.tsx` | ui | Primitives on React Aria (`GridList` with `useDragAndDrop` for the reorder list) | nothing of ours |

`refine-chart.ts` is at 217 lines, so new operations go in new area modules. No new `utils` file. `RefineSections` is the one place that knows which component draws which section; inside a section, a row renders when its operation is listed and the chart has the channel it writes, as `AxisSection.tsx:26` returns null today. There is no conditions language in the declarations. The `ui` additions go into DESIGN.md and the design system artifact before code, as DESIGN.md's Components section requires.

### How a type declares its controls

RFC 05 defines the field (`ChartTypeDef.refine: readonly { section: RefineSection; operations: readonly OperationName[] }[]`) as membership. This RFC fills it for every type and adds, per operation:

```ts
// core/refine/controls.ts
interface RefineControl<I> {
  /** The value the control shows, in the operation's own input shape (axis and ref taken from `input`). */
  read(chart: ChartSpec, input: I): I;
  /** JSON pointers the operation may change for `input`, such as /encoding/y/scale/domain. */
  touches(chart: ChartSpec, input: I): readonly string[];
}
export const SECTION_ORDER: readonly RefineSection[]; // axes, colors, labels, bars|lines|areas|slices|points, sorting, legend
```

A control is a section, a component, the operations it calls and their readers, which is the product plan's four parts. Sections render in `SECTION_ORDER`; the type section's title is the section name, replacing `markSectionTitle` (`chart-options.ts:122-124`). Shared arrays in the family modules keep entries short. Declarations for the Must types:

| RFC 05 ids | Axes | Colors | Labels | Type section | Sorting | Legend |
| --- | --- | --- | --- | --- | --- | --- |
| `bar`, `column` | title, shown, format, affixes, zero, range, ticks, grid | single, per-category, highlight | values, format, affixes, placement | Bars: spacing | order | no |
| `stacked-bar`, `grouped-bar`, `stacked-column`, `grouped-column` | same | series, palette, highlight | values, format, affixes, placement | Bars: stack, spacing | order | yes |
| `split-bars` | same | series, palette, highlight | values, format, affixes, placement | Bars: spacing | order | yes |
| `line` | same; date format on a time axis | series, palette, single, highlight | endpoints | Lines: width, dash | no | yes |
| `area`, `stacked-area` | same | series, palette, single, highlight | endpoints | Areas: stack | no | yes |
| `pie`, `donut` | none | series, palette, highlight | values, format | none | none | yes |
| `point` (scatter) | both axes, as `bar`; swap | series, palette, single, highlight | values | none | no | yes |
| `dot` | value axis as `bar`; swap | series, palette, single, highlight | values, format, affixes | none | order | yes |
| `range`, `lollipop` | value axis as `bar` | series, palette, single, highlight | values, format, affixes | none | order | yes |
| `histogram` | as `bar` | single | values | none | no | no |

Choices behind the table, each checked against the engine:
- Pie and donut have no Sorting: the engine always sorts slices by value (`openchart-engine/dist/index.js:12994`). Their labels offer format only, because pie labels read `labels.format` and nothing else (`index.js:13162-13171`).
- Split bars have no stack control: each panel holds one series and RFC 05 derives `split-bars` whatever `stack` says.
- Swap is offered on scatter and dot only. Lollipop refuses any swap (`assertCompositionObservations` requires a numeric x and a category y, `src/core/composition.ts:224-229`). Range would leave `x2` beside a nominal x, and `x2` must pair with a quantitative x (`index.d.ts:3874-3876`); `axis.setIntervalEndpoint` also hard-codes x (`refine-chart.ts:141`). A swapped dot plot still has one nominal axis, so it stays `dot`; a swapped scatter stays `point`. Bar against column orientation is the chart type.
- Single color is listed on line, area and point but its row renders only when the chart has no series, and the operation refuses when one exists (below).
- Small multiples is RFC 05's Columns switch. Tables and maps keep `TableRefine` and `MapRefine` (RFCs 09, 08).

`requireRefineOperation` runs at the top of `run` in every operation that some type lists. It reads the type with `deriveChartType(project.spec)`, never the stored `chartType`, so a stale stored id cannot let a setting through. When the derived type does not list the operation, it throws `OperationRefusedError` ("Stack mode does not apply to a line chart."), naming the type from `CHART_TYPE_LABELS`. A `custom` chart skips the guard and `validateSpec` is the check, as RFC 20 keeps text and theme controls working on custom charts (`plans/archive/20-project-format-and-operations.md:52`). Field operations RFC 05 keeps for scripts (`axis.setField`, `colors.setField`) are listed by no type and are not guarded.

### Project format and operations

No new project fields; every control writes the OpenChart spec inside `spec`, and `chartType` follows by derivation (`updateSpec`, `src/core/project.ts:112`). Format stays version 2.

Every setter spreads the existing object (as `refine-chart-spec.ts:39-55` does) so JSON-authored keys survive. Input errors are `OperationInputError` naming the field; rule refusals are `OperationRefusedError`. Format strings are validated in `parse` (`buildD3Formatter` or `buildTemporalFormatter` returning null is an input error, "“format” is not a number format, such as ,.1f."), and `axis.setFormat`'s `parse` gains the same check, so the assistant and API get it too. A value axis and value labels with no format of their own start from the plotted column's Data-step format (RFC 04's column formats: currency, percent, decimals), so a `$1,234` column reads `$1,234` on the chart without a second setting.

| Operation | Input | Writes (OpenChart 9.2.2) | Refusals | Undo label |
| --- | --- | --- | --- | --- |
| `colors.setPalette` | `scheme: string \| null` | `color.scale.scheme`; drops `range` and `highlight` | Name not in `SUPPORTED_SCHEME_NAMES` (`index.d.ts:7467`); no color field | Use the Blues palette and turn off highlight / Use the theme palette |
| `colors.setSingleColor` | `color: #rrggbb` | `encoding.color = { value }` (`ValueDef`, `:3660`) | Bad hex; a series exists ("One color would merge the series. Use Highlight, or remove Group by in Columns.") | Use one color, #1b7fa3 |
| `colors.setHighlight` | `values: string[]` | `color.highlight` (`:3799`); drops `scale.range` and `scale.scheme`; with no color field, colors by the category field with `legend: null` (`:3772`) | A value that is not a series or category ("There is no Amazon series in this chart.") | Highlight Amazon / Highlight 3 series / Turn off highlight |
| `colors.setSeriesColor` (widened) | unchanged | as today; on `bar` and `column` with no color field, first colors by the category field with `legend: null` | as today | Set the 2020 bar color to #d9622b |
| `axis.setRange` | `axis, min: number \| null, max: number \| null` | `scale.domain` (`:3597`); one open end needs E1 | `min >= max` (input error naming `min`); axis not quantitative | Set the vertical axis range to 0 to 700 / Use an automatic range |
| `axis.setTickCount` | `axis, count: number \| null` | `axis.tickCount` (`:3548`) | count below 2 | Show about 5 ticks on the vertical axis |
| `axis.setGrid` | `axis, choice: auto \| on \| off` | `axis.grid` (`:3550`) | | Show gridlines on the vertical axis |
| `axis.setAffixes` | `axis, prefix, suffix` | `axis.labelSuffix` (`:3578`); a non-empty prefix needs E3 | Prefix before E3 ("Text before axis numbers is not available yet. Use the $ format for dollars.") | Set the vertical axis suffix to “bn” |
| `axis.setScaleType` (Should) | `axis, type: linear \| log` | `scale.type` (`:3599`) | Values at or below zero ("Log scale needs values above zero. 3 values are zero or below.") | Use a log scale on the vertical axis |
| `axis.swap` | none | exchanges `encoding.x` and `encoding.y` through `checkedEncoding` (`refine-chart-spec.ts:22-33`) | Not listed for the type | Swap the axes |
| `labels.setFormat` | `format?, prefix?, suffix?` | `LabelConfig.format`, `prefix`, `suffix` (`:4500-4518`) | Labels hidden ("Show value labels first."); prefix or suffix on pie and donut | Set label prefix to “$” and suffix to “bn” |
| `labels.setPlacement` | `placement: adaptive \| inside \| outside` | `LabelConfig.placement` | Not a bar type | Place labels inside the bars |
| `mark.setStack` | `choice: stacked \| grouped \| percent` | value channel `stack`: `'zero'`, `null`, `'normalize'` (`:3736`); percent also sets the value axis format to `.0%` when it has none, since the engine adds no percent format for `'normalize'`; on areas, grouped is shown as "Overlapping" | No series ("Choose a Group by column in Chart type first.") | Stack the bars / Group the bars / Show bars as share of total |
| `bars.setSpacing` | `percent: 0-90` | `scale.paddingInner` (`:3630`) on a band axis; `scale.padding` on a temporal axis, the only key `temporalBands` reads (`index.js:10008`) | | Set bar spacing to 20% |
| `lines.setWidth` | `width: number` | mark-level `strokeWidth` (`SharedMarkOptions`, `:3488`) | | Set line width to 2 |
| `lines.setSeriesStyle` | `ref: series, lineStyle?, strokeWidth?` | `seriesStyles[name]` (`:5184`, `SeriesStyle` `:4664`) | Unknown series | Dash the Amazon line |
| `sorting.setOrder` | `axis, by: data \| value \| name \| manual, descending, order?: string[]` | channel `sort`: `null`, `'-y'`/`'y'` (or x) for value, `'ascending'`/`'descending'`, or the list (`:3765`) | Axis not categorical; manual with a name not in the data | Sort the bars by value, largest first |
| `legend.setPosition` | `position: LegendPosition \| 'auto'` | `legend.position` (`:4521`, positions `:42`) | | Move the legend to the top |
| `legend.setShown` | `choice: auto \| on \| off` | `legend.show`; clears `color.legend` | | Hide the legend |

Palette and highlight exclude each other in the engine: `scheme` is rewritten into `range` before layout (`index.js:555-561`) and an explicit range turns highlight off (`:1455-1458`, `:15735-15736`). So highlight drops both keys, and choosing a palette turns highlight off and says so in its label. The Colors segmented control (Series, Highlight) makes the two states visible.

The dash row renders only when the line has a series: `SeriesStyle` is keyed by series name and mark options have no dash (`:3488`). The legend reader reads `legend.show` and `color.legend === null`, which the engine merges into `legend.show` (`index.js:540-541`). On multi-series lines the legend is hidden by default in favor of endpoint labels (`EndpointLabelsConfig`, `index.d.ts:4604`); Legend shows that as help text: "Hidden while endpoint labels name the lines."

Retired, with no evaluation case or saved file using them (operations are not persisted): `mark.setAreaComparison` (replaced by `mark.setStack`, phase 2) and `sorting.setCategoryOrder` (replaced by `sorting.setOrder`, phase 2). Tests that move: `refine-chart.test.ts:143-157`, `refine-chart.regressions.test.ts:11`, `chart-options.test.ts:101-111`, `ChartRefine.browser.test.tsx:68-71`. The re-exports at `chart-options.ts:18-25` that only served those tests go with them.

Color mode is not stored. The reader derives it: a `ValueDef` is single, a non-empty `highlight` is highlight, a color field equal to the category on bar or column is per-category, another field is series. Switching modes calls the target mode's operation, so each switch is one undo step. Switching to highlight drops custom series colors; Undo brings them back.

### Engine work

Already in OpenChart 9.2.2: highlight with muted series (`EncodingChannel.highlight`, `index.d.ts:3799`), value and manual sort (`:3765`), stack modes (`:3736`), domain, scale type, scheme and band padding (`ScaleConfig`, `:3591-3630`), tick count, grid and suffix (`AxisConfig`, `:3538-3578`), label format and affixes (`LabelConfig`, `:4500`), legend (`LegendConfig`, `:4521`), per-series line style (`SeriesStyle`, `:4664`), contrast (`contrastRatio`, `:7325`). The product plan's question about a muted state is answered: it exists.

| Item | Why | Status |
| --- | --- | --- |
| Selection mode with axis and series hit-testing, no remount | Phase 4; `ElementRef` lacks axis and series marks (`:6691`) | RFC 21 Must, row one |
| Locale-aware formatting, including a locale argument on `buildD3Formatter` and `buildTemporalFormatter` | The format example; `formatNumber` ignores its locale (`:7981`) and the two builders take none (`:7998`, `:8039`) | RFC 21 Must, widened |
| E1: one-sided axis domain (`domainMin`/`domainMax`, or `null` ends) | Typing only a maximum must leave the minimum automatic; `domain` takes both ends (`:3597`) | New, RFC 21 |
| E2: highlight mutes non-highlighted values even with an explicit `range` or `scheme`, keeps the range colors for highlighted values, and takes the muted color from the theme | Today a range or scheme turns highlight off (`index.js:1455-1458`, `:15735-15736`) and the muted gray is hard-coded (`:15694-15696`); `Main.dc.html` leaves the highlight color off until E2 and its note names it | New, RFC 21 (Should here) |
| E3: `AxisConfig.labelPrefix`, with axis affixes applied in tooltips | Only `labelSuffix` exists (`:3578`) | New, RFC 21 |
| E4: a design diagnostic for observations outside an explicit domain | The Publish check "3 points fall outside the Y axis"; `diagnoseChart` (`openchart-engine/dist/index.d.ts:1892`) has none | New, RFC 21 |
| E5: `prefix` and `suffix` on `EndpointLabelsConfig` | The product plan's happy path ("$638bn" on a line chart): endpoint labels take `format` only (`index.d.ts:4636-4637`), and "bn" is not a d3-format | New, RFC 21 |
| Scheme names resolved against the theme's palettes | `scheme` resolves only engine palettes (`:7460-7467`), so RFC 10's named theme palettes need it | New, RFC 21, for RFC 10 |
| Should: value labels on highlighted series only; tick interval (`tickStep`); prefix and suffix on pie labels | `Main.dc.html` shows the first two; pie labels read `format` only (`index.js:13162-13171`) | New, Should |

Until E1, the range takes both ends or neither, with help text, never a frozen automatic end. Until E5, the happy path's affixes work on bar labels and axes, not on line endpoint labels.

### Interface

Section order and density follow `Main.dc.html`; rows follow DESIGN.md's field row and inspector section rules, controls are 28px, numbers and format strings are `type-data`, and chart colors appear only in swatches and the palette picker.

| Component or state | Board |
| --- | --- |
| Axes: range pair with automatic values as placeholders, ticks, format builder with live example, affixes, grid | `Main.dc.html` |
| Format builder error | `Pickers.dc.html` |
| Colors: Bars or Highlight segmented, highlighted category picker, swatches | `Main.dc.html`, `Pickers.dc.html` |
| Palette picker and swatch popover with theme colors first, hex second | `Pickers.dc.html` |
| Highlight several series (multi-select), phase 2 | `RefineHighlight.dc.html` notes it; the listbox follows `ColumnsValues.dc.html` (trailing check per selected option) |
| Labels: show values, placement, prefix and suffix | `Main.dc.html`; prefix and suffix rows: `RefineBars.dc.html` |
| Bars: spacing slider; stack segmented | `Main.dc.html`; stack: `RefineBars.dc.html` |
| Sorting: Data order, By value, By name, Reverse, manual drag list | `Main.dc.html` shows the collapsed "Data order"; expanded and manual: `RefineVariants.dc.html` |
| Lines (width, dash per series), Areas (stack), multi-series Colors | `RefineHighlight.dc.html` (lines and colors); Areas: no board yet |
| Legend (position, show, endpoint-label help text) | `RefineBars.dc.html` |
| Date format picker; pie or donut Refine; scatter with swap | `RefineVariants.dc.html` |
| Axis range invalid; the 12-category and low-contrast notes | `RefineVariants.dc.html` |
| An axis selected on the chart, its section opened and marked | `Selected.dc.html` |
| A series selected on the chart opening its color row | `RefineHighlight.dc.html` |
| Refine in the phone sheet (editor phone layout: out of scope, see README decision 2026-11-30) | `Phone.dc.html` |

`NumberField` gains a `placeholder` for the automatic value (it has none, `src/ui/NumberField.tsx:12-33`); the value comes from the compiled axis ticks (`AxisLayout.ticks`, `index.d.ts:675`). The palette picker lists the theme's categorical palette (scheme cleared) and the engine's named schemes until RFC 10 adds theme palettes.

Selection (phase 4) reuses RFC 07's `selectedPart: ChartRef | null` with `partSelected` and `partDeselected`, fed by the mount contract's `onSelect`. `refineTargetOf` maps `axis` to that axis's rows, `series` to its color row and `legend` to Legend. On Chart type, Refine and Layout, a selected axis, series or legend switches to Refine and expands and scrolls to the section. An axis click on Annotate also opens Refine, unless a note placement tool is armed; while placing, the selection is recorded and Annotate stays open. A first pointer selection focuses its Inspector input with the text selected (a series color is focused without selecting text, and Legend focuses its checked position). Keyboard and list selection, placement, double-click editing and a second click on the selected part keep their focus. `Selected.dc.html` draws the outline as an editor overlay; under the engine rule OpenChart's selection mode draws it, and only the inspector side is ours.

### Errors

| Failure | Kind | Surface |
| --- | --- | --- |
| Axis minimum at or above maximum; an unparseable format; log with non-positive values | Expected refusal (`OperationInputError` or `OperationRefusedError`) | Inline under the field via `applyInDialog`, as `ColorsSection.tsx:52-58`; the chart keeps its last valid state |
| A setting not listed for the chart type (assistant, API) | Expected refusal (`requireRefineOperation`) | The caller's surface; in the editor, the notice row |
| One color on a chart with series; highlight naming a gone series | Expected refusal | Inline under Colors |
| Observations outside an explicit range | Standing condition | A Publish check from E4 |
| Low contrast between a custom color and the background | Standing condition | Caption under the swatch with the ratio |
| More than 12 categories | Standing condition | Caption: "Colors repeat after 12. Consider highlighting a few." (`CATEGORICAL_PALETTE` plus `CATEGORICAL_EXTENDED_PALETTE`, `index.d.ts:7419`, `:7443`) |
| Swatches cannot be read because the chart does not compile | Unexpected, logged once (`ColorsSection.tsx:30-34`) | The preview's render error |
| Any throw that is not a refusal | Unexpected | The fixed sentence (`apply.ts:28-29`), logged once in `run-operation.ts` |

## Testing

Node tests (pure core):
- Round trip: for every type, every listed operation and representative inputs on a fixture carrying JSON-authored extras (`axis.labelAngle`, `labels.color`, `legend.columns`, a `seriesStyles` entry for another series), apply the operation, assert `read(after, input)` equals the parsed input, and assert the set of changed JSON pointers is exactly within `touches`. Cases include a temporal column for spacing, palette then highlight and highlight then palette, and percent stack on an axis with and without a format.
- `requireRefineOperation`: each new operation refuses on one type that does not list it, with the exact sentence; a spec whose stored `chartType` is stale is guarded by its derived type; `custom` passes to `validateSpec`.
- `core/number-format.ts`: parse and format pairs per builder field, and near misses that read as custom (`~s`, `$`, `e`).
- Each refusal in the operations table, with the exact message.

Browser tests (`renderStudio`, user steps, role queries):
- The full list of section headings for bar, stacked bar, line, pie and scatter.
- Highlight Amazon on a five-series line chart: the other four render muted and Undo restores all five custom colors.
- On a bar chart, 700 as the vertical maximum moves the top tick; minimum above maximum shows the inline error and the ticks stay.
- On a bar chart, the format builder's decimals, prefix and suffix produce "$638bn" in the example and on the value labels.
- Sort by value, Reverse, then keyboard reorder in the manual list: the full category order after each step.
- Stack, Group, Percent on a stacked bar: chart, axis format and Chart type tile follow.
- One color on a stacked bar shows the inline refusal and the series stay.
- Phase 4: clicking the vertical axis from Chart type opens Refine with its section expanded; from Annotate it opens Refine unless a placement tool is armed.

Playwright, one case: the panel-length metric measures layout at 900px, the named boundary.

## Phases

1. **Declarations and colors (MVP).** Authors see only the sections their chart type uses and no field pickers, and can pick a palette, use one color, color single bars per category, highlight series and set the legend. Lanes: (a) `core/refine/controls.ts`, `readers.ts`, `chart-options.ts`, the `refine` lists in `core/chart-types/` family modules, `refine-chart.ts` (guard calls) and the custom-fixture tests; (b) `refine-colors.ts`, `refine-legend-labels.ts` (legend), `series-style.ts`, `registry.ts`; (c) `RefineSections.tsx`, `RefineTab.tsx`, `ChartRefine.tsx`, `ColorsSection.tsx`, `LegendSection.tsx`, `ui/PalettePicker.tsx`, `ui/ColorField.tsx`. A scaffold commit lands the `REFINE_CONTROLS` type and empty modules first.
2. **Marks, labels and sorting.** Stack mode, spacing, line width and dash, label placement, format and affixes, sort by value or name, reverse, manual order. Lanes: (a) `refine-marks.ts`, `refine-chart.ts`, `refine-chart-spec.ts`, `refine-legend-labels.ts` (labels), `registry.ts`, the retired tests; (b) `BarsSection.tsx`, `LinesSection.tsx`, `AreasSection.tsx`, `MarkSection.tsx` (removed), `LabelsSection.tsx`, `chart-options.ts`; (c) `SortingSection.tsx` on the existing `ui/ReorderList.tsx`, `ui/MultiSelect` (with RFC 05).
3. **Axes and formats.** Range, ticks, grid, affixes, swap, the format builder and date formats, the out-of-range check. Lanes: (a) `refine-axis-scale.ts`, `core/number-format.ts`, `registry.ts`; (b) `AxisSection.tsx`, `FormatBuilder.tsx`, `ui/NumberField.tsx`; (c) `steps/publish/checks.ts`. Needs E1, E3, E4; ships with both-ends ranges and no axis prefix if they are late.
4. **Click to select.** Clicking an axis, series or legend opens its controls. Lanes: (a) `core/chart-ref.ts` (`refFromElement`); (b) `refine-target.ts`, `RefineSections.tsx`. Needs RFC 21 selection mode and RFC 07's `selectedPart`.
5. **Should list.** Log scale, color by value, contrast notes, interpolation and point symbols (`MarkOptions`, `index.d.ts:3263-3268`), highlight colors (E2), endpoint affixes (E5), labels on highlighted only, tick interval.

## Alternatives considered

- **Controls defined only in the UI.** The assistant and API would not know which settings apply to a type. Rejected.
- **A schema-driven panel.** The product plan warns against it; per-section components keep curated layouts.
- **Highlight by writing explicit colors per series.** Works without E2, but the colors freeze to today's series and the spec no longer says "highlighted".
- **One color on multi-series charts by moving the series field to `encoding.detail`** (`index.d.ts:3866`). In 9.2.2 the engine reads `detail` for tooltips and the bar-list check (`index.js:2275`, `:19089-19096`), and groups by it only for density marks (`distributionGroupFields`, `index.js:771-777`), so stacked bars would collapse. RFC 05's series rule was corrected to match (a `detail` field is not a series). Rejected; the operation refuses instead.
- **No stack control; stacked and grouped only as tiles.** Percent has no tile, and derivation keeps tile and toggle in step.

## Risks

- `colors.setSeriesColor` freezes the rendered palette into `range` (`series-style.ts:47-53`), so a later RFC 10 theme change does not reach those series. Choosing a palette clears the freeze.
- Engine items E1, E3 and E4 slip. Phase 3 ships with stated limits rather than editor workarounds.
- Value sort on stacked bars depends on how OpenChart resolves `'-y'` over stacks; the phase 2 browser test pins it.

## Open decisions

Decided 2026-11-29, under the user's direction to take the conventional default where one exists: all three recommendations stand.

1. **Switching to Highlight drops custom series colors until E2.** Recommended: accept it; Undo restores them.
2. **Range before E1: both ends required, or hold the range control.** Recommended: both-ends ranges in phase 3 with help text.
3. **The muted ("Bar color") swatch on `Main.dc.html`.** The product plan says the muted gray comes from the theme. Recommended: drop it from the board and let RFC 10 set it once E2 makes it theme-driven.
