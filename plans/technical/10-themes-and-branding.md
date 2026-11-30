# RFC 10 technical design: themes, branding and locale

> **Status:** REVIEWED (2026-11-29, devil's-advocate)
> **Product plan:** [10 Themes, branding and locale](../10-themes-and-branding.md)
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Layout` (Layout); `ThemeColors` (Theme editor, colors); `ThemeType` (Theme editor, type and brand); `ThemeDialogs` (Theme notices, delete and import); `ThemeChecks` (Palette contrast and colorblind flags, phase 4); `ThemePhone` (Theme editor on a phone).
> **Depends on:** 01, 02, 03, 20 (done). RFC 11, which lands first and owns `src/mount/` (dark mode as a mount option), the `svg-with-fonts` export and the embed; this RFC consumes them and supplies `themeAssets` for the embed's fonts. RFC 06 for the palette and swatch pickers (`Pickers.dc.html`), the `ReorderList` component, and its engine item E2 (theme-driven muted color). RFC 21 items and OpenChart issues listed under Engine work. RFC 12 implements `ThemeStore` on the server; RFC 15 fills in its permission refusal.
> **Written against:** main at bde4f6f, OpenChart 9.2.2

## Summary

A chart's theme becomes a named, stored thing. The chart keeps a reference in the project's reserved `theme` field (`{ ref: { id, name }, darkMode }`) and a copy of the theme's `ThemeConfig` in `spec.theme`, where every render and export path already reads it; "updated" means the stored theme's config no longer equals that copy. Themes live behind a new `ThemeStore` in their own IndexedDB database, so the RFC 12 server can implement the same interface, workspace default included, without callers changing. Changing a chart's theme, dark mode or locale is an operation; editing a theme is not a chart change and is saved to the store from a separate theme editor screen.

## Current state

- The theme already sits inside the spec. New tables get `theme: clarity` (`src/core/new-chart.ts:29`), samples share `common = { theme: clarity, ... }` (`src/samples/patterns.ts:20`), and recomposition carries `spec.theme` across type changes (`src/core/composition.ts:124`, `src/core/chart-type.ts:93`). One operation can write it: `document.replaceSpec` takes a whole edited spec from the JSON dialog (`src/core/operations/document.ts:47-53`).
- The project format reserves `theme?: Reserved` (`src/core/project-format/types.ts:48-49`), checked only as a plain object (`src/core/project-format/fields.ts:5`, `:37-42`) and otherwise kept verbatim.
- Dark mode is forced off at all three mounts (`src/editor/canvas/Preview.tsx:144`, `:152`, `:156`), and SVG export embeds no fonts (`Preview.tsx:101`). RFC 11 replaces both with `src/mount/`.
- Storage: `ChartStore` (`src/store/types.ts:55-82`) over the database `openstudio` at version 1, whose upgrade handler creates its stores unconditionally (`src/store/open-store.ts:17-22`); memory fallback at `:65`; an open tab closes on `versionchange` (`:54`) and then fails its next save. `bootstrapLibrary` returns `{ store, unavailableReason, migrationProblem }` (`src/charts/bootstrap.ts:94-117`), exposed by `useChartStore()` (`src/app/StoreProvider.tsx:49`).
- Projects are born from data in `tableProject` (`src/core/new-chart.ts:25`, reached from paste and file intake in `src/library/NewChartScreen.tsx:157`, `src/library/new-chart-import.ts:60` and editor import `src/editor/commands/importing.ts:100-101`), from samples (`NewChartScreen.tsx:60`, `src/editor/commands/start-chart.ts:110`) and from the recovery example (`src/app/RecoveryBoundary.tsx:63`). All are stored through `createChart` (`src/charts/library-actions.ts:78`), which duplicates and imported files also use.
- Backup zips hold chart bodies only (`src/charts/backup.ts:60-79`).
- The Layout tab has Motion and the attribution switch (`src/steps/visualize/layout/LayoutTab.tsx:14-39`), through `layout.setMotion` and `layout.setWatermark` (`src/core/operations/layout.ts:25-43`).
- The only chart font bundled is Inter (`src/styles/app.css:205-211`). `src/styles/tokens.css` styles the editor's chrome; DESIGN.md says it "does not cover chart themes". Nothing here touches it.

## Design

### Modules and boundaries

| Module | Holds | May import |
| --- | --- | --- |
| `core/theme/` | `types.ts` (`StudioTheme`, `ChartTheme`); `parse.ts` (`parseTheme`, `ThemeFormatError extends ProjectFormatError`); `chart-theme.ts` (`chartTheme(project)`, `withTheme(project, theme)`, `themeIsCurrent(project, theme)`); `built-in.ts`; `files.ts` (WOFF2 and logo checks); `checks.ts` (contrast and colorblind flags, phase 4) | OpenChart core only |
| `core/operations/theme.ts` | `themeOperations`, added to `AREA_OPERATIONS` (`src/core/operations/registry.ts:17-26`) | `core` |
| `store/` | `ThemeStore` in `theme-types.ts`; `createIndexedDbThemeStore`, `createMemoryThemeStore`, `openThemeStore` in `open-theme-store.ts`; `ThemeNotFoundError`, `StaleThemeError`, `ThemeNotAllowedError` in `errors.ts` | `core` (types only) |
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
  list(): Promise<ThemeMeta[]>;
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

`StaleThemeError` carries `current: ThemeMeta | null`, as `StaleWriteError` does for charts (`src/store/errors.ts:14-25`). Built-in ids (`clarity`, `broadsheet`, `wire`, `high-contrast`) are reserved: `put` refuses them, built-ins live in code, and `theme-library.ts` lists them first.

IndexedDB: a separate database, `openstudio-themes` at version 1, with `themes`, `themeBodies`, `themeAssets` and `settings` stores. The chart database is untouched, so old tabs keep saving charts and a rollback loses only themes. If it cannot open, themes fall back to memory with their own banner (Errors). `openStore`'s result and `bootstrapLibrary` gain `themes: ThemeStore` and `themesUnavailableReason`. For this and any later upgrade, both databases' `versionchange` handlers also raise an app-wide standing notice, "OpenStudio was updated in another tab. Reload to keep saving.", in place of today's silent close.

`ChartMeta` gains `themeId?: string`. `recordFor` (`src/charts/chart-record.ts:17`) always writes the key, `undefined` included, because `rename` spreads the old meta under it (`library-actions.ts:128`). Charts saved before this RFC have no `themeId`; none can reference a stored theme, since none existed, so delete counts for stored themes stay exact.

Cross-tab: `theme-events.ts` posts `{ type: 'themeChanged', id }` on `LIBRARY_CHANNEL`; `onLibraryChange` already ignores other types (`src/charts/library-events.ts:37-43`).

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

`StudioTheme` (stored body and import/export file) is `{ format: 'openstudio-theme', version: 1, id, name, config: ThemeConfig, fonts: { family, weight, style, assetId, data? }[], footer: { attribution: boolean } }`. `data` (base64 WOFF2) is filled only in exported files, so a theme file is self-contained. The dark variant is not a second config: `ThemeConfig` colors accept light/dark pairs (`openchart-core/dist/index.d.ts:286-289`) and the engine derives a dark value for a plain color (`:283-284`, `adaptTheme` at `:7490`), so the editor writes a pair only when the designer overrides the derived dark color. Sequential and diverging palettes are plain `string[]` (`:4366-4368`), with no dark pairs; that is a stated limit (Engine work).

Rules:
- `spec.theme` is the snapshot. Theme operations write it; `document.replaceSpec` may too, and when the incoming `spec.theme` differs from the current one it drops `theme.ref`, so the chart reads as having its own theme instead of claiming a theme it no longer matches. Refine adjusts within the theme through other spec fields.
- The snapshot pins only the keys it sets; the engine deep-merges it onto `DEFAULT_THEME` (`:4332-4333`, `:7518`). Built-ins and the editor write every key the editor exposes (palettes, colors, family, sizes, weights, spacing, chrome), so only keys the editor never shows can move with an OpenChart upgrade. RFC 13's pinned runtime covers published charts.
- "Updated" is decided by content: `themeIsCurrent` deep-compares the stored `config` with `spec.theme`. Revisions are for write concurrency only. A rename changes neither the config nor the notice; the ref's `name` refreshes on the next `theme.apply`.
- `chartTheme(project)` reads `project.theme`; with the field absent it returns a ref to built-in Clarity if `spec.theme` deep-equals the frozen Clarity copy, else no ref. Every existing project made with `clarity` reads as Clarity with no migration. The copy is frozen because `clarity` is deprecated and "removed in v10" (`:7577-7578`).
- `checkProjectExtensions` (`fields.ts:36`) checks the `theme` shape (`ref.id` and `ref.name` text, `darkMode` text) and throws `ProjectFormatError` naming the field; unknown keys are kept.
- The default theme applies only where a project is born from data or a sample. `createChart` stays theme-agnostic. `tableProject(imported, theme)` and `newChartFromText(text, theme)` (delimited branch only) take the default as an argument, and the sample and recovery call sites wrap `newProject` in `withTheme`. Imported project files, pasted specs, duplicates and backups keep the theme they carry. Creation is not an edit to an open chart, so `withTheme` is a core function; `theme.apply` calls it. It also sets `spec.watermark` from `footer.attribution`.

| Operation | Input | Refusals | Undo label |
| --- | --- | --- | --- |
| `theme.apply` | `{ theme: { id, name, config, footer } }`. Operations are pure, so the control resolves the theme and passes it; RFC 16's server resolves an id the same way | `OperationInputError` when the theme fails `parseTheme`; `invalid` from `validateSpec` (`src/core/operations/apply.ts:59`) | Apply theme “Herald” |
| `theme.setDarkMode` | `{ mode: 'off' \| 'force' \| 'auto' }` | input error naming `mode` | Set dark mode to Light / Dark / Reader’s device |
| `theme.setLocale` (phase 3) | `{ locale: string \| null }`, null meaning the theme's default | `OperationRefusedError` "German (Switzerland) is not available yet. Choose another locale." | Set output locale to German (Germany) / Use the theme’s locale |
| `layout.setLogo` (phase 3) | `{ show: boolean }` | refused when the theme has no logo: "This theme has no logo. Add one in Edit themes." | Show the logo / Hide the logo |

`theme.apply` keeps `darkMode` and replaces `spec.theme` whole. "Get the data" stays with the publish operations; the per-chart credit stays `layout.setWatermark`.

### Engine work

Already in 9.2.2, used as is:
- `ThemeConfig` (`index.d.ts:4335`): palettes, background, text, gridline, axis and annotation colors, one font family (`:4395`), sizes, weights, spacing, per-element chrome size, weight and color (`ChromeThemeOverride`, `:4321`), the masthead rule, `seriesStrategy`; presets `essay`, `wire`, `broadsheet`, `terminal` (`:7538-7576`) as starting points for built-ins.
- Dark mode as a mount option (`openchart-vanilla/dist/mount-types-4oslcIi9.d.ts:299`; map and table at `index.d.ts:273`, `:687`), consumed through RFC 11's `mountVisualization`. Image exports map `auto` to `off`, matching `StaticRenderOptions`, where `auto` renders light without a browser (`static.d.ts:9-10`); this is an input to RFC 11's export-options function.
- Palette checks: `simulateColorBlindness`, `checkPaletteDistinguishability`, `contrastRatio`, `meetsAA` (`index.d.ts:7304`, `:7312`, `:7325`, `:7350`).

Font embedding does not work for uploaded fonts in 9.2.2. The exporter reads `@font-face` rules from page stylesheets and accepts only `url(...)` sources containing `.woff2` (`openchart-vanilla/dist/chunk-LLSOV2O3.js:76`), so `blob:`, `data:` and `FontFace` fonts are skipped without an error; it also writes the family into CSS unescaped (`:124`). Filed as tryopendata/openchart#147 (an explicit `fonts: { family, weight, style, data }[]` export option) and #148 (escape the family). There is no workaround: until #147 ships, uploaded fonts render on screen but exports fall back, and Publish says so (Errors). Bundled built-in fonts are declared in app CSS with `.woff2` URLs, so RFC 11's `svg-with-fonts` and PNG exports embed them today. Registering uploaded fonts as `@font-face` rules with `blob:` or `data:` sources would not change this, because the exporter's pattern rejects those sources; that is why the fix is #147 and not page CSS. The embed folder is not affected: RFC 11 writes its `fonts/fonts.css` and WOFF2 files from the `themeAssets` bytes, not from page rules, so uploaded fonts reach embeds without #147. On our side, family names are limited to `[A-Za-z0-9 _-]{1,64}` in `parseTheme` and at upload regardless of #148.

Must land in OpenChart first (RFC 21 Must items; the shape this RFC needs):
1. Title font: `fontFamily` on `ChromeThemeOverride`, or `fonts.title`. Today it exists only per chart on `ChromeTextStyle` (`:4047`).
2. Logo: `ThemeConfig.logo: { src, position, height }`, `src` limited to `data:image/png;base64,` or `data:image/svg+xml`, drawn as an SVG `<image href>` so an SVG logo cannot run script or reach the page, plus a per-spec off switch for `layout.setLogo`. `Chrome.brand` is text only (`:4096`).
3. Locale: `formatNumber` and `formatDate` ignore `_locale` (`:7981`, `:8033`). Addition to RFC 21's item: a top-level `locale` on every spec kind, a `ThemeConfig.locale` default, and an exported list of supported tags.

New items, not in RFC 21, each a stated limit until it lands: a theme-level source prefix (`ThemeConfig.chrome.source.prefix`) for the product plan's footer default; theme-level text alignment for header and footer (no such key in `ThemeConfig`); light/dark pairs for sequential and diverging palettes. RFC 06's E2 (muted color from the theme) gates the editor's muted-color field.

### Interface

DESIGN.md rules that apply: chart colors appear only in swatches, the color and palette pickers, and the chart; the theme editor's chrome uses chrome tokens and Schibsted Grotesk, and chart text renders in the theme's font (rule 4, `font-chart` only on the element OpenChart renders into); one primary button per screen; labels name things, buttons are verbs.

| Component or state | Follows | Notes |
| --- | --- | --- |
| `ThemeSection` in Layout: list with three swatches, name and note ("In use", "Yours", "Default for new charts"), "Edit themes" | `project/Layout.dc.html` | New `GridList` primitive in `src/ui/GridList.tsx` (React Aria `GridList`, single selection, `option-row` rows, the row's More menu button in its own cell), added to the design system first. `src/ui/` has no general GridList wrapper yet; `ReorderList` and `TileGrid` wrap React Aria's `GridList` for their own cases. A listbox cannot hold the More button, since an option may not contain interactive content. Row menu: "Use for new charts" |
| Dark mode segmented control: Light, Dark, Reader’s device | `project/Layout.dc.html` | Existing `Segmented`. The canvas renders `auto` as the author's own device setting |
| Output locale select | `project/Layout.dc.html` board note (left off the screen until phase 3) | Phase 3. Engine-supported tags only; "Theme default (English, United States)" first |
| Footer: Logo switch | `project/Layout.dc.html` board note (left off the screen until phase 3) | Phase 3. The board's "Source line" switch has no owner (RFC 07 shows the source whenever Source has text), so it is left out |
| Layout tab on a phone | `project/Phone.dc.html` | Same components in the sheet (editor phone layout: out of scope, see README decision 2026-11-30) |
| "Theme updated" and missing-theme notices in the Theme section | `project/ThemeDialogs.dc.html` | Standing conditions: `Notice`, `isLive={false}` |
| Theme editor, `#/themes/<id>`: theme list, sections (Typography, Colors, Footer, Layout; Brand, which holds the logo and the source prefix, is left off the screen until phase 3, and the board note names it), `ThemeSheet` with four sample charts in light and dark | `project/ThemeColors.dc.html`, `project/ThemeType.dc.html`, `project/ThemeDialogs.dc.html` (read-only built-in, unsaved-changes guard), `project/ThemePhone.dc.html`; the unknown-id screen: no board yet | Primary "Save theme"; "Discard changes"; Back returns to `back`. Built-ins open read-only with "Duplicate to edit". An unknown id shows "This theme is not in this browser." with "Open themes". Unsaved drafts are guarded on Back, route change and tab close ("Discard changes to “Herald”?"). No undo inside the editor in this version. A "Use for new charts" checkbox under Name calls `setDefaultId` (the same action as the Layout row menu). Layout section: spacing between header and chart and between chart and footer; text alignment left off the screen until theme-level header and footer alignment lands in OpenChart; the board note names it. `ThemePhone.dc.html` is a phone layout of the editor (editor phone layout: out of scope, see README decision 2026-11-30) |
| `ThemeSheet` | `project/ThemeColors.dc.html`, `project/ThemeType.dc.html` | Mounts through RFC 11's `mountVisualization` in read mode. Its specs live in `src/samples/theme-sheet.ts` with no color overrides, since the reference patterns pin colors (`patterns.ts:43-46` range, `:86` fill): a five-series line, a bar chart, a choropleth on a sequential scheme, a table |
| Palette editing with reorder | `project/ThemeColors.dc.html`, `project/ThemePhone.dc.html`; swatch popover follows `project/Pickers.dc.html` | RFC 06's swatch popover and `ReorderList`. `ThemePhone.dc.html` (editor phone layout: out of scope, see README decision 2026-11-30) |
| Font and logo upload | `project/ThemeType.dc.html` | Existing `Dropzone`. Logo upload (preview as an `<img>`) is left off the screen until `ThemeConfig.logo` lands (phase 3), and the title font select until the title font lands (Must item 1); the board note names both |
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
| Chart uses an uploaded font that image exports cannot embed (until tryopendata/openchart#147, with #148 for escaping) or that is absent from this browser | Standing condition | Publish step notice: "Exports use a fallback font: “Herald Sans” is not available to the export." |
| Stored theme body unreadable or newer | Standing condition | Listed as damaged or newer, not selectable; one `console.warn` per id per session |
| Registered font fails to load | Unexpected | One `console.warn` with the family; the sheet shows the fallback |

## Testing

Node (pure core): `parseTheme` refusals (family charset, font and logo checks, logo scheme) and a round trip with font data; `chartTheme` for an absent field with a Clarity snapshot, a pasted spec with its own theme, and a missing ref; `themeIsCurrent` true after a rename and false after a palette edit; `withTheme` including attribution; each theme operation's result, label and refusals, with a near miss where `theme.apply` keeps `darkMode` and `seriesStyles`; `document.replaceSpec` drops `ref` when `spec.theme` changes and keeps it when only a title changes; `recordFor` writes `themeId: undefined` over an old value through `rename`; an unknown `darkMode` reads as `off` and survives a round trip; WOFF2 checks against a real file, a TTF and a WOFF2 with a wrong length field. Store contracts (`fake-indexeddb`, as `src/store/contract.test.ts` does) for both `ThemeStore` implementations: revisions, stale put and delete, asset collection on put and delete, reserved ids, default id, and `openThemeStore` opening `openstudio-themes` while the chart database stays at version 1.

Browser (`renderStudio` gains a `themes` option that seeds the theme database and default; `src/test/storage.ts` gains a theme seeder):
- New charts use the default only when born from data: set "Broadsheet" as default, create a chart from pasted CSV, and assert the Theme list's selected row and that the title's font loaded (`document.fonts.check`). Then import a pre-RFC project file and duplicate an open Clarity chart, and assert both still read Clarity.
- Dark mode: choose Dark, assert the chart background changes; go to Data and back, assert the segment is still Dark.
- Theme updated: seed a chart whose snapshot is Herald's old config and Herald's new config in the store; assert the notice and the unchanged chart, Apply, assert the new look and the tooltip "Undo: apply theme “Herald”" (the tooltip lowercases the label, `src/editor/history.browser.test.tsx:44`), undo, assert the old look and the notice back. Renaming Herald in the editor raises no notice.
- Missing theme: seed a chart whose ref names no stored theme; assert the warning in the Theme section only and that the chart renders.
- Theme editor: duplicate Clarity, rename, change a palette color, save; assert the sheet changed and an open chart shows "Theme updated". Leaving with unsaved changes asks first. Upload a TTF and assert the refusal; upload a WOFF2 and assert `FontFace` status `loaded` for its family. Import a malformed theme file and a colliding id; assert the dialog messages.
- ~~Phone viewport: the Theme list and dark mode segments work in the sheet.~~ (editor phone layout: out of scope, see README decision 2026-11-30)

Playwright, each with its boundary: a theme and the default survive a reload, and a chart created afterwards uses it (reload); an exported SVG of a chart on a built-in contains its `@font-face` data, and a PNG of it differs from the same chart rendered with the font removed (real download); theme export downloads a file that imports in a second page load (real download and upload); a backup zip restored in a fresh profile brings back themes and the default (real download and upload). When tryopendata/openchart#147 and #148 ship, the SVG case gains an uploaded font whose family contains a space.

## Phases

1. **Pick a theme and dark mode.** An author picks Clarity or a built-in in Layout, sets dark mode, and marks the default for new charts. Lanes on disjoint files:
   - Core: `core/theme/` (types, parse, chart-theme, built-ins), `core/operations/theme.ts`, `core/operations/document.ts` (`replaceSpec` rule), `core/project-format/fields.ts` and `types.ts`, `core/new-chart.ts`, `src/styles/design-rules.test.ts` (a named allow entry for `src/core/theme/built-in.ts`, beside `patterns.ts`).
   - Store and startup: `store/` theme files, `charts/bootstrap.ts`, `charts/chart-record.ts`, `app/StoreProvider.tsx` (the `versionchange` notice), `src/test/studio.tsx`, `src/test/storage.ts`.
   - UI: `themes/theme-library.ts`, `steps/visualize/layout/`, `src/ui/GridList.tsx`, the default at the birth sites (`library/NewChartScreen.tsx`, `library/new-chart-import.ts`, `editor/commands/importing.ts`, `editor/commands/start-chart.ts`, `app/RecoveryBoundary.tsx`); dark mode passed to RFC 11's mount.
2. **Theme editor.** A designer duplicates a theme, edits colors, palettes, sizes, spacing, the body font and the attribution default, saves and deletes; charts show "Theme updated" and the missing-theme notice; themes import and export, and backups carry them. The service interface is scaffolded first so lanes do not share a file:
   - Service: `themes/theme-library.ts` (save, duplicate, delete, import), `themes/theme-events.ts`, `theme-editor/DeleteThemeDialog.tsx`.
   - Screen: `theme-editor/` except the two dialogs, `src/samples/theme-sheet.ts`, `app/routes.ts`, `app/App.tsx`.
   - Files: `themes/fonts.ts`, `core/theme/files.ts`, `theme-editor/ImportThemeDialog.tsx`, `charts/backup.ts` and `charts/import-projects.ts` (`themes/*.theme.json` and the default id in the zip), the Publish font notice.
3. **Engine-gated items**, each when its engine piece lands: title font, logo (with `layout.setLogo` and the logo stripped in `charts/thumbnail.ts`, as chrome is at `:21`), locale, source prefix, alignment, and uploaded-font embedding in SVG and PNG exports after tryopendata/openchart#147 and #148.
4. **Should items.** Contrast and colorblind flags, and "Apply theme to all my charts", which skips charts locked by another tab (`charts/chart-lock.ts`).

## Alternatives considered

- **Resolve the theme at render time from the reference.** Every render, export, thumbnail and embed would need the store, `core` would lose its purity, and a missing theme would break rendering.
- **Snapshot in `project.theme.snapshot` instead of `spec.theme`.** Two copies would drift, and a spec copied out of the JSON dialog would lose its look.
- **A revision number in the ref to detect updates.** Revisions differ between browsers and servers for the same content, and a rename would raise the notice. Content comparison has neither problem.
- **Version 2 of the chart database.** One open path, but every old tab stops saving charts and a rollback locks the whole library.
- **Dark mode as a spec field in OpenChart.** New engine work for what mount options already do. Revisit if RFC 16 needs it.

## Risks

- `colors.setSeriesColor` freezes the whole palette into `scale.range` (`src/core/series-style.ts:38-57`), so a theme update or theme change does not recolor a chart where one series color was edited. RFC 06 should store only the changed series; until then the Theme section says "Series colors set in Refine stay as they are."
- Logos as data URIs grow every project that uses the theme. The 200 KB cap keeps this far under the 20 MB limit (`src/core/project.ts:27`).
- Built-ins adapted from OpenChart's presets name fonts that are not bundled (`essay` asks for Source Serif 4, `wire` for JetBrains Mono); each built-in ships its WOFF2 files under `src/assets/chart-fonts/`. Newsreader and Schibsted Grotesk stay out of chart themes (DESIGN.md rule 4).
- For RFC 12: uploaded fonts and SVG logos arrive from users. The server must re-run these checks, sanitize SVG, and serve both with `Content-Type` set and `X-Content-Type-Options: nosniff`.
- The "Theme updated" notice lives in Layout, so an author who never opens it keeps the old look. That matches "nothing changes until the author applies it"; RFC 15's republish covers rollouts.

## Open decisions

Decided 2026-11-29, under the user's direction to take the conventional default where one exists: all four recommendations stand. An upload attestation checkbox is how hosted design tools handle font licensing they cannot verify.

- **Do project files carry font files?** Recommended: no. Project files name families; theme files, backups and RFC 11's embed carry the WOFF2 data. A project opened elsewhere without its theme renders in the fallback font.
- **Font licensing.** A WOFF2's embedding permission is inside its compressed tables and cannot be read cheaply. Recommended: no check; a required checkbox at upload, "I may embed this font in published charts", with the note that fonts ship inside every export and embed.
- **Which three built-ins?** Recommended: Broadsheet (serif editorial), Wire (compact, for dashboards) and High contrast (derived from Clarity), each with bundled open-licensed fonts.
- **Font upload limit.** Recommended: 2 MB per file, four files per theme.
