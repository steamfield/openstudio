# Authoring in OpenStudio

OpenStudio is a client-side editor built on the public [OpenChart](https://github.com/tryopendata/openchart) packages. The [hosted editor](https://studio.steamfield.io/app/) runs the same application as a local build. All authoring, preparation, preview, validation and export work happens in the browser.

## The editor

Open a chart from the library at `#/`. The editor's top bar shows the chart title, which opens the **document menu**, and the save state. The three steps each have a route under `#/chart/<id>`, so reloading opens the same chart and step.

| Step | Route | What it holds |
| --- | --- | --- |
| Data | `#/chart/<id>/data` | The grid, the **Recipe** (filter and summarize) and **Samples**, with **Import data** in the toolbar |
| Visualize | `#/chart/<id>/visualize/<tab>` | The canvas and inspector tabs **Chart type**, **Refine**, **Annotate** and **Layout** |
| Publish | `#/chart/<id>/publish` | **Checks** and **Export** |

Older step links such as `#/data` open the most recently edited readable chart. An unknown route opens the library. The `#/specimen` page shows interface components in their various states.

Use the document menu to rename, duplicate, download or delete the chart, view its JSON, or go back to the library. The canvas toolbar has **Preview width** (Phone, Tablet, Desktop, or a width in pixels), **Undo** and **Redo**, **Preview through year** when the chart spans several years, and **Edit chart elements**. The editor targets laptop screens and wider; below 1024px the window scrolls sideways.

## Start with data

Choose one of eight sample documents, paste CSV/TSV, open a local file, or import a supported chart, table or map JSON document. Opening a sample creates a chart in the library. Each example describes its source and methodology.

Plain document and delimited imports accept at most 5 MB, including normalized row expansion, and 20,000 rows. Studio project backups accept 20 MB to accommodate the source plus prepared document. Headers must be unique and nonempty, and row lengths must match. Quoted delimiters, escaped quotes and newlines work; malformed quoting is rejected before parsing. Leading-zero identifiers remain text. Dates require valid ISO calendar dates or timezone-qualified timestamps.

CSV/TSV rows receive unique persistent keys. Explicit type corrections are saved in field metadata; internal identity fields remain out of ordinary data controls. Blank cells remain missing observations. Edit source values or field types in the grid with **Data view** set to **Source data**. Preparation and the visualization are recomputed from those source rows. **Download** saves either the source rows or the rows the visualization plots after any preparation (**Prepared data**), as CSV or JSON.

## Prepare and replace

Preparation filters exact values first, then applies an explicitly selected grouped sum, mean, minimum, maximum or row count. Numeric summaries exclude missing and nonnumeric observations; groups with no measurements remain missing. Count includes every row and receives separate row-count metadata, without inherited currency or percentage formatting.

The source stays intact. **Prepared data** shows the rows passed to the visualization document. **Restore all source rows** removes the Studio preparation recipe. Each applied preparation is one undoable edit.

**Import data**, with **Import action** set to **Replace data · keep this design**, maps every existing field to a different replacement column. It retains the headline, appearance and preparation. Replacement observations receive new imported identities when an internal identity field is used. Undo restores the preceding source and design together.

If an import removes a field your recipe needs, **Showing previous data** marks the last working picture. Publish checks pause and reader files and prepared downloads stay unavailable. You can still download the source or the whole project. Choose **Review filter** to inspect a broken filter. To restore Region from a column now called Area, import the file again, choose **Replace data · keep this design** and select Area for Region. Check **Use Area for Region** before applying the replacement. You can do this after closing and reopening the chart.

Repeated category/series observations require an explicit filter or summary before composition. Source replacement, source edits, regrouping and changes to the plotted grouping cannot silently collapse observations into an implicit total. Change to a table when you want to expose every source row before choosing a new summary. An explicitly authored chart imported through JSON can retain its existing aggregation semantics.

## Compose and design

| Where | Available controls |
| --- | --- |
| Chart type | Bars, lines, areas, scatterplots, lollipops, intervals/before-and-after, histograms, tables, choropleth maps and symbol maps, with explicit field roles (a map has none: its place and value columns are set in Refine) |
| Refine: axes | Fields, titles, visibility, numeric formats, zero baselines and category order |
| Refine: series | Field mapping, individual colors, label density, facets and area stacking |
| Annotate | Title, description, source and notes; anchored text callouts and reference lines; direct text editing and label/annotation dragging on the canvas |
| Layout | Motion (fluid, subtle, standard and off) and the OpenChart attribution in the footer |
| Refine: tables | Column order, headings, formats, priorities, inline bars, heatmaps, change chips, search, pagination and phone layouts |
| Refine: maps | Geography (the boundary set and the place columns), Match (what matched, what did not, and a fix for each place), Color (measure, palette, continuous or stepped scale, histogram), Symbols (symbol maps), Readers (tooltip, keys, zoom). A map made outside the map types keeps the older join-field controls |

On a single-series Bar or Column, click a mark to open **Refine → Colors**. For example, **Highlight Central** picks out Central even if Lake is first in the data. Type in **Note on Central** and press **Add note to Central** to anchor the note to Central’s measured value. Finish the note before selecting another branch. For a free position, choose **Annotate → Text** first, then click the chart. Repeated or blank category labels have no shortcut.

Choosing another type on the **Chart type** tab keeps the data, headline and source. Switching between Bar and Column keeps the ranking, highlights and compatible notes when the category and measure stay the same. If the new type would discard a note, highlight or sort, the editor lists the losses before you switch. Choose **Keep current** to cancel or use Undo to restore the previous chart after switching. Lines use dates or ordered categories along X. Lollipops require a numeric X field and a category Y field. Interval authoring uses numeric X/start and endpoint fields with a category Y field; supplied bounds are used as supplied and are not calculated confidence intervals.

When an imported spec falls outside the available chart types, Chart type and Refine show the **Custom chart** notice.

> This chart was made outside the chart types here. It draws as it is, and the Annotate and Layout settings work. Choose a type to get its settings.

Chart-to-chart composition and the suggestions under **What do you want to show?** retain authored transform pipelines. Field selectors use those pipelines' output fields, so a calculated or aggregated measure remains available. Summarizing an authored pipeline requires changing to its source table first. Converting to a table exposes source rows; it does not invent another aggregation. For a chart with authored transforms, the prepared-row preview and CSV reflect the rows supplied to the transform pipeline, not necessarily its final plotted marks.

Map joins leave ambiguous observations uncolored and explain the join problem. A duplicate never silently wins. Missing observations remain distinct from measured zeroes. A choropleth or symbol map names one of four bundled boundary sets (world countries, US states, US counties, Europe countries) or an uploaded GeoJSON or TopoJSON file, and the editor matches a column of place names or codes to its regions. It shows what did not match and never guesses: it may offer a likely region as a button, but you assign a place to a region or leave it off. The editor does not geocode or infer a geography from place names. An upload is saved in the chart with each shape's drawing and up to five fields that could name a region, and is drawn in a projection chosen from the shapes' extent; a file that cannot make a map (too large, damaged, nested too deep, projected, with no polygons or no region names) is refused with what to change.

### Check a line for missing years

In **Visualize → Refine → Lines**, read how the horizontal axis spaces observations. A time axis shows elapsed time. A categorical axis spaces the labels equally.

If you expect yearly data, choose **Check for missing years**. Studio checks the years between the first and last values of each series. A zero counts as a value. A blank does not. When the full list fits, **Add to chart notes** appends it to the existing notes in one undoable edit. The line keeps its spacing and the reader CSV keeps its original rows. Review the wording after updating the data. You can edit it under **Annotate → Text → Notes**.

## Timed chart sequences

On a line chart with dates on X and a series field on color, open **Visualize → Layout → Appearance → Create sequence**. Choose Draw or Fade and set the intro duration. Press **Create**, then **Add step**. Highlight a range, focus on a line and fit its Y axis, zoom to dates with an optional point label, or return to the base chart. Each new step starts with the previous framing. Return clears the overrides.

Use **Steps** in the toolbar to reopen the editor. Select a step to see its settled chart. Set its start in seconds from the beginning. Later starts stay fixed unless you turn on **Move following steps too**. The slider previews a moment without changing the file. Check Phone before downloading the embed. Motion off and reduced motion allow instant navigation.

**Download project** preserves the steps. **Download embed** includes the interactive player. Images and plain OpenChart JSON use the base chart independently of the playhead.

## Preview and inspect

Canvas width is a target capped by available space. The **Preview width** presets (Phone 320px, Tablet 768px, Desktop 1280px) and the pixel field help check the same document at different widths. Replacing the source clears obsolete pending field choices.

**Replay** in the canvas toolbar plays the sequence or runs the chart's entrance animation again, so you can judge the motion without reloading. Below the `lg` breakpoint the inline preview controls (width, **Edit chart elements** and **Preview through year**) move into a **Preview options** popover at the end of the toolbar; Undo, Redo and Replay stay in the row.

The chart supports hover previews, pinning up to two observations, arrow-key navigation, Enter to pin, and Escape to clear. Pinned observations are listed under **Observation details**. Map and table activation pins one observation, cleared when the document changes. Aggregate groups are identified explicitly. A selection without persistent identity does not silently survive a data revision.

Direct chart editing and observation inspection are separate modes. Entering **Edit chart elements** returns a temporal chart to all years before an edit can be committed. **Preview through year** filters only the preview; complete data stays editable and saved. SVG/PNG follow the displayed time window. The Publish CSV takes its rows from the full prepared dataset, and the JSON download retains the full spec. Editing on the Data step retains the composition used for image export.

Suggestions on the Chart type tab use chosen field roles and deterministic rules. **Checks** on the Publish step offer measurable diagnostics and optional, undoable fixes, each shown in **Review the improvement** before it is applied. A patch is guarded against a later document edit. Geometry review covers Cartesian charts; map/table checks and a complete editorial or accessibility audit still require author judgment.

## Opening older charts with OpenChart 10

Studio keeps the rows and the settings you supplied. OpenChart 10 changes the default type sizes, series colors and label placement. Check wrapping, annotation positions and small-screen exports before republishing. A chart that uses the default Clarity look picks up the new headline and palette. A chart with an older saved theme keeps those settings until you choose to update it.

Studio repairs recognized older options when you open a project. If a file contains a setting it cannot interpret, the error names the field. Check the spelling and move the setting to the supported location in a copy of the file. A color that depends on a page variable also needs a fallback such as `var(--brand, #1b7fa3)` for standalone rendering.

## Save, recover and export

| Output | Preserves |
| --- | --- |
| Document menu → **Download project** | A version 2 `.studio.json` (version 3 for a map, version 4 for a sequence, version 5 with saved social adjustments) with the source rows and metadata, recipe, chart type, OpenChart spec and published-data policy |
| Document menu → **View JSON** → **Download JSON** | The OpenChart spec and the data it uses |
| Data step → **Download** → **Source data as CSV** or **as JSON** | Complete source rows |
| Publish step → **Download data** | The published columns from all prepared rows, independent of the year preview and table pagination |
| Publish step → **Image** → **Social sizes** | One exact PNG or a ZIP with up to eight selected sizes. Each filename includes the chart, the size name and its pixel dimensions. |
| Publish step → **Image**, then **Export image** with SVG, PNG, JPG or WebP | The previewed chart or map, drawn off-screen at the chosen size, scale and background, optionally without title and footer |
| Publish step → **Image**, then **Export image** with PNG or SVG, for a table | All prepared rows in the saved sort. Check Image for columns omitted at narrow widths. |

In **Visualize**, switch **Devices** to **Social**. Choose a preset, or choose **New size** to save a named width and height for future charts in this browser. On charts, **This size** lets you drag a text label, use the arrow keys to nudge it or change legend position. **Global** shows shared defaults in the same frame. Edit the theme, text and data once for all sizes. Use **Use global position** to remove a single override.

**Preview export** shows the finished PNG. In **Publish**, check the files you want. **Preview** changes the image in view without changing the checkboxes. Use **Edit layout** to fix a size before downloading. Leave extra room for platform controls when reviewing tall images. Maps support preview and download. Download the project to hand off saved placements. Adjusted charts use project format v5 and need a compatible editor. Downloading the OpenChart JSON gives you just the shared spec.

Removing a note or switching chart type can discard placements. Review the affected sizes before confirming. One Undo restores the chart and its placements. If an import, map picker or automated change asks you to reset a placement first, open that size in Visualize and use its reset control.

Tables export as PNG or SVG. The image ignores a reader's search and pagination. Below 400 px, cards and priority layouts show only essential columns, falling back to the first if none are essential. Use a wider size to include the rest. If the table is too large, filter the rows in Data or use **Download data** for a CSV. Image defaults to Chart size at the preview width and 2x PNG. SVG is vector, so scale applies only to PNG, JPG and WebP. WebP keeps a transparent background; browsers that can't encode it (Safari) show it disabled. Choosing a size with its own width also sets the preview to that width. All supported documents can be downloaded as JSON. The JSON dialog is optional; it reads and writes the same `VizSpec` used by OpenChart library consumers.

By default, the CSV from Publish includes the columns the chart reads. Publish lists the columns and row count, along with any columns held back from the download.

> What leaves with the chart: the Year and Rate columns, 10 rows. The Note column stays in this project.

Every chart edit runs as a named, validated operation. The Undo and Redo controls describe the edit in their tooltip and accessible description, for example “Undo: change chart type to Lines.” History holds up to 100 edits in the current session. While you type, native text-field undo applies. Series colors commit when you leave the picker, so dragging produces one undoable edit.

OpenStudio upgrades version 1 projects as it reads them and leaves the original files intact. Use **Import projects** on the library to import multiple `.studio.json`, `.json` and backup `.zip` files at once (up to 500 files and 100 MB per zip, the same for loose files together, and 20 MB per file); every imported file creates a new chart without overwriting existing ones, and plain OpenChart specs receive a derived chart type. Use **Back up all** on the library to download a dated `.zip` archive of every non-deleted chart, split into `-part-N.zip` files when it would pass 500 charts or 100 MB, (`.studio.json` for readable charts and `.raw.json` for damaged or newer ones). If a stored chart is damaged or uses a newer file format, its library row explains why it could not open and offers **Download raw file** with the original UTF-8 text unchanged.

The library at `#/` stores charts in IndexedDB (`openstudio`) for the current browser profile and origin, with search, thumbnails, rename, duplicate, download and soft delete (**Undo** stays available across reloads and deleted charts purge after 30 days). On the first save, OpenStudio calls `navigator.storage.persist()` to ask the browser not to evict the library, though clearing site data or browser eviction can still remove charts; if IndexedDB cannot open, OpenStudio falls back to in-memory storage and warns that charts are not being kept.

Charts autosave after edits. Hiding the tab starts any pending save, but closing the tab mid-save can still lose the last edit. If saving fails or storage fills up, the editor reports when unsaved edits began and offers **Download project**. One tab owns a chart at a time through Web Locks: opening the same chart in a second tab puts it in read-only mode until you choose **Take over** (which asks the first tab to save its pending edit before releasing) or close the first tab. Open library tabs refresh automatically over `BroadcastChannel` when charts change in another tab.

## Application boundary and limitations

OpenStudio owns its React UI, data imports, projects, chart library, examples, fonts and build tooling. OpenChart owns the public specification, compiler and renderer packages. The application imports only public package exports and does not require the OpenChart repository to build. `StudioProject` is the app's persistence envelope around an OpenChart `VizSpec`.

OpenStudio parses imported datasets locally. The browser can still request external resource URLs in authored specs.

The deploy at `studio.steamfield.io` hosts the site and browser editor. Local mode can also serve the editor with accounts and shared storage. Neither provides collaborative editing, hosted share links, a publish/revoke service or an embed service. Download artifacts for your publishing workflow.

Controls expose a supported subset of OpenChart. Existing settings can be retained through JSON, but the UI does not author every chart family, layer grammar, transform or annotation option. Linked-view orchestration, uncertainty-band authoring and generalized narrative documents are not implemented. Design checks do not establish statistical correctness or replace testing with readers.

## Source layout and styling

| Folder | Holds |
| --- | --- |
| `apps/web/src/ui` | The interface primitives (button, field, menu, dialog, tabs and the rest), built on React Aria Components and exported from `apps/web/src/ui/index.ts` |
| `apps/web/src/editor` | The shell, top bar, document menu, canvas and its toolbar, and the editor state; hash routes live in `apps/web/src/app/routes.ts` |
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
5. Give the operation a tool spec in `packages/core/src/assistant/tool-specs/`, or add it to `WONT_EXPOSE` in `packages/core/src/assistant/tools.ts` with a reason. `tools.test.ts` fails if a registered operation is in neither list. For an exposed operation, add rows to `EXPECTED` in `apps/web/src/editor/change-section.test.ts` and `packages/core/src/assistant/call-ref.test.ts`, and a control check in `apps/web/src/test/hand-editable-checks.ts` (or its Refine checks).
6. For a Refine setting, add the operation to the appropriate section in `packages/core/src/chart-types/metadata.ts` and a name in `SETTING_NAMES` in `packages/core/src/refine/controls.ts`. If it reads `context.geography`, add it to `geographyNeededBy` in `packages/core/src/operations/geography-needs.ts`.

## Add a chart type

Add the type to `GalleryTypeId` in `packages/core/src/chart-types/types.ts`, `CHART_TYPE_METADATA` and `GALLERY_GROUPS` in `packages/core/src/chart-types/metadata.ts`, `BEHAVIORS` in `packages/core/src/chart-types/registry.ts`, and `CHART_TYPE_LABELS` in `packages/core/src/chart-type.ts`. Update `packages/core/src/chart-types/registry.test.ts`, which pins the set.

## Add a map operation

Map operations sit in `packages/core/src/operations/`: `map.ts` (geography and matching), `map-color-scale.ts`, `map-symbols.ts`, `map-readers.ts`, `map-upload.ts` and, for maps made outside the map types, `refine-table-map.ts`. Follow "Add an operation", plus these.

1. Prepare again whenever the change can alter a match. A bundled map's rows get their `Region id` column from `prepareProject`, so a `run` that changes the geography, the match columns, an assignment or the recipe returns `prepareProject(next, project.recipe)`, as `map.setMatchColumns` does. Never write `Region id` yourself.
2. Say when a set must be loaded. A `run` that reads boundaries takes them from `context.geography?.(id)` and refuses with `notLoaded(id)` (`map-input.ts`) when the context has none. Then add the call to `geographyNeededBy` in `geography-needs.ts`, which is how the editor and the server learn to load the set before they apply it; its test applies every call it does not name on a map with no set loaded, and every call it names with and without the set. A call it does not name must run on a map whose boundaries are not attached.
3. Declare where it is edited. Add the operation to the section that edits it in `packages/core/src/chart-types/metadata.ts` (`geography`, `match`, `color`, `symbols` or `readers`) and a setting name to `SETTING_NAMES` in `packages/core/src/refine/controls.ts`.
4. Describe it for the assistant and agents in `packages/core/src/assistant/tool-specs/` (`map-match.ts`, `map-scale.ts`, `map-symbols.ts`, `map-readers.ts`, and `map.ts` for measure, palette, format and zoom), with accepted and rejected examples. An operation with no spec is offered to neither the in-editor assistant nor MCP agents; `map.uploadGeography` and `map.setRegionNames` are in `WONT_EXPOSE`.
5. Add a control in the section's component under `apps/web/src/steps/visualize/refine/map/`. A press whose call `geographyNeededBy` names goes through `runOperationWithBoundaries` (`apps/web/src/editor/commands/boundary-press.ts`) rather than `apply`. An operation the assistant offers needs a visible control row in `apps/web/src/test/fixtures/hand-editable-refine-checks.ts`; `apps/web/src/assistant/hand-editable-refine.browser.test.tsx` fails without one.
6. Test it in the operation's test file with `expectEdit` and the exact undo label, and pin each refusal sentence in `map-refusals.test.ts`, as the existing operations do.

## Add a bundled boundary set

A set is a catalog entry, a names table, a loader and the tests that pin them. Start from `us-states` as the smallest example.

1. Add the id to `BUNDLED_GEOGRAPHY_IDS` and its display name to `BUNDLED_GEOGRAPHY_NAMES` in `packages/core/src/geography/types.ts`. The order is the picker's order. The type checker then lists the records that need an entry: `LOADERS` in `packages/geography/src/load.ts`, `NAMED_FEATURES` in `names-index.ts`, `SET_LINES` in `apps/web/src/steps/visualize/chart-type/GeographySetList.tsx` and `EXTENTS` in `coordinate-fit.ts`. The MCP `geography` enum and the assistant's tool specs read the list, so they follow.
2. Add the catalog entry in `packages/geography/src/catalog.ts`: id, name, the source line the picker shows, the license line and `keyParts` (2 only when a row needs two columns to name a region, as a county and its state do).
3. Write the names table in `packages/geography/src/names/`: data only, keyed by the feature id the atlas uses, each row a `name`, its `codes` and its `aliases` (and `parent` for a region inside another). An alias may not normalize to the name, code or alias of a different region; `names/world.ts` states the rule and shows the cases. Take names and codes from the standard list (ISO 3166, Census FIPS), not from memory, and give a feature the atlas leaves without an id a stable one in the table, as `ASSIGNED_WORLD_IDS` does.
4. Add the loader to `LOADERS`: `atlas` is the one dynamic `import()` of the atlas file, so the set is its own chunk, and `draw` returns the set's `geo` settings (`objectKey`, `projection`, and for a set that needs them `fitObjectKey` or `detailLayers`) with the features run through `enrich`. Settings bound to the geometry are stripped on save and restored from the catalog on attach, so put them here and not in a project. Add the set to `NAMED_FEATURES` so `loadNamesIndex` answers without the atlas; for a table generated from the atlas, run `packages/geography/src/names/generate-tables.ts` as its header says.
5. Check the license, then update `NOTICE` and the catalog's `license` line together. List the package or file the data comes from, its version, and the license text it ships. The `world-atlas` and `us-atlas` packages are ISC. Their data keeps its source's terms: Natural Earth's terms of use page says its data is in the public domain, and the Census Bureau's pages on its cartographic boundary files state no copyright or restriction but do not use those words, so `NOTICE` says only what each page says, with its URL. A new source needs its own line worded the same way; never write "public domain" for a source whose page does not, and ask before bundling one whose page states a restriction. A new atlas package also goes into the root `package.json` catalog, `packages/geography/package.json` and the allowed prefixes in `packages/geography/src/geography-boundary.test.ts`.
6. Pin it. `load.test.ts` loads every catalog entry under its id, name and key parts; `counties.test.ts` and `europe.test.ts` check a generated table against the atlas; `names-index.test.ts` checks that the names index answers like the loaded set. Add a places fixture to `packages/geography/test/fixtures/` and a case to `packages/geography/test/match-rate.test.ts`: a table as an author pastes it must match at least 95% of its rows, each to the region meant. Run `bun run test -- --project geography`.

## Write a map data check

A data check says what in a table stops or weakens a map, in one sentence with the fix. `mapDataChecks` in `packages/core/src/geography/data-checks.ts` is pure and returns the list; the checks themselves are in `data-checks/place-checks.ts`, `value-checks.ts` and `coordinate-checks.ts`.

1. Add the code to `MapDataIssueCode` and a `Check` to the matching module. A check takes the context (rows, field types, the chosen set's index, the match, the place columns it settled on, and for a symbol map the coordinate columns its points read, which are guessed by name only before there is a map) and returns an issue or `undefined`. It never throws: a match naming a column the table lacks is an issue. Give the issue a `severity` (`blocks` when no map can be drawn, `warns` when one can), a sentence that names the column, set, rows or value, the `columns` it concerns, and `fixes` with the recommended one first.
2. Put it in `CHECKS` in the table's order, which is the order issues come back in. When a sharper issue already explains it, name it in `SUPPRESSED_BY` (`places-in-headers` drops `no-place-column`; `coordinates-swapped` drops `coordinates-out-of-range`).
3. Surface it. Core only returns the list. `useMapData` (`apps/web/src/steps/visualize/refine/map/use-map-data.ts`) runs it for the open chart, and the picker (`GeographyPicker.tsx`) runs it for a pick that is not applied yet. Each surface draws the issues it can act on and turns their fixes into buttons: `refine/map/match/issue-fixes.ts` for Match, `SymbolChecks.tsx` for Symbols, `DataCheckNotice.tsx` for Color (`go-to-data` and `use-median`) and `chart-type/geography-picker-notices.tsx` for `change-geography`. A new fix `kind` needs a button in each section that shows the issue.
4. Test it in the `data-checks-*.test.ts` file for its kind of check (one case per rule, with the exact sentence and fixes) and `data-checks-near-misses.test.ts` for the near misses, and add a browser case where a section shows it.

## Wire a Refine section for a map

A map type lists its Refine sections in core, and the interface draws what core lists.

1. Declare the section in `packages/core/src/chart-types/metadata.ts` as `{ section, operations }`, add the section to `RefineSection` in `chart-types/types.ts` and to `SECTION_ORDER` in `refine/controls.ts` at its place, and list it in the `refine` array of each map type that has it. `refineOf(spec)` returns the declared sections in `SECTION_ORDER` for the spec's derived type.
2. Add the component in `apps/web/src/steps/visualize/refine/map/` and a `case` for it in `MapSectionBody` in `apps/web/src/steps/visualize/refine/MapRefine.tsx`. Hide a section there when it does not apply (Match on a symbol map placed by coordinates).
3. Route changes to it. `changeSection` in `apps/web/src/editor/change-section.ts` finds the section whose `operations` list holds a changed operation, so an assistant or agent edit opens the section it touched. A new section needs no other routing, but the operation must be in its list.
4. Test it: a browser test beside the component, and `apps/web/src/assistant/hand-editable-refine.browser.test.tsx` for the operations the assistant offers.

## Add an evaluation case

Save a project under `packages/core/src/evaluation/fixtures/`, or use a `v1/` path to an existing render fixture under `packages/core/test/fixtures/`. In `packages/core/src/evaluation/cases/`, add a JSON file with a non-empty `name`, a `project` filename string and an `operations` array of `{ name, input }` calls. Use exactly one `expect` form.

- `{ "pointers": { "/spec/mark": "bar" } }` checks one or more values by JSON pointer. Use `/shippedData/columns` or `/shippedData/rows` to check what Publish exports.
- `{ "project": "expected.studio.json" }` compares the complete project with a second fixture. Both fixtures are read as version 2 projects, upgrading version 1 on load.
- `{ "refused": "There is no Acme series in this chart." }` checks the exact refusal and verifies that the starting project stayed unchanged.

The runner checks the case fields before loading any fixtures. It issues IDs starting at `id-1` and uses `0` for the clock. Run `bun run test -- evaluation` to see each case by name and the first differing pointer when values differ. [Example case](../packages/core/src/evaluation/cases/revenue-to-bars.json)

## Build and verification

See the [README](../README.md) for installation, deployment and rollback instructions. `apps/web/vite.config.ts` retains a relative base, so the whole `apps/web/dist/` directory can be served at an origin or a trailing-slash path without a rewrite router, backend or external font service.

`playwright.config.ts` defines `studio-desktop` (1280px Chromium), `studio-webkit` (CSP checks in WebKit) and `local-desktop` (local-mode Chromium). The editor is laptop-only: below 1024px the window scrolls sideways, and narrow chart output is checked through the Phone preview preset. Set `STUDIO_TEST_PORT` to serve the build on a port of your choosing, so parallel runs do not collide; the default is 6008. CI runs it at `/openstudio/`, covering the three steps and their routes, the specimen page, patterns, fonts, imports/type correction, preparation, edits, undo/redo, draft recovery, field selections, keyboard values, selection invalidation, exports, reduced motion and resize. Unit/integration tests exercise document and preparation behavior against the actual OpenChart packages. Failure screenshots, traces and videos are attached to CI runs.
