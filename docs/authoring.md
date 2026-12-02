# Authoring in OpenStudio

OpenStudio is a client-side editor built on the public [OpenChart](https://github.com/tryopendata/openchart) packages. The [GitHub Pages demo](https://tryopendata.github.io/openstudio/) runs the same application as a local build. All authoring, preparation, preview, validation and export work happens in the browser.

## The editor

Open a chart from the library at `#/`. The editor's top bar shows the chart title, which opens the **document menu**, and the save state. The three steps each have a route under `#/chart/<id>`, so reloading opens the same chart and step.

| Step | Route | What it holds |
| --- | --- | --- |
| Data | `#/chart/<id>/data` | The grid, the **Recipe** (filter and summarize) and **Samples**, with **Import data** in the toolbar |
| Visualize | `#/chart/<id>/visualize/<tab>` | The canvas and inspector tabs **Chart type**, **Refine**, **Annotate** and **Layout** |
| Publish | `#/chart/<id>/publish` | **Checks** and **Export** |

Older step links such as `#/data` open the most recently edited readable chart. An unknown route opens the library. The `#/specimen` page shows interface components in their various states.

Use the document menu to rename, duplicate, download or delete the chart, view its JSON, or go back to the library. The canvas toolbar has **Preview width** (Phone, Tablet, Desktop, or a width in pixels), **Undo** and **Redo**, **Preview through year** when the chart spans several years, and **Edit chart elements**. Below the `lg` breakpoint (1024px) the inspector becomes a bottom sheet: a handle row under the canvas shows the current tab, and pressing it opens the tab's controls. The sheet collapses on Escape and keeps unfinished choices while collapsed.

## Start with data

Choose one of eight sample documents, paste CSV/TSV, open a local file, or import a supported chart, table or map JSON document. Opening a sample creates a chart in the library. Each example describes its source and methodology.

Plain document and delimited imports accept at most 5 MB, including normalized row expansion, and 20,000 rows. Studio project backups accept 20 MB to accommodate the source plus prepared document. Headers must be unique and nonempty, and row lengths must match. Quoted delimiters, escaped quotes and newlines work; malformed quoting is rejected before parsing. Leading-zero identifiers remain text. Dates require valid ISO calendar dates or timezone-qualified timestamps.

CSV/TSV rows receive unique persistent keys. Explicit type corrections are saved in field metadata; internal identity fields remain out of ordinary data controls. Blank cells remain missing observations. Edit source values or field types in the grid with **Data view** set to **Source data**. Preparation and the visualization are recomputed from those source rows. **Download** saves either the source rows or the rows the visualization plots after any preparation (**Prepared data**), as CSV or JSON.

## Prepare and replace

Preparation filters exact values first, then applies an explicitly selected grouped sum, mean, minimum, maximum or row count. Numeric summaries exclude missing and nonnumeric observations; groups with no measurements remain missing. Count includes every row and receives separate row-count metadata, without inherited currency or percentage formatting.

The source stays intact. **Prepared data** shows the rows passed to the visualization document. **Restore all source rows** removes the Studio preparation recipe. Each applied preparation is one undoable edit.

**Import data**, with **Import action** set to **Replace data · keep this design**, maps every existing field to a different replacement column. It retains the headline, appearance and preparation. Replacement observations receive new imported identities when an internal identity field is used. Undo restores the preceding source and design together.

Repeated category/series observations require an explicit filter or summary before composition. Source replacement, source edits, regrouping and changes to the plotted grouping cannot silently collapse observations into an implicit total. Change to a table when you want to expose every source row before choosing a new summary. An explicitly authored chart imported through JSON can retain its existing aggregation semantics.

## Compose and design

| Where | Available controls |
| --- | --- |
| Chart type | Bars, lines, areas, scatterplots, lollipops, intervals/before-and-after, histograms and tables, with explicit field roles |
| Refine: axes | Fields, titles, visibility, numeric formats, zero baselines and category order |
| Refine: series | Field mapping, individual colors, label density, facets and area stacking |
| Annotate | Title, description, source and notes; anchored text callouts and reference lines; direct text editing and label/annotation dragging on the canvas |
| Layout | Motion (fluid, subtle, standard and off) and the OpenChart attribution in the footer |
| Refine: tables | Column order, headings, formats, priorities, inline bars, heatmaps, change chips, search, pagination and phone layouts |
| Refine: maps | Data and feature join fields, color measure/format/palette, zoom, and duplicate/missing/unmatched key feedback |

Choosing another type on the **Chart type** tab retains data, headline and source while resetting composition-specific axes, labels and annotations. Undo restores them. Lines use dates or ordered categories along X. Lollipops require a numeric X field and a category Y field. Interval authoring uses numeric X/start and endpoint fields with a category Y field; supplied bounds are used as supplied and are not calculated confidence intervals.

When an imported spec falls outside the available chart types, Chart type and Refine show the **Custom chart** notice.

> This chart was made outside the chart types here. It draws as it is, and the Annotate and Layout settings work. Choose a type to get its settings.

Chart-to-chart composition and the suggestions under **What do you want to show?** retain authored transform pipelines. Field selectors use those pipelines' output fields, so a calculated or aggregated measure remains available. Summarizing an authored pipeline requires changing to its source table first. Converting to a table exposes source rows; it does not invent another aggregation. For a chart with authored transforms, the prepared-row preview and CSV reflect the rows supplied to the transform pipeline, not necessarily its final plotted marks.

Map joins leave ambiguous observations uncolored and explain the join problem. A duplicate never silently wins. Missing observations remain distinct from measured zeroes. Maps start from a supplied geography or imported map document; the editor does not fetch or infer a new geography from place names.

## Preview and inspect

Canvas width is a target capped by available space. The **Preview width** presets (Phone 320px, Tablet 768px, Desktop 1280px) and the pixel field help check the same document at different widths. Replacing the source clears obsolete pending field choices.

**Replay** in the canvas toolbar runs the chart's entrance animation again, so you can judge the motion without reloading. Below the `lg` breakpoint the inline preview controls (width, **Edit chart elements** and **Preview through year**) move into a **Preview options** popover at the end of the toolbar; Undo, Redo and Replay stay in the row.

The chart supports hover previews, pinning up to two observations, arrow-key navigation, Enter to pin, and Escape to clear. Pinned observations are listed under **Observation details**. Map and table activation pins one observation, cleared when the document changes. Aggregate groups are identified explicitly. A selection without persistent identity does not silently survive a data revision.

Direct chart editing and observation inspection are separate modes. Entering **Edit chart elements** returns a temporal chart to all years before an edit can be committed. **Preview through year** filters only the preview; complete data stays editable and saved. SVG/PNG follow the displayed time window. The Publish CSV takes its rows from the full prepared dataset, and the JSON download retains the full spec. Editing on the Data step retains the composition used for image export.

Suggestions on the Chart type tab use chosen field roles and deterministic rules. **Checks** on the Publish step offer measurable diagnostics and optional, undoable fixes, each shown in **Review the improvement** before it is applied. A patch is guarded against a later document edit. Geometry review covers Cartesian charts; map/table checks and a complete editorial or accessibility audit still require author judgment.

## Save, recover and export

| Output | Preserves |
| --- | --- |
| Document menu → **Download project** | A version 2 `.studio.json` with the source rows and metadata, recipe, chart type, OpenChart spec and published-data policy |
| Document menu → **View JSON** → **Download JSON** | The OpenChart spec and the data it uses |
| Data step → **Download** → **Source data as CSV** or **as JSON** | Complete source rows |
| Publish step → **Download data** | The published columns from all prepared rows, independent of the year preview and table pagination |
| Publish step → **Image**, then **Export image** with SVG, PNG, JPG or WebP | The previewed chart or map, drawn off-screen at the chosen size, scale and background, optionally without title and footer |
| Publish step → **Image**, then **Export image** with PNG or SVG, for a table | The table's first page in the spec's sort, with no reader search or sort, at the preview width at 2x; below 400 px only the priority 1 columns, because OpenStudio composes tables with `mobileLayout` `priority` |

Tables export PNG or SVG; Download data exports CSV. The image holds the table's first page, sorted as the spec sorts it and without any search. Image defaults to Chart size at the preview width and 2x PNG. SVG is vector, so scale applies only to PNG, JPG and WebP. WebP keeps a transparent background; browsers that can't encode it (Safari) show it disabled. Choosing a size with its own width also sets the preview to that width. All supported documents can be downloaded as JSON. The JSON dialog is optional; it reads and writes the same `VizSpec` used by OpenChart library consumers.

By default, the CSV from Publish includes the columns the chart reads. Publish lists the columns and row count, along with any columns held back from the download.

> What leaves with the chart: the Year and Rate columns, 10 rows. The Note column stays in this project.

Every chart edit runs as a named, validated operation. The Undo and Redo controls describe the edit in their tooltip and accessible description, for example “Undo: change chart type to Lines.” History holds up to 100 edits in the current session. While you type, native text-field undo applies. Series colors commit when you leave the picker, so dragging produces one undoable edit.

OpenStudio upgrades version 1 projects as it reads them and leaves the original files intact. Use **Import projects** on the library to import multiple `.studio.json`, `.json` and backup `.zip` files at once (up to 500 files and 100 MB per zip, the same for loose files together, and 20 MB per file); every imported file creates a new chart without overwriting existing ones, and plain OpenChart specs receive a derived chart type. Use **Back up all** on the library to download a dated `.zip` archive of every non-deleted chart, split into `-part-N.zip` files when it would pass 500 charts or 100 MB, (`.studio.json` for readable charts and `.raw.json` for damaged or newer ones). If a stored chart is damaged or uses a newer file format, its library row explains why it could not open and offers **Download raw file** with the original UTF-8 text unchanged.

The library at `#/` stores charts in IndexedDB (`openstudio`) for the current browser profile and origin, with search, thumbnails, rename, duplicate, download and soft delete (**Undo** stays available across reloads and deleted charts purge after 30 days). On the first save, OpenStudio calls `navigator.storage.persist()` to ask the browser not to evict the library, though clearing site data or browser eviction can still remove charts; if IndexedDB cannot open, OpenStudio falls back to in-memory storage and warns that charts are not being kept.

Charts autosave after edits. Hiding the tab starts any pending save, but closing the tab mid-save can still lose the last edit. If saving fails or storage fills up, the editor reports when unsaved edits began and offers **Download project**. One tab owns a chart at a time through Web Locks: opening the same chart in a second tab puts it in read-only mode until you choose **Take over** (which asks the first tab to save its pending edit before releasing) or close the first tab. Open library tabs refresh automatically over `BroadcastChannel` when charts change in another tab.

## Application boundary and limitations

OpenStudio owns its React UI, data imports, projects, chart library, examples, fonts and build tooling. OpenChart owns the public specification, compiler and renderer packages. The application imports only public package exports and does not require the OpenChart repository to build. `StudioProject` is the app's persistence envelope around an OpenChart `VizSpec`.

OpenStudio parses imported datasets locally. The browser can still request external resource URLs in authored specs.

The demo has no accounts, cloud persistence, collaborative editing, hosted share links, publish/revoke service or embed service. Hosting it on GitHub Pages enables the complete browser editor; those server-side workflows are outside its scope. Download artifacts for use in your own publishing workflow.

Controls expose a supported subset of OpenChart. Existing settings can be retained through JSON, but the UI does not author every chart family, layer grammar, transform or annotation option. Linked-view orchestration, uncertainty-band authoring and generalized narrative documents are not implemented. Design checks do not establish statistical correctness or replace testing with readers.

## Source layout and styling

| Folder | Holds |
| --- | --- |
| `apps/web/src/ui` | The interface primitives (button, field, menu, dialog, tabs and the rest), built on React Aria Components and exported from `apps/web/src/ui/index.ts` |
| `apps/web/src/editor` | The shell, top bar, document menu, canvas and its toolbar, the hash routes (`routes.ts`) and the editor state |
| `apps/web/src/steps` | One folder per step: `data`, `visualize` (a folder per tab) and `publish` |
| `apps/web/src/specimen` | The `#/specimen` page |
| `apps/web/src/styles` | `tokens.css`, the single source of design values, and `app.css`, which maps them into the Tailwind v4 theme |
| `packages/core/src` | Project files, recipes, chart composition, operations and evaluations |
| `apps/web/src/library`, `apps/web/src/charts`, `apps/web/src/store` | Library screens, chart sessions and browser persistence |

Styling follows [DESIGN.md](../DESIGN.md): Tailwind utilities in the TSX first, then a rule in `@layer components` in `apps/web/src/styles/app.css` where a utility cannot express it, and a `style` prop only for a value computed at runtime. `apps/web/src/styles/design-rules.test.ts` checks the app and core source against DESIGN.md's checkable rules.

## Add an operation

1. Use `defineOperation` in the matching `packages/core/src/operations/` area module. Give it an `area.verb` name and add it to the area's exported operation list, which feeds the registry. See `layout.setMotion` in `packages/core/src/operations/layout.ts`.
2. Parse the input, then write a label that names the edit in sentence case with no final period. In `run`, return the updated project without mutating the input. Use the supplied context for IDs and time. Throw `OperationInputError` for invalid input and `OperationRefusedError` for an edit the project cannot accept.
3. From an editor control, call `apply({ name, input })` from `useEditor()`. Use `applyInDialog` for a dialog that displays its own error.
4. Use `expectEdit`, `expectBadInput` and `run` from `packages/core/test/fixtures/operation-assertions.ts` in the operation's test file beside it in `packages/core/src/operations/`. Assert the project change and the exact undo label with real input. `apps/web/src/editor/commands/one-path.test.ts` fails when a registered operation's name appears in no `*.test.ts` file in `packages/core/src/operations/`.

## Add an evaluation case

Save a project under `packages/core/src/evaluation/fixtures/`, or use a `v1/` path to an existing render fixture under `packages/core/test/fixtures/`. In `packages/core/src/evaluation/cases/`, add a JSON file with a non-empty `name`, a `project` filename string and an `operations` array of `{ name, input }` calls. Use exactly one `expect` form.

- `{ "pointers": { "/spec/mark": "bar" } }` checks one or more values by JSON pointer. Use `/shippedData/columns` or `/shippedData/rows` to check what Publish exports.
- `{ "project": "expected.studio.json" }` compares the complete project with a second fixture. Both fixtures are read as version 2 projects, upgrading version 1 on load.
- `{ "refused": "There is no Acme series in this chart." }` checks the exact refusal and verifies that the starting project stayed unchanged.

The runner checks the case fields before loading any fixtures. It issues IDs starting at `id-1` and uses `0` for the clock. Run `bun run test -- evaluation` to see each case by name and the first differing pointer when values differ. [Example case](../packages/core/src/evaluation/cases/revenue-to-bars.json)

## Build and verification

See the [README](../README.md) for installation, deployment and rollback instructions. `apps/web/vite.config.ts` retains a relative base, so the whole `apps/web/dist/` directory can be served at an origin or a trailing-slash path without a rewrite router, backend or external font service.

`playwright.config.ts` tests the production artifact in one project, `studio-desktop` (1280px Chromium). The editor is laptop-only: below 1024px the window scrolls sideways, and narrow chart output is checked through the Phone preview preset. Set `STUDIO_TEST_PORT` to serve the build on a port of your choosing, so parallel runs do not collide; the default is 6008. CI runs it at `/openstudio/`, covering the three steps and their routes, the specimen page, patterns, fonts, imports/type correction, preparation, edits, undo/redo, draft recovery, field selections, keyboard values, selection invalidation, exports, reduced motion and resize. Unit/integration tests exercise document and preparation behavior against the actual OpenChart packages. Failure screenshots, traces and videos are attached to CI runs.
