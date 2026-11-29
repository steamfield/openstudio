# Plan: column-first tables with every cell type and a PNG export (RFC 09)

Product plan: [09 Tables](09-tables.md). Index of all plans: [README.md](README.md).

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.9/shared/scripts/plan_graph.py
Started: 2026-11-29 (plan written 2026-11-28 against main at 535292a; paths and line references re-checked 2026-11-29 against main at b41259a). Timebox: none. Landing branch: deliver/tables, cut from main at b41259a, in the worktree `/Users/riley/Projects/openstudio/.claude/worktrees/tables-d20063`. Phase 2 runs in the OpenChart repo on its own landing branch, also `deliver/tables`, cut from OpenChart main at a9d5b604 (release 9.2.3).
Gate: `bun run lint && bun run typecheck && bun run test && bun run test:e2e` (about 7 min at fc6e634 per sprint-operations-library.md; re-time at the phase 1 scaffold and record it in the Log). Filtered tests: `bun run test -- <file-substring>` and `STUDIO_TEST_PORT=<port> bunx playwright test <spec> --project=studio-desktop -g "<name>"`. Typecheck: `bun run typecheck`.
Runner: plain commands. Each OpenStudio lane has its own `STUDIO_TEST_PORT` (column "Done when"), from 6361 up, so two e2e runs never share a port or a `test-results-<port>` folder. Phase 2 has its own gate, filtered commands and setup in its section.
Worktree setup: `ln -s /Users/riley/Projects/openstudio/node_modules node_modules`.
Suppressions: biome-ignore, @ts-expect-error, test.fixme
Manifests: bun.lock
Tags: `tables-phase-N`, since this repo already has `phase-1` to `phase-4` from the editor-shell sprint and `ops-phase-1` to `ops-phase-7`.
Regressions: when a lane review's fixes need tests and the lane's test files are read-only, widen that lane's Owns with one new `<area>-regressions` test file and log it, rather than merging the fix untested.
Progress (updated at every landing, here and in RFC 09's row of plans/README.md): not started.

Every lane gets a lane review before it merges (deliver profile); phase 1 also gets a phase boundary review before its tag, because phases 3 and 4 build on its contracts; the run ends with a final review, at most one fix review, and a merge to main after the user approves. Phases 2 and 3 run side by side after phase 1 tags. Phase 2 is cross-repo: its lanes edit `/Users/riley/Projects/openchart`, never this repo, and this repo picks the work up only through an OpenChart release and a version bump in phase 4's scaffold. Agents read this file at its absolute path, `/Users/riley/Projects/openstudio/.claude/worktrees/tables-d20063/plans/sprint-tables.md`.

Rules every OpenStudio lane brief carries (paste them with code-shape.md's Part 2 block):
- Styling, in this order: Tailwind token utilities; then an `@utility` or `@layer components` recipe in `src/styles/app.css`; then `style` only for values known at run time. Every value lives in `src/styles/tokens.css`; `src/styles/design-rules.test.ts` enforces it and must stay green. Interface work follows `DESIGN.md`.
- Build UI from the primitives in `src/ui/index.ts` and read editor state through `useEditor()`. No new primitive except `ReorderList` (3/a), and no new primitive without a line in your choices report.
- Every table control writes through an operation: `apply({ name, input })` from `useEditor()`, with the operation in `src/core/operations/`. No control calls `updateSpec`, builds a spec or dispatches a project. `src/editor/commands/one-path.test.ts` must stay green.
- The engine draws the table. No overlay on the canvas, no CSS aimed at OpenChart's table markup (`.oc-table*`), and no code in `src/` that reads or listens to OpenChart's table DOM (`th[data-column]`, `[data-sort-column]`). A canvas behavior the engine cannot express waits for phase 2.
- Tests first: the scaffold has written the contracts, failing unit and browser integration tests, the few failing e2e cases, and helper stubs (`src/test/` for browser tests, `e2e/support/` for e2e). Make them pass; add cases, do not weaken any. Follow `.claude/rules/testing.md` and `docs/testing.md`: browser integration tests by default, Playwright only for a named boundary, every new test watched failing once (say in the hand-off what you broke).
- Vitest has two projects, both run by `bun run test`: `core` runs unit tests (`src/**/*.test.ts`) in node with no DOM; `app` runs browser integration tests (`src/**/*.browser.test.tsx`) in headless Chromium, mounting the real app with `renderStudio({ hash?, project?, charts?, viewport? })` from `src/test/studio.tsx` and driving it with `studio.userEvent`. Query by role, accessible name, label and visible text; a rendered table is read through roles (`columnheader`, `row`, `cell`, `img`) and computed style, never through `.oc-table*` classes.
- No new suppressions: no `biome-ignore`, `@ts-expect-error`, `test.fixme`, and no `.skip(` beyond the existing per-project `test.skip(info.project.name ...)` filters in Playwright specs.
- JSDoc on every export. Files under about 250 lines. No `utils` or `helpers` files; name a module for what it does.
- Must survive, unless a test is named below as rewritten: every operation name and label that exists at b41259a (`table.*`, `tableColumn.*`); the evaluation case `src/core/evaluation/cases/hide-table-search.json`; `e2e/studio.spec.ts` "table pins never display stale evidence after corrections or imports"; the published-data rule that only the table's columns (and its default sort column) ship; every test passing at b41259a.
- `src/core/` imports nothing from outside `src/core/` except `@opendata-ai/openchart-core`, `@opendata-ai/openchart-engine` and `d3-dsv`, and uses no browser global; `src/core/core-boundary.test.ts` enforces it.

Rules every OpenChart lane brief carries (phase 2):
- Work only in your worktree of `/Users/riley/Projects/openchart`. Read `.claude/CLAUDE.md`, `CONVENTIONS.md`, `docs/codebase-map.md` (row "Table density / cards mode / delta chips / totals") and `.claude/rules/testing.md`, `verification.md`, `design-philosophy.md` there first.
- Dependency direction `core <- engine <- vanilla`; no upstream imports. Types live in `packages/core/src/types/`. New public API is a named export from the package's `src/index.ts`, which the phase 2 scaffold already holds.
- Every capability is general, not an OpenStudio hook: name options for what they do for any table user. No breaking change to an existing spec, option or method; `read` stays the default interaction.
- Tests: Vitest with happy-dom under `packages/*/src/**/__tests__`; node-only static tests as `*.node.test.ts`; the built static entry as `*.dist.test.ts`; real-browser geometry in `e2e/invariants/`. Same no-suppression rule as above.
- If a change to `packages/core/src/types/` makes `bun run check:generated` fail, report it; the orchestrator runs `bun run generate` at landing, since the generated schema and llms files are shared.

## Spec

Authors turn a dataset into a published table and set each column from the column itself: pick it in a list or click its header on the canvas, then choose how it shows (text, bar, heatmap, change, sparkline, image, flag, colored category), its alignment, width, format, heading and phone priority, with the table-wide default sort, sticky first column and totals row above. The table then exports as a PNG from Publish. Users are newsroom authors publishing rankings, results tables and reference lists; the assistant (RFC 19) and scripts (RFC 16) get the same operations.

In scope (RFC 09 Must have, all of it):
- Column list with drag reorder and show or hide (phase 3).
- Column settings opened from the list (phase 3) or from the header on the canvas (phase 4, needs OpenChart's table selection mode).
- "Show as": Text, Bar, Heatmap, Change, Sparkline, Image, Flag, Colored category, with options the column's data cannot support disabled and the reason shown (phase 1).
- Alignment, width, heading, phone priority per column (phase 1; heading and priority exist today); number format (exists) and date format (phase 4, needs an OpenChart fix).
- Default sort, sticky first column, totals row (phase 1).
- PNG export of the visible table from Publish (phase 4, needs OpenChart's table image export).
- RFC 09's error states: an impossible "Show as" is disabled with its reason (phase 1); image links that fail show the engine's placeholder in the cell (phase 2) and a check in Publish (phase 3); a table wider than the phone preview in Horizontal scroll gets a suggestion under Phone layout (phase 3).

Should-have items included because they are nearly free: none. Links and bold in text cells, row highlight, and building a sparkline from several numeric columns (a recipe step, RFC 04) are left out.

Out of scope:
- SVG and PDF export for tables in Publish (RFC 09 Won't have). The engine's table SVG exists after phase 2 for RFCs 11, 13 and 16; Publish offers PNG and CSV.
- Column groups and spanning headers, merged cells, pivots, conditional formatting rules beyond heatmap and colored categories (RFC 09).
- Per-column total opt-out (`ColumnConfig.total`), category color choice per value, sparkline type and domain controls, image size controls, heatmap palettes, density and striping. The engine supports them; nothing in RFC 09's Must list asks for them.
- The React, Vue and Svelte `<DataTable>` wrappers do not gain the new mount options in this run; they follow in their own OpenChart change.
- Click-to-select for chart elements (RFC 02); this run selects table columns only.

Assumptions (defaulted; the user can override; the ones a user would want to make are under Open decisions):
- Operation names: `tableColumn.setCellVisualization` keeps its name and gains `sparkline`, `image`, `flag` and `category`; its four existing labels stay. The UI calls it "Show as".
- Option wording follows RFC 09, since no mock shows table controls: "Show as" with Text, Bar, Heatmap, Change, Sparkline, Image, Flag, Colored category, replacing today's "Cell visualization" with "Inline bar" and "Change chip".
- "Show as" appears for every column, not only numeric ones, because Image, Flag and Colored category apply to text columns.
- A column is "selected" in editor state (`tableColumn: TableColumnSelection | null`, Contracts), so the list and the canvas header open the same settings. RFC 07's shared `selectedPart` is not on main (checked 2026-11-29: `src/editor/state/selection.ts` holds only the reader selection), and a `{ kind: 'column', field }` ref cannot tell two columns for one field apart, so the selection keeps its index; RFC 07 can fold it into `selectedPart` later; the settings render once, for the selected column, above the list, following `Selected.dc.html` (the selected element's section first, then the rest).
- The phone preview width is the toolbar's Phone preset, 320 px (`src/editor/CanvasToolbar.tsx:28`).
- The PNG is the reader's first view: the spec's default sort, no search, the first page, at the current preview width, at 2x (the engine's default `dpi`).

Error model:
- Operations never throw to a control (RFC 20's model, unchanged): `applyOperation` returns `{ ok: false, reason, message }`; a refusal leaves the table as it was and shows its sentence in the notice row. Input errors name the field (`“width” must be a whole number from 60 to 800, or empty for automatic.`). Refusals are sentences: a "Show as" that does not fit gives its reason ("Sparkline needs a column of number lists."); hiding the last column gives "A table needs at least one column."; hiding the default sort column gives "The table is sorted by Price. Choose another default sort first."; a sort, move or hide naming a column the table does not show gives today's "There is no Revenue column in this table."
- Fit is computed, never thrown: `cellVisualizationFit` returns a fit or a reason for every option. When a column's current "Show as" no longer fits its data (the data changed in Data), the control keeps showing it and the Field shows the reason as its error; the engine still draws whatever it can.
- Image links: the engine draws a placeholder for an image that fails (live and in exports) and never rejects an export for one. Publish lists two warning checks per image column, each only when it applies: "1 of 8 images in the Logo column did not load. Fix the links in Data." (the link fails in the browser too) and "2 of 8 images in the Logo column will be placeholders in the PNG export, because their site does not allow it. The published table still shows them." (the image loads in the browser but the CORS fetch the export uses fails). Checks never block publishing (`Publish.dc.html`). Each link gets a 5 s budget; at most 200 distinct links per table.
- Export: `TableInstance.export('png')` rejects with an `Error` when the table has not drawn or rasterizing fails. `exportAs` (`src/editor/commands/downloads.ts`) already logs the error and shows its message in the notice row; that path is unchanged.
- OpenChart upgrade: phase 4's scaffold runs the full gate on the bump alone. A regression is fixed in that commit (listed in the Log) or stops the run for the user; no lane starts on a red bump.

Decisions, each with what was checked:
- What the engine already has (OpenChart 9.2.3, installed in `node_modules/@opendata-ai/openchart-*`; no table source changed between 9.2.2, which this was checked against, and 9.2.3). `ColumnConfig` (`packages/core/src/types/table.ts:94-150`) has `align`, `width` (CSS string), `format`, `priority`, `total`, `heatmap`, `bar`, `sparkline` (`valuesField`, `type`, `domain`), `image` (`width`, `height`, `rounded`), `flag`, `delta`, `categoryColors` and `autoAssign`, and states the precedence sparkline > bar > delta > heatmap > image > flag > categoryColors. `TableSpec` (`packages/core/src/types/spec.ts:2472-2523`) has `sort`, `stickyFirstColumn`, `totalRow`, `search`, `pagination`, `mobileLayout`, `density`, `striped`. The live renderer draws every cell type (`packages/vanilla/src/renderers/table-cells.ts:142-500`) and sticky and totals (`packages/vanilla/src/table-renderer.ts:364-384`). So phases 1 and 3 need no engine change. RFC 09's assumption "sticky first column and totals are supported" is confirmed.
- What the engine lacks, checked in source:
  1. No static or image rendering for tables. `renderStaticParts` throws `renderStaticSVG does not render "table"` (`packages/vanilla/src/static-render.ts:80`); `StaticSpec` has no `TableSpec` (`static-render.ts:66`, `openchart-vanilla/dist/static.d.ts:25`); `TableInstance.export` is `export(format: 'csv'): string` only (`packages/vanilla/src/table-mount.ts:63-70`). RFC 09's assumption "renderStaticSVG covers TableSpec" is false.
  2. No column selection. `TableMountOptions` (`table-mount.ts:51-61`) has `onRowClick`, `onStateChange` and `externalState` and no interaction mode; a header is a `th` with a label span and, when sortable, a sort button (`table-renderer.ts:96-124`), and the only header handler sorts (`table-mount.ts:406-445`). Charts already have `InteractionMode = 'read' | 'select' | 'edit'` with `onSelect`, `onDeselect` and `selectedElement` (`packages/vanilla/src/mount-types.ts:17-78`, `ElementRef` in `packages/core/src/types/events.ts:46`), so tables follow that pattern.
  3. Date formats are documented and not applied. `ColumnConfig.format` says "Number/date format string (d3-format or d3-time-format)", but `formatCell` applies `format` only to numeric values and formats dates with the automatic `formatDate` (`packages/engine/src/tables/format-cells.ts:42, 54-84`). Worse for OpenStudio: `inferColumnType` (`compile-table.ts:75-90`, private) reads temporal only from `Date` instances or an explicit `type`, and OpenStudio stores dates as ISO strings (`coerceField`, `src/core/document.ts:90`), so a date column resolves nominal and `formatCell` never sees its resolved type. So OpenStudio writes `type: 'temporal'` with every date format (4/c), and the engine honors `format` on a column whose explicit `type` is `temporal` (2/c). Stored dates are UTC midnight, so the engine formats temporal cells with d3's `utcFormat`; a local-time format would print "Mar 14" for `2024-03-15` in US time zones.
  4. A failed image shows the browser's broken image: `renderImageCell` sets `src` with no error handling (`table-cells.ts:431-449`).
- Table image path: an SVG renderer for `TableLayout`, then the existing `exportPNG` rasterizer, rather than drawing the live HTML through an SVG `foreignObject`. Checked: `compileTable` already resolves every column width, cell value, cell style, bar proportion and sparkline point (`TableLayout`, `packages/core/src/types/layout.ts:1580-1780`), so SVG drawing is layout, not measurement; `renderBarListSVG` (`packages/vanilla/src/barlist-renderer.ts:207`) is the precedent for a list drawn as static SVG; `exportPNG(svgElement, { dpi })` and `embedFonts` exist (`packages/vanilla/src/export.ts:270, 500`); and a `foreignObject` raster taints the canvas in WebKit and cannot run without a browser, which RFCs 13 and 16 need. The cost is a second table renderer, held to the live one by a geometry parity check in Chromium.
- The live table is not drawn from `TableLayout` alone: `table-mount.ts` condenses density when `columns * 96 > width` or `width < 560` (`table-mount.ts:36-39, 258-266`) and below 400 px switches to cards or the priority table per `mobileLayout` (`table-mount.ts:242-256`), and `compile-table.ts:112-114` says compile widths ignore that. So the phase 2 scaffold moves those rules, unchanged, into one exported function `resolveTablePresentation(spec, columnCount, width)` in `packages/vanilla/src/table-presentation.ts`, which `applyBreakpointClass` and the static renderer both call. The static renderer draws the `table` and `priority` modes with the resolved density; for `cards` (below 400 px with `mobileLayout: 'cards'`) it draws the priority table instead (open decision 9), and for `scroll` it draws the full table at the columns' total width, so that image can be wider than the preview. OpenStudio composes tables with `mobileLayout: 'priority'` (`src/core/composition.ts:135`), so its default phone PNG is the priority table the reader sees.
- No new OpenStudio dependency: drag reorder uses React Aria's `GridList` with `useDragAndDrop` from `react-aria-components` 1.22.1, already a dependency, which also gives keyboard drag. RFC 09's "possibly one image rendering library" is not needed.
- RFC 09's "Where to start" names files that no longer exist (`src/TableMapControls.tsx`, `src/Workbench.tsx`). Today's equivalents: `src/steps/visualize/refine/TableRefine.tsx` and `TableColumnSection.tsx` (controls), `src/core/operations/refine-table.ts` (operations, 255 lines), `src/editor/canvas/Preview.tsx` (mount and export, which throws "Tables support CSV export." for a table), `src/steps/publish/export-formats.ts` and `src/editor/state/selectors.ts:116` (Publish offers CSV alone for a table).
- "Show as" fit rules, from what the engine reads: Bar, Heatmap and Change need a numeric column (`fieldType` from `src/core/document.ts`, which honors `spec.fields` types) whose present values are all scalars, because `inferField` reads values through `String(value)` and calls a column of one-number lists like `[5]` a number column; Sparkline needs every value to be an array of at least two finite numbers (the engine reads arrays only, `packages/engine/src/tables/sparkline.ts:19-30`; CSV cannot produce one, JSON and the stock sample can); Image needs every value to be a link starting `https://`, `http://` or `data:image/`; Flag needs every value to be a two-letter code (the engine turns exactly two letters into a regional-indicator emoji, `table-cells.ts:45-52`); Colored category needs no more different values than the table's resolved theme has categorical colors (`resolveTheme(spec.theme).colors.categorical.length`; the engine cycles that palette, `packages/engine/src/tables/category-colors.ts:44, 71`, so a longer list repeats colors); Text always fits. Absent values are `null` and `undefined`. The empty string is a value for Colored category (the engine skips only `null`, so `''` gets its own chip and counts as a distinct value) and is ignored by the Sparkline, Image and Flag checks (the engine draws no graphic for it; the lane confirms this in `table-cells.ts`). OpenStudio's own import turns `''` into `null` (`coerceField`), so `''` reaches a spec only through JSON or a seeded project. A column with no values fits only Text.
- Colored category writes `categoryColors: {}` and `autoAssign: true`: the engine assigns palette colors only when `autoAssign` is on (`packages/engine/src/tables/category-colors.ts:66`), and an empty map writes no hex value into the project.
- Width is a pixel number from 60 to 800 written as `"<n>px"`, or no `width` for automatic. 60 is the engine's `MIN_COLUMN_WIDTH`, which explicit widths are scaled down to (`docs/codebase-map.md` table row). Percent widths are left out.
- A false `stickyFirstColumn`, a false `totalRow`, automatic alignment and a "Data order" sort remove their keys rather than writing defaults, so specs stay as small as authored ones.
- Hiding a column moves its `ColumnConfig` out of the spec into `project.columns[key].tableColumn` (open decision 2), and showing it puts that config back at the end of the shown columns. Showing a field that was never configured appends `{ key, label, sortable: true, priority: 2 }`, where `label` is `spec.fields[field].label` when set and otherwise the key, and priority 2 is what `composeTable` gives every column after the first two (`src/core/composition.ts:143`). Data keys are often lowercase (the stock sample's `sector`, `src/samples/patterns.ts:231-243`), so a never-configured field shown for the first time is headed "sector"; a hidden Sector or Recent trend comes back with its heading and sparkline. Hidden columns do not ship (`tableColumns` in `src/core/shipped-data.ts:106`). Messages and labels name a column by its heading ("The table is sorted by Price."); refs and inputs name it by key (`column:price`).
- The list replaces the "Move column earlier" button: rows reorder by pointer drag and by React Aria's keyboard drag. The `tableColumn.moveEarlier` operation stays registered for the assistant and API.
- Canvas header click (phase 4): the table mounts in select mode only on the Visualize step. A header's label selects the column; the header's sort button still sorts, so reader sorting and selection never collide (RFC 09's risk mitigation). Selecting from Chart type, Annotate or Layout switches to Refine. Publish and Data keep the reader view.
- Image check: `src/steps/publish/image-links.ts` (pure: the links per image column and the messages) and `useImageLinkCheck.ts` (loading, injected), shown in the Publish checks list. Each link is first fetched the way the export fetches it (`fetch(url, { mode: 'cors' })`, 5 s); a link that fails is then loaded as an `<img>`, so a link blocked by CORS (shows on the page, placeholder in the PNG) is told apart from a link that does not load at all. It does not change the top bar's "N checks" count, which counts the engine's diagnostics.
- Default sort after a reader sort: once a reader clicks a header in the preview, `table-mount.ts` sets `sortTouched` (`table-mount.ts:167-173, 210-212`) and from then on uses its own sort over `spec.sort`, and `update()` keeps it. So in phase 1 `Preview` calls `instance.setState({ sort: spec.sort ?? null })` after `update` whenever `spec.sort` differs from the last one it applied (public API, no DOM). 2/b also fixes this in the engine for every host: `update()` with a changed `spec.sort` drops the reader's sort. The Preview call stays; it is harmless once the engine does the same.
- How OpenStudio picks up the engine work: one OpenChart minor release, 9.3.0, with all six packages at the same version (`.claude/rules/releasing.md` in OpenChart), then `bun add --exact @opendata-ai/openchart-core@9.3.0 @opendata-ai/openchart-engine@9.3.0 @opendata-ai/openchart-vanilla@9.3.0` in phase 4's scaffold, which updates `package.json` and `bun.lock`. Those four commits shipped in 9.2.3, which main already uses, so 9.3.0 carries only this run's engine work; the bump's gate is the check.

Dependency direction (what may import what):

    steps/visualize/refine/  -> core (operations, table, document), editor (useEditor, table-column-selection), ui
    steps/publish/           -> core (spec-kind, table/cell-fit), editor, ui; image loading only in useImageLinkCheck.ts
    editor/                  -> core; table-column-selection.ts reads the spec only
    Preview.tsx, preview-export.ts -> OpenChart vanilla, core/chart-ref (types)
    core/operations/         -> core/table, core/project, core/spec-kind, OpenChart core
    core/table/              -> core/document (fieldType), OpenChart core and engine; nothing else
    ui/ReorderList.tsx       -> react-aria-components; knows nothing about tables

OpenChart (phase 2): `core/types` (ElementRef column, nothing else) <- `engine/tables/format-cells.ts` <- `vanilla` (`table-mount.ts`, `table-renderer.ts`, `table-svg-renderer.ts`, `renderers/table-svg-cells.ts`, `table-export.ts`, `image-inline.ts`, `static-render.ts`).

Risks:
| Risk | Mitigation |
| --- | --- |
| The SVG table drifts from the live HTML table (widths, padding, density, phone modes, chip shapes) | Both call `resolveTablePresentation` for density and mode and compile with `compileTable`; 2/a's Chromium invariant compares SVG column edges and row tops with the live table's `th` and `tr` boxes within 1 px at 680 px (table mode, regular density), 480 px (table mode, condensed) and 360 px (priority mode). Cards and scroll at phone width are not compared, because the PNG draws them differently on purpose (Decisions) |
| Remote images cannot be drawn into the PNG (CORS) | `image-inline.ts` fetches each link with CORS and inlines it as a data URI; a refusal or timeout draws the placeholder and the export still resolves. Publish's image check uses the same CORS fetch, so it names exactly the links that will be placeholders in the PNG, separately from links that do not load at all |
| A reader sort in the preview hides a newly set default sort | Phase 1's Preview resets the reader sort when `spec.sort` changes; 1/b's browser test "Default sort applies after a header sort"; 2/b fixes `update()` in the engine |
| The OpenChart release waits on the user or CI and stalls phase 4 | Phase 2 runs beside phase 3, which carries most of the OpenStudio work; the release is one stop for the user's go-ahead, asked as soon as phase 2 tags |
| 9.3.0 changes existing renders and breaks OpenStudio tests | The bump lands alone in phase 4's scaffold with the full gate; fixes are listed in the Log; RFC 21's "no regressions" criterion is the bar |
| `refine-table.ts` grows past the size limit | The phase 1 scaffold moves its shared helpers to `table-target.ts`; new operations go in `table-columns.ts`, `table-settings.ts` and `table-column-order.ts` |
| Keyboard drag in a dense 320 px inspector is hard to discover | React Aria's GridList drag announces its instructions; 3/a's browser test drives the keyboard path; the moderated test in RFC 09's success criteria covers discoverability |
| A header click in select mode hides reader sorting in the editor | Only the label selects; the sort button keeps sorting (2/b test); Publish keeps the reader view |
| Phones show cards below 400 px, so there is no header to click at the Phone preview | Expected: the list still selects; 4/a's brief says so and tests the Desktop preview |

Open decisions (Decided 2026-11-29: every default below stands except 2, which takes the alternative because spreadsheets and Datawrapper keep a hidden column's settings. 3 settles the release form only; each release still needs the user's go-ahead to push and publish):
1. What the PNG shows. RFC 09 asks whether the first page is enough or "all rows" should be offered as a tall image. Default: the reader's first view only (default sort, no search, first page) at the preview width. "All rows" is one engine option (`state: 'initial'` with `page: 'all'`) and one Publish control later.
2. What hiding a column keeps. Decided 2026-11-29: hiding keeps the column's `ColumnConfig` in the project, as `project.columns[key].tableColumn` on RFC 04's `ColumnMeta` (RFC 20 reserved that field for "format, hidden, detection"), and re-showing restores it; hidden columns still do not ship. This makes 3/a depend on data-grid phase 1, which defines `ColumnMeta`. Earlier default: hiding drops the column's settings (undo restores them), and hidden columns do not ship with the chart. Re-showing uses the field's label from `spec.fields` or the key, so the stock sample's Sector comes back as "sector" and Recent trend comes back as text. The alternative keeps hidden columns' settings in the project, which needs a field in the reserved `columns` metadata (RFC 04) and makes "what ships" depend on more than the visible table.
3. How the engine work is released. Default: merge phase 2 into OpenChart main and release 9.3.0 as a stable minor, after your go-ahead (it pushes and publishes six packages to npm), (the four commits that were unreleased when this plan was written shipped in 9.2.3 on 2026-11-29). Alternative: a `9.3.0-rc.1` under the `next` tag first, then the stable release before phase 4 merges to main.
4. Date formats. RFC 09 says "number or date format"; the engine ignores `format` on dates today, and a column of ISO strings does not resolve as a date. Default: OpenStudio writes `type: 'temporal'` with the format (4/c), the engine honors it and formats in UTC (2/c), and a date format picker with presets (4/c). Alternative: number formats only, and dates wait for RFC 06's format builder.
5. The image check fetches every image link from the author's browser on entering Publish, first with the export's CORS fetch, then as an image for the links that fail. Default: yes, at most 200 distinct links, 5 s each. Alternative: no check, the placeholder only.
6. The new `ReorderList` primitive. `DESIGN.md` says a component the system lacks goes into the design system artifact and `DESIGN.md` first. Default: phase 3's scaffold adds its `DESIGN.md` row and specimen, and the orchestrator adds it to the design system artifact (https://claude.ai/artifact/JALGhkALph8ja4FSh4xVHr) at the phase 3 landing, asking you if the artifact cannot be updated from the session.
7. Colored category is limited to as many values as the table's theme has categorical colors (6 for the default palette), so no two categories share a color. Alternative: allow any count and let the engine repeat colors.
8. "Move column earlier" is removed once the list reorders by drag and keyboard. Alternative: keep Move earlier and Move later buttons in the column settings as well.
9. A phone-width PNG of a table whose phone layout is Cards. The engine's SVG renderer draws the table and priority modes; cards are a separate layout. Default: below 400 px a Cards table exports as the priority table (priority 1 columns), and the Publish export notice says so. Alternative: a card renderer in SVG, which roughly doubles 2/a.

Mock against spec disagreements: no mock shows table controls. `Selected.dc.html` (an axis selected on the chart, its section first in Refine) is the pattern for a selected column; `ChartType.dc.html`'s disabled tile with a hint ("Needs two numeric columns") is the pattern for a disabled "Show as" option with its reason in the option's `meta`.

## Contracts (scaffold commit)

Layout after this run. Each scaffold adds its own stubs; lanes own the files named.

    src/
      core/table/column-values.ts          what a column's values are: type, distinct count, number lists, image links, country codes; pure (1/a)
      core/table/cell-fit.ts               which "Show as" options a column's values support, and the reason for each that does not (1/a)
      core/table/columns.ts                shown and hidden fields, moving, showing and hiding columns; pure (3/a)
      core/table/phone-fit.ts              whether a table overflows the phone preview in its phone layout (3/b)
      core/operations/table-target.ts      reading a column target and wrapping table and column operations (scaffold 1, moved out of refine-table.ts unchanged)
      core/operations/refine-table.ts      existing table operations; setCellVisualization gains four kinds (1/a); setFormat accepts date formats (4/c)
      core/operations/table-columns.ts     tableColumn.setAlign, tableColumn.setWidth (1/b)
      core/operations/table-settings.ts    table.setSort, table.setStickyFirstColumn, table.setTotalRow (1/b)
      core/operations/table-column-order.ts tableColumn.move, tableColumn.hide, table.showColumn (3/a)
      core/operations/registry.ts          gains the three new area arrays (scaffold 1 and 3)
      core/chart-ref.ts                    refFromElement maps OpenChart's column ElementRef to `column:<field>` (4/a)
      steps/visualize/refine/TableRefine.tsx         composes table settings, the column list and the selected column's settings; wiring only (scaffold 1; 3/a)
      steps/visualize/refine/TableSettings.tsx       the table-wide section (scaffold 1, moved out of TableRefine.tsx unchanged; 1/b; 3/b)
      steps/visualize/refine/TableColumnSection.tsx  one column's settings (exists; scaffold 1 wires the field stubs; 3/a makes it the selected column's panel; 4/c)
      steps/visualize/refine/ShowAsField.tsx         "Show as" select with disabled options and reasons (1/a)
      steps/visualize/refine/ColumnAlignField.tsx    alignment segments (1/b)
      steps/visualize/refine/ColumnWidthField.tsx    width in px, empty for automatic (1/b)
      steps/visualize/refine/TableColumnList.tsx     the reorderable column list with show and hide (3/a)
      steps/visualize/refine/date-formats.ts, DateFormatSelect.tsx   date format presets and their select (4/c)
      steps/visualize/refine/table-map-options.ts    option lists and readers (exists; 1/a)
      steps/publish/image-links.ts         image links per image column and the check's message; pure (3/b)
      steps/publish/useImageLinkCheck.ts   loads the links through an injected loader and returns the check (3/b)
      steps/publish/export-formats.ts      PNG and CSV for a table (4/b)
      editor/state/state.ts                `tableColumn` selection and `tableColumnSelected` (scaffold 3)
      editor/state/table-column-selection.ts resolves the selected column's index in the current spec (3/a)
      editor/canvas/preview-export.ts      the Preview's export by kind and format (scaffold 4, moved out of Preview.tsx unchanged; 4/b)
      editor/canvas/Preview.tsx                          mounts tables in select mode and forwards column selection (4/a)
      ui/ReorderList.tsx                   a list whose rows reorder by pointer and keyboard drag (3/a)
      test/table-fixtures.ts               the countries table and helpers for table tests (scaffold 1)

### "Show as" (`src/core/operations/refine-table.ts`, `src/core/table/cell-fit.ts`)

```ts
/** How a column's cells are drawn; ids are operation input, labels are UI. */
export type CellVisualization =
  | 'plain' | 'bar' | 'heatmap' | 'delta'          // existing
  | 'sparkline' | 'image' | 'flag' | 'category';    // phase 1
/** Writes exactly one cell feature and clears the rest, including autoAssign. */
export function withCellVisualization(column: TableColumn, value: CellVisualization): TableColumn;
//   plain: none; bar: {}; heatmap: {}; delta: {}; sparkline: {}; image: {}; flag: true;
//   category: categoryColors {} and autoAssign true. key, label, format, align, width,
//   priority, sortable and total are kept.

/** src/core/table/column-values.ts */
export interface ColumnValues {
  /** `fieldType(spec.data, field, spec.fields)`. */
  type: FieldType;
  /** Values that are not null or undefined (the empty string counts). */
  presentCount: number;
  /** Distinct present values, compared as `String(value)`; `''` is one value. */
  distinct: number;
  /** No present value is an array or an object. */
  scalars: boolean;
  /** Every present value other than `''` is an array of at least two finite numbers. */
  numberLists: boolean;
  /** Every present value other than `''` is text starting `https://`, `http://` or `data:image/`. */
  imageLinks: boolean;
  /** Every present value other than `''` is exactly two ASCII letters, either case. */
  countryCodes: boolean;
}
export function columnValues(spec: TableSpec, field: string): ColumnValues;

/** src/core/table/cell-fit.ts */
export type CellFit = { fits: true } | { fits: false; reason: string; hint: string };
/** At most this many values for Colored category: the categorical color count of `resolveTheme(spec.theme)`. */
export function categoryLimit(spec: TableSpec): number;
/** A fit or a reason for every option, in CELL_VISUALIZATIONS order. @throws When columnIndex is out of range. */
export function cellVisualizationFit(spec: TableSpec, columnIndex: number): Record<CellVisualization, CellFit>;
```

| Option (id) | Label | Fits when | `reason` (refusal and Field error) | `hint` (option meta) |
| --- | --- | --- | --- | --- |
| plain | Text | always | | |
| bar | Bar | type is `number` and `scalars` | Bar needs a column of numbers. | Needs numbers |
| heatmap | Heatmap | type is `number` and `scalars` | Heatmap needs a column of numbers. | Needs numbers |
| delta | Change | type is `number` and `scalars` | Change needs a column of numbers. | Needs numbers |
| sparkline | Sparkline | `numberLists` | Sparkline needs a column of number lists. | Needs number lists |
| image | Image | `imageLinks` | Image needs links that start with https://, http:// or data:image/. | Needs image links |
| flag | Flag | `countryCodes` | Flag needs two-letter country codes, such as FR. | Needs country codes |
| category | Colored category | `distinct` from 1 to `categoryLimit(spec)` | Colored category needs N or fewer different values. (N is the limit) | Needs N or fewer values |

A column with `presentCount` 0 fits only Text; every other option's reason is "This column is empty." and its hint "No values". A column whose only present values are `''` fits Text and Colored category. The rule is checked in the table's order above, so a column of text that is not links gets the Image row's reason.

`cellVisualization(column)` in `table-map-options.ts` reads the engine's precedence: sparkline, bar, delta, heatmap, image, flag, categoryColors, else plain. `CELL_VISUALIZATION_OPTIONS` becomes the eight labels above in that table's order.

### Operations added (inputs, labels, refusals)

All column operations take today's column target, `{ ref: 'column:<field>', columnIndex? }` (`readColumnTarget` in `table-target.ts`), and name the column by its heading in labels.

| Operation | Input | Label | Refusals |
| --- | --- | --- | --- |
| `tableColumn.setCellVisualization` (1/a, extended) | `visualization`: one of the eight ids | existing four; "Show the Recent trend column as sparklines", "… as images", "… as flags", "… as colored categories" | the fit's `reason` when it does not fit |
| `tableColumn.setAlign` (1/b) | `align`: `auto`, `left`, `center`, `right` | "Align the Ticker column center"; "Use the automatic alignment for the Ticker column" | |
| `tableColumn.setWidth` (1/b) | `width`: whole number 60 to 800, or `null` | "Set the Ticker column width to 120 px"; "Use the automatic width for the Ticker column" | |
| `table.setSort` (1/b) | `column`: a shown field or `null`; `direction`: `asc` or `desc` (ignored for null) | "Sort the table by Price, descending"; "Show the table in data order" | "There is no Revenue column in this table." |
| `table.setStickyFirstColumn` (1/b) | `sticky`: boolean | "Keep the first column in view"; "Let the first column scroll away" | |
| `table.setTotalRow` (1/b) | `show`: boolean | "Show a totals row"; "Hide the totals row" | |
| `tableColumn.move` (3/a) | target plus `to`: index in `columns` | "Move the Price column to position 2" | `to` out of range is an input error |
| `tableColumn.hide` (3/a) | target | "Hide the Sector column" | "A table needs at least one column."; "The table is sorted by Price. Choose another default sort first." |
| `table.showColumn` (3/a) | `field` | "Show the Region column" | "There is no Region field in the data."; "Region is already shown." |
| `tableColumn.setFormat` (4/c, extended) | `format` as today; for a date column a date preset or any text with a `%` directive, written together with `type: 'temporal'`; Automatic removes both | "Set the Joined column format to “%b %Y”" | a number format on a date column is an input error: "“format” cannot use “,.0f” for dates. Choose a date format or use Automatic." |

`src/core/operations/registry.ts` gains `tableColumnLayoutOperations` (table-columns.ts), `tableSettingsOperations` (table-settings.ts) in scaffold 1 and `tableColumnOrderOperations` (table-column-order.ts) in scaffold 3, each committed as an empty array so lanes never edit the registry.

### Column selection (`src/editor/state/state.ts`, scaffold 3)

```ts
/** The table column whose settings are open. `index` is its position in `columns`; `field` guards it,
 * because two columns may show the same field and only the index tells them apart. */
export interface TableColumnSelection { field: string; index: number }
// EditorState gains:
tableColumn: TableColumnSelection | null;
// EditorAction gains:
| { type: 'tableColumnSelected'; selection: TableColumnSelection | null }
// chartOpened, imported and sampleChosen reset it to null.

/** src/editor/state/table-column-selection.ts: the selected column's index in `spec`: `index` when
 * `columns[index].key === field`; otherwise the index of the only column showing `field` (after an
 * undo or redo moved it); otherwise null, which closes the settings. */
export function selectedColumnIndex(spec: TableSpec, selection: TableColumnSelection | null): number | null;
/** The selection after moving the column at `from` to `to`; follows the selected column wherever it lands. */
export function selectionAfterMove(selection: TableColumnSelection | null, from: number, to: number): TableColumnSelection | null;
/** The selection after hiding the column at `index`: null when it was the selected one, else the shifted index. */
export function selectionAfterHide(selection: TableColumnSelection | null, index: number): TableColumnSelection | null;
```

### OpenChart table contracts (phase 2 scaffold, in `/Users/riley/Projects/openchart`)

```ts
// packages/core/src/types/events.ts: ElementRef gains
| { type: 'column'; key: string; index: number; /** `/columns/<index>` */ path?: string }
// and elementRef.column(key, index, path?).

// packages/vanilla/src/table-mount.ts
export type TableInteractionMode = 'read' | 'select';
export interface TableMountOptions {
  /* existing fields unchanged */
  /** `select`: a header's label is a button that selects its column; the sort button still sorts. Defaults to `read`. */
  interaction?: TableInteractionMode;
  onSelect?: (element: ElementRef) => void;
  onDeselect?: () => void;
  selectedElement?: ElementRef | null;
}
export interface TableUpdateOptions { selectedElement?: ElementRef | null }
export interface TableExportOptions extends PNGExportOptions {
  /** `current` (default): what the reader sees now. `initial`: spec sort, no search, first page. */
  state?: 'current' | 'initial';
}
export interface TableInstance {
  update(spec: TableSpec, options?: TableUpdateOptions): void;
  export(format: 'csv'): string;
  export(format: 'svg', options?: TableExportOptions): Promise<string>;
  export(format: 'png', options?: TableExportOptions): Promise<Blob>;
  /* resize, getState, setState, destroy unchanged */
}

// packages/vanilla/src/static-render.ts
export type StaticSpec = ChartSpec | LayerSpec | TileMapSpec | GeoMapSpec | BarListSpec | RaceSpec | TableSpec;
export interface StaticRenderOptions {
  /* existing fields unchanged; `height` is ignored for tables, whose height follows their rows */
  /** Tables: the state to draw. Defaults to the spec's sort, no search, page 0. */
  table?: { sort?: SortState | null; search?: string; page?: number };
  // Tables draw at resolveTablePresentation(spec, columns, width): `table` and `priority` as the live table does;
  // `cards` as the priority table; `scroll` below 400 px at the columns' total width, which may exceed `width`.
}

// packages/vanilla/src/table-svg-renderer.ts
/** Draws a compiled table as one SVG: chrome, header, the layout's rows, totals, footer and watermark. */
export function renderTableSVG(layout: TableLayout, options: { context: RenderContext }): SVGElement;
// packages/vanilla/src/table-presentation.ts (scaffold: moved out of table-mount.ts applyBreakpointClass, unchanged)
export interface TablePresentation { mode: 'table' | 'cards' | 'priority'; density: TableDensity } // 'condensed' | 'regular' | 'relaxed'
/** The live table's layout mode and density at `width`: cards or priority below 400 px per `mobileLayout`;
 * compact when `columnCount * 96 > width` or `width < 560`; an explicit `spec.density` wins. */
export function resolveTablePresentation(spec: TableSpec, columnCount: number, width: number): TablePresentation;
// packages/vanilla/src/renderers/table-svg-cells.ts: one function per cell type, `(cell, box, ctx) => SVGElement`.
// packages/vanilla/src/table-export.ts
/** SVG text or a PNG of a mounted table in the requested state, at the container's width. */
export function exportTable(input: { spec: TableSpec; width: number; state: TableState | null; options: TableMountOptions },
  format: 'svg' | 'png', exportOptions?: TableExportOptions): Promise<string | Blob>;
// packages/vanilla/src/image-inline.ts
/** Replaces each remote `<image href>` with a data URI; a link that fails becomes the placeholder. Never rejects for a link. */
export function inlineImages(svg: SVGElement, fetchImage?: (url: string) => Promise<Blob>): Promise<void>;
```

Placeholder, live and in SVG: a box the image's size in the theme's neutral surface (`resolveTableSurface`) with a 1 px edge in the gridline color, holding the cell's alt text; never a broken-image icon.

## Phases

### Phase 1: every "Show as", with column alignment and width and the table-wide sort, sticky and totals (MVP)

Scaffold: 1933ea8

Demo: `bun run dev`, open `http://127.0.0.1:6007/`, New chart, "Try a sample", "The details matter" (the stock table), then Visualize, Refine. Open the Sector column: Show as lists Text, Bar (disabled, "Needs numbers"), Heatmap, Change, Sparkline, Image, Flag (disabled with their hints) and Colored category; choose Colored category and the sector cells take palette chips; Undo reads "Undo: show the sector column as colored categories". Open Price: Show as Bar, Alignment Center, Width 120; in Table, Default sort Price, Descending; tick Totals row. `bun run test -- src/core/table/cell-fit` passes.

**Scaffold brief (one agent on the landing branch, one commit).**
1. `git checkout -b deliver/tables main`; commit this plan.
2. Move the "Table columns & reading" section from `TableRefine.tsx` into new `src/steps/visualize/refine/TableSettings.tsx` (`TableSettings({ spec })`) unchanged; `TableRefine` renders it and then the column sections. Move `TableColumn`, `requireTable`, `tableOperation`, `ColumnRef`, `ColumnTarget`, `readColumnTarget`, `findColumnIndex`, `columnHeading` and `columnOperation` from `src/core/operations/refine-table.ts` into new `src/core/operations/table-target.ts`, exported, unchanged. No behavior change: every test passing at b41259a stays green.
3. In `TableColumnSection.tsx`, replace the numeric-only "Cell visualization" field with `<ShowAsField spec={spec} index={index} />` rendered for every column, and add `<ColumnAlignField …/>` and `<ColumnWidthField …/>` after "Column heading". Field order: Column heading, Show as, Alignment, Width, Number format (numeric columns), Mobile priority, Allow sorting, Move column earlier. The three components are stubs that render nothing.
4. Stubs that throw "not implemented", with complete types and JSDoc from Contracts: `src/core/table/column-values.ts`, `src/core/table/cell-fit.ts`. Empty operation arrays: `tableColumnLayoutOperations` in `src/core/operations/table-columns.ts`, `tableSettingsOperations` in `src/core/operations/table-settings.ts`, both added to `AREA_OPERATIONS` in `registry.ts`. Extend `CellVisualization` to the eight ids (typecheck green; `withCellVisualization` keeps today's body until 1/a).
5. `src/test/table-fixtures.ts`: `countriesTable: TableSpec` with eight rows and columns Country (eight names), Code (two-letter codes, one `null`), Logo (eight `data:image/png;base64,…` links, one of them undecodable, for phase 3's check), Trend (number lists of five), Population (numbers), Change (signed numbers), Region (five values), Joined (ISO date strings), Notes (eight different texts); and `countriesProject()` through `newProject`. It is seeded through `renderStudio({ project })` because CSV cannot hold number lists; the stock sample covers the rest through "Try a sample".
6. Failing tests from the cases below: `src/core/table/cell-fit.test.ts`, `src/core/operations/table-show-as.test.ts`, `src/core/operations/table-columns.test.ts`, `src/core/operations/table-settings.test.ts`, `src/steps/visualize/refine/ShowAs.browser.test.tsx`, `src/steps/visualize/refine/TableLayoutSettings.browser.test.tsx`.
7. Lint, typecheck and every existing test green; time the full gate once; record the scaffold SHA and the gate time in the Log.

Test cases:
- Fit (node, `src/core/table/cell-fit.test.ts`): the whole fit record for every `countriesTable` column and every stock sample column, compared in full against the rule table (Country: Text only, Colored category refused for eight values; Code: Text and Flag; Logo: Text and Image; Trend: Text and Sparkline; Population and Change: Text, Bar, Heatmap, Change; Region: Text and Colored category; Joined: Text only; Notes: Text only). Edge cases: an all-blank column fits only Text with "This column is empty." for each other option; lowercase "fr" fits Flag and "FRA" does not; a list with a string in it, and a one-number list, do not fit Sparkline; `logo.png` and `ftp://x` do not fit Image; numeric strings from CSV ("12") fit Bar (the type comes from `fieldType`); a numeric-looking column whose `spec.fields` type is `text` does not fit Bar; a numeric column with three distinct values fits Colored category too; with the default theme exactly 6 values fit Colored category and 7 do not, and a spec whose theme defines 8 categorical colors fits 8 values and refuses 9 with "Colored category needs 8 or fewer different values."; a column of `''` and "Tech" counts two distinct values (the engine gives `''` a chip); a column whose only present values are `''` fits Text and Colored category and nothing else; a column of one-number lists (`[5]`, `[6]`) has `fieldType` number yet fits neither Bar, Heatmap, Change nor Sparkline ("Bar needs a column of numbers."); an out-of-range index throws.
- Writing (node, `src/core/operations/table-show-as.test.ts`): `withCellVisualization` for each of the eight ids writes exactly that feature (`flag: true`; `categoryColors: {}` with `autoAssign: true`) and clears every other feature and `autoAssign`, keeping key, label, format, align, width, priority, sortable and total; `cellVisualization` reads a column with both `delta` and `sparkline` as `sparkline` (the engine's precedence); each new id's label as in Contracts; a kind that does not fit is refused with its reason and leaves the project unchanged; Text is never refused; bad `visualization` input names the field.
- Rewritten, named: `table-map-options.test.ts` "lists the choices in the prototype wording" (the eight RFC labels) and "draws a cell one way at a time" (delta plus sparkline now reads `sparkline`, the engine's order). List both in the commit message.
- Show as (browser, `ShowAs.browser.test.tsx`; stock sample through "Try a sample", countries fixture seeded): the Price column's Show as lists exactly the eight options in order with Sparkline, Image, Flag and Colored category disabled and their hints; choosing Colored category for Sector gives the Technology cell a background color it did not have before (computed style through `getByRole('cell', { name: 'Technology' })`), with Undo described "Show the Sector column as colored categories"; Logo as Image puts one `img` per Logo cell on the first page in place of the link text; Code as Flag shows the flag emoji for "FR" in place of the text; the Recent trend column reads Sparkline as chosen; a seeded column with `bar` over text values shows Bar chosen and the error "Bar needs a column of numbers." under Show as, and choosing Text clears the error.
- Alignment and width (node, `src/core/operations/table-columns.test.ts`): each label in Contracts; `auto` removes `align`; `null` removes `width`; 60 and 800 accepted as `"60px"` and `"800px"`; 59, 801, 12.5 and "120" are input errors naming `width`; an unchanged value records nothing; the duplicate-field and wrong-index refusals that today's column operations give.
- Table settings (node, `src/core/operations/table-settings.test.ts`): each label; `setSort` with a field the table does not show is refused; `column: null` removes `sort`; `sticky: false` and `show: false` remove their keys; each input error names its field.
- Layout settings (browser, `TableLayoutSettings.browser.test.tsx`, stock sample): Alignment Center on Ticker makes the Ticker header and its cells center-aligned (computed `text-align`), and Automatic returns them to left; Width 120 gives the Ticker header a 120 px width, and an empty field returns it to automatic (its width differs from 120); typing 30 shows the error and changes nothing; Default sort Price, Descending makes the first page's Ticker cells the ten highest prices in order (full list), and Data order restores the sample's order (full list); Sticky first column gives the Ticker cells `position: sticky`, cleared when unticked; Totals row adds a row whose first cell is "Total" and whose Price cell is the formatted sum of all twenty prices, removed when unticked (asserted present first); each control leaves its named undo step. "Default sort applies after a header sort": click the canvas Company header's sort button (the reader sort), then set Default sort Price, Descending; the first page's Ticker cells are the ten highest prices in order (full list), not the Company order; then Data order restores the sample's order (full list).

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/core/table/column-values.ts, src/core/table/cell-fit.ts, src/core/operations/refine-table.ts, src/steps/visualize/refine/ShowAsField.tsx, src/steps/visualize/refine/table-map-options.ts, src/steps/visualize/refine/table-map-options.test.ts | contracts, src/core/operations/table-target.ts, plans/design/mocks/ChartType.dc.html | src/core/table/cell-fit.test.ts, src/core/operations/table-show-as.test.ts, src/core/operations/refine-table-map.test.ts, src/core/operations/refine-table-map.regressions.test.ts, src/steps/visualize/refine/ShowAs.browser.test.tsx, src/steps/visualize/refine/TableMapRefine.browser.test.tsx | opus | running | deliver/tables-1a | fit, show-as and table-map unit tests and ShowAs browser tests pass; port 6361 reserved, unused |
| b | M | src/core/operations/table-columns.ts, src/core/operations/table-settings.ts, src/core/operations/table-settings.regressions.test.ts, src/steps/visualize/refine/ColumnAlignField.tsx, src/steps/visualize/refine/ColumnWidthField.tsx, src/steps/visualize/refine/TableSettings.tsx, src/editor/canvas/Preview.tsx | contracts, src/core/operations/table-target.ts, src/steps/visualize/refine/TableColumnSection.tsx | src/core/operations/table-columns.test.ts, src/core/operations/table-settings.test.ts, src/steps/visualize/refine/TableLayoutSettings.browser.test.tsx, src/steps/visualize/refine/TableMapRefine.browser.test.tsx | sonnet | running | deliver/tables-1b | table column and settings unit tests and layout settings browser tests pass; port 6362 reserved, unused |

Order: a and b start from the scaffold and run in parallel; they share no file. 1/a is opus because the fit rules are a contract phases 3 and 4 read and the stale-value case needs judgment in the control; 1/b implements settled operations against settled tests.

#### Lane a brief

- Goal: every "Show as" option the engine draws is reachable from a column's settings, with options the data cannot support disabled and their reason shown.
- Interface: `columnValues(spec, field)` and `cellVisualizationFit(spec, columnIndex)` and `categoryLimit(spec)` (Contracts); `withCellVisualization` and `CELL_VISUALIZATIONS` in `refine-table.ts` extended to eight ids; `tableColumn.setCellVisualization` refuses with the fit's `reason` in place of `requireNumericColumn`; `cellVisualization(column)` and `CELL_VISUALIZATION_OPTIONS` in `table-map-options.ts`; `ShowAsField({ spec, index }: { spec: TableSpec; index: number })`, a `Field` labeled "Show as" holding a `Select` labeled "Show as" whose options are `CELL_VISUALIZATION_OPTIONS` with `isDisabled` and `meta: hint` from the fit, calling `apply({ name: 'tableColumn.setCellVisualization', input: { ref, columnIndex, visualization } })`.
- Behavior: every "Fit", "Writing" and "Show as" case. The Field's `error` is the current option's `reason` when the current option does not fit, else none. `categoryLimit(spec)` is `resolveTheme(spec.theme).colors.categorical.length` with `resolveTheme` from `@opendata-ai/openchart-core` (check its signature against the installed types; if it needs more than the spec's theme, say what you passed). Distinct values compare `String(value)`. Fit reads `spec.data` and `spec.fields`, never the source rows.
- Decisions already made: keep the operation name and its four labels; the RFC's option labels; Colored category writes `categoryColors: {}` with `autoAssign: true`; Text always fits.
- Out of scope: sparkline type and domain, image size, category color pickers, heatmap palettes; the column list and selection (3/a); any change to `TableColumnSection.tsx` (the scaffold placed your component).
- Done when: `bun run test -- src/core/table/cell-fit`, `bun run test -- table-show-as`, `bun run test -- table-map-options`, `bun run test -- refine-table-map`, `bun run test -- src/steps/visualize/refine/ShowAs src/steps/visualize/refine/TableMapRefine`, `bun run typecheck` pass.

#### Lane b brief

- Goal: alignment and width per column, and default sort, sticky first column and totals row for the table, each through an operation.
- Interface: `tableColumnLayoutOperations` (`tableColumn.setAlign { align }`, `tableColumn.setWidth { width }`) and `tableSettingsOperations` (`table.setSort { column, direction }`, `table.setStickyFirstColumn { sticky }`, `table.setTotalRow { show }`), built with `columnOperation` and `tableOperation` from `table-target.ts`. `ColumnAlignField({ spec, index })`: `Segmented` labeled "Alignment" with Automatic, Left, Center, Right (value `auto` when `align` is absent). `ColumnWidthField({ spec, index })`: `NumberField` labeled "Width" with unit `px`, 60 to 800, empty for automatic, help "Leave empty for automatic." `TableSettings({ spec })` keeps today's three controls and adds, in order: `Select` "Default sort" ("Data order", then each shown column by heading), `Segmented` "Sort direction" (Ascending, Descending; rendered only when a column is chosen), `Checkbox` "Sticky first column", `Checkbox` "Totals row".
- Behavior: every "Alignment and width", "Table settings" and "Layout settings" case. Width writes `"<n>px"`; reading a stored `"120px"` shows 120, and a stored percent or other CSS value shows empty with the help "Set as <value>." so it is not lost silently. Choosing a sort column keeps the current direction, starting at Descending. In `src/editor/canvas/Preview.tsx`, keep the last `spec.sort` applied to a mounted table; after `update`, when the new `spec.sort` differs from it (compare column and direction), call `instance.setState({ sort: spec.sort ?? null })` so a reader's header sort in the preview never hides the default sort. Touch nothing else in Preview.
- Decisions already made: false and automatic values remove their keys; px only; the sort list offers shown columns only.
- Out of scope: the per-column `total` opt-out, the totals label, density, striping; the phone layout hint (3/b); anything in `TableColumnSection.tsx`.
- Done when: `bun run test -- table-columns`, `bun run test -- table-settings`, `bun run test -- src/steps/visualize/refine/TableLayoutSettings src/steps/visualize/refine/TableMapRefine`, `bun run typecheck` pass.

### Phase 2: table selection, table SVG and PNG, and date formats in OpenChart (cross-repo)

Repo: `/Users/riley/Projects/openchart`. Nothing in this phase edits OpenStudio. Landing branch there: `deliver/tables`, cut from OpenChart main (a9d5b604, 9.2.3); lane branches `deliver/tables-2a`, `-2b`, `-2c`; tag `tables-phase-2` in the OpenChart repo.
Gate (OpenChart, from `.github/workflows/ci.yml`): `bun run build && bun run lint && bun run check:boundaries && bun run check:library-bundle && bun run check:tree-shaking && bun run typecheck && bun run check:generated && bun run test:static && bun run test && bun run test:scripts && bunx playwright test --project=invariants --project=invariants-chromium-mobile --project=invariants-chromium-mobile-narrow --project=a11y` (not timed; run once on the scaffold and record it). Filtered tests: `bun run test -- <path>`; built static entry: `bun run build && bun run test:static`; one invariant: `bunx playwright test e2e/invariants/<spec> --project=invariants`. Typecheck: `bun run build && bun run typecheck` (packages type-check against each other's `dist`).
Worktree setup (OpenChart lanes): `bun install --frozen-lockfile && bun run build`. Symlinking the main checkout's `node_modules` is wrong here: its workspace links (`node_modules/@opendata-ai/openchart-core -> ../../packages/core`) and the per-package `packages/*/node_modules` links would resolve to the main checkout's packages, not the worktree's.
check-lane runs from the OpenChart worktree: `cd <openchart worktree> && python3 <plan_graph> check-lane /Users/riley/Projects/openstudio/.claude/worktrees/tables-d20063/plans/sprint-tables.md 2/<lane> <phase 2 scaffold sha>`.
Release (inline, after `tables-phase-2` and the user's go-ahead; it pushes and publishes): merge OpenChart `deliver/tables` into OpenChart main; write the 9.3.0 section of the root `CHANGELOG.md`, `docs/reference/vanilla.md` (select mode, `export('svg' | 'png')`, `TableExportOptions`), `docs/reference/table-spec.md` (date formats, image placeholder) and the `docs/codebase-map.md` table row; `bun run test:scripts`; `node scripts/release.mjs minor --dry-run`, then `node scripts/release.mjs minor`; wait until `npm view @opendata-ai/openchart-vanilla@9.3.0 version` prints 9.3.0. Record the release commit in the Log.
Demo: in OpenChart, `bun run dev` and open the new "Testing / Fixtures / Table export" story: the header labels select a column with an outline and the sort buttons still sort; the story's Export PNG button downloads the first page as an image with its sparklines, chips and a placeholder for the broken logo; the Joined column reads "Mar 2024".
Scaffold: f6fc184c
Depends on: phase 1

**Scaffold brief (one agent on OpenChart `deliver/tables`, one commit).** Move the density and mode rules out of `applyBreakpointClass` in `table-mount.ts` into `resolveTablePresentation` in new `packages/vanilla/src/table-presentation.ts`, unchanged, and call it from there (every existing table test stays green). Add the contracts above: the `column` `ElementRef` member and `elementRef.column`; `TableInteractionMode`, the new `TableMountOptions` fields, `TableUpdateOptions`, `TableExportOptions` and the `TableInstance` overloads, with `table-mount.ts`'s `export` delegating `svg` and `png` to `exportTable` and `update` accepting the options argument (ignored until 2/b); `StaticSpec` with `TableSpec`, and `renderStaticParts` dispatching a table to `renderTableSVG`; stubs that throw "not implemented" for `table-svg-renderer.ts`, `renderers/table-svg-cells.ts`, `table-export.ts`, `image-inline.ts`; an empty `packages/core/src/styles/table-select.css` imported from `styles/index.css`; the new exports in `packages/vanilla/src/index.ts` and `static.ts`; the story file `examples/src/testing/fixtures-table-export.stories.tsx` with a fixture table using every cell type, a broken image link, ISO dates with a `%b %Y` format, 25 rows at page size 10, and an Export PNG button. Fix every exhaustive `ElementRef` switch the typecheck flags (return the existing "no target" value for `column`). Run `bun run generate` if `check:generated` fails. Failing tests from the cases below. Run the gate once; record the scaffold SHA and gate time in the Log.

Test cases:
- Static table (2/a, `packages/vanilla/src/__tests__/static-table.test.ts` and `static-table.node.test.ts`): `renderStaticSVG(table)` renders without a DOM; one header text per column label; exactly the first page's ten rows of 25, in the spec's sort; no search box and no pagination controls; title, subtitle, source and watermark per `watermark`; a totals row when `totalRow` is on; striped rows and the three densities' row heights (40, 48, 56); column x edges and widths equal `compileTable`'s at width 640 (table mode, regular density row heights); at 480 the compact row heights `resolveTablePresentation` picks; at 360 with `mobileLayout: 'priority'` only the priority 1 columns; at 360 with `mobileLayout: 'cards'` the same priority table; at 360 with `mobileLayout: 'scroll'` an SVG as wide as the columns' total width; an explicit `density` wins at every width; text anchored start, middle or end per resolved `align`; bar rect width equals `barWidth` of the cell's inner width, with `barOffset` for negatives; heatmap and category fills equal the cell's computed style; sparkline line points and bar or column rects from `sparklineData`; a delta chip with its signed text and tone color; an `<image>` with the cell's size and href; a flag emoji; `options.table` sort, search and page honored; `darkMode: 'force'`; two identical calls give identical strings; `idPrefix` scoping as other static renders; the old `does not render "table"` error is gone and other unsupported types still throw. Built entry (`static.dist.test.ts`, extended): the same fixture renders from `dist/static.js`.
- Table export (2/a, `table-export.test.ts`, happy-dom): `export('svg')` equals the static render of the instance's current state at its container width; after a reader sorts and pages, `state: 'current'` shows that and `state: 'initial'` shows the spec's sort and page 0; `inlineImages` replaces each remote href with a data URI from the injected fetch, turns a rejected fetch into the placeholder, and resolves; `export('csv')` is unchanged. Chromium (`e2e/invariants/table-static-parity.spec.ts` on the new story): SVG column edges and row tops match the live table's `th` and `tr` boxes within 1 px at 680 (table, regular), 480 (table, compact) and 360 (priority mode, the story's `mobileLayout`), and the selection of mode and density is the same function in both; `export('png')` gives a PNG of the container's width times 2 with more than two distinct colors and the embedded font family in the rasterized SVG.
- Select mode (2/b, `table-select.test.ts`): with `interaction: 'select'` each header label is a button named by the column label with `aria-pressed="false"`; clicking it calls `onSelect({ type: 'column', key, index, path: '/columns/<index>' })` and marks that header pressed and its cells `data-selected`; clicking the header's sort button sorts and does not call `onSelect`; Escape calls `onDeselect` and clears the mark; `selectedElement` at mount and through `update(spec, { selectedElement })` marks the column, and `null` clears it; two columns with the same key are told apart by index; an update that removes the selected column clears the mark without calling `onDeselect`; Tab reaches the header buttons and Enter or Space selects; below 400 px (cards) there is no header and nothing breaks; after a reader sorts by a header, `update(spec)` with a changed `spec.sort` draws the new spec sort, and `update(spec)` with the same `spec.sort` keeps the reader's sort (both in read and select mode); with no `interaction` the header markup equals today's (regression on `table-mount.test.ts`). Selection is drawn from theme tokens in `table-select.css` (an outline on the header and a light fill on the column's cells, both in the selection color the host passes as a mount option and falling back to the theme's text color; the editor passes its accent so table and chart selection look the same, per `DESIGN.md` rule 1), with no inline style.
- Date formats (2/c, `packages/engine/src/tables/__tests__/format-cells.test.ts`, extended): a column with `type: 'temporal'` and `format: '%b %Y'` formats a `Date` and the ISO strings `'2024-03-15'` and `'2024-03-15T10:00:00Z'` as "Mar 2024", and `format: '%b %-d, %Y'` formats `'2024-03-15'` as "Mar 15, 2024"; the same cases pass with `TZ=America/Los_Angeles` and `TZ=Asia/Tokyo` (UTC formatting; a local formatter would print "Mar 14, 2024" in Los Angeles); a column of ISO strings with a `%` format and no `type` keeps today's output (it resolves nominal), so no existing table changes; an unparseable date string prints as typed; a format with no `%` directive on a temporal column falls back to automatic; numeric formats are unchanged; the search index matches the formatted text.
- Image placeholder (2/c, `packages/vanilla/src/__tests__/table-image-cell.test.ts`): an image that fires `error` is replaced by the placeholder (same width and height, the alt text visible, no `img` left); a loaded image stays; the placeholder styles live in `table.css` from theme tokens.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | packages/vanilla/src/table-svg-renderer.ts, packages/vanilla/src/renderers/table-svg-cells.ts, packages/vanilla/src/table-export.ts, packages/vanilla/src/image-inline.ts, packages/vanilla/src/static-render.ts, packages/vanilla/src/__tests__/static-table.test.ts, packages/vanilla/src/__tests__/static-table.node.test.ts, packages/vanilla/src/__tests__/table-export.test.ts, packages/vanilla/src/__tests__/static.dist.test.ts, e2e/invariants/table-static-parity.spec.ts | contracts, packages/vanilla/src/barlist-renderer.ts, packages/vanilla/src/renderers/table-cells.ts | packages/vanilla/src/__tests__/static.test.ts, packages/vanilla/src/__tests__/static-parity.test.ts | opus | pending | | static-table, table-export and static tests pass; `bun run build && bun run test:static`; table-static-parity invariant passes |
| b | M | packages/vanilla/src/table-mount.ts, packages/vanilla/src/table-renderer.ts, packages/vanilla/src/table-keyboard.ts, packages/core/src/styles/table-select.css, packages/vanilla/src/__tests__/table-select.test.ts | contracts, packages/vanilla/src/chart-editing.ts | packages/vanilla/src/__tests__/table-mount.test.ts, packages/vanilla/src/__tests__/table-keyboard.test.ts, packages/vanilla/src/__tests__/table-design.test.ts | opus | pending | | table-select, table-mount, table-keyboard and table-design tests pass |
| c | S | packages/engine/src/tables/format-cells.ts, packages/engine/src/tables/__tests__/format-cells.test.ts, packages/vanilla/src/renderers/table-cells.ts, packages/core/src/styles/table.css, packages/vanilla/src/__tests__/table-image-cell.test.ts | contracts, packages/engine/src/tables/compile-table.ts | packages/engine/src/tables/__tests__/compile-table.test.ts | sonnet | pending | | format-cells, table-image-cell and compile-table tests pass |

Order: all three start from the scaffold. 2/a is the longest; it is not split because the SVG renderer and the export are one capability tested through one layout, and a split would leave the export lane testing a stub. 2/c is small and stands alone because its two fixes touch neither 2/a's nor 2/b's files.

#### Lane a brief

- Goal: a table renders as standalone SVG with no browser, and a mounted table exports as SVG or PNG of the reader's current or initial view, images included.
- Interface: `renderTableSVG`, the `renderers/table-svg-cells.ts` functions, `exportTable`, `inlineImages`, the `StaticSpec` and `StaticRenderOptions.table` additions (Contracts). Compile with `compileTable(spec, { width, sort, search, page, pageSize, theme, darkMode, watermark, measureText })`; draw from `TableLayout` only.
- Behavior: every "Static table" and "Table export" case. Chrome and footer reuse the chart chrome and attribution renderers; cells reuse each live cell's geometry rules (read `renderers/table-cells.ts`, do not edit it); styles are inlined as other static renders do (`inlineStaticStyles`). In the browser, `exportTable` renders with the DOM element factory, inlines images, calls `embedFonts`, then `exportSVG` or `exportPNG` with the given `dpi`. Image fetches use `fetch(url, { mode: 'cors' })` with a 5 s timeout; any failure draws the placeholder.
- Decisions already made: SVG drawing, not `foreignObject`; static output is first-page by default; no search or pagination controls in images; images placeholdered, never thrown.
- Out of scope: GIF for tables; "all rows" export; React, Vue and Svelte wrappers; browser-free PNG (RFC 21's separate item).
- Done when: `bun run test -- packages/vanilla/src/__tests__/static-table packages/vanilla/src/__tests__/table-export packages/vanilla/src/__tests__/static`, `bun run build && bun run test:static`, `bunx playwright test e2e/invariants/table-static-parity.spec.ts --project=invariants`, `bun run typecheck`, `bun run lint` pass, and check-lane is clean.

#### Lane b brief

- Goal: a table can run in select mode, where a header's label selects its column for the host and the engine draws the selection, while reader sorting keeps working.
- Interface: `TableMountOptions.interaction`, `onSelect`, `onDeselect`, `selectedElement`; `TableInstance.update(spec, { selectedElement })` (Contracts); the `column` `ElementRef`.
- Behavior: every "Select mode" case. In select mode, `renderThead` wraps the label in a `button` (`oc-table-col-select`, `aria-pressed`) and keeps the sort button beside it; the mount keeps the selected `{ key, index }` across re-renders (sort, search, page, resize) and drops it when the column is gone. Escape deselects only while focus is inside the table. `update()` compares the incoming `spec.sort` with the previous spec's and, when it changed, drops the reader's sort (`sortTouched = false`, internal sort cleared; a controlled caller gets `onStateChange` with the new sort).
- Decisions already made: follow `chart-editing.ts`'s select vocabulary; `read` stays the default and its markup is unchanged.
- Out of scope: row or cell selection; editing gestures on tables; wrappers.
- Done when: `bun run test -- packages/vanilla/src/__tests__/table-select packages/vanilla/src/__tests__/table-mount packages/vanilla/src/__tests__/table-keyboard packages/vanilla/src/__tests__/table-design`, `bun run typecheck`, `bun run lint` pass, and check-lane is clean.

#### Lane c brief

- Goal: date columns honor their documented `format`, and a failed image shows the placeholder instead of a broken image.
- Interface: `formatCell(value, column)` and the search formatter in `format-cells.ts`; `renderImageCell(cell)` in `renderers/table-cells.ts`.
- Behavior: every "Date formats" and "Image placeholder" case. A value formats with the column's `format` when the column's explicit `type` is `temporal`, the format contains a `%` directive, and the value is a `Date` or parses as ISO 8601 (a date-only string is UTC midnight); formatting uses d3-time-format's `utcFormat`. Columns without an explicit `type` keep today's path, since `inferColumnType` stays private and unchanged. The image placeholder swaps in on the `img` element's `error` event.
- Out of scope: locale-aware month names (RFC 21's locale item); number formats.
- Done when: `bun run test -- packages/engine/src/tables/__tests__/format-cells packages/engine/src/tables/__tests__/compile-table packages/vanilla/src/__tests__/table-image-cell`, `TZ=America/Los_Angeles bun run test -- packages/engine/src/tables/__tests__/format-cells`, `bun run typecheck`, `bun run lint` pass, and check-lane is clean.

### Phase 3: the column list, settings from the list, and the table checks

Demo: in Refine for the stock table, the Columns list shows each column with a "Show" checkbox; drag Price above Company and the canvas header order follows ("Undo: move the price column to position 2"); untick Sector and it leaves the table and drops to the bottom of the list; press Price and its settings open above the list, marked as the selected row. Set Phone layout to Horizontal scroll at the Phone preview: "This table is wider than a phone. Priority columns + details keeps it readable." In Publish with the countries table showing Logo as Image: "1 of 8 images in the Logo column did not load. Fix the links in Data."
Depends on: phase 1
Also waits for data-grid phase 1 (`ColumnMeta`, RFC 04) on main: the phase 3 scaffold starts only after `deliver/data-grid` has merged to main, and begins by merging main into `deliver/tables`. Phase 3 is never cut from or merged with the grid branch directly.

**Scaffold brief.** Add `tableColumn` and `tableColumnSelected` to `src/editor/state/state.ts` (reducer: set it; reset to null in `chartOpened`, `imported`, `sampleChosen`) with reducer cases in `src/editor/state/state.test.ts`. Restructure `TableRefine.tsx` as wiring: `<TableSettings spec/>`, then the selected column's `<TableColumnSection spec index/>` when `selectedColumnIndex` is not null, then `<TableColumnList spec/>`; today's one-section-per-column rendering moves into the `TableColumnList` stub so the app keeps working (no behavior change yet). Stubs: `src/core/table/columns.ts`, `src/core/table/phone-fit.ts`, `src/editor/state/table-column-selection.ts` (its `selectedColumnIndex` stub returns null rather than throwing, so Refine keeps working for 3/b's tests until 3/a merges), `src/ui/ReorderList.tsx` (exported from `src/ui/index.ts`), `src/steps/publish/image-links.ts`, `src/steps/publish/useImageLinkCheck.ts`; `tableColumnOrderOperations` as an empty array in `src/core/operations/table-column-order.ts`, registered. Add the "Reorder list" row to DESIGN.md's component table (rows are hairline-separated `option-row`s with a drag handle icon `dots-six-vertical`; the dragged row takes the `panel` fill; the drop target is a 2px `accent` rule) and the icon to `Icon.tsx`'s set. Failing tests from the cases below. Typecheck on the scaffold commit before dispatch.

Test cases:
- Columns (node, `src/core/table/columns.test.ts`): `tableFields(spec)` lists shown columns in order, then hidden data fields in data order; `moveColumn` to every index, including first and last, keeps the other columns' order; showing a never-configured field appends the `composeTable` defaults; hiding removes exactly that column from the spec (the second of two Rate columns by index) and keeps its config in `project.columns`; hiding then showing Recent trend restores its heading and sparkline config exactly.
- Order operations (node, `src/core/operations/table-column-order.test.ts`): each label; each refusal in Contracts; a move to the same index records nothing; `to` out of range is an input error.
- List (browser, `TableColumnList.browser.test.tsx`, stock sample): the list's rows are exactly the six columns in order with "Show <heading>" checked; pointer drag of Price above Company gives the canvas column headers Ticker, Price, Company, YTD change (%), Sector, Recent trend (full list) and the undo description "Move the Price column to position 2"; the same move by keyboard drag (focus the Price row's handle, Enter, ArrowUp, Enter) gives the same order; unticking Sector removes its header (asserted present first), lists Sector last and unchecked, undo "Hide the Sector column"; ticking it again appends it last; hiding the only column of a one-column table shows "A table needs at least one column."; with Default sort Price, hiding Price shows "The table is sorted by Price. Choose another default sort first." and Price stays.
- Selection (browser, same file): pressing Price's row opens a section titled "Price" with meta "Column" above the list and marks the row current; pressing Ticker switches; "Close column settings" closes it; after dragging the selected Price column to position 1 its settings stay open on Price and its row is current, and after dragging Ticker past the selected Price the settings still show Price; Undo of that move keeps Price open; hiding the selected column closes its settings, and hiding a column before the selected one keeps the selected one open; with two Rate columns, selecting the second and renaming changes only the second header, and after dragging the second Rate column above the first, renaming changes the dragged one only (the first heading is unchanged).
- Rewritten, named (3/a owns them): `TableMapRefine.browser.test.tsx` "Move column earlier moves Price ahead of Company" becomes the drag case above; `table-map-operations.browser.test.tsx` "moving Rate before Year leaves a named undo step", "renaming a second column for Rate leaves the first heading alone" and "an open column keeps its controls open when moved ahead of a column for the same field" open columns through the list and move by drag. Each keeps its old assertions, including both Rate headings after the rename and the open controls staying on the same Rate column after the move, which the old test guaranteed by keying sections by column object (`TableRefine.tsx:46-62`) and the new one guarantees through `selectionAfterMove`.
- ReorderList (browser, `src/ui/ReorderList.browser.test.tsx`): pointer and keyboard reorder call `onReorder(from, to)` once; a row marked not draggable cannot move and nothing can drop below it; the list has the accessible name given.
- Phone fit (node, `phone-fit.test.ts`): `overflowsPhone(spec)` is true for the six-column stock table in `scroll` at 320; false for it in `priority` and `cards`; false for a two-column table of short words in `scroll`; true for a two-column table in `scroll` whose Notes column holds one 60-character link (near miss: `compileTable`'s widths for it sum to exactly 320, so a check on compiled widths alone passes it); true when explicit widths push two columns past 320. Browser (`TableSettings.browser.test.tsx`): the hint appears under Phone layout for Horizontal scroll and disappears for Priority columns + details (asserted present first).
- Image check (node, `image-links.test.ts`): links are collected per column shown as Image, distinct, at most 200; with an injected loader the messages read "1 of 8 images in the Logo column did not load. Fix the links in Data." for a link that fails both the CORS fetch and the image load, and "2 of 8 images in the Logo column will be placeholders in the PNG export, because their site does not allow it. The published table still shows them." for links that fail only the CORS fetch; a column with both kinds gets both messages; columns not shown as Image are ignored. Browser (`src/steps/publish/image-check.browser.test.tsx`, countries fixture with Logo as Image, whose one undecodable `data:` link fails both ways): the not-loaded check appears in Publish's checks; with only valid links neither check appears; with no image column neither does.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | src/core/table/columns.ts, src/core/operations/table-column-order.ts, src/editor/state/table-column-selection.ts, src/ui/ReorderList.tsx, src/specimen/InputSpecimens.tsx, src/steps/visualize/refine/TableRefine.tsx, src/steps/visualize/refine/TableColumnList.tsx, src/steps/visualize/refine/TableColumnSection.tsx, src/steps/visualize/refine/TableColumnList.browser.test.tsx, src/steps/visualize/refine/TableMapRefine.browser.test.tsx, src/steps/visualize/refine/table-map-operations.browser.test.tsx, src/ui/ReorderList.browser.test.tsx | contracts, src/ui/Select.tsx | src/core/table/columns.test.ts, src/core/operations/table-column-order.test.ts, src/editor/state/state.test.ts, e2e/specimen.spec.ts | opus | pending | | columns, order and editor/state/state unit tests, list, ReorderList and table Refine browser tests pass; specimen.spec on port 6363 |
| b | M | src/core/table/phone-fit.ts, src/steps/visualize/refine/TableSettings.tsx, src/steps/publish/image-links.ts, src/steps/publish/useImageLinkCheck.ts, src/steps/publish/ChecksSection.tsx, src/steps/visualize/refine/TableSettings.browser.test.tsx, src/steps/publish/image-check.browser.test.tsx | contracts, src/steps/publish/checks.ts | src/core/table/phone-fit.test.ts, src/steps/publish/image-links.test.ts, src/steps/publish/publish.browser.test.tsx | sonnet | pending | | phone-fit and image-links unit tests, settings and image-check browser tests pass; port 6364 reserved, unused |

Order: a and b start from the scaffold. 3/b holds two small warnings (phone width and image links) in separate files; splitting it would put an S lane beside 3/a's L, past the about-twice size rule, so they stay one lane.

#### Lane a brief

- Goal: a column list that reorders by drag and shows or hides columns, and one settings panel for the column picked from it.
- Interface: `tableFields`, `moveColumn`, `withColumnShown`, `withColumnHidden` in `core/table/columns.ts`; `tableColumnOrderOperations` (Contracts); `selectedColumnIndex`, `selectionAfterMove`, `selectionAfterHide` (Contracts): after `apply` of `tableColumn.move` or `tableColumn.hide` returns ok, `TableColumnList` dispatches `tableColumnSelected` with the helper's result; undo and redo dispatch nothing, and `selectedColumnIndex` resolves the selection against the restored spec; `ReorderList<T>({ label, items, getKey, isDraggable?, onReorder(from, to), children(item) })` on React Aria `GridList` with `useDragAndDrop`; `TableColumnList({ spec })`; `TableColumnSection` becomes the selected column's panel (`Section` open, title the heading, meta "Column", a ghost icon button "Close column settings" with the `close` icon) and loses "Move column earlier".
- Behavior: every "Columns", "Order operations", "List", "Selection" and "ReorderList" case. Rows: drag handle, `Checkbox` "Show <heading>", the heading as a button that dispatches `tableColumnSelected`, and the current "Show as" label as muted meta. Hidden rows are not draggable and sit after the shown ones. Add the ReorderList to the specimen in every state.
- Decisions already made: hiding keeps settings in `project.columns` (open decision 2), so 3/a starts after data-grid phase 1 lands `ColumnMeta`; the button goes; selection lives in editor state; `moveEarlier` stays registered.
- Out of scope: canvas header selection (4/a); date formats (4/c); TableSettings (3/b).
- Done when: `bun run test -- src/core/table/columns`, `bun run test -- table-column-order`, `bun run test -- editor/state/state`, `bun run test -- src/steps/visualize/refine src/ui/ReorderList`, `bun run typecheck`, `STUDIO_TEST_PORT=6363 bunx playwright test e2e/specimen.spec.ts --project=studio-desktop --project=studio-phone` pass.

#### Lane b brief

- Goal: the two table warnings: a phone-width hint under Phone layout, and a Publish check for image links that do not load.
- Interface: `overflowsPhone(spec: TableSpec, width = PHONE_PREVIEW_WIDTH): boolean`, true only when `mobileLayout` is `scroll` and the columns' minimum widths sum past `width`. `compileTable` alone cannot see overflow, because it scales column widths to fit (`compile-table.ts:212-255`), so the minimum per column is: for sparkline, image, flag and explicit-width columns, the width `compileTable` resolves at `width`; for every other column, the larger of `MIN_COLUMN_WIDTH` (60) and the widest unbreakable word among its heading and its first-page formatted cells (from the compiled `TableLayout`), measured with `estimateTextWidth` from `@opendata-ai/openchart-core` at the table's body font size, plus the cell's horizontal padding at compact density (the engine always condenses below 560 px unless `spec.density` is set; read the padding from the engine source and name the constant you used). `PHONE_PREVIEW_WIDTH = 320`, documented as the toolbar's Phone preset. `imageLinks(spec): { column: string; heading: string; links: string[] }[]`, `imageCheckMessages(results): string[]`; `useImageLinkCheck(spec, load = loadForExport)` returning the checks, where `loadForExport(url)` resolves `'ok'` when `fetch(url, { mode: 'cors' })` succeeds within 5 s, else `'blocked'` when the link loads as an `<img>` within 5 s, else `'failed'`. `ChecksSection` lists the checks after the engine's, in the same row shape, with severity warning.
- Behavior: every "Phone fit" and "Image check" case. The check reruns when the spec's image links change, not on every render.
- Out of scope: changing the top bar's checks count; fixing links from Publish.
- Done when: `bun run test -- phone-fit`, `bun run test -- image-links`, `bun run test -- src/steps/visualize/refine/TableSettings src/steps/publish`, `bun run typecheck` pass.

### Phase 4: OpenChart 9.3.0, header click to select, PNG export and date formats

Demo: Visualize, Refine, Desktop preview: click the "Revenue" header label on the canvas and its settings open, the list row and the header both marked; click the header's sort button and the rows sort while the selection stays. From Annotate, a header click switches to Refine. Publish: Export format offers PNG and CSV; Export downloads `openchart.png` of the first page at the preview width. The Joined column offers a date format; "Mar 2024" shows on the canvas.
Depends on: phase 2, phase 3

**Scaffold brief.** `bun add --exact @opendata-ai/openchart-core@9.3.0 @opendata-ai/openchart-engine@9.3.0 @opendata-ai/openchart-vanilla@9.3.0` in the landing checkout (lane symlinks see it), then the full gate with no other change; fix any regression in this commit and list it in the Log, or stop for the user. If typecheck flags `refFromElement` for the new `column` member, return null there (4/a implements it). Then move the body of `Preview`'s imperative `export` into `src/editor/canvas/preview-export.ts` (`exportPreview(kind, instance, spec, format)`) unchanged. Stubs: `src/steps/visualize/refine/date-formats.ts`, `DateFormatSelect.tsx` (rendered by `TableColumnSection` for date columns). Failing tests from the cases below, and `e2e/table-export.spec.ts` with helpers in `e2e/support/table-export.ts`.

Test cases:
- Header select (browser, `src/editor/table-header-select.browser.test.tsx`, stock sample at the Desktop preview): pressing the canvas header button "Price" opens the Price settings and marks the Price list row current and the header pressed; pressing the Ticker row in the list marks the Ticker header pressed and Price not; the Price header's sort button sorts the first page by price (full Ticker list) and the settings stay on Price; from the Annotate tab a header press switches to Refine with Price open; in Publish the header has no select button (near miss: the sort button is there). `chart-ref.test.ts`: `refFromElement({ type: 'column', key: 'price', index: 2 }, stockSpec)` gives `column:price` (keys are data fields; the heading is "Price").
- Export (browser, `src/steps/publish/table-export.browser.test.tsx`): for a table, Export format is exactly PNG and CSV with PNG chosen; CSV still downloads the shipped rows; a chart still offers SVG, PNG and CSV. e2e `table-export.spec.ts`, boundary: a real file download decoded in the page: at the Phone and Desktop previews the downloaded PNG is the preview width times 2 wide, more than two distinct colors, and shorter than the same table exported with Rows per page All rows (near miss for "first page"); the notice reads "Your PNG export is ready."
- Date formats (node, `src/core/operations/table-date-format.test.ts`; browser, `DateFormat.browser.test.tsx` with the countries fixture): the Joined column offers Automatic, "2024-03-15" (`%Y-%m-%d`), "Mar 15, 2024" (`%b %-d, %Y`), "Mar 2024" (`%b %Y`), "2024" (`%Y`); choosing "Mar 2024" writes `format: '%b %Y'` and `type: 'temporal'` and makes the first Joined cell read "Mar 2024" with undo "Set the Joined column format to “%b %Y”"; Automatic removes both keys and the cell reads as before (asserted changed first); the node case runs again under `TZ=America/Los_Angeles` and the operation's output is identical; number columns keep Number format and show no date format; text columns show neither; the input errors in Contracts.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/editor/canvas/Preview.tsx, src/editor/Canvas.tsx, src/core/chart-ref.ts, src/editor/table-header-select.browser.test.tsx | contracts, src/editor/state/table-column-selection.ts | src/core/chart-ref.test.ts, src/editor/canvas.browser.test.tsx | opus | pending | | header-select browser tests and chart-ref and canvas tests pass; studio.spec table pins case on port 6365 |
| b | M | src/editor/canvas/preview-export.ts, src/steps/publish/export-formats.ts, src/editor/state/selectors.ts, src/steps/publish/table-export.browser.test.tsx, e2e/table-export.spec.ts, e2e/support/table-export.ts, docs/authoring.md, docs/testing.md | contracts, src/editor/commands/downloads.ts | src/steps/publish/publish.browser.test.tsx, src/editor/state/selectors.test.ts | sonnet | pending | | table-export browser test and selectors tests pass; table-export.spec on port 6366 (desktop and phone) |
| c | S | src/core/operations/refine-table.ts, src/steps/visualize/refine/date-formats.ts, src/steps/visualize/refine/DateFormatSelect.tsx, src/steps/visualize/refine/TableColumnSection.tsx, src/core/operations/table-date-format.test.ts, src/steps/visualize/refine/DateFormat.browser.test.tsx | contracts, src/steps/visualize/refine/number-formats.ts | src/core/operations/refine-table-map.test.ts, src/core/operations/refine-table-map.regressions.test.ts | sonnet | pending | | date format unit and browser tests pass; port 6367 reserved, unused |

#### Lane a brief

- Goal: clicking a column's header label on the canvas opens that column's settings, through the engine's select mode.
- Interface: `Preview` gains `selectColumns?: boolean`, `selectedColumn?: { field: string; index: number } | null` and `onColumnSelect?(selection | null)`; a table mounts with `interaction: 'select'`, `onSelect`, `onDeselect` and `selectedElement` when `selectColumns` is true, and later selections go through `update(spec, { selectedElement })` without a remount (add `selectColumns` to the mount effect's dependencies only). `Canvas` passes `selectColumns` on the Visualize step, the resolved selection from `state.tableColumn`, and dispatches `tableColumnSelected` plus the route change to Refine. `refFromElement` maps `column`.
- Behavior: every "Header select" case. At the Phone preview the stock table shows the priority layout, so only priority 1 columns have header buttons; a Cards table has no header; selection still works from the list.
- Out of scope: selecting chart elements (RFC 02); any listener on OpenChart's markup.
- Done when: `bun run test -- table-header-select`, `bun run test -- chart-ref`, `bun run test -- src/editor/canvas`, `bun run typecheck`, `STUDIO_TEST_PORT=6365 bunx playwright test e2e/studio.spec.ts --project=studio-desktop -g "table pins"` pass.

#### Lane b brief

- Goal: Publish exports a table as PNG.
- Interface: `exportPreview` calls `(instance as TableInstance).export('png', { state: 'initial' })` for a table PNG; `exportFormatOptions(isTable)` gives PNG and CSV for a table; `selectExportFormat` gives the chosen format for a table when it is `png` or `csv`, else `png`.
- Behavior: every "Export" case. docs/authoring.md: replace "Tables export CSV, not images." with what the PNG holds; docs/testing.md: add `table-export.spec.ts` to the keep list with its boundary (a real download).
- Out of scope: SVG, JPG or PDF for tables; size and scale controls (RFC 11).
- Done when: `bun run test -- src/steps/publish`, `bun run test -- state/selectors`, `bun run typecheck`, `STUDIO_TEST_PORT=6366 bunx playwright test e2e/table-export.spec.ts --project=studio-desktop --project=studio-phone` pass.

#### Lane c brief

- Goal: date columns get a date format, through `tableColumn.setFormat`.
- Interface: `DATE_FORMAT_PRESETS` and helpers in `date-formats.ts` (the shape of `number-formats.ts`); `DateFormatSelect({ value, onChange })`; `tableColumn.setFormat` accepts a date format on a date column (`fieldType` is `date`), writing `type: 'temporal'` with it (Automatic removes both), and refuses a number format there.
- Behavior: every "Date formats" case; `TableColumnSection` shows "Date format" for date columns in place of "Number format".
- Out of scope: custom date format entry; locale.
- Done when: `bun run test -- table-date-format`, `bun run test -- refine-table-map`, `bun run test -- src/steps/visualize/refine/DateFormat`, `TZ=America/Los_Angeles bun run test -- table-date-format`, `bun run typecheck` pass.

## Log

- 2026-11-28: plan written against main at 535292a and OpenChart main at 6bfe0747 (9.2.2 plus four unreleased commits). Not critiqued yet; no scaffold. Open decisions 1 to 8 carry their defaults until the user answers.
- 2026-11-29: critique applied before any scaffold. Date columns write `type: 'temporal'` and format in UTC (2/c, 4/c); the static renderer shares `resolveTablePresentation` with the live table and parity is narrowed to table and priority modes, with cards exporting as the priority table (open decision 9); selection keeps its index authoritative and follows moves through `selectionAfterMove`; Preview resets the reader sort when `spec.sort` changes and 2/b fixes `update()`; `overflowsPhone` measures minimum content widths; the image check uses the export's CORS fetch and reports blocked links separately; Colored category's limit comes from the theme, counts `''`, and Bar refuses number lists; re-shown columns take the field label or key, refs use keys, and appended columns get priority 2 as `composeTable` gives columns after the first two. 3/b was not split (size rule).
- 2026-11-29: Sibling-lane check: phase 3 scaffold now says the `selectedColumnIndex` stub returns null instead of throwing, so Refine keeps working for 3/b's tests until 3/a merges.
- 2026-11-29: open decisions settled under the user's direction to take conventional defaults. All defaults stand except 2: hiding a column keeps its settings in `project.columns[key].tableColumn`, so 3/a waits for data-grid phase 1's `ColumnMeta`.
- 2026-11-29: delivery started. Landing branch cut from main at b41259a (not 535292a). Paths and line references re-checked against main: every existing path the plan names is present; `isInputRecord` no longer exists in refine-table.ts (dropped from the scaffold's move list, `ColumnRef` added); `preview-export.ts` placed beside `Preview.tsx` in `src/editor/canvas/`; the column-selection assumption now matches Contracts, since RFC 07's `selectedPart` is not on main. OpenChart main is at 9.2.3 (a9d5b604) with no table source changes since 6bfe0747. plan_graph header moved to ce 6.0.9.
- 2026-11-29: gate timed on main at b41259a: lint and typecheck under 1 s, `bun run test` 20 s (1253 tests), `bun run test:e2e` 128 s; about 2.5 min in all. Lanes may run `bun run test` filtered only, as the briefs say.
- 2026-11-29: phase 1 scaffold contract change: `CELL_VISUALIZATIONS` and `CellVisualization` live in `src/core/table/cell-fit.ts` and `refine-table.ts` imports and re-exports them, so `core/table` imports nothing from `core/operations` (the dependency direction above). The scaffold also added the four new `CELL_LABELS` entries ("sparklines", "images", "flags", "colored categories") so the extended union typechecks; 1/a still owns the refusal and `withCellVisualization`. Phase 1's case list is about fifty cases, so contracts and stubs commit first and two sonnet test-writing lanes write the tests (lane-dag "Scaffold").
- 2026-11-29: test filters corrected: the fit tests live in `src/core/table/cell-fit.test.ts`, so the filter is `src/core/table/cell-fit` ("table-cell-fit" matched nothing), and phase 3's columns tests in `src/core/table/columns.test.ts` use `src/core/table/columns` so they do not collide with phase 1's `table-columns` operations test.
- 2026-11-29: phase 1 scaffold recorded at 1933ea8: contracts and stubs (331bb31) plus two sonnet test-writing lanes, read against the case list and accepted. Accepted test choices: cells are read by role `gridcell` (the engine's role, not `cell`); Show as options are checked through `aria-disabled` with the hint as accessible description; Width 120 is asserted on the header's inline `style.width`, since computed width cannot tell 91 px from 120 px; refusals name the field key as today's `findColumnIndex` does ("There is no revenue column in this table."); a column of one-number lists still fits Colored category (distinct 2), following the rule table literally; the out-of-range fit index throws `RangeError`, as the stub's JSDoc says.
- 2026-11-29: 1/b landed review prep. Rejected 1/b's reading of React Aria's `DisclosureStateContext` in `ColumnWidthField` to hide help in collapsed sections: the test's unscoped `getByText` matched every mounted section's help. Fixed the test to read the Width textbox's accessible description (scaffold correction on the landing branch) and removed the context read on the lane branch. Accepted: the column layout operations use `tableOperation` with `findColumnIndex` so an unchanged value returns the same spec and records no undo step; no `minValue`/`maxValue` on the Width `NumberField`, since the primitive would clamp 30 to 60 instead of showing the error; the sort list names each field once.
- 2026-11-29: phase 2 scaffold committed in OpenChart at f6fc184c (contracts, stubs, `resolveTablePresentation` moved unchanged, story and fixture `examples/src/testing/table-export-fixture.ts`); OpenChart gate green in 349 s. Accepted: `TablePresentation.density` is the engine's `TableDensity` (`condensed`, `regular`, `relaxed`), since 'compact' cannot carry an explicit `relaxed`; "compact" in phase 2's cases means `condensed`. The `table` row left `static.node.test.ts`'s unsupported-type `it.each`. `exportTable`, `inlineImages` and the cell renderers stay internal; the cell renderers are `render<Kind>CellSVG` with `TableCellBox` and `TableCellSVGContext`, which 2/a may reshape. Phase 2's test files are each lane's own Owns, so each phase 2 lane writes its tests first from the case list (seen failing) instead of the scaffold writing them.
- 2026-11-29: 1/a reported one failing browser test, correctly: the engine colors a category cell's chip (`span` inside the `td`), not the `td`, so the Colored category case now reads the background of the Technology text inside the cell (scaffold correction). Accepted 1/a choices: `numberLists`, `imageLinks` and `countryCodes` also need at least one value other than `''`, so an all-`''` column fits only Text and Colored category; `withCellVisualization` deletes cleared keys; the fit `RangeError` names the index and range. Found: an `''` Image value still renders `<img src="" alt="">` in the engine; harmless (no picture) and left to 2/c's placeholder work.
- 2026-11-29: lane review 1/b: two findings fixed on the lane branch with `table-settings.regressions.test.ts` (Owns widened): `table.setSort` on a field two columns show was refused by `findColumnIndex`'s duplicate check, now the first matching column is used; a missing or non-text `column` now says "“column” must be a shown column’s field, or null for data order." Lane review 1/a: `requireFit` recovered the index with `indexOf(column)`, which holds only while `columnOperation` passes the stored object; fixed in phase 1 fixes by passing the resolved index to `edit`. The empty-table `RangeError` message ("columns 0 to -1") also fixed there.

