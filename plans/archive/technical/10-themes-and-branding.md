# RFC 10 technical design: themes, branding and locale

> **Status:** REVIEWED (2026-11-29, devil's-advocate); refreshed against main 2026-11-30 (workspace paths, OpenChart 9.6.1, today's code). Execution plan: [sprint-themes.md](../sprint-themes.md). In progress: phase 1 landed 2026-12-01 (`themes-phase-1`); OpenChart engine items released in 9.7.0 and 9.7.1 (`themes-phase-2`), OpenStudio on 9.7.1; phase 3 landed 2026-12-01 (`themes-phase-3`); phase 4 landed 2026-12-01 (`themes-phase-4`), OpenStudio on OpenChart 9.8.0; phases 5 and 7 landed 2026-12-01 (`themes-phase-5`, `themes-phase-7`), OpenStudio on OpenChart 9.8.1; phase 6 landed 2026-12-01 (`themes-phase-6`). DONE 2026-12-01 after the final review; merged to main.
> **Product plan:** [10 Themes, branding and locale](../10-themes-and-branding.md)
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Layout` (Layout); `ThemeColors` (Theme editor, colors); `ThemeType` (Theme editor, type and brand); `ThemeDialogs` (Theme notices, delete and import); `ThemeChecks` (Palette contrast and colorblind flags, phase 4); `ThemePhone` (Theme editor on a phone; out of scope, the editor is laptop-only).
> **Depends on:** 01, 02, 03, 20 (done). RFC 11, which lands first and owns `packages/mount` (dark mode as a mount option), the `svg-with-fonts` export and the embed; this RFC consumes them and supplies `themeAssets` for the embed's fonts. RFC 06 for the palette and swatch pickers (`Pickers.dc.html`), the `ReorderList` component, and its engine item E2 (theme-driven muted color, shipped as `ThemeConfig.colors.muted`). RFC 21 items and OpenChart issues listed under Engine work. RFC 12 implements `ThemeStore` on the server; RFC 15 fills in its permission refusal.
> **Written against:** main at bde4f6f, OpenChart 9.2.2. Refreshed against main at 7487f11, OpenChart 9.6.1. Bare folder names in module tables (`store/`, `charts/`, `themes/`, `theme-editor/`, `app/` and so on) are relative to `apps/web/src/`, as in `docs/architecture.md`.

## Summary

A chart's theme becomes a named, stored thing. The chart keeps a reference in the project's reserved `theme` field (`{ ref: { id, name }, darkMode }`) and a copy of the theme's `ThemeConfig` in `spec.theme`, where every render and export path already reads it; "updated" means the stored theme's config no longer equals that copy. Themes live behind a new `ThemeStore` in their own IndexedDB database, so the RFC 12 server can implement the same interface, workspace default included, without callers changing. Changing a chart's theme, dark mode or locale is an operation; editing a theme is not a chart change and is saved to the store from a separate theme editor screen.

## Current state

Checked against main at 7487f11.

- The theme already sits inside the spec. New tables get `theme: clarity` (`packages/core/src/new-chart.ts:45`, in `tableProject` at `:42`), samples share `common = { theme: clarity, ... }` (`packages/core/samples/patterns.ts:20`), and the chart-type builders carry `spec.theme` across type changes (`packages/core/src/chart-types/build-base.ts:15`, `packages/core/src/chart-types/table.ts:16`). One operation can write it: `document.replaceSpec` takes a whole edited spec from the JSON dialog (`packages/core/src/operations/document.ts:47-53`). The theme's categorical palette is read by `palettes.ts:20` and `table/cell-fit.ts:87` through `resolveTheme`; Transparent background in image export overrides `spec.theme.colors.background` (`export-options.ts:85`).
- The project format reserves `theme?: Reserved` (`packages/core/src/project-format/types.ts:82-83`), checked only as a plain object (`packages/core/src/project-format/fields.ts:5`, `:36-42`) and otherwise kept verbatim. RFC 11 already reads `project.theme?.darkMode` for the embed (`packages/core/src/embed-document.ts:128`, `:138`), so the embed carries dark mode as soon as `theme.setDarkMode` writes it.
- Mounting lives in `packages/mount` (RFC 11), which takes `darkMode` as a required option (`packages/mount/src/index.ts:23`) and exports SVG as `svg-with-fonts` with a `fonts` list (`packages/mount/src/export.ts:15`, `:29`). The editor still passes `darkMode: 'off'` at the canvas (`apps/web/src/editor/canvas/Preview.tsx:67`) and the image export (`apps/web/src/editor/commands/image-export.ts:43`), and passes no `fonts`. Download embed writes Inter's bytes as the only font (`apps/web/src/editor/commands/embed-download.ts:15`, `:98`).
- Storage: `ChartStore` (`apps/web/src/store/types.ts:55`) over the database `openstudio` (`LIBRARY_DB`, `apps/web/src/store/open-store.ts:9`) at version 1, whose upgrade handler creates its stores unconditionally (`:17-22`); memory fallback at `:65`; an open tab closes on `versionchange` (`:54`) and then fails its next save. `bootstrapLibrary` (`apps/web/src/charts/bootstrap.ts:94`) is exposed by `useChartStore()` (`apps/web/src/app/StoreProvider.tsx:49`).
- Projects are born from data in `tableProject` (`packages/core/src/new-chart.ts:42`) and `newChartFromText` (`:68`, delimited branch), reached from paste and file intake (`apps/web/src/library/NewChartScreen.tsx:181`, `:226`; `apps/web/src/library/new-chart-import.ts:65`, `:83`) and editor import (`apps/web/src/editor/commands/importing.ts:108`); from samples (`NewChartScreen.tsx:70`, `apps/web/src/editor/commands/start-chart.ts:111`); from the first-run seeded sample (`apps/web/src/charts/bootstrap.ts:52`); and from the recovery example (`apps/web/src/app/RecoveryBoundary.tsx:63`). A pasted JSON spec (`importing.ts:133`, `:154`) keeps its own theme. All are stored through `createChart` (`apps/web/src/charts/library-actions.ts:78`), which duplicates and imported files also use.
- Backup zips hold chart bodies only (`backupZips`, `apps/web/src/charts/backup.ts:60`).
- The Layout tab has Motion and the attribution switch (`apps/web/src/steps/visualize/layout/LayoutTab.tsx`), through `layout.setMotion` and `layout.setWatermark` (`packages/core/src/operations/layout.ts:27`, `:39`).
- `apps/web/src/ui/` has `ColorField`, `PalettePicker`, `ReorderList`, `Segmented`, `Dropzone`, `Dialog` and `Notice`, and still no general `GridList`.
- The only chart font bundled is Inter (`apps/web/src/styles/app.css:210-213`). `apps/web/src/styles/tokens.css` styles the editor's chrome; DESIGN.md says it "does not cover chart themes". Nothing here touches it.

## Design

### Modules and boundaries

| Module | Holds | May import |
| --- | --- | --- |
| `packages/core/src/theme/` | `types.ts` (`StudioTheme`, `ChartTheme`); `parse.ts` (`parseTheme`, `ThemeFormatError extends ProjectFormatError`); `chart-theme.ts` (`chartTheme(project)`, `withTheme(project, theme)`, `themeIsCurrent(project, theme)`); `built-in.ts`; `files.ts` (WOFF2 and logo checks); `checks.ts` (contrast and colorblind flags, phase 4) | OpenChart core only |
| `packages/core/src/operations/theme.ts` | `themeOperations`, added to `AREA_OPERATIONS` (`packages/core/src/operations/registry.ts:17-26`) | `core` |
| `store/` | `ThemeStore` in `theme-types.ts`; `createIndexedDbThemeStore`, `createMemoryThemeStore`, `openThemeStore` in `open-theme-store.ts`; `ThemeNotFoundError`, `StaleThemeError`, `ThemeNotAllowedError` in `errors.ts` | `core` types and `parseTheme` for validation |
| `themes/` (new, a service layer like `charts/`) | `theme-library.ts` (list built-ins plus stored themes, resolve the default, save, duplicate, delete, import with collision handling, `themeAssets(project)` returning `{ family, weight, style, bytes: Blob }[]` for RFC 11); `fonts.ts` (registers uploaded fonts through the `FontFace` API so the canvas and sheet draw them; this does not make exports embed them, see Engine work); `theme-events.ts` | `core`, `store`; `charts` from phase 4 only, for "Apply theme to all my charts", which opens, applies and saves through the chart session and locks |
| `theme-editor/` (new, a screen like `library/`) | `ThemeEditorScreen`, `ThemeSheet`, section components, `useThemeDraft`, `DeleteThemeDialog`, `ImportThemeDialog` | `app`, `themes`, `store`, `core`, `samples`, `shared`, `ui`, `mount` |

`docs/architecture.md` gains the two folders, adds `themes` to the import lists of `app`, `library` and `editor` (and so `steps`), and lists `mount` in `editor`'s imports beside `themes`, as RFC 11 also records. `app/routes.ts` gains `{ name: 'themes'; id?: string; back?: string }` at `#/themes` and `#/themes/<id>`, wrapped in `RouteBoundary`; `back` is the chart hash to return to.

A separate `ThemeStore`, not a bigger `ChartStore`, because the two change for different reasons (RFC 15 locks themes to admins; charts get folders) and RFC 12 can keep them in separate tables. Memory, IndexedDB and the server all implement it, so it is not a single-implementation abstraction.

```ts
interface ThemeMeta {
  id: string; name: string; revision: number; updatedAt: number;
  status: 'ok' | 'damaged' | 'newer';   // 'newer': a body with a theme format version above 1
  assetIds: string[];                   // font files the body references
  editable: boolean;                    // always true in the browser; RFC 15 sets it per user
}
interface ThemeStore {
  readonly kind: 'indexeddb' | 'memory';            // RFC 12 adds 'server'
  /** @throws StoreUnavailableError */
  list(): Promise<ThemeRecord[]>;
  /** @throws StoreUnavailableError */
  get(id: string): Promise<{ meta: ThemeMeta; body: string } | null>;
  /** Collects assets no theme references after the write. @throws StaleThemeError, StoreFullError, ThemeNotAllowedError */
  put(record: { meta: ThemeMeta; body: string }, options?: { expectedRevision?: number | null }): Promise<ThemeMeta>;
  /** @throws ThemeNotFoundError, StaleThemeError, ThemeNotAllowedError */
  delete(id: string, options?: { expectedRevision?: number }): Promise<void>;
  /** The default for new charts as this user sees it: in the browser, this browser's; on the server, the workspace's. No per-user override in this version. */
  getDefaultId(): Promise<string | null>;
  /** @throws ThemeNotAllowedError, StoreUnavailableError */
  setDefaultId(id: string | null): Promise<void>;
  /** WOFF2 files by content hash. @throws StoreFullError */
  putAsset(file: Blob): Promise<string>;
  getAsset(id: string): Promise<Blob | null>;
}
```

`StaleThemeError` carries `current: ThemeMeta | null`, as `StaleWriteError` does for charts (`apps/web/src/store/errors.ts:14-25`). Built-in ids (`clarity`, `broadsheet`, `wire`, `high-contrast`) are reserved: `put` refuses them, built-ins live in code, and `theme-library.ts` lists them first.

IndexedDB: a separate database, `openstudio-themes` at version 1, with `themes`, `themeBodies`, `themeAssets` and `settings` stores. The chart database is untouched, so old tabs keep saving charts and a rollback loses only themes. If it cannot open, themes fall back to memory with their own banner (Errors). `openStore`'s result and `bootstrapLibrary` gain `themes: ThemeStore` and `themesUnavailableReason`. For this and any later upgrade, both databases' `versionchange` handlers also raise an app-wide standing notice, "OpenStudio was updated in another tab. Reload to keep saving.", in place of today's silent close.

`ChartMeta` gains `themeId?: string`. `recordFor` (`apps/web/src/charts/chart-record.ts:17`) always writes the key, `undefined` included, because `rename` spreads the old meta under it (`library-actions.ts:128`). Charts saved before this RFC have no `themeId`; none can reference a stored theme, since none existed, so delete counts for stored themes stay exact.

Cross-tab: `theme-events.ts` posts `{ type: 'themeChanged', id }` on `LIBRARY_CHANNEL`; `onLibraryChange` already ignores other types (`apps/web/src/charts/library-events.ts:37-43`).

### Project format and operations

The reserved field becomes typed, inside version 2:

```ts
/** RFC 10. Absent: derived by chartTheme(). */
interface ChartTheme {
  /** The stored or built-in theme this chart follows; absent when the spec carries its own theme. */
  ref?: { id: string; name: string };
  /** Passed to every mount. Absent means 'off' (RFC 11's embedDocument uses `darkMode ?? 'off'`); a value this build does not know also reads as 'off' and is kept as written. */
  darkMode?: 'off' | 'force' | 'auto';
}
```

`StudioTheme` (stored body and import/export file) is `{ format: 'openstudio-theme', version: 1, id, name, config: ThemeConfig, fonts: { family, weight, style, assetId, data? }[], footer: { attribution: boolean } }`. `data` (base64 WOFF2) is filled only in exported files, so a theme file is self-contained. The dark variant is not a second config: `ThemeConfig` colors accept light/dark pairs (`TokenValue`; `openchart-core/dist/index.d.ts:4385-4436` in 9.6.1) and the engine derives a dark value for a plain color (`adaptTheme`, `:7583`), so the editor writes a pair only when the designer overrides the derived dark color. Sequential and diverging palettes are plain `string[]` (`:4396-4398`), with no dark pairs, until the OpenChart item under Engine work lands.

Rules:
- `spec.theme` is the snapshot. Theme operations write it; `document.replaceSpec` may too, and when the incoming `spec.theme` differs from the current one it drops `theme.ref`, so the chart reads as having its own theme instead of claiming a theme it no longer matches. Refine adjusts within the theme through other spec fields.
- The snapshot pins only the keys it sets; the engine deep-merges it onto `DEFAULT_THEME` (`:4332-4333`, `:7518`). Built-ins and the editor write every key the editor exposes (palettes, colors, family, sizes, weights, spacing, chrome), so only keys the editor never shows can move with an OpenChart upgrade. RFC 13's pinned runtime covers published charts.
- "Updated" is decided by content: `themeIsCurrent` deep-compares the stored `config` with `spec.theme`. Revisions are for write concurrency only. A rename changes neither the config nor the notice; the ref's `name` refreshes on the next `theme.apply`.
- `chartTheme(project)` reads `project.theme`; with the field absent it returns a ref to built-in Clarity if `spec.theme` deep-equals the frozen Clarity copy, else no ref. Every existing project made with `clarity` reads as Clarity with no migration. The copy is frozen because `clarity` is deprecated and "removed in v10" (`:7577-7578`).
- `checkProjectExtensions` (`fields.ts:36`) checks the `theme` shape (`ref.id` and `ref.name` text, `darkMode` text) and throws `ProjectFormatError` naming the field; unknown keys are kept.
- The default theme applies only where a project is born from data or a sample. `createChart` stays theme-agnostic. `tableProject(imported, theme)` and `newChartFromText(text, theme)` (delimited branch only) take the default as an argument, and the sample and recovery call sites wrap `newProject` in `withTheme`. Imported project files, pasted specs, duplicates and backups keep the theme they carry. Creation is not an edit to an open chart, so `withTheme` is a core function; `theme.apply` calls it. It also sets `spec.watermark` from `footer.attribution`.

| Operation | Input | Refusals | Undo label |
| --- | --- | --- | --- |
| `theme.apply` | `{ theme: { id, name, config, footer } }`. Operations are pure, so the control resolves the theme and passes it; RFC 16's server resolves an id the same way | `OperationInputError` when the theme fails `parseTheme`; `invalid` from `validateSpec` (`packages/core/src/operations/apply.ts:59`) | Apply theme “Herald” |
| `theme.setDarkMode` | `{ mode: 'off' \| 'force' \| 'auto' }` | input error naming `mode` | Set dark mode to Light / Dark / Reader’s device |
| `theme.setLocale` (phase 3) | `{ locale: string \| null }`, null meaning the theme's default | `OperationRefusedError` "German (Switzerland) is not available yet. Choose another locale." | Set output locale to German (Germany) / Use the theme’s locale |
| `layout.setLogo` (phase 3) | `{ show: boolean }` | refused when the theme has no logo: "This theme has no logo. Add one in Edit themes." | Show the logo / Hide the logo |

`theme.apply` keeps `darkMode` and replaces `spec.theme` whole. "Get the data" stays with the publish operations; the per-chart credit stays `layout.setWatermark`.

### Engine work

Checked against OpenChart 9.6.1 (`openchart-core/dist/index.d.ts`, `openchart-vanilla` mount types). Shipped and used as is:
- `ThemeConfig` (`:4379`): categorical stroke and fill palettes, named sequential and diverging palettes, background, text, gridline, hairline, axis, annotation, map and semantic colors as light/dark `TokenValue` pairs, the theme muted color `colors.muted` (RFC 06's E2, so the editor's muted-color field is no longer gated), one body font family and a mono family, sizes, weights, spacing (`chromeToChart`, `chartToFooter` and the rest), per-element chrome color, size, weight and line height (`ChromeThemeOverride`, `:4365`), the masthead rule and `seriesStrategy`. Presets `essay`, `wire`, `broadsheet`, `terminal` and `clarity` (`:7631-7671`) are starting points for the built-ins.
- Dark mode as a mount option, consumed through `packages/mount` (`darkMode` is required there). Image exports map `auto` to `off`, matching `StaticRenderOptions`, where `auto` renders light without a browser.
- Explicit export fonts: `export()` takes `fonts: ExportFont[]` and `onFontWarning`, and the family is escaped (tryopendata/openchart#147 and #148, closed, released in 9.4.0). `packages/mount`'s `export` already passes `fonts` through. So uploaded fonts embed in SVG, PNG and JPG exports once the editor passes `themeAssets(project)` bytes as `fonts`; this moves from phase 3 to phase 2. Page `@font-face` rules are still read for any family not in `fonts`, which is how Inter and the bundled built-in fonts embed. The "Exports use a fallback font" notice remains only for a font the chart names that is absent from this browser (the theme is not here, or its asset is missing). Family names stay limited to `[A-Za-z0-9 _-]{1,64}` in `parseTheme` and at upload.
- Palette checks: `simulateColorBlindness`, `checkPaletteDistinguishability`, `contrastRatio`, `meetsAA` (`:7397`, `:7405`, `:7418`, `:7443`).

Not in 9.6.1, and landed in OpenChart in this run as general library features (decision 2026-11-30: an OpenChart track runs alongside phases 1 and 2 and releases them, under the standing release permission). Each fits a standalone charting library on its own:
1. Title font. A `fontFamily` on `ChromeThemeOverride`, so any chrome element (title, subtitle, source) can take its own family; today a family exists only per chart on `ChromeTextStyle` (`:4082`). Fits: editorial charts routinely set headlines in a different face from labels.
2. Logo. `ThemeConfig.logo: { src, position, height }`, `src` limited to `data:image/png;base64,` or `data:image/svg+xml`, drawn as an SVG `<image href>` so an SVG logo cannot run script or reach the page, with a per-spec off switch (`chrome.logo: false` or the engine's own spelling) for `layout.setLogo`. `Chrome.brand` is text only (`:4139`). Fits: any publisher brands its charts.
3. Locale. `formatNumber` and `formatDate` ignore `_locale` (`:8076`, `:8128`). A top-level `locale` on every spec kind, a `ThemeConfig.locale` default, an exported list of supported tags, applied to axis ticks, labels, tooltips, tables and alt text. Fits: number and date formats are a library concern for every non-US user.
4. Source prefix. A theme-level default for the text before the source ("Source:", "Quelle:"). Fits: house style for sourcing is theme data.
5. Header and footer alignment. Theme-level text alignment for the chrome above and below the plot (no such key today). Fits: centered or right-aligned chrome is a common house style.
6. Light/dark pairs for sequential and diverging palettes (`TokenValue[]` stops in place of `string[]`). Fits: continuous scales need their own dark ramps for the same reason categorical palettes do.

The OpenChart track's own plan section names the files and shapes in OpenChart's terms; the shapes above are what this RFC needs and may be respelled there. Until a release carries an item, its control is left off the screen and its board note names it (RFC 21: "The control does not appear half-working").

### Interface

DESIGN.md rules that apply: chart colors appear only in swatches, the color and palette pickers, and the chart; the theme editor's chrome uses chrome tokens and Schibsted Grotesk, and chart text renders in the theme's font (rule 4, `font-chart` only on the element OpenChart renders into); one primary button per screen; labels name things, buttons are verbs.

| Component or state | Follows | Notes |
| --- | --- | --- |
| `ThemeSection` in Layout: list with three swatches, name and note ("In use", "Yours", "Default for new charts"), "Edit themes" | `project/Layout.dc.html` | New `GridList` primitive in `apps/web/src/ui/GridList.tsx` (React Aria `GridList`, single selection, `option-row` rows, the row's More menu button in its own cell), added to the design system first. `apps/web/src/ui/` has no general GridList wrapper yet; `ReorderList` and `TileGrid` wrap React Aria's `GridList` for their own cases. A listbox cannot hold the More button, since an option may not contain interactive content. Row menu: "Use for new charts" |
| Dark mode segmented control: Light, Dark, Reader’s device | `project/Layout.dc.html` | Existing `Segmented`. The canvas renders `auto` as the author's own device setting |
| Output locale select | `project/Layout.dc.html` board note | Shipped in phase 5 (lane 5a). Engine-supported tags only, stored canonical through OpenChart's `matchLocale`; "Theme default (English, United States)" first |
| Footer: Logo switch | `project/Layout.dc.html` board note | Shipped in phase 5 (lane 5a); `chrome.logo: false` per chart, and library thumbnails never draw the logo. The board's "Source line" switch has no owner (RFC 07 shows the source whenever Source has text), so it is left out |
| Layout tab on a phone | `project/Phone.dc.html` | Same components in the sheet (editor phone layout: out of scope, see README decision 2026-11-30) |
| "Theme updated" and missing-theme notices in the Theme section | `project/ThemeDialogs.dc.html` | Standing conditions: `Notice`, `isLive={false}` |
| Theme editor, `#/themes/<id>`: theme list, sections (Typography, Colors, Footer, Layout; Brand, which holds the logo and the source prefix, shipped in phase 5 (lane 5c); the prefix is stored as the trimmed text plus one space, and built-ins have none), `ThemeSheet` with four sample charts in light and dark | `project/ThemeColors.dc.html`, `project/ThemeType.dc.html`, `project/ThemeDialogs.dc.html` (read-only built-in, unsaved-changes guard), `project/ThemePhone.dc.html`; the unknown-id screen: no board yet | Primary "Save theme"; "Discard changes"; Back returns to `back`. Built-ins open read-only with "Duplicate to edit". An unknown id shows "This theme is not in this browser." with "Open themes". Unsaved drafts are guarded on Back, route change and tab close ("Discard changes to “Herald”?"). No undo inside the editor in this version. A "Use for new charts" checkbox under Name calls `setDefaultId` (the same action as the Layout row menu). Layout section: spacing between header and chart and between chart and footer; header and footer alignment (Left, Center, Right) shipped in phase 5 (lane 5d). Colors edits the default sequential ramp and its dark variant; diverging ramps are not editable in this version. `ThemePhone.dc.html` is a phone layout of the editor (editor phone layout: out of scope, see README decision 2026-11-30) |
| `ThemeSheet` | `project/ThemeColors.dc.html`, `project/ThemeType.dc.html` | Mounts through RFC 11's `mountVisualization` in read mode. Its specs live in `packages/core/samples/theme-sheet.ts` with no color overrides, since the reference patterns pin colors (`patterns.ts:43-46` range, `:86` fill): a five-series line, a bar chart, a choropleth on a sequential scheme, a table |
| Palette editing with reorder | `project/ThemeColors.dc.html`, `project/ThemePhone.dc.html`; swatch popover follows `project/Pickers.dc.html` | RFC 06's swatch popover and `ReorderList`. `ThemePhone.dc.html` (editor phone layout: out of scope, see README decision 2026-11-30) |
| Font and logo upload | `project/ThemeType.dc.html` | Existing `Dropzone`. Logo upload (PNG or SVG up to 200 KB, preview as an `<img>`, checked by `checkThemeLogo` on upload and on import) and the title font select shipped in phase 5 (lanes 5c and 5d). The muted color field (Colors) is no longer gated: `ThemeConfig.colors.muted` shipped |
| Contrast and colorblind flags | `project/ThemeChecks.dc.html` | Phase 4; ratio as text beside the swatch |
| Delete theme dialog, Import theme dialog (with "Replace" or "Import as a copy" on an id collision) | `project/ThemeDialogs.dc.html` | `Dialog` |

### Errors

| Failure | Kind | Surface and sentence |
| --- | --- | --- |
| Upload is not a valid WOFF2 (signature `wOF2`, header length equal to the file size, `numTables` 1 to 64) or over 2 MB | Expected refusal | Inline under the dropzone: "This file is not a WOFF2 font. Convert it to WOFF2 and upload it again." |
| Logo not PNG or SVG, or over 200 KB | Expected refusal | Inline under the logo dropzone, with the limit |
| Theme file does not parse, or a font or logo inside it fails the same checks | Expected refusal, `ThemeFormatError` | Inline in the Import theme dialog, naming the field |
| Imported id exists with different content | Expected refusal | Inline in the dialog with "Replace" and "Import as a copy"; same content imports nothing |
| Theme save or delete against a newer revision | Expected refusal, `StaleThemeError` | Theme editor notice row: "This theme was changed in another tab." with "Reload theme" and "Save as a copy" |
| Save, `putAsset` or `setDefaultId` with storage full | Expected refusal, `StoreFullError` | Theme editor notice row (Layout notice row for "Use for new charts"): "The theme was not saved. This browser is out of space; delete charts or themes." |
| Delete of a theme already gone | Expected refusal, `ThemeNotFoundError` | Theme editor notice row: "This theme was already deleted." and the list refreshes |
| `ThemeNotAllowedError` (RFC 15) | Expected refusal | The surface of the action that hit it; browser stores never throw it |
| Theme store `list` or `get` fails | Unexpected | One `console.error` in `themes/`; the Theme section and editor list show "Themes could not be loaded. Reload the page to try again." Built-ins still show |
| Theme database unavailable, memory fallback | Standing condition | Banner in the theme editor and Theme section: "This browser is not keeping themes. Export themes to save them." |
| Default id names a missing theme | Standing condition | New charts get Clarity; one `console.warn` per session |
| Chart's theme not in this browser | Standing condition | Theme section: "This chart uses “Herald”, which is not in this browser. It keeps its look. Import the theme or choose another to change it." Rendering is untouched |
| Stored theme differs from the chart's snapshot | Standing condition | Theme section: "“Herald” was updated. Apply it to this chart, or keep its current look." |
| Chart names an uploaded font that is absent from this browser (its theme is not here, or the asset is missing), so exports cannot embed it | Standing condition | Publish step notice: "Exports use a fallback font: “Herald Sans” is not available to the export." |
| Stored theme body unreadable or newer | Standing condition | Listed as damaged or newer, not selectable; one `console.warn` per id per session |
| Registered font fails to load | Unexpected | One `console.warn` with the family; the sheet shows the fallback |

## Testing

Node (pure core): `parseTheme` refusals (family charset, font and logo checks, logo scheme) and a round trip with font data; `chartTheme` for an absent field with a Clarity snapshot, a pasted spec with its own theme, and a missing ref; `themeIsCurrent` true after a rename and false after a palette edit; `withTheme` including attribution; each theme operation's result, label and refusals, with a near miss where `theme.apply` keeps `darkMode` and `seriesStyles`; `document.replaceSpec` drops `ref` when `spec.theme` changes and keeps it when only a title changes; `recordFor` writes `themeId: undefined` over an old value through `rename`; an unknown `darkMode` reads as `off` and survives a round trip; WOFF2 checks against a real file, a TTF and a WOFF2 with a wrong length field. Store contracts (`fake-indexeddb`, as `apps/web/src/store/contract.test.ts` does) for both `ThemeStore` implementations: revisions, stale put and delete, asset collection on put and delete, reserved ids, default id, and `openThemeStore` opening `openstudio-themes` while the chart database stays at version 1.

Browser (`renderStudio` gains a `themes` option that seeds the theme database and default; `apps/web/src/test/storage.ts` gains a theme seeder):
- New charts use the default only when born from data: set "Broadsheet" as default, create a chart from pasted CSV, and assert the Theme list's selected row and that the title's font loaded (`document.fonts.check`). Then import a pre-RFC project file and duplicate an open Clarity chart, and assert both still read Clarity.
- Dark mode: choose Dark, assert the chart background changes; go to Data and back, assert the segment is still Dark.
- Theme updated: seed a chart whose snapshot is Herald's old config and Herald's new config in the store; assert the notice and the unchanged chart, Apply, assert the new look and the tooltip "Undo: apply theme “Herald”" (the tooltip lowercases only the label's first character, `apps/web/src/editor/HistoryButtons.tsx:18`), undo, assert the old look and the notice back. Renaming Herald in the editor raises no notice.
- Missing theme: seed a chart whose ref names no stored theme; assert the warning in the Theme section only and that the chart renders.
- Theme editor: duplicate Clarity, rename, change a palette color, save; assert the sheet changed and an open chart shows "Theme updated". Leaving with unsaved changes asks first. Upload a TTF and assert the refusal; upload a WOFF2 and assert `FontFace` status `loaded` for its family. Import a malformed theme file and a colliding id; assert the dialog messages.
- ~~Phone viewport: the Theme list and dark mode segments work in the sheet.~~ (editor phone layout: out of scope, see README decision 2026-11-30)

Playwright, each with its boundary: a theme and the default survive a reload, and a chart created afterwards uses it (reload); an exported SVG of a chart on a built-in, and of a chart on a theme with an uploaded font whose family contains a space, contains an escaped `@font-face` rule with that family's WOFF2 data, and the SVG's title text measures the same in a page without the font installed as on the canvas (real download; structure, not pixels, as `drawingOf` in `e2e/support/embed.ts` does); theme export downloads a file that imports in a second page load (real download and upload); a backup zip restored in a fresh profile brings back themes and the default (real download and upload).

## Phases

1. **Pick a theme and dark mode.** An author picks Clarity or a built-in in Layout, sets dark mode, and marks the default for new charts. Lanes on disjoint files:
   - Core: `packages/core/src/theme/` (types, parse, chart-theme, built-ins), `packages/core/src/operations/theme.ts`, `packages/core/src/operations/document.ts` (`replaceSpec` rule), `packages/core/src/project-format/fields.ts` and `types.ts`, `packages/core/src/new-chart.ts`, `apps/web/src/styles/design-rules.test.ts` (a named allow entry for `packages/core/src/theme/built-in.ts`, beside `patterns.ts`).
   - Store and startup: `store/` theme files, `charts/bootstrap.ts`, `charts/chart-record.ts`, `app/StoreProvider.tsx` (the `versionchange` notice), `apps/web/src/test/studio.tsx`, `apps/web/src/test/storage.ts`.
   - UI: `themes/theme-library.ts`, `steps/visualize/layout/`, `apps/web/src/ui/GridList.tsx`, the default at the birth sites (`library/NewChartScreen.tsx`, `library/new-chart-import.ts`, `editor/commands/importing.ts`, `editor/commands/start-chart.ts`, `app/RecoveryBoundary.tsx`); dark mode passed to `packages/mount` from the canvas (`editor/canvas/Preview.tsx`) and the image export (`editor/commands/image-export.ts`). The first-run seeded sample (`charts/bootstrap.ts:52`) is born before any default exists and stays Clarity.
2. **Theme editor.** A designer duplicates a theme, edits colors, palettes, sizes, spacing, the body font and the attribution default, saves and deletes; charts show "Theme updated" and the missing-theme notice; themes import and export, and backups carry them. The service interface is scaffolded first so lanes do not share a file:
   - Service: `themes/theme-library.ts` (save, duplicate, delete, import), `themes/theme-events.ts`, `theme-editor/DeleteThemeDialog.tsx`.
   - Screen: `theme-editor/` except the two dialogs, `packages/core/samples/theme-sheet.ts`, `app/routes.ts`, `app/App.tsx`.
   - Files: `themes/fonts.ts`, `packages/core/src/theme/files.ts`, `theme-editor/ImportThemeDialog.tsx`, `charts/backup.ts` and `charts/import-projects.ts` (`themes/*.theme.json` and the default id in the zip), the Publish font notice; uploaded fonts passed as `fonts` to image exports (`editor/commands/image-export.ts`) and written into Download embed's `fonts/` (`editor/commands/embed-download.ts`, `editor/commands/test-embed.ts`) from `themeAssets(project)`, which no longer waits on the engine (OpenChart 9.4.0).
3. **Engine items**, consuming the OpenChart release this run makes (Engine work 1 to 6): title font, logo (with `layout.setLogo` and the logo stripped in `charts/thumbnail.ts`, as chrome is at `:21`), locale (`theme.setLocale`), source prefix, header and footer alignment, and dark pairs for sequential and diverging palettes. The OpenChart work itself runs alongside phases 1 and 2 in `~/Projects/openchart`.
4. **Should items.** Contrast and colorblind flags, and "Apply theme to all my charts", which skips charts locked by another tab (`charts/chart-lock.ts`).

## Alternatives considered

- **Resolve the theme at render time from the reference.** Every render, export, thumbnail and embed would need the store, `core` would lose its purity, and a missing theme would break rendering.
- **Snapshot in `project.theme.snapshot` instead of `spec.theme`.** Two copies would drift, and a spec copied out of the JSON dialog would lose its look.
- **A revision number in the ref to detect updates.** Revisions differ between browsers and servers for the same content, and a rename would raise the notice. Content comparison has neither problem.
- **Version 2 of the chart database.** One open path, but every old tab stops saving charts and a rollback locks the whole library.
- **Dark mode as a spec field in OpenChart.** New engine work for what mount options already do. Revisit if RFC 16 needs it.

## Risks

- `colors.setSeriesColor` freezes the whole palette into `scale.range` (`packages/core/src/series-style.ts:38-57`), so a theme update or theme change does not recolor a chart where one series color was edited. RFC 06 should store only the changed series; until then the Theme section says "Series colors set in Refine stay as they are."
- Logos as data URIs grow every project that uses the theme. The 200 KB cap keeps this far under the 20 MB limit (`packages/core/src/project.ts:27`).
- Built-ins adapted from OpenChart's presets name fonts that are not bundled (`essay` asks for Source Serif 4, `wire` for JetBrains Mono); each built-in ships its WOFF2 files under `apps/web/src/assets/chart-fonts/`. Newsreader and Schibsted Grotesk stay out of chart themes (DESIGN.md rule 4).
- For RFC 12: uploaded fonts and SVG logos arrive from users. The server must re-run these checks, sanitize SVG, and serve both with `Content-Type` set and `X-Content-Type-Options: nosniff`.
- The "Theme updated" notice lives in Layout, so an author who never opens it keeps the old look. That matches "nothing changes until the author applies it"; RFC 15's republish covers rollouts.

## Open decisions

Decided 2026-11-29, under the user's direction to take the conventional default where one exists: all four recommendations stand. An upload attestation checkbox is how hosted design tools handle font licensing they cannot verify.

- **Do project files carry font files?** Recommended: no. Project files name families; theme files, backups and RFC 11's embed carry the WOFF2 data. A project opened elsewhere without its theme renders in the fallback font.
- **Font licensing.** A WOFF2's embedding permission is inside its compressed tables and cannot be read cheaply. Recommended: no check; a required checkbox at upload, "I may embed this font in published charts", with the note that fonts ship inside every export and embed.
- **Which three built-ins?** Recommended: Broadsheet (serif editorial), Wire (compact, for dashboards) and High contrast (derived from Clarity), each with bundled open-licensed fonts.
- **Font upload limit.** Recommended: 2 MB per file, four files per theme.
