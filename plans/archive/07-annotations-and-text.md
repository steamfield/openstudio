# 07. Annotate: text, annotations and tooltips

> **Status:** DONE (2026-11-30): shipped with 06 through `plans/archive/sprint-refine-annotate.md`, phases tagged `ra-phase-1` to `ra-phase-10` and `ra-final`, merged to main. Editor phone layouts were dropped (laptop-only editor, README decision 2026-11-30). Follow-ups are in the sprint Log and the README's next-action column
> **Technical RFC:** [technical/07-annotations-and-text.md](technical/07-annotations-and-text.md) (reviewed 2026-11-29)
> **Execution plan:** not written yet; write it from the RFC under `ce:deliver` when work starts
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 1 (core editor, no server)
> **Depends on:** 01, 02 (Annotate tab, selection), 21 (source link)
> **Size:** M
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Annotate` (Annotate); `Publish` (Publish, browser only); `AnnotatePhone` (Annotate, phone preview with a note moved below); `AnnotateVariants` (Annotate, placing notes and range and line settings); `PhoneSheets` (Chart type, Annotate and Publish on a phone).

## TL;DR

Let authors annotate by pointing at the chart instead of typing coordinates into a form. Add the text fields every published chart carries (description, notes, source link, byline, alt text), range highlights, and tooltip settings. OpenChart already supports all of these in its spec; the editor exposes about a third.

## Problem

### Who

An author who has a chart and needs it to say something: a headline, a note on the one point that matters, a shaded recession, a source line with a link.

### What

Authors place an annotation by typing an X value and a Y value into text boxes, then guess again when it lands in the wrong spot. Several fields a published chart needs do not exist in the editor.

### Evidence

| Gap | Where |
| --- | --- |
| A new annotation is created from a form: type, axis, "X anchor", "Y anchor", text | `src/ChartControls.tsx:477-586` |
| Dragging and inline text editing exist, but only after pressing "Edit chart elements" below the canvas, which also turns off value inspection | `src/Workbench.tsx:621-644`, `src/Preview.tsx:139-148` |
| Only text callouts and reference lines can be created. OpenChart's `Annotation` type also includes `RangeAnnotation` | `src/ChartControls.tsx:520-523` |
| Text fields offered: Headline, Context & units, Source, Methodology. OpenChart's `Chrome` also has `byline`, `eyebrow` and `brand` | `src/Inspector.tsx:130-159` |
| No alt text field. OpenChart generates alt text and accepts an author's `a11y.description` | no control |
| No tooltip settings. Charts accept a `tooltip` encoding with one or more fields | no control |
| New annotations are created with `responsive: false`, so they do not adapt on phones | `src/ChartControls.tsx:564`, `:572` |

Datawrapper's Annotate tab holds title, description, notes, source name and link, byline and alt description, then text annotations, range highlights and lines, then tooltip customization. Its text annotations move below the chart as a numbered key on small screens.

### Why now

Annotation is where an editorial chart differs from a spreadsheet chart. It is also the part of the editor where "exceed them in UX quality" is most achievable, because OpenChart already has drag previews, connector editing and inline text overlays that the current UI hides behind a mode.

## Solution

### Jobs to be done

When I know the point my chart makes, I want to mark it directly on the chart, so readers see it without working it out.

- **Functional:** Click, type, drag.
- **Emotional:** The chart now says what I mean.

### Core experience

The Annotate tab has three sections.

Text holds Title, Description, Notes, Source name, Source link, Byline and Alt text. Title and description can also be edited by clicking them on the chart. Alt text shows the automatically generated description as placeholder text, so the author sees what a screen reader would get and can replace it.

Annotations has three buttons: Text, Range, Line. Pressing Text and clicking the chart drops a text box at that point, anchored to the data values under the cursor, with the cursor in it. Pressing Range and dragging across the plot shades that span. Pressing Line and clicking sets a reference line at that value. Every annotation then appears in a list in the panel, where selecting one shows its settings: text, connector line, anchor values as editable numbers, and "show on phone".

Tooltips lets the author choose which columns appear when a reader hovers, their labels and formats, and which column is the tooltip's title.

Selection works as RFC 02 defines it. Clicking an annotation or label on any Visualize tab selects it and brings up its settings here, and a selected annotation can be dragged or have its text edited in place. Hovering shows values as a reader would see them.

#### Entry point

The Annotate tab in Visualize holds the text fields and the annotation list. New annotations start from its three buttons. An existing annotation can be selected on the canvas from any tab.

#### Happy path

1. The author opens Annotate and writes the title on the chart itself.
2. They press Text, click near the 2020 dip, and type "Lockdowns begin".
3. They drag the label up and to the right. A connector line follows.
4. They press Range and drag from March 2020 to June 2021. They type "Recession" in the range's label.
5. They switch the canvas to phone width. The text annotation has moved below the chart as note 1, with a "1" marker at the point.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| The annotation's anchor value no longer exists after a data change | The annotation is listed with "Anchor not in data" and hidden on the chart | Re-anchor by dragging, or delete |
| Annotations overlap at phone width | A check in Publish naming the two annotations | Move one, or set it to "hide on phone" |
| Chart type has no continuous axes (pie, table) | Range and Line are disabled with the reason; Text places in chart coordinates | Use Text |
| Alt text left empty | Nothing blocks. The generated text is used, and Publish notes "Alt text is automatic" | Write one |

### What this is not

- Not free drawing, arrows between arbitrary points, or images on the canvas.
- Not HTML or CSS in text fields. Bold, italic and links only.
- Not charts inside tooltips. Datawrapper has them; they are rare and expensive.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | Annotate tab: text fields, then "Add text annotation" where you click on the chart to place, drag to move, and style in the panel; range and line highlights from a form; tooltip template with column placeholders | Click-to-place is quick; mobile fallback as a numbered key is well thought through | Range and line highlights are still form-driven |
| Flourish | Annotations as a settings group, per template; popups configured with column bindings | Works across many templates | Inconsistent between templates |
| Figma | Click to place, drag to move, properties in the inspector | The model authors already know | Not data-anchored |

### User expectations

Authors expect to click where the annotation goes. They expect the list of text fields Datawrapper uses, by those names. OpenStudio can do better than both on ranges and lines by making them direct too, and on phones by showing the fallback live in the phone preview.

## Scope

### Must have (v1)

- [ ] Text fields: title, description, notes, source name, source link, byline, alt text with generated placeholder
- [ ] Click-to-place text annotations anchored to data values, with inline editing and drag
- [ ] Drag-to-create range highlights; click-to-place reference lines
- [ ] Annotation list with selection, settings and delete
- [ ] Direct editing active whenever Annotate is open; the separate edit mode removed
- [ ] Phone behavior per annotation: show, hide, or move below the chart
- [ ] Tooltip fields, labels and formats

### Should have

- [ ] Bold, italic and links in text fields
- [ ] Connector style (straight, curved) and arrowhead
- [ ] Highlight a data point from an annotation (dot marker)
- [ ] Keyboard placement: add at the selected data point from value inspection

### Won't have (this version)

- [ ] Annotations on maps and tables. Maps get callouts in RFC 08.
- [ ] Tooltip templates with free-form markup. Markup in tooltips is an injection risk in published embeds.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Placement | 5 of 5 test users add a text annotation at a named point in under 20 seconds, with no instruction | Moderated test |
| No coordinates typed | The happy path completes with no number typed into an anchor field | e2e test |
| Phone result | Every annotation in the sample charts is legible at 390px, either in place or as a note | Screenshot tests at the widths CI already runs |
| Alt text coverage | 100% of exported and published charts carry alt text, written or generated | Assertion in export and embed output |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| OpenChart's edit mode can stay on for a whole tab without hurting performance or causing accidental drags | Medium | Prototype with the existing `interaction: 'edit'` option on the largest sample |
| Pixel-to-data conversion is available from the chart layout for all Cartesian types | Medium | Check `ChartInstance.layout` scales in the RFC 05 spike |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Accidental drags move labels while the author is just clicking around | Medium | Medium | A drag threshold of a few pixels; every move is one undo step |
| The numbered-key phone fallback needs engine work | Medium | Medium | Ship "show" and "hide on phone" first; add the key when OpenChart supports it |
| Keyboard users cannot place annotations | Medium | High | The Should item above; until then the anchor fields in the panel remain editable |

## Open questions

- [ ] Does "Notes" map to OpenChart's `footer`? The source link is confirmed missing from `Chrome`. It is an engine addition in RFC 21, and the Source link field ships when that lands.
- [ ] Should the temporal "Preview through" slider reset when an annotation is placed, as edit mode does today (`src/Workbench.tsx:627`)?

## Handoff

### For technical planning

**Problem:** annotations by typed coordinates, behind a mode; missing text fields.
**Goal:** direct, data-anchored annotation and the full set of chart text fields.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** placement, no coordinates typed, phone result, alt text coverage (targets in the table above).

Where to start:

1. Add the missing text fields to the Annotate tab. This is a small change to the field list at `src/Inspector.tsx:130-159`, writing `chrome.byline` and `a11y.description`.
2. Tie `editing` in `src/Workbench.tsx:74` to the active tab instead of the toggle. `Preview` already remounts the chart with `interaction: 'edit'` and routes changes through `applyElementEdit` in `src/edit.ts`.
3. Implement click-to-place: convert the click position to data values using the mounted chart's layout, then append an annotation as `AnnotationControls` does at `src/ChartControls.tsx:556-574`, with `responsive` left on.
4. Add `RangeAnnotation` creation by drag. OpenChart exports `createAnnotationEditContext`, `previewAnnotationMove` and `createTextEditOverlay` for the interaction layer.
5. Tooltip settings write the `tooltip` encoding channel.

Technical constraints: Annotations stay inside OpenChart's annotation model, so exports and embeds render them without the editor.

Dependencies: none new.

### For design (ce:design)

Experience qualities: obvious, fast.
Reference products: Datawrapper for click-to-place and the phone fallback, Figma for select-then-edit.
Key interactions: tool button then click, inline text editing, the annotation list, the phone preview of notes.
