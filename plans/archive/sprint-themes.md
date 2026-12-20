# Plan: themes

Status: DONE 2026-12-01, merged to main locally.
Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.10/shared/scripts/plan_graph.py
Started: 2026-11-30. Timebox: none. Landing branch: deliver/themes, cut from main at 7487f11 (OpenChart 9.6.1), in the landing worktree `/Users/riley/Projects/openstudio/.claude/worktrees/themes`. The OpenChart phase runs in `/Users/riley/Projects/openchart` on its own landing branch `deliver/themes`, cut from OpenChart main at 5cda8428 (9.6.1).
Gate: `rr gate` (lint, typecheck, vitest and Playwright sharded across hosts), or locally `bun run lint && bun run typecheck && bun run test && bun run test:e2e` (about 240 s). Before the merge to main also `STUDIO_TEST_BASE_PATH=/openstudio/ bun run test:e2e`, which is what CI's Linux job runs. Filtered tests: `bunx vitest run <path or pattern>`; one Playwright spec: `STUDIO_TEST_PORT=<port> bunx playwright test e2e/<name>.spec.ts`. Typecheck: `bun run typecheck`.
Runner: `rr gate` for the full gate; plain filtered commands inside lanes, never the full suite.
Worktree setup: `bun install --frozen-lockfile && bunx playwright install chromium`.
Suppressions: biome-ignore, @ts-expect-error, test.fixme
Manifests: bun.lock

Product plan: [10 Themes, branding and locale](10-themes-and-branding.md). Technical RFC: [technical/10-themes-and-branding.md](technical/10-themes-and-branding.md) (reviewed 2026-11-29, refreshed against main and OpenChart 9.6.1 on 2026-11-30). Design boards: `Layout`, `ThemeColors`, `ThemeType`, `ThemeDialogs`, `ThemeChecks` on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), mirrored in `plans/design/mocks/`. `ThemePhone` is out of scope (the editor is laptop-only). Consumes RFC 11 ([technical/11-export-and-embed-bundle.md](../technical/11-export-and-embed-bundle.md)): `packages/mount`, the `svg-with-fonts` export and Download embed's fonts. Index of all plans: [README.md](../README.md).

Scaffold: 95fe776 (phase 1). Known red at the scaffold: `one-path.test.ts` (no operation test names `theme.apply` until lane 1/a); lane 1/a lands first.

Progress (updated at every landing, here, in RFC 10's row of plans/README.md and in the RFC's Status line): phase 1 landed and tagged `themes-phase-1` (2026-12-01: theme model, separate theme store, dark mode in Layout and exports, GridList; boundary review fixed); OpenChart phase 2 lanes a to g merged on its `deliver/themes` (7aa9aca2), tree-shaking budgets settled (3c87a02b); phase 2 tagged `themes-phase-2` on OpenChart (20bc9be7) and released as 9.7.0, then 9.7.1 (review fixes, `textAlign` renamed `align`); OpenStudio on 9.7.1 (9b3ee50), main fast-forwarded to efc1054; phase 3 landed and tagged `themes-phase-3` (2026-12-01: Theme section in Layout, default theme for every new chart, Theme updated and missing-theme notices, reload e2e), merged to main locally; phase 4 landed and tagged `themes-phase-4` (2026-12-01: theme editor at `#/themes`, theme files and backups carrying themes, uploaded fonts in exports, OpenChart 9.8.0), merged to main locally; phases 5 and 7 landed and tagged `themes-phase-5` and `themes-phase-7` (2026-12-01: output locale, logo switch, Brand section with logo and source prefix, title font, alignment, default sequential ramp with dark variants, dark mode switched in place, embed dark mode and theme fonts e2e; OpenChart 9.8.1), merged to main locally; phase 6 landed and tagged `themes-phase-6` (2026-12-01: palette contrast and colorblind flags, apply a theme to all its charts); neon final review: 16 findings fixed; RFC 10 done and merged to main locally (not pushed).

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
- Reserved built-in ids are refused by `ThemeStore.put` and `delete` with `ThemeNotAllowedError` ("Built-in themes cannot be changed. Duplicate this one to edit it."), the same refusal RFC 15 uses for permissions.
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
export function defaultTheme(store: ThemeStore): Promise<StudioTheme | null>;   // never rejects: null when unset, missing, damaged, newer or unreadable (births then skip withTheme)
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
| a | M | packages/core/src/theme/parse.ts, packages/core/src/theme/chart-theme.ts, packages/core/src/theme/built-in.ts, packages/core/src/theme/theme.test.ts, packages/core/src/theme/built-in.test.ts, packages/core/src/theme/theme-regressions.test.ts, packages/core/src/operations/theme.ts, packages/core/src/operations/theme.test.ts, packages/core/src/operations/document.ts, packages/core/src/operations/document.test.ts, packages/core/src/project-format/fields.ts, packages/core/src/project-format/parse.test.ts, packages/core/src/new-chart.ts, packages/core/src/new-chart.test.ts, apps/web/src/styles/design-rules.test.ts, packages/core/src/document.ts, packages/core/src/operations/apply.ts, packages/core/src/operations/apply.test.ts | contracts; RFC 10 "Project format and operations", "Engine work"; packages/core/src/operations/layout.ts | | gpt-6.1-sol | merged | foreman/themes-1a | core theme tests pass; typecheck |
| b | M | apps/web/src/store/store.regressions.test.ts, apps/web/src/store/open-theme-store.ts, apps/web/src/store/theme-contract.test.ts, apps/web/src/store/theme-regressions.test.ts, apps/web/src/charts/bootstrap.ts, apps/web/src/charts/bootstrap.test.ts, apps/web/src/charts/chart-record.ts, apps/web/src/charts/chart-record.test.ts, apps/web/src/app/StoreProvider.tsx, apps/web/src/app/startup-failures.browser.test.tsx, apps/web/src/store/open-store.ts, apps/web/src/themes/theme-library.ts, apps/web/src/themes/theme-library.test.ts, apps/web/src/themes/theme-library.browser.test.tsx, apps/web/src/test/studio.tsx, apps/web/src/test/storage.ts, apps/web/src/editor/Shell.tsx | contracts; RFC 10 "Modules and boundaries", "Errors"; apps/web/src/store/contract.test.ts, apps/web/src/store/indexeddb-store.ts | | gpt-6.1-sol | merged | foreman/themes-1b | store, bootstrap and theme-library tests pass; typecheck |
| c | M | apps/web/src/steps/visualize/layout/LayoutTab.tsx, apps/web/src/steps/visualize/layout/LayoutTab.browser.test.tsx, apps/web/src/steps/visualize/layout/dark-mode.browser.test.tsx, apps/web/src/editor/canvas/Preview.tsx, apps/web/src/editor/canvas/preview-contract.ts, apps/web/src/editor/Canvas.tsx, apps/web/src/steps/publish/FixPreviewDialog.tsx, apps/web/src/editor/commands/image-export.ts, apps/web/src/editor/commands/embed-download.ts, apps/web/src/ui/GridList.tsx, apps/web/src/ui/GridList.browser.test.tsx, apps/web/src/specimen/StatusSpecimens.tsx, apps/web/src/editor/canvas/mount-regressions.browser.test.tsx, apps/web/src/editor/canvas/preview-contract.browser.test.tsx, apps/web/src/editor/canvas/renderer-regressions.browser.test.tsx, apps/web/src/steps/publish/useImageMeasurement.ts, apps/web/src/steps/publish/EmbedSection.tsx, apps/web/src/steps/publish/EmbedSection.browser.test.tsx, apps/web/src/steps/publish/ImageSection.browser.test.tsx, apps/web/src/test/chart-background.ts | contracts; RFC 10 "Interface"; plans/design/mocks/Layout.dc.html; apps/web/src/ui/ReorderList.tsx | | gpt-6.1-terra | merged | foreman/themes-1c | dark mode and GridList browser tests pass; typecheck |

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

Scaffold: 576e62ee in OpenChart. Scaffold (one commit; written by a foreman run on gpt-6.1-sol from `plans/archive/sprint-themes.md` phase 2 and reviewed by the orchestrator): (1) types in `core/src/types/spec.ts`, `theme.ts` and `layout.ts` as in the table, with `ThemeBase` gaining `logo: ThemeLogo | null` and `locale: SupportedLocale` (`theme/__tests__/config-parity.test.ts` requires each resolved key on `ThemeConfig`); (2) `core/src/locale/supported.ts` implemented in full; (3) the optional locale parameters in `locale/format.ts` as no-ops; (4) `theme/defaults.ts` (`locale: 'en-US'`, `logo: null`) and `theme/resolve.ts` mapping `fontFamily`, `textAlign`, `prefix`, `locale` (through `matchLocale`) and `logo`, ramps through `resolveTokenLight`; (5) `resolveCompileTheme(specTheme, options, specLocale?)` with `spec.locale` passed from every compile entry; (6) stubs: `core/src/layout/logo-source.ts` (`isSafeLogoSource` false, `readLogoSize` null), `vanilla/src/renderers/logo.ts` (no-op `renderChromeLogo`, called from `renderAttributionBrand` and `svg-renderer.ts`), `engine/src/compiler/validation/theme-chrome.ts` and `validation/locale.ts` (no-ops called from `validateCommonSpecFields`), `setTheme() {}` in `mount.ts`, `table-mount.ts` and `map-mount.ts`; (7) exports from core, engine and vanilla; (8) the Theme chrome story (`animation: false`); (9) `bun run generate`, then the gate once, with SHA and time recorded in the Log.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | packages/core/src/layout/chrome.ts, packages/core/src/layout/chrome-logo.ts, packages/core/src/layout/chrome-align.ts, packages/core/src/layout/logo-source.ts, packages/core/src/layout/text-wrap.ts, packages/engine/src/compiler/validation/theme-chrome.ts, packages/core/src/layout/__tests__/chrome-theme.test.ts, packages/core/src/layout/__tests__/chrome-logo.test.ts, packages/core/src/layout/__tests__/logo-source.test.ts, packages/engine/src/compiler/__tests__/validate-theme-chrome.test.ts, packages/engine/src/layout/__tests__/chrome-theme-sweep.test.ts, docs/codebase-map.md | packages/engine/src/compiler/validation/chrome-links.ts, packages/core/src/layout/__tests__/chrome.test.ts | | gpt-6.1-sol | merged | foreman/oc-themes-2a | chrome layout tests pass; build, typecheck, lint |
| b | M | packages/vanilla/src/renderers/chrome.ts, packages/vanilla/src/renderers/logo.ts, packages/vanilla/src/renderers/brand.ts, packages/vanilla/src/table-renderer.ts, packages/vanilla/src/graph/shell.ts, packages/vanilla/src/measure-text.ts, packages/vanilla/src/static-dom.ts, e2e/invariants/chrome-theme.spec.ts, packages/vanilla/src/__tests__/chrome-renderer.test.ts, packages/vanilla/src/__tests__/chrome-logo.test.ts, packages/vanilla/src/__tests__/static-parity.test.ts, packages/vanilla/src/__tests__/export.test.ts, packages/core/src/layout/chrome.ts, packages/vanilla/src/barlist-renderer.ts, packages/vanilla/src/map-renderer.ts, packages/vanilla/src/race/shell.ts, packages/vanilla/src/render-context.ts, packages/vanilla/src/renderers/attribution-footer.ts, packages/vanilla/src/sankey-renderer.ts, packages/vanilla/src/svg-renderer.ts, packages/vanilla/src/table-svg-renderer.ts, packages/vanilla/src/tilemap-renderer.ts | packages/vanilla/src/image-inline.ts | | gpt-6.1-terra | merged | foreman/oc-themes-2b | renderer, static and export tests and the chrome-theme invariant pass |
| c | L | packages/core/src/locale/format.ts, packages/core/src/locale/definitions.ts, packages/core/src/locale/format-locale.ts, packages/core/src/accessibility/alt-text.ts, packages/core/src/accessibility/aria.ts, packages/engine/src/compiler/validation/locale.ts, packages/core/src/locale/__tests__/format.test.ts, packages/core/src/locale/__tests__/locale-definitions.test.ts, packages/core/src/accessibility/__tests__/alt-text-locale.test.ts, packages/engine/src/compiler/__tests__/validate-locale.test.ts, packages/engine/src/compile/chart.ts, packages/engine/src/compiler/validate.ts, packages/core/src/locale/supported.ts, packages/core/src/locale/__tests__/supported.test.ts | packages/engine/src/compiler/validation/common-fields.ts | | gpt-6.1-sol | merged | foreman/oc-themes-2c | locale and accessibility tests pass; tree-shaking budget raised on purpose |
| d | L | packages/engine/src/format/field-format.ts, packages/engine/src/layout/axes/ticks.ts, packages/engine/src/layout/plan.ts, packages/engine/src/layout/axes.ts, packages/engine/src/layout/scales.ts, packages/engine/src/compile/chart.ts, packages/engine/src/compile/layer.ts, packages/engine/src/compile/faceted.ts, packages/engine/src/compile/accessibility.ts, packages/engine/src/tooltips/compute.ts, packages/engine/src/charts/_shared/mark-metadata.ts, packages/engine/src/charts/_shared/format-label-value.ts, packages/engine/src/charts/pie/labels.ts, packages/engine/src/charts/binned-bar/compute.ts, packages/engine/src/charts/calendar/compute.ts, packages/engine/src/charts/rect/index.ts, packages/engine/src/endpoint-labels/compute.ts, packages/engine/src/endpoint-labels/format.ts, packages/engine/src/endpoint-labels/predict.ts, packages/engine/src/tables/format-cells.ts, packages/engine/src/tables/compile-table.ts, packages/engine/src/legend/continuous.ts, packages/engine/src/legend/size.ts, packages/vanilla/src/reader-view-model.ts, packages/engine/src/barlist/compile-barlist.ts, packages/engine/src/__tests__/locale-surfaces.test.ts, packages/engine/src/layout/__tests__/locale-ticks-sweep.test.ts, packages/vanilla/src/__tests__/locale-reader.test.ts | packages/core/src/locale/format.ts | | gpt-6.1-sol | merged | foreman/oc-themes-2d2 | every chart, axis, tooltip, table, legend, accessibility and reader value prints in the spec locale; en-US unchanged |
| e | M | packages/core/src/theme/resolve.ts, packages/core/src/theme/dark-mode.ts, packages/vanilla/src/mount.ts, packages/vanilla/src/mount-types.ts, packages/vanilla/src/table-mount.ts, packages/vanilla/src/map-mount.ts, packages/react/src/Chart.tsx, packages/react/src/DataTable.tsx, packages/react/src/GeoMap.tsx, packages/vue/src/Chart.ts, packages/vue/src/DataTable.ts, packages/vue/src/GeoMap.ts, packages/svelte/src/Chart.svelte, packages/svelte/src/DataTable.svelte, packages/svelte/src/GeoMap.svelte, e2e/invariants/set-theme.spec.ts, packages/core/src/theme/__tests__/ramp-mode-pairs.test.ts, packages/vanilla/src/__tests__/set-theme.test.ts, packages/core/src/types/theme.ts, packages/engine/src/compile/spec-sugar.ts, packages/engine/src/compile/theme-scheme.ts, packages/react/src/__tests__/chart-interaction.test.tsx, packages/vue/src/__tests__/chart-interaction.test.ts, packages/svelte/src/__tests__/chart-interaction.test.ts, docs/integration-guide.md, docs/reference/react.md, docs/reference/svelte.md, docs/reference/vue.md, llms-full.txt, packages/core/src/colors/index.ts, packages/core/src/colors/palettes.ts, packages/core/src/index.ts, packages/engine/src/compile/__tests__/theme-scheme.test.ts, packages/engine/src/tilemap/__tests__/compile-tilemap.test.ts, packages/engine/src/tilemap/compile-tilemap.ts, packages/react/src/__tests__/DataTable.test.tsx, packages/react/src/__tests__/GeoMap.test.tsx, packages/svelte/src/__tests__/DataTable.test.ts, packages/svelte/src/__tests__/GeoMap.test.ts, packages/vanilla/src/__tests__/set-theme-font.test.ts, packages/vanilla/src/__tests__/set-theme-lifecycle.test.ts, packages/vanilla/src/__tests__/set-theme-ramp.test.ts, packages/vanilla/src/interactions/keyboard-nav.ts, packages/vue/src/__tests__/DataTable.test.ts, packages/vue/src/__tests__/GeoMap.test.ts | packages/vanilla/src/race-mount.ts, packages/core/src/theme/__tests__/palette-mode-pairs.test.ts | | gpt-6.1-terra | merged | foreman/oc-themes-2e | ramp pairs and setTheme tests and the set-theme invariant pass |
| f | S | packages/vanilla/src/measure-text.ts, packages/vanilla/src/mount.ts, packages/vanilla/src/table-mount.ts, packages/vanilla/src/map-mount.ts, packages/vanilla/src/barlist-mount.ts, packages/vanilla/src/tilemap-mount.ts, packages/vanilla/src/sankey-mount.ts, packages/vanilla/src/race-mount.ts, packages/vanilla/src/__tests__/font-race.test.ts, packages/vanilla/src/__tests__/chrome-font-reload.test.ts, packages/vanilla/src/__tests__/set-theme-font.test.ts | packages/core/src/types/theme.ts, packages/vanilla/src/render-context.ts | | gpt-6.1-terra | merged | foreman/oc-themes-2f | every mount reloads when a chrome font family finishes loading; font-race and full suite pass |
| g | M | packages/engine/src/geo/compile-geo-map.ts, packages/engine/src/geo/labels.ts, packages/engine/src/geo/reader-index.ts, packages/vanilla/src/map-color-key.ts, packages/engine/src/playback/map-geo-frames.ts, packages/engine/src/playback/map-geo-point-tooltip.ts, packages/engine/src/playback/map-geo-tooltips.ts, packages/engine/src/playback/map-types.ts, packages/engine/src/playback/period-labels.ts, packages/engine/src/race/a11y.ts, packages/engine/src/race/frame.ts, packages/engine/src/race/layout-line.ts, packages/engine/src/race/layout-table.ts, packages/engine/src/race/marks.ts, packages/vanilla/src/race/static-svg.ts, packages/engine/src/sankey/compile-sankey.ts, packages/engine/src/sankey/node-labels.ts, packages/engine/src/graphs/compile-graph.ts, packages/engine/src/__tests__/locale-geo-race.test.ts, packages/vanilla/src/__tests__/locale-map-race.test.ts | packages/core/src/locale/format.ts | | gpt-6.1-terra | merged | foreman/oc-themes-2g | every map, playback, race, sankey and graph value prints in the spec locale; en-US unchanged |

Lane d's owned list is checked against the scaffold before dispatch (the a11y call site of `generateAltText` is added once found; `compile/layer.ts` changes are format calls only, the scaffold already passes `spec.locale` at its compile entry). Lane b may need `scheduleFontReload` in `mount.ts` (lane e's) to cover chrome families; if so it lists it at hand-off as a follow-up.

#### Lane a brief

- Goal: `computeChrome` lays out the theme title font, alignment, prefix and logo.
- Why it belongs in OpenChart: items 1, 2, 4 and 5 above.
- Behavior: `buildTextStyle` takes `overrides.fontFamily ?? defaults.fontFamily ?? theme.fonts.family`, and `estimateLineCount` and `wrapText` pass `style.fontFamily` to `measureText`. `center` puts x at `width/2 + dx` with anchor `middle` (with a top-right logo, the middle of the space left of the logo); `right` at `width - pad + dx` with anchor `end`; the rule bar follows the title's alignment. The inline footer is used only when every bottom item is left-aligned, otherwise stacked with brand or watermark on its own row. Measurement uses `prefix + text`; the element keeps `text` and `prefix` apart so editing overlays never write the prefix into the spec. Logo placement in full chrome mode only (width at least `BRAND_MIN_WIDTH`): `top-left` its own row above the rule and eyebrow; `top-right` shrinks the top elements' `maxWidth` by logo width plus gap and makes `topHeight` at least the logo height; `bottom-left` its own row after the footer items; `bottom-right` the right end of the attribution row, brand or watermark moving left. `isSafeLogoSource` accepts only `^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$` and `^data:image/svg\+xml(;charset=utf-8)?(;base64)?,`; an unsafe source draws no logo even from host `options.theme`. Logo size from the PNG IHDR or the SVG `width`/`height`/`viewBox`, else `width`, else square. Validation: `INVALID_VALUE` at `/theme/logo/src` "theme.logo.src must be a data:image/png;base64 or data:image/svg+xml URL.", `/theme/logo/height` "theme.logo.height must be a positive number.", `/theme/chrome/<el>/textAlign` "…must be left, center or right."
- Test cases: a theme title `fontFamily: 'Georgia'` gives `chrome.title.style.fontFamily === 'Georgia'` with subtitle and source on the body family, a per-spec `ChromeTextStyle.fontFamily` still wins, and a fake measurer wider for Georgia wraps the title to two lines and grows `topHeight`; a centered title's x is width/2 with anchor `middle` at 330, 360 and 680; a right-aligned source's right edge is at width minus pad and the footer is stacked when brand or watermark is present; `source.prefix: 'Source: '` with text "BLS" gives `text === 'BLS'`, `prefix === 'Source: '` and line count measured on "Source: BLS", and text "source: BLS" gets no prefix; a 120×40 PNG at height 20 resolves width 60, an SVG with `viewBox="0 0 3 1"` gives width 3×height, no size and no width gives a square; `top-right` shrinks the title's `maxWidth`, `bottom-right` sits right of the watermark, `chrome.logo: false` drops it; `javascript:`, `https:`, `data:text/html` and `data:image/png;base64,"><script>` draw no logo; sweep over every position × widths 330/360/680 × `axisTick` 12/14: plot height above 0, no logo box overlaps a top text box or the plot, x tick labels end above `bottomAnchorY`; a theme without the new fields gives a `ResolvedChrome` deep-equal to today's for the `chrome.test.ts` fixtures.
- Out of scope: painting (b), locale (c, d).
- Done when: `bun run test -- packages/core/src/layout packages/engine/src/compiler/__tests__/validate-theme-chrome packages/engine/src/layout/__tests__/chrome-theme-sweep`, `bun run build && bun run typecheck`, `bun run lint`; the codebase-map row "Chrome layout computation" names the logo, alignment and prefix.

#### Lane b brief

- Goal: every renderer draws a resolved prefix, alignment, family and logo, including static rendering and export.
- Why it belongs in OpenChart: items 1, 2, 4 and 5 above.
- Behavior: `renderChromeElement` draws `prefix + text` and passes `style.fontFamily` to `wrapText`/`measureText`; `measure-text.ts` uses `fontFamily ?? the closure family`; `renderChromeLogo` builds `<image class="oc-chrome-logo" href width height preserveAspectRatio="xMidYMid meet">` with a `<title>` when `alt` is set, re-checks `isSafeLogoSource`, and never inlines SVG markup; the HTML table header and footer get inline `font-family`, `text-align` and the prefix, a top logo in a small inline `<svg>`; the graph shell's HTML heading gets family and alignment; `static-dom.ts` serializes `<image>` and an escaped `href`; `image-inline.ts` already skips `data:` hrefs so export fetches nothing.
- Test cases: prefixed text renders "Source: BLS"; `text-anchor="middle"` with tspans sharing x; exactly one `<image>` with `href` equal to the source and a `<title>` for alt; a source failing the check, forced through a hand-built layout, renders nothing; `renderStaticSVG` and `export('svg')` contain the `<image>` and PNG export fetches nothing; HTML table title has `text-align: center` and the inline family; Chromium invariant `chrome-theme.spec.ts` on the Theme chrome story at 330, 360 and 680 with ticks 12 and 14: every chrome `text` and `image` box inside the SVG, the centered title's box center within 1px of the center of its region (width/2, or the middle of the space left of a top-right logo), the right-aligned source's right edge at most width minus pad, the logo box intersecting no chrome text box and no `.oc-mark` box, a two-line serif title's bottom above the plot top.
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
| a | M | apps/web/src/steps/visualize/layout/ThemeSection.tsx, apps/web/src/steps/visualize/layout/ThemeSection.browser.test.tsx, apps/web/src/steps/visualize/layout/theme-notices.browser.test.tsx, apps/web/src/steps/visualize/layout/LayoutTab.tsx, apps/web/src/steps/visualize/layout/LayoutTab.browser.test.tsx | RFC 10 Interface, Errors; Layout and ThemeDialogs boards | contract-3a | gpt-6.1-sol | merged | foreman/themes-3a | Theme section and notice browser tests pass; typecheck |
| b | M | apps/web/src/library/NewChartScreen.tsx, apps/web/src/library/new-chart-import.ts, apps/web/src/editor/commands/importing.ts, apps/web/src/editor/commands/start-chart.ts, apps/web/src/editor/commands/commands.ts, apps/web/src/editor/EditorProvider.tsx, apps/web/src/app/RecoveryBoundary.tsx, apps/web/src/test/command-deps.ts, apps/web/src/library/new-chart-theme.browser.test.tsx, apps/web/src/editor/commands/new-chart-theme.browser.test.tsx | RFC 10 Current state, Project format and operations | contract-3b | gpt-6.1-sol | merged | foreman/themes-3b | every birth site starts in the default; near misses keep theirs; typecheck |

Test cases and briefs are the lane contracts (scratchpad contract-3a.md and contract-3b.md). The Playwright reload case (set a default in Layout, reload, a pasted CSV chart opens in it; boundary: reload) needs both lanes and is written by the orchestrator at phase 3 close in `e2e/themes.spec.ts`.

### Phase 4: the theme editor, theme files, backups and uploaded fonts in exports

Demo: Edit themes opens `#/themes/<id>`; duplicate Clarity as Herald, change a palette color and the muted color, upload a WOFF2 with the attestation ticked, save; the sheet shows four charts light and dark; an open Herald chart shows "Theme updated"; export and re-import the theme; a backup zip carries themes and the default; an exported SVG and the embed folder carry the uploaded font.
Depends on: phase 3

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/theme/files.ts, packages/core/src/theme/files.test.ts, apps/web/src/themes/theme-library.ts, apps/web/src/themes/theme-library.test.ts, apps/web/src/themes/theme-library-write.test.ts, apps/web/src/themes/theme-assets.test.ts, apps/web/src/themes/theme-events.ts, apps/web/src/themes/theme-events.test.ts, apps/web/src/themes/fonts.ts, apps/web/src/themes/fonts.browser.test.ts | RFC 10 Modules, Errors, Engine work (export fonts); plan Log finding 18; store/open-theme-store.ts, store/theme-errors.ts, charts/library-events.ts (pattern only), core/theme/parse.ts | contract-4a | gpt-6.1-sol | pending | | `bunx vitest run packages/core/src/theme apps/web/src/themes` and typecheck pass; each new test seen failing once |
| b | L | apps/web/src/theme-editor/ (everything except ImportThemeDialog.tsx): ThemeEditorScreen.tsx, ThemeList.tsx, ThemeSheet.tsx, useThemeDraft.ts, DeleteThemeDialog.tsx, sections/TypographySection.tsx, sections/FontUpload.tsx, sections/ColorsSection.tsx, sections/FooterSection.tsx, sections/LayoutSection.tsx, and the tests theme-editor.browser.test.tsx, theme-edit.browser.test.tsx, theme-fonts.browser.test.tsx, theme-leave.browser.test.tsx, theme-conflicts.browser.test.tsx; packages/core/samples/theme-sheet.ts, packages/core/test/theme-sheet.test.ts; apps/web/src/app/routes.test.ts, apps/web/src/app/App.tsx, apps/web/src/app/leave-guard.ts; apps/web/src/ui/Dropzone.tsx, apps/web/src/ui/inputs.browser.test.tsx (Dropzone cases) | RFC Interface rows for the editor, sheet, palette and font upload; ThemeColors, ThemeType, ThemeDialogs boards; DESIGN.md; ui/ReorderList, ColorField, PalettePicker, Dialog, Notice, GridList; packages/mount | contract-4b | gpt-6.1-sol | pending | | `bunx vitest run apps/web/src/theme-editor apps/web/src/app/routes packages/core/test/theme-sheet apps/web/src/ui/inputs` and typecheck pass |
| c | M | apps/web/src/themes/theme-backup.ts, apps/web/src/themes/theme-backup.test.ts, apps/web/src/charts/backup.ts, apps/web/src/charts/backup.test.ts, apps/web/src/charts/import-projects.ts, apps/web/src/charts/import-projects.test.ts, apps/web/src/library/useLibraryBackup.ts, apps/web/src/library/backup-notice.ts, apps/web/src/library/backup.browser.test.tsx, apps/web/src/editor/commands/image-export.ts, apps/web/src/editor/commands/embed-download.ts, apps/web/src/editor/commands/test-embed.ts, apps/web/src/editor/commands/downloads.ts, apps/web/src/editor/useThemeFonts.ts, apps/web/src/editor/EditorProvider.tsx, apps/web/src/steps/publish/PublishStep.tsx, apps/web/src/steps/publish/FontNotice.tsx, apps/web/src/steps/publish/theme-fonts.browser.test.tsx, e2e/theme-files.spec.ts | RFC Engine work (fonts), Errors (fallback font), Testing; RFC 11 embed folder; packages/core/src/embed-folder.ts; packages/mount/src/export.ts; e2e/support/embed.ts (`drawingOf`), e2e/support/backup.ts | contract-4c | gpt-6.1-sol | pending | | `bunx vitest run apps/web/src/charts/backup apps/web/src/charts/import-projects apps/web/src/themes/theme-backup apps/web/src/library/backup apps/web/src/steps/publish/theme-fonts apps/web/src/editor/export-failure`, the spec, and typecheck pass |
| d | S | apps/web/src/theme-editor/ImportThemeDialog.tsx, apps/web/src/theme-editor/ImportThemeDialog.browser.test.tsx, apps/web/src/steps/visualize/layout/ThemeSection.tsx, apps/web/src/steps/visualize/layout/theme-entry.browser.test.tsx | ThemeDialogs board (Import, Layout notices), Layout board (row menu "Edit theme", "Edit themes"); 3a's ThemeSection tests | contract-4d | gpt-6.1-terra | pending | | `bunx vitest run apps/web/src/theme-editor/ImportThemeDialog apps/web/src/steps/visualize/layout` and typecheck pass |

Lane a lands first. Lane b starts from the scaffold beside a, then rebases onto a and reruns its acceptance. Lanes c and d start from a's merge. Lane b's Import button renders d's `ImportThemeDialog` stub until d lands. Lane d may not rewrite 3a's ThemeSection and theme-notices tests. `charts/` cannot import `themes/` (`docs/architecture.md`), so the theme side of backups lives in `themes/theme-backup.ts` and `library/useLibraryBackup.ts` composes the two. Theme events use their own channel, `openstudio.themes`. Phase 4 lane c writes the bundled built-in fonts plus `themeAssets` into the embed folder, which fixes Broadsheet embeds lacking Source Serif 4; phase 7 lane a shrinks to the dark-mode embed check. The Sequential and Diverging pickers stay off the screen until OpenChart ships `colors.defaultSequential` (lane oc-theme-gaps; the diverging half was dropped because the engine has no default diverging lookup). "Axis labels weight" stays off: OpenChart has no theme key for it. Variable-font export waits on the same OpenChart release; lane c uses a static-weight font until then.

#### Scaffold for these lanes (one commit; signatures and stubs, except routes)

```ts
// packages/core/src/theme/files.ts
/** Largest font file a theme takes (2 MB). */
export const MAX_FONT_BYTES = 2 * 1024 * 1024;
/** Most font files one theme holds. */
export const MAX_THEME_FONTS = 4;
/** An uploaded font that cannot be used. The message is the inline sentence. */
export class FontFileError extends ImportRefusedError {
  readonly reason: 'not-woff2' | 'too-large';
}
/** Signature `wOF2`, header length (offset 8, u32 BE) equal to byteLength, numTables (offset 12, u16 BE) 1..64, size <= MAX_FONT_BYTES. @throws {FontFileError} */
export function checkWoff2(bytes: Uint8Array): void;
/** Base64 of the bytes, as a theme file's fonts[].data. */
export function encodeFontData(bytes: Uint8Array): string;
/** Decodes fonts[index].data and runs checkWoff2. @throws {ThemeFormatError} naming `fonts.<index>.data`. */
export function decodeFontData(data: string, index: number): Uint8Array;
/** First family of each chart text stack: fonts.family and chrome.*.fontFamily. Not fonts.mono (built-ins name an unbundled JetBrains Mono). Generic keywords removed, quotes stripped, deduped. */
export function themeFamilies(config: ThemeConfig | undefined): string[];

// apps/web/src/themes/theme-library.ts (additions; phase 1 exports unchanged)
export type OpenedTheme =
  | { kind: 'built-in'; theme: StudioTheme }
  | { kind: 'stored'; theme: StudioTheme; meta: ThemeMeta }
  | { kind: 'unreadable'; meta: ThemeMeta }        // damaged or newer
  | { kind: 'missing' };
/** @throws StoreUnavailableError */
export function openTheme(store: ThemeStore, id: string): Promise<OpenedTheme>;
/** Slug of name in [a-z0-9-] (max 40), never a built-in or taken id; "-2", "-3"… on collision; "theme" when empty. */
export function themeIdFor(name: string, taken: ReadonlySet<string>): string;
/** Puts the theme with every fonts[].data removed and updatedAt = now, then announces themeChanged.
 * @throws StaleThemeError, StoreFullError, StoreUnavailableError, ThemeNotAllowedError, ThemeFormatError, ThemeAssetMissingError */
export function saveTheme(store: ThemeStore, theme: StudioTheme, expectedRevision: number | null): Promise<ThemeMeta>;
/** Saves source under themeIdFor(name) with name `Copy of <source.name>` unless given; same assetIds. @throws as saveTheme */
export function duplicateTheme(store: ThemeStore, source: StudioTheme, name?: string): Promise<{ theme: StudioTheme; meta: ThemeMeta }>;
/** Deletes and announces. @throws ThemeNotFoundError, StaleThemeError, ThemeNotAllowedError, StoreFullError, StoreUnavailableError */
export function deleteTheme(store: ThemeStore, id: string, expectedRevision: number): Promise<void>;
/** checkWoff2, then putAsset. @throws FontFileError, StoreFullError, StoreUnavailableError */
export function uploadFont(store: ThemeStore, file: Blob): Promise<string>;
/** UTF-8 JSON, parseTheme, every font has data passing decodeFontData; assetId rewritten to sha256(data). @throws ThemeFormatError */
export function readThemeFile(bytes: Uint8Array): Promise<StudioTheme>;
export type ThemeImportPlan =
  | { kind: 'add'; theme: StudioTheme }
  | { kind: 'same'; theme: StudioTheme }   // identical content: import writes nothing
  | { kind: 'collision'; theme: StudioTheme; existing: ThemeMeta | null; canReplace: boolean }; // existing null + canReplace false for a built-in id
/** @throws StoreUnavailableError */
export function planThemeImport(store: ThemeStore, theme: StudioTheme): Promise<ThemeImportPlan>;
/** putAsset for each font, then saveTheme. 'copy' uses duplicate naming. @throws as saveTheme */
export function importTheme(store: ThemeStore, plan: Exclude<ThemeImportPlan, { kind: 'same' }>, choice: 'add' | 'replace' | 'copy'): Promise<{ theme: StudioTheme; meta: ThemeMeta }>;
/** `<id>.theme.json` with every font's data filled. @throws ThemeAssetMissingError, StoreUnavailableError */
export function exportThemeFile(store: ThemeStore, theme: StudioTheme): Promise<{ name: string; bytes: Uint8Array }>;
export interface ThemeAssetFont { family: string; weight: string; style: 'normal' | 'italic'; bytes: Uint8Array }
export interface ThemeAssets { fonts: ThemeAssetFont[]; missingFamilies: string[] }
/** Finding 18: for each themeFamilies(spec.theme) not in BUNDLED_CHART_FAMILIES, every face of that family from one stored ok theme
 * (the ref'd theme first, then the latest updatedAt). Unresolved families go to missingFamilies. Never rejects: on a store failure, one console.error and no fonts. */
export function themeAssets(store: ThemeStore, project: StudioProject): Promise<ThemeAssets>;
/** Live ok charts per themeId. */
export function chartsByTheme(charts: readonly Pick<ChartMeta, 'themeId' | 'deletedAt' | 'status'>[]): ReadonlyMap<string, number>;
// setDefaultTheme: unchanged signature; lane a adds announce { type: 'defaultChanged' }.

// apps/web/src/themes/theme-events.ts
export const THEMES_CHANNEL = 'openstudio.themes';
export type ThemeEvent = { type: 'themeChanged'; id: string } | { type: 'defaultChanged' };
/** Delivers to this tab's listeners and broadcasts to other tabs. Never throws. */
export function announceThemeChange(event: ThemeEvent): void;
/** Ignores malformed messages and this tab's own broadcasts. Returns unsubscribe. */
export function onThemeChange(listener: (event: ThemeEvent) => void): () => void;

// apps/web/src/themes/fonts.ts
export const BUNDLED_CHART_FAMILIES: readonly string[]; // ['Inter Variable', 'Inter', 'Source Serif 4']
export interface FontRegistration { release(): void }
/** Adds a FontFace per font to document.fonts (ref-counted by family, weight, style and bytes) and awaits load. A failed face logs one console.warn naming the family and is removed. Never rejects. */
export function registerFonts(fonts: readonly ThemeAssetFont[]): Promise<FontRegistration>;

// apps/web/src/theme-editor/ImportThemeDialog.tsx (stub; lane d implements, lane b renders it)
export interface ImportThemeDialogProps {
  isOpen: boolean;
  onOpenChange(isOpen: boolean): void;
  /** After a theme was added, replaced or copied. */
  onImported(theme: StudioTheme): void;
}
// apps/web/src/theme-editor/ThemeEditorScreen.tsx (stub): ThemeEditorScreen({ id, back }: { id?: string; back?: string })
```

The scaffold also does the following:
- **Routes, implemented in `app/routes.ts`.** `AppRoute` gains `{ name: 'themes'; id?: string; back?: string }`. `themesHash(id?, back?)` writes `#/themes[/<id>][?back=<encodeURIComponent(chart hash)>]`. The parser keeps `back` only when `parseAppRoute(back).name === 'chart'`, and keeps `id` only when it matches `[a-z0-9-]+`.
- **`App.tsx`** renders the `ThemeEditorScreen` stub in `RouteBoundary` inside `StoreProvider`.
- **Test helpers.**
  - `seedThemes` gains `assets?: Uint8Array[]`, put through `putAsset` first. Today `put` refuses themes with fonts.
  - New `failThemeWrites()` throws a quota error on `themeBodies`, `themeAssets` and `settings`.
  - New `apps/web/src/test/fonts.ts` with `woff2Bytes()` (fetches `assets/fonts/IBMPlexMono-Regular.woff2?url`) and `ttfBytes()` (a synthesized sfnt header; the repo has no TTF).
- **Gate:** typecheck green. Known red: none.

#### Test cases for these lanes

Layers: N = node (Vitest web-node or core), B = browser (`renderStudio`), P = Playwright. Every case asserts the whole result, and every new test is seen failing once.

##### Lane a

- **N `checkWoff2`** (`files.test.ts`, reads the real `IBMPlexMono-Regular.woff2` with `fs`):
  - The real file passes.
  - Each of these throws `FontFileError` `not-woff2` with "This file is not a WOFF2 font. Convert it to WOFF2 and upload it again.":
    - a synthesized TTF (`00 01 00 00`)
    - a `wOFF` signature
    - the real file with its length field +1
    - numTables 0
    - numTables 65
    - 47 bytes
  - Size boundary: a padded file of exactly 2 MB with a patched length passes. 2 MB + 1 gives `too-large` with "This font is over 2 MB. Choose a file of 2 MB or less." (proposed, see section 4).
- **N `decodeFontData`:**
  - Not base64 → `ThemeFormatError` `The theme's "fonts.1.data" field must be base64 WOFF2 data.`
  - Base64 of a TTF → `The theme's "fonts.1.data" field is not a WOFF2 font.`
  - `encodeFontData` round-trips the real bytes.
- **N `themeFamilies`:**
  - `'"Herald Sans", Inter, sans-serif'` plus `chrome.title.fontFamily: 'Georgia, serif'` → `['Herald Sans', 'Georgia']`.
  - A `sans-serif`-only stack → `[]`.
  - `fonts.mono` is ignored.
- **N save, run against `createMemoryThemeStore` and fake-indexeddb:**
  - `saveTheme(theme with data, null)`:
    - returns meta `{ id, name, revision: 1, status: 'ok', assetIds, editable: true, updatedAt }` (whole object)
    - the stored body has no `data` key
    - one `themeChanged` event
  - A stale revision → `StaleThemeError` whose `current` is the stored meta, and the body is unchanged.
  - Saving id `clarity` → `ThemeNotAllowedError` "Built-in themes cannot be changed. Duplicate this one to edit it."
- **N duplicate:**
  - Duplicating Clarity gives id `copy-of-clarity`, name "Copy of Clarity", and config, fonts and footer deep-equal to Clarity. A second duplicate gives `copy-of-clarity-2`.
  - `listThemes` is then the four built-ins followed by both copies (full list).
  - Duplicating a theme with fonts, then deleting the original, keeps the asset (`getAsset` non-null).
- **N delete:**
  - Delete removes the theme from `listThemes` and clears a default that named it (`getDefaultId` null), with events `themeChanged`.
  - Deleting again → `ThemeNotFoundError`.
  - Near miss: deleting a theme that is not the default keeps the default.
- **N `themeIdFor`:**
  - "Herald Sport!" → `herald-sport`
  - "Clarity" → `clarity-2`
  - "!!!" → `theme`
  - a 60-character name → 40 characters with no trailing hyphen
- **N `readThemeFile`:**
  - Invalid UTF-8 → "This file is not a theme file. Choose a .theme.json file exported from OpenStudio." (proposed). Not JSON → the same.
  - parseTheme errors pass through as is: wrong `format`; a font family `Herald;}`.
  - A font with bad data → names `fonts.0.data`.
  - A font without data → `The theme's "fonts.0.data" field must hold the font file.`
  - A file `assetId` that differs from sha256(data) is rewritten, not refused.
- **N `planThemeImport`:**
  - a free id → `add`
  - identical content (font bytes included) → `same`
  - one categorical color differs → `collision` with the existing meta and `canReplace: true`
  - same config, different font bytes → `collision`
  - only the name differs → `collision`
  - a built-in id with identical content → `same`
  - a built-in id with different content → `collision`, `existing: null`, `canReplace: false`
- **N `importTheme`:**
  - `replace` → revision +1 and config equal to the file's.
  - `copy` → `copy-of-herald` "Copy of Herald", and the original is untouched.
  - The stored asset ids equal sha256 of the data.
- **N `exportThemeFile`:**
  - Returns name `herald.theme.json`, and `readThemeFile` of the bytes deep-equals the stored theme plus data.
  - An asset deleted under it → `ThemeAssetMissingError`.
- **N `themeAssets`** (whole `{ fonts, missingFamilies }` each time):
  - A chart with Herald Sans and no ref (lost after a Publish fix) → Herald's two faces with bytes equal to the uploads.
  - Two stored themes with the same family and different bytes, the chart refs the second → the second's bytes.
  - Clarity → `{ fonts: [], missingFamilies: [] }`.
  - "Gone Sans" → `missingFamilies: ['Gone Sans']`.
  - `list` rejects → no fonts, one `console.error`.
- **N `chartsByTheme`:** two live Herald charts, a deleted one and a damaged one → `Map { herald → 2 }`.
- **N events:**
  - `onThemeChange` gets this tab's announce, and a second `BroadcastChannel(THEMES_CHANNEL)` (standing in for another tab) receives it.
  - A message with a numeric id is ignored.
  - A message on `LIBRARY_CHANNEL` is not delivered.
  - After unsubscribe, nothing is delivered.
  - `setDefaultTheme` announces `defaultChanged`.
- **B `registerFonts`:**
  - Real bytes as "Herald Sans" weight 400 → a `document.fonts` face "Herald Sans" with status `loaded`.
  - Register twice and release once → still present; release again → gone.
  - TTF bytes → one `console.warn` naming "Herald Sans", resolves, and no "Herald Sans" face remains.

##### Lane b

- **N routes:**
  - `#/themes` → `{ name: 'themes' }`.
  - `#/themes/herald?back=%23%2Fchart%2F<id>%2Fvisualize%2Flayout` → id and back.
  - `back=%23%2Fnew` and `back=https%3A…` are dropped.
  - `#/themes/Herald` and `#/themes/..` → `{ name: 'themes' }` with no id.
  - `formatAppRoute` round-trips every case.
- **N sheet:**
  - Each of the 4 `theme-sheet.ts` specs passes `validateSpec` under each built-in.
  - No spec sets `encoding.color.scale.range`, `scale.scheme` or `spec.theme`.
  - Kinds are `[chart line, chart bar, map, table]`.
- **B list:** Clarity, Broadsheet, Wire and High contrast with "Built in", then the seeded Herald with "2 charts" and Herald Sport with "No charts" (full row texts).
- **B read-only built-in:**
  - `#/themes/broadsheet` shows "Broadsheet is built in and opens read-only." with "Duplicate to edit".
  - The Name, color and size fields are disabled, and there is no "Save theme".
  - "Duplicate to edit" → hash `#/themes/copy-of-broadsheet`, the Name field reads "Copy of Broadsheet" and is editable, and the list gains the row.
- **B edit, save and "Theme updated":**
  - Seed a chart on Herald. Open the editor, set color 1 to `#123456`, set Muted, set Title size 30.
  - Before saving, "Unsaved changes" shows and the sheet's line first-series stroke is `#123456` (it was Herald's before).
  - "Save theme" → the status clears, and `openTheme` returns a config whose edited paths equal the inputs.
  - Back to the chart → Layout shows "“Herald” was updated. Apply it to this chart, or keep its current look."
- **B "Discard changes":** restores the fields and the sheet stroke.
- **B Preview:** Dark → the sheet chart's background luminance is dark (`chart-background.ts`); Light → light.
- **B leave guard:**
  - With a dirty draft, "Back to the chart" opens the "Discard changes to “Herald”?" dialog with "Your edits since the last save are lost. The saved theme stays as it was."
  - "Keep editing" keeps the hash and the edits. "Discard changes" goes to the chart.
  - Setting `location.hash = '#/'` and choosing another list row both raise the same dialog.
  - `beforeunload` is `defaultPrevented` when dirty. Near miss: when clean, it is not.
- **B unknown id:**
  - `#/themes/nope` shows "This theme is not in this browser." and "Open themes", which leads to `#/themes` and opens the default (Clarity when none).
  - Near miss: a damaged stored id shows "This theme cannot be read." (proposed) with "Delete theme".
- **B "Use for new charts":**
  - Checking it writes the default at once: `defaultTheme` returns Herald, and the description reads "New charts start with Herald now. Charts you already made keep their theme."
  - Unchecking → null, and the description names Clarity.
  - With `failThemeWrites()` → "The theme was not saved. This browser is out of space; delete charts or themes."
- **B stale and deleted elsewhere:**
  - Seed Herald and open it. Write Herald through the store (another tab), edit and Save → "This theme was changed in another tab."
    - "Reload theme" shows the other write's values with a clean draft.
    - "Save as a copy" adds "Copy of Herald" holding the draft and leaves Herald at the other write.
  - Herald deleted through the store, then Save → "This theme was already deleted." with "Save as a copy".
- **B Delete:**
  - The theme menu "Delete theme…" opens the "Delete theme" dialog with the body "Herald is used by 2 charts in this browser. They keep their current look, and their Theme section says the theme is gone." and "This cannot be undone. Export the theme first if you may want it back." Focus is on Cancel.
  - Delete → the list has no Herald and the hash is `#/themes/clarity`.
  - Deleted elsewhere → "This theme was already deleted." and the list refreshes.
- **B fonts:**
  - Dropping before ticking "I may embed this font in published charts" → "Tick “I may embed this font in published charts” to upload fonts." (proposed).
  - A TTF named `HeraldSans-Bold.otf` → "HeraldSans-Bold.otf: This file is not a WOFF2 font. Convert it to WOFF2 and upload it again."
  - The real WOFF2 → a row "IBMPlexMono-Regular.woff2, 15 KB, Remove"; `document.fonts` has the family `loaded`; the Font select lists it; choosing it makes the sheet title's `font-family` start with that family.
  - A fifth file is refused.
  - Saved body `fonts` equals `[{ family, weight: '400', style: 'normal', assetId }]`.
- **B Export:** the theme menu "Export theme" downloads `herald.theme.json` whose `readThemeFile` equals Herald with data.
- **B standing conditions:**
  - A memory store shows the banner "This browser is not keeping themes. Export themes to save them."
  - A failed `list` shows "Themes could not be loaded. Reload the page to try again." with the built-ins still listed.
- **B cross-tab:**
  - A `themeChanged` for Herald from another tab while clean → the fields show the new values.
  - While dirty → the draft is kept and "Unsaved changes" stays.
- **B Dropzone:** dropping two files calls `onFiles` with both, in order.
- **P:** none in this lane.

##### Lane c

- **N `backupZips(records, extraEntries)`:** the entry list (whole) is `themes/herald.theme.json`, `themes/default.json`, then the charts. Theme entries go first in part 1, and a theme that does not fit starts a new part.
- **N `themeBackupEntries`:**
  - Herald's file parses back with data.
  - `default.json` = `{"format":"openstudio-theme-default","version":1,"id":"herald"}`.
  - No default → `id: null`.
  - A damaged theme → `themes/<id>.raw.json`.
  - A missing asset → that theme is left out and reported "“Herald” could not be backed up: This theme uses a font file that is no longer stored. Upload the font again."
- **N `importProjectFiles`:**
  - Returns `themeEntries` for `themes/*` and loose `*.theme.json`, and never reports them as failed projects (whole `{ created, failed, themeEntries }`).
- **N `restoreThemeEntries`:**
  - Into empty stores → themes listed and the default set.
  - A differing Herald already present → added as "Copy of Herald" and reported.
  - An identical one → nothing written (revision unchanged).
  - This browser already has a default → it is kept.
  - A default naming a theme in neither the zip nor the store → ignored, with a reason.
- **B backup notice:** Back up all, then Import of the downloaded zip in a fresh store → the notice reads "Imported 3 charts and 1 theme." (proposed `backup-notice.ts` copy), and Layout lists Herald.
- **B image export:**
  - A Herald chart (uploaded bytes as "Herald Sans") exported as SVG → the SVG holds an `@font-face` with font-family `'Herald Sans'` and src `data:font/woff2;base64,<file base64>`, and no "could not embed" `console.warn`.
  - Near miss: a Clarity chart's SVG has no Herald face.
- **B Download embed:**
  - Herald chart → `fonts/fonts.css` faces are exactly Inter and "Herald Sans", and the Herald `font-N.woff2` bytes equal the upload.
  - Broadsheet chart → Inter and "Source Serif 4".
  - Clarity → Inter only (whole lists).
  - Test locally: the page's `fonts.css` lists Herald Sans.
- **B fallback notice:**
  - A chart on missing "Gone Sans" → a Publish `Notice` (not an alert) "Exports use a fallback font: “Gone Sans” is not available to the export."
  - Importing the theme in another tab (store write plus `themeChanged`) → the notice goes (transition).
  - The Clarity chart's Publish step has no such notice (scoped to the Publish aside, after asserting it was there in the first case).
- **B canvas:** opening a Herald chart registers the font: `document.fonts` "Herald Sans" is `loaded` and the canvas title's computed font-family starts with it. Leaving the chart releases it.
- **P exported SVG:**
  - Uploaded family "Herald Sans" (with a space). The downloaded SVG contains the escaped `@font-face`.
  - Opened in a second page without the font, its title `<text>` box width equals the canvas title's within 0.5 px (boundary: real download and second page load; `drawingOf` style, no pixels).
- **P backup restore:** Back up all with Herald as the default, restore in a fresh context → Herald is listed and the default is Herald (boundary: real download and upload, fresh profile).
- **After 9.7.2:** variable upload `weight: '100 900'` with a 600 title → the SVG has a 600 face with the upload's data.

##### Lane d

- **B Edit themes:**
  - On a Herald chart → `#/themes/herald?back=<chart layout hash>`. "Back to the chart" returns to Layout of the same chart.
  - A chart with no ref → `#/themes/clarity`.
  - The row menu "Edit theme" on Broadsheet → `#/themes/broadsheet`.
- **B missing-theme Import:**
  - The missing notice's "Import theme" opens "Import theme" with "Choose a theme file exported from OpenStudio. Its fonts come with it."
  - Choosing a matching `herald.theme.json` → the missing notice is gone and the Herald row reads "In use".
  - A file whose config differs from the snapshot → "Theme updated" appears instead (transition).
- **B refused file:** the title is "This file cannot be imported", the body is the `ThemeFormatError` message as is, and "Choose another file" re-opens the chooser.
- **B collision:**
  - "“Herald” is already in this browser with different settings."
  - "Replace changes it for the 2 charts that use it the next time they apply it." (proposed split of the board line)
  - Buttons "Replace" and "Import as a copy".
  - Replace → Herald's revision +1. Copy → "Copy of Herald" added and Herald untouched.
  - A built-in collision shows only "Import as a copy".
- **B same content:** "“Herald” is already in this browser." (proposed); nothing is written and the revision is unchanged.
- **B storage full:** `failThemeWrites()` → "The theme was not saved. This browser is out of space; delete charts or themes."
- **B cross-tab:**
  - A `themeChanged` from another tab adding Herald Sport → the Layout list gains the row with no reload.
  - Another tab changing Herald's config → "Theme updated" appears where it was absent.
  - `defaultChanged` → the "Default for new charts" note moves.

#### Mutations each lane's tests must catch

- Lane a: `saveTheme` passes `expectedRevision: undefined`, skipping the stale check; the stored body keeps `fonts[].data`; `themeAssets` resolves through `theme.ref` only (the lost-ref case fails); `planThemeImport` compares without fonts, so a font-bytes-only change reads `same`; `checkWoff2` uses `>` for the 2 MB bound, or `numTables <= 65`; `registerFonts` without ref counting
- Lane b: the guard is not wired on `hashchange`; the sheet renders the saved config instead of the draft; built-in fields are enabled; "Use for new charts" is written on Save instead of at once; "Save as a copy" copies the stored theme instead of the draft; `theme-sheet.ts` pins a `scale.range`
- Lane c: the backup omits `themes/default.json`; restore replaces a differing theme instead of copying; the image export passes no `fonts`; the embed list drops Inter when theme fonts exist; the fallback notice keys on the ref instead of the family; the canvas never registers fonts
- Lane d: the Theme section does not subscribe to `onThemeChange`; "Edit themes" omits `back`; Replace and Import as a copy are swapped; same-content import writes anyway; Replace is offered for a built-in id

#### Decisions for these lanes (settled 2026-12-01)

- **Ids and naming.** An id comes from the slug of the name at creation and never changes on rename. Duplicates and import copies are named "Copy of X" (as charts are). Duplicate saves immediately and navigates to the copy; with a dirty draft it asks via the guard first.
- **`#/themes` with no id** opens the default theme, or Clarity. Without `back`, the link reads "Back to your charts" → `#/`.
- **Paired colors.** Editing a color that is a light/dark pair writes a plain string, so the engine derives dark ("Made from these colors"). Untouched pairs are kept.
- **Sizes and weights.** Title, Description and Notes-and-source write `chrome.title/subtitle/source(+footer).fontSize/fontWeight`. The editor mirrors the sizes into `fonts.sizes.title/subtitle/small`, because built-ins pin both and `chrome` wins. Axis labels write `fonts.sizes.axisTick` (size only).
- **Font select and stacks.** The options are Inter (Clarity's stack), Source Serif 4 (Broadsheet's stack), and each uploaded family → `"<Family>", "Inter Variable", Inter, sans-serif`.
- **Upload fields per file.**
  - Family is a text field pre-filled from the file stem, with camel-case split ("HeraldSans" → "Herald Sans") and validated by the `parseTheme` rule.
  - Weight is a select (100–900, or "Variable, 100 to 900") and Style is Normal or Italic, pre-filled from file-name words (Regular, SemiBold, Bold, Italic, Variable/VF).
  - A family equal to a bundled one is refused: "“Inter” is a font OpenStudio already includes. Name the uploaded font differently."
  - The attestation is per session and not stored.
- **Palette length:** 2 to 12 colors. "Paste hex values" refuses with "“blue” is not a hex color like #1d4e89."
- **Theme menu** ("<Name>, theme menu"): "Export theme" for all themes, "Delete theme…" for stored ones only. After a delete, go to `#/themes/clarity`, keeping `back`.
- **"Use for new charts"** writes immediately, is enabled for built-ins, and its description names the current default: "New charts start with <default or Clarity> now…".
- **Cross-tab change while open.** Clean draft: reload silently. Dirty draft: keep it, and the stale notice appears on Save. A `StaleThemeError` with `current: null` shows "This theme was already deleted." with "Save as a copy".
- **Unreadable stored id:** "This theme cannot be read." with "Delete theme" only.
- **Import content equality** covers everything except `data`, with assetIds recomputed from the data hash (the name is included). A file over 12 MB is refused: "This file is too large to be a theme file."
- **Backups.**
  - Format: `themes/<id>.theme.json` with data, `themes/default.json` (`{format:'openstudio-theme-default',version:1,id}`), and `themes/<id>.raw.json` for unreadable themes.
  - Restore never replaces: a differing theme comes in as a copy. The default is applied only when this browser has none.
  - Loose `.theme.json` files in Import projects import as themes.
- **Fallback-font rule.** The notice fires for each first family of `fonts.family` and `chrome.*.fontFamily` that is not bundled, not generic, and not resolved by `themeAssets`, one Notice per family. A system font such as "Georgia" also triggers it. That is accurate: OpenChart reports `no-source` for it.


### Phase 5: engine items in the editor

Demo: toggling dark mode no longer replays the chart's entrance (`packages/mount` switches in place with OpenChart's `setTheme`); in the theme editor, set a title font, a logo bottom right, a source prefix, centered header alignment and a custom dark sequential ramp; in Layout set Output locale to German (Germany) and toggle the logo; the chart, its exports and embed follow.
Depends on: phase 4, phase 2

Briefs, test cases, mutations and decisions are in each lane's contract (scratchpad `contract-5a.md` to `contract-5d.md`), summarized here. Decisions: locale lives in the spec's top-level `locale`, null falls back to the theme's `config.locale`; locale names come from one map pinned to `SUPPORTED_LOCALES`; `layout.setLogo(false)` writes `chrome.logo: false` and `true` removes the key; the Logo switch shows only when the theme has a logo; thumbnails hide the logo; logos are PNG or SVG data URLs up to 200 KB (decoded), checked in `parseTheme`; header alignment writes eyebrow, title and subtitle, footer alignment source, byline and footer, Left removes the keys; diverging dark pairs stay out (logged as open).

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/operations/theme.ts, packages/core/src/operations/theme.test.ts, packages/core/src/operations/layout.ts, packages/core/src/operations/layout.test.ts, packages/core/src/theme/locales.ts, packages/core/src/theme/locales.test.ts, apps/web/src/steps/visualize/layout/LayoutTab.tsx, apps/web/src/steps/visualize/layout/OutputSection.tsx, apps/web/src/steps/visualize/layout/output.browser.test.tsx, packages/library/src/thumbnail.ts | plans/archive/technical/10-themes-and-branding.md | contract-5a | gpt-6.1-sol | running | foreman/themes-5a | contract-5a |
| b | S | packages/mount/src/, apps/web/src/editor/canvas/Preview.tsx, apps/web/src/steps/visualize/layout/dark-mode.browser.test.tsx, AGENTS.md | plans/technical/11-export-and-embed-bundle.md | contract-5b | gpt-6.1-terra | running | foreman/themes-5b | contract-5b |
| c | M | apps/web/src/theme-editor/sections/BrandSection.tsx, apps/web/src/theme-editor/ThemeEditorScreen.tsx, apps/web/src/theme-editor/theme-brand.browser.test.tsx, packages/core/src/theme/parse.ts | plans/archive/technical/10-themes-and-branding.md | contract-5c | gpt-6.1-sol | running | foreman/themes-5c | contract-5c |
| d | M | apps/web/src/theme-editor/sections/TypographyTitle.tsx, apps/web/src/theme-editor/sections/TypographySection.tsx, apps/web/src/theme-editor/sections/LayoutSection.tsx, apps/web/src/theme-editor/sections/ColorsSection.tsx, apps/web/src/theme-editor/theme-typography-layout.browser.test.tsx, apps/web/src/theme-editor/theme-sequential.browser.test.tsx | plans/archive/technical/10-themes-and-branding.md | contract-5d | gpt-6.1-sol | running | foreman/themes-5d | contract-5d |

### Phase 6: contrast and colorblind flags, and apply a theme to all my charts

Demo: Herald's palette flags two colors hard to tell apart with red-green color blindness and one low-contrast swatch with its ratio; "Apply theme to all my charts" updates every Herald chart not open in another tab and reports the skipped ones.
Depends on: phase 5

Also waits on tryopendata/openchart#162 fixed and released (the colorblind check passes red/green pairs; lane a's flags call it). The fix is an OpenChart lane run before phase 6, under the standing release permission.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | S | packages/core/src/theme/checks.ts, apps/web/src/theme-editor/sections/PaletteChecks.tsx | | | gpt-6.1-terra | pending | | |
| b | M | apps/web/src/themes/apply-all.ts | | | gpt-6.1-sol | pending | | |

### Phase 7: RFC 11 phase 4, theme fonts and dark mode in the embed

Folded in on 2026-12-01 at the user's request, to run after phase 4. Demo: a Herald chart in Dark downloads as an embed folder whose `fonts.css` carries Herald's uploaded fonts and renders in Dark and in Herald's fonts when served. Phase 4's lane c already writes bundled and uploaded fonts into the folder, so lane a proves it across the real boundary (Playwright) and fixes what that finds. The HTML table fallback is cut: OpenChart 9.8.0 has no static HTML table (logged). Runs alongside phase 5; its files are disjoint.
Depends on: phase 4

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | S | e2e/embed-themes.spec.ts, packages/core/src/embed-folder.ts, packages/core/src/embed-document.ts, apps/web/src/editor/commands/embed-download.ts, packages/embed/src/runtime.ts | plans/technical/11-export-and-embed-bundle.md | contract-7a | gpt-6.1-terra | running | foreman/themes-7a | contract-7a |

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
- 2026-12-01: Lane 2/a opus review: 13 findings, all held. Unbounded logo width at 330/360 (logo.x -10, title maxWidth 1), crashes on a non-enum `logo.position` and a non-string `prefix`, logo validation gaps (`theme.logo` type, width, alt, `chrome.logo` boolean), `isSafeLogoSource` JSDoc and pinned script-SVG rows, case-insensitive charset, `InvalidCharacterError` by name, comment stripping before the root `<svg>`, logo placement pulled out of `computeChrome`, a JSDoc order fix, and sweep containment, bottom-overlap and full tick-label checks. Decision on item 5: a centered element with a top-right logo centers in the space left of the logo; lane a's brief and lane b's invariant are amended to match. Sent as a follow-up.
- 2026-12-01: Lane 2/c opus review: 16 findings, all held. Localized alt text, aria and data table must keep en-US precision (year ranges, ungrouped counts, numeric years read as years, per-column granularity, unrounded values); en-US definitions read the same constants as `format.ts`; JSDoc for `locale`; a cached `matchLocale`; wider per-locale tests; `isLocaleWarning` replaces the string match in `layer.ts`; a non-string locale is a validation error and `matchLocale` tolerates it. Decisions: U+2212 minus for every locale; es-ES four-digit grouping is documented as a known difference from CLDR because d3-format cannot express it; `definitions.ts` is exempt from the 250-line guide as pure data; pt-PT am/pm is checked against cldr-json. Budget was not raised (headroom remained). The codebase map's locale row is the orchestrator's to add at phase 2 landing. Sent as a follow-up.
- 2026-12-01: Lane 1/a merged (c68581c) after its review follow-up (9da36f1): all 18 findings fixed, each with a recorded mutation. `apply.ts`, `apply.test.ts` and `document.ts` (`sameJson`) added to its Owns. High contrast measures 7.455:1 light / 14.648:1 dark for ink and 3.212 / 3.099 for series. Phase 3 carry-over: when OpenStudio bumps to OpenChart 9.7, add `locale` and `logo` to the public-key allow-list in `themeIsCurrent`, since both change the drawing. Lane 1/b rebased onto the landing branch (cb4b47e) and sent to rerun its full acceptance.
- 2026-12-01: Lane 1/c merged (332567c). Landing branch gate after 1/a and 1/c: typecheck and lint clean, Vitest 346 files / 4,403 tests passed. Lane 1/b still rerunning on top of 1/a.
- 2026-12-01: OpenChart lane 2/a merged into OpenChart `deliver/themes` (5b4e5819) after its review follow-up (1ade2c6a): 35 new cases, each watched failing; full suite 11,481 passed. Text keeps at least 120px; a top-right logo moves above the title and a bottom-right logo below brand or watermark when they cannot share a row. Lane 2/b rebased (1f6c6620) and sent to rerun with the amended centering invariant, attribute-escaping for unsanitized SVG sources, and font-reload watching for chrome families.
- 2026-12-01: Lane 1/b reran on top of 1/a: all 12 formerly blocked tests pass and each was watched failing; whole suite 4,442 passed. In opus review. Lane 2/b asked to edit `vanilla/src/mount.ts` for chrome-family font reload; refused because lane e owns it and reworked font watching. That wiring is a follow-up after 2/e merges, before phase 2 tags.
- 2026-12-01: Lane 2/e opus review: 20 findings, all held. Main: `setTheme` consumed a still-waiting entrance (below-the-fold charts never animate), dropped keyboard focus, restored hover emphasis without its tooltip, broke the retained SVG during an annotation drag, and replaced the table search input. Plus: the theme-scheme block moves out of `compile/chart.ts`, canonical scheme by name not identity, empty ramps ignored, TileMap palettes honor theme ramps, full-object ramp assertions, entrance played/waiting split, React test moved to its package, transition and superseded-font tests, wrapper tests for DataTable and GeoMap, invariant waits for the entrance and presses "Toggle dark". Owns widened for the React/Vue/Svelte reference docs, `integration-guide.md`, `codebase-map.md` rows, the tilemap palette lookup and the wrapper tests. Decision: restored hover emphasis re-shows its tooltip, or is not restored. Sent as a follow-up.
- 2026-12-01: OpenChart lane 2/c merged (f44bf1bb) after its review follow-up (3359f952): full suite 11,512 passed; the eight extra locales add 916 B gzipped (4,534 B minified), budgets unchanged, minimum headroom 3,006 B. `supported.ts` and its test added to its Owns for the `matchLocale` type guard. Lane 2/d started from f44bf1bb on gpt-6.1-terra; `compile/accessibility.ts` added to its Owns for the alt-text call site; told to keep `continuous.ts` and `compile-geo-map.ts` edits to locale passing, since lane e also edits them.
- 2026-12-01: Lane 1/b opus review: 12 findings, all held. Hash-deduplicated assets collected from an unsaved theme, revisions restarting after delete and recreate, a failing sweep dropping the store to memory, the standing notice pushing the editor off-screen, warning keys and copy, a ghost row on a concurrent delete, meta and body id/name drift, `seedThemes` ignoring the unavailable reason, and three weak tests. Decisions: meta id and name derive from a parsed body and `put` refuses a mismatched id; the notice is a banner in an app-level flex column, Shell moves to `h-full`. Owns widened for `editor/Shell.tsx` and the library frame. Sent as a follow-up.
- 2026-12-01: OpenChart lane 2/e merged (4ecf197d, merged cleanly with 2/a and 2/c) after its review follow-up (73ce0256): all 20 findings fixed; full suite 11,396 passed; wrapper suites 455 passed; set-theme invariant passes. Normalization keeps `THEME_SCHEME`, so `chart.ts` calls `applyThemeScheme(chartSpec, theme)` with no raw-spec branch. New public export `canonicalSchemeName` (general palette alias lookup used by the engine). Owns widened for the docs, `llms-full.txt`, the colors module, tilemap, keyboard nav and the split tests; `compile/chart.ts`, `legend/continuous.ts` and `codebase-map.md` remain authorized overlaps. Hover emphasis is cleared when no tooltip descriptor exists for the series.
- 2026-12-01: Lane 2/b's font regression (host `--oc-font-family` lost for chrome measurement) fixed by the orchestrator after the lane stalled on what it read as conflicting directions: core `computeChrome` measures body-family text with no explicit family (internal `inheritBodyFamily`), and the vanilla measurer measures the default theme stack in its own host-resolved family. Painting unchanged from 9.6.1. Both new tests watched failing without the core wrapper; `font-race.test.ts` passes unchanged.
- 2026-12-01: OpenChart landing gate after lanes a, c and e (4ecf197d): build, typecheck, lint, tree-shaking, generated checks clean; full suite 602 files, 11,699 passed, 3 expected failures, 4 skipped. Lane 2/b committed (36c1da2a), gate 11,493 passed, in opus review.
- 2026-12-01: Lane 2/b opus review: 20 findings, all held. Unthemed HTML table and graph headings inlined the body family and `text-align: left` (host font and RTL lost); measurement and painting disagreed on the family (renderer passed the body family to the raw layout measurer; the vanilla default-stack alias mis-measured an explicit Inter title over a Georgia body); graph top-right logo collided with the legend; absolute graph headings used the unscaled title size; eyebrow dot over aligned text; duplicated logo-only footers; `xlink:href`; race `controlsLift` ignored prefix and family; weak placement, alignment, parity and hostile-source tests. Decisions: one font rule via `RenderContext.bodyFamily` and the measurer alias removed; a top logo keeps the graph chrome band full width and moves the legend below it; `createAttributionFooter` handles logo-only. Known limitation: HTML headers paint no rule or eyebrow (pre-existing). Owns widened for `attribution-footer.ts`, `render-context.ts`, `race/shell.ts` and the graph legend stylesheet. Sent as a follow-up.
- 2026-12-01: Phase 1 boundary review (opus): 20 findings, all hold. Fixes 1 to 17, 19 and 20 go to lane `themes-1x` (gpt-6.1-sol, contract-1x) as `phase 1: boundary fixes`. Decisions: `defaultTheme` returns null when no usable default is set, so births without a default stay as today (CSV tables keep `watermark: false`); `put` refuses unparsable, invalid or newer bodies with `ThemeFormatError` and missing assets with `ThemeAssetMissingError`; `delete` clears a default naming the deleted theme in the same transaction; `ThemeStore.list()` returns records so listing is one read and one parse; GridList gains `disabledKeys` and rows are named by their full text. Finding 18, for the phase 4 brief: `themeAssets(project)` resolves fonts by matching the families named in `spec.theme` against every stored theme's `fonts`, not through `theme.ref`, and delete counts and asset collection count font use, so a chart that lost its ref after a Publish fix keeps its embedded font.
- 2026-12-01: Lane 2/b review fixes accepted (no second review; covered by the final review). Owns widened for the authorized `chrome.ts` fix and the renderer entry files opened by q5 for `bodyFamily`. Merged into OpenChart `deliver/themes` as 0015bdf6; gate 603 files, 11,722 passed. Known limit: HTML table and graph headers paint no rule or eyebrow.
- 2026-12-01: Added lane 2/f (gpt-6.1-terra, contract-2f, from 0015bdf6): every mount's `scheduleFontReload` watches the body family and each chrome `fontFamily`, so a webfont chrome title re-lays out once loaded. Starts after 2/b and 2/e landed (it touches `mount.ts`). Runs alongside 2/d; disjoint files.
- 2026-12-01: Lane 2/f opus review: 15 findings, all hold (family list missed spec-level chrome overrides and watched undrawn chrome; five of seven mounts did not re-watch on update or drag-end; table reload rebuilt the DOM for nothing and cut entrances; tests could not fail for dedupe or re-watch). Decisions in followup-2f-review: families from the compiled layout, dedupe on primary name, one internal `createFontWatch` per mount, table reports state without rerendering.
- 2026-12-01: Lane 2/f review fixes accepted (no second review). Owns widened for `set-theme-font.test.ts` (table no longer rebuilds after a font load, per decision 5). Merged into OpenChart `deliver/themes` as fc31c2f1; gate 604 files, 11,737 passed.
- 2026-12-01: User: fold RFC 11 phase 4 in, run after phase 4 (added as phase 7, depends on phase 4). User also asked to merge to main at sensible points and clean up merged worktrees to keep main current: merge each tagged phase to main locally (no push unless asked).

- 2026-12-01: Lane 2/d (first attempt) delivered only failing draft tests, no production changes, after hitting its timeout; its Owns also missed pie labels, bar list, race, sankey node labels and map playback tooltips. Archived. Re-dispatched from fc31c2f1 as two disjoint lanes on foreman 0.5.0's contract (entry points from the real formatting call sites, invalid inputs, orchestrator-named mutations): 2/d (charts, axes, tooltips, tables, legends, accessibility, reader, bar list; sol) and 2/g (geo, map playback, race, sankey, graph; terra). These are the first lanes on the new contract; compare their review findings with the earlier lanes' average of about 16.
- 2026-12-01: `bun run check:tree-shaking` fails on the OpenChart landing branch (fc31c2f1) for createSankey, createTable, createBarList, react Sankey, react DataTable and vue Sankey (createTable +7.8 kB min over budget). My landing gate ran typecheck, lint and vitest but not this check, so phase 2 merges went over unnoticed. The OpenChart landing gate now includes `bun run check:tree-shaking`. A phase 2 close task, after lanes d and g merge: find which code each failing entry pulls in that it does not use and make it shake out; raise a budget only for code the entry uses, with the measured reason.
- 2026-12-01: Lane 2/g opus review: 20 findings, all held (4 missed paths, 2 invalid inputs, 4 weak tests, 10 other). Root causes were mine: the contract named the precision rule but not the raw `String(value)` call sites, and the d/g split put `legend/continuous.ts` in lane d, which forced a relabel workaround in g. Follow-up made the rule explicit (de-DE output is en-US output with symbols swapped; raw values via a shared `formatRawNumber` in core) and moved tile maps into g. Questions answered in-run: helper lives in core, not engine; direct callers that only carry the locale are in scope with a note; graphs test locale changes through `update()` (no `setTheme` on graphs). Fixes accepted without a second review (f3231067).
- 2026-12-01: Lane 2/d opus review: 16 findings (4 missed paths, 2 already fixed by g; 2 precision; 2 invalid inputs; 6 weak tests; 2 other). Lane g merged into lane d's branch first so the follow-up could use `formatRawNumber`. Decisions: mark aria labels localize everywhere (half already did); reader view model takes en-US's raw path in every locale; calendar never branches on en-US; the data-table caption is English prose, pinned to en-US; a non-string `options.theme.locale` falls back with a warning. Pie labels get aggregate slice values passed from compute; `mark.data` unchanged. Fixes accepted without a second review (cad553c8). Upstream follow-up to file: pie `mark.data` holds the first source row for duplicate categories and `{label,value}` for Other, not the slice aggregate. New-contract result: both lanes finished without stalls and covered sibling files themselves; finding counts (20 and 16) did not drop versus the earlier average, and most traced to rules the contract left implicit.
- 2026-12-01: Lanes 2/d and 2/g merged into OpenChart `deliver/themes` as 7aa9aca2. Gate: lint, typecheck, `check:generated`, `check:boundaries`, `check:library-bundle`, `test:static`, `test:scripts` clean; full suite 609 files, 11,907 passed, 3 expected failures, 4 skipped. Tree-shaking: measured against main (e170de55) by source file, createTable grows about 20 kB, all code a table uses (locale definitions 5.9 kB, title font, logo and alignment chrome, theme-chrome validation, chrome text measurement); nothing unrelated is pulled in. Six budgets raised to measured size plus about 10% per the script's rule (3c87a02b).
- 2026-12-01: Phase 2 close. Visual suite: main and `deliver/themes` fail the same 35 local screenshots with byte-identical actual images, so phase 2 changes no baseline (the 35 are pre-existing local-environment differences; CI does not run the visual project). Codebase map already carries the locale rows (lanes c, g). Merged OpenChart main (AGENTS.md) into `deliver/themes`, wrote the 9.7.0 changelog entry, tagged `themes-phase-2` at 20bc9be7, opened release-preparation PR tryopendata/openchart#159. Filed tryopendata/openchart#160 (pie `mark.data` vs slice aggregate) with a repro on main. Next: CI green, merge to OpenChart main, `node scripts/release.mjs minor`, then phase 3 bumps OpenStudio to 9.7.0.
- 2026-12-01: OpenChart 9.7.0 released (faef18b3), then 9.7.1 (review fixes; chrome `textAlign` renamed `align`, so later phases use `align`). OpenStudio bumped to 9.7.1 (9b3ee50): `RENDERED_THEME_KEYS` gains `locale` and `logo`. The embed gzip budgets were rebased, and on user direction now allow 10% headroom (efc1054): OpenStudio does not optimize size before its pre-launch performance pass. Main fast-forwarded to efc1054 so RFC 19 can start from it. Phase 3 lanes a (Theme section and notices) and b (default theme at birth sites; `CommandDeps.chart.themes`) started from efc1054; "Edit themes" and "Import theme" stay off screen until phase 4.
- 2026-12-01: Upstream issues filed with verified repros on 9.7.1: tryopendata/openchart#162 (`simulateColorBlindness` uses the copied simplified matrices in linear RGB, so tab10 red/green simulates to yellow vs grey and passes `checkPaletteDistinguishability`; Machado 2009 gives two olives at distance 29.8; the RGB threshold of 30 is also lax, ΔE suggested) and #163 (`wire` preset's `axisTick: 10` fails its own `type.small-axis`). Phase 6 now depends on #162. Lane 3/b reviewed (opus, 4 findings, all held: a navigation race from awaiting the default before `chartDestination` captures the origin hash; an unused `commandDeps` fallback; JSON paste reading the default; the mount-cache test covering only samples); sent as a follow-up. Lane 3/a done, in opus review; its swatches reuse `ColorStrip` exported from `ui/` (no style-rule allowlist entry).
- 2026-12-01: lane 3a review fixes merged (d9dcb84). Merging both lanes exposed Layout reading the default's body through `defaultTheme()` and warning about a missing default, which broke 3b's JSON-paste no-warning test; Layout now matches `getDefaultId()` against the listing and never reads the body (fixed by the orchestrator). Phase-close Playwright case `e2e/themes.spec.ts` added; seen failing with the paste path ignoring the default. Full gate green, including `/openstudio/` e2e. Tagged `themes-phase-3`. Phase 4 lanes, scaffold, test cases and decisions written into this plan from a Plan-agent draft checked against the code.
- 2026-12-01: Phase 4 landed. Lanes 4b, 4c and 4d merged after opus reviews and one fix round each (no second review; the final review covers them, including 4d's untested cancel-during-save guard and 4b's open item that abandoned font uploads have no asset cleanup). OpenStudio on OpenChart 9.8.0 (ce51f45): High contrast's test uses the default ΔE, and the mount font test expects 9.8's reverse order for equal-width faces (c28adba). New e2e: a saved theme survives a real reload and its exported file imports in a fresh profile (d14092e; seen failing with the export's config dropped). Lanes were told to run filtered tests once after 772 chrome-headless-shell processes saturated the machine; foreman's contract template now says the same (0.5.1). `ThemeSection` in `steps/` imports `theme-editor/ImportThemeDialog`, recorded in docs/architecture.md. Tagged `themes-phase-4`.
- 2026-12-01: User: when all of RFC 10 is done, the final review is a neon run (`agy:gemini-4-neon`) dispatched through foreman with the ce:code-reviewer agent's guidance, replacing the opus final review; then fix its findings, merge to main and clean up.
- 2026-12-01: Phases 5 and 7 briefed and started together (disjoint files): 5a locale and logo operations and Layout controls (sol), 5b dark mode in place (terra), 5c Brand section and logo checks (sol), 5d title font, alignment and sequential dark ramp (sol), 7a embed dark mode and fonts e2e (terra). Phase 7 lane b (HTML table fallback) cut: OpenChart 9.8.0 has no static HTML table.
- 2026-12-01: Lane 5b done (in place dark switch; OpenChart 9.8.0 replaces the table grid and map SVG on `setTheme`, under review). Lane 7a done (two embed e2e cases pass at root and base path). Lane 5a hit an engine bug: `chrome.logo: false` does not hide the theme logo (verified repro, filed tryopendata/openchart#166); 5a keeps its design and tests, and OpenChart lane oc-logo (gpt-6.1-sol) fixes it for release as 9.8.1 and a bump here.
- 2026-12-01: Lane 7a opus review: 12 findings, all held (PNG byte equality coupled to Publish options and blind to exportDarkMode, replaced by a decoded corner-pixel check; partial font and fonts.css assertions; no text drift check; duplicated helpers). Fixed in one follow-up (no second review); three mutations caught. Merged as 4188858. Phase 7 tags with the phase 5 gate.
- 2026-12-01: Lane 5b opus review: 6 findings, all held (setDarkMode right after every mount rendered twice and could cut a mount-triggered entrance; table and map tests passed on a remount; vacuous chart entrance check; duplicated failure path; ThemeSheet still remounted on dark; mount docs). Reviewer: OpenChart rebuilding the table grid and map SVG on every render, setTheme included, keeps state and skips the entrance, so no upstream issue. Fixed in one follow-up (no second review), ThemeSheet added to Owns; merged as 75bf466. RFC 11's mount contract lists setDarkMode.
- 2026-12-01: Lane 5d opus review: 11 findings, all held (Default ramp used a radio group where DESIGN.md asks for `PalettePicker`; title font not retargeted on font rename or removal; empty values left as keys; dark-variant labels; read-only checks scattered). Fixed in one follow-up (no second review); merged as 586bc67. Lane 5c opus review: 15 findings, all held; source prefix decided: the editor stores the trimmed text plus one space, built-ins stay prefix-free (a prefix on Clarity would mark every Clarity chart "updated"), and the theme sheet drops a sample's own "Source:" label when the theme has a prefix. OpenChart 9.8.1 released with #166 fixed (`chromeToInput` removed).
- 2026-12-01: OpenStudio on OpenChart 9.8.1 (9e93307). Lane 5a merged as 910b978 after its review fixes; on 9.8.1 its logo browser test and thumbnail test pass and each fails when the logo hiding is removed (checked by hand after the bump, since #166 blocked the lane's own red checks).
- 2026-12-01: Lane 5c merged as 4c81d2a after its review fixes (one test conflict with 5d resolved by hand: the built-in read-only select list). Full gate green: lint, typecheck, Vitest (after 0ded9fe: 5a's theme.apply fixture lacked the logo description 5c made required), server 301, e2e 60 at root and at /openstudio/. RFC 10 Interface rows updated for the shipped controls; diverging ramps stay uneditable. Tagged `themes-phase-5` and `themes-phase-7`. Phase 6 lanes 6a (terra) and 6b (sol) started; 6b's undo-after-reopen requirement dropped (history is per open session), and a chart open in this tab is skipped like one open elsewhere.
- 2026-12-01: Phase 6 landed: 6a palette flags (4659ade) and 6b apply to all charts (0eb4d26), each after an opus review and one fix round (6b dropped undo-after-reopen; a theme changed after confirming stops the run; leaving stops it between charts). Gate green after 35b1dac (6a's test imported its module by package name, refused by core's boundary test). Exercised in the browser: source prefix "Quelle: …" on the sheet, mode-named palette flags, dark preview switching in place.
- 2026-12-01: Neon final review (agy:gemini-4-neon through foreman, ce:code-reviewer method) over 7487f11..HEAD: 16 findings, all introduced by this RFC, all accepted. Both Log open items confirmed as defects: 4d's cancel-during-save (Cancel and Escape close the import dialog while the write commits) and 4b's abandoned font uploads (bytes written before Save, never removed). Also: a logo upload resolving after a theme switch overwrites the other theme's draft (the guard 5c's review had removed comes back), Replace of the open dirty theme leaves it on the old revision, dark-mode palette checks switch off once Background is edited, Publish measurement omits uploaded fonts. Fixed in two lanes, fix-a (sol: editor, import, store, parse) and fix-b (terra: palette checks, Publish measurement, apply-all).
- 2026-12-01: Final review fixes landed: fix-b (d74202b; the lane's palette layout stacked the swatch number above the field, against the ThemeChecks board, so the orchestrator added a Field `index` layout and a test that fails on the stacked one) and fix-a (all 12 findings; uploaded fonts stay in draft memory until Save or Duplicate; tests hold the browser's file read for one named file). Full gate green: lint, typecheck, Vitest 5034, server 301, e2e 60 at root and at /openstudio/. Tagged `themes-phase-6`. RFC 10 done; merged to main locally, not pushed.
