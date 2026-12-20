> History: a section of the editor-shell sprint ([sprint-editor-shell.md](sprint-editor-shell.md)), kept as a record. Not a plan to execute.

## Phase 2 section: shell, routes and editor state

### 1. Scaffold brief

One opus agent works on `sprint/editor-shell` once phase 1 has landed. It commits everything below as a single commit. Lanes may not edit any file in this list afterwards.

**Step 1: CSS. Check it on the old editor before rewiring anything.**
- `src/styles/app.css`:
  - Change the layer order to `@layer theme, base, legacy, components, utilities;`.
  - Add `@import "tailwindcss/preflight.css" layer(base);`.
  - Delete the "Preflight stays off" comment.
  - Why the order changes: with today's order (`legacy` first), preflight in `base` would beat every legacy rule. With `legacy` after `base`, legacy beats preflight but only inside `[data-legacy]`, and utilities still beat both.
- `src/studio.css`:
  - Keep the `@font-face` at top level.
  - Wrap everything else in `@layer legacy { [data-legacy] { … } }` using CSS nesting.
  - `:root{…}` becomes `&{…}` with the `background` line dropped.
  - `*{box-sizing}` becomes `&, & *{…}`.
  - Delete `body{margin:0}` (app.css has it).
  - The reduced-motion block's `*` selectors become `& *`.
- `src/main.tsx`: import `./studio.css` right after `./styles/app.css`. This avoids url rebasing of the Inter font.
- Rule for every later step: `data-legacy` always goes on a wrapper element, never on the element a legacy class styles (`[data-legacy] .x` only matches descendants). No `src/ui` primitive is ever rendered inside a `data-legacy` subtree, because the legacy `button`/`input` rules would leak into it.
- Check: temporarily wrap Workbench in `<div data-legacy>` inside `LegacyEditor.tsx` and remove its `studio.css` import. Then `bun run test:e2e` (all four profiles, old specs) must pass unchanged before going on.

**Step 2: legacy extractions.** Move code only, no change in output.
- `src/Inspector.tsx`:
  - Export `ChromeFields({spec,onChange})` (lines 130-159, the four textareas without the h2).
  - Export `MotionField({chart,onChange})` (164-193).
  - Export `AttributionField({spec,onChange})` (206-213).
  - `DesignInspector` composes these and renders exactly what it renders today.
- `src/ChartControls.tsx`:
  - Export `AnnotationControls` (477).
  - `ChartControls` gets `annotations?: boolean` (default `true`) and renders `{annotations && <AnnotationControls…/>}` at 473.
- `src/RecoveryBoundary.tsx`: wrap the `<main className="studio-recovery">` at :35 in `<div data-legacy>`.

**Step 3: Popover contract change.**
- Add `isOpen?: boolean; onOpenChange?: (isOpen: boolean) => void` to `PopoverProps` in `src/ui/Popover.tsx` and pass them to `DialogTrigger`.
- Why: the document menu has to close itself after an action. It uses Popover rather than Menu because a text field inside a RAC menu popover fights the menu's focus and Tab handling. No change to the Menu contract.

**Step 4: routes.**
- `src/editor/routes.ts` adds:
  - `type EditorRoute = Exclude<Route,{name:'specimen'}>`
  - `type Step = EditorRoute['name']`
  - `STEPS = ['data','visualize','publish']`
  - `STEP_LABELS = {data:'Data', visualize:'Visualize', publish:'Publish'}`
  - `TAB_LABELS = {'chart-type':'Chart type', refine:'Refine', annotate:'Annotate', layout:'Layout'}`
  - `stepRoute(step: Step, lastTab: VisualizeTab): EditorRoute`
- Add `routes.test.ts` cases for `stepRoute` and the labels.

Route table:

| Hash | Route | Shows |
| --- | --- | --- |
| `#/data` | data | Data step, full width; canvas mounted but hidden |
| `#/visualize/chart-type`, `/refine`, `/annotate`, `/layout` | visualize + tab | Canvas and the Inspector on that tab |
| `''`, `#/`, `#/visualize`, any unknown or malformed hash | DEFAULT_ROUTE (visualize/refine) | as above |
| `#/publish` | publish | Canvas, plus a "Publish" aside with Checks and Export |
| `#/specimen` | specimen | Specimen |

- Steps are links, so the browser pushes the hash.
- A tab change calls `navigate`, which also pushes. So back and forward walk tabs as well as steps.

**Step 5: editor contracts**, as typed stubs that throw `not implemented`.

`src/editor/state.ts` (pure):
```ts
export type ImportKind = 'project' | 'new' | 'replace';
export type ExportFormat = 'svg' | 'png' | 'csv';
export type DataView = 'source' | 'prepared';
export type SaveStatus = 'idle' | 'pending' | 'saved' | 'failed';
export type EditorDialog = 'import' | 'json' | 'fix';
export interface EditorNotice { tone: 'info' | 'danger'; message: string }
export const EMPTY_SELECTION: ReaderSelection; // { preview: null, pinned: [], announcement: '' }
export interface EditorState {
  // document
  history: DocumentHistory<StudioProject>; autosaveArmed: boolean /* Workbench `changed` ref */; sample: string /* 'line' | '' | pattern id */;
  // drafts and saving
  saveStatus: SaveStatus; autosaveBlocked: boolean; recoveries: RecoveryDraft[];
  // navigation memory
  visualizeTab: VisualizeTab;
  // chart type suggestions
  question: DesignQuestion; roles: RecommendationRoles;
  // canvas
  width: number; replay: number; editing: boolean; previewYear: string | null; selection: ReaderSelection; diagnostics: DesignDiagnostic[];
  // data step
  dataView: DataView;
  // publish
  exportFormat: ExportFormat; exporting: boolean;
  // overlays
  dialog: EditorDialog | null; patch: SpecPatch | null; notice: EditorNotice | null;
}
export function initialEditorState(): EditorState; // newProject(revenueSpec), 'line', 'comparison', {}, width 768, replay 0, 'refine', 'source', 'svg', saveStatus 'idle', all else empty/false/null
export type EditorAction =
  | { type: 'draftOpened'; recoveries: RecoveryDraft[]; autosaveBlocked: boolean; message: string }
  | { type: 'draftRestored'; project: StudioProject }
  | { type: 'projectCommitted'; project: StudioProject }   // editDocument, arm, clear selection (Workbench.tsx:157-159)
  | { type: 'specChanged'; spec: SupportedSpec }           // editDocument(updateSpec(present, spec)), arm, keep selection (:173-174)
  | { type: 'undone' } | { type: 'redone' }                // arm
  | { type: 'imported'; kind: ImportKind }                 // :276-282; 'new' also sets visualizeTab 'chart-type' (:273)
  | { type: 'sampleChosen'; id: string }                   // :333-337
  | { type: 'questionChanged'; question: DesignQuestion } | { type: 'rolesChanged'; roles: RecommendationRoles }
  | { type: 'widthChanged'; width: number } | { type: 'replayed' }
  | { type: 'editingSet'; editing: boolean }               // :627-629
  | { type: 'previewYearChanged'; year: string }           // :609-610
  | { type: 'selectionChanged'; selection: ReaderSelection } | { type: 'diagnosticsChanged'; diagnostics: DesignDiagnostic[] }
  | { type: 'dataViewChanged'; view: DataView }
  | { type: 'exportFormatChanged'; format: ExportFormat } | { type: 'exportStarted' } | { type: 'exportEnded'; message: string }
  | { type: 'dialogOpened'; dialog: 'import' | 'json' } | { type: 'fixPreviewed'; patch: SpecPatch } | { type: 'dialogClosed' }
  | { type: 'noticeShown'; message: string; tone?: EditorNotice['tone'] } | { type: 'noticeDismissed' }
  | { type: 'saveScheduled' } | { type: 'saveSucceeded' } | { type: 'saveFailed'; message: string }
  | { type: 'routeChanged'; route: EditorRoute };
export function editorReducer(state: EditorState, action: EditorAction): EditorState;
```

`src/editor/selectors.ts` (pure):
- `selectSpec(s)`
- `selectTitle(spec)`: falls back to 'Untitled visualization' (:233-235)
- `selectIsTable(spec)`
- `selectYears(spec)` (:116-126)
- `selectSelectedYear(years, previewYear)` (:128)
- `selectPreviewSpec(spec, previewYear)`: returns the same `spec` object when unfiltered (:129-141)
- `selectFailedChecks(diagnostics)`: counts `status==='failed'` (Inspector.tsx:75-78)
- `selectSaveBadge(s): { label: 'Draft' | 'Saving' | 'Saved' | 'Not saved'; tone: BadgeTone }`
- `selectExportFormat(s)`: a table always gives 'csv' (:290, :408)
- `selectPublishLabel(n)`: 'Publish', 'Publish, 1 check', or 'Publish, N checks'

`src/editor/commands.ts`:
```ts
export interface ImportOptions { mode: 'new' | 'replace'; mapping: Record<string, string> }
export interface CommandDeps { getState(): EditorState; dispatch: Dispatch<EditorAction>; navigate(route: EditorRoute): void;
  preview: RefObject<PreviewHandle | null>; drafts: ReturnType<typeof createDraftSession> }
export interface EditorCommands {
  commit(next: StudioProject): void; change(next: VizSpec): void; undo(): void; redo(): void;
  editSource(source: DataRow[], sourceFields: StudioProject['sourceFields']): void; prepare(preparation: StudioProject['preparation']): void;
  chooseSample(id: string): void; importDocument(text: string, options: ImportOptions): void /* throws */; applyJson(text: string): void /* throws */;
  rename(title: string): void; reopenDraft(): void; exportAs(): Promise<void>; downloadProject(): void; downloadRecovery(key: string): void;
  saveFile(contents: string, name: string, type?: string): void;
}
export function createCommands(deps: CommandDeps): EditorCommands;
```

`src/editor/EditorProvider.tsx`:
```ts
export interface EditorProviderProps { restoreDraft: boolean; route: EditorRoute; children: ReactNode }
export interface EditorApi extends EditorCommands {
  state: EditorState; dispatch: Dispatch<EditorAction>; route: EditorRoute; navigate(route: EditorRoute): void;
  spec: SupportedSpec; previewSpec: SupportedSpec; title: string; isTable: boolean; years: string[]; selectedYear: string | undefined;
  failedChecks: number; saveBadge: SaveBadge; exportFormat: ExportFormat; canUndo: boolean; canRedo: boolean;
  previewRef: RefObject<PreviewHandle | null>;
}
export function EditorProvider(props: EditorProviderProps): JSX.Element;
export function useEditor(): EditorApi; // throws "The editor needs an EditorProvider." outside one
```

**Step 6: component stubs.** Each returns `<div data-stub="Name" />`.

| Component | File | Props |
| --- | --- | --- |
| Shell | src/editor/Shell.tsx | `{}` |
| TopBar | src/editor/TopBar.tsx | `{}` |
| DocumentMenu | src/editor/DocumentMenu.tsx | `{}` |
| JsonDialog | src/editor/JsonDialog.tsx | `{}` (open when `state.dialog==='json'`) |
| EditorNotice | src/editor/EditorNotice.tsx | `{}` |
| Canvas | src/editor/Canvas.tsx | `{ isHidden: boolean }` |
| CanvasToolbar | src/editor/CanvasToolbar.tsx | `{}` |
| DataStep | src/steps/data/DataStep.tsx | `{}` |
| SampleList | src/steps/data/SampleList.tsx | `{}` |
| ImportDialog | src/steps/data/ImportDialog.tsx | `{}` (open when `'import'`) |
| VisualizeStep | src/steps/visualize/VisualizeStep.tsx | `{ tab: VisualizeTab; onTabChange: (tab: VisualizeTab) => void }` |
| PublishStep | src/steps/publish/PublishStep.tsx | `{}` |
| FixPreviewDialog | src/steps/publish/FixPreviewDialog.tsx | `{}` (open when `'fix'`) |

Add these files, plus `selectors.ts` and `commands.ts`, to the layout block in the plan's Contracts.

**Step 7: App wiring.**
- `App`: when `route.name !== 'specimen'`, render `<RecoveryBoundary>{(restoreDraft) => <EditorProvider restoreDraft={restoreDraft} route={route}><Shell /></EditorProvider>}</RecoveryBoundary>`. No lazy chunk.
- Delete `src/LegacyEditor.tsx`. `Workbench.tsx`, `Inspector.tsx` and `Sheet.tsx` stay unreferenced until phase 4.
- In `design-rules.test.ts`, add `src/editor/Canvas.tsx` to the `style=` allowlist (the paper's runtime `maxWidth`).

**Step 8: tests and e2e support.**
- `src/__tests__/editor-state.test.ts`: the reducer and selector cases in section 2.
- `e2e/shell.spec.ts`: new; every test name starts with `shell:`.
- Rewrite `e2e/studio.spec.ts`, `e2e/authoring.spec.ts` and `e2e/color-history.spec.ts` onto the helpers. Test names stay unchanged so `-g` filters keep working.
- Specs may use role and name for controls whose names survive (table below). They may use OpenChart's own DOM (`.oc-*`, `svg`, `summary`, `table`) only inside `paper(page)`. Every other locator lives in a helper.
- `e2e/support/fixtures.ts`: scaffold-owned and fully implemented:
```ts
export type StepName = 'Data' | 'Visualize' | 'Publish'; export type TabName = 'Chart type' | 'Refine' | 'Annotate' | 'Layout';
export function throttle(page: Page, info: TestInfo): Promise<void>;           // CPU 4x when metadata.cpuThrottle
export function downloadOf(page: Page, action: () => Promise<void>): Promise<Download>;
export function textOf(download: Download): Promise<string>; export function bytesOf(download: Download): Promise<Buffer>;
export function choose(scope: Page | Locator, label: string, option: string): Promise<void>; // native select: selectOption; RAC Select: open the trigger, press the option by name
export function closeDialog(page: Page): Promise<void>;                        // presses "Close <title>" in the open dialog, if any
export function seedDraft(page: Page, raw: string): Promise<void>; export function storedDraft(page: Page): Promise<string | null>;
export function failStorageWrites(page: Page, keyPrefix: string): Promise<void>; // addInitScript that throws QuotaExceededError
export function frames(page: Page, count: number): Promise<void>;
```
- `e2e/support/shell.ts`: stubs; lane b implements.
```ts
openEditor(page: Page, hash?: string): Promise<void>; // goto './'+hash, wait for nav "Steps", fonts ready
goToStep(page, step: StepName): Promise<void>; currentStep(page): Promise<StepName>; stepLink(page, step: StepName): Locator;
inspector(page): Locator; paper(page): Locator; chartSurface(page): Locator /* focusable chart element */;
setPreviewWidth(page, px: number): Promise<void> /* preset if 320|768|1280, else "Width in pixels" */; replay(page): Promise<void>;
setChartEditing(page, on: boolean): Promise<void>; previewThrough(page, year: string): Promise<void>;
saveState(page): Locator; recordSaveStates(page): Promise<() => Promise<string[]>> /* MutationObserver log */;
notice(page): Locator; dismissNotice(page): Promise<void>;
documentMenuTrigger(page): Locator; openDocumentMenu(page): Promise<Locator>; renameDocument(page, name: string): Promise<void>;
downloadProject(page): Promise<Record<string, any>>; openJsonDocument(page): Promise<Locator>; applyJsonDocument(page, json?: string): Promise<void>;
downloadRecoveryDraft(page): Promise<string>; reopenDraft(page): Promise<void>; openImportFromMenu(page): Promise<Locator>;
```
- `e2e/support/steps.ts`: stubs; lane c implements.
```ts
goToTab(page, tab: TabName): Promise<void>; currentTab(page): Promise<TabName>;
chooseSample(page, title: string): Promise<void>;
startImport(page, text: string, options?: { mode?: 'new' | 'replace'; mapping?: Record<string, string> }): Promise<Locator>;
submitImport(page): Promise<void>; importData(page, text: string, options?: { mode?: 'new' | 'replace'; mapping?: Record<string, string> }): Promise<void>;
showSourceData(page): Promise<void>; showPreparedData(page): Promise<void>; preparedHeader(page): Locator; preparedRows(page): Locator;
openSection(scope: Locator, title: string): Promise<void> /* idempotent */;
exportAs(page, format: 'svg' | 'png' | 'csv'): Promise<Download> /* goes to Publish */;
checks(page): Locator; failedCheckCount(page): Promise<number>;
```

**Where each control lives in phase 2.** The specs navigate by this table.

| Place | Hosted or built | Controls (names) |
| --- | --- | --- |
| Top bar | built | "OpenStudio", "<title>, document menu", save badge, nav "Steps" with links "Data", "Visualize", "Publish" / "Publish, N checks" |
| Document menu (Popover) | built | TextField "Name"; buttons "Download project", "View JSON", "Import project", "Reopen draft", "Download recovery draft" (one per draft when more than one: "Download original draft (unsaved recovery)" / "Download recovered draft N", Workbench.tsx:679-681) |
| Notice row under the top bar, every step | built | message; icon button "Dismiss notification"; on a failed save, also "Download project" |
| Canvas toolbar | built | Segmented "Preview width" (Phone 320, Tablet 768, Desktop 1280), NumberField "Width in pixels", "Undo", "Redo", "Replay", Switch "Edit chart elements" (charts only), Select "Preview through year" (temporal charts with more than one year) |
| Canvas | legacy Preview and ReaderPanel | region "Chart preview" (paper), region "Observation details" |
| Data step | built and hosted | "Import data", sample tiles named by sample title, PreparationPanel ("Summary", "Summarize field", "Group by", "Apply preparation", "Filter field", "Restore all source rows"), Segmented "Data view" ("Source data", "Prepared data"), "Download source CSV", "Download plotted CSV", DataEditor ("Type of <field>", "<field>, row N") or PreparedTable |
| Import dialog "Start with your data" | built | Dropzone "Choose a local file", TextArea "Or paste data", Select "Import action", group "Match replacement columns" with one Select per field, "Preview your data" |
| Chart type tab | hosted | RecommendationInspector ("What do you want to show?", "Categories", "Measure", "Date", "Series (optional)", "Second measure", "Use this composition"), then CompositionControl ("Change composition", "Composition", "Horizontal field", "Vertical field", "Apply composition") |
| Refine tab | hosted | ChartControls with annotations off ("Fields & axes", "X axis", "Y axis", "Number format", "Series, labels & small multiples", "Color by", "Color for <series>", "Endpoint labels"), TableControls ("Rows per page", "Phone layout"), MapControls ("Map palette", "Number format") |
| Annotate tab | hosted | ChromeFields ("Headline", "Context & units", "Source", "Methodology"), AnnotationControls ("Annotations & reference lines", "Reference axis", "X anchor", "Y anchor", "Annotation text", "Add annotation") |
| Layout tab | hosted | MotionField ("Motion"), AttributionField ("Include OpenChart attribution") |
| Publish aside "Publish" | built and hosted | heading "Checks" with "N open", ReviewInspector, Select "Export format", "Export" / "Exporting…" |
| JSON dialog "Portable JSON document" | built | TextArea "JSON spec", "Download JSON", "Apply document" |
| Fix dialog "Review the improvement" | built and hosted | Before and After previews, "Apply improvement" |

**Label changes.** Every other control name in the specs survives unchanged. That includes "Undo", "Redo", "Replay" (matched by regex), "Preview width", "Export format", "Categories", "Measure", "Date", "What do you want to show?", "Composition", "Headline", "Number format", "Map palette", "Color by", "Color for Amazon", "Endpoint labels", "Motion", "Rows per page", "Phone layout", "Y axis", "Summary", "Summarize field", "Group by", "Apply preparation", "Filter field", "Restore all source rows", "Type of value", "<field>, row N", "Or paste data", "Import action", "Match replacement columns", "Apply document", "Download recovery draft", "Reopen draft", "Import data", "Observation details", "Search table", "Edit chart elements", "Preview through year", "Use this composition", and the section titles.

| Today | Phase 2 |
| --- | --- |
| button "Export ↗" | button "Export" (Publish step) |
| button "Preview your data →" | button "Preview your data" |
| button "Download Studio project" (footer) | "Download project" (document menu; also in the failed-save notice) |
| button "JSON document" (footer) | "View JSON" (document menu); the dialog title stays "Portable JSON document" |
| text "Saved in this browser" / "Local draft" / "Automatic saving disabled" | badge "Saved" / "Draft" / "Not saved"; new "Saving"; "Not saved" also when a save fails |
| buttons "Edit chart elements" / "Done editing chart" / "Show all years to edit chart" | Switch "Edit chart elements", on or off |
| native select "Preview width" with 320/390/768/1280 | Segmented "Preview width" (Phone 320, Tablet 768, Desktop 1280) plus NumberField "Width in pixels" |
| range "Preview through year" (index) | Select "Preview through year" (year values) |
| buttons "Patterns", "Edit", group "Workspace view" ("Canvas", "Data") | removed; use the "Steps" links |
| tabs "Design", "Suggest", "Review" in tablist "Inspector" | tablist "Visualize": "Chart type", "Refine", "Annotate", "Layout"; Review's content moves to Publish "Checks" |
| dialog "Refine your visualization" (phone sheet) | removed; the inspector is docked on desktop and stacked below the canvas on phone |
| sample buttons in the rail | Tiles in the Data step with the same titles, `aria-pressed` when active |
| select "Recovery draft" | one menu button per draft |
| "View data →", "Source & methodology →", "LIVE PREVIEW", footer copy | removed |
| buttons "Source data", "Prepared data" | radios in Segmented "Data view"; the helpers hide the difference |

Phase 2 test notes:
- Only three tests change in meaning:
  - "mobile inspector choices survive dismissal…": dismissing the sheet becomes leaving Visualize and coming back. The export moves to Publish after a Data step edit; the viewBox check stays.
  - "phone inspector preserves unfinished…": closing the sheet becomes going to Data and back. VisualizeStep unmounts in between; AuthoringDrafts keeps the choices.
  - color-history: `closeInspector` becomes a no-op.
- The old step 2 of "imports, corrects data…" (Suggest, then Design) becomes Chart type, then Annotate.

**Scaffold done when:**
- `bun run lint`, `bun run typecheck` and `bun run build` pass.
- `bun run test -- routes` and `bun run test -- design-rules` pass.
- `bun run test -- editor-state` compiles and fails only on the stubs.
- `STUDIO_TEST_PORT=6200 bunx playwright test e2e/specimen.spec.ts --project=studio-desktop` passes.
- The step 1 legacy run passed.

### 2. Test cases

**Unit, `src/__tests__/editor-state.test.ts`:**
- `initialEditorState()` matches the defaults in the brief, and its present is `newProject(revenueSpec)` with empty past and future.
- `draftOpened` sets recoveries and autosaveBlocked. A non-empty message becomes an info notice; an empty message clears the notice (Workbench.tsx:90-93).
- `draftRestored` replaces history with no past or future, sets saveStatus 'saved' and sample '', and does not arm autosave (:178-183).
- `projectCommitted` pushes the old present to past, clears future, arms autosave and clears the selection.
- `specChanged` applies `updateSpec` to the current present, arms autosave and keeps the selection.
- A commit equal (by JSON) to the present leaves history untouched and still arms autosave.
- Past is capped at 100 entries.
- `undone` and `redone` move present and arm autosave; at either end they leave history unchanged.
- `imported` resets sample, roles, previewYear and selection, and closes the dialog. Kind 'new' sets visualizeTab 'chart-type'; 'replace' and 'project' keep it.
- `sampleChosen` sets sample and resets previewYear, roles and selection.
- `editingSet` sets editing and clears previewYear and selection.
- `previewYearChanged` sets the year and turns editing off.
- `routeChanged` to a visualize route records its tab; to data or publish it keeps the last tab.
- `fixPreviewed` opens 'fix' with the patch; `dialogOpened` opens 'import' or 'json'; `dialogClosed` clears dialog and patch.
- `saveScheduled` gives 'pending', `saveSucceeded` gives 'saved', `saveFailed` gives 'failed' plus a danger notice with the message.
- `noticeShown` defaults to info; `noticeDismissed` clears it.
- `exportStarted` sets exporting; `exportEnded` clears it and shows the message.
- Width, replay (increments), dataView, exportFormat, question, roles, selection and diagnostics actions each change only their own field.
- The reducer never mutates its input: deep-freeze the state and run every action.
- `selectTitle`: a string title, an object title's text, and 'Untitled visualization' when missing.
- `selectYears`: a temporal x field gives sorted unique 4-digit years; an ordinal field, a table or a map gives [].
- `selectSelectedYear`: a previewYear missing from the years gives the last year.
- `selectPreviewSpec` returns the identical spec object when previewYear is null or the final year. For 2021 it keeps only rows up to 2021 and appends " · Preview through 2021" to a string subtitle and to an object subtitle's text.
- `selectFailedChecks` counts only `failed`, not `uncheckable`.
- `selectSaveBadge`: idle is Draft/neutral, pending is Saving/neutral, saved is Saved/done, failed is Not saved/danger, and autosaveBlocked is Not saved/danger whatever the status.
- `selectExportFormat`: a table gives csv whatever exportFormat says.
- `selectPublishLabel`: 0 gives "Publish", 1 gives "Publish, 1 check", 2 gives "Publish, 2 checks".

**New e2e, `e2e/shell.spec.ts`** (studio-desktop unless noted):
- `shell: an empty or unknown hash opens Visualize on Refine`: covers `#/`, `#/nope` and `#/visualize/nope`. The Visualize link has `aria-current="step"` and Refine is selected.
- `shell: each deep link opens its step and tab`:
  - `#/data` shows region "Data" and no Inspector.
  - Each `#/visualize/<tab>` selects that tab.
  - `#/publish` shows "Checks" and "Export format".
- `shell: steps and tabs write the hash`: clicking Data gives `#/data`; clicking Annotate gives `#/visualize/annotate`.
- `shell: reload keeps the step and tab`: covers Annotate and Publish.
- `shell: back and forward walk steps and tabs`:
  - Path: Refine, Annotate, Data, Publish.
  - Back three times gives Data, Annotate, Refine; forward gives Annotate.
  - Also runs on studio-webkit.
- `shell: Visualize returns to the last tab`: Layout, then Data, then the Visualize link gives Layout.
- `shell: the chart stays mounted across steps`: tag the paper's `svg.oc-chart`, visit Data, Publish and Visualize; the same element is still connected. Also runs on studio-webkit.
- `shell: the document menu renames the chart and undo restores it`:
  - The trigger is named "Amazon pulls away from its peers, document menu".
  - Filling Name and pressing Tab updates the trigger and the paper.
  - Undo restores the old title.
- `shell: the document menu downloads the project and opens JSON and import`:
  - The download is `openchart.studio.json` with the current title.
  - "View JSON" opens "Portable JSON document".
  - "Import project" opens "Start with your data".
- `shell: the document menu closes on Escape and returns focus to its trigger`.
- `shell: save state goes from Draft to Saving to Saved`:
  - Empty storage shows "Draft".
  - After a rename the recorder sees "Saving" before "Saved".
  - After reload it shows "Saved".
- `shell: a failed save shows Not saved and offers the project download`:
  - Writes to `openchart.studio.draft.v1` throw.
  - After an edit the badge reads "Not saved" with role alert.
  - A danger notice shows the drafts.ts:102 message, and its "Download project" downloads.
- `shell: blocked autosave shows Not saved`: uses the failed-preservation setup from studio.spec.
- `shell: the Publish step counts failed checks`:
  - The Publish link's name matches `^Publish(, \d+ checks?)?$`.
  - Its number equals `failedCheckCount`, at Desktop and again after the Phone preset.
- `shell: notices show on every step`:
  - With a malformed draft, the recovery notice shows on `#/data`, `#/visualize/refine` and `#/publish`.
  - "Dismiss notification" removes it.
- `shell: Cmd/Ctrl+Z undoes outside text fields only`:
  - ControlOrMeta+Z on the body reverts a rename; Shift+ControlOrMeta+Z redoes it.
  - Inside the Headline textarea it does not change history.
- `shell: width presets and the pixel field set the paper width`:
  - Phone keeps the paper at 320px or less.
  - "Width in pixels" 500 deselects every preset and keeps the paper at 500px or less.
- `shell: Preview through filters the chart and editing clears it`:
  - Choosing 2021 makes the paper read "Preview through 2021".
  - Turning on "Edit chart elements" removes that text and the year control shows 2024.
- `shell: every step fits without horizontal overflow`:
  - Runs on studio-narrow and studio-phone.
  - On every step and tab, scrollWidth minus clientWidth is at most 1.
  - The Steps nav and the tab list are visible.
- `shell: the prototype chrome is gone`: no "Patterns", no "Suggest" or "Review" tab, no "Download Studio project", no footer copy.

**Existing tests that must keep passing on all four profiles with the same meaning** (changed meanings are noted in the brief):
- studio.spec:
  - all eight compositions render within the viewport and keep stable height
  - imports, corrects data, recommends a chart, edits, undoes, reloads, and exports without JSON
  - invalid imports are actionable and do not replace the current document
  - keyboard inspection pins exact source values and Escape dismisses them
  - reduced motion and resize round trips preserve the terminal chart
  - mobile inspector choices survive dismissal and data-view exports retain preview geometry
  - table pins never display stale evidence after corrections or imports
  - malformed chrome imports and saved drafts are recoverable
  - failed recovery preservation keeps the original through edits and reloads
  - map PNG exports preserve the authored background and meaningful country details
- authoring.spec:
  - summaries retain source data, export/reopen, and compose into an annotated chart
  - replacement data can remap columns while retaining design and undoing the transaction
  - phone inspector preserves unfinished composition and annotation choices
  - prepared tables align sparse JSON rows and counts discard percentage formatting
  - map palette controls change actual fills and keep missing-data hatches valid during updates
  - table search keeps keyboard focus after filtering changes the preview height
  - suggestions use authored transform outputs and preserve the source on recovery
  - removing a series grouping requires an explicit data decision
  - direct chart editing commits transactions, supports undo, and v9 controls validate cleanly
- color-history.spec:
  - a native color-picker interaction creates one undoable edit

### 3. Lane table

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/editor/state.ts, src/editor/selectors.ts, src/editor/commands.ts, src/editor/EditorProvider.tsx | contracts, src/Workbench.tsx, src/drafts.ts, src/document.ts, src/project.ts, src/AuthoringDrafts.tsx, src/RecoveryBoundary.tsx | src/__tests__/editor-state.test.ts | opus | pending | sprint/editor-shell-2a | editor-state tests, typecheck, biome and build pass |
| b | L | src/editor/Shell.tsx, src/editor/TopBar.tsx, src/editor/DocumentMenu.tsx, src/editor/JsonDialog.tsx, src/editor/EditorNotice.tsx, src/editor/Canvas.tsx, src/editor/CanvasToolbar.tsx, e2e/support/shell.ts | contracts, src/Workbench.tsx, src/Preview.tsx, src/ReaderPanel.tsx, plans/design/mocks/Main.dc.html, plans/design/mocks/DocMenu.dc.html, plans/design/mocks/StorageFull.dc.html, src/ui/ | e2e/shell.spec.ts, e2e/studio.spec.ts, e2e/authoring.spec.ts, e2e/color-history.spec.ts, src/__tests__/design-rules.test.ts | opus | pending | sprint/editor-shell-2b | shell e2e passes on desktop, narrow and webkit; the three specs pass on desktop, or each failure is traced to a file lane b does not own |
| c | M | src/steps/data/DataStep.tsx, src/steps/data/SampleList.tsx, src/steps/data/ImportDialog.tsx, src/steps/visualize/VisualizeStep.tsx, src/steps/publish/PublishStep.tsx, src/steps/publish/FixPreviewDialog.tsx, e2e/support/steps.ts | contracts, src/Workbench.tsx, src/Inspector.tsx, src/ChartControls.tsx, src/TableMapControls.tsx, src/PreparationPanel.tsx, src/DataEditor.tsx, src/PreparedTable.tsx, src/PatternThumbnail.tsx, plans/design/mocks/Data.dc.html, plans/design/mocks/Publish.dc.html, src/ui/ | src/__tests__/design-rules.test.ts | sonnet | pending | sprint/editor-shell-2c | typecheck, design-rules, biome and build pass |

Order:
- Lanes a and c start from the scaffold in parallel. Neither can run the app: lane a has no UI, and lane c has no shell to mount its steps.
- Lane b starts from the landing branch after a and c merge. It is the first lane that can run the integrated editor.
- Plan one fix lane on port 6203 for any failures in lane c's files that lane b traces.

### 4. Lane briefs

#### Lane a: editor state and provider

- **Goal:** replace Workbench's state and side effects with a pure reducer, pure selectors, a command set and a provider, so that drafts, autosave, undo and recovery behave exactly as they do today.
- **Interface:** implement the stub exports of `state.ts`, `selectors.ts`, `commands.ts` and `EditorProvider.tsx` as typed, and export nothing more. If a type cannot be implemented as written, stop and report.
- **Behavior** (port line for line from `src/Workbench.tsx`):
  - commit: :145-160
  - change: :161-175. Keep the exact unsupported-type message at :163-165.
  - restore on mount: :176-187, through `drafts.open(restoreDraft)` and `draftOpened`, then `draftRestored`.
  - autosave: :188-210. `saveScheduled` when the timer starts; save after 350ms and on `pagehide`, and on `visibilitychange` when hidden; `saveSucceeded` or `saveFailed`. The effect depends on `history.present` (and the draft session) only and reads `autosaveArmed` from the latest state, as Workbench reads `changed.current`. Arming without a new present must not save.
  - undo keys: :211-223, including the skip for input, textarea, select and contenteditable.
  - importDocument: :238-286. Parse failures throw, and the dialog shows them. A failed commit still shows its notice and the dialog still closes, as today. Navigate to `{name:'data'}`.
  - exportAs: :287-312. CSV comes from `spec.data`, never the filtered preview. Keep the "Switch to preview before exporting." and "Your SVG export is ready." texts.
  - chooseSample: :331-339, then navigate to `{name:'visualize', tab: visualizeTab}`.
  - prepare: :513-519.
  - editSource: :552-563.
  - downloadRecovery: :690-693.
  - reopenDraft: :698-712.
  - downloadProject: :715.
  - applyJson: :851-871. It throws with the same messages.
  - saveFile: :52-59.
  - rename(title): if the text is unchanged, do nothing. Otherwise `change` with `chrome.title` set, keeping the object form as Inspector.tsx:147-154 does.
- **Decisions already made:**
  - One draft session per provider instance (:83). drafts.ts gating at :33-107 is untouched.
  - `navigate` sets `location.hash = formatRoute(route)` only when it differs. The provider dispatches `routeChanged` whenever its `route` prop changes.
  - The provider wraps its children in `<AuthoringDrafts source={present.source}>` (AuthoringDrafts.tsx:21-25).
  - No `MotionConfig`; nothing new uses motion.
  - `previewSpec` and the other derived values are memoized, so `previewSpec === spec` holds whenever nothing is filtered. Preview's `editing` flag depends on that identity (:589).
  - Commands read the latest state through `getState()`, never a stale closure.
  - The restart path from RecoveryBoundary.tsx:45-49 remounts the provider with `restoreDraft=false`.
- **Out of scope:** UI of any kind; any change to `drafts.ts`, `document.ts`, `project.ts` or the tests; new behavior.
- **Done when** all of these pass:
  - `bun run test -- editor-state`
  - `bun run test -- drafts`
  - `bun run test -- design-rules`
  - `bun run typecheck`
  - `bun run build`
  - `bunx biome check src/editor/state.ts src/editor/selectors.ts src/editor/commands.ts src/editor/EditorProvider.tsx`

  No e2e in this lane. Port 6201 is reserved for it; lane b's runs cover the provider's runtime behavior.

#### Lane b: shell, top bar, document menu, canvas

- **Goal:** build the frame (top bar, notice row, desk with canvas and toolbar, 320px inspector column) and mount the step bodies and dialogs, all on `src/ui` primitives.
- **Interface:**
  - The stub props are the contract.
  - Read everything through `useEditor()`.
  - Import `DataStep`, `VisualizeStep`, `PublishStep`, `ImportDialog` and `FixPreviewDialog` from lane c, and do not edit them.
  - Implement every helper in `e2e/support/shell.ts`.
- **Behavior:**
  - **Shell:**
    - From `lg` up, a grid: top bar across, then a notice row, then desk and a 320px (`w-inspector`) aside.
    - Visualize renders `<aside aria-label="Inspector"><VisualizeStep tab onTabChange={navigate}/></aside>`. Publish renders `<aside aria-label="Publish"><PublishStep/></aside>`.
    - Data renders `<section aria-label="Data"><DataStep/></section>` across both columns, over a hidden Canvas. The Canvas keeps the same column width in every step, so the chart's geometry does not change (Workbench.tsx:570-573).
    - Below `lg`, a single column: the top bar wraps, then the canvas, then the aside stacked full width. No sheet.
    - Shell renders `JsonDialog`, `ImportDialog` and `FixPreviewDialog` once.
  - **TopBar:**
    - A placeholder mark (`aria-hidden` SVG, as in the mock) and "OpenStudio" in `font-bold tracking-brand`.
    - Then DocumentMenu, then the save badge (`Badge` from `saveBadge`, inside `role="status"`, or `role="alert"` when the tone is danger).
    - Then `<nav aria-label="Steps">` with plain anchors: `href="#/data"`, `#/visualize/${visualizeTab}` and `#/publish`. The current step has `aria-current="step"`. Publish shows "N checks" in `type-caption` and takes `aria-label={selectPublishLabel(n)}` when n > 0.
    - Height `h-topbar`, with a `line-strong` rule under it.
  - **DocumentMenu:**
    - A controlled Popover labelled with the title. The trigger is a ghost Button whose text is the title with a `caret-down` icon, and `aria-label="<title>, document menu"`.
    - Inside: TextField "Name", initialised from the title on open, which calls `rename` on blur. Escape discards.
    - Then a column of ghost Buttons, in the order of the control table.
    - Every press closes the popover first, then acts. "Import project" dispatches `dialogOpened('import')`; "View JSON" dispatches `dialogOpened('json')`.
  - **JsonDialog:**
    - Dialog "Portable JSON document" with the copy from :832.
    - TextArea "JSON spec", `isMono`, rows 20, seeded with `JSON.stringify(spec, null, 2)` on open.
    - On error, a danger Notice with the message.
    - Actions "Download JSON" (`saveFile(json, 'openchart.json', 'application/json')`) and "Apply document" (`applyJson`, closes on success).
  - **EditorNotice:**
    - A Notice for `state.notice`: info notices get `role="status"`, danger ones `role="alert"`.
    - Always an icon Button "Dismiss notification".
    - A danger notice from `saveFailed` also has "Download project".
  - **Canvas:**
    - `<section aria-label="Canvas">` holding CanvasToolbar, then a `bg-panel` desk.
    - The paper: `<section aria-label="Chart preview">`, `bg-canvas`, `line` hairline, `style={{ maxWidth: width }}`, no animation.
    - Inside the paper, `<div data-legacy><Preview …/></div>` with the props at :587-596, wired to `previewRef`, `diagnosticsChanged`, `selectionChanged` and `change`.
    - Then the edit hint from :639-641, then `<div data-legacy><ReaderPanel onClose={() => previewRef.current?.clearSelection()}/></div>`.
    - When `isHidden`: `inert`, `invisible`, `h-0`, `overflow-hidden`, `pointer-events-none`. Never `display:none`.
  - **CanvasToolbar:**
    - Segmented "Preview width", with `String(width)` as the value so a custom width selects nothing.
    - NumberField "Width in pixels", unit px, 280-1600.
    - Icon Buttons "Undo" and "Redo", disabled from `canUndo` and `canRedo`.
    - Button "Replay".
    - Switch "Edit chart elements" (charts only), which dispatches `editingSet`.
    - Select "Preview through year" with the years when `years.length > 1`, which dispatches `previewYearChanged`, plus the caption from :616-617.
    - Everything wraps at narrow widths.
- **Decisions already made:**
  - Popover rather than Menu, using the scaffold's `isOpen`/`onOpenChange`.
  - Duplicate, Delete, Version history and Back to all charts are left out until RFC 03.
  - The render-error Notice and the full storage-full screen wait for phase 3. Preview keeps its own alert.
  - Steps are anchors, not a primitive: the Button contract has no `aria-current`. Focus-visible styling uses utilities.
  - No primitive inside a `data-legacy` subtree.
- **Out of scope:** the phone bottom sheet; Proceed and Back; the NoData screen; the RenderError mock; chart click-to-select; editing lane c's files, legacy files, `app.css` or tests.
- **Done when:**
  - `bun run test -- design-rules`, `bun run typecheck` and `bunx biome check src/editor e2e/support/shell.ts` pass.
  - These pass:
    - `STUDIO_TEST_PORT=6202 bunx playwright test e2e/shell.spec.ts --project=studio-desktop -g "shell:"`
    - `STUDIO_TEST_PORT=6202 bunx playwright test e2e/shell.spec.ts --project=studio-narrow -g "fits without horizontal overflow"`
    - `STUDIO_TEST_PORT=6202 bunx playwright test e2e/shell.spec.ts --project=studio-webkit -g "back and forward|stays mounted"`
  - `STUDIO_TEST_PORT=6202 bunx playwright test e2e/studio.spec.ts e2e/authoring.spec.ts e2e/color-history.spec.ts --project=studio-desktop` passes, or the report names each failing test with the file at fault outside lane b.

#### Lane c: step bodies hosting the legacy panels

- **Goal:** make Data, the four Visualize tabs and Publish host today's components unchanged, under `data-legacy` wrappers. Build the import dialog, the sample list, the data-view switch, the export controls and the fix dialog on primitives.
- **Interface:**
  - The stub props are the contract.
  - Use `useEditor()` commands; never compute document changes in a step.
  - Use the scaffold's extracted `ChromeFields`, `MotionField`, `AttributionField`, `AnnotationControls` and `ChartControls annotations={false}`.
  - Implement every helper in `e2e/support/steps.ts`.
- **Behavior:**
  - **DataStep:**
    - Button "Import data" dispatches `dialogOpened('import')`.
    - SampleList.
    - `<div data-legacy>` with PreparationPanel keyed by `JSON.stringify(project.preparation)` (:511), calling `prepare`.
    - Segmented "Data view" ("Source data" / "Prepared data", dispatching `dataViewChanged`).
    - Buttons "Download source CSV" and "Download plotted CSV" (:536-549, through `saveFile`).
    - `<div data-legacy>` with DataEditor (`editSource`) or PreparedTable.
  - **SampleList:**
    - A "Samples" heading, then one Tile per `referencePatterns` item.
    - Tile name is the title, hint the description, and the thumbnail is `<span data-legacy><PatternThumbnail kind={id}/></span>`.
    - `isSelected` is `sample === id`; `onPress` calls `chooseSample(id)`.
  - **ImportDialog:**
    - Dialog "Start with your data" with the copy from :745-746.
    - Dropzone "Choose a local file", accepting the types at :752, with the size and read-error messages at :756-767.
    - TextArea "Or paste data", rows 12, with the placeholder from :777.
    - Select "Import action": new, "Start a new document"; replace, "Replace data · keep this design".
    - When replacing with a parsed preview, a `<fieldset>` with legend "Match replacement columns", the copy from :794-795, and one Select per field (label is the field name, placeholder "Choose replacement column", default as at :803).
    - Primary "Preview your data", disabled while the text is empty, calls `importDocument`. On a throw, show a danger Notice with the message and keep the text.
    - The text, mode, mapping, parsed preview (:103-109) and error are local state.
  - **VisualizeStep:**
    - `Tabs` with value `tab`, TabList "Visualize", the four `TAB_LABELS`, and every panel mounted.
    - Each panel holds one `<div data-legacy>` with `studio-inspector-content` containers, filled per the control table.
    - CompositionControl keeps its key from Inspector.tsx:197-200.
    - The Chart type panel feeds RecommendationInspector from `question`/`roles` and their actions.
  - **PublishStep:**
    - A "Checks" heading with "N open" from `failedChecks`.
    - `<div data-legacy><ReviewInspector onPreview={(patch) => dispatch({type:'fixPreviewed', patch})}/></div>`.
    - Select "Export format": SVG and PNG unless the spec is a table, then CSV, valued from `exportFormat`.
    - Primary "Export", or "Exporting…" disabled while exporting, calls `exportAs`.
  - **FixPreviewDialog:**
    - Dialog "Review the improvement" with the copy from :893-894.
    - `proposed` computed as at :224-232.
    - Before and After headings, each over `<div data-legacy><Preview spec={{...x, animation:false}} replay={0} …/></div>`.
    - Primary "Apply improvement" calls `change(proposed)` and then `dialogClosed`. If there is no proposed spec, show a danger Notice with the text from :925.
- **Decisions already made:**
  - Step bodies unmount when they are not current; only the Canvas persists, and AuthoringDrafts keeps unfinished choices.
  - No native select, file input, arrow glyph or `style` in your files (design-rules covers `src/steps`).
  - Legacy components are hosted unmodified.
  - Sample choice and import navigate inside the commands, not in the steps.
- **Out of scope:**
  - Restyling the hosted components.
  - The mock's Paste/Upload/Link/Sample source switch, the Recipe and preview aside, the embed and image sections, Proceed and Back.
  - Editing lane b's files, legacy files or tests.
- **Done when:**
  - `bun run test -- design-rules`, `bun run typecheck`, `bun run build` and `bunx biome check src/steps e2e/support/steps.ts` pass.
  - No e2e runs in this lane; its runtime is checked by lane b and by the gate.
  - A fix lane for these files uses `STUDIO_TEST_PORT=6203 bunx playwright test e2e/authoring.spec.ts --project=studio-desktop -g "<name>"`.

### 5. Risks

- Preflight resets OpenChart's own DOM (`svg{display:block}`, heading, table and button resets) everywhere, with or without `data-legacy`. If the scaffold's step 1 run shows chart heights, viewBoxes or the map PNG pixel changing, preflight has to skip the paper subtree before any lane starts.
- Lane c cannot run anything, so its faults surface only in lane b's desktop runs and at the gate. Plan a fix lane on lane c's files after wave 2 rather than treating lane b's pass as the phase done.
- The plan's Contracts list "duplicate" and "delete" for DocumentMenu. With one draft slot they would change draft behavior, which the Out of scope forbids. The plan line should move them to RFC 03.
- The specs pick options by value through `choose`. Phase 3's Select primitive picks by visible label, so the phase 3 scaffold must plan for spec edits or a value-to-label map in `fixtures.ts`.
- Tab clicks push history entries, and `shell: back and forward walk steps and tabs` locks that in. If tabs should replace the entry instead, decide before the scaffold writes that test.

### Critical files for implementation
- /Users/riley/Projects/openstudio/src/Workbench.tsx
- /Users/riley/Projects/openstudio/src/styles/app.css
- /Users/riley/Projects/openstudio/src/studio.css
- /Users/riley/Projects/openstudio/src/Inspector.tsx
- /Users/riley/Projects/openstudio/e2e/studio.spec.ts
