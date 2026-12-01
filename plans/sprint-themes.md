# Plan: themes

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.10/shared/scripts/plan_graph.py
Started: 2026-11-30. Timebox: none. Landing branch: deliver/themes, cut from main at 7487f11 (OpenChart 9.6.1), in the landing worktree `/Users/riley/Projects/openstudio/.claude/worktrees/themes`. The OpenChart phase runs in `/Users/riley/Projects/openchart` on its own landing branch `deliver/themes`, cut from OpenChart main at 5cda8428 (9.6.1).
Gate: `rr gate` (lint, typecheck, vitest and Playwright sharded across hosts), or locally `bun run lint && bun run typecheck && bun run test && bun run test:e2e` (about 240 s). Before the merge to main also `STUDIO_TEST_BASE_PATH=/openstudio/ bun run test:e2e`, which is what CI's Linux job runs. Filtered tests: `bunx vitest run <path or pattern>`; one Playwright spec: `STUDIO_TEST_PORT=<port> bunx playwright test e2e/<name>.spec.ts`. Typecheck: `bun run typecheck`.
Runner: `rr gate` for the full gate; plain filtered commands inside lanes, never the full suite.
Worktree setup: `bun install --frozen-lockfile && bunx playwright install chromium`.
Suppressions: biome-ignore, @ts-expect-error, test.fixme
Manifests: bun.lock

Product plan: [10 Themes, branding and locale](10-themes-and-branding.md). Technical RFC: [technical/10-themes-and-branding.md](technical/10-themes-and-branding.md) (reviewed 2026-11-29, refreshed against main and OpenChart 9.6.1 on 2026-11-30). Design boards: `Layout`, `ThemeColors`, `ThemeType`, `ThemeDialogs`, `ThemeChecks` on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), mirrored in `plans/design/mocks/`. `ThemePhone` is out of scope (the editor is laptop-only). Consumes RFC 11 ([technical/11-export-and-embed-bundle.md](technical/11-export-and-embed-bundle.md)): `packages/mount`, the `svg-with-fonts` export and Download embed's fonts. Index of all plans: [README.md](README.md).

Scaffold: 95fe776 (phase 1). Known red at the scaffold: `one-path.test.ts` (no operation test names `theme.apply` until lane 1/a); lane 1/a lands first.

Progress (updated at every landing, here, in RFC 10's row of plans/README.md and in the RFC's Status line): plan written and critiqued; phase 1 scaffolded, lanes running.

Lanes run as Codex delegates through foreman (`foreman start <name> --new-worktree --from <scaffold sha> --setup "<worktree setup>" --contract <file> --write --model <model> --wait`, in the background). Models: `gpt-6.1-sol` for lanes that need judgment, `gpt-6.1-terra` for settled ones, never a 6.2 model. Each contract carries the lane brief below, names `.claude/rules/testing.md`, the RFC sections and the boards to read, and asks for a "Read" line per document in the hand-off. The contract drops foreman's in-run Codex review: every lane gets a lane review by a `ce:code-reviewer` agent on opus, phase 1 gets an opus phase boundary review, and the final review is opus. The orchestrator reads every diff and runs `check-lane` and the gate before merging. Files and folders move only with `git mv` or a script looping it. A test that exposes a product bug means fixing the product, never reshaping fixtures or setup to pass. Any `expect.poll` that waits on an off-screen render, a font load or a download uses `RENDERED_DOWNLOAD` from `apps/web/src/test/document-menu.ts`. No pixel comparisons: compare SVG text boxes, fills and `FontFace` status, as `drawingOf` and `drift` in `e2e/support/embed.ts` do.

## Spec

A chart's theme becomes a named, stored thing: authors pick Clarity, a built-in (Broadsheet, Wire, High contrast) or their organization's theme in Layout, set dark mode, and get the default theme on every new chart born from data or a sample; designers build themes in a theme editor with a live four-chart sheet, upload WOFF2 fonts, import, export and back them up; charts that follow a changed or missing theme say so and keep their look until applied. The engine pieces RFC 10 needs (title font, logo, locale, source prefix, header and footer alignment, dark pairs for continuous palettes) land in OpenChart in this run as general features and are then exposed in the editor.

In scope: RFC 10 phases 1 to 4 as refreshed on 2026-11-30, re-cut by dependency into the phases below; an OpenChart phase that implements and releases Engine work items 1 to 6; uploaded fonts in image exports and Download embed (no longer engine-gated); the theme muted color field (shipped as `ThemeConfig.colors.muted`).
Out of scope: the editor phone layout (`ThemePhone`); RFC 11 phase 4's HTML table fallback (waits on an RFC 21 item not in this run); RFC 12's server `ThemeStore`, RFC 15's permissions and republish; dark editor chrome.
Settled decisions (2026-11-29, not reopened): project files carry no font files; a required attestation checkbox at upload ("I may embed this font in published charts"); Broadsheet, Wire and High contrast are the three built-ins; 2 MB per font file and four files per theme.
Decisions (2026-11-30, this run): the engine items land in OpenChart in this run on a parallel track and ship under the standing release permission; RFC 11 phase 4 (dark mode and theme fonts in the embed) is put to the user once phase 1 tags.
Assumptions (the user can override):
- Phase 1 is the theme model, theme storage and dark mode end to end, not the whole of RFC phase 1. RFC phase 1's three lanes cannot run together: the Layout list calls the store and the core functions the other two lanes write. Dark mode is the end-to-end slice (control, operation, canvas, export, embed); picking a theme is phase 3.
- Built-in fonts: Broadsheet sets Source Serif 4 (OFL, the family OpenChart's `essay` preset names), vendored in the phase 1 scaffold as `apps/web/src/assets/fonts/SourceSerif4-Variable.woff2` (Latin subset, from `@fontsource-variable/source-serif-4` 5.3.1) with an `@font-face` named "Source Serif 4", the family OpenChart's `essay` preset names, matching how the repo vendors Newsreader and Inter; Wire and High contrast set Inter, which is already bundled. Wire's compactness comes from sizes and spacing, not a mono face (OpenChart's `wire` preset asks for JetBrains Mono, which reads as code in a newsroom dashboard).
- Reserved built-in ids are refused by `ThemeStore.put` and `delete` with `ThemeNotAllowedError` ("Built-in themes cannot be changed. Duplicate it to edit."), the same refusal RFC 15 uses for permissions.
- The new `GridList` primitive gets its row in DESIGN.md's component table in the phase 1 scaffold; the design system artifact (https://claude.ai/artifact/JALGhkALph8ja4FSh4xVHr) gains it as orchestrator work during phase 1, before phase 3 uses it in Layout.
- The muted color field (Colors, under Grid lines, same `ColorField` row) is not on the `ThemeColors` board. The board gains it before phase 4 starts (orchestrator work during phase 3).
- Lanes write their own tests from the test-case lists (Codex delegates, each new test seen failing once), as in the export-embed sprint; the orchestrator reads them against the lists before merging.
Error model: as RFC 10 "Errors". Expected refusals are typed errors (`ThemeFormatError extends ProjectFormatError`, `StaleThemeError` carrying `current`, `ThemeNotFoundError`, `ThemeNotAllowedError`, `StoreFullError`, `OperationInputError`, `OperationRefusedError`) shown inline at the control that caused them with the RFC's sentences. Standing conditions (theme updated, theme missing, theme database in memory, default missing, fallback font) are `Notice` rows with `isLive={false}`, never alerts, and never change rendering. Unexpected store failures log one `console.error` in `themes/` and show "Themes could not be loaded. Reload the page to try again." with built-ins still listed.

## Contracts (scaffold commit)

Layout (bare editor folders are under `apps/web/src/`):

    packages/core/src/theme/types.ts        StudioTheme, ThemeFont, ThemeInput, ChartTheme, DarkModeSetting, BUILT_IN_IDS; types only
    packages/core/src/theme/dark-mode.ts    darkModeOf(project) and exportDarkMode(mode); implemented in the scaffold
    packages/core/src/theme/parse.ts        parseTheme, ThemeFormatError; validates a theme body or file
    packages/core/src/theme/chart-theme.ts  chartTheme, withTheme, themeIsCurrent; a chart's relation to a theme; pure
    packages/core/src/theme/built-in.ts     BUILT_IN_THEMES, CLARITY_SNAPSHOT, builtInTheme; the four themes in code
    packages/core/src/theme/files.ts        phase 3: WOFF2 and logo checks
    packages/core/src/operations/theme.ts   themeOperations: theme.setDarkMode (scaffold), theme.apply (lane 1/a)
    store/theme-types.ts                    ThemeMeta, ThemeStore, ThemeRecord
    store/theme-errors.ts                   StaleThemeError, ThemeNotFoundError, ThemeNotAllowedError; implemented in the scaffold
    store/open-theme-store.ts               createIndexedDbThemeStore, createMemoryThemeStore, openThemeStore; the only module that touches openstudio-themes
    themes/theme-library.ts                 listThemes, defaultTheme, setDefaultTheme (phase 1 read side); save, duplicate, delete, import (phase 3)
    ui/GridList.tsx                         React Aria GridList, single selection, a row action cell

Phase 1 scaffold contents:

```ts
// packages/core/src/theme/types.ts
export type DarkModeSetting = 'off' | 'force' | 'auto';
/** The project's `theme` field (RFC 10). Absent: derived by chartTheme(). */
export interface ChartTheme {
  ref?: { id: string; name: string };
  /** Unknown values read as 'off' through darkModeOf and are kept as written. */
  darkMode?: string;
}
export interface ThemeFont { family: string; weight: string; style: 'normal' | 'italic'; assetId: string; data?: string }
export interface StudioTheme {
  format: 'openstudio-theme'; version: 1; id: string; name: string;
  config: ThemeConfig; fonts: ThemeFont[]; footer: { attribution: boolean };
}
/** What theme.apply and withTheme take: a resolved theme, since operations are pure. */
export type ThemeInput = Pick<StudioTheme, 'id' | 'name' | 'config' | 'footer'>;
export const BUILT_IN_IDS = ['clarity', 'broadsheet', 'wire', 'high-contrast'] as const;
export type BuiltInId = (typeof BUILT_IN_IDS)[number];

// packages/core/src/theme/dark-mode.ts (implemented)
export function darkModeOf(project: StudioProject): DarkModeSetting;      // 'off' for absent or unknown
export function exportDarkMode(mode: DarkModeSetting): 'off' | 'force';   // image exports render auto as off

// packages/core/src/theme/parse.ts (stub)
export class ThemeFormatError extends ProjectFormatError {}
/** @throws ThemeFormatError naming the field. */
export function parseTheme(value: unknown): StudioTheme;

// packages/core/src/theme/chart-theme.ts (stubs)
/** project.theme when present; else a ref to Clarity when spec.theme deep-equals CLARITY_SNAPSHOT; else {}. */
export function chartTheme(project: StudioProject): ChartTheme;
/** Replaces spec.theme with theme.config, sets theme.ref, keeps darkMode, sets spec.watermark from footer.attribution. */
export function withTheme(project: StudioProject, theme: ThemeInput): StudioProject;
/** Deep-compares theme.config with spec.theme; ignores the name. */
export function themeIsCurrent(project: StudioProject, theme: ThemeInput): boolean;

// packages/core/src/theme/built-in.ts (stubs)
export const CLARITY_SNAPSHOT: Readonly<ThemeConfig>;
export const BUILT_IN_THEMES: readonly StudioTheme[];           // clarity, broadsheet, wire, high-contrast, in that order
export function builtInTheme(id: string): StudioTheme | undefined;

// packages/core/src/operations/theme.ts
// theme.setDarkMode { mode } implemented: writes project.theme.darkMode, labels
//   "Set dark mode to Light" / "Dark" / "Reader’s device", OperationInputError naming `mode` otherwise.
// theme.apply { theme: ThemeInput } stub (lane 1/a), label "Apply theme “<name>”".
// Both registered in AREA_OPERATIONS (registry.ts).

// packages/core/src/project-format/types.ts: `theme?: ChartTheme` in place of `theme?: Reserved`.
// packages/core/src/new-chart.ts: tableProject(imported, theme?: ThemeInput) and newChartFromText(text, theme?: ThemeInput)
//   signatures, bodies unchanged until lane 1/a (an absent theme keeps today's Clarity).

// apps/web/src/store/theme-types.ts
export interface ThemeMeta {
  id: string; name: string; revision: number; updatedAt: number;
  status: 'ok' | 'damaged' | 'newer'; assetIds: string[]; editable: boolean;
}
export interface ThemeRecord { meta: ThemeMeta; body: string }
export interface ThemeStore { /* exactly RFC 10 "Modules and boundaries" */ }

// apps/web/src/store/open-theme-store.ts (stubs)
export const THEMES_DB = 'openstudio-themes';
export function createIndexedDbThemeStore(db: IDBDatabase): ThemeStore;
export function createMemoryThemeStore(): ThemeStore;
/** Never rejects: a failure gives a memory store and a reason. A newer database (VersionError) gets its own reason. */
export function openThemeStore(factory?: IDBFactory, options?: { onVersionChange?: () => void }): Promise<{ themes: ThemeStore; themesUnavailableReason: string | null }>;

// apps/web/src/store/open-store.ts: openStore gains the same optional `options.onVersionChange`, called after it closes
// the database; its result type is unchanged (themes are opened separately by bootstrapLibrary, in parallel).
// apps/web/src/store/types.ts: ChartMeta gains `themeId?: string`.

// apps/web/src/themes/theme-library.ts (phase 1 stubs)
export interface ThemeListing { themes: ListedTheme[]; failed: boolean }
export interface ListedTheme { id: string; name: string; builtIn: boolean; selectable: boolean; swatches: string[]; theme: StudioTheme | null }
export function listThemes(store: ThemeStore): Promise<ThemeListing>;    // built-ins first, then stored by name
export function defaultTheme(store: ThemeStore): Promise<StudioTheme>;   // never rejects: Clarity when unset, missing, damaged, newer or unreadable
export function setDefaultTheme(store: ThemeStore, id: string | null): Promise<void>;
// themeAssets(store, project) and the write side are phase 3.
```

The scaffold also fixes every file its contract changes break in typecheck that no lane owns (for example the `ChartMeta` fakes), vendors Source Serif 4 and its `@font-face` in `apps/web/src/styles/app.css` beside Inter's, the GridList row in DESIGN.md, `GridList` exported from `apps/web/src/ui/index.ts`, and `docs/architecture.md` rows for `themes/` and `theme-editor/` with their import lists (RFC 10 "Modules and boundaries").

## Phases

### Phase 1: theme model, theme storage and dark mode (MVP)

Demo: open a chart, Visualize, Layout, Dark mode: Dark. The canvas redraws dark; Undo's tooltip reads "Undo: set dark mode to Dark"; Publish, Export image as SVG gives a dark background; Download embed's `index.html` carries `"darkMode":"force"` and its `fallback.png` is drawn dark. `bunx vitest run packages/core/src/theme apps/web/src/store/theme` passes.
Test cases:
- Core, theme model (lane a, node):
  - `parseTheme` accepts every built-in and a full theme with two fonts; refuses, naming the field: wrong `format`; `version` other than 1; missing or empty `name`; `id` with characters outside `[a-z0-9-]`; a font family outside `[A-Za-z0-9 _-]{1,64}` (`Herald;}` and a 65-character name); a weight that is not a number string or a range like `100 900`; a style other than `normal` or `italic`; more than four fonts; a `footer` without boolean `attribution`; `config` that is not an object.
  - A theme with font `data` round-trips through `parseTheme(JSON.parse(JSON.stringify(theme)))` unchanged.
  - `chartTheme`: field absent and `spec.theme` equal to `CLARITY_SNAPSHOT` gives `{ ref: { id: 'clarity', name: 'Clarity' } }`; field absent and a pasted spec with its own theme gives `{}`; a present ref naming no known theme is returned as written.
  - `themeIsCurrent` (deep equality of `resolveTheme` of the chart's `spec.theme` and of the theme's config) is true when only the theme's name differs and for a chart carrying the sparse `CLARITY_SNAPSHOT` against built-in Clarity, false after one categorical color changes.
  - `withTheme` replaces `spec.theme` whole (a key the old theme set and the new one lacks is gone), sets `theme.ref`, keeps `darkMode`, sets `spec.watermark` from `footer.attribution` both ways, and keeps an encoding's color scale range set in Refine.
  - `theme.apply`: result as `withTheme`; label "Apply theme “Herald”"; `OperationInputError` when the input fails `parseTheme`; the operation refuses through `validateSpec` when the config is invalid for the spec; near miss: `darkMode: 'force'` survives.
  - `document.replaceSpec` drops `theme.ref` when the incoming `spec.theme` differs and keeps it when only the title changed.
  - `checkProjectExtensions`: `theme.ref.id` or `theme.ref.name` not text, or `darkMode` not text, throws `ProjectFormatError` naming `theme.ref.id`, `theme.ref.name` or `theme.darkMode`; unknown keys under `theme` survive a parse and serialize round trip; `darkMode: 'dim'` round-trips as written and `darkModeOf` reads it as `off`.
  - `tableProject(imported, broadsheet)` and `newChartFromText(csv, broadsheet)` carry Broadsheet's config and ref; without a theme they keep Clarity; `newChartFromText(json, broadsheet)` keeps the JSON's own theme.
  - Built-ins: `BUILT_IN_THEMES` ids equal `BUILT_IN_IDS` in order; each passes `parseTheme` and `validateSpec` on the revenue sample; each sets the same set of editor-exposed key paths (categorical and fill palettes, sequential and diverging palettes, background, text, gridline, axis, muted, family, sizes, weights, `chromeToChart`, `chartToFooter`, title and source chrome); Broadsheet's family starts with `"Source Serif 4"`; High contrast's text on background is at least 7:1 (`contrastRatio`).
  - `CLARITY_SNAPSHOT` deep-equals OpenChart 9.6.1's `clarity` (a guard that fails when an upgrade changes the deprecated preset, so the snapshot stays frozen and existing charts keep reading as Clarity).
  - `theme.setDarkMode` (scaffold code, tests by lane a): each mode's result and label; `'dim'` is an `OperationInputError` naming `mode`.
- Store and startup (lane b):
  - Contract suite run against both `createIndexedDbThemeStore` (fake-indexeddb) and `createMemoryThemeStore`: a new put with `expectedRevision: null` returns revision 1; a put with an old revision throws `StaleThemeError` whose `current` is the stored meta; delete with an old revision throws `StaleThemeError`; delete of a missing id throws `ThemeNotFoundError`; put or delete of each built-in id throws `ThemeNotAllowedError`; `putAsset` returns the same id for the same bytes and a different id for different bytes; an asset no theme references is gone after the put or delete that dropped the last reference, and one still referenced stays; `getDefaultId` is null until `setDefaultId`, and `setDefaultId(null)` clears it; `list` marks an unparsable body `damaged` and a `version: 2` body `newer`.
  - `openThemeStore` opens `openstudio-themes` at version 1 with stores `themes`, `themeBodies`, `themeAssets`, `settings`, and the chart database `openstudio` stays at version 1; when opening throws, it returns a memory store and a `themesUnavailableReason`.
  - `recordFor` writes `themeId` from `project.theme.ref?.id`, and `rename` of a chart whose new project has no ref writes `themeId: undefined` over an old value.
  - `bootstrapLibrary` and `useThemeStore()` (new, beside `useChartStore()`) expose `themes` and `themesUnavailableReason`.
  - Browser: opening either database at a higher version from the test (a second connection) shows the standing notice "OpenStudio was updated in another tab. Reload to keep saving." in the editor and in the library (`startup-failures.browser.test.tsx` pattern); a fresh render after the previous test deleted the databases shows no notice.
  - `listThemes` puts built-ins first in `BUILT_IN_IDS` order, then stored themes by name; damaged and newer themes are listed with `selectable: false`; a `list` failure gives `failed: true`, built-ins still listed, and one `console.error`. `defaultTheme` returns the stored default, or Clarity with one `console.warn` per session when the id names a missing theme.
  - `renderStudio` gains `themes?: { stored?: StudioTheme[]; defaultId?: string | null }`, seeded through a new `seedThemes` in `apps/web/src/test/storage.ts`, and deletes `openstudio-themes` before seeding as it does `openstudio`. (Reading seeded themes in the mounted app is first observable in phase 3's Theme list and is tested there.)
  - Asset collection: upload an asset, then save a different theme: the asset is still there; save theme A referencing the asset, then save A without it: gone; two themes sharing an asset, delete one: kept. An unreferenced asset older than 24 hours is gone after `openThemeStore`; a younger one stays.
  - `openThemeStore` against a database at version 2 gives the newer-database reason, not the generic one. `defaultTheme` resolves Clarity when `getDefaultId` rejects (one `console.error`) and when the default is damaged or newer (one `console.warn`).
- Dark mode in the editor (lane c, browser):
  - Layout's Appearance section shows "Dark mode" as a `Segmented` with Light, Dark, Reader’s device above Motion, for charts, tables and maps; Light is checked on a chart with no `theme` field.
  - Choosing Dark redraws the canvas with a dark background (the chart's background fill, read from the rendered SVG, changes from light to dark), the radio reads checked, and the Undo tooltip reads "Undo: set dark mode to Dark" (`HistoryButtons.tsx:18` lowercases only the first character); Undo restores the light fill. A canvas selection made before the change is still selected after it.
  - Dark survives leaving to Data and coming back (transition: the segment and the fill both).
  - Image export (Publish, SVG) with Dark has the dark background; with Reader’s device it is light (`exportDarkMode`); a table and a map export follow the same rule.
  - Download embed with Dark: the downloaded `index.html`'s inline document has `"darkMode":"force"` (the existing Download embed helper) and `fallback.png` is rendered with `force` (its decoded corner pixel is the dark background's color, compared as a color value, not a pixel diff); with Reader’s device the fallback is light.
  - `GridList`: arrow keys move between rows, Enter or click selects one row, the selected row is announced, the row's More button is reached with the Right arrow inside the row (React Aria's GridList row is one cell), and its menu opens; shown in the specimen.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/theme/parse.ts, packages/core/src/theme/chart-theme.ts, packages/core/src/theme/built-in.ts, packages/core/src/theme/theme.test.ts, packages/core/src/theme/built-in.test.ts, packages/core/src/theme/theme-regressions.test.ts, packages/core/src/operations/theme.ts, packages/core/src/operations/theme.test.ts, packages/core/src/operations/document.ts, packages/core/src/operations/document.test.ts, packages/core/src/project-format/fields.ts, packages/core/src/project-format/parse.test.ts, packages/core/src/new-chart.ts, packages/core/src/new-chart.test.ts, apps/web/src/styles/design-rules.test.ts | contracts; RFC 10 "Project format and operations", "Engine work"; packages/core/src/operations/layout.ts | | gpt-6.1-sol | running | foreman/themes-1a | core theme tests pass; typecheck |
| b | M | apps/web/src/store/store.regressions.test.ts, apps/web/src/store/open-theme-store.ts, apps/web/src/store/theme-contract.test.ts, apps/web/src/store/theme-regressions.test.ts, apps/web/src/charts/bootstrap.ts, apps/web/src/charts/bootstrap.test.ts, apps/web/src/charts/chart-record.ts, apps/web/src/charts/chart-record.test.ts, apps/web/src/app/StoreProvider.tsx, apps/web/src/app/startup-failures.browser.test.tsx, apps/web/src/store/open-store.ts, apps/web/src/themes/theme-library.ts, apps/web/src/themes/theme-library.test.ts, apps/web/src/themes/theme-library.browser.test.tsx, apps/web/src/test/studio.tsx, apps/web/src/test/storage.ts | contracts; RFC 10 "Modules and boundaries", "Errors"; apps/web/src/store/contract.test.ts, apps/web/src/store/indexeddb-store.ts | | gpt-6.1-sol | running | foreman/themes-1b | store, bootstrap and theme-library tests pass; typecheck |
| c | M | apps/web/src/steps/visualize/layout/LayoutTab.tsx, apps/web/src/steps/visualize/layout/LayoutTab.browser.test.tsx, apps/web/src/steps/visualize/layout/dark-mode.browser.test.tsx, apps/web/src/editor/canvas/Preview.tsx, apps/web/src/editor/canvas/preview-contract.ts, apps/web/src/editor/Canvas.tsx, apps/web/src/steps/publish/FixPreviewDialog.tsx, apps/web/src/editor/commands/image-export.ts, apps/web/src/editor/commands/embed-download.ts, apps/web/src/ui/GridList.tsx, apps/web/src/ui/GridList.browser.test.tsx, apps/web/src/specimen/StatusSpecimens.tsx, apps/web/src/editor/canvas/mount-regressions.browser.test.tsx, apps/web/src/editor/canvas/preview-contract.browser.test.tsx, apps/web/src/editor/canvas/renderer-regressions.browser.test.tsx, apps/web/src/steps/publish/useImageMeasurement.ts, apps/web/src/steps/publish/EmbedSection.tsx, apps/web/src/steps/publish/EmbedSection.browser.test.tsx, apps/web/src/steps/publish/ImageSection.browser.test.tsx, apps/web/src/test/chart-background.ts | contracts; RFC 10 "Interface"; plans/design/mocks/Layout.dc.html; apps/web/src/ui/ReorderList.tsx | | gpt-6.1-terra | running | foreman/themes-1c | dark mode and GridList browser tests pass; typecheck |

#### Lane a brief

- Goal: implement the pure theme model in `packages/core/src/theme/` and the theme operations, so a chart can carry, apply and compare a theme, and the four built-ins exist in code.
- Interface: implement the stubs in `parse.ts`, `chart-theme.ts`, `built-in.ts` and `theme.apply` in `operations/theme.ts` exactly as declared in the contracts; do not change `types.ts`, `dark-mode.ts` or `theme.setDarkMode`. Extend `checkProjectExtensions` in `project-format/fields.ts` with the `theme` shape check (remove `'theme'` from `RESERVED_OBJECTS` and check it separately). Fill in `tableProject` and `newChartFromText` (delimited branch only) to call `withTheme` when a theme is given. `replaceSpec` in `operations/document.ts` drops `theme.ref` when `spec.theme` changes.
- Behavior: every case under "Core, theme model" above. Error sentences: `parseTheme` messages read `The theme's "<path>" field <problem>.` (for example `The theme's "fonts.0.family" field may use only letters, digits, spaces, hyphens and underscores, up to 64 characters.`). `theme.apply` wraps a `ThemeFormatError` as `OperationInputError` with the same message. Built-ins: Clarity is `CLARITY_SNAPSHOT` with name "Clarity" and attribution on; Broadsheet starts from OpenChart's `broadsheet` preset with family `"Source Serif 4", Georgia, serif`; Wire starts from `wire` with Inter and tighter sizes and spacing; High contrast starts from Clarity with text, axis and gridline colors at 7:1 or better and a categorical palette whose adjacent pairs pass `checkPaletteDistinguishability` for deuteranopia. Each built-in writes every editor-exposed key so an OpenChart upgrade cannot move it. Hex values in `built-in.ts` get a named allow entry with its reason in `design-rules.test.ts`, beside `patterns.ts`.
- Decisions already made: "updated" is decided by content, not revision; the snapshot lives in `spec.theme`; `createChart` stays theme-agnostic; imported files, pasted specs, duplicates and backups keep the theme they carry.
- Out of scope: any UI; `files.ts`; locale, logo or title font; changing sample specs in `packages/core/samples/`.
- Done when: `bunx vitest run packages/core/src/theme packages/core/src/operations/theme packages/core/src/operations/document packages/core/src/project-format packages/core/src/new-chart` and `bun run typecheck` pass, each new test seen failing once (say how).

#### Lane b brief

- Goal: themes get their own storage behind `ThemeStore` in a separate IndexedDB database, startup exposes it, and the read side of the theme library works.
- Interface: implement `open-theme-store.ts` and the phase 1 functions of `theme-library.ts` as declared. `bootstrapLibrary` opens the theme store in parallel with the chart store (its own 5 s timeout, so a blocked open adds no startup time) and its result gains `themes` and `themesUnavailableReason`; `openStore`'s result is unchanged. `StoreProvider` adds `useThemeStore(): { themes: ThemeStore; themesUnavailableReason: string | null }`. `recordFor` writes `themeId` (always the key, `undefined` included, because `rename` spreads the old meta under it). Both opens take `onVersionChange`; `StoreProvider` passes a callback that sets React state and renders a standing `Notice` (`isLive={false}`) above the app, "OpenStudio was updated in another tab. Reload to keep saving.", on every screen. It does not use `app/notices.ts`, which is the library's transient one-message channel. Because the flag is component state, a test harness that deletes the databases after unmounting cannot leak it into the next test.
- Behavior: every case under "Store and startup" above. Asset ids are the hex SHA-256 of the bytes (`crypto.subtle`), stored with `addedAt`. Collection on put or delete removes only assets the previous body of that theme referenced and no stored theme references after the write, inside the same transaction; an asset uploaded for a theme not yet saved is never collected by another theme's write. `openThemeStore` also removes assets no theme references whose `addedAt` is over 24 hours old (abandoned uploads). A `VersionError` on open gives the memory store with "This browser holds themes from a newer version of OpenStudio. Reload to use them." (proposed copy); any other failure gives "This browser is not keeping themes. Export themes to save them." A body is `damaged` when `JSON.parse` or `parseTheme` fails and `newer` when its `version` is above 1; neither throws from `list`.
- Decisions already made: a separate database so old tabs keep saving charts and a rollback loses only themes; no chart database version bump; the memory fallback has its own banner (shown in phase 3).
- Out of scope: the write side of the theme library (save, duplicate, delete, import) and `themeAssets`; any Layout UI; font registration.
- Done when: `bunx vitest run apps/web/src/store apps/web/src/charts/bootstrap apps/web/src/charts/chart-record apps/web/src/themes apps/web/src/app/startup-failures` and `bun run typecheck` pass, each new test seen failing once.

#### Lane c brief

- Goal: authors set dark mode in Layout and every output follows it; the `GridList` primitive exists for phase 3's theme list.
- Interface: `LayoutTab` renders an "Appearance" section for every spec kind holding "Dark mode" (`Segmented`, options Light `off`, Dark `force`, Reader’s device `auto`, value `darkModeOf(project)`, change through `theme.setDarkMode`), and Motion below it for charts only, as the `Layout` board draws. `PreviewProps` (`editor/canvas/preview-contract.ts`) gains `darkMode: DarkModeSetting`, which `editor/Canvas.tsx` and `steps/publish/FixPreviewDialog.tsx` pass from `darkModeOf(project)`; `Preview.tsx` remounts when it changes (its mount effect keys on `kind` and `darkMode`) and re-applies the controlled selection after the remount. The remount replays the entrance; that is the stated interim until OpenChart item 7 (in-place color scheme change) lets `packages/mount` switch without remounting in phase 5. `withImage` in `image-export.ts` takes the dark mode and passes `exportDarkMode(...)`, so image export and Download embed's fallback image (`embed-download.ts`) follow the chart. `GridList<T extends { id: string; name: string }>` in `ui/GridList.tsx` (the row's accessible name is `name`): props `label`, `items`, `selectedKey`, `onSelectionChange`, `renderRow(item)` and an optional `rowMenu(item): { label: string; onAction: () => void }[]`, rows styled with the `option-row` utility, the More button (`overflow` icon, `aria-label` "More for <row name>") at the row's end, reached with the Right arrow.
- Behavior: every case under "Dark mode in the editor" above. The canvas renders `auto` as the author's own device setting (OpenChart does this).
- Decisions already made: dark mode is a mount option, not a spec field; image exports render `auto` as light; the embed already reads `project.theme.darkMode`.
- Out of scope: the Theme list in Layout, output locale and logo controls; dark editor chrome; changing `packages/mount` (in-place switching waits for OpenChart item 7).
- Done when: `bunx vitest run apps/web/src/steps/visualize/layout apps/web/src/ui/GridList apps/web/src/editor/export-failure` and `bun run typecheck` pass, each new test seen failing once.

### Phase 2: OpenChart engine items (release 9.7.0)

Repo: `/Users/riley/Projects/openchart`, from `origin/main` e170de55 (the 9.6.1 release; the local main checkout is one commit behind and is not touched). Landing branch `deliver/themes` in the worktree `/Users/riley/Projects/openchart/.claude/worktrees/themes`; lane branches `foreman/themes-2a` to `-2e`; tag `themes-phase-2` in OpenChart. This phase runs alongside phase 1 (decision 2026-11-30: the OpenChart track runs in this run), since it shares no files with OpenStudio; phase 5 waits on its release. Every OpenChart lane follows OpenChart's own `.claude/CLAUDE.md`, `CONVENTIONS.md` and `.claude/rules/` (testing, verification, design-philosophy, spec-grammar): its own worktree, contracts fixed, tests first, no OpenStudio names, nothing breaking at runtime, no new ignores or skips, JSDoc on every export, files under about 250 lines, visual baselines not updated by lanes (listed at hand-off for the orchestrator), and `check:generated` drift reported. Release: version bump and changelog to 9.7.0 per OpenChart's `.claude/rules/releasing.md`, under the standing release permission once the gate is green; the release notes call out the type-level widenings under Risks.

Gate (OpenChart `.github/workflows/ci.yml`): `bun run build && bun run lint && bun run check:boundaries && bun run check:library-bundle && bun run check:tree-shaking && bun run typecheck && bun run check:generated && bun run test:static && bun run test && bun run test:scripts && bunx playwright test --project=invariants --project=invariants-chromium-mobile --project=invariants-chromium-mobile-narrow --project=a11y`.

Demo: `bun run dev`, story "Testing / Fixtures / Theme chrome" (added by the scaffold): a serif title over sans labels, a centered header, a right-aligned footer reading "Source: BLS", a logo in each of the four positions, a `locale: 'de-DE'` line chart reading "1.234,5" with "März 2024" ticks, and a dark choropleth on a paired sequential ramp. Its "Toggle dark" button calls `setTheme` on the mounted chart, table and map with no entrance replay.

Public API, in OpenChart's terms (each row's last cell is why it belongs in a standalone library):

| # | Shape | Why it belongs in OpenChart |
| --- | --- | --- |
| 1 Title font | `ChromeThemeOverride.fontFamily?: string`; `ChromeDefaults.fontFamily?`; `MeasureTextFn` gains an optional 4th parameter `fontFamily?: string` | Editorial charts set headlines in a different face from labels; a per-chart family exists on `ChromeTextStyle` but themes cannot express it |
| 2 Logo | `ThemeConfig.logo?: ThemeLogo \| null`, `ThemeLogo = { src; height; width?; position?: LogoPosition; alt? }`, `LogoPosition = 'top-left' \| 'top-right' \| 'bottom-left' \| 'bottom-right'` (default `bottom-right`); `Chrome.logo?: boolean` (`false` hides the theme logo for one spec); `ResolvedChrome.logo?: ResolvedChromeLogo`; `isSafeLogoSource(src)` | Any publisher brands its charts; the `data:` scheme limit with `<image href>` painting protects every host page |
| 3 Locale | `locale?: string` on all nine spec kinds; `ThemeConfig.locale?`; `ResolvedTheme.locale: SupportedLocale`; `SUPPORTED_LOCALES` (`en-US, en-GB, de-DE, fr-FR, es-ES, pt-BR, pt-PT, it-IT, nl-NL`), `isSupportedLocale`, `matchLocale`; optional locale arguments on the formatters and `FieldFormatContext.locale`. Precedence `spec.locale` > `options.theme.locale` > `spec.theme.locale` > `en-US`; exact (case-insensitive) or bare-language alias match, no region fallback; unknown tags warn and use en-US | Number and date formats are a library concern for every non-US user |
| 4 Prefix | `ChromeThemeOverride.prefix?: string` on any chrome element; `ResolvedChromeElement.prefix?`; `text` stays the authored text, renderers draw `prefix + text`; skipped when the text already starts with it (trimmed, case-insensitive) | House sourcing style is theme data |
| 5 Alignment | `ChromeThemeOverride.textAlign?: 'left' \| 'center' \| 'right'` per element, resolved to `textAnchor` and an anchor `x` | Centered or right-aligned chrome is a common house style |
| 6 Ramp pairs | `ThemeConfig.colors.sequential/diverging?: Record<string, TokenValue[]>`; `ResolvedTheme` stays `string[]`; an unpaired stop keeps its light value in dark mode | Continuous scales need dark ramps for the same reason categorical palettes do |
| 7 setTheme | `setTheme(options: Pick<MountOptions, 'theme' \| 'darkMode'>): void` on `ChartInstance`, `TableInstance` and `GeoMapInstance`, the shape of `RaceInstance.setTheme`; re-renders with no entrance, keeps selection, interaction and reader state; `auto` resolves at call time with no listener; the React, Vue and Svelte wrappers call it instead of recreating | Any site with a dark-mode toggle needs it; remounting replays the entrance and drops state |

Where this differs from RFC 10's wording: alignment is per chrome element (the resolver treats every `ThemeConfig.chrome` key as an element); the prefix is generic and never chosen from the locale; the logo adds `width?` and `alt?`, has no byte cap, and its off switch is `chrome.logo: false`, which `layout.setLogo` writes; locale is typed `string` so a spec from a later release with more tags still renders; currency stays `$` in every locale and compact suffixes stay k/M/B.

Stays in OpenStudio (must not land in OpenChart): theme storage and identity (stores, ids, `ref`, revisions, built-in names, the default, the `StudioTheme` format); snapshots, `themeIsCurrent`, `chartTheme`/`withTheme` and every operation and undo label; font policy (WOFF2 checks, 2 MB, the family-name rule, `themeAssets`, registration); the 200 KB logo cap and upload checks; locale picker display names and the "not available yet" refusal; theme editor behavior (writing a dark pair only on override, contrast flag UI, `footer.attribution` to `watermark`, project `darkMode`).

Scaffold: 576e62ee in OpenChart. Scaffold (one commit; written by a foreman run on gpt-6.1-sol from `plans/sprint-themes.md` phase 2 and reviewed by the orchestrator): (1) types in `core/src/types/spec.ts`, `theme.ts` and `layout.ts` as in the table, with `ThemeBase` gaining `logo: ThemeLogo | null` and `locale: SupportedLocale` (`theme/__tests__/config-parity.test.ts` requires each resolved key on `ThemeConfig`); (2) `core/src/locale/supported.ts` implemented in full; (3) the optional locale parameters in `locale/format.ts` as no-ops; (4) `theme/defaults.ts` (`locale: 'en-US'`, `logo: null`) and `theme/resolve.ts` mapping `fontFamily`, `textAlign`, `prefix`, `locale` (through `matchLocale`) and `logo`, ramps through `resolveTokenLight`; (5) `resolveCompileTheme(specTheme, options, specLocale?)` with `spec.locale` passed from every compile entry; (6) stubs: `core/src/layout/logo-source.ts` (`isSafeLogoSource` false, `readLogoSize` null), `vanilla/src/renderers/logo.ts` (no-op `renderChromeLogo`, called from `renderAttributionBrand` and `svg-renderer.ts`), `engine/src/compiler/validation/theme-chrome.ts` and `validation/locale.ts` (no-ops called from `validateCommonSpecFields`), `setTheme() {}` in `mount.ts`, `table-mount.ts` and `map-mount.ts`; (7) exports from core, engine and vanilla; (8) the Theme chrome story (`animation: false`); (9) `bun run generate`, then the gate once, with SHA and time recorded in the Log.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | packages/core/src/layout/chrome.ts, packages/core/src/layout/chrome-logo.ts, packages/core/src/layout/chrome-align.ts, packages/core/src/layout/logo-source.ts, packages/core/src/layout/text-wrap.ts, packages/engine/src/compiler/validation/theme-chrome.ts, packages/core/src/layout/__tests__/chrome-theme.test.ts, packages/core/src/layout/__tests__/chrome-logo.test.ts, packages/core/src/layout/__tests__/logo-source.test.ts, packages/engine/src/compiler/__tests__/validate-theme-chrome.test.ts, packages/engine/src/layout/__tests__/chrome-theme-sweep.test.ts, docs/codebase-map.md | packages/engine/src/compiler/validation/chrome-links.ts, packages/core/src/layout/__tests__/chrome.test.ts | | gpt-6.1-sol | running | foreman/oc-themes-2a | chrome layout tests pass; build, typecheck, lint |
| b | M | packages/vanilla/src/renderers/chrome.ts, packages/vanilla/src/renderers/logo.ts, packages/vanilla/src/renderers/brand.ts, packages/vanilla/src/table-renderer.ts, packages/vanilla/src/graph/shell.ts, packages/vanilla/src/measure-text.ts, packages/vanilla/src/static-dom.ts, e2e/invariants/chrome-theme.spec.ts, packages/vanilla/src/__tests__/chrome-renderer.test.ts, packages/vanilla/src/__tests__/chrome-logo.test.ts, packages/vanilla/src/__tests__/static-parity.test.ts, packages/vanilla/src/__tests__/export.test.ts | packages/vanilla/src/renderers/attribution-footer.ts, packages/vanilla/src/image-inline.ts | | gpt-6.1-terra | running | foreman/oc-themes-2b | renderer, static and export tests and the chrome-theme invariant pass |
| c | L | packages/core/src/locale/format.ts, packages/core/src/locale/definitions.ts, packages/core/src/locale/format-locale.ts, packages/core/src/accessibility/alt-text.ts, packages/core/src/accessibility/aria.ts, packages/engine/src/compiler/validation/locale.ts, packages/core/src/locale/__tests__/format.test.ts, packages/core/src/locale/__tests__/locale-definitions.test.ts, packages/core/src/accessibility/__tests__/alt-text-locale.test.ts, packages/engine/src/compiler/__tests__/validate-locale.test.ts, packages/engine/src/compile/chart.ts, packages/engine/src/compiler/validate.ts | packages/engine/src/compiler/validation/common-fields.ts | | gpt-6.1-sol | running | foreman/oc-themes-2c | locale and accessibility tests pass; tree-shaking budget raised on purpose |
| d | L | packages/engine/src/format/field-format.ts, packages/engine/src/layout/axes/ticks.ts, packages/engine/src/layout/plan.ts, packages/engine/src/tooltips/compute.ts, packages/engine/src/tables/format-cells.ts, packages/engine/src/legend/continuous.ts, packages/engine/src/legend/size.ts, packages/engine/src/endpoint-labels/compute.ts, packages/engine/src/endpoint-labels/format.ts, packages/engine/src/endpoint-labels/predict.ts, packages/engine/src/charts/_shared/format-label-value.ts, packages/engine/src/charts/_shared/mark-metadata.ts, packages/engine/src/charts/calendar/compute.ts, packages/engine/src/charts/binned-bar/compute.ts, packages/engine/src/charts/rect/index.ts, packages/engine/src/compile/layer.ts, packages/engine/src/sankey/compile-sankey.ts, packages/engine/src/geo/compile-geo-map.ts, packages/engine/src/geo/labels.ts, packages/engine/src/geo/reader-index.ts, packages/engine/src/playback/map-geo-point-tooltip.ts, packages/engine/src/playback/period-labels.ts, packages/engine/src/graphs/compile-graph.ts, packages/vanilla/src/reader-view-model.ts, packages/vanilla/src/map-color-key.ts, packages/engine/src/__tests__/locale-surfaces.test.ts, packages/engine/src/layout/__tests__/locale-ticks-sweep.test.ts, packages/vanilla/src/__tests__/locale-reader.test.ts | packages/engine/src/format/field-format.ts | | gpt-6.1-terra | pending | | every surface prints de-DE values; tick sweep passes |
| e | M | packages/core/src/theme/resolve.ts, packages/core/src/theme/dark-mode.ts, packages/vanilla/src/mount.ts, packages/vanilla/src/mount-types.ts, packages/vanilla/src/table-mount.ts, packages/vanilla/src/map-mount.ts, packages/react/src/Chart.tsx, packages/react/src/DataTable.tsx, packages/react/src/GeoMap.tsx, packages/vue/src/Chart.ts, packages/vue/src/DataTable.ts, packages/vue/src/GeoMap.ts, packages/svelte/src/Chart.svelte, packages/svelte/src/DataTable.svelte, packages/svelte/src/GeoMap.svelte, e2e/invariants/set-theme.spec.ts, packages/core/src/theme/__tests__/ramp-mode-pairs.test.ts, packages/vanilla/src/__tests__/set-theme.test.ts, packages/core/src/types/theme.ts, packages/engine/src/compile/spec-sugar.ts, packages/engine/src/compile/theme-scheme.ts, packages/react/src/__tests__/chart-interaction.test.tsx, packages/vue/src/__tests__/chart-interaction.test.ts, packages/svelte/src/__tests__/chart-interaction.test.ts | packages/vanilla/src/race-mount.ts, packages/core/src/theme/__tests__/palette-mode-pairs.test.ts | | gpt-6.1-terra | running | foreman/oc-themes-2e | ramp pairs and setTheme tests and the set-theme invariant pass |

Lane d's owned list is checked against the scaffold before dispatch (the a11y call site of `generateAltText` is added once found; `compile/layer.ts` changes are format calls only, the scaffold already passes `spec.locale` at its compile entry). Lane b may need `scheduleFontReload` in `mount.ts` (lane e's) to cover chrome families; if so it lists it at hand-off as a follow-up.

#### Lane a brief

- Goal: `computeChrome` lays out the theme title font, alignment, prefix and logo.
- Why it belongs in OpenChart: items 1, 2, 4 and 5 above.
- Behavior: `buildTextStyle` takes `overrides.fontFamily ?? defaults.fontFamily ?? theme.fonts.family`, and `estimateLineCount` and `wrapText` pass `style.fontFamily` to `measureText`. `center` puts x at `width/2 + dx` with anchor `middle`; `right` at `width - pad + dx` with anchor `end`; the rule bar follows the title's alignment. The inline footer is used only when every bottom item is left-aligned, otherwise stacked with brand or watermark on its own row. Measurement uses `prefix + text`; the element keeps `text` and `prefix` apart so editing overlays never write the prefix into the spec. Logo placement in full chrome mode only (width at least `BRAND_MIN_WIDTH`): `top-left` its own row above the rule and eyebrow; `top-right` shrinks the top elements' `maxWidth` by logo width plus gap and makes `topHeight` at least the logo height; `bottom-left` its own row after the footer items; `bottom-right` the right end of the attribution row, brand or watermark moving left. `isSafeLogoSource` accepts only `^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$` and `^data:image/svg\+xml(;charset=utf-8)?(;base64)?,`; an unsafe source draws no logo even from host `options.theme`. Logo size from the PNG IHDR or the SVG `width`/`height`/`viewBox`, else `width`, else square. Validation: `INVALID_VALUE` at `/theme/logo/src` "theme.logo.src must be a data:image/png;base64 or data:image/svg+xml URL.", `/theme/logo/height` "theme.logo.height must be a positive number.", `/theme/chrome/<el>/textAlign` "…must be left, center or right."
- Test cases: a theme title `fontFamily: 'Georgia'` gives `chrome.title.style.fontFamily === 'Georgia'` with subtitle and source on the body family, a per-spec `ChromeTextStyle.fontFamily` still wins, and a fake measurer wider for Georgia wraps the title to two lines and grows `topHeight`; a centered title's x is width/2 with anchor `middle` at 330, 360 and 680; a right-aligned source's right edge is at width minus pad and the footer is stacked when brand or watermark is present; `source.prefix: 'Source: '` with text "BLS" gives `text === 'BLS'`, `prefix === 'Source: '` and line count measured on "Source: BLS", and text "source: BLS" gets no prefix; a 120×40 PNG at height 20 resolves width 60, an SVG with `viewBox="0 0 3 1"` gives width 3×height, no size and no width gives a square; `top-right` shrinks the title's `maxWidth`, `bottom-right` sits right of the watermark, `chrome.logo: false` drops it; `javascript:`, `https:`, `data:text/html` and `data:image/png;base64,"><script>` draw no logo; sweep over every position × widths 330/360/680 × `axisTick` 12/14: plot height above 0, no logo box overlaps a top text box or the plot, x tick labels end above `bottomAnchorY`; a theme without the new fields gives a `ResolvedChrome` deep-equal to today's for the `chrome.test.ts` fixtures.
- Out of scope: painting (b), locale (c, d).
- Done when: `bun run test -- packages/core/src/layout packages/engine/src/compiler/__tests__/validate-theme-chrome packages/engine/src/layout/__tests__/chrome-theme-sweep`, `bun run build && bun run typecheck`, `bun run lint`; the codebase-map row "Chrome layout computation" names the logo, alignment and prefix.

#### Lane b brief

- Goal: every renderer draws a resolved prefix, alignment, family and logo, including static rendering and export.
- Why it belongs in OpenChart: items 1, 2, 4 and 5 above.
- Behavior: `renderChromeElement` draws `prefix + text` and passes `style.fontFamily` to `wrapText`/`measureText`; `measure-text.ts` uses `fontFamily ?? the closure family`; `renderChromeLogo` builds `<image class="oc-chrome-logo" href width height preserveAspectRatio="xMidYMid meet">` with a `<title>` when `alt` is set, re-checks `isSafeLogoSource`, and never inlines SVG markup; the HTML table header and footer get inline `font-family`, `text-align` and the prefix, a top logo in a small inline `<svg>`; the graph shell's HTML heading gets family and alignment; `static-dom.ts` serializes `<image>` and an escaped `href`; `image-inline.ts` already skips `data:` hrefs so export fetches nothing.
- Test cases: prefixed text renders "Source: BLS"; `text-anchor="middle"` with tspans sharing x; exactly one `<image>` with `href` equal to the source and a `<title>` for alt; a source failing the check, forced through a hand-built layout, renders nothing; `renderStaticSVG` and `export('svg')` contain the `<image>` and PNG export fetches nothing; HTML table title has `text-align: center` and the inline family; Chromium invariant `chrome-theme.spec.ts` on the Theme chrome story at 330, 360 and 680 with ticks 12 and 14: every chrome `text` and `image` box inside the SVG, the centered title's box center within 1px of width/2, the right-aligned source's right edge at most width minus pad, the logo box intersecting no chrome text box and no `.oc-mark` box, a two-line serif title's bottom above the plot top.
- Out of scope: geometry (a).
- Done when: `bun run test -- packages/vanilla/src/__tests__/chrome-renderer packages/vanilla/src/__tests__/chrome-logo packages/vanilla/src/__tests__/static-parity packages/vanilla/src/__tests__/export`, `bun run build && bun run test:static`, `bunx playwright test e2e/invariants/chrome-theme.spec.ts --project=invariants --project=invariants-chromium-mobile`, `bun run lint`.

#### Lane c brief

- Goal: every formatter honors a locale tag.
- Why it belongs in OpenChart: item 3 above.
- Behavior: `definitions.ts` holds frozen, CLDR-derived definitions per tag (decimal, thousands, grouping, minus, percent, the d3-time-format locale with CLDR abbreviated months so de-DE gives "März", per-granularity default date patterns such as de `day: '%-d. %b %Y'` and en-GB `'%-d %b %Y'`, a quarter template such as fr "T1 2024"); currency is always `['$', '']`; `format-locale.ts` caches one d3 `formatLocale` and `timeFormatLocale` per tag, and `undefined` or `en-US` returns the existing module constants so output stays byte-identical; `generateAltText`, `generateDataTable` and `generateAriaLabels` take an optional locale for their numbers and dates; `validateLocale` warns `LOCALE_UNSUPPORTED` "locale \"de-CH\" is not supported; using en-US. Supported: …" through the warning channel and never errors. Definitions are frozen in code, not read from `Intl`, so output does not drift between ICU versions. The roughly 3 to 4 KB they add is a deliberate `check:tree-shaking` budget raise in this lane.
- Test cases: `formatNumber(1234.5, 'de-DE') === '1.234,50'` (a locale swaps symbols, never precision, so each de-DE output is the en-US output with its symbols swapped); `formatDate('2024-03-01', 'de-DE', 'month') === 'März 2024'`; `formatPercent(0.45, { locale: 'fr-FR' })` uses U+202F before %; `buildD3Formatter('$,.2f', 'de-DE')(1234.5) === '$1.234,50'`; `buildTemporalFormatter('%B', 'nl-NL')` gives "maart"; compact `1.2k` becomes `1,2k` in de-DE; the SI G-to-B replacement survives; no locale and `en-US` give byte-identical output across the whole existing `format.test.ts`; unknown `xx-YY` falls back to en-US with one warning and `DE-de` matches; alt text keeps its English words with de-DE dates.
- Out of scope: call sites (d), compact suffixes, translating prose.
- Done when: `bun run test -- packages/core/src/locale packages/core/src/accessibility packages/engine/src/compiler/__tests__/validate-locale`, `bun run build && bun run typecheck && bun run check:tree-shaking`, `bun run lint`.

#### Lane d brief

- Goal: the resolved locale reaches axis ticks, labels, tooltips, tables, legends, maps and alt text, by passing `theme.locale` as the locale argument or `FieldFormatContext.locale` at every engine and vanilla call site it owns.
- Why it belongs in OpenChart: item 3 above.
- Test cases: one de-DE fixture per surface (values formatted `,.1f`) prints `1.234,5` and "März" in y ticks, a temporal x, tooltip rows, table cells, endpoint values, the continuous legend, the geo legend, a sankey value, the reader view and alt text; an explicit `axis.format` is honored with locale separators; a de-DE monthly x over 24 months at 330/360/680 × ticks 12/14 shows no overlapping labels and `plan.ts` margins equal the drawn tick widths; every existing engine test passes unchanged with no locale.
- Out of scope: format internals (c). Lane c's implementation is not on this lane's base; tests that need real de-DE output run after c merges, so this lane lands after c and rebases onto it before its review.
- Done when: `bun run test -- packages/engine packages/vanilla/src/__tests__/locale-reader`, `bun run build && bun run typecheck`, `bun run lint`.

#### Lane e brief

- Goal: continuous palettes take light/dark pairs, and charts, tables and maps change theme and dark mode in place.
- Why it belongs in OpenChart: items 6 and 7 above.
- Behavior: `collectTokenPairs` records `colors.sequential` and `colors.diverging` per palette name and stop index in a nested map (palette names may contain dots); `adaptTheme` uses the dark stop when paired, else the light stop. `setTheme` stores an appearance that replaces `options.theme` and `options.darkMode` at every compile, re-renders through the `suppressEntrance` path with no transition, keeps selection, interaction mode, armed tool, highlight and reader panels, toggles `oc-dark`, reschedules the font check when the family changed, and is a no-op after `destroy`. The wrappers call `setTheme` when only theme or dark mode changed, instead of recreating. TileMap, BarList, Sankey and Graph get the method in a follow-up issue.
- Test cases: a sequential `[{light:'#eef',dark:'#113'}, '#00f']` resolves light to `['#eef','#00f']` and dark to `['#113','#00f']`, diverging the same, built-in ramps unchanged in dark mode; on a chart, `setTheme` with force dark adds `oc-dark` and changes the background, the SVG has no `oc-animate`, the selected element and `getInteraction()` are kept, a later `update()` keeps the new theme, `auto` resolves through a stubbed `matchMedia` at call time with no listener added, and after `destroy` it is a no-op; the table and geo map get the same cases; a React prop change from `darkMode="off"` to `"force"` calls `setTheme` once and creates no instance; invariant `set-theme.spec.ts`: after the toggle the SVG node is the same node, the mark count is equal, and no `animationstart` fires.
- Done when: `bun run test -- packages/core/src/theme packages/vanilla/src/__tests__/set-theme` plus each wrapper's tests, `bunx playwright test e2e/invariants/set-theme.spec.ts --project=invariants`, `bun run build && bun run typecheck`, `bun run lint`.

Risks: widening `colors.sequential/diverging` to `TokenValue[]` breaks typecheck for code reading them as `string` (OpenStudio's theme editor among them; phase 4 handles it); `ResolvedChromeElement.x` is the anchor point when `textAlign` is set; hosts that draw chrome themselves must add `prefix`; charts that already set `ChromeTextStyle.fontFamily` may wrap differently because measurement now uses that family (a fix); visual baselines for the Theme chrome story and any story using `chrome.*.style.fontFamily` are listed by the lanes and updated by the orchestrator.

Boundary rule (owner direction, 2026-11-30): OpenChart gets only what a standalone charting library would want on its own, named and shaped in OpenChart's terms. Nothing in OpenChart names OpenStudio, themes-as-stored-records, theme ids, refs or snapshots, "theme updated" detection, font upload checks or the attestation, upload size caps, or editor-only hooks; those stay in `packages/core/src/theme/` and `apps/web/src/themes/`. Engine bugs found here are filed as issues with a minimal repro built against OpenChart main first. How it is enforced: every OpenChart lane brief carries the "Why it belongs in OpenChart" line; each OpenChart lane review gets one extra check, "anything in this diff that only OpenStudio needs, or that is named for OpenStudio's model rather than the library's", and a finding there moves the code back to OpenStudio rather than being fixed in place; OpenStudio's own lanes get the matching check, "logic drawn around an engine gap instead of landing the gap in OpenChart". Releases are cut under the standing permission once the phase's gate is green.

### Phase 3: pick a theme, the default for new charts, and the theme notices

Demo: Layout lists Clarity, Broadsheet, Wire, High contrast and stored themes with three swatches each; picking Broadsheet redraws the chart in Source Serif 4; "Use for new charts" on a row, then a chart made from pasted CSV opens in Broadsheet; a seeded chart whose snapshot is older than its stored theme shows "Theme updated" with Apply; a chart whose theme is not stored shows the missing-theme notice and renders unchanged.
Depends on: phase 1

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/steps/visualize/layout/ThemeSection.tsx, apps/web/src/steps/visualize/layout/ThemeSection.browser.test.tsx, apps/web/src/steps/visualize/layout/theme-notices.browser.test.tsx, apps/web/src/steps/visualize/layout/LayoutTab.tsx | | | gpt-6.1-sol | pending | | |
| b | M | apps/web/src/library/NewChartScreen.tsx, apps/web/src/library/new-chart-import.ts, apps/web/src/editor/commands/importing.ts, apps/web/src/editor/commands/start-chart.ts, apps/web/src/app/RecoveryBoundary.tsx, apps/web/src/library/new-chart-theme.browser.test.tsx, e2e/themes.spec.ts | | | gpt-6.1-sol | pending | | |

(Test cases and briefs written during phase 1.)

### Phase 4: the theme editor, theme files, backups and uploaded fonts in exports

Demo: Edit themes opens `#/themes/<id>`; duplicate Clarity as Herald, change a palette color and the muted color, upload a WOFF2 with the attestation ticked, save; the sheet shows four charts light and dark; an open Herald chart shows "Theme updated"; export and re-import the theme; a backup zip carries themes and the default; an exported SVG and the embed folder carry the uploaded font.
Depends on: phase 3

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/themes/theme-library.ts, apps/web/src/themes/theme-events.ts, apps/web/src/themes/fonts.ts, packages/core/src/theme/files.ts | | | gpt-6.1-sol | pending | | |
| b | L | apps/web/src/theme-editor/, packages/core/samples/theme-sheet.ts, apps/web/src/app/routes.ts, apps/web/src/app/App.tsx | | | gpt-6.1-sol | pending | | |
| c | M | apps/web/src/charts/backup.ts, apps/web/src/charts/import-projects.ts, apps/web/src/editor/commands/image-export.ts, apps/web/src/editor/commands/embed-download.ts, apps/web/src/editor/commands/test-embed.ts, apps/web/src/steps/publish/ | | | gpt-6.1-sol | pending | | |

(Lane 4/b's dialogs split from 4/a and 4/c per the RFC when briefed; test cases and briefs written during phase 3.)

### Phase 5: engine items in the editor

Demo: toggling dark mode no longer replays the chart's entrance (`packages/mount` uses OpenChart's in-place switch); in the theme editor, set a title font, a logo bottom right, a source prefix, centered header alignment and a dark sequential ramp; in Layout set Output locale to German (Germany) and toggle the logo; the chart, its exports and embed follow.
Depends on: phase 4, phase 2

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/operations/theme-locale.ts, packages/core/src/operations/layout-logo.ts, apps/web/src/charts/thumbnail.ts, apps/web/src/steps/visualize/layout/LayoutTab.tsx, apps/web/src/steps/visualize/layout/OutputSection.tsx, packages/mount/src/ | | | gpt-6.1-sol | pending | | |
| b | M | apps/web/src/theme-editor/sections/BrandSection.tsx, apps/web/src/theme-editor/sections/TypographyTitle.tsx | | | gpt-6.1-sol | pending | | |

(Owned files settled when phase 4's layout exists; test cases and briefs written during phase 4.)

### Phase 6: contrast and colorblind flags, and apply a theme to all my charts

Demo: Herald's palette flags two colors hard to tell apart with red-green color blindness and one low-contrast swatch with its ratio; "Apply theme to all my charts" updates every Herald chart not open in another tab and reports the skipped ones.
Depends on: phase 5

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | S | packages/core/src/theme/checks.ts, apps/web/src/theme-editor/sections/PaletteChecks.tsx | | | gpt-6.1-terra | pending | | |
| b | M | apps/web/src/themes/apply-all.ts | | | gpt-6.1-sol | pending | | |

## Log

- 2026-11-30: RFC 10 refreshed against main 7487f11 and OpenChart 9.6.1: re-pathed to the workspace layout; tryopendata/openchart#147 and #148 shipped in 9.4.0, so uploaded-font export moves from RFC phase 3 to this plan's phase 4; E2 shipped as `ThemeConfig.colors.muted`; title font, logo, locale, source prefix, alignment and continuous dark pairs are not in 9.6.1. The embed already reads `project.theme.darkMode` (`embed-document.ts:128`).
- 2026-11-30: grill: OpenChart track in this run; Dependabot PR #9 closed as stale (main already on 9.6.1); RFC 16 local mode started in its own session.
- 2026-11-30: plan critique (opus devil's-advocate, 8 findings), all checked against the code and applied: (1) `Preview` gets only `spec` and remounts only on `kind`, and `MountedVisualization` cannot change dark mode, so lane 1/c owns `preview-contract.ts`, `editor/Canvas.tsx` and `FixPreviewDialog.tsx` and remounts on a dark mode change; OpenChart has no in-place switch outside races, so it becomes engine item 7 (any host with a dark-mode toggle needs it; its own wrappers recreate today), used by phase 5; (2) `app/notices.ts` is the library's transient channel, and `store/` may not import `app/`, so both opens take `onVersionChange` and `StoreProvider` renders the standing notice from state; (3) scaffold fixes the typecheck fallout (`ChartMeta.themeId`, `store.regressions.test.ts` fake) and `openStore`'s result stays unchanged, themes opened separately in parallel; `renderStudio` deletes `openstudio-themes` per test; (4) the Undo tooltip lowercases only the first character, so the expected text is "Undo: set dark mode to Dark"; (5) asset collection removes only assets the written theme's previous body referenced, plus a 24-hour sweep of abandoned uploads at open; (6) `defaultTheme` never rejects, `VersionError` gets its own reason, and the themes open runs in parallel with its own timeout; (7) Download embed's fallback image follows dark mode (lane 1/c owns `embed-download.ts`); (8) phase 5 lane a owns the Layout tab, and the unobservable phase 1 `listThemes` browser case moves to phase 3.
- 2026-11-30: owner direction: OpenChart work must belong in OpenChart; boundary rule and review checks added under phase 2.
- 2026-11-30: lane 1/a asked how Clarity can both equal the sparse 9.6.1 `clarity` preset and write the full editor key set. Answer: `CLARITY_SNAPSHOT` stays exactly the preset (the frozen guard, used by `chartTheme` for inference); built-in Clarity's config is a pinned expansion that resolves identically (tested through `resolveTheme`, light and dark); `themeIsCurrent` compares `resolveTheme` of both configs rather than raw configs, so legacy Clarity charts never show "Clarity was updated".
- 2026-11-30: lane 1/c's required `PreviewProps.darkMode` broke typecheck in three existing preview browser tests the scaffold should have fixed; the lane's scope gained exactly those three files, adding `darkMode="off"` to the callers.
- 2026-11-30: phase 2 (OpenChart) written from the Plan agent's pass over OpenChart at e170de55, boundary list included; it runs alongside phase 1, since it shares no files with OpenStudio. Its scaffold is written by a foreman run and reviewed before lanes start.
- 2026-11-30: lane 1/b's read-side tests need lane 1/a's `parseTheme` and built-ins, a dependency the plan missed. Lane 1/b finishes with those failures listed; after lane 1/a merges, lane 1/b is rebased onto the landing branch and its acceptance rerun before its review.
- 2026-11-30: lane 1/c opus review: NEEDS FIXES, 19 findings, all checked and held. Product: `withImage`'s `'off'` default hid `measureImage`'s missing dark mode (default removed, callers pass it); the hidden canvas remounted on dark mode changes (now through `useShownValue`); GridList selected on arrow keys (`selectionBehavior="replace"` sets `selectOnFocus`) and lacked `dependencies`. Tests: several dark mode assertions passed on an `undefined` fill or a light host; a shared background helper, luminance checks, a forced-dark `matchMedia`, and real selection checks replace them. React Aria's GridList row is one cell, so DESIGN.md and the plan now say the More button is reached with the Right arrow, icon `overflow`. Fixes went back to the lane; docs fixed here.
- 2026-11-30: lane 2/c: `validateLocale` cannot warn from the error validator, so it becomes `localeWarnings` wired into `compileChartInternal`'s `CompileWarning`s (chart and layer path; other kinds fall back silently); the tree-shaking budget raise is allowed in `scripts/check-tree-shaking.mjs`; a locale swaps symbols, never precision (`1.234,50`, correcting the plan). Lane 2/e gains one internal `_rampPairs` field on `ResolvedTheme`; lane 2/a may edit the codebase-map row.
- 2026-11-30: lane 2/b's invariant spec needs lane 2/a's geometry to assert collision, centering and two-line titles; it lands after 2/a and reruns its acceptance against it. Lane 2/e may update the three wrapper tests that asserted recreate-on-theme-change, the behavior this lane replaces.
- 2026-11-30: lane 1/a opus review: NEEDS FIXES, 18 findings, all held. Most serious: `theme.setDarkMode` wrote `project.theme`, after which `chartTheme` stopped inferring Clarity (every existing chart turned dark would stop reading as Clarity); `themeIsCurrent`'s deny-list of OpenChart internals would break when 9.7 adds `_rampPairs` (now an allow-list of public `ResolvedTheme` keys); High contrast's inherited chrome was 4.8:1 and two series were under 3:1; the colorblind test could not fail (OpenChart's default threshold passes red/green). Widened: every operation that changes `spec.theme`, not only `replaceSpec`, drops `theme.ref`, enforced once in `applyOperation` (Publish's 12px axis fix was one such path); Wire pins `axisTick: 12` so it passes OpenChart's own `type.small-axis` check. Upstream issues to file with verified repros: OpenChart's `wire` preset fails its own `type.small-axis` diagnostic; `checkPaletteDistinguishability`'s default threshold accepts a red/green pair under deuteranopia. Lane 2/c may dedupe locale warnings in `compile/layer.ts` (lane 2/d's file, not yet started). Lane 2/e's scope grows to make named map and chart schemes honor the theme's ramps, which they ignored.
- 2026-12-01: OpenChart lanes 2/a (6cff5cfa) and 2/c (dc5d0149) finished with full suites green. Owns widened: 2/a for `docs/codebase-map.md`; 2/c for `compile/chart.ts` (locale warnings appended to `seriesWarnings`) and `compiler/validate.ts` (`validateLocale` removed from `validateSpec`). 2/c also edited lane d's `compile/layer.ts` to dedupe layer warnings, as authorized; lane d starts on top of 2/c. Lane 1/a q3 answered: flattened key-path check treats nullable `rule`, TokenValue pairs and arrays as atomic, and every built-in must have the identical path set. Both OpenChart lanes are in opus review.
- 2026-12-01: OpenChart lane 2/e committed (e660da7a) after a follow-up added highlight, hidden-series and pinned-panel retention tests and watched the set-theme invariant fail (`same: false`) against a replaced SVG. Owns widened for `types/theme.ts`, `spec-sugar.ts`, `theme-scheme.ts` and the three wrapper tests. Authorized overlaps to resolve at merge: `compile/chart.ts` (also lane c) and `legend/continuous.ts` (lane d). Accepted limitation: an unpinned reader preview clears on `setTheme`; a test pins it. In opus review.
