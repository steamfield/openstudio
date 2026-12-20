# 02. Editor workflow and information architecture

> **Status:** DONE (2026-11-28), merged to main in 0b86e9d. Sprint record in `plans/archive/sprint-editor-shell.md`. The library route landed with 03. Left open: click-to-select, which waits for 21
> **Technical RFC:** none; the technical design is in the execution plan
> **Execution plan:** [sprint-editor-shell.md](sprint-editor-shell.md) (done)
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 0 (foundation)
> **Depends on:** 01 (design system), 21 (selection mode in OpenChart). Mocks for this RFC are built with the design system.
> **Size:** L (mocks, then a restructure of `src/Workbench.tsx` and `src/Inspector.tsx`)
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Library` (Library); `NewChart` (New chart, no data yet); `Data` (Data, column menu open); `DataError` (Data, paste not read); `NoData` (Visualize before any data); `ChartType` (Chart type, suggestions in a row); `ChartTypeTags` (Chart type, suggestions as tags); `Main` (Refine); `Selected` (Refine, axis selected on the chart); `Annotate` (Annotate); `Layout` (Layout); `Publish` (Publish, browser only); `RenderError` (Chart could not be drawn); `StorageFull` (Browser storage full); `Phone` (Visualize on a phone); `DocMenu` (Document menu).

## TL;DR

Give the editor a path: Data, Visualize, Publish, with Visualize split into Chart type, Refine, Annotate and Layout. Those are Datawrapper's words on purpose. Remove the sample rail and the footer, move chart type selection from a collapsed section at the bottom of the inspector to the first tab, and produce mocks of every screen before restructuring the code.

## Problem

### Who

A first-time author who arrives with a spreadsheet and a deadline, and a returning author who wants to change one thing on an existing chart.

### What

Authors cannot tell what to do first or where a setting lives, so they explore instead of producing a chart. The interface opens on someone else's finished chart and never states an order of work.

### Evidence

| Observation | Where |
| --- | --- |
| The first screen is a finished sample chart. Bringing your own data starts behind an "Import data" button that opens a modal | `src/Workbench.tsx:397-405`, `:742-829` |
| A 216px rail is permanently given to eight sample documents that an author uses once, if ever | `src/Workbench.tsx:430`, `src/studio.css:168` |
| After a CSV import the document becomes a table titled "What does your data show?" and focus jumps to a Suggest tab that asks for a question type and field roles | `src/Workbench.tsx:247-273` |
| Chart type is chosen in a collapsed "Change composition" section rendered after every other chart control | `src/Inspector.tsx:196`, `src/ChartControls.tsx:42` |
| The inspector's Design tab is one scroll: four text areas, then five accordions, then a motion select and a watermark checkbox | `src/Inspector.tsx:118-216` |
| Export is a format select and a button in the header. Saving the project and viewing JSON are 10px links in the footer | `src/Workbench.tsx:406-426`, `:667-730` |
| Direct editing on the chart is a mode toggled by a button below the canvas, separate from inspecting values | `src/Workbench.tsx:621-644` |
| There is no publish step, and no place where one would go | whole app |

### Why now

RFCs 04 to 11 each add a surface: a data grid, a chart gallery, color controls, annotation tools, themes, publishing. Without an agreed frame, each lands wherever there is room and the inspector becomes one long accordion, which is the failure Flourish users complain about.

## Solution

### Jobs to be done

When I have data and a point to make, I want the tool to walk me from data to a published chart in an obvious order, so I can finish without reading documentation.

- **Functional:** Paste, pick a type, adjust, annotate, publish.
- **Emotional:** I always know where I am and what is left.

### Core experience

The editor has three steps in the top bar. They are tabs, not gates: any step is reachable at any time, and the URL records the current one.

| Step | Contains | Detailed in |
| --- | --- | --- |
| Data | Source (paste, upload, link, sample), the grid, column types, reshape and prepare | RFC 04 |
| Visualize: Chart type | Thumbnail gallery; types the data cannot support are dimmed with the reason; suggestions from `recommendCompositions` appear as a first row | RFC 05 |
| Visualize: Refine | Axes, colors, labels, sorting, number formats | RFC 06 |
| Visualize: Annotate | Title, description, notes, source, byline, alt text; text, range and line annotations; tooltips | RFC 07 |
| Visualize: Layout | Theme, size, footer elements, locale | RFC 10 |
| Publish | Design checks, export, embed | RFC 11, 13 |

The screen has two regions in Visualize and Publish: the canvas on a gray desk, and a 320px inspector on the right. In Data, the grid takes the full width and the chart preview collapses to a thumbnail the author can expand.

Things that move:

- The sample rail is deleted. Samples become "Try a sample" on the new-chart screen and in the Data step.
- The Suggest tab is deleted. Its recommendations become the first row of the chart type gallery.
- The Review tab is deleted. Diagnostics become a "Checks" count beside the Publish step and a list at the top of that step.
- The footer is deleted. Download project, import project, view JSON, duplicate and delete go into a document menu attached to the title in the top bar. The title is editable in place.
- The "Edit chart elements" mode is deleted. Selection, described below, replaces it.
- Save state ("Saved", "Saving", "Not saved: storage full") sits beside the title.

#### Selection

Clicking any element of the chart selects it, on every Visualize tab: a series, an axis, the legend, an annotation, the title, a table column. The inspector switches to the tab and section that controls the selected element, so clicking the y axis opens Refine at Axes. Hovering still shows values as a reader would see them. Only a selected annotation or label can be dragged, which keeps a stray click from moving anything. The assistant (RFC 19) reads the same selection as context.

Neither Datawrapper nor Flourish lets an author click an axis to reach its settings, so this is the clearest place the editor can be better than both. It depends on a selection mode in OpenChart (RFC 21).

#### Entry point

The library (RFC 03) with a "New chart" button. New chart opens the Data step with an empty state: a paste box, a file drop target and a list of samples. Until RFC 03 lands, the app opens on the author's current draft, or on the new-chart screen if there is none. The public demo opens on a finished sample chart in Visualize, so a first-time visitor sees a real chart before an empty paste box.

#### Happy path

1. The author pastes rows from a spreadsheet into the Data step.
2. The grid shows the parsed data with detected column types. The author corrects one type and presses "Proceed".
3. Chart type opens with three suggestions above the full gallery. The author picks a line chart and the canvas renders it.
4. In Refine, the author sets colors and the number format.
5. In Annotate, the author writes the title, sets the source and drags one text annotation onto the chart.
6. In Publish, two checks are listed. The author fixes one, then exports a PNG or copies an embed.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| Pasted text cannot be parsed | The Data step keeps the pasted text and marks the first bad row and column | Edit in place or paste again |
| Chosen chart type does not fit the data | The tile is dimmed; hovering explains what the type needs ("needs one numeric column") | Pick another type or go back to Data |
| Chart fails to render | The canvas shows the error and a "Restore last working version" button | Undo |
| Browser storage is full | Save state turns red with "Not saved" and a "Download project" button | Download, then free space |

### What this is not

- Not a wizard. No step is locked.
- Not a redesign of the document model. `StudioProject` and the undo history in `src/document.ts` stay as they are.
- Not the contents of each tab. Those are RFCs 04 to 11.
- Not a mobile-first editor. The phone layout keeps today's sheet pattern with the same step names.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | Four numbered steps (Upload Data, Check & Describe, Visualize, Publish & Embed). Visualize has Chart type, Refine, Annotate, Layout. Controls on the left, preview on the right | New users finish a chart on the first visit; the vocabulary is widely taught in newsrooms | Upload and Check are separate screens for what is one task |
| Flourish | Pick a template first, then two tabs (Preview, Data) with a settings accordion and an "Export & publish" button | Fast for people who know the template they want | Template first means choosing a chart before seeing your data in it; settings are a long list |
| Google Sheets charts | Chart editor sidebar with Setup and Customize | Familiar to everyone | No annotation or publishing model |

### User expectations

Authors switching from Datawrapper expect the four Visualize tab names and a final publish step. Meeting that is free. The one deliberate break is merging Upload and Check & Describe into a single Data step, because the grid and the import controls belong on one screen.

## Scope

### Must have (v1)

- [x] Mocks of: library, new chart, Data, each Visualize tab, Publish, the phone layout, and the four error states (on the canvas; the unfit chart type is the dimmed tile in `ChartType`)
- [x] Top bar with step tabs, editable title, save state and document menu (duplicate and delete wait for 03)
- [ ] Hash routes for library and each step, so reload and the back button work on static hosting (every step and Visualize tab has a route; the library route waits for 03)
- [x] "Proceed" and "Back" buttons at the foot of each step for authors who want to be led
- [ ] Selection: clicking any chart element selects it and opens its controls (deferred to 21)
- [x] Chart type as the first Visualize tab, with existing compositions as tiles
- [x] Existing controls redistributed into Refine, Annotate and Layout with no loss of function
- [x] Sample rail, footer, Suggest tab, Review tab and edit-mode toggle removed
- [x] Canvas toolbar: width presets, undo, redo, replay

### Should have

- [ ] Drag handle on the canvas edge for a custom width
- [ ] Keyboard shortcuts for step switching, listed in a help popover

### Won't have (this version)

- [ ] Command palette. Useful later; the gallery and tabs have to work first.
- [ ] Onboarding tour. The empty state should make it unnecessary.
- [ ] Resizable or collapsible panels. Fixed widths keep the mocks and the tests simple; revisit on feedback.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Time to first own-data chart | Under 2 minutes for 4 of 5 first-time users, unassisted | Moderated test with a provided CSV |
| Chart type discoverability | 5 of 5 users change chart type without help | Same test |
| Reachability | Every action that exists today is reachable in 2 clicks from its step | Checklist against the current feature list in `docs/authoring.md` |
| Reload | Reloading returns to the same chart and step | e2e test |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| Datawrapper's vocabulary helps more than it constrains | High | It is the most widely taught chart tool in newsrooms; confirm with 3 users who use it today |
| Folding Suggest into the gallery keeps its value | Medium | Mock both placements; test which one people notice |
| Select-then-drag will not cause accidental edits, and OpenChart can offer selection without remounting the chart | Medium | Prototype the selection mode in OpenChart (RFC 21) before removing the toggle |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| The restructure breaks the 20 e2e tests, which navigate by today's labels | High | Medium | Rewrite navigation helpers first, keep control labels stable, land the shell before moving controls |
| `src/Workbench.tsx` holds about 25 pieces of state in one component; splitting it introduces regressions in draft saving | Medium | High | Move state into one reducer with the existing tests in `src/__tests__/` as the safety net; change behavior in separate commits from moving code |
| Temporal preview ("Preview through 2023") has no home in the new frame | Medium | Low | Keep it as a canvas toolbar control in v1; revisit with RFC 17 playback |

## Open questions

- [ ] Inspector on the right (Figma, Flourish, today) or controls on the left (Datawrapper)? Recommendation: right. It matches the current layout and the mocks can test the other.

## Handoff

### For technical planning

The current app is a prototype (decided 2026-11-27). Build the new shell fresh on the design system and the operations package (RFC 20) instead of splitting `src/Workbench.tsx`. Read the old file for behavior to preserve, and treat any step below that restructures it as a list of what the new shell has to cover. The domain modules and their tests carry over unchanged.

**Problem:** no order of work, chart type hidden, actions scattered across header, footer and tabs.
**Goal:** a three-step editor with stable routes where every existing control has an obvious home.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** time to first own-data chart, chart type discoverability, reachability, reload (targets in the table above).

Where to start:

1. Build the mocks as a second artifact using RFC 01's system. Settle the open questions on the mocks. The canvas exists at https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z and holds every screen this RFC lists: library, new chart, Data, the four Visualize tabs, Publish, the phone layout, the open pickers and the four error states. Both suggestion placements are mocked (`ChartType`, `ChartTypeTags`). Not mocked: the left-hand controls variant, the assistant panel, the repeated-categories notice from RFC 05, and the numbered-key phone fallback for annotations from RFC 07. The design system it is built on is https://claude.ai/artifact/JALGhkALph8ja4FSh4xVHr, and the rules are in `DESIGN.md`.
2. Add hash routing. The app is served from a nested static path with `base: './'` (`vite.config.ts`), so path routing would need server rewrites that GitHub Pages does not offer.
3. Split `src/Workbench.tsx` (934 lines) into a shell, a `DataStep`, a `VisualizeStep` and a `PublishStep`. Move its `useState` calls into one editor reducer provided by context. `src/AuthoringDrafts.tsx` already shows the context pattern.
4. Replace the `InspectorTab` union in `src/Inspector.tsx` with the four Visualize tabs. `CompositionControl` (`src/ChartControls.tsx:23`) becomes the gallery's apply path; `RecommendationInspector` feeds the suggested row; `ReviewInspector` becomes the checks list in Publish.
5. Keep `Preview` (`src/Preview.tsx`) mounted across steps so the chart instance and its export handle survive tab changes, as the hidden-but-mounted pattern at `src/Workbench.tsx:570-573` does today.

Technical constraints: The chart preview stays mounted across step changes; routes are hash-based because the Pages build is served from a subpath.

Dependencies: a small router with hash support.

### For design (ce:design)

Experience qualities: guided, obvious.
Reference products: Datawrapper for the step model and names, Figma for the docked inspector.
Key interactions: step switching, picking a chart type, the save state indicator, the document menu.
