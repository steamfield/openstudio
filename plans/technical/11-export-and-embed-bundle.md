# RFC 11 technical design: Export and embed bundle

> **Status:** REVIEWED (2026-11-29, devil's-advocate)
> **Product plan:** [11 Export and the self-contained embed](../11-export-and-embed-bundle.md)
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Publish` (Publish, browser only); `PublishHosted` (Publish, on a server); `RenderError` (Chart could not be drawn); `PublishSized` (Publish, image at a social card size); `PublishVariants` (Publish variants: iframe, progress, refusals); `EmbedPage` (The reader's embed page); `PhoneSheets` (Chart type, Annotate and Publish on a phone).
> **Depends on:** RFC 20 (done: `shippedData`, the published-data policy). RFCs 05, 06 and 07 land first, so phase 1 extracts mounting from whatever they have added to `Preview.tsx` by then, including RFC 07's selection and layout contract (`plans/technical/07-annotations-and-text.md`, "Mount contract"). This RFC lands before RFC 10 and owns `src/mount/`, its `darkMode` option and the switch of SVG export to `svg-with-fonts`; RFC 10 (`plans/technical/10-themes-and-branding.md`) consumes them, writes `spec.theme` and `project.theme.darkMode`, and supplies font files through `themeAssets(project)` as `{ family, weight, style, bytes }`. Until RFC 10 lands, the embed uses `spec.theme` as stored today, `darkMode: 'off'` and Inter. RFC 21: table images and static tables (existing), plus two new items below.
> **Written against:** main at bde4f6f, OpenChart 9.2.2

## Summary

Chart mounting moves out of React into `src/mount/`, one module that the editor canvas, the image export, RFC 10's theme sheet and the embed runtime all call, so every output is drawn by the same code. Image export renders an off-screen copy at the requested size through that module, with spec changes from a pure core function. "Download embed" zips a folder whose layout comes from a pure core function: a page with the chart document inline (shipped rows only), the runtime and loader from a separate Vite build, OpenChart's stylesheet, the fonts and a fallback image; RFC 13 stores the same folder.

## Current state

- Export is the "Export" section of the Publish aside: a Segmented of SVG, PNG and CSV (CSV only for a table) and one button (`src/steps/publish/ExportSection.tsx:16-37`, `src/steps/publish/export-formats.ts:6-16`); the format is `exportFormat` in editor state (`src/editor/state/state.ts:23`, `:104`). The button's variant comes from `primaryAction` (`src/editor/state/selectors.ts:12`, `:140-153`).
- `exportAs` asks the visible preview for the file and names it `openchart.<format>` (`src/editor/commands/downloads.ts:21-32`, `:47`). Failure logs once and shows "The export could not be made. Switch to preview and try again." (`downloads.ts:9`, `:52-55`).
- `PreviewHandle.export` calls `export('svg')` or `export('png')` with no options (`src/editor/canvas/Preview.tsx:95-103`); tables refuse all but CSV (`:98`).
- The mount (`Preview.tsx:116-190`, updates `:191-227`) picks `createTable`, `createGeoMap` or `createChart`, wires the reader (`:161-164`), the edit callback (`:130-137`), row and mark clicks (`:122-129`, `:142-153`), reads `layout` for `diagnoseChart` (`:74`), clears the reader (`:105`), watches `data-oc-render-gen` (`:177-181`), and hard-codes `darkMode: 'off'` (`:144`, `:152`, `:156`).
- The canvas exports what the paper shows: `selectPreviewSpec` filters rows to the preview year (`selectors.ts:85-102`), and the toolbar says image exports follow that year (`src/editor/CanvasToolbar.tsx:35-36`). Width presets are Phone 320, Tablet 768, Desktop 1280 (`:27-31`).
- `shippedData(project)` (`src/core/shipped-data.ts:212-240`) returns shipped columns and rows. A key column is dropped before the policy unless drawn (`:215-221`), while `compose` always writes `encoding.key` when there is a row key (`src/core/chart-type.ts:98-99`). Map `points.data` is not read at all (`:178-185`). An empty `getTheData` list still counts as on (`:229-238`); `published.setGetTheData` accepts one (`src/core/operations/publish.ts:102-110`).
- The theme is `clarity` written into `spec.theme` (`src/core/new-chart.ts:29`). OpenChart's stylesheet is imported by the app (`src/main.tsx:2`). Inter is declared at `src/styles/app.css:205-211`.
- fflate already writes backup zips (`src/charts/backup.ts:3`, `:78`). `CodeBlock` copies and shows "Copy failed" (`src/ui/CodeBlock.tsx:6-24`).
- One Vite app build (`vite.config.ts:7`, `base: './'`, `cacheDir: '.vite'`); Vitest's browser project extends it (`vitest.config.ts`). CI runs e2e against the build under `/openstudio/` (`.github/workflows/ci.yml`), and Playwright builds before serving (`playwright.config.ts`, `webServer`).

## Design

### Modules and boundaries

| Module | Holds | May import |
| --- | --- | --- |
| `src/mount/` (new) | `mountVisualization` (contract below); chart, bar list, table and map paths in separate files so the runtime loads them lazily; `export.ts` maps plain export requests onto OpenChart's `export` | OpenChart packages, `core` |
| `src/editor/canvas/Preview.tsx` | A thin React wrapper over `mount`; `PreviewHandle` keeps `clearSelection` and gains RFC 07's `select` | `mount` |
| `src/core/export-options.ts` | `ImageOptions`, size presets, `imageSpec(spec, options)`, `fileName(title, ext)`, `largestScale(width, height)`, `MAX_CANVAS_AREA` | `openchart-core` and `openchart-engine` only (`src/core/core-boundary.test.ts:12-16`); returns plain values |
| `src/core/embed-document.ts` | `EmbedDocument`, `embedDocument(project, input)`, `readEmbedDocument(json)`, `EmbedRefusedError` | `core` |
| `src/core/embed-folder.ts` | `embedFolder(input)`: every path and its contents, the generated `index.html`, the two snippets, the inline-JSON escaper | `core` |
| `src/embed/` (new) | `runtime.ts` (the page script), `loader.ts` (`embed.js`) | `mount`; from `core` only `embed-document.ts` and `export-options.ts` |
| `src/editor/commands/image-export.ts`, `embed-download.ts`, `test-embed.ts` | Off-screen render and export; fetching runtime files, building and zipping the folder; opening Test locally | `mount`, `core`, `shared`, fflate |
| `src/steps/publish/` | `ImageSection.tsx` (replaces `ExportSection.tsx` and `export-formats.ts`), `EmbedSection.tsx`, the "Download data" button in `PublishedData.tsx` | as today |

`docs/architecture.md` gains `mount/` (imports `core`) and `embed/` (nothing imports it but the build), and `mount` joins the import lists of `editor/` and RFC 10's `theme-editor/`. Design-rules exceptions the change adds to `src/styles/design-rules.test.ts`, each with its reason: `font-chart` in `src/editor/commands/image-export.ts`, because the off-screen host is an element OpenChart renders into (`:81-85`); `style=` in `src/core/embed-folder.ts`, because the iframe snippet is text for the author's page, not a style prop (`:86-91`).

**Mount contract.** `mountVisualization(container, spec, options): MountedVisualization`, where `spec` is a `SupportedSpec` plus RFC 05 phase 4's `LayerSpec` and `BarListSpec`.

```ts
interface MountOptions {
  darkMode: DarkMode;                           // owned here, set by RFC 10
  interaction: 'read' | 'select' | 'edit';      // charts; 'select' with reader on is RFC 06 phase 4 (RFC 21 selection mode)
  reader: boolean;                              // createReader beside the chart; today only when not editing
  handlers?: ChartEventHandlers;                // every OpenChart MountOptions handler, passed through unchanged
  onEdit?: (transaction: EditTransaction) => void;
  onSelect?: (element: ElementRef) => void;     // RFC 07, edit mode
  onDeselect?: (element: ElementRef) => void;   // RFC 07
  onDrawn?: (layout: ChartLayout) => void;      // RFC 07: after each successful draw, update or re-render (data-oc-render-gen)
  onInspect?: (selection: ReaderSelection) => void; // reader output, and table row and map mark clicks as pinned rows
  onError?: (message: string | null) => void;   // engine message on a failed draw, null after a good one
}
interface MountedVisualization {
  readonly kind: 'chart' | 'barlist' | 'table' | 'map';
  readonly layout: ChartLayout | null;          // diagnoseChart input (Preview.tsx:74); null for tables and maps
  update(spec): void;                           // on failure destroys the renderer and reports through onError (Preview.tsx:217-226)
  select(element: ElementRef | null): void;     // RFC 07: ChartInstance.select / deselect, a no-op when not drawn
  clearReader(): void;                          // Preview.tsx:105
  whenDrawn(): Promise<void>;                   // document.fonts.ready, then the next render generation
  size(): { width: number; height: number };    // the drawn SVG, for largestScale and the iframe height
  export(request: { format: 'svg' | 'png' | 'jpg'; scale: 1 | 2 | 3 }): Promise<Blob | string>; // svg → 'svg-with-fonts', scale → dpi
  destroy(): void;
}
```

`whenDrawn` and `onDrawn` rely on `data-oc-render-gen`, which `createChart` and `createGeoMap` set (`openchart-vanilla/dist/chunk-YFPPEWXZ.js:8046`, `:10036`) and `createTable` does not (`index.js:4871`); for tables they resolve when `createTable` or `update` returns. The attribute is undocumented, so a documented drawn callback is a new RFC 21 item.

**Bundle build and output contract.** The runtime is a separate Vite build, not a second entry in the editor's build: a second `rollupOptions.input` shares chunks with the editor, so the embed's files would change with editor code and could not be pinned per published version (RFC 13). A library build alone cannot produce both outputs: the runtime needs ES code splitting for lazy table and map code, the loader must be a classic script. `scripts/build-embed.mjs` calls Vite's `build()` twice with `configFile: false`: an app build of `src/embed/runtime.ts` (ES, `entryFileNames: 'runtime.js'`, hashed chunks, `base: './'`), and a library build of `src/embed/loader.ts` (`iife`, one `embed.js`). It takes an `outDir` and writes a manifest:

```json
{ "runtime": "<sha256 of runtime/ and styles>", "loader": "embed.js", "entry": "runtime/runtime.js",
  "styles": "runtime/openchart.css",
  "files": [{ "path": "runtime/runtime.js", "bytes": 0, "gzip": 0 }] }
```

`styles` is `@opendata-ai/openchart-core/styles.css`, the sheet `src/main.tsx:2` loads. `package.json`'s `build` becomes `vite build && node scripts/build-embed.mjs dist/embed`, after Vite has emptied `dist`. For dev and Vitest, a plugin in `vite.config.ts` runs the script into `.vite/embed` (the existing `cacheDir`, never `dist`, which `vite build` empties and Playwright rebuilds), rebuilds when files under `src/mount` or `src/embed` change, and serves it from middleware for any request path ending in `/embed/<file>`. The editor resolves `embed/files.json` against `document.baseURI`; the middleware's suffix match covers the app page and Vitest's test iframe, and phase 2's first lane proves it with a browser test that fetches it.

**The folder.** `embedFolder(input)` takes `{ document, runtimeFiles, styles, loader, fonts, fallback: { bytes, width, height }, csv, runtimeBase }` and returns paths under `<slug>/`, which the editor zips and RFC 13 stores as `published/{id}/{version}/`:

| Path | Contents |
| --- | --- |
| `index.html` | Title; `<link>` to the styles and `fonts/fonts.css`; a container holding the fallback `<img>` with the alt text; the `EmbedDocument` inline as `<script type="application/json" id="openstudio-chart">`; a comment that the page must be served over HTTP; `<script type="module" src="<runtimeBase>runtime.js">` |
| `embed.js` | The loader |
| `runtime/*` | Every runtime file and the stylesheet from `files.json` |
| `fonts/fonts.css`, `fonts/*.woff2` | `@font-face` per font with family, weight and style. Until RFC 10, Inter's bytes come from an `?url` import of `src/assets/InterVariable.woff2` |
| `fallback.png` | The chart at the reference width, 2x |
| `data.csv` | Only when "Get the data" is on |

`runtimeBase` defaults to `runtime/`; RFC 13 can point it at one shared copy per runtime hash, and Test locally points it at the editor's own `embed/runtime/`. The fallback bytes and the reference width are inputs, so a caller without an editor supplies its own: the editor passes the preview width (`state.width`), and anything else passes `DEFAULT_EMBED_WIDTH` (640). The fallback stays a PNG. An inline SVG from `renderStaticSVG` would let a server make it, but it lays out text without the browser and has no tables; RFC 13 makes its fallback with RFC 21's browser-free PNG.

The inline JSON is escaped: `<`, `>`, `&`, U+2028 and U+2029 become `\u` escapes, and every text value written into HTML is HTML-escaped. There is no separate `chart.json`: one reading path serves the folder and Test locally, and there is one request fewer.

`EmbedDocument` is `{ format: 'openstudio-embed', version: 1, runtime, title, alt, spec, darkMode, width, getTheData: boolean }`. `embedDocument` builds `spec` from the project's spec, not the preview-year spec, with:
- `data` replaced by `shippedData(project).rows` and `fields` cut to the shipped columns;
- a map's `points.data` projected onto the columns its point channels read (`longitude`, `latitude`, `size`, `color`, `text`, `textPriority`, `tooltip`, `key`, `time`; `GeoMapPointsLayer`, `openchart-core/dist/index.d.ts:6056-6080`, `GeoMapSpec.points` at `:6106`), which `shippedData` does not cover;
- `encoding.key`, a table's `rowKey` and `points.key` removed when their column is withheld. They carry identity for transitions and row ids, not anything drawn.

`alt` is the chart's `a11y.description` or `description`, else `generateAltText(spec, data)` (`index.d.ts:8057`). Tables and maps have no alt field (RFC 07's new RFC 21 item), so they use the title and subtitle until it lands. `darkMode` is `project.theme.darkMode ?? 'off'`.

The runtime reads the inline document, mounts with `interaction: 'read'`, `reader: true` and the document's `darkMode`, replaces the fallback once `whenDrawn()` resolves, and posts `{ type: 'openstudio:height', height }` to its parent on size changes. The loader handles each `div[data-openstudio]` not yet marked `data-openstudio-ready`. It marks it, so two loaders on one page don't mount twice, and creates a titled, borderless, full-width iframe at `new URL('index.html', withSlash(value))`. It accepts a message only when `event.source` is that iframe's window, `event.data.type` is `openstudio:height` and the height is finite, positive and at most 10,000 px. The loader does not sandbox the iframe. A host that adds `sandbox` must allow `allow-scripts allow-downloads allow-popups`.

**For RFC 13.** If published pages are served with a CSP `sandbox` and no `allow-same-origin`, the page has an opaque origin and its module scripts, stylesheet and fonts are cross-origin fetches. Those files then need `Access-Control-Allow-Origin: *`. The inline JSON is a data block, which `script-src` does not block.

### Project format and operations

No new fields. Image options are output settings, not chart content: editor state replaces `exportFormat` with `imageOptions: ImageOptions` and an `imageOptionsChanged` action. Changes in `src/core/operations/publish.ts`:

| Name | Input | Refusal | Label |
| --- | --- | --- | --- |
| `published.turnOffGetTheData` (new) | `{}` | `OperationRefusedError` "Get the data is already off." | "Turn off Get the data" |
| `published.setGetTheData` (changed) | `{ columns }`, now at least one | `OperationInputError` "“columns” must name at least one column. Turn off Get the data instead." | unchanged |

Dark mode is RFC 10's `theme.setDarkMode`.

### Engine work

Used as is in 9.2.2:
- Instance `export('png' | 'jpg', { dpi })` and `export('svg-with-fonts')` (`openchart-vanilla/dist/mount-types-4oslcIi9.d.ts:337-343`); `GeoMapInstance.export` (`index.d.ts:300`). `svg-with-fonts` embeds only fonts declared with a `.woff2` `url(...)` source (`chunk-LLSOV2O3.js:76`), so Inter and the built-in fonts embed today; fonts RFC 10 registers from uploaded bytes reach SVG and PNG exports only after tryopendata/openchart#147 and #148 ship. The embed folder is unaffected, since its `fonts.css` is written from `themeAssets` bytes.
- Fixed size through `BaseChartSpec.width`/`height`. With `chromeLayout` omitted, notes grow the figure past the height (`openchart-core/dist/index.d.ts:5092-5107`), so fixed presets also set `chromeLayout: 'subtract'`.
- `darkMode: 'auto' | 'force' | 'off'` on every mount (`mount-types-4oslcIi9.d.ts:299`, `DarkMode` at `index.d.ts:4317`); `auto` follows the reader's system setting.
- `ThemeConfig.colors.background` (`index.d.ts:4356`) set to `'transparent'`. `exportPNG` keeps transparency; `exportJPG` fills the background (`chunk-LLSOV2O3.js`, `exportJPG`), so JPG has no transparent option.

Must land in OpenChart:

| Need | Status |
| --- | --- |
| Table images and a static table for the fallback (`TableInstance.export` is CSV only, `index.d.ts:703`; `StaticSpec` has no table, `static.d.ts:25`) | RFC 21, existing |
| Alt text on tables and maps | RFC 21, new item from RFC 07 |
| A smaller runtime: separate entry points, so a chart page does not load map, table, graph and race code. Measured with esbuild, minified: `createChart` plus `createReader` is 855 KB (280 KB gzipped); adding `createTable` and `createGeoMap` gives 355 KB gzipped. The target is 150 KB | **New RFC 21 item** |
| A documented drawn callback on every instance, in place of `data-oc-render-gen` | **New RFC 21 item** |
| `'transparent'` background safe for label contrast and dark adaptation (`pickLabelColor`, `adaptTheme`) | Verify in phase 1; file upstream with a repro if it fails, and keep the option off |
| PDF output | Not in 9.2.2; see Open decisions |

### Interface

The Publish aside is Checks, Embed, Image, then the footer, as in `project/Publish.dc.html`. Everything uses existing `src/ui` parts.

| Component or state | Follows |
| --- | --- |
| Embed section: the sentence about the folder; "Download embed", which is the screen's primary button through `primaryAction` (`'export'` now points at it); "Test locally" text button; Segmented "Code" (Responsive, Iframe) over `CodeBlock` "Embed code"; the help line | `project/Publish.dc.html`, Embed block |
| Responsive snippet `<div data-openstudio="https://YOUR-SITE/<slug>/">` with `<script async src=".../embed.js">`; iframe snippet with `title`, `width="100%"`, the measured height and `style="border:0"` | `project/Publish.dc.html`; iframe variant: `project/PublishVariants.dc.html` |
| Image section: Format (PNG, SVG, JPG); Size (Chart size at the preview width, Phone 320, Tablet 768, Desktop 1280, Social card 1200 × 630, Square 1080 × 1080, Custom width); Scale (1x, 2x, 3x); Background (Theme, Transparent); "Chart only, without title and footer"; secondary "Export image" with a file name and pixel size caption | `project/Publish.dc.html`, Image block |
| "Download data" text button after the published-data sentence; downloads `shippedData` rows as `<slug>.csv` | `project/PublishSized.dc.html`, `project/PublishVariants.dc.html` |
| Live thumbnail | no board yet; phase 1 ships the caption only |
| Disabled format with its reason (table: "Tables export as images once table rendering lands. Use the embed or Download data.") | `project/PublishVariants.dc.html` |
| Scale past the limit: segment disabled, "Too large at 3x. Largest available: 2x" under Scale | `project/PublishVariants.dc.html` |
| Render error: both buttons disabled, "Fix the chart in Visualize to export it."; the paper keeps `RenderErrorNotice` | `project/RenderError.dc.html` for the notice; Publish controls: `project/PublishVariants.dc.html` |
| Download embed in progress ("Making embed…"), its failure, and the inline refusal | `project/PublishVariants.dc.html` |
| "Get the data" switch and column list | `project/PublishVariants.dc.html` (the hosted switch is on `project/PublishHosted.dc.html`) |
| Publish content in the phone sheet (editor phone layout: out of scope, see README decision 2026-11-30) | `project/Phone.dc.html` for the sheet; content: `project/PhoneSheets.dc.html` |
| The reader's page: fallback, dark mode, "Get the data" link | `project/EmbedPage.dc.html`; only the chart, drawn by OpenChart |

Sizes: Chart size and the width presets render in a host with no fixed height, as the paper does, so the height is whatever the engine lays out at that width, the same as the canvas. The caption shows it. Social card and Square set both dimensions. The off-screen render reruns on each option change to measure the size for the caption and `largestScale`. `MAX_CANVAS_AREA` is 16,777,216 px (4096²), WebKit's limit and the smallest of the engines, applied everywhere.

DESIGN.md rules that apply: one primary button; verb labels; disabled controls give their reason in words; code in `type-code` inside `CodeBlock`; no native `<select>`. The embed page loads no editor CSS.

### Errors

| Failure | Kind | Surface |
| --- | --- | --- |
| The chart cannot be drawn | Standing (`state.renderError`) | Notice on the paper; buttons disabled with the caption |
| Format not available (table image) | Standing | Disabled segment with its reason |
| Image past `MAX_CANVAS_AREA` at a scale | Expected, computed before export | Disabled scale segment with its reason |
| Off-screen render or `export` throws | Unexpected | `exportFailed` notice, now "The image could not be made. Try again." (replacing `downloads.ts:9`); logged once |
| An explicit `published.columns` list leaves out a column the spec reads | Expected: `EmbedRefusedError` | Inline under Download embed: "The chart reads the Region column, which is not published. Publish it, or publish the columns the chart reads." Fix: `published.setColumns` |
| `files.json`, a runtime file or a font cannot be fetched, or the fallback render fails | Unexpected | `exportFailed` notice: "The embed could not be made. Reload the page and try again."; logged once with the path; no partial zip |
| Test locally's tab is blocked | Expected | Inline under the link: "Your browser blocked the new tab. Allow pop-ups for this site, then try again." |
| Copy fails | Expected | `CodeBlock`'s "Copy failed" |
| Reader side: scripts off, `file://`, or the mount throws | Standing for the reader | The fallback stays; the runtime logs once with "OpenStudio embed:" and the cause |

**Test locally.** `test-embed.ts` builds `index.html` with `embedFolder` itself, with `runtimeBase` set to the absolute URL of the editor's `embed/runtime/`, and the stylesheet, fonts and fallback as `blob:` URLs. It opens the page as a `blob:` URL in a new tab. Relative URLs inside a `blob:` document do not resolve, which is why every reference is absolute. Lazy chunks resolve against `runtime.js`'s own absolute URL. The tab is opened without `noopener`: with `noopener`, `window.open` always returns null, so a blocked tab could not be told apart. The code then sets `opener = null` on the new window. No `postMessage` is involved. Blob URLs are revoked when the editor leaves the chart.

## Testing

Node tests:
- `export-options.test.ts`: chart only drops `chrome.eyebrow`, `title`, `subtitle`, `source`, `byline`, `footer` and the `title`/`subtitle` sugar and keeps the rest equal; fixed presets set `width`, `height` and `chromeLayout: 'subtract'`; width presets set none; transparent sets only the background; `fileName` for punctuation, a non-Latin title and an empty title ("chart"); `largestScale` at the limit and one pixel past it.
- `embed-document.test.ts`: the whole document for a chart with a withheld column (rows, `fields`, alt); a withheld key: `encoding.key` gone and the document builds; the refusal for an explicit list that omits a read column (the near miss); a map whose `points.data` carries an unread column, projected away; "Get the data" on and off; the preview year ignored; a table's alt from title and subtitle.
- `embed-folder.test.ts`: the exact path list under `<slug>/`, with and without `data.csv`; `index.html` with `</script>`, U+2028 and `&` in a cell and `<` in the title and alt text, escaped; the `runtimeBase` override.
- `operations/publish.test.ts`: `turnOffGetTheData` result, label and refusal; `setGetTheData([])` refusal.

Browser tests (`renderStudio`; downloads captured by spying on `HTMLAnchorElement.prototype.click`, as `src/steps/publish/publish.browser.test.tsx:119-125` does):
- Image: PNG, Social card, 2x on a chart with notes: the file is named from the title and is 2400 × 1260 px. Chart only on a titled chart: the SVG has no title text but keeps its axis labels. A table's disabled formats and reason. Change the preview year after choosing a size, then export: the image follows the new year. An off-screen render failure shows the new sentence on one surface.
- Download data: the CSV holds every shipped column and row, named from the title.
- Migrated assertions, each kept with its new control:
  - In `publish.browser.test.tsx`, the format radios (SVG, PNG, CSV for charts; CSV only, checked, for tables) become Format radios (PNG, SVG, JPG) and the table reason.
  - The table CSV export test (from `:112`): "Export" in the "Export" group, `openchart.csv` and "Your CSV export is ready." become "Download data", `<slug>.csv`, and the same full-row assertions.
  - In `export-failure.browser.test.tsx`, the sentence (`:21`), the `Export failed.` log (`:23`), `openchart.svg` (`:28`) and "Your SVG export is ready." (`:29`) become "Export image", the new sentence and the title-based name.
  - `e2e/support/publish.ts` `exportAs`, used by `e2e/studio.spec.ts:112`, `:186`, `:188` and `:245`, moves to the Image controls and "Download data", keeping the preview-geometry check at `:186`.
- Canvas: the existing canvas, edit, reader and RFC 07 selection tests pass unchanged after `Preview` moves onto `mount`.
- Download embed: unzip with fflate. Assert the full path list, that a withheld column in the project is absent from every file (for a chart, and for a map with a points layer), and that the snippet names the slug. Also the inline refusal message, and the notice when `embed/files.json` returns 404 (a fetch route the test controls, not a mocked module).
- Test locally: a cell holding `</script><img src=x onerror=...>` opens a tab whose chart draws and whose page runs no injected code; a blocked `window.open` shows the inline message.
- Runtime in Vitest browser mode from an inline document: draws, replaces the fallback, posts a height, keeps the fallback when the document is broken, follows `prefers-color-scheme` under `auto`. The loader ignores a message from another frame, an unknown type and an infinite height, and a second loader does not mount twice.

Playwright, in `e2e/embed.spec.ts`, run on the `studio-desktop` project only (the existing per-project `test.skip(info.project.name ...)` filter). Each case names its boundary:
- Built runtime across origins and hosts: serve the unzipped download from a plain static server at the root and at a subpath, and from a server emulating object storage (exact paths only, no directory index, no redirects). On a host page on a second origin, the chart draws, the iframe height matches its content, and a 390px width redraws it.
- No-script fallback: with JavaScript disabled, the fallback image and alt text show.
- Fidelity: a screenshot of the embed at the preview width matches the editor's paper at that width within an anti-aliasing tolerance.
- Deployment wiring, which is the test for the build script: `dist/embed/files.json` exists, every listed file is served, the page's computed styles show OpenChart's stylesheet applied (an `.oc-` element with a rule only that sheet sets), and gzip sizes are under the ratchet budget.

Each new test is watched failing once by breaking its behavior (for example, restoring `spec.data` in place of shipped rows, or dropping the `<link>` to the stylesheet), and the handback names what was broken.

## Phases

1. **Sized image export and Download data.** A user downloads PNG, SVG or JPG at a preset or custom size, scale, background and chart only, named from the title, and downloads the shipped rows as CSV. First a contracts commit: `MountOptions`, `MountedVisualization`, `ImageOptions` and the state action. Lanes:
   - A: `src/mount/`, `Preview.tsx`, `downloads.ts` and `image-export.ts`, merged into one lane because moving `export` off `PreviewHandle` breaks `downloads.ts`.
   - B: `core/export-options.ts`.
   - C: `ImageSection.tsx`, `PublishedData.tsx`, the state change and the migrated tests.
2. **Download embed and Test locally.** A user downloads the folder, checks it in a new tab, uploads it, and pastes either snippet; readers get a responsive, interactive chart with a fallback image. First a contracts commit: `EmbedDocument`, the `files.json` type and the `embedFolder` signature. Lanes:
   - A: `src/embed/`, `scripts/build-embed.mjs` and the Vite plugin.
   - B: `core/embed-document.ts` and `core/embed-folder.ts`.
   - C: `EmbedSection.tsx`, `embed-download.ts` and `test-embed.ts`.
   - D: `e2e/embed.spec.ts`.
3. **Get the data and URL parameters.** A user turns on "Get the data" with its columns, and readers can use `plain`, `transparent`, `dark` and `static`. Lanes:
   - A: `runtime.ts` (the Get the data link and the URL parameters, in one lane because both edit it).
   - B: the operations and the switch in `EmbedSection.tsx`.
4. **After RFC 10 and RFC 21.** The embed carries the chart's dark mode and the theme's uploaded fonts from `themeAssets`; table images and the HTML table fallback come on. Each is a small lane in the files above.

The product plan has the HTML table fallback as a Must. This RFC moves it to phase 4 because OpenChart cannot produce a static table yet (decision 6). `sprint-tables.md` phase 2 adds `renderStaticSVG` for tables, which gives the table image; an HTML `<table>` fallback still has no producer, so it is a new RFC 21 item (a static HTML render of a table spec) or the fallback becomes the SVG image with its alt text. Settle which before this phase is planned.

## Alternatives considered

- **A second entry in the editor's build.** Shared chunks tie the embed's files to editor code and defeat per-version pinning.
- **`renderStaticSVG` for images and the fallback.** No DOM needed (`static.d.ts:28`), but text measures without the browser unless given `measureText`, and there are no tables. The live off-screen mount keeps one drawing path.
- **Exporting from the visible preview.** It cannot produce a size other than the paper's.
- **A web component.** Out of scope per the product plan.
- **One self-contained HTML file.** Fonts and the fallback inlined as base64 make every chart several times larger. With `runtime/` as a separate folder and `runtimeBase` as an input, RFC 13 can store one copy of the runtime per runtime hash and point every page at it; a single file cannot share anything.
- **A `chart.json` beside `index.html`.** A second reading path and one more request; inlining serves the folder and Test locally the same way.

## Risks

- The runtime is about twice the size target before any of our code. Ship with the measured size as a ratchet and land the new RFC 21 item.
- Maps carry their TopoJSON inside the spec (`src/samples/patterns.ts:198`), so a world map's page holds the whole `countries-110m` topology. A geography reference is RFC 08's.
- The off-screen render must have the chart font loaded before export; `whenDrawn` waits on `document.fonts.ready`.
- Removing a withheld key can make an embed's transitions match rows by position. It affects motion only, and only when the author withheld the key.

## Open decisions

Decided 2026-11-29, under the user's direction to take the conventional default where one exists: all seven recommendations stand. The runtime ships at about 280 KB gzipped with a size ratchet in CI, and the ratchet lowers when OpenChart splits its entry points.

1. **Runtime size.** Ship v1 at about 280 KB gzipped with a ratchet, or hold the embed until OpenChart splits its entry points. Recommended: ship.
2. **CSV.** Recommended and planned in phase 1: "Download data" beside the published-data sentence instead of a format in the Image card.
3. **PDF.** Recommended: out of v1; vector PDF later as an OpenChart export.
4. **Image settings per chart.** Recommended: not saved; they reset to Chart size, 2x, Theme, PNG.
5. **Project file in the zip.** Recommended: no; it would publish the source data.
6. **HTML table fallback.** The product plan's Must, held to phase 4 because it needs RFC 21's static table. Recommended: accept the hold, with the title and alt text as the fallback until then, rather than serializing the live table's DOM into the page.
7. **Site address.** The snippet's `https://YOUR-SITE/<slug>/` makes the author hand-edit code before pasting it, the weakest step in the browser-only path to an embed (product review of the boards, 2026-11-29). Recommended: a "Site address" field in the Embed card, remembered per browser like the library settings, that fills the snippet; empty keeps the placeholder. It is an editor preference, not part of the chart, so it needs no operation. On a server RFC 13 replaces it with the real published URL. `project/Publish.dc.html` draws the recommended default, and its note names this decision.
