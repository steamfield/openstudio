# RFC 11 technical design: Export and embed bundle

> **Status:** REVIEWED (2026-11-29, devil's-advocate); refreshed 2026-11-30 against main at 120bf9f, OpenChart 9.6.1; signed off 2026-11-30 with the recommended defaults. IN PROGRESS in [sprint-export-embed.md](../sprint-export-embed.md) (phases 1 to 3). Progress: mount module, export options, embed document and folder landed (`export-embed-phase-2`); sized image export, Download data and the embed runtime build landed (`export-embed-phase-3`); Download embed and Test locally landed (`export-embed-phase-4`); Get the data, URL parameters and the built-embed Playwright spec landed (`export-embed-phase-5`); final review fixes (`export-embed-final`), 2026-12-01. Done on sprint/export-embed, not yet merged to main
> **Product plan:** [11 Export and the self-contained embed](../11-export-and-embed-bundle.md)
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Publish` (Publish, browser only); `PublishHosted` (Publish, on a server); `RenderError` (Chart could not be drawn); `PublishSized` (Publish, image at a social card size); `PublishVariants` (Publish variants: iframe, progress, refusals); `EmbedPage` (The reader's embed page). `PhoneSheets` is editor phone work and out of scope (`plans/README.md`, decision 2026-11-30); phone rendering of charts and embeds stays.
> **Depends on:** RFC 20 (done: `shippedData`). RFCs 05, 06 and 07 (done 2026-11-30): phase 1 moves mounting out of `Preview.tsx` as they left it, including RFC 07's mount contract (`plans/technical/07-annotations-and-text.md`, "Mount contract"), placement tools and live typing. This RFC lands before RFC 10 and owns `src/mount/`, its `darkMode` option and the switch of SVG export to `svg-with-fonts`; RFC 10 (`plans/technical/10-themes-and-branding.md`) writes `spec.theme` and `project.theme.darkMode` and supplies font bytes through `themeAssets(project)` as `{ family, weight, style, bytes }`. Until RFC 10 lands, the embed uses `spec.theme` as stored, `darkMode: 'off'` and Inter. RFC 21: table images and table alt text have shipped; three open items below.
> **Written against:** main at 120bf9f, OpenChart 9.6.1 (first written against bde4f6f and 9.2.2)

## Summary

Chart mounting moves out of React into `src/mount/`, one module that the editor canvas, the image export, RFC 10's theme sheet and the embed runtime all call, so every output is drawn by the same code. Most of the React-free half already exists as `mountRenderer.ts` and `preview-export.ts`; phase 1 finishes the split. Image export renders an off-screen copy at the requested size through that module, with spec changes from a pure core function. "Download embed" zips a folder whose layout comes from a pure core function: a page with the chart document inline (shipped rows only), the runtime and loader from a separate Vite build, OpenChart's stylesheet, the fonts and a fallback image; RFC 13 stores the same folder.

## Current state

- Publish's aside is Checks (with the published-data sentence, `src/steps/publish/ChecksSection.tsx:175`), then Export, then the footer (`src/steps/publish/PublishStep.tsx:15-30`). Export is a Segmented "Export format" and one button (`ExportSection.tsx:16-37`): SVG, PNG and CSV for charts and maps, PNG and CSV for tables (`export-formats.ts:6-19`). The format is `exportFormat` in editor state (`src/editor/state/state.ts:31`, `:140`, default `'svg'` at `:180`); `selectExportFormat` swaps SVG for PNG on a table (`selectors.ts:115-118`). The button's variant comes from `primaryAction` (`selectors.ts:12`, `:141-151`).
- `exportAs` asks the canvas preview for the file, or writes `shippedData` rows with `exportCSV`, and names it `openchart.<format>` (`src/editor/commands/downloads.ts:21-32`, `:47`). Failure logs once and shows "The export could not be made. Switch to preview and try again." (`:9`, `:52-55`).
- `PreviewHandle.export` (`src/editor/canvas/preview-contract.ts:19`, `Preview.tsx:102-106`) calls `exportPreview` (`preview-export.ts:17-27`): plain `export('svg')` or `export('png')` for a chart with no options, `export(format)` for a map, and `export('png', { state: 'initial' })` for a table, whose first page exports at twice the preview width (`e2e/table-export.spec.ts:18-33`). Tables refuse SVG in the editor (`:22`) although 9.6.1 exports it.
- Mounting is already split in two. `mountRenderer` (`src/editor/canvas/mountRenderer.ts:19-50`) picks `createTable`, `createGeoMap` or `createChart`, hard-codes `darkMode: 'off'` (`:30`, `:38`, `:41`), reads `--accent` for `selectionColor` (`:42`) and forwards selection and placement callbacks; its only editor import is the `PreviewProps` type (`:11`). `Preview.tsx` (251 lines) keeps the React side: mount and remount (`:130-194`), spec updates that never remount (`:195-234`, which live typing relies on, `src/editor/live-typing.browser.test.tsx`), the clone before OpenChart sees a spec (`:153-154`), row and mark pins (`:136-143`), the edit-to-element mapping (`:144-151`, `core/edit.ts`), the design review and `onDrawn` after each draw (`:91-98`), the `data-oc-render-gen` observer (`:180-186`), and dropping a renderer after a failed update (`:225-233`).
- RFCs 06 and 07 added these around it, each a hook beside `Preview.tsx`:
  - `useChartInteraction.ts:24-58`: `setInteraction` in place and the reader, which runs only in read mode (`:49-56`).
  - `useReplay.ts:7-26`: `replayEntrance` for charts; tables and maps remount (`Preview.tsx:69`).
  - `useControlledSelection.ts:7-25`: draws the editor's `selectedPart` while keeping keyboard selection.
  - `useTableColumnSelect.ts:57-105` and `useTableDefaultSort.ts:24-41`: column select mode, and resetting a reader's sort when the default changes.
  - `preview-contract.ts:14-64`: RFC 07's contract as shipped (`select`, `selectedElement`, `onSelect`, `onDeselect`, `onDrawn`, `setPlacementTool`, `onPlacementToolChange`), consumed by `useCanvasParts.ts:57-62` (ticks and unplaced notes) and `design-review.ts:8-29`.
- The canvas stays mounted in every step, Publish included (`src/editor/Canvas.tsx:20-37`), at `state.width` (`:137`). `selectPreviewSpec` filters rows to the preview year (`selectors.ts:85-102`), and the toolbar says image exports follow it (`CanvasToolbar.tsx:23-24`). Width presets are Phone 320, Tablet 768, Desktop 1280 (`:15-19`); these are chart widths, not editor layouts.
- `shippedData(project)` (`src/core/shipped-data.ts:212-240`) drops a key column unless drawn (`:215-220`), while every chart build spreads `keyEncoding` (`src/core/chart-types/build-base.ts:85-89`; `bars.ts:41`, `columns.ts:35`, `lines.ts:43`, `distribution.ts:21`). For a map it reads only `encoding`, never `points.data` (`:176-186`). An empty `getTheData` list still counts as on (`:229-238`), and `published.setGetTheData` accepts one (`src/core/operations/publish.ts:104-112`, `readColumnNames` at `define.ts:114-118`).
- `altTextOf` reads `a11y.description` on any spec kind (`src/core/operations/alt-text.ts:29-32`).
- The theme is `clarity` in `spec.theme` (`src/core/new-chart.ts:45`). OpenChart's stylesheet is imported by the app (`src/main.tsx:2`); Inter is declared at `src/styles/app.css:210-216`. Thumbnails use `renderStaticSVG` (`src/charts/thumbnail.ts:4`, `:40`).
- fflate writes backup zips (`src/charts/backup.ts:3`, `:78`) and reads them (`import-archive.ts:3`). `CodeBlock` copies and shows "Copy failed" (`src/ui/CodeBlock.tsx:19-25`).
- One Vite app build (`vite.config.ts:7`, `base: './'`, `cacheDir: '.vite'`; `package.json:8`); Vitest's browser project extends it (`vitest.config.ts:15`). CI runs e2e against the build under `/openstudio/` (`.github/workflows/ci.yml:48-49`); Playwright builds before serving (`playwright.config.ts:30-35`) and has one project, `studio-desktop` (`:24-29`).

## Design

### Modules and boundaries

| Module | Holds | May import |
| --- | --- | --- |
| `src/mount/` (new) | `mountVisualization` (contract below). `chart.ts`, `table.ts`, `map.ts` in separate files so the runtime loads them lazily, built from `mountRenderer.ts`, the reader and interaction half of `useChartInteraction.ts`, `useReplay.ts` and `useTableDefaultSort.ts`; `export.ts` from `preview-export.ts` | OpenChart packages, `core` |
| `src/editor/canvas/Preview.tsx` | A thin React wrapper over `mount`: the edit-to-element mapping, `useControlledSelection`, `useTableColumnSelect` (now calling `update` with `selectedElement`), the design review, error state. `PreviewHandle` loses `export`; `mountRenderer.ts` and `preview-export.ts` are deleted | `mount` |
| `src/core/export-options.ts` | `ImageOptions`, size presets, `imageSpec(spec, options)`, `fileName(title, ext)`, `largestScale(width, height)`, `MAX_CANVAS_AREA` | `openchart-core`, `openchart-engine` only (`src/core/core-boundary.test.ts:12-16`) |
| `src/core/embed-document.ts` | `EmbedDocument`, `embedDocument(project, input)`, `readEmbedDocument(json)`, `EmbedRefusedError` | `core` |
| `src/core/embed-folder.ts` | `embedFolder(input)`: every path and its contents, the generated `index.html`, the two snippets, the inline-JSON escaper | `core` |
| `src/embed/` (new) | `runtime.ts` (the page script), `loader.ts` (`embed.js`) | `mount`; from `core` only `embed-document.ts` and `export-options.ts` |
| `src/editor/commands/image-export.ts`, `embed-download.ts`, `test-embed.ts` | Off-screen render and export; fetching runtime files, building and zipping the folder; opening Test locally | `mount`, `core`, `shared`, fflate |
| `src/steps/publish/` | `ImageSection.tsx` (replaces `ExportSection.tsx` and `export-formats.ts`), `EmbedSection.tsx`, the "Download data" button in `PublishedData.tsx` | as today |

`docs/architecture.md` gains `mount/` (imports `core`; nothing of the editor, so `selectionColor` arrives as an option instead of `mountRenderer.ts:42` reading `--accent`) and `embed/` (nothing imports it but the build), and `mount` joins the import lists of `editor/` (so `steps/`) and RFC 10's `theme-editor/`. Design-rules exceptions added to `src/styles/design-rules.test.ts`, each with its reason: `font-chart` in `src/editor/commands/image-export.ts`, because the off-screen host is an element OpenChart renders into (`:82-86`, where `Preview.tsx` is already allowed); `style=` in `src/core/embed-folder.ts`, because the iframe snippet is text for the author's page, not a style prop (`:87-98`).

**Mount contract.** `mountVisualization(container, spec, options): MountedVisualization`, where `spec` is a `SupportedSpec` (`src/core/spec-kind.ts:6`). RFC 05's `LayerSpec` and `BarListSpec` did not land; when its remaining Should types widen `SupportedSpec`, they add a file here. It carries RFC 07's contract (`preview-contract.ts:14-64`) unchanged and adds what export and the embed need.

```ts
interface MountOptions {
  darkMode: DarkMode;                            // owned here, set by RFC 10
  interaction: 'read' | 'select' | 'edit';       // charts; tables: 'select' is column select (useTableColumnSelect)
  reader: boolean;                               // createReader in read mode; editor true, embed false (decision 8)
  selectionColor?: string;
  selectedElement?: ElementRef | null;           // a chart part or a table column, at mount
  onEdit?: (transaction: EditTransaction) => void;
  onSelect?: (element: ElementRef) => void;      // RFC 07; table column presses too
  onDeselect?: (element: ElementRef | null) => void;
  onPlacementToolChange?: (tool: AnnotationPlacementTool | null) => void;
  onDrawn?: (drawn: { layout: ChartLayout | null; width: number; height: number }) => void; // each draw, resize, replay
  onInspect?: (selection: ReaderSelection) => void; // reader output, and table row and map mark clicks as pins
  onError?: (message: string | null) => void;    // engine message on a failed draw, null after a good one
}
interface MountedVisualization {
  readonly kind: 'chart' | 'table' | 'map';
  readonly layout: ChartLayout | null;           // diagnoseChart input; null for tables and maps
  update(spec, options?: { selectedElement?: ElementRef | null }): void; // never remounts or replays (live typing);
                                                 // on failure destroys the renderer and reports through onError
  setInteraction(mode): void;                    // in place, reader started or stopped (useChartInteraction.ts:49-56)
  setDarkMode(mode: DarkMode): void;             // in place through OpenChart's setTheme (RFC 10 phase 5); no-op for the current mode; survives update, a failed update's fresh mount and replay
  select(element: ElementRef | null): void;      // ChartInstance.select / deselect, a no-op when not drawn
  setPlacementTool(tool: AnnotationPlacementTool | null): void;
  replay(): void;                                // chart: replayEntrance; table and map: remount
  clearReader(): void;
  whenDrawn(): Promise<void>;                    // document.fonts.ready, then the next draw
  size(): { width: number; height: number };     // the drawn figure, for largestScale and the iframe height
  export(request: { format: 'svg' | 'png' | 'jpg'; scale: 1 | 2 | 3; fonts?: ExportFont[] }): Promise<Blob | string>;
  destroy(): void;
}
```

`export` maps `svg` to `'svg-with-fonts'`, `scale` to `dpi`, passes `fonts` through, and logs each `onFontWarning` once with `console.warn`. A table exports with `state: 'initial'` as today, and refuses `jpg`, which `TableInstance` does not offer. `whenDrawn` and `onDrawn` rely on `data-oc-render-gen`, which `createChart` and `createGeoMap` set (`openchart-vanilla/dist/chunk-3PIM5QPR.js:8600`, `:10634`) and `createTable` does not (`index.js:4952` on); for tables they fire when `createTable` or `update` returns. The attribute is undocumented, so a documented drawn callback stays an RFC 21 item.

**Bundle build and output contract.** The runtime is a separate Vite build, not a second entry in the editor's build: a second `rollupOptions.input` shares chunks with the editor, so the embed's files would change with editor code and could not be pinned per published version (RFC 13). A library build alone cannot produce both outputs: the runtime needs ES code splitting for lazy table and map code, the loader must be a classic script. `scripts/build-embed.mjs` calls Vite's `build()` twice with `configFile: false`: an app build of `src/embed/runtime.ts` (ES, `entryFileNames: 'runtime.js'`, hashed chunks, `base: './'`), and a library build of `src/embed/loader.ts` (`iife`, one `embed.js`). It takes an `outDir` and writes a manifest:

```json
{ "runtime": "<sha256 of runtime/ and styles>", "loader": "embed.js", "entry": "runtime/runtime.js",
  "styles": "runtime/openchart.css",
  "files": [{ "path": "runtime/runtime.js", "bytes": 0, "gzip": 0 }] }
```

`styles` is `@opendata-ai/openchart-core/styles.css`, the sheet `src/main.tsx:2` loads. `package.json`'s `build` becomes `vite build && node scripts/build-embed.mjs dist/embed`, after Vite has emptied `dist`. For dev and Vitest, a plugin in `vite.config.ts` runs the script into `.vite/embed` (the existing `cacheDir`, never `dist`, which `vite build` empties and Playwright rebuilds), rebuilds when files under `src/mount`, `src/embed` or the `core` modules they import change, and serves it from middleware for any request path ending in `/embed/<file>`. The editor resolves `embed/files.json` against `document.baseURI`; phase 2's first lane proves the suffix match with a browser test that fetches it.

**The folder.** `embedFolder(input)` takes `{ document, runtimeFiles, styles, loader, fonts, fallback: { bytes, width, height }, csv, runtimeBase }` and returns paths under `<slug>/`, which the editor zips and RFC 13 stores as `published/{id}/{version}/`:

| Path | Contents |
| --- | --- |
| `index.html` | Title; `<link>` to the styles and `fonts/fonts.css`; a container holding the fallback `<img>` with the alt text; the `EmbedDocument` inline as `<script type="application/json" id="openstudio-chart">`; a comment that the page must be served over HTTP; `<script type="module" src="<runtimeBase>runtime.js">` |
| `embed.js` | The loader |
| `runtime/*` | Every runtime file and the stylesheet from `files.json` |
| `fonts/fonts.css`, `fonts/*.woff2` | `@font-face` per font with family, weight and style. Until RFC 10, Inter's bytes come from an `?url` import of `src/assets/InterVariable.woff2` |
| `fallback.png` | The chart, map or table at the reference width, 2x; a table draws its first page (`state: 'initial'`) |
| `data.csv` | Only when "Get the data" is on |

`runtimeBase` defaults to `runtime/`; RFC 13 can point it at one shared copy per runtime hash, and Test locally points it at the editor's own `embed/runtime/`. The fallback bytes and the reference width are inputs, so a caller without an editor supplies its own: the editor passes `state.width`, anything else `DEFAULT_EMBED_WIDTH` (640). The fallback stays a PNG from the live off-screen mount, the same path as image export. `renderStaticSVG` now draws tables too (`static.d.ts:42`), but measures text without the browser unless given `measureText`; RFC 13 makes its fallback with RFC 21's browser-free PNG.

The inline JSON is escaped: `<`, `>`, `&`, U+2028 and U+2029 become `\u` escapes, and every text value written into HTML is HTML-escaped. There is no separate `chart.json`: one reading path serves the folder and Test locally, and there is one request fewer.

`EmbedDocument` is `{ format: 'openstudio-embed', version: 1, runtime, title, alt, spec, darkMode, width, getTheData: boolean }`. `embedDocument` builds `spec` from the project's spec, not the preview-year spec, with:
- `data` replaced by `shippedData(project).rows` and `fields` cut to the shipped columns;
- a map's `points.data` projected onto the columns its point channels read (`longitude`, `latitude`, `size`, `color`, `text`, `textPriority`, `tooltip`, `key`, `time`; `GeoMapPointsLayer`, `openchart-core/dist/index.d.ts:6114-6138`, `GeoMapSpec.points` at `:6166`), which `shippedData` does not cover;
- `encoding.key`, a table's `rowKey` and `points.key` removed when their column is withheld. They carry identity for transitions and row ids, not anything drawn.

`alt` is `altTextOf(spec)` (`alt-text.ts:29-32`), else for a chart `generateAltText(spec, data)` (`index.d.ts:8152`), else the title and subtitle. `darkMode` is `project.theme.darkMode ?? 'off'`.

The runtime reads the inline document, mounts with `interaction: 'read'`, `reader: false` and the document's `darkMode`, replaces the fallback once `whenDrawn()` resolves, and posts `{ type: 'openstudio:height', height }` to its parent on size changes. With the reader off, readers get the engine's hover tooltips with the columns the author chose on Annotate, which is how RFC 07's tooltip test checks a published chart (`src/test/published-chart.ts:1-15`, `TooltipsSection.browser.test.tsx:81-91`). The loader handles each `div[data-openstudio]` not yet marked `data-openstudio-ready`. It marks it, so two loaders on one page don't mount twice, and creates a titled, borderless, full-width iframe at `new URL('index.html', withSlash(value))`. It accepts a message only when `event.source` is that iframe's window, `event.data.type` is `openstudio:height` and the height is finite, positive and at most 10,000 px. The loader does not sandbox the iframe. A host that adds `sandbox` must allow `allow-scripts allow-downloads allow-popups`.

**For RFC 13.** If published pages are served with a CSP `sandbox` and no `allow-same-origin`, the page has an opaque origin and its module scripts, stylesheet and fonts are cross-origin fetches. Those files then need `Access-Control-Allow-Origin: *`. The inline JSON is a data block, which `script-src` does not block.

### Project format and operations

No new fields. Image options are output settings, not chart content: editor state replaces `exportFormat` (`state.ts:31`, `:140`, `:180`, `:219`) with `imageOptions: ImageOptions` and an `imageOptionsChanged` action. Changes in `src/core/operations/publish.ts`:

| Name | Input | Refusal | Label |
| --- | --- | --- | --- |
| `published.turnOffGetTheData` (new) | `{}` | `OperationRefusedError` "Get the data is already off." | "Turn off Get the data" |
| `published.setGetTheData` (changed) | `{ columns }`, now at least one | `OperationInputError` "“columns” must name at least one column. Turn off Get the data instead." | unchanged |

Dark mode is RFC 10's `theme.setDarkMode`.

### Engine work

Used as is in 9.6.1:
- `ChartInstance.export('svg-with-fonts' | 'png' | 'jpg', options)` (`openchart-vanilla/dist/mount-types-7encAYLv.d.ts:379-385`); `GeoMapInstance.export` (`index.d.ts:300`); `TableInstance.export('svg' | 'png', TableExportOptions)` with `state` (`index.d.ts:740-761`), no JPG. Options carry `dpi`, `fonts: ExportFont[]` and `onFontWarning` (`mount-types-7encAYLv.d.ts:15-54`), released in 9.4.0 for tryopendata/openchart#147 and #148 (closed 2026-11-30). The page's `@font-face` rules are still read for any family not given in `fonts`, so Inter embeds today and RFC 10's uploaded fonts embed once it passes `themeAssets` bytes as `fonts`. The fonts variants inline the resolved theme as a style block; plain `'svg'` does not (`chunk-3PIM5QPR.js:6824-6845`), another reason SVG export moves to `svg-with-fonts`.
- Fixed size through `BaseChartSpec.width`/`height` (`openchart-core/dist/index.d.ts:5189-5191`). With `chromeLayout` omitted, notes grow the figure past the height (`:5147-5163`), so fixed presets also set `chromeLayout: 'subtract'`. Tables ignore a height (`static.d.ts:15`; the live table sizes to its rows), so fixed-height presets do not apply to them.
- `darkMode: 'auto' | 'force' | 'off'` on every mount (`mount-types-7encAYLv.d.ts:327`, table `index.d.ts:707`, map `:273`; `DarkMode` at core `:4361`); `auto` follows the reader's system setting.
- `ThemeConfig.colors.background` (core `:4400`, a `TokenValue`) set to `'transparent'`. `exportPNG` keeps transparency; `exportJPG` fills the background (`chunk-A5PULC2Q.js:312-319`), so JPG has no transparent option.
- Alt text: `TableSpec.a11y` and `GeoMapSpec.a11y` (core `:5454`, `:6141`).

| Need | Status (2026-11-30) |
| --- | --- |
| Table images | **Shipped in 9.3.0**: `TableInstance.export('svg' \| 'png')`, `renderStaticSVG` takes `TableSpec`. The editor already exports table PNGs; phase 1 adds SVG, phase 2 the table fallback image |
| Alt text on tables and maps | **Shipped**: `A11yDescriptionConfig` on both spec types |
| Font bytes in exports, family escaping | **Shipped in 9.4.0** (#147, #148) |
| An HTML table fallback (static HTML from a table spec, no script) | Open. `renderTable` (`index.d.ts:832`) needs a DOM and draws the interactive table; new RFC 21 item, no issue filed yet |
| A smaller runtime: separate entry points, so a chart page does not load map, table, graph and race code. Re-measured on 9.6.1 with esbuild, minified, gzip -9: `createChart` plus `createReader` is 881 KB (288 KB gzipped); adding `createTable` and `createGeoMap` gives 1,127 KB (373 KB); `createTable` alone 204 KB (68 KB). Entry points are still `.`, `./static`, `./story`, `./gif`, `./graph-3d`. The target is 150 KB | Open, RFC 21 Should; no issue filed yet |
| A documented drawn callback on every instance, in place of `data-oc-render-gen` | Open, RFC 21 Should; no issue filed yet |
| `'transparent'` background safe for label contrast and dark adaptation (`pickLabelColor` core `:7438`, `adaptTheme` `:7583`) | Verify in phase 1; file upstream with a repro if it fails, and keep the option off |
| PDF output | Not in 9.6.1; see Open decisions |

### Interface

The Publish aside is Checks, Embed, Image, then the footer, as in `project/Publish.dc.html`. Everything uses existing `src/ui` parts.

| Component or state | Follows |
| --- | --- |
| Embed section: the sentence about the folder; "Download embed", which is the screen's primary button through `primaryAction` (`'export'` now points at it); "Test locally" text button; Segmented "Code" (Responsive, Iframe) over `CodeBlock` "Embed code"; the help line | `project/Publish.dc.html`, Embed block |
| Responsive snippet `<div data-openstudio="https://YOUR-SITE/<slug>/">` with `<script async src=".../embed.js">`; iframe snippet with `title`, `width="100%"`, the measured height and `style="border:0"` | `project/Publish.dc.html`; iframe variant: `project/PublishVariants.dc.html` |
| Image section: Format (PNG, SVG, JPG); Size (Chart size at the preview width, Phone 320, Tablet 768, Desktop 1280, Social card 1200 × 630, Square 1080 × 1080, Custom width); Scale (1x, 2x, 3x); Background (Theme, Transparent); "Chart only, without title and footer"; secondary "Export image" with a file name and pixel size caption | `project/Publish.dc.html`, Image block |
| "Download data" text button after the published-data sentence; downloads `shippedData` rows as `<slug>.csv` | `project/PublishSized.dc.html`, `project/PublishVariants.dc.html` |
| Live thumbnail | no board yet; phase 1 ships the caption only |
| A table: JPG, Social card and Square disabled with their reasons ("Tables export as PNG or SVG.", "A table's height follows its rows. Choose a width."; proposed copy) | `project/PublishVariants.dc.html`, which still draws the old table refusal and is redrawn before phase 1's lane C starts |
| Scale past the limit: segment disabled, "Too large at 3x. Largest available: 2x" under Scale | `project/PublishVariants.dc.html` |
| Render error: both buttons disabled, "Fix the chart in Visualize to export it."; the paper keeps `RenderErrorNotice` | `project/RenderError.dc.html` for the notice; Publish controls: `project/PublishVariants.dc.html` |
| Download embed in progress ("Making embed…"), its failure, and the inline refusal | `project/PublishVariants.dc.html` |
| "Get the data" switch and column list | `project/PublishVariants.dc.html` (the hosted switch is on `project/PublishHosted.dc.html`) |
| The reader's page: fallback, dark mode, "Get the data" link, at any width down to a phone | `project/EmbedPage.dc.html`; only the chart, drawn by OpenChart |

Sizes: Chart size and the width presets render in a host with no fixed height, as the paper does, so the height is whatever the engine lays out at that width. The caption shows it. Social card and Square set both dimensions. The off-screen render reruns on each option change to measure the size for the caption and `largestScale`. `MAX_CANVAS_AREA` is 16,777,216 px (4096²), WebKit's limit and the smallest of the engines, applied everywhere. The defaults (Chart size, 2x, PNG) keep today's table export at twice the preview width.

DESIGN.md rules that apply: one primary button; verb labels; disabled controls give their reason in words; code in `type-code` inside `CodeBlock`; no native `<select>`. The embed page loads no editor CSS.

### Errors

| Failure | Kind | Surface |
| --- | --- | --- |
| The chart cannot be drawn | Standing (`state.renderError`) | Notice on the paper; buttons disabled with the caption |
| Format or size not available (table JPG, fixed-height presets) | Standing | Disabled segment with its reason |
| Image past `MAX_CANVAS_AREA` at a scale | Expected, computed before export | Disabled scale segment with its reason |
| Off-screen render or `export` throws | Unexpected | `exportFailed` notice, now "The image could not be made. Try again." (replacing `downloads.ts:9`); logged once |
| A font the export cannot embed (`onFontWarning`) | Degraded | `console.warn` once per family; the file downloads with the fallback font. RFC 10 owns telling the author |
| An explicit `published.columns` list leaves out a column the spec reads | Expected: `EmbedRefusedError` | Inline under Download embed: "The chart reads the Region column, which is not published. Publish it, or publish the columns the chart reads." Fix: `published.setColumns` |
| `files.json`, a runtime file or a font cannot be fetched, or the fallback render fails | Unexpected | `exportFailed` notice: "The embed could not be made. Reload the page and try again."; logged once with the path; no partial zip |
| Test locally's tab is blocked | Expected | Inline under the link: "Your browser blocked the new tab. Allow pop-ups for this site, then try again." |
| Copy fails | Expected | `CodeBlock`'s "Copy failed" |
| Reader side: scripts off, `file://`, or the mount throws | Standing for the reader | The fallback stays; the runtime logs once with "OpenStudio embed:" and the cause |

**Test locally.** `test-embed.ts` builds `index.html` with `embedFolder` itself, with `runtimeBase` set to the absolute URL of the editor's `embed/runtime/`, and the stylesheet, fonts and fallback as `blob:` URLs. It opens the page as a `blob:` URL in a new tab. Relative URLs inside a `blob:` document do not resolve, which is why every reference is absolute. Lazy chunks resolve against `runtime.js`'s own absolute URL. The tab is opened without `noopener`: with `noopener`, `window.open` always returns null, so a blocked tab could not be told apart. The code then sets `opener = null` on the new window. Blob URLs are revoked when the editor leaves the chart.

## Testing

Node tests:
- `export-options.test.ts`: chart only drops `chrome.eyebrow`, `title`, `subtitle`, `source`, `byline`, `footer` and the `title`/`subtitle` sugar and keeps the rest equal; fixed presets set `width`, `height` and `chromeLayout: 'subtract'`; width presets set none; transparent sets only the background; `fileName` for punctuation, a non-Latin title and an empty title ("chart"); `largestScale` at the limit and one pixel past it.
- `embed-document.test.ts`: the whole document for a chart with a withheld column (rows, `fields`, alt); a withheld key: `encoding.key` gone and the document builds; the refusal for an explicit list that omits a read column (the near miss); a map whose `points.data` carries an unread column, projected away; "Get the data" on and off; the preview year ignored; a table's authored alt, and its title and subtitle without one.
- `embed-folder.test.ts`: the exact path list under `<slug>/`, with and without `data.csv`; `index.html` with `</script>`, U+2028 and `&` in a cell and `<` in the title and alt text, escaped; the `runtimeBase` override.
- `operations/publish.test.ts`: `turnOffGetTheData` result, label and refusal; `setGetTheData([])` refusal.

Browser tests (`renderStudio`; downloads captured with `captureProjectDownload`, `src/test/document-menu.ts:33-43`):
- Image: PNG, Social card, 2x on a chart with notes: the file is named from the title and is 2400 × 1260 px. Chart only on a titled chart: the SVG has no title text but keeps its axis labels. A table's SVG export holds every first-page cell; its JPG, Social card and Square segments are disabled with their reasons. Change the preview year after choosing a size, then export: the image follows the new year. An off-screen render failure shows the new sentence on one surface.
- Download data: the CSV holds every shipped column and row, named from the title.
- Migrated assertions, each kept with its new control:
  - `publish.browser.test.tsx:47`: "SVG selected" on the deep link becomes PNG checked in Format (decision 4's default).
  - `:95`: the format radios (SVG, PNG, CSV for charts; PNG and CSV, PNG checked, for tables) become Format radios (PNG, SVG, JPG) and the table's disabled JPG.
  - `:112`: "Export" in the "Export" group, `openchart.csv` and "Your CSV export is ready." become "Download data", `<slug>.csv` and the same full-row assertions.
  - `export-failure.browser.test.tsx`: the sentence (`:21`), the `Export failed.` log (`:23`), `openchart.svg` (`:28`) and "Your SVG export is ready." (`:29`) become "Export image", the new sentence and the title-based name.
  - `e2e/support/publish.ts:17-26` `exportAs` moves to the Image controls and "Download data". Its callers keep their checks: `e2e/studio.spec.ts:76` (SVG after reload), `:127` (preview geometry), `:129` (CSV of every row while previewing 2021), `:147` (map PNG background), and `e2e/table-export.spec.ts:24`, `:31` (first page at twice the preview width; all rows taller).
- Canvas: the existing canvas, edit, reader, selection, placement, replay (`replay.browser.test.tsx`, `preview-regressions.browser.test.tsx`), live typing (`live-typing.browser.test.tsx`), table column select (`table-header-select.browser.test.tsx`) and preview contract (`preview-contract.browser.test.tsx`) tests pass unchanged after `Preview` moves onto `mount`.
- Download embed: unzip with fflate. Assert the full path list, that a withheld column in the project is absent from every file (for a chart, and for a map with a points layer), and that the snippet names the slug. A table's folder has a `fallback.png` the browser decodes at twice the reference width. Also the inline refusal message, and the notice when `embed/files.json` returns 404 (a fetch route the test controls, not a mocked module).
- Test locally: a cell holding `</script><img src=x onerror=...>` opens a tab whose chart draws and whose page runs no injected code; a blocked `window.open` shows the inline message.
- Runtime in Vitest browser mode from an inline document: draws, replaces the fallback, posts a height, keeps the fallback when the document is broken, follows `prefers-color-scheme` under `auto`, and shows the authored tooltip on hover. The loader ignores a message from another frame, an unknown type and an infinite height, and a second loader does not mount twice.

Playwright, in `e2e/embed.spec.ts` (the one `studio-desktop` project). Each case names its boundary:
- Built runtime across origins and hosts: serve the unzipped download from a plain static server at the root and at a subpath, and from a server emulating object storage (exact paths only, no directory index, no redirects). On a host page on a second origin, the chart draws, the iframe height matches its content, and a 390px host width redraws it at phone width.
- No-script fallback: with JavaScript disabled, the fallback image and alt text show.
- Fidelity: a screenshot of the embed at the preview width matches the editor's paper at that width within an anti-aliasing tolerance.
- Deployment wiring, which is the test for the build script: `dist/embed/files.json` exists, every listed file is served, the page's computed styles show OpenChart's stylesheet applied (an `.oc-` element with a rule only that sheet sets), and gzip sizes are under the ratchet budget.

Each new test is watched failing once by breaking its behavior (for example, restoring `spec.data` in place of shipped rows, or dropping the `<link>` to the stylesheet), and the handback names what was broken.

## Phases

1. **Mount module, sized image export and Download data.** A user downloads PNG, SVG or JPG of a chart or map, or PNG or SVG of a table, at a preset or custom size, scale, background and chart only, named from the title, and downloads the shipped rows as CSV. First a contracts commit: `MountOptions`, `MountedVisualization`, `ImageOptions` and the state action. Lanes:
   - A: `src/mount/` (from `editor/canvas/mountRenderer.ts`, `preview-export.ts`, `useTableDefaultSort.ts`, `useReplay.ts` and the reader half of `useChartInteraction.ts`, all removed or reduced), `Preview.tsx`, `preview-contract.ts`, `useTableColumnSelect.ts`, `useControlledSelection.ts`, `editor/commands/downloads.ts` and `image-export.ts`, in one lane because removing `export` from `PreviewHandle` breaks `downloads.ts`.
   - B: `core/export-options.ts`.
   - C: `ImageSection.tsx`, `PublishedData.tsx`, the state change in `editor/state/`, and the migrated tests.
2. **Download embed and Test locally.** A user downloads the folder, checks it in a new tab, uploads it, and pastes either snippet; readers get a responsive, interactive chart, map or table with a fallback image, the table's image included (moved here from phase 4, since 9.3.0 draws it). First a contracts commit: `EmbedDocument`, the `files.json` type and the `embedFolder` signature. Lanes:
   - A: `src/embed/`, `scripts/build-embed.mjs` and the Vite plugin.
   - B: `core/embed-document.ts` and `core/embed-folder.ts`.
   - C: `EmbedSection.tsx`, `embed-download.ts` and `test-embed.ts`.
   - D: `e2e/embed.spec.ts`.
3. **Get the data and URL parameters.** A user turns on "Get the data" with its columns, and readers can use `plain`, `transparent`, `dark` and `static`. Lanes:
   - A: `runtime.ts` (the Get the data link and the URL parameters, in one lane because both edit it).
   - B: the operations and the switch in `EmbedSection.tsx`.
4. **After RFC 10 and the RFC 21 HTML table item.** The embed carries the chart's dark mode; exports pass the theme's uploaded fonts from `themeAssets` as `fonts`, and the folder writes them into `fonts.css`; the HTML table fallback replaces the table image once OpenChart can produce it. Each is a small lane in the files above.

The product plan has the HTML table fallback as a Must. It stays in phase 4 (decision 6) because nothing produces a static HTML table without a script; until then a table's fallback is its first-page image with the alt text, which phase 2 ships.

## Alternatives considered

- **A second entry in the editor's build.** Shared chunks tie the embed's files to editor code and defeat per-version pinning.
- **`renderStaticSVG` for images and the fallback.** No DOM needed, and it draws tables now, but text measures without the browser unless given `measureText`. The live off-screen mount keeps one drawing path.
- **Exporting from the visible preview.** It cannot produce a size other than the paper's.
- **Keeping `mountRenderer.ts` in `editor/canvas/` and importing it from the runtime.** The runtime would depend on the editor folder, against `docs/architecture.md`'s direction, and the editor's chunks would follow it into the embed.
- **A web component.** Out of scope per the product plan.
- **One self-contained HTML file.** Fonts and the fallback inlined as base64 make every chart several times larger. With `runtime/` separate and `runtimeBase` an input, RFC 13 can store one runtime per hash; a single file cannot share anything.
- **A `chart.json` beside `index.html`.** A second reading path and one more request.

## Risks

- The runtime is about twice the size target before any of our code (288 KB gzipped for a chart on 9.6.1, up from 280 KB on 9.2.2). Ship with the measured size as a ratchet and land the RFC 21 item.
- Maps carry their TopoJSON inside the spec (`src/samples/patterns.ts:2`, `world-atlas/countries-110m.json`), so a world map's page holds the whole topology. A geography reference is RFC 08's.
- The off-screen render must have the chart font loaded before export; `whenDrawn` waits on `document.fonts.ready`.
- Removing a withheld key can make an embed's transitions match rows by position. It affects motion only, and only when the author withheld the key.
- Moving the hooks' logic into `mount/` can break live typing or selection in ways only a timing case shows. Lane A runs every canvas test listed under Testing before its handback.

## Open decisions

Decided 2026-11-29, under the user's direction to take the conventional default where one exists: all seven recommendations stand. The 2026-11-30 refresh changed two numbers or details inside them, marked below, and added decision 8.

1. **Runtime size.** Ship v1 at about 290 KB gzipped (re-measured on 9.6.1; 280 KB on 9.2.2) with a ratchet in CI, or hold the embed until OpenChart splits its entry points. Recommended: ship. The ratchet lowers when OpenChart splits.
2. **CSV.** Recommended and planned in phase 1: "Download data" beside the published-data sentence instead of a format in the Image card.
3. **PDF.** Recommended: out of v1; vector PDF later as an OpenChart export.
4. **Image settings per chart.** Recommended: not saved; they reset to Chart size, 2x, Theme, PNG.
5. **Project file in the zip.** Recommended: no; it would publish the source data.
6. **HTML table fallback.** The product plan's Must, held to phase 4 because nothing produces a static HTML table. Recommended: accept the hold rather than serializing the live table's DOM into the page. Changed 2026-11-30: the interim fallback is now the table's first-page image with its alt text (9.3.0), not the title and alt text alone.
7. **Site address.** The snippet's `https://YOUR-SITE/<slug>/` makes the author hand-edit code before pasting it, the weakest step in the browser-only path to an embed (product review of the boards, 2026-11-29). Recommended: a "Site address" field in the Embed card, remembered per browser like the library settings, that fills the snippet; empty keeps the placeholder. It is an editor preference, not part of the chart, so it needs no operation. On a server RFC 13 replaces it with the real published URL. `project/Publish.dc.html` draws the recommended default, and its note names this decision.
8. **Reader or tooltips in the embed** (new, 2026-11-30). This RFC first mounted the embed with the reader on. RFC 07 shipped authored tooltips and checks them on a reader-less mount, because the reader replaces hover tooltips (`TooltipsSection.browser.test.tsx:81`). Recommended: reader off in the embed, so readers see the tooltips the author chose; the editor keeps its reader. The alternative needs an OpenChart change so one mount shows both.
