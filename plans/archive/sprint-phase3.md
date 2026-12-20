> History: a section of the editor-shell sprint ([sprint-editor-shell.md](sprint-editor-shell.md)), kept as a record. Not a plan to execute.

## Phase 3 section: step contents on the primitives

This plan was written against `sprint/editor-shell` at e7a48b0, where lane 2/c has merged on top of the b339f90 scaffold. Phase 2 lanes a and b have not landed yet, so the scaffold below starts only after they do. Wherever this section cites `src/steps/**` line numbers, they are from e7a48b0.

### 1. Scaffold brief

One opus agent does the scaffold on the landing branch after phase 2 lands, and commits it as one commit. No lane edits any file in this brief except the ones named as lane-owned.

**Step 1: move the chart boundary out of the legacy layer. Do this first and prove it.**
- In `src/styles/app.css`, add `@layer components { .studio-chart { width:100%; min-width:0; min-height:0; font-family:"Inter Variable", Inter, system-ui, sans-serif } .studio-chart[data-kind="map"] { height:500px } }`.
  - These rules come from `studio.css:326-333`, plus the Inter stack that the `[data-legacy]` wrapper gave OpenChart's HTML at `studio.css:11`.
  - `@font-face` stays in `studio.css` until phase 4.
- `src/Preview.tsx` gets a new prop: `onError?: (message: string | null) => void`.
  - It is called from an effect on `error`.
  - When `onError` is given, the inline alert at :205-209 is not rendered.
  - Without it, the fallback is `<p role="alert" className="type-body text-danger">`, which no longer uses the legacy class.
- In `src/editor/Canvas.tsx`, remove both `data-legacy` wrappers.
  - The paper renders the following, in order:
    - `{!hasData ? <NoDataScreen/> : state.renderError ? <RenderErrorNotice message={state.renderError}/> : null}`
    - `<div inert={!hasData} className={hasData ? undefined : 'invisible h-0 overflow-hidden'}><Preview … onError={(m) => dispatch(m ? {type:'renderFailed', message:m} : {type:'renderRecovered'})}/></div>`
    - the edit hint
  - After the paper comes `<ObservationDetails selection spec onClose={() => previewRef.current?.clearSelection()}/>`.
  - The Preview is never unmounted.
- In `src/steps/publish/FixPreviewDialog.tsx`, remove the two `data-legacy` wrappers.
- Check before going on: on port 6300, desktop and phone must both pass "all eight compositions", "reduced motion", "map PNG exports", "map palette controls" and "table search".

**Step 2: state contract changes, on top of phase 2's implementation.**
- `src/editor/state.ts`:
  - add `renderError: string | null` (initially null)
  - add actions `{ type:'renderFailed'; message:string }` and `{ type:'renderRecovered' }`; the second returns the same state object when `renderError` is already null
- `src/editor/selectors.ts`:
  - `selectHasData(spec): boolean` (`spec.data.length > 0`)
  - `selectProceedVariant(state): ButtonVariant`: `'secondary'` when `renderError !== null` or `saveStatus === 'failed'`, else `'primary'`. This follows the RenderError and StorageFull mocks, where the notice's action takes over and Proceed is not primary.
- `src/editor/EditorProvider.tsx`: `EditorApi` gains `hasData: boolean`.
- `src/editor/routes.ts`:
  - `ROUTE_ORDER: readonly EditorRoute[]`, which is data, then the four visualize tabs, then publish
  - `nextRoute(route): EditorRoute | null`
  - `previousRoute(route): EditorRoute | null`
  - `stepFooter(route, hasData): { back: EditorRoute | null; proceed: EditorRoute | null }`. `proceed` is null on publish, and on any route except data when `!hasData`.
- `src/RecoveryBoundary.tsx`: replace the markup at :34-54 with `<RecoveryScreen message={this.state.message} onDownloadDraft={this.downloadDraft} onRestart={() => this.setState({failed:false, restoreDraft:false, message:''})}/>`.
- `src/steps/publish/PublishStep.tsx`: add CSV to the chart formats. Today's lane-c file lists only SVG and PNG (:12-15), while `Workbench.tsx:410-420` offers SVG, PNG and CSV, and "mobile inspector choices…" exports CSV from a chart.
- `src/steps/data/DataStep.tsx`:
  - "Import data" becomes `variant` secondary (it is primary today at :33).
  - Append `<StepFooter/>`.
- `src/steps/publish/PublishStep.tsx`: append `<StepFooter/>`.

**Step 3: the footer contract.**
- `src/steps/StepFooter.tsx` takes no props. The scaffold implements it fully and freezes it.
- It reads `route`, `navigate`, `hasData` and `state` from `useEditor()`.
- It renders `<div className="sticky bottom-0 flex gap-2 border-t border-line bg-canvas p-3">` containing:
  - Button "Back" (secondary), only when `stepFooter().back` is set, calling `navigate(back)`
  - Button "Proceed" (`ml-auto`, variant from `selectProceedVariant`), only when `proceed` is set
- Each press pushes a history entry, so the browser's back button undoes a Proceed.
- It is mounted as the last child of three places and nowhere else. No other file renders a "Proceed" or "Back":
  - the Visualize inspector (`VisualizeStep`, scaffold)
  - the Data step's aside (`DataStep`, lane a; the scaffold adds an interim one)
  - the Publish aside (`PublishStep`, lane f; the scaffold adds an interim one)
- One primary per screen:
  - Proceed is the primary everywhere except three places:
    - Publish has no Proceed; Export is its primary.
    - On the no-data screen, "Go to Data" is the primary and there is no Proceed.
    - A failed save makes the notice's "Download project" the primary and demotes Proceed.
  - Every other step button is secondary or ghost: Import data, Apply preparation, Apply composition, Add annotation, Undo last change, Restore all source rows.

**Step 4: shared modules. The scaffold implements these and they are frozen.**

| Path | Responsibility | Props / exports |
| --- | --- | --- |
| src/steps/spec.ts | Which kind of document a spec is | `chartOf(spec): ChartSpec \| null`, `tableOf(spec): TableSpec \| null`, `mapOf(spec): GeoMapSpec \| null` |
| src/steps/field-options.ts | Field pickers with type icons, plus the "no field" sentinel | `NONE = '__none__'`; `fieldOptions(rows, fields, names): SelectOption<string>[]` (number gives `hash`, date gives `calendar-blank`, text gives `text-t`, via `fieldType`); `withNone(options, label)`; `toOption(field?: string): string` (''/undefined become NONE); `fromOption(value): string \| undefined`. Option values are never '' because React Aria keys cannot be empty. |
| src/steps/DraftTextField.tsx | Text that commits on blur, so one edit is one undo step | `{ label; value: string; onCommit(value: string): void; rows?: number /* TextArea when set */; placeholder?; isMono?; width?: 'full' \| 'short' }`. Keeps a local draft, resets it when `value` changes (the `key={value}` pattern at ChartControls.tsx:213 and DataEditor.tsx:76), and calls `onCommit` on blur only when the text changed. |
| src/steps/ChartThumbnail.tsx | Monochrome type drawings in an 88×56 box, `currentColor` only | `type ThumbnailKind = Composition \| 'map' \| 'arc'`; `ChartThumbnail({ kind })`. Paths come from ChartType.dc.html's script (column, bar, line, area, dots, rows), plus map (PatternThumbnail.tsx:28-31), dumbbell for range, and a ring for arc. |
| src/steps/StepFooter.tsx | Back and Proceed | Step 3 above |
| src/steps/visualize/VisualizeStep.tsx | Tabs, with a tab stub in each panel | Props unchanged. The TabList is "Visualize" with `TAB_LABELS`. Each TabPanel holds `hasData ? <XTab/> : <p className="type-body p-3 text-muted">Chart types and their settings appear here once the chart has data.</p>`. Then `<StepFooter/>`. |
| src/steps/visualize/refine/RefineTab.tsx | Routes Refine to its body | `{}`. Renders `chartOf` as `<ChartRefine chart onChange={change}/>`, `tableOf` as `<TableRefine spec onChange/>`, and `mapOf` as `<MapRefine spec onChange/>`. |
| src/steps/visualize/refine/number-formats.ts | The number format presets | `AUTOMATIC = '__auto__'`; `numberFormatOptions(current?: string)` (presets in ChartControls.tsx:109-117 order, with "Custom · <value>" first when the current format is not a preset, as at :131-133); `toFormat(value): string \| undefined` |
| src/steps/visualize/refine/NumberFormatSelect.tsx | The Select over those presets | `{ label?: string /* "Number format" */; value?: string; onChange(value: string \| undefined): void }` |

**Step 5: stubs with their final props.**
- A stub marked "interim legacy" renders today's legacy component inside `<div data-legacy>`, so the app keeps working while the lanes run.
- Every other stub returns `<div data-stub="Name"/>`.
- Pure-module stubs throw `not implemented`.

| Path | Lane | Responsibility | Props |
| --- | --- | --- | --- |
| src/steps/data/DataStep.tsx | a | Two columns: main (toolbar, grid) and an aside "Recipe and samples" with Recipe, Samples and the footer | `{}` (exists; interim legacy plus footer) |
| src/steps/data/SampleList.tsx | a | Sample tiles | `{}` (exists; interim legacy) |
| src/steps/data/DataToolbar.tsx | a | Import data, the row and field count, Data view, the CSV downloads | `{}` |
| src/steps/data/DataGrid.tsx | a | Source rows: type per column, a cell per value, pages of 20 | `{ data: DataRow[]; fields?: Record<string, FieldMetadata>; onChange(rows: DataRow[], fields?: Record<string, FieldMetadata>): void }` |
| src/steps/data/PreparedRows.tsx | a | Read-only prepared rows | `{ spec: SupportedSpec }` |
| src/steps/data/Recipe.tsx | a | Filter and summary draft, apply, restore | `{ project: StudioProject; onApply(preparation: Preparation): void }` |
| src/steps/data/preparation.ts | a | Pure recipe logic | `filterValueOptions(source, field)`, `SUMMARY_OPTIONS`, `withSummaryOp(draft, op, numbers)`, `withSummaryField(draft, field)`, `withGroupBy(draft, field, on)`, `applyBlocker(draft): string \| undefined`, `preparationLine(sourceCount, preparedCount, draft)`, `recipeMeta(preparation)` |
| src/steps/data/grid.ts | a | Pure grid logic | `gridColumns(data, fields)`, `pageStart(page, length, size?)`, `pageLabel(start, length)`, `TYPE_OPTIONS` |
| src/steps/visualize/chart-type/ChartTypeTab.tsx | b | Fields block, question block, suggestions, gallery | `{}` (interim legacy: RecommendationInspector plus CompositionControl, as VisualizeStep.tsx:42-59) |
| src/steps/visualize/chart-type/CompositionFields.tsx | b | Composition field roles and "Apply composition" | `{ spec: SupportedSpec; onChange(spec: VizSpec): void }` |
| src/steps/visualize/chart-type/Suggestions.tsx | b | Question, roles, the "Suggested for your data" tiles with their reasons | `{ spec; question: DesignQuestion; roles: RecommendationRoles; onQuestionChange(q): void; onRolesChange(r): void; onChange(spec: VizSpec): void }` |
| src/steps/visualize/chart-type/Gallery.tsx | b | Grouped composition tiles | `{ spec: SupportedSpec; onChange(spec: SupportedSpec): void }` |
| src/steps/visualize/chart-type/gallery.ts | b | Pure gallery logic | `COMPOSITION_GROUPS`, `TILE_NAMES`, `compositionOf(spec)`, `compositionFit(kind, spec): string \| undefined`, `defaultRoles(spec)`, `thumbnailKind(spec)`, `QUESTION_OPTIONS`, `REQUIRED_ROLES`, `ROLE_LABELS`, `suggestionSpec(spec, recommendation): VizSpec \| null` |
| src/steps/visualize/refine/ChartRefine.tsx | c | Chart sections in RFC 06 order, plus the encoding guard | `{ chart: ChartSpec; onChange(spec: ChartSpec): void }` (interim legacy: `ChartControls annotations={false}`) |
| src/steps/visualize/refine/AxisSection.tsx | c | One axis | `{ chart; axis: 'x' \| 'y'; onEncoding(encoding: Encoding): void }` |
| src/steps/visualize/refine/ColorsSection.tsx | c | Color by, series colors | `{ chart; onChange; onEncoding }` |
| src/steps/visualize/refine/LabelsSection.tsx | c | Endpoint or data labels | `{ chart; onChange }` |
| src/steps/visualize/refine/MarkSection.tsx | c | Small multiples, area comparison | `{ chart; onChange; onEncoding }` |
| src/steps/visualize/refine/SortingSection.tsx | c | Category order | `{ chart; onEncoding }` |
| src/steps/visualize/refine/chart-options.ts | c | Pure getters and setters | `checkedEncoding(chart, encoding): ChartSpec` (throws), `endpointLabelsValue/withEndpointLabels`, `dataLabelsValue/withDataLabels`, `zeroBaselineValue/withZeroBaseline`, `categoryOrderValue/withCategoryOrder`, `areaComparisonValue/withAreaComparison`, `markSectionTitle(chart)`, plus the option lists |
| src/steps/visualize/refine/TableRefine.tsx | d | Table reading section, plus a section per column | `{ spec: TableSpec; onChange(spec: TableSpec): void }` (interim legacy TableControls) |
| src/steps/visualize/refine/TableColumnSection.tsx | d | One column | `{ spec: TableSpec; index: number; onChange(spec: TableSpec): void }` |
| src/steps/visualize/refine/MapRefine.tsx | d | Map data and appearance, join report | `{ spec: GeoMapSpec; onChange(spec: GeoMapSpec): void }` (interim legacy MapControls) |
| src/steps/visualize/refine/table-map-options.ts | d | Pure | `rowsPerPage/withRowsPerPage`, `cellVisualization/withCellVisualization`, `columnPriority`, `moveColumnEarlier`, `joinReport(spec)`, plus the option lists |
| src/steps/visualize/annotate/AnnotateTab.tsx | e | Text section, then Annotations for charts | `{}` (interim legacy: ChromeFields plus AnnotationControls) |
| src/steps/visualize/annotate/TextSection.tsx | e | Title, Description, Notes, Source | `{ spec: SupportedSpec; onChange(spec: VizSpec): void }` |
| src/steps/visualize/annotate/AnnotationsSection.tsx | e | List, remove, add | `{ chart: ChartSpec; onChange(spec: ChartSpec): void }` |
| src/steps/visualize/annotate/annotations.ts | e | Pure | `annotationFrom(chart, draft, id): Annotation` (throws), `annotationLabel(annotation)` |
| src/steps/visualize/layout/LayoutTab.tsx | e | Appearance (Motion), Footer (attribution) | `{}` (interim legacy: MotionField plus AttributionField) |
| src/steps/visualize/layout/motion.ts | e | Pure | `MOTION_OPTIONS`, `motionValue(chart)`, `withMotion(chart, value)` |
| src/steps/publish/PublishStep.tsx | f | Checks, Export, footer | `{}` (exists; interim legacy plus footer) |
| src/steps/publish/ChecksSection.tsx | f | The checks list | `{ diagnostics: DesignDiagnostic[]; failedChecks: number; onPreview(patch: SpecPatch): void }` |
| src/steps/publish/ExportSection.tsx | f | Format and Export | `{}` |
| src/steps/publish/checks.ts | f | Pure | `checkContext(item): string`, `exportFormatOptions(isTable)` |
| src/editor/canvas/ObservationDetails.tsx | g | Replaces ReaderPanel | `{ selection: ReaderSelection; spec: SupportedSpec; onClose(): void }` (interim legacy ReaderPanel) |
| src/editor/canvas/observations.ts | g | Pure | `observationsOf(selection)`, `datumRows(item, spec)`, `comparisonOf(observations, spec)` |
| src/editor/canvas/NoDataScreen.tsx | g | The no-data paper | `{}` |
| src/editor/canvas/RenderErrorNotice.tsx | g | The render failure on the paper | `{ message: string }` |
| src/editor/RecoveryScreen.tsx | g | RecoveryBoundary's fallback | `{ message: string; onDownloadDraft(): void; onRestart(): void }` (interim: the old markup) |

`src/editor/EditorNotice.tsx` already exists and passes to lane g. The scaffold makes no change to it.

**Step 6: design rules and contract text.**
- In `design-rules.test.ts`, add two rules over `src/editor` and `src/steps`:
  - no `data-legacy`
  - no import of a prototype module, matching `from '(\.\./)+(ChartControls|TableMapControls|Inspector|PreparationPanel|DataEditor|PreparedTable|ReaderPanel|PatternThumbnail|Workbench|Sheet)'`
- Both rules share an interim allowlist: the eleven "interim legacy" files in step 5. The phase landing commit empties it. No lane edits the test.
- In the plan's Contracts layout block, add `editor/canvas/`, `editor/RecoveryScreen.tsx`, and the `steps/` shared files.
- The old root files stay until phase 4, because `Workbench.tsx:18-47`, `Inspector.tsx:11-14` and `Sheet.tsx` still import them and `tsc` checks all of `src`: `ChartControls.tsx`, `TableMapControls.tsx`, `PreparationPanel.tsx`, `DataEditor.tsx`, `PreparedTable.tsx`, `ReaderPanel.tsx`, `PatternThumbnail.tsx`. Add them to phase 4 lane b's owned files.

**Primitive contract changes: none.**
- Select is already value-based (`value`, `onChange(value)`), so lanes map spec values to option values themselves. The e2e `choose` helper picks by visible label, and no option value is `''` (they use `NONE` or `AUTOMATIC`).
- Section stays uncontrolled with `defaultExpanded` true:
  - RFC 06 sections are open by default.
  - Step bodies remount on every step change.
  - `openSection` is idempotent.
- Tile, ColorField, Segmented, Notice, Switch and Checkbox cover every arrangement below as typed.
- Known gap: TextField has no text alignment, so number cells in the grid use `isMono` but stay left-aligned until RFC 04's grid.
- `app.css` needs nothing beyond step 1. Lanes report any other need rather than editing the file.

**Per-tab control inventory.** Every control the product has today, where it goes, and its primitive. "Same" means the accessible name is unchanged.

| Place, section | Control (accessible name) | Primitive | From |
| --- | --- | --- | --- |
| Data, toolbar | "Import data" | Button secondary | DataStep.tsx:32-37 |
| Data, toolbar | "N rows, M fields" | text | DataEditor.tsx:35-37 |
| Data, toolbar | "Data view": "Source data", "Prepared data" | Segmented | DataStep.tsx:48-53 |
| Data, toolbar | "Download source CSV", "Download plotted CSV" | Button | DataStep.tsx:54-59 |
| Data, grid (region "Data editor") | "Type of <field>": Text, Number, Date with icons | Select | DataEditor.tsx:54-62, :20-30 |
| Data, grid | "<field>, row N" | DraftTextField (mono for numbers) | :72-94 (arrays shown as JSON text :72-73) |
| Data, grid | error | `role=alert` caption | :42-46 |
| Data, grid | copy, empty message | caption | :39-41, :102 |
| Data, grid | "Previous", "Next", "1–20 of N" | Button, text | :103-121 |
| Data, prepared view | prepared table, "N prepared rows…", first-50 note, "—" for missing | table | PreparedTable.tsx:5-40 |
| Data aside, Section "Recipe" (meta from `recipeMeta`) | copy | help | PreparationPanel.tsx:27-30 |
| Data aside, Recipe | "Filter field" (All rows, fields) | Select | :32-48 |
| Data aside, Recipe | "Keep value" ("(missing)" for '') | Select | :49-70 |
| Data aside, Recipe | "Summary" | Select | :71-94 |
| Data aside, Recipe | "Summarize field" | Select | :97-118 |
| Data aside, Recipe | group "Group by", one per field | Checkbox | :119-143 |
| Data aside, Recipe | summary line | caption | :147-154 |
| Data aside, Recipe | "Apply preparation" (disabled rule :158-161) | Button secondary | :155-165 |
| Data aside, Recipe | "Choose at least one grouping field." | caption | :166 |
| Data aside, Recipe | "Restore all source rows" | Button | :167-175 |
| Data aside, Section "Samples" | one tile per sample, named by its title, hint is its description, pressed when current | Tile with ChartThumbnail | SampleList.tsx:21-34 |
| Chart type, fields block | "Horizontal field", "Vertical field", "Series field (optional)", "Interval endpoint" | Select (fieldOptions plus "None") | ChartControls.tsx:59-87 |
| Chart type, fields block | "Apply composition", error | Button secondary, alert | :88-105 |
| Chart type, question block | "What do you want to show?" | Select, stacked | Inspector.tsx:326-343 |
| Chart type, question block | "Categories", "Measure", "Date", "Series (optional)", "Second measure", per question | Select | :314-321, :344-365 |
| Chart type, question block | explanation | caption | :366-370 |
| Chart type, group "Suggested for your data" | one tile per recommendation, named by its title; reason and tradeoff listed under the row | Tile | :371-411, apply :376-406 |
| Chart type, groups "Bars and columns" (Bars, Lollipop, Interval), "Lines and areas" (Lines, Area), "Distribution" (Histogram), "Correlation" (Scatter), "Tables and maps" (Table) | one tile per composition; pressed when current, hint "In use"; dimmed with reason | Tile | ChartControls.tsx:49-58, :93-105 |
| Refine (chart), Section "Horizontal axis" / "Vertical axis" | "X axis" / "Y axis" | Select | :197-207 |
| Refine (chart), axis sections | "X axis title" | DraftTextField | :210-223 |
| Refine (chart), axis sections | "Show axis" | Checkbox | :224-233 |
| Refine (chart), axis sections | "X value format" (quantitative) | NumberFormatSelect | :236-242 |
| Refine (chart), axis sections | "Zero baseline" (quantitative) | Select | :243-264 |
| Refine (chart), Horizontal axis | "Interval endpoint" (range) | Select | :302-319 |
| Refine (chart), Section "Colors" | "Color by" ("One color", fields) | Select | :323-339 |
| Refine (chart), Colors | "Color for <series>", in a Field row named by the series | ColorField | :340-358 |
| Refine (chart), Section "Labels" | "Endpoint labels" (line, area) or "Data labels" | Select | :359-400, :401-431 |
| Refine (chart), Section `markSectionTitle` (Bars, Lines, Areas, Points, Lollipops, Intervals, Histogram, Slices; otherwise Marks) | "Small multiples" | Select | :432-448 |
| Refine (chart), mark section | "Area comparison" (area) | Select | :449-474 |
| Refine (chart), Section "Sorting" (only when an axis is nominal or ordinal; meta "Data order" when every order is source) | "X category order" / "Y category order" (custom order disabled) | Select | :266-296 |
| Refine (chart), above the sections | encoding guard error | alert | :156-172, :184-188 |
| Refine (table), Section "Table columns & reading" | "Let readers search" | Checkbox | TableMapControls.tsx:18-25 |
| Refine (table), same section | "Rows per page" | Select | :26-49 |
| Refine (table), same section | "Phone layout" | Select | :50-62 |
| Refine (table), Section per column, titled by its label, meta "Column" | "Column heading" | DraftTextField | :73-83 |
| Refine (table), column sections | "Mobile priority" | Select | :84-94 |
| Refine (table), column sections | "Allow sorting" | Checkbox | :95-102 |
| Refine (table), column sections | "Number format", "Cell visualization" (numeric columns) | NumberFormatSelect, Select | :103-137 |
| Refine (table), column sections | "Move column earlier" | Button | :139-149 |
| Refine (map), Section "Map data & appearance" | copy | help | :175-178 |
| Refine (map), same section | "Place identifier" | Select | :179-197 |
| Refine (map), same section | "Feature identifier" (trimmed, non-empty) | DraftTextField | :198-208 |
| Refine (map), same section | "Map measure" | Select | :209-230 |
| Refine (map), same section | "Number format" | NumberFormatSelect | :233-241 |
| Refine (map), same section | "Map palette" | Select | :242-268 |
| Refine (map), same section | "Allow reader zoom & pan" | Checkbox | :271-278 |
| Refine (map), same section | region "Join report" | text | :279-298, :164-171 |
| Annotate, Section "Text" | "Title" | DraftTextField | Inspector.tsx:155-196 (title) |
| Annotate, Text | "Description" | DraftTextField rows 2 | (subtitle) |
| Annotate, Text | "Notes" | DraftTextField rows 2 | (footer) |
| Annotate, Text | "Source" | DraftTextField | (source) |
| Annotate, Section "Annotations" (charts only; meta is the count) | list, "Remove annotation N" | text, Button text | ChartControls.tsx:506-521 |
| Annotate, Annotations | "Annotation type": Reference line, Text callout | Segmented | :522-528 |
| Annotate, Annotations | "Reference axis" | Select | :529-537 |
| Annotate, Annotations | "X anchor", "Y anchor", "Annotation text" | TextField (draft) | :538-553 |
| Annotate, Annotations | error, "Add annotation" | alert, Button secondary | :554-587 |
| Layout, Section "Appearance" (charts only) | "Motion" | Select | Inspector.tsx:199-238 |
| Layout, Section "Footer" | "Include OpenChart attribution" | Switch | :241-258 |
| Publish, `<section aria-label="Checks">` around Section "Checks", meta "N open" | help, empty message | help, text | Inspector.tsx:270-278 |
| Publish, Checks | each item: message, then context line | text | :279-285 |
| Publish, Checks | "Preview fix" | Button text | :286-290 |
| Publish, Section "Export" | "Export format": SVG, PNG, CSV (tables: CSV) | Segmented | PublishStep.tsx:39-44, Workbench.tsx:410-420 |
| Publish, Export | "Export" / "Exporting…" | Button primary | PublishStep.tsx:45-49 |
| Canvas | region "Observation details"; "Pinned evidence" / "Inspect the evidence" | section, heading | ReaderPanel.tsx:30-32 |
| Canvas | "Close observation details" | Button icon `close` | :33-37 |
| Canvas | announcement, hint | `sr-only` output, caption | :39-46 |
| Canvas | values, comparison | dl, text | :47-99 |
| Canvas | "The chart could not be drawn", "Undo last change" | Notice danger, Button secondary | Preview.tsx:205-209 |
| Canvas | "No data yet", "Go to Data" | heading, Button primary | NoData mock |
| Notice row | failed save: "Download project" (primary), "Dismiss notification" | Notice danger | EditorNotice (phase 2) |
| Recovery screen | "Download saved draft" (primary), "Restart with an example" | Button | RecoveryBoundary.tsx:35-54 |

**Renames.** Every other name stays the same.
- Text fields:
  - "Headline" becomes "Title", and is a single-line field instead of a textarea.
  - "Context & units" becomes "Description".
  - "Methodology" becomes "Notes".
  - "Source" stays, as DESIGN.md's label. The mock's "Source name" only exists to tell it apart from "Source link", which is not built.
- Sections:
  - "Annotations & reference lines" becomes "Annotations".
  - "Fields & axes" becomes "Horizontal axis" and "Vertical axis". The nested "X axis options" and "Y axis options" disclosures are removed.
  - "Series, labels & small multiples" becomes "Colors", "Labels" and the mark section.
  - The category orders move to "Sorting".
  - "Change composition" and the "Composition" select are replaced by tiles. The tile names are `compositionNames`, except that "Interval / before & after" becomes "Interval".
  - The "Use this composition" button becomes the suggestion tile, named by the recommendation title.
- Option labels:
  - Question options: comparison "Comparison", change "Change over time", distribution "Distribution", composition "Parts of a whole", geography "Geography", relationships "Relationship".
  - Summary options: "Keep individual observations", "Sum", "Mean", "Minimum", "Maximum", "Count of rows".
  - Number format: "Percent (fraction × 100)" becomes "Percent (fraction times 100)", because design-rules bans "×".
- Buttons:
  - "Preview improvement →" becomes "Preview fix".
  - "Close ×" becomes the icon button "Close observation details".
- Text:
  - The preparation line's "→" becomes a comma: "4 source rows, 2 prepared rows, mean of value".
  - A changed observation value reads "was 280, now 281" instead of "280 → 281".
- Headings that coach are removed: "Prepare without losing the source", "Your data", "Choose the question", "A second pair of eyes".
- Same names, new control kinds:
  - "Export format": select to Segmented
  - "Annotation type": select to Segmented
  - "Include OpenChart attribution": checkbox to Switch
  - "Color for <series>": native color input to ColorField. The hex textbox keeps the name; the swatch is "Color for <series>, #hex".

**Not built from the mocks.** These are controls from later RFCs:
- Data:
  - the Source switch (Paste, Upload, Link, Sample)
  - "First row is header", "Swap rows and columns", "Stack columns into series", "Add column", "Filter rows"
  - column header menus (Read as, Number format, Rename, Sort, Hide, Delete column) and header summaries
  - the aside's chart thumbnail and "Open in Visualize"
- Chart type:
  - the "Labels", "Values" and "Group by" column pickers; the existing composition fields stand in
  - new types (column vs bar, stacked column)
- Refine:
  - Range, Ticks, Decimals, Before or After the number, Thousands separator, "Values are fractions", "Write a custom format"
  - Bar and Highlight colors, "Highlighted bar"
  - "Show value labels", "Only on the highlighted bar"
  - Bar spacing
  - sorting by value
  - Legend
  - the field picker's search
- Annotate:
  - Source link, Byline, Alt text
  - click-to-place Text, Range and Line; range annotations
  - "Anchored at" editing of a selected annotation
  - "Draw a connector", "Show on phones"
  - Tooltips
- Layout: Theme list and "Edit themes", Size (Width, Height), Dark mode, Output locale, and the Source line, Logo, "Get the data" and "Made with OpenStudio" switches.
- Publish:
  - Dismiss and "Write one" on a check
  - "What leaves with the chart"
  - Embed (Download embed, Test locally, Code, Embed code)
  - Image Size, Scale, Background, JPG and PDF, "Chart only", the file caption
- Error states:
  - RenderError: "Go back to the version saved at…"
  - StorageFull: "Try saving again", "Open library", "Edits since…"
- Selected: chart selection.

**E2E helper files after the scaffold.** Each file has one owner. The scaffold moves the existing implementations unchanged and writes new helpers as throwing stubs.

- `e2e/support/fixtures.ts` (scaffold):
  - `choose(scope, label, option)` gains a radiogroup branch: a `radiogroup` named `label` checks the radio named `option`.
  - `chosen(scope: Page | Locator, label: string): Promise<string>` returns the chosen option's label: a native select's selected option text, the checked radio's name, or the text a React Aria Select trigger shows.
  - `breakChart(spec: Record<string, unknown>): Record<string, unknown>` returns a copy of the current spec, same data, that validates but that OpenChart cannot draw. The scaffold finds it by probing in the browser; see Risks.
- `e2e/support/shell.ts`: phase 2's file, frozen.
- `e2e/support/steps.ts` (scaffold):
  - `goToTab`, `currentTab` (unchanged)
  - `openSection(scope, title)`: presses the Section head button whose name starts with `title` (the meta is part of the name) when `aria-expanded` is false, and keeps a `summary` fallback for interim legacy
  - `sectionTitles(scope): Promise<string[]>`
  - `proceed(page)`, `back(page)`: press, then wait for the hash to change
  - `proceedButton(page): Locator`, `backButton(page): Locator`
- `e2e/support/data.ts` (lane a):
  - moved: `ImportOptions`, `chooseSample`, `startImport`, `submitImport`, `importData`, `showSourceData`, `showPreparedData`, `preparedHeader`, `preparedRows`
  - new: `cell(page, field, row): Locator`, `editCell(page, field, row, value)`, `gridRange(page): Locator`, `nextRows(page)`, `previousRows(page)`, `recipe(page): Locator`, `downloadCsv(page, which: 'source' | 'plotted'): Promise<string>`
- `e2e/support/chart-type.ts` (lane b): `galleryGroups(page): Promise<string[]>`, `chartTypeTile(page, name): Locator`, `pickChartType(page, name)`, `pickSuggestion(page, title?)`
- `e2e/support/refine.ts` (lane c): `seriesColor(page, series): Locator` (the hex textbox), `openSeriesColorPicker(page, series): Promise<Locator>`, `closeColorPicker(page)`
- `e2e/support/table-map.ts` (lane d): `columnSection(page, column): Promise<Locator>`, `joinReport(page): Locator`
- `e2e/support/annotate.ts` (lane e): `annotations(page): Locator`, `removeAnnotation(page, index: number)` (1-based)
- `e2e/support/publish.ts` (lane f): moved `exportAs`, `checks`, `failedCheckCount` (`exportAs`'s `choose` already handles the Segmented); new `checkItems(page): Locator`
- `e2e/support/canvas.ts` (lane g): `observationDetails(page): Locator`, `closeObservationDetails(page)`, `renderErrorNotice(page): Locator`, `undoLastChange(page)`

**Spec edits in the scaffold.** Import paths follow the helper moves.

- `studio.spec.ts`:
  - :101-103 become `choose(page,'Type of value','Text')`, then `expect.poll(() => chosen(page,'Type of value')).toBe('Text')`, then `choose(…,'Number')`.
  - :109-117 become `choose(panel,'Categories','country')`, `choose(panel,'Measure','value')`, `pickSuggestion(page,'Compare on a shared baseline')`.
  - :120 and :122 use 'Title'.
  - :176-179 become `choose(panel,'What do you want to show?','Change over time')` and `choose(panel,'Date','year')`.
  - :182 becomes `chosen(panel,'Date')` equals 'year'.
- `authoring.spec.ts`:
  - :36-37 become `choose(page,'Summary','Mean')` and `choose(page,'Summarize field','value')`.
  - :51-55 become `choose(panel,'Horizontal field','value')`, `choose(panel,'Vertical field','region')`, `pickChartType(page,'Bars')`.
  - :57, :101 and :113 use 'Annotations'.
  - :58 becomes `choose(panel,'Reference axis','X · vertical line')`.
  - :76-77 use 'Title'.
  - The phone test changes meaning: an unapplied field role is preserved instead of an unapplied composition.
    - :97-98 and :107-110 are deleted.
    - :99 becomes `choose(panel,'Horizontal field','revenue')`.
    - :111 becomes `chosen(panel,'Horizontal field')` equals 'revenue'.
  - :117 becomes `choose(page,'Filter field','company')`.
  - :119 becomes `chosen(page,'Filter field')` equals 'All rows'.
  - :143 becomes `choose(page,'Summary','Count of rows')`.
  - :148-149 become `chosen(panel,'Rows per page')` '25' and `chosen(panel,'Phone layout')` 'Cards'.
  - :168-169 become `choose(panel,'Map palette','teal')` and `choose(panel,'Number format','US dollars')`.
  - :243 becomes `chosen(panel,'Y axis')` 'average'.
  - :245-247 become `choose` and `choose`, then `pickSuggestion(page)`.
  - :263 uses 'Colors'.
  - :264 becomes `choose(panel,'Color by','One color')`.
  - :266 becomes `chosen` 'company'.
  - :292 becomes `choose(panel,'Motion','Standard · classic timing')`.
  - :294 uses 'Labels'.
  - :295 becomes `choose(panel,'Endpoint labels','Hidden · use legend')`.
- `color-history.spec.ts`:
  - The test is renamed "a color-picker interaction creates one undoable edit". `openSeriesControls` opens 'Colors' and returns `seriesColor(page,'Amazon')`.
  - The native-setter loop becomes:
    - `openSeriesColorPicker`, then three ArrowRight presses on slider "Saturation and brightness", with Undo still disabled after each
    - `closeColorPicker`; Undo is now enabled and the hex differs from the original
    - reopen and close with no change; no second history entry
    - Undo restores the original; Redo restores the new value
- `shell.spec.ts`:
  - :83 becomes `expect(await chosen(page,'Export format')).toBe('SVG')`.
  - :258 uses 'Title'.

**Scaffold done when:**
- `bun run lint`, `bun run typecheck` and `bun run build` pass.
- `bun run test -- routes`, `-- editor-state`, `-- design-rules`, `-- step-spec` and `-- number-formats` pass. Lane unit files compile and fail only on stubs.
- The step 1 check passed.
- `STUDIO_TEST_PORT=6300 bunx playwright test --project=studio-desktop` passes, except for these tests, which wait on lanes:
  - studio.spec: "imports, corrects data…"
  - authoring.spec: "summaries retain…", "replacement data…", "phone inspector…", "prepared tables align…", "suggestions use authored…", "removing a series grouping…", "direct chart editing…"
  - color-history.spec
  - shell.spec: "Cmd/Ctrl+Z…"
  - the new specs except `steps.spec.ts`
- The `breakChart` probe result is recorded in the log.

### 2. Test cases

Unit (the scaffold writes them all):
- routes.test: `ROUTE_ORDER` is data, then the four tabs in `VISUALIZE_TABS` order, then publish. `nextRoute` and `previousRoute` walk it and give null at each end. `stepFooter` gives no proceed on publish, no back on data, and no proceed on visualize or publish when `hasData` is false.
- editor-state: `renderFailed` sets `renderError`. `renderRecovered` clears it, and returns the same state object when it is already null. The initial value is null. `selectHasData` is false for `data: []`. `selectProceedVariant` is secondary on a render error or a failed save, else primary.
- step-spec.test (`src/steps/spec.ts`, `field-options.ts`): `chartOf`, `tableOf` and `mapOf` for all eight samples. `fieldOptions` uses hash, calendar-blank and text-t by type. `toOption` and `fromOption` round-trip undefined and '' through NONE.
- number-formats.test: the presets keep ChartControls.tsx:109-117 order and the renamed percent label. A non-preset value adds "Custom · <value>" first. `toFormat(AUTOMATIC)` is undefined.
- data-preparation.test (`preparation.ts`):
  - Filter values put '' first, labelled "(missing)", without duplicates.
  - `withSummaryOp('count')` clears the field; 'mean' keeps the draft field or takes the first numeric one (PreparationPanel.tsx:76-86).
  - `withSummaryField` removes the field from group by.
  - `applyBlocker` gives "Choose at least one grouping field." for an empty group-by list.
  - `preparationLine` reads "4 source rows, 2 prepared rows, mean of value", and ", count of rows" for count.
  - `recipeMeta` gives "No steps", "Filter", "Summary" or "Filter, summary".
- data-grid.test (`grid.ts`): `gridColumns` drops identity fields and keeps first-seen order across sparse rows. `pageStart` clamps past the end (DataEditor.tsx:19). `pageLabel` gives "21–30 of 30" and "0–0 of 0".
- chart-gallery.test (`gallery.ts`):
  - Each composition is in exactly one group, in group order.
  - `compositionOf` per sample: line gives line, ranking bar, composition area, distribution point, change range, map null, table table, narrative line.
  - On the revenue sample, `compositionFit` gives point "Needs two numeric columns" and range "Needs two numeric columns and a category column"; line, area, bar, lollipop, histogram and table fit.
  - On a text-only table, every chart kind gives "Needs one numeric column".
  - `defaultRoles` comes from the chart's encoding (ChartControls.tsx:33-39), and from a table's first two fields.
  - `suggestionSpec` keeps data, transform, key, fields, theme, chrome, watermark and animation (Inspector.tsx:380-404), and returns null for an unsupported spec.
- refine-chart-options.test (`chart-options.ts`):
  - Endpoint labels round-trip false, true, `{show}` and `{format}`. 'off' on revenue gives `{format:'$,.0f', show:false}`.
  - Data labels: 'none' gives false; 'all' keeps the other label fields.
  - Zero baseline: auto gives undefined.
  - Category order: source gives null; a custom order reads 'custom'.
  - Area comparison: overlap gives stack null.
  - `checkedEncoding` throws the "filter or summarize" message when color is removed on revenue, and passes a title-only change.
  - `markSectionTitle` per mark.
- table-map-options.test:
  - Rows per page: pagination true gives '25', false '0', `{pageSize:10}` '10'; '0' writes false.
  - Setting a cell visualization clears the others (TableMapControls.tsx:119-128).
  - Column priority defaults to 1 for index 0, else 2.
  - `moveColumnEarlier` swaps the column with its neighbor.
  - `joinReport` gives counts, keeps only KEYS and UNMATCHED warnings, and gives the error path.
- annotations.test:
  - A blank anchor gives "Enter an anchor value."; text on a numeric axis gives "Use a numeric anchor on a numeric axis.".
  - An x reference line is `{type:'refline', x, label, style:'dashed', responsive:false}`.
  - A text callout has x, y and text.
  - `annotationLabel` falls back from text to label to type.
- layout-motion.test: 'fluid', `{preset:'subtle'}`, true and false map to fluid, subtle, default and off, and `withMotion` inverts each.
- publish-checks.test: an uncheckable check reads "Needs context · default · At 640 px"; a failed warning starts "warning ·". `exportFormatOptions(true)` is CSV; `(false)` is SVG, PNG, CSV.
- observation-details.test: pinned observations win over the preview. Rows drop identity fields, add the unit, show "Missing" for null, join arrays, and show "was A, now B" for a change. A comparison needs the same numeric measure.

New e2e (studio-desktop):
- `e2e/steps.spec.ts`:
  - `steps: Proceed walks Data, the four tabs and Publish in order`: from `#/data`, five Proceeds; Publish has no Proceed and Data has no Back.
  - `steps: Back walks the order in reverse and browser back undoes a Proceed`.
- `e2e/data.spec.ts`:
  - `data: a cell edit and a field type change update the chart, and an invalid value is announced`.
  - `data: the grid pages through rows with Previous and Next`: revenue has 30 rows, giving "21–30 of 30".
  - `data: the recipe filters and summarizes, and Restore brings back every source row`.
  - `data: Apply preparation waits for a grouping field`.
  - `data: samples are tiles and the current one is pressed`.
  - `data: source and plotted CSV downloads hold their rows`.
- `e2e/chart-type.spec.ts`:
  - `chart type: every composition is a tile in its group and the current type is pressed`.
  - `chart type: tiles the data cannot support are dimmed with the reason`: Scatter is described as "Needs two numeric columns" and pressing it changes nothing.
  - `chart type: suggestions are the first row and pressing one applies it`.
  - `chart type: pressing a tile switches the chart, keeps title and data, and Undo restores it`.
  - `chart type: a tile that cannot use the chosen fields explains why`.
  - `chart type: Apply composition re-applies the current type with new fields`.
- `e2e/refine.spec.ts`:
  - `refine: sections follow the RFC order`: line shows Horizontal axis, Vertical axis, Colors, Labels, Lines; ranking adds Sorting.
  - `refine: axis title, Show axis and Zero baseline change the chart`.
  - `refine: a typed series hex is one undoable edit`.
  - `refine: data labels and small multiples change the chart`.
  - `refine: category order sorts the bars`.
- `e2e/table-map.spec.ts`:
  - `table: search, rows per page and phone layout change the table`.
  - `table: a column section renames, reformats and moves its column`.
  - `map: the join report follows the feature identifier and zoom toggles`.
- `e2e/annotate.spec.ts`:
  - `annotate: Title, Description, Notes and Source each commit one edit on blur`.
  - `annotate: a text callout is listed, drawn and removed`.
  - `annotate: a text anchor on a numeric axis is refused`.
  - `layout: motion and attribution change the document`.
- `e2e/publish.spec.ts`:
  - `publish: a table's checks show the uncheckable notice and 0 open`.
  - `publish: export formats follow the document type and CSV downloads`.
  - `publish: Preview fix opens the review dialog`: only if the scaffold finds a fixable diagnostic; otherwise the test is omitted and logged.
- `e2e/canvas.spec.ts`:
  - `canvas: a render failure shows the notice and Undo last change restores the chart`: uses `applyJsonDocument` with `breakChart`, or `test.fixme` if no fixture exists.
  - `canvas: a failed save shows the not-saved notice with Download project as its action`.
  - `canvas: observation details close with their Close button`.

There is no e2e test for the no-data screen or RecoveryScreen, because no product path reaches either (see Risks).

### 3. Lane table

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | src/steps/data/, e2e/support/data.ts | contracts, plans/design/mocks/Data.dc.html, src/PreparationPanel.tsx, src/DataEditor.tsx, src/PreparedTable.tsx, src/PatternThumbnail.tsx, src/steps/StepFooter.tsx, src/steps/DraftTextField.tsx, src/steps/field-options.ts, src/ui/ | e2e/data.spec.ts, e2e/authoring.spec.ts, e2e/studio.spec.ts, src/__tests__/data-preparation.test.ts, src/__tests__/data-grid.test.ts, src/__tests__/design-rules.test.ts | codex | pending | sprint/editor-shell-3a | its data e2e and unit tests pass on port 6301 |
| b | M | src/steps/visualize/chart-type/, e2e/support/chart-type.ts | contracts, plans/design/mocks/ChartType.dc.html, src/ChartControls.tsx, src/Inspector.tsx, src/composition.ts, src/steps/ChartThumbnail.tsx, src/steps/field-options.ts, src/ui/ | e2e/chart-type.spec.ts, e2e/authoring.spec.ts, e2e/studio.spec.ts, src/__tests__/chart-gallery.test.ts, src/__tests__/design-rules.test.ts | opus | pending | sprint/editor-shell-3b | its chart type e2e and unit tests pass on port 6302 |
| c | M | src/steps/visualize/refine/ChartRefine.tsx, src/steps/visualize/refine/AxisSection.tsx, src/steps/visualize/refine/ColorsSection.tsx, src/steps/visualize/refine/LabelsSection.tsx, src/steps/visualize/refine/MarkSection.tsx, src/steps/visualize/refine/SortingSection.tsx, src/steps/visualize/refine/chart-options.ts, e2e/support/refine.ts | contracts, plans/design/mocks/Main.dc.html, src/ChartControls.tsx, src/series-style.ts, src/steps/visualize/refine/NumberFormatSelect.tsx, src/steps/DraftTextField.tsx, src/ui/ | e2e/refine.spec.ts, e2e/color-history.spec.ts, e2e/authoring.spec.ts, src/__tests__/refine-chart-options.test.ts, src/__tests__/design-rules.test.ts | sonnet | pending | sprint/editor-shell-3c | its refine e2e and unit tests pass on port 6303 |
| d | S | src/steps/visualize/refine/TableRefine.tsx, src/steps/visualize/refine/TableColumnSection.tsx, src/steps/visualize/refine/MapRefine.tsx, src/steps/visualize/refine/table-map-options.ts, e2e/support/table-map.ts | contracts, src/TableMapControls.tsx, src/steps/visualize/refine/NumberFormatSelect.tsx, src/steps/DraftTextField.tsx, src/ui/ | e2e/table-map.spec.ts, e2e/authoring.spec.ts, src/__tests__/table-map-options.test.ts, src/__tests__/design-rules.test.ts | codex | pending | sprint/editor-shell-3d | its table and map e2e and unit tests pass on port 6303 |
| e | S | src/steps/visualize/annotate/, src/steps/visualize/layout/, e2e/support/annotate.ts | contracts, plans/design/mocks/Annotate.dc.html, plans/design/mocks/Layout.dc.html, src/ChartControls.tsx, src/Inspector.tsx, src/AuthoringDrafts.tsx, src/steps/DraftTextField.tsx, src/ui/ | e2e/annotate.spec.ts, e2e/authoring.spec.ts, e2e/studio.spec.ts, e2e/shell.spec.ts, src/__tests__/annotations.test.ts, src/__tests__/layout-motion.test.ts, src/__tests__/design-rules.test.ts | sonnet | pending | sprint/editor-shell-3e | its annotate and layout e2e and unit tests pass on port 6301 |
| f | S | src/steps/publish/PublishStep.tsx, src/steps/publish/ChecksSection.tsx, src/steps/publish/ExportSection.tsx, src/steps/publish/checks.ts, e2e/support/publish.ts | contracts, plans/design/mocks/Publish.dc.html, src/Inspector.tsx, src/Workbench.tsx, src/steps/StepFooter.tsx, src/ui/ | e2e/publish.spec.ts, e2e/shell.spec.ts, e2e/studio.spec.ts, src/__tests__/publish-checks.test.ts, src/__tests__/design-rules.test.ts | sonnet | pending | sprint/editor-shell-3f | its publish e2e and unit tests pass on port 6302 |
| g | M | src/editor/canvas/, src/editor/EditorNotice.tsx, src/editor/RecoveryScreen.tsx, e2e/support/canvas.ts | contracts, plans/design/mocks/RenderError.dc.html, plans/design/mocks/NoData.dc.html, plans/design/mocks/StorageFull.dc.html, src/ReaderPanel.tsx, src/RecoveryBoundary.tsx, src/Preview.tsx, src/editor/Canvas.tsx, src/ui/ | e2e/canvas.spec.ts, e2e/studio.spec.ts, e2e/shell.spec.ts, src/__tests__/observation-details.test.ts, src/__tests__/design-rules.test.ts | opus | pending | sprint/editor-shell-3g | its canvas e2e and unit tests pass on port 6304 |

Order:
- The scaffold commits first.
- Wave 1 runs lanes a, b, c and g in parallel from the scaffold, on ports 6301, 6302, 6303 and 6304.
- Wave 2 runs lanes e, f and d from the landing branch after wave 1 merges, on ports 6301, 6302 and 6303.
- The landing commit empties the design-rules allowlists and runs the full gate in all four profiles.

### 4. Lane briefs

These apply to every lane:
- Interface: implement the stub exports in your owned files exactly as typed and export nothing more. If a type cannot be implemented as written, stop and report.
- Read everything through `useEditor()`. Change the document only through `change`, `commit`, `prepare`, `editSource`, `undo` or `chooseSample`.
- Use the scaffold's shared modules; do not copy them.
- Remove the interim legacy body from your files. `rg -n "data-legacy|from '(\.\./)+(ChartControls|TableMapControls|Inspector|PreparationPanel|DataEditor|PreparedTable|ReaderPanel|PatternThumbnail)'" <your files>` must print nothing.
- Implement every helper stub in your helper file.
- Do not touch: specs, unit tests, `app.css`, `src/ui`, scaffold files, other lanes' files, or old root files. Report a needed CSS rule instead of adding one.
- Styling: token utilities only; no `style`; inspector sections use `Section` and `Field` rows; one primary per screen.
- Every lane's done list includes `bun run typecheck`, `bun run test -- design-rules`, `bunx biome check <owned paths>`, and the lane's unit filter.

#### Lane a: Data step
- **Goal:** the Data step on primitives, laid out as Data.dc.html: a main column with the toolbar and grid, and an aside "Recipe and samples" with the footer.
- **Interface:** DataStep, SampleList, DataToolbar, DataGrid, PreparedRows, Recipe, `preparation.ts` and `grid.ts`, per the stub table.
- **Behavior:**
  - **DataStep:**
    - From `lg` up, `lg:grid-cols-[minmax(0,1fr)_var(--spacing-inspector)]`. The aside has a `line-strong` left rule and holds Section "Recipe", Section "Samples" and `<StepFooter/>`.
    - Below `lg`, everything stacks.
    - Recipe is keyed by `JSON.stringify(project.preparation)` (DataStep.tsx:41-45).
    - The grid shows when `dataView` is 'source', else PreparedRows.
  - **DataToolbar:** carries DataStep.tsx:32-59 and the count from DataEditor.tsx:35-37.
  - **DataGrid:**
    - Ports DataEditor.tsx:14-121.
    - Cells are DraftTextField; a commit that throws shows the alert and keeps the typed text.
    - The type Select uses icons.
    - A `line-strong` rule sits under the header; cells have `line` hairlines; numbers use `isMono`.
  - **PreparedRows:** ports PreparedTable.tsx:5-40, including "—" for missing values, which a spec asserts.
  - **Recipe:**
    - Ports PreparationPanel.tsx:12-175 through `preparation.ts`.
    - The draft resets when the source changes (:13-16).
    - `<div role="group" aria-label="Group by">` holds the Checkboxes.
  - **SampleList:** Tiles with `ChartThumbnail`, mapping line to line, ranking to bar, composition to area, distribution to point, change to range, map to map, table to table, and narrative to line.
- **Decisions already made:**
  - "Import data" is secondary; Proceed is the primary.
  - ImportDialog stays as is.
  - The 20-row page and the 50-row prepared preview stay.
  - Option values for Filter and Keep value use NONE; '' maps to "(missing)".
- **Out of scope:**
  - Everything in "Not built" for Data.
  - The canvas thumbnail.
  - Right-aligned number cells.
- **Done when:**
  - `bun run test -- data-preparation` and `bun run test -- data-grid` pass.
  - `STUDIO_TEST_PORT=6301 bunx playwright test e2e/data.spec.ts e2e/steps.spec.ts --project=studio-desktop` passes.
  - `STUDIO_TEST_PORT=6301 bunx playwright test e2e/authoring.spec.ts --project=studio-desktop -g "prepared tables align"` passes.
  - `STUDIO_TEST_PORT=6301 bunx playwright test e2e/studio.spec.ts --project=studio-desktop -g "all eight compositions|invalid imports|table pins|malformed chrome|failed recovery"` passes.
  - `STUDIO_TEST_PORT=6301 bunx playwright test e2e/shell.spec.ts --project=studio-narrow -g "fits without horizontal overflow"` passes.
  - Blocked until other lanes land: "imports, corrects data" (b, e), "summaries retain" (b, e), "replacement data" (e), "phone inspector" (b, e).

#### Lane b: Chart type
- **Goal:** the Chart type tab as ChartType.dc.html. From the top: the fields block, the question block, "Suggested for your data", then the grouped gallery.
- **Interface:** ChartTypeTab, CompositionFields, Suggestions, Gallery, `gallery.ts`.
- **Behavior:**
  - **Roles draft:** CompositionFields and Gallery share `useAuthoringDraft<CompositionRoles>('composition.roles', defaultRoles(spec))`. The `'composition.kind'` draft is dropped.
  - **CompositionFields:**
    - Always shows all four role Selects, with "None" as the first option.
    - "Apply composition" calls `compose(spec, compositionOf(spec), roles)`. It is disabled with the help "Choose a chart type below" when `compositionOf` is null (a map).
    - It is keyed by `compositionKey`, as at VisualizeStep.tsx:34-39.
  - **Suggestions:**
    - Ports Inspector.tsx:312-411. `questionChanged` and `rolesChanged` are dispatched by ChartTypeTab.
    - Tiles sit in `role="group" aria-label="Suggested for your data"`, with a caption list of each title's reason and tradeoff under them.
    - Pressing a tile calls `change(suggestionSpec(...))` and ignores null.
  - **Gallery:**
    - One `role="group"` per `COMPOSITION_GROUPS` entry, `grid-cols-3 gap-2`, with the group name in `type-label-strong`.
    - A tile is selected when `compositionOf(spec) === kind`, and then shows the hint "In use".
    - `disabledReason={compositionFit(kind, spec)}`.
    - Pressing a tile calls `compose(spec, kind, roles)`, then `onChange`. A throw shows the message under the gallery as `role="alert"` and leaves the chart unchanged.
  - **Fit rules** use `encodingRows`, `encodingFields` and `fieldType`, with n numeric, t text, and d date columns:

    | Kind | Fits when | Otherwise |
    | --- | --- | --- |
    | bar | n ≥ 1 and t+d ≥ 1 | — |
    | line, area, histogram | n ≥ 1 | "Needs one numeric column" |
    | point | n ≥ 2 | "Needs two numeric columns" |
    | lollipop | n ≥ 1 and t ≥ 1 | — |
    | range | n ≥ 2 and t ≥ 1 | "Needs two numeric columns and a category column" |
    | table | always | — |

    Lane b words the reasons left blank here, in the RFC 05 style.
- **Decisions already made:**
  - No new chart types and no map tile.
  - The donut suggestion stays, as today.
  - Thumbnails come from the scaffold's `ChartThumbnail` through `thumbnailKind`.
- **Out of scope:**
  - The Labels, Values and Group by pickers.
  - Repeated-category checks before a press; `compose` reports those.
- **Done when:**
  - `bun run test -- chart-gallery` passes.
  - `STUDIO_TEST_PORT=6302 bunx playwright test e2e/chart-type.spec.ts --project=studio-desktop` passes.
  - `STUDIO_TEST_PORT=6302 bunx playwright test e2e/authoring.spec.ts --project=studio-desktop -g "suggestions use authored"` passes.
  - `STUDIO_TEST_PORT=6302 bunx playwright test e2e/studio.spec.ts --project=studio-desktop -g "mobile inspector choices"` passes.
  - `STUDIO_TEST_PORT=6302 bunx playwright test e2e/shell.spec.ts --project=studio-narrow -g "fits without horizontal overflow"` passes.
  - Blocked until other lanes land: "imports, corrects data" (e), "summaries retain" (a, e), "phone inspector" (e).

#### Lane c: Refine for charts
- **Goal:** chart Refine in RFC 06 order, with no lost control.
- **Interface:** ChartRefine and its five sections, plus `chart-options.ts`.
- **Behavior:**
  - Port ChartControls.tsx:153-475 control by control, per the inventory.
  - ChartRefine holds the guard: `onEncoding` calls `checkedEncoding`, which ports :156-172. A throw shows `role="alert"` at the top of the panel and leaves the Select on its old value, which "removing a series grouping" asserts.
  - Section visibility:
    - Horizontal axis and Vertical axis: when the channel exists.
    - Colors, Labels and the mark section: always.
    - Sorting: when an axis is nominal or ordinal.
  - ColorField values must be normalized to six lowercase hex digits before comparing with `seriesColors`. Call `changeSeriesColor` only when the color differs, so one commit is one undo step.
- **Decisions already made:**
  - There is no Legend section, because no Legend control exists today.
  - Two controls keep their duplicate names in both axis sections: "Show axis" and "Zero baseline". Both names were already duplicated before.
- **Out of scope:** every Refine item in "Not built".
- **Done when:**
  - `bun run test -- refine-chart-options` passes.
  - `STUDIO_TEST_PORT=6303 bunx playwright test e2e/refine.spec.ts e2e/color-history.spec.ts --project=studio-desktop` passes.
  - `STUDIO_TEST_PORT=6303 bunx playwright test e2e/authoring.spec.ts --project=studio-desktop -g "removing a series grouping|direct chart editing"` passes.
  - Nothing is blocked on other lanes.

#### Lane d: Refine for tables and maps (wave 2)
- **Goal:** the table and map Refine bodies on primitives.
- **Interface:** TableRefine, TableColumnSection, MapRefine, `table-map-options.ts`.
- **Behavior:**
  - Port TableMapControls.tsx:8-301 per the inventory.
  - Each column section is a sibling Section after "Table columns & reading", not nested inside it.
  - The join report keeps the `useMemo` over `compileGeoMap` (:164-171) and the region name "Join report".
- **Decisions already made:**
  - Section names stay, since no mock covers tables or maps.
  - "Map palette" uses NONE for "Authored / automatic" and clears the range (:253-256).
- **Out of scope:** RFC 08 and 09 controls.
- **Done when:**
  - `bun run test -- table-map-options` passes.
  - `STUDIO_TEST_PORT=6303 bunx playwright test e2e/table-map.spec.ts --project=studio-desktop` passes.
  - `STUDIO_TEST_PORT=6303 bunx playwright test e2e/authoring.spec.ts --project=studio-desktop -g "map palette|prepared tables align|table search"` passes.

#### Lane e: Annotate and Layout (wave 2)
- **Goal:** the Annotate tab as Annotate.dc.html and the Layout tab as Layout.dc.html, limited to existing controls.
- **Interface:** AnnotateTab, TextSection, AnnotationsSection, `annotations.ts`, LayoutTab, `motion.ts`.
- **Behavior:**
  - **TextSection:** ports Inspector.tsx:155-196 with the renamed labels. Each field commits on blur only when changed, and keeps the object form of a chrome value (:184-187).
  - **AnnotationsSection:**
    - Ports ChartControls.tsx:481-590.
    - Draft keys stay `annotation.kind`, `annotation.axis`, `annotation.x`, `annotation.y` and `annotation.text`, because the phone test relies on them.
    - Anchors and text are draft TextFields, not commit-on-blur fields.
    - The Section meta is the annotation count.
    - Remove is a text Button with `aria-label` "Remove annotation N".
  - **LayoutTab:** Section "Appearance" holds Motion and is shown only for charts. Section "Footer" holds the attribution Switch.
- **Decisions already made:**
  - The renames listed in the scaffold brief.
  - Reference axis is a Select whose labels are unchanged.
  - Annotation type is a Segmented.
- **Out of scope:** everything in "Not built" for Annotate and Layout.
- **Done when:**
  - `bun run test -- annotations` and `bun run test -- layout-motion` pass.
  - `STUDIO_TEST_PORT=6301 bunx playwright test e2e/annotate.spec.ts --project=studio-desktop` passes.
  - `STUDIO_TEST_PORT=6301 bunx playwright test e2e/authoring.spec.ts --project=studio-desktop -g "summaries retain|replacement data|phone inspector|direct chart editing"` passes.
  - `STUDIO_TEST_PORT=6301 bunx playwright test e2e/studio.spec.ts --project=studio-desktop -g "imports, corrects data"` passes.
  - `STUDIO_TEST_PORT=6301 bunx playwright test e2e/shell.spec.ts --project=studio-desktop -g "Cmd/Ctrl"` passes.

#### Lane f: Publish (wave 2)
- **Goal:** the Publish aside as Publish.dc.html, limited to Checks and Export.
- **Interface:** PublishStep, ChecksSection, ExportSection, `checks.ts`.
- **Behavior:**
  - **ChecksSection:**
    - `<section aria-label="Checks">` wraps Section "Checks", with meta "N open", so `checks()`, the heading "Checks" and `failedCheckCount` keep working.
    - Each item is the message in `ink`, then a `type-caption` muted context line from `checkContext`, then "Preview fix" when the check has a fix, which dispatches `fixPreviewed`. Items are separated by `line` rules.
    - With no checks it shows the empty copy (Inspector.tsx:273-278).
  - **ExportSection:** Segmented "Export format" from `exportFormatOptions(isTable)`, valued from `exportFormat`, plus primary "Export" or "Exporting…".
  - **PublishStep:** Checks, then Export, then `<StepFooter/>`, which shows Back only.
- **Decisions already made:**
  - The section is titled "Export", and the names "Export format" and "Export" are kept, because CSV makes the mock's "Image" section wrong for this content.
  - FixPreviewDialog is frozen.
- **Out of scope:** Embed, image options, and Dismiss on a check.
- **Done when:**
  - `bun run test -- publish-checks` passes.
  - `STUDIO_TEST_PORT=6302 bunx playwright test e2e/publish.spec.ts --project=studio-desktop` passes.
  - `STUDIO_TEST_PORT=6302 bunx playwright test e2e/shell.spec.ts --project=studio-desktop -g "each deep link|counts failed checks"` passes.
  - `STUDIO_TEST_PORT=6302 bunx playwright test e2e/studio.spec.ts --project=studio-desktop -g "mobile inspector choices|map PNG"` passes.
  - Blocked until other lanes land: "imports, corrects data" (e).

#### Lane g: canvas states and the failed save
- **Goal:** the canvas states from the RenderError, NoData and StorageFull mocks; the replacement for ReaderPanel; and the recovery screen.
- **Interface:** ObservationDetails, `observations.ts`, NoDataScreen, RenderErrorNotice, EditorNotice, RecoveryScreen. The scaffold has already wired Canvas and RecoveryBoundary to them.
- **Behavior:**
  - **ObservationDetails:**
    - Ports ReaderPanel.tsx:14-100 through `observations.ts`.
    - It sits under a `line` rule below the paper. No card.
    - An icon close button, an `sr-only` output for the announcement, and a two-column `dl`.
  - **NoDataScreen:** headline-small "No data yet", the mock's copy, and a primary "Go to Data" that calls `navigate({name:'data'})`.
  - **RenderErrorNotice:**
    - A danger Notice titled "The chart could not be drawn", with the body "The chart engine stopped after your last change. Your data is unchanged." and the engine message in `type-data text-muted`.
    - The action is a secondary "Undo last change", calling `undo()`.
    - Without `canUndo` the button is disabled, with "There is no earlier change in this session to undo."
  - **EditorNotice, when `saveStatus` is 'failed' and the tone is danger:**
    - Title "Your changes are not saved in this browser"; the body is the message (drafts.ts:101-104).
    - Actions: a primary "Download project" and "Dismiss notification".
    - Other notices are unchanged.
  - **RecoveryScreen:** a `main` with the type-headline and copy from RecoveryBoundary.tsx:37-42, a primary "Download saved draft", a secondary "Restart with an example", and the `output`.
- **Decisions already made:**
  - The failed-save notice stays in phase 2's notice row on every step, rather than the mock's desk position.
  - The mock's "Go back to the version saved at…", "Try saving again" and "Open library" are not built.
- **Out of scope:** Canvas.tsx, Preview.tsx, the toolbar.
- **Done when:**
  - `bun run test -- observation-details` passes.
  - `STUDIO_TEST_PORT=6304 bunx playwright test e2e/canvas.spec.ts --project=studio-desktop` passes.
  - `STUDIO_TEST_PORT=6304 bunx playwright test e2e/studio.spec.ts --project=studio-desktop -g "keyboard inspection|table pins|map PNG"` passes.
  - `STUDIO_TEST_PORT=6304 bunx playwright test e2e/shell.spec.ts --project=studio-desktop -g "a failed save|blocked autosave|notices show|stays mounted"` passes.

### 5. Risks
- Taking `data-legacy` off the Preview drops the `.studio-chart` sizing and the Inter font (studio.css:11, :326-333). If step 1's check does not pass first, every lane's chart-geometry tests fail for a cause outside their files.
- No product path reaches the no-data screen or RecoveryScreen today. OpenChart's `validateSpec` rejects empty data ('"data" must be a non-empty array'), so a filter to zero rows fails to commit. Both screens ship without an e2e test unless someone allows empty documents, which the plan's Out of scope forbids. Decide before the scaffold.
- In a bun probe, the engine compiled every invalid-looking spec that passed validation (log scale on values of zero or below, unknown `idField` or projection, format 'zzz'). If the scaffold's browser probe also finds no `breakChart`, the render-error e2e is a `test.fixme`, and only the reducer test covers the error path.
- The spec edits target final labels ("Title", "Mean", "Change over time"), so the desktop suite is red in the named places until wave 2 lands. Review each lane by its listed filters only; run the full gate only at landing.
- With seven lanes under the four-lane cap, the tests that need the Title field stay red through wave 1. Move lane e into wave 1 and lane c into wave 2 if those tests matter more than Refine.

### Critical files for implementation
- /Users/riley/Projects/openstudio/src/ChartControls.tsx
- /Users/riley/Projects/openstudio/src/Inspector.tsx
- /Users/riley/Projects/openstudio/src/steps/visualize/VisualizeStep.tsx
- /Users/riley/Projects/openstudio/src/editor/Canvas.tsx
- /Users/riley/Projects/openstudio/e2e/support/fixtures.ts