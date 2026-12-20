# RFC 07 technical design: annotations and text

> **Status:** IMPLEMENTED (2026-11-30) through `plans/archive/sprint-refine-annotate.md`; reviewed 2026-11-29 (devil's-advocate). Where the sprint plan's Contracts differ from this RFC, the plan is what shipped
> **Product plan:** [07 Annotations and text](../07-annotations-and-text.md)
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Annotate` (Annotate); `Publish` (Publish, browser only); `AnnotatePhone` (Annotate, phone preview with a note moved below); `AnnotateVariants` (Annotate, placing notes and range and line settings); `PhoneSheets` (Chart type, Annotate and Publish on a phone).
> **Depends on:** 01 and 02 (done). RFC 21 for phases 4 and 5: a new item, placement tools in edit mode, and the existing source link row. From RFC 05 (`plans/archive/technical/05-chart-catalog.md`, `carryOver` in `src/core/chart-types/carry-over.ts`): a chart-type switch must keep `a11y` and the top-level `description`, keep the `encoding.tooltip` channels whose fields still exist, and copy kept notes whole (range notes, `responsive`, connectors); today `compose` drops all three (`src/core/composition.ts:110-128`, `:157-181`). From RFC 11 (`plans/technical/11-export-and-embed-bundle.md`): `mountVisualization` in `src/mount/` carries the selection and layout contract below. RFC 06 phase 4 and `plans/archive/sprint-tables.md` reuse this RFC's `selectedPart`. RFC 10 leaves the source line to this RFC ("RFC 07 shows the source whenever Source has text"). Tooltips stay here: RFC 06's plan says "Not annotations or text (RFC 07)" (`plans/archive/06-refine-controls.md:90`).
> **Written against:** main at bde4f6f, OpenChart 9.2.2

## Summary

All of this spec's state already has a home in the OpenChart spec inside the version 2 project: `chrome.*` for text, `a11y.description` for alt text, `annotations[]` for notes, `encoding.tooltip` for tooltips. The work is three new and two widened operations, an Annotate tab rebuilt around a list with selection and settings, and direct editing tied to the Annotate route instead of the "Edit chart elements" switch. Click-to-place with Text, Range and Line buttons needs placement tools in OpenChart's edit mode, which 9.2.2 does not have. Until they land, text notes are placed with the engine's double-click, and a typed Add form stays for keyboard and touch.

## Current state

- `TextSection` offers Title, Description, Notes and Source, mapped to `chrome.title`, `subtitle`, `footer` and `source` (`src/steps/visualize/annotate/TextSection.tsx:9-14`), each committed through `text.set` (`:33`). `text.set` already accepts `byline` because `CHROME_KEYS` includes it (`src/core/chart-ref.ts:23-29`); only the field is missing. "Notes" maps to `footer`, which answers the product plan's first open question.
- Undo labels name chrome by its spec key, "the subtitle" and "the footer" (`src/core/chart-ref.ts:31-37`), while the fields say Description and Notes.
- `AnnotationsSection` adds notes from a typed form: type, axis, X anchor, Y anchor, text (`src/steps/visualize/annotate/AnnotationsSection.tsx:77-110`), through `annotation.add` (`src/core/operations/annotate.ts:128-143`). `annotationFrom` writes `responsive: false` on every note (`annotate.ts:46`, `:55`), so none can move to a phone note. Only text and refline drafts exist (`annotate.ts:17-23`). The list offers Remove only (`AnnotationsSection.tsx:58-76`).
- Canvas edits go through `canvas.edit` (`annotate.ts:159-173`), which binds OpenChart's source-addressed transactions to annotation ids (`src/core/edit.ts:121-147`). A canvas append is accepted only for a text note (`edit.ts:90-93`), anchors are rewritten only for `x` and `y` (`edit.ts:99-100`, `:112-114`), and labels name only text appends (`annotate.ts:93-97`). `checkAnnotation` lets a range with no anchors at all through (`edit.ts:164-178`). The new note's id comes from `crypto.randomUUID()` in `useCanvasEdit` (`src/editor/Canvas.tsx:65-68`). Temporal anchors become ISO dates pending OpenChart issue 141 (`edit.ts:75-87`).
- Direct editing is the `editing` flag (`src/editor/state/state.ts:89-90`), set by the "Edit chart elements" switch (`src/editor/CanvasToolbar.tsx:99-109`). Turning it on clears the preview year, and choosing a year turns it off (`src/editor/state/canvasReducers.ts:15-21`). The paper edits only when nothing is filtered (`Canvas.tsx:80`). `Preview` mounts with `interaction: 'edit'` and no reader while editing, and remounts when the flag changes (`src/editor/canvas/Preview.tsx:155-164`, `:190`).
- The canvas is hidden only on Data (`src/editor/Shell.tsx:86-88`), so it shows on Publish. `state.visualizeTab` remembers the last Visualize tab across Data and Publish (`canvasReducers.ts:29-30`, `state-ui.test.ts:38-50`) and is set in an effect, one render after the route (`src/app/routes.ts:145-146`).
- Ids are repaired for the base list and breakpoint lists by `withAnnotationIds` (`src/core/project-format/annotation-ids.ts:62-98`).
- Tooltips have no control. Published data already counts tooltip columns (`src/core/shipped-data.ts:63-66`, `:184`).
- No board shows the switch; `Annotate.dc.html` assumes direct editing on the tab.

## Design

### Modules and boundaries

| Module | Change | May import |
| --- | --- | --- |
| `src/core/operations/annotate.ts` | `annotation.add` takes a range draft and stops writing `responsive: false`; `canvasLabel` names range and line appends; `text.setAltText` joins its list | `core` only, OpenChart |
| `src/core/operations/annotation-update.ts` (new) | `annotation.update`, kept apart because `annotate.ts` is at 174 lines and the file limit is about 250 | same |
| `src/core/operations/tooltip.ts` (new) | `tooltip.set`, using `fieldChannel` (`src/core/composition.ts:52`) for each channel's `type` | same |
| `src/core/operations/registry.ts` | lists both new arrays, in the scaffold commit | same |
| `src/core/edit.ts` | phase 4: the append accepts range and refline; `canvasAnchor` also covers `x1`, `x2`, `y1`, `y2`; `checkAnnotation` refuses a range with no anchors | same |
| `src/core/annotation-placement.ts` (new) | `unplacedAnnotationIds(chart, layout)`: spec ids missing from `layout.annotations[].specIndex` and facet panels | OpenChart types |
| `src/core/chart-ref.ts` | `CHROME_NAMES` says "the description" and "the notes" | unchanged |
| `src/editor/state/selection.ts`, `state.ts`, `canvasReducers.ts` | `editing` and `editingSet` are removed. `selectedPart: ChartRef \| null` (actions `partSelected`, `partDeselected`) and `unplaced: string[]` (action `placementReported`) are added | `core` |
| `src/editor/state/selectors.ts` | `isCanvasEditing(route, previewSpec, spec)`: `route.name === 'visualize' && route.tab === 'annotate' && previewSpec === spec` | `core`, `app/routes` types |
| `src/editor/canvas/Preview.tsx` (or `src/mount/`, see below) | the selection and layout contract | `core`, OpenChart |
| `src/editor/Canvas.tsx`, `CanvasToolbar.tsx` | the switch and its hint go; the year control hides on Annotate | |
| `src/steps/visualize/annotate/` | `TextSection` gains Byline and Alt text; `AnnotationsSection` becomes the list and keeps a typed Add disclosure; new `AnnotationSettings.tsx` and `TooltipsSection.tsx` | `editor` and below |
| `src/steps/publish/ChecksSection.tsx`, `PublishStep.tsx` | `ChecksSection` takes `automaticAltText: boolean`, computed in `PublishStep` as "the spec is a chart with neither `a11y.description` nor `description`" | |

No new shared module: each piece has one consumer.

**One selection field.** `selectedPart: ChartRef | null` in `src/editor/state/selection.ts` is the editor's selection of a chart part, beside the existing reader `selection` (`state.ts:94`). This RFC lands before 06, so RFC 06's phase 4 axis and series selection reuses it. `sprint-tables.md` lands first with its own `tableColumn: { field, index }`; this RFC folds that into `selectedPart` by widening `ChartRef`'s column variant (`chart-ref.ts:19`) to `{ kind: 'column', field, index }` (the index tells apart two columns showing one field), moving `selectedColumnIndex` and its move and hide helpers onto it, and deleting `tableColumn`.

**Mount contract.** The roadmap orders 07 before 11 (`plans/README.md`, phase 1 order), so phase 2 adds this to `Preview.tsx` and RFC 11 carries it into `mountVisualization`. If 11 lands first, phase 2's editor lane targets `src/mount/` instead.

```ts
// Mount options (chart kind only; ignored for tables and maps)
onSelect?: (element: ElementRef) => void;    // OpenChart onSelect, edit mode
onDeselect?: (element: ElementRef) => void;  // OpenChart onDeselect
onDrawn?: (layout: ChartLayout) => void;     // after each successful draw, update or re-render (data-oc-render-gen)
// Mount handle
select(element: ElementRef | null): void;    // ChartInstance.select / deselect; a no-op when the element is not drawn
```

`PreviewHandle` gains the same `select`. `onDrawn` feeds both the existing design review (`Preview.tsx:70-91`) and `placementReported`.

### Project format and operations

Format version stays 2 and no field is added to the project envelope: every value lives in `spec`, which `updateSpec` validates. Ids for new notes come from `OperationContext.newId` (`src/core/operations/types.ts:13-18`).

| Operation | Input | Refusals | Undo label |
| --- | --- | --- | --- |
| `text.set` (exists) | `{ key, text }`; Byline now has a field | unchanged | "Set the byline to “…”", "Clear the notes" |
| `text.setAltText` (new) | `{ text }`. Reads `a11y.description ?? description`, since `description` is sugar and `a11y.description` wins (`openchart-core/dist/index.d.ts:5119-5124`). Setting writes `a11y.description` and removes `description`; an empty text removes both | `OperationRefusedError` "Alt text applies to charts. Tables and maps describe themselves." for a table or map (no `a11y` on their spec types, see Engine work) | "Set the alt text", "Use automatic alt text" |
| `annotation.add` (widened) | draft `kind` adds `'range'` with `x1`/`x2` or `y1`/`y2`; `responsive` left unset | existing anchor refusals (`annotate.ts:25-32`); "Enter both ends of the range." | "Add the note “…”", "Add the range “…”", "Add a line at 5" |
| `annotation.update` (new) | `{ ref, changes }`, with `changes` any of `text`, `label`, `x`, `y`, `x1`, `x2`, `y1`, `y2`, `connector: boolean`, `phone: 'show' \| 'notes'` | `OperationInputError` for a field the note's type lacks ("“changes.x1” applies to ranges."); `OperationRefusedError` for no note with that id, a repeated id, a blank anchor, or a non-numeric anchor on a quantitative axis, reusing `anchorOf` | "Edit the note “…”", "Move the note “…”" when only anchors changed, "Show the note “…” on phones" |
| `tooltip.set` (new) | `{ fields: { field, title?, format? }[] }`, in the order the author lists them; each becomes an `EncodingChannel` with `type` from `fieldChannel`, since `type` is required (`index.d.ts:3692`); an empty list removes `encoding.tooltip` | "There is no column “…”."; "“…” is listed twice."; charts only | "Show Year and Rate in tooltips", "Use the default tooltip" |
| `canvas.edit` (phase 4) | the append accepts `range` and `refline` | a range with no anchors: "A range needs a start and an end." | "Add the range “…”", "Add a line at 5" |

`connector: false` writes `false`; `true` deletes the key (the default is a straight connector, `index.d.ts:4204-4217`), except that an authored object or `'curve'` connector is left alone when it is already on. `phone: 'show'` writes `responsive: false`; `'notes'` deletes the key, so the engine may move the note into the numbered list below a narrow chart (`ResponsiveConfig.autoThin`, `index.d.ts:4706-4714`). Below 400px the engine keeps one eligible note inline (`compactAnnotationLimit`, default 1, `:4702-4703`). `phone: 'hide'` arrives with its engine item. The source link operation is defined in phase 5 against the field RFC 21 adds.

Evaluation cases go in `src/core/evaluation/cases/`: alt text round trip, a range add, a tooltip set.

### Engine work

What 9.2.2 already gives, by installed type:
- Edit mode: `interaction: 'edit'` with selection, drags, nudges, delete and inline text editing (`InteractionMode`, `openchart-vanilla/dist/mount-types-4oslcIi9.d.ts:266-275`), `onSelect`/`onDeselect` (`ChartEventHandlers`, `openchart-core/dist/index.d.ts:6781-6784`), and `ChartInstance.select`, `deselect`, `getSelectedElement` (`mount-types:350-355`). `select` is "a silent no-op if element not found" (`:352-353`).
- A double-click on empty plot area in edit mode opens the engine's text box and emits an `add` at `/annotations/-` with anchors inverted through `ChartLayout.xInvert`/`yInvert` (`ScaleInvert`, `index.d.ts:1807-1820`, `:1964-1967`). The existing test drives it (`annotate-operations.browser.test.tsx:81-121`).
- Phone notes: auto-thinning demotes notes that do not fit to numbered markers with text below the chart (`ResolvedAnnotation.footnoteIndex`, `index.d.ts:1287-1292`; `ResolvedChrome.footnotes`, `:620-621`); `responsive: false` pins a note (`:4145-4146`). An exhausted note band is reported as `layout.note-capacity` by `diagnoseChart`.
- Dropped notes: a note whose anchor falls outside the scale domain is left out of `layout.annotations`, and the rest keep `specIndex` (`index.d.ts:1229-1240`).
- Alt text: `A11yConfig.description` and top-level `description` on charts (`index.d.ts:5047-5054`, `:5119-5126`), and `generateAltText(spec, data)` for the placeholder (`:8057`).
- Tooltips: `encoding.tooltip?: EncodingChannel | EncodingChannel[]` (`index.d.ts:3906`), each with `title` and `format`.
- Connectors: `TextAnnotation.connector` and `ConnectorConfig` (`index.d.ts:4109-4117`, `:4217`).

What must land in OpenChart. The editor draws nothing over the chart for any of these.

| Need | Status | Used in |
| --- | --- | --- |
| Placement tools in edit mode: the host arms Text, Range or Line (for example `ChartInstance.setPlacementTool(kind \| null)`); the engine takes the click or drag, draws the range preview, opens its text box and emits one `add` at `/annotations/-` through `onEdit`, with band and temporal anchors resolved; Escape disarms. Required: keyboard placement (arrow to a data point or position, Enter to place) and touch (tap, and drag for Range), so the typed form can go | New item for RFC 21, Must | Phase 4 |
| Per-note "hide on phones" (today a note is pinned or thinned, never hidden alone) | New item, Must (a product-plan Must) | `phone: 'hide'` |
| A link on the source line | Exists in RFC 21 ("A link on the source line") | Phase 5 |
| Selection with reader interactions on and no remount | Exists in RFC 21 (first row) | Not required. Until it lands, Annotate shows no hover values and the chart remounts when entering and leaving the tab |
| Numeric temporal anchors from edits | OpenChart issue 141, already open (`edit.ts:82`) | The ISO workaround stays, now also for `x1`/`x2` |
| `a11y.description` on `TableSpec` and `GeoMapSpec` (neither has it: `index.d.ts:5396`, `:6081`) | New item | Alt text for tables and maps |
| A diagnostic naming notes dropped for an out-of-domain anchor (`diagnoseChart` has no annotation codes) | New item, Should | Replaces `unplacedAnnotationIds` |
| A tooltip title slot (the engine picks the title itself) | New item, Should | "Tooltip title" control |
| Italic and links in note and chrome text (only `**bold**` is parsed, `index.d.ts:4158-4165`) | New item, Should | Product Should list |

### Interface

DESIGN.md rules that apply: labels are the Writing section's words ("Title", "Description", "Notes", "Source", "Byline", "Alt text"); field rows with a 96px label column and stacked long controls; one primary button ("Proceed" stays); selection in ink before accent, with the selected list row on a `panel` fill and 2px `accent` leading rule; the selection handles on the chart are the engine's.

| Component | States | Board |
| --- | --- | --- |
| `TextSection`: Title, Description, Notes, Source name (renamed from Source), Byline with "Shown in the footer when filled in.", Alt text with the generated text as placeholder and "Left empty, the generated description shown here is used." | default, editing; Alt text hidden for tables and maps | `Annotate.dc.html` |
| Source link field | hidden until phase 5, never shown disabled (RFC 21's rule that a control does not appear half-working) | `AnnotateVariants.dc.html` (phase 5 screen, gated on RFC 21's source link) |
| `AnnotationsSection` list: one row per note with its text (`annotationLabel`, `annotations.ts:22-24`), type and Remove. Pressing a row dispatches `partSelected` itself and then calls `select` to mirror it on the chart, so an undrawn note can still be selected and edited | empty, rows, selected row | `Annotate.dc.html` |
| Row status "Not on the chart" for an id in `unplaced` | | `AnnotatePhone.dc.html` |
| Add, phases 2 and 3: the hint "Double-click the chart where the note goes." and a secondary "Add with values" disclosure holding the typed form for Text, Range and Line | | `Annotate.dc.html` |
| Add, phase 4: Text, Range and Line as a segmented control with "Press one, then click the chart where it goes. For a range, drag across the years."; the typed disclosure stays until the engine item's keyboard and touch placement ship | armed, disarmed; Range and Line disabled with the reason for charts without continuous axes | `AnnotateVariants.dc.html` (phase 4 screens, gated on RFC 21's placement tools) |
| `AnnotationSettings` for the selected note: Text, "Anchored at" number fields with the axis unit, "Draw a connector to the anchor", "Show on phones" with "Off, it may move to a numbered note below a narrow chart. One note stays in place." | text note; range and line notes; inline anchor error | `Annotate.dc.html` (text note); range and line settings: `AnnotateVariants.dc.html` |
| `TooltipsSection`: the chosen columns in list order, each with label and format, and the hint "Hover the chart on Refine to check." | collapsed summary ("Year and Rate"), open | `Annotate.dc.html` (collapsed); open: `AnnotatePhone.dc.html` |
| Canvas toolbar without the switch, and without the year control on Annotate; the desk hint reads "Double-click text to edit. Drag notes to move them." on Annotate and "Click any part of the chart to change it." elsewhere | | `Annotate.dc.html`, `Main.dc.html` (no switch on either) |
| Phone preview with numbered notes below the chart | | `AnnotatePhone.dc.html` |
| Publish line "Alt text is automatic. Write one in Annotate." under Checks, for charts only | | `Publish.dc.html`, `PublishHosted.dc.html` |
| Annotate tab on a phone in the bottom sheet (editor phone layout: out of scope, see README decision 2026-11-30) | | `Phone.dc.html` shows the sheet on Refine; Annotate: `PhoneSheets.dc.html` |

Tooltip controls stay on Annotate, where the product plan and the board put them, although hover is off there until RFC 21's selection mode; the hint sends the author to Refine to check. Canvas selections dispatch `partSelected` through `refFromElement`. Notes open Annotate > Annotations; chrome (title, description, notes, source and byline) opens Annotate > Text. A first pointer selection expands and reveals its section and focuses its input with the value selected. Keyboard and list selection, placement, double-click editing and a second click on the selected part keep their focus.

### Errors

| Failure | Kind | Surface |
| --- | --- | --- |
| A settings field refused (blank or non-numeric anchor) | Expected refusal, `OperationRefusedError` | inline under that field, via `applyInDialog`, as `AnnotationsSection.tsx:33-40` does today |
| A canvas edit refused (stale id, invalid note) | Expected refusal | the notice row, as `canvas.edit` does today |
| A text field or tooltip change refused | Expected refusal | the notice row through `apply` |
| An operation throws anything else | Unexpected failure | the fixed sentence "This change could not be applied. Reload the page and try again." (`src/core/operations/apply.ts:27-29`), logged once in `run-operation.ts:26-30` |
| A note's anchor is outside the data after a data change | Standing condition | the row status "Not on the chart"; no notice, no alert. Computed only when `previewSpec === spec`, so a filtered preview never reports it |
| A note with no unique id is selected on the canvas | Expected refusal | the existing notice (`Canvas.tsx:69-71`) |
| Alt text left empty | Standing condition, not an error | the Publish line; nothing blocks |
| The chart fails to draw after an edit | Unexpected, existing | `RenderErrorNotice` with Undo (`Canvas.tsx:56`) |

## Testing

Browser tests (default), beside the Annotate tab:
- Byline, Notes and Alt text each commit one named undo step, and all fields read back together (extend `AnnotateTab.browser.test.tsx:25`). Alt text: the placeholder equals the generated text; after writing one, the chart's accessible description is the authored text; after clearing it, the generated text returns. A project seeded with top-level `description` shows it in the field.
- Alt text survives a chart-type switch (write it, switch type on Chart type, return: same text), with the tooltip channels on unchanged fields; this depends on RFC 05's `carryOver` rule.
- Opening Annotate turns on direct editing with no switch. Annotate, then Publish, then back to Visualize Refine: pinning an observation works in both Publish's canvas and Refine, so edit mode kept on the remembered tab fails. A year chosen on Refine is cleared on entering Annotate, and the year control is absent there.
- A note placed by double-click is listed and selected; selecting another note on the chart moves the list selection (start with the first one selected, so a stale selection fails).
- The typed "Add with values" form adds a text note, a range and a line by keyboard alone.
- Editing "Anchored at" moves the note and names the undo step; a letter on a numeric axis shows the inline reason and leaves the note where it was.
- Phone: with two notes and "Show on phones" off for both, the Phone preset (320px) shows one in place and one as numbered note 1 below the chart; with it on for the second, both stay in place.
- Filtering out a note's category in Data marks it "Not on the chart"; its row can still be selected and its anchor edited; undoing the filter clears the status.
- Tooltips: choose Year and Rate with a label on Annotate, open Refine, hover a mark: exactly those rows in that order. Publish's published-data sentence counts the columns.
- Phase 4: Range by drag, Line by click, Text by single click, each with its undo label; Range and Line disabled with the reason on a pie.

Node tests in `src/core/operations/`: every refusal in the operations table; `annotation.add` no longer writing `responsive`; `text.setAltText` replacing a top-level `description`; `tooltip.set` deriving `type`; the connector toggle keeping a `'curve'` connector; `canvas.edit` accepting range and refline appends with ISO `x1`/`x2` on a temporal axis, and refusing a range with no anchors (the near miss); `unplacedAnnotationIds` for a plain and a faceted layout.

Existing tests that change:
- `src/editor/state/state-ui.test.ts:29` and `:201`, and `state.test.ts:19`: `editing` and `editingSet` go.
- `src/editor/canvas.browser.test.tsx:146`: the year-clearing case moves to entering Annotate.
- `src/steps/data/authoring.browser.test.tsx:143-163`: turns the switch on to edit the title; it opens Annotate instead.
- `annotate-operations.browser.test.tsx:11-16` (`enableCanvasEditing`), `:18-38` (typed add, now inside the disclosure) and `:40` (the "subtitle" label becomes "description").
- `AnnotateTab.browser.test.tsx:15-23` (`addCallout`) and `:65-81` (typed add and remove, now inside the disclosure), and `:39` (Source becomes Source name).
- `annotations.test.ts` for the dropped `responsive: false`.

Playwright: none. Every case above runs in Vitest browser mode; chart phone-width cases use the canvas's Phone preview, not a phone viewport. No WebKit touch case: the editor targets laptop screens (README decision 2026-11-30).

## Phases

0. **Scaffold** (one commit before the phase 2 lanes): `registry.ts` entries for `annotation-update.ts` and `tooltip.ts` with stub arrays; `selectedPart`, `unplaced` and their actions in `editor/state/`; the mount contract types on `PreviewHandle` and the `Preview` props.
1. **Text fields.** An author writes the byline and alt text, sees the generated alt text, and Publish says when it is automatic. Touches `core/operations/annotate.ts`, `core/chart-ref.ts`, `TextSection.tsx`, `ChecksSection.tsx`, `PublishStep.tsx`.
2. **Direct editing on Annotate.** The switch is gone; on Annotate the author double-clicks to place a note or uses "Add with values", selects notes on the chart or in the list, edits text, anchors, connector and "Show on phones", and sees "Not on the chart". Lanes: core (`annotation-update.ts`, `annotation-placement.ts`, the draft change in `annotate.ts`); editor (`state/`, `selectors.ts`, `Preview.tsx` or `src/mount/`, `Canvas.tsx`, `CanvasToolbar.tsx`); steps (`AnnotationsSection.tsx`, `AnnotationSettings.tsx`).
3. **Tooltips.** The author chooses tooltip columns, labels and formats. Touches `core/operations/tooltip.ts`, `TooltipsSection.tsx`, `AnnotateTab.tsx`. Disjoint from phase 2 after the scaffold, so it runs beside it.
4. **Placement tools** (after RFC 21's placement item). Text, Range and Line buttons. The typed disclosure is removed only once that item's keyboard and touch placement ship. Touches `core/edit.ts`, `core/operations/annotate.ts`, `Preview.tsx` or `src/mount/`, `AnnotationsSection.tsx`.
5. **Source link and hide on phones** (after their RFC 21 items). The field appears with its operation; `phone: 'hide'` joins `annotation.update`.

## Alternatives considered

- Placing notes from the editor with `ChartLayout.xInvert`/`yInvert` and the exported `createTextEditOverlay`. Rejected: the editor would own pointer handling on the chart and draw the range drag preview, which RFC 21 rules out, and band and log inversion would be reimplemented outside the engine.
- Hiding a note on phones with an `overrides.compact.annotations` list. It is valid spec, but that list replaces the base list (`annotation-ids.ts:63-66`), so every later edit to a note would have to be copied into it.
- Separate `annotation.setPhone` and `annotation.setConnector` operations. Folded into `annotation.update` so the assistant and API have one call per note; labels still name the change.
- Tooltip controls on Refine, where the reader is mounted. Rejected for v1 because the product plan and the board put them on Annotate; the hint covers the gap until RFC 21's selection mode keeps hover on in edit mode.
- Keeping the switch until RFC 21's selection mode. The boards have already dropped it, and tying edit mode to the route costs only a remount on tab change.

## Risks

- Auto-thinning decides which notes become numbered notes, and one eligible note always stays inline below 400px, so "Show on phones" off means "may move". The help text says so.
- Edit mode for a whole tab may catch stray drags. The engine's drag threshold and one undo step per move are the mitigation; the browser tests check a click selects without moving.
- `unplacedAnnotationIds` also counts a note hidden by an authored `responsive: { autoThin: false }`. OpenStudio never writes that, and the engine diagnostic replaces this check when it lands.
- Design checks run at the current preview width only, so `layout.note-capacity` shows on Publish only if the author last previewed at phone width.
- If RFC 05's `carryOver` does not take on the alt text and tooltip rules, a type switch silently drops them; the browser case above catches it.

## Open decisions

Decided 2026-11-29, under the user's direction to take the conventional default where one exists: all three recommendations stand. For 2, phase 2 ships "Show on phones" and "may move to notes", and Hide follows in phase 5 when the engine item lands; holding phase 2 for one control would delay every other annotation Must.

1. **Preview year on entering Annotate.** Recommended: clear it, as the switch does today (`canvasReducers.ts:15-21`), and hide the year control there. The alternative keeps the year and leaves the chart read-only with a hint.
2. **Deferring "hide on phones".** It is a product-plan Must, and 9.2.2 cannot express it. Recommended: ship "Show on phones" and "may move to notes" in phase 2 and add Hide in phase 5 when the engine item lands, rather than holding phase 2. This deferral needs the user's OK.
3. **Tooltip title column.** Recommended: leave it out of v1 and let the engine's choice stand until OpenChart has a title slot.
