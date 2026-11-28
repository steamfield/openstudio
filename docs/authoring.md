# Authoring in OpenStudio

OpenStudio is a client-side editor built on the public [OpenChart](https://github.com/tryopendata/openchart) packages. The [GitHub Pages demo](https://tryopendata.github.io/openstudio/) runs the same application as a local build. All authoring, preparation, preview, validation and export work happens in the browser.

## The editor

The top bar holds the mark, the chart's title as the **document menu**, the save state, and three steps: **Data**, **Visualize** and **Publish**. Each step has a hash route, so a reload or a shared link opens the same place:

| Step | Route | What it holds |
| --- | --- | --- |
| Data | `#/data` | The grid, the **Recipe** (filter and summarize) and **Samples**, with **Import data** in the toolbar |
| Visualize | `#/visualize/chart-type`, `#/visualize/refine`, `#/visualize/annotate`, `#/visualize/layout` | The canvas, with an inspector of four tabs: **Chart type**, **Refine**, **Annotate** and **Layout** |
| Publish | `#/publish` | **Checks** and **Export** |

A hash the editor does not recognize opens Visualize on Refine. `#/specimen` is not a step: it shows every interface component in its states, for checking the design system.

The document menu, which opens from the chart's title, renames the chart and offers **Download project**, **View JSON**, **Import project**, **Reopen draft** and, after a failed recovery, a download for each recovery draft. The canvas toolbar has **Preview width** (Phone, Tablet, Desktop, or a width in pixels), **Undo** and **Redo**, **Preview through year** when the chart spans several years, and **Edit chart elements**. Below the `lg` breakpoint (1024px) the inspector becomes a bottom sheet: a handle row under the canvas shows the current tab, and pressing it opens the tab's controls. The sheet collapses on Escape and keeps unfinished choices while collapsed.

## Start with data

Choose one of eight sample documents, paste CSV/TSV, open a local file, or import a supported chart, table or map JSON document. A sample replaces the current document and can be undone. Example datasets are not live data feeds; read each chart's source and methodology.

Plain document and delimited imports accept at most 5 MB, including normalized row expansion, and 20,000 rows. Studio project backups accept 20 MB to accommodate the source plus prepared document. Headers must be unique and nonempty, and row lengths must match. Quoted delimiters, escaped quotes and newlines work; malformed quoting is rejected before parsing. Leading-zero identifiers remain text. Dates require valid ISO calendar dates or timezone-qualified timestamps.

CSV/TSV rows receive unique persistent keys. Explicit type corrections are saved in field metadata; internal identity fields remain out of ordinary data controls. Blank cells remain missing observations. Edit source values or field types in the grid with **Data view** set to **Source data**. Preparation and the visualization are recomputed from those source rows. **Download source CSV** saves the source rows, and **Download plotted CSV** saves the rows the visualization plots, after any preparation.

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

Chart-to-chart composition and the suggestions under **What do you want to show?** retain authored transform pipelines. Field selectors use those pipelines' output fields, so a calculated or aggregated measure remains available. Summarizing an authored pipeline requires changing to its source table first. Converting to a table exposes source rows; it does not invent another aggregation. For a chart with authored transforms, the prepared-row preview and CSV reflect the rows supplied to the transform pipeline, not necessarily its final plotted marks.

Map joins leave ambiguous observations uncolored and explain the join problem. A duplicate never silently wins. Missing observations remain distinct from measured zeroes. Maps start from a supplied geography or imported map document; the editor does not fetch or infer a new geography from place names.

## Preview and inspect

Canvas width is a target capped by available space. The **Preview width** presets (Phone 320px, Tablet 768px, Desktop 1280px) and the pixel field help check the same document at different widths. On a phone the inspector is the bottom sheet, and it preserves unfinished composition/annotation choices when dismissed. Replacing the source clears obsolete pending field choices.

**Replay** in the canvas toolbar runs the chart's entrance animation again, so you can judge the motion without reloading. Below the `lg` breakpoint the inline preview controls (width, **Edit chart elements** and **Preview through year**) move into a **Preview options** popover at the end of the toolbar; Undo, Redo and Replay stay in the row.

The chart supports hover previews, pinning up to two observations, arrow-key navigation, Enter to pin, and Escape to clear. Pinned observations are listed under **Observation details**. Map and table activation pins one observation, cleared when the document changes. Aggregate groups are identified explicitly. A selection without persistent identity does not silently survive a data revision.

Direct chart editing and observation inspection are separate modes. Entering **Edit chart elements** returns a temporal chart to all years before an edit can be committed. **Preview through year** filters only the preview; complete data stays editable and saved. SVG/PNG follow the displayed time window; CSV and JSON retain the complete document data. Editing on the Data step retains the composition used for image export.

Suggestions on the Chart type tab use chosen field roles and deterministic rules. **Checks** on the Publish step offer measurable diagnostics and optional, undoable fixes, each shown in **Review the improvement** before it is applied. A patch is guarded against a later document edit. Geometry review covers Cartesian charts; map/table checks and a complete editorial or accessibility audit still require author judgment.

## Save, recover and export

| Output | Preserves |
| --- | --- |
| Document menu → **Download project** | Source rows, source metadata/identity, preparation recipe and ordinary OpenChart `VizSpec` |
| Document menu → **View JSON** → **Download JSON** | The visualization specification and its data; not the separate Studio source/preparation recipe |
| Data step → **Download source CSV** | Complete source rows |
| Publish step → **Export** with **Export format** CSV | Complete data supplied to the visualization, including Studio preparation; independent of the year preview and table pagination |
| Publish step → **Export** with SVG or PNG | Displayed chart or map, using terminal geometry even during an update |

Tables export CSV, not images. All supported documents can be downloaded as JSON. The JSON dialog is optional; it reads and writes the same `VizSpec` used by OpenChart library consumers.

History stores up to 100 complete project edits. Native text-field undo applies while typing; document undo applies outside text controls. Series colors commit when you leave the picker, so dragging produces one undoable edit. Undo history, temporary panel choices and transient inspection are not saved across reloads.

One working draft is saved after edits and flushed when the page is hidden. Drafts belong to the current browser profile and origin, not an account or repository path. Pages hosted beneath different paths on the same origin can share the same local draft. Storage restrictions, private browsing or clearing site data can prevent recovery. Moving to another browser, device or origin requires downloading and importing a Studio project.

Storage failures are reported explicitly. A draft that cannot be reopened is preserved as a separate recovery copy before new edits can autosave. Restarting after an editor failure follows the same rule. Use **Download recovery draft** in the document menu, or **Download saved draft** on the recovery screen, to save the original text; distinct recovery copies do not replace each other. If browser storage cannot preserve an original, autosave stays disabled and the original remains available for download. You can continue editing and download the current Studio project; reopening the editor retries preservation. Use project downloads for durable backups, especially for larger datasets: browser local storage may not hold a project within the import limit. Files are parsed locally; OpenStudio does not upload imported datasets. Hosting serves the application assets, and author-supplied external resource URLs can still be requested by the browser.

## Application boundary and limitations

OpenStudio owns its React UI, data imports, projects, local drafts, examples, fonts and build tooling. OpenChart owns the public specification, compiler and renderer packages. The application imports only public package exports and does not require the OpenChart repository to build. `StudioProject` is an app-owned persistence envelope around a `VizSpec`, not another visualization grammar.

The demo has no accounts, cloud persistence, collaborative editing, hosted share links, publish/revoke service or embed service. Hosting it on GitHub Pages enables the complete browser editor; those server-side workflows are outside its scope. Download artifacts for use in your own publishing workflow.

Controls expose a supported subset of OpenChart. Existing settings can be retained through JSON, but the UI does not author every chart family, layer grammar, transform or annotation option. Linked-view orchestration, uncertainty-band authoring and generalized narrative documents are not implemented. Design checks do not establish statistical correctness or replace testing with readers.

## Source layout and styling

| Folder | Holds |
| --- | --- |
| `src/ui` | The interface primitives (button, field, menu, dialog, tabs and the rest), built on React Aria Components and exported from `src/ui/index.ts` |
| `src/editor` | The shell, top bar, document menu, canvas and its toolbar, the phone sheet, the hash routes (`routes.ts`) and the editor state |
| `src/steps` | One folder per step: `data`, `visualize` (a folder per tab) and `publish` |
| `src/specimen` | The `#/specimen` page |
| `src/styles` | `tokens.css`, the single source of design values, and `app.css`, which maps them into the Tailwind v4 theme |
| `src` (root) | Domain modules: `project.ts`, `document.ts`, `composition.ts`, `series-style.ts`, `patterns.ts`, `drafts.ts` and `edit.ts` |

Styling follows [DESIGN.md](../DESIGN.md): Tailwind utilities in the TSX first, then a rule in `@layer components` in `src/styles/app.css` where a utility cannot express it, and a `style` prop only for a value computed at runtime. `src/__tests__/design-rules.test.ts` fails the unit tests when a file in `src` breaks one of DESIGN.md's checkable rules.

## Build and verification

See the [README](../README.md) for installation, deployment and rollback instructions. `vite.config.ts` retains a relative base, so the whole `dist/` directory can be served at an origin or a trailing-slash path without a rewrite router, backend or external font service.

`playwright.config.ts` tests the production artifact in four projects: `studio-desktop` (1280px Chromium), `studio-phone` (390px Chromium with 4× CPU throttling), `studio-narrow` (320px Chromium) and `studio-webkit` (390px WebKit). Set `STUDIO_TEST_PORT` to serve the build on a port of your choosing, so parallel runs do not collide; the default is 6008. CI runs the matrix at `/openstudio/`, covering the three steps and their routes, the phone sheet, the specimen page, patterns, fonts, imports/type correction, preparation, edits, undo/redo, draft recovery, field selections, keyboard values, selection invalidation, exports, reduced motion and resize. Unit/integration tests exercise document and preparation behavior against the actual OpenChart packages. Failure screenshots, traces and videos are attached to CI runs.
