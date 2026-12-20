# Plan: Refine controls (RFC 06) and annotations and text (RFC 07), with the OpenChart engine work they need

Product plans: [06 Refine controls](06-refine-controls.md), [07 Annotations and text](07-annotations-and-text.md), [21 OpenChart engine work](../21-openchart-engine-work.md). Technical RFCs: [technical/06-refine-controls.md](technical/06-refine-controls.md), [technical/07-annotations-and-text.md](technical/07-annotations-and-text.md) (both reviewed). Design boards: `Main`, `Selected`, `RefineHighlight`, `RefineBars`, `RefineVariants`, `Pickers`, `Phone`, `RenderError`, `Annotate`, `AnnotatePhone`, `AnnotateVariants`, `Publish`, `PublishHosted`, `PhoneSheets` on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), mirrored in `plans/design/mocks/` (hashes checked equal to the canvas 2026-11-30) and rendered to PNG in `plans/design/renders/` (one image per screen; `<Board>-<n>.png` for multi-screen boards). Index of all plans: [README.md](../README.md).

Skill: sprint. Profile: sprint. On resume, re-read shared/lane-dag.md before anything else. Lanes run on Codex through foreman (see Delegation), not Claude subagents.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.9/shared/scripts/plan_graph.py
Started: 2026-11-30 (epoch 1796034873). Timebox: none. Landing branch: sprint/refine-annotate, cut from main at aefc320 (OpenChart 9.3.0), in the landing worktree `/Users/riley/Projects/openstudio/.claude/worktrees/refine-annotate`. OpenChart phases (2 and 4) run in `/Users/riley/Projects/openchart` on its own landing branch, also `sprint/refine-annotate`, cut from OpenChart main at 3c385cf1 (9.3.0), in `/Users/riley/Projects/openchart/.claude/worktrees/refine-annotate`.
Gate: `rr gate` (lint, typecheck, vitest and Playwright sharded across hosts; 120 s at aefc320) or locally `bun run lint && bun run typecheck && bun run test && bun run test:e2e`. Filtered tests: `bun run test -- <file-substring>` and `STUDIO_TEST_PORT=<port> bunx playwright test <spec> --project=studio-desktop -g "<name>"`. Typecheck: `bun run typecheck`. The OpenChart gate and commands are in "OpenChart lanes: rules".
Runner: plain commands. Each OpenStudio lane that runs Playwright has its own `STUDIO_TEST_PORT` from 6401 up (catalog used 6381 up).
Worktree setup: `ln -s /Users/riley/Projects/openstudio/node_modules node_modules` until the OpenChart 9.4.0 bump (phase 5 scaffold); from then lanes link the landing checkout's own install, `ln -s /Users/riley/Projects/openstudio/.claude/worktrees/refine-annotate/node_modules node_modules`. OpenChart lanes: `bun install --frozen-lockfile && bun run build`.
Suppressions: biome-ignore, @ts-expect-error, test.fixme
Manifests: bun.lock
Tags: `ra-phase-N` in OpenStudio and OpenChart alike (phases are numbered across both repos).
Regressions: when a lane review's fixes need tests and the lane's test files are read-only, widen that lane's Owns with one new `<area>-regressions` test file and log it.
Progress (updated at every landing, here and in RFC 06's and 07's rows of plans/README.md): phase 1 tagged (ra-phase-1); phase 2 released as OpenChart 9.4.0 (a48d1923; #146, #147, #148, #151 and #153 closed) and pinned here; phase 3 tagged (ra-phase-3, rr gate green); phase 5 tagged (ra-phase-5, rr gate green). phase 4 tagged on the OpenChart landing branch (ra-phase-4: build, typecheck, lint, check:generated, 11,292 tests and the CI invariant projects green; three WebKit-mobile table-parity cases fail the same way on 9.4.0 and are filed as openchart#155). 9.5.0 prepared on that branch: lane 4/f (a muted endpoint name outside a clipped domain reserves no width) merged, docs and CHANGELOG merged, twelve intended visual baselines refreshed (the remaining 35 local visual failures are the same set as at 9.4.0), annotation invariants 106/106; released as OpenChart 9.5.0 (7bc815c5, all six packages published; #154 closed). Phases 6, 7 and 8 tagged (ra-phase-6, ra-phase-7, ra-phase-8 at 7630c00, rr gate green, 4/4 shards). Phase 9 tagged (ra-phase-9 at a4b0c5f, rr gate green 4/4): 9/a live typing, 9/b released as OpenChart 9.6.0 (3062f392), 9/c Replay; replay under reduced motion fixed upstream as OpenChart 9.6.1 (5cda8428, openchart#156) and pinned here. Phase 10 tagged (ra-phase-10, rr gate green): laptop-only editor, phone sheet and phone e2e projects removed. Final review: 16 of 22 findings fixed in lanes fx-core, fx-editor and fx-steps (see Log); tagged ra-final. Done: merged to main 2026-11-30 (d271308). After the merge, on main: the board fixes (cd4c784), the Segmented hidden-radio scroll fix (93d80fa) and the Data grid header rework with a HoverCard (80b795e). A post-sprint code-quality review (agy gemini-4-neon, run `rv-neon`) is in progress; see README row 4a.

Phase order and repos. Phase 1 (OpenStudio) and phase 2 (OpenChart, release 9.4.0) start together. Phase 3 (OpenStudio) follows 1. Phase 4 (OpenChart, release 9.5.0) follows 2's release. Phase 5 (OpenStudio, bumps to 9.4.0) follows 3 and 2. Phase 6 follows 5. Phase 7 (OpenStudio, bumps to 9.5.0) follows 6 and 4. Phase 8 (the 06 Should list) follows 6. Phase 9 (live typing and Replay, added 2026-11-30 at the user's request; OpenChart release 9.6.0) follows 8. Phase 10 (remove the editor's phone layout, added 2026-11-30 at the user's request) follows 9. Each OpenChart release pushes and publishes six packages to npm and waits for the user's go-ahead.

Sprint profile: sprint's plan critique (sonnet, five findings) runs on this plan; lane reviews cover every `gpt-6.1-sol` lane and any lane touching operations, saved files, history or the OpenChart public API; no phase boundary review; one final review on the whole diff, no fix review. The run ends at the tagged landing branches; merging to main, pushing and releasing only when the user asks. Agents read this file at its absolute path in the landing worktree, `/Users/riley/Projects/openstudio/.claude/worktrees/refine-annotate/plans/archive/sprint-refine-annotate.md`.

Rules every OpenStudio lane brief carries (paste them with code-shape.md's Part 2 block):
- Styling, in this order and no other: (1) Tailwind token utilities in the component; (2) a rule in `@layer components` or a shared `@utility` in `src/styles/app.css`, only where a utility cannot express it (a class string three or more files need is an `@utility`); (3) a `style` prop only for a value computed at run time, such as a swatch's color. Never a static `style={{…}}`, never an arbitrary value (`text-[13px]`, `bg-[#…]`, `max-w-[44ch]`): a value the theme lacks becomes a token in `src/styles/tokens.css` mapped in `@theme inline`. Don't repeat Tailwind's preflight. `src/styles/design-rules.test.ts` must stay green, and the orchestrator rejects any added `style=` whose value is not computed at run time. DESIGN.md is the rulebook.
- Interface work builds to the boards named in the brief. Open the render PNGs in `plans/design/renders/` (they show what to build) and read the `.dc.html` source in `plans/design/mocks/` for exact copy, spacing and structure. The board wins on layout and copy, the RFC and this plan on behavior; where this plan says a board item is dropped or changed, the plan wins. A UI lane's hand-off includes a screenshot of the built screen at the board's width.
- Build UI from the primitives in `src/ui/index.ts` (React Aria Components underneath) and read editor state through `useEditor()`. No new primitive unless the brief names it.
- Every change to the project goes through an operation in `src/core/operations/` and the editor's `apply` or `applyInDialog`; `src/editor/commands/one-path.test.ts` fails on any other write. A new control is a new operation, with a label test.
- Tests first: the scaffold has written the contracts and the failing tests. Make them pass; add cases, do not weaken any. Follow `.claude/rules/testing.md` and `docs/testing.md`; watch each new test fail once and say in the hand-off what you broke.
- Vitest has two projects, both run by `bun run test`: `core` runs unit tests (`src/**/*.test.ts`) in node with no DOM; `app` runs browser integration tests (`src/**/*.browser.test.tsx`) in headless Chromium through `renderStudio({ hash?, project?, viewport? })` from `src/test/studio.tsx`. Phone behavior uses `viewport: { width: 390, height: 844 }`. Playwright only for the boundaries `docs/testing.md` lists, named in the brief.
- No new suppressions: no `biome-ignore`, `@ts-expect-error`, `test.fixme`, and no `.skip(` beyond the existing per-project `test.skip(info.project.name ...)` filters.
- JSDoc on every export, with `@throws`. Files under about 250 lines, functions under about 40. No `utils` or `helpers` files; name a module for what it does.
- `src/core/` imports nothing from outside `src/core/` except `@opendata-ai/openchart-core`, `@opendata-ai/openchart-engine` and `d3-dsv`, and uses no browser global (`src/core/core-boundary.test.ts`).
- Must survive unless this plan names the test as rewritten: every test passing at aefc320; the evaluation cases in `src/core/evaluation/cases/`; undo labels of existing operations.
- The user's other session is landing "calculated values" (RFC 05 follow-up) on main, in `src/core/operations/columns*.ts` and `readAssignment` in `src/core/chart-types/assign.ts`. No lane edits those files; the orchestrator merges main into the landing branch when it lands.

## Delegation

Every lane, test lane and review runs as a Codex run through foreman (`~/.claude/skills/foreman/SKILL.md`). Models: `gpt-6.1-sol` for lanes that need judgment, `gpt-6.1-terra` for lanes the plan settles; never gpt-6.2. Reviews run read-only on `gpt-6.1-sol`. The orchestrator keeps the scaffolds, triage, landing and every unresolved decision.

Each lane's contract is `foreman guide contract` copied to the session scratchpad and filled from the lane's row and brief: Goal from the brief's Goal, Interface from the phase's contracts, Scope's May change from Owns, Locked from Tests, Acceptance from Done when and the brief's steps. Start it with `foreman start ra-<phase>-<lane> --new-worktree --setup "<worktree setup>" --contract <path> --write --model <model> --wait`, from the phase's base branch, in the background. The contract's Read first section lists these files by absolute path, and the delegate's hand-off says it read each one, or the lane is not accepted:

- Every OpenStudio lane: this plan (Rules, Delegation, its phase's contracts, test cases and its brief), `.claude/rules/testing.md`, `docs/testing.md`, `docs/architecture.md`, `/Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.9/shared/code-shape.md` (Part 2), and the rules block above pasted in.
- Lanes that write operations, refusals or the file format add `/Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.9/skills/handling-errors/SKILL.md`.
- Interface lanes add `DESIGN.md`, `/Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.9/skills/design/SKILL.md`, and the board sources and render PNGs their row's Reads names.
- OpenChart lanes: the files "OpenChart lanes: rules" names, plus `/Users/riley/.claude/plugins/cache/opendata-skills/openchart/1.1.7/skills/openchart/SKILL.md` for spec shapes.

Each brief is the contract's plan: numbered steps in order, the files each step touches, and the check that ends it. A delegate question the plan does not answer goes back as `foreman defer` and to the user, never a guessed answer. Before landing, the orchestrator reads the diff and `git status` in the run's worktree, checks every added `style=`, compares UI screenshots with the named renders, runs the lane's Done when and the gate, and archives the run after the merge.

## Spec

Authors refine a chart with only the controls its type uses (palette, single color, per-category color, highlight, legend, stack, spacing, line width and dash, label placement, format and affixes, sorting, axis range, ticks, grid, affixes, swap, number and date formats), each a named operation the assistant and API can call, refused with a reason when the type does not offer it. On Annotate they write the byline and alt text, place notes by clicking the chart with Text, Range and Line tools or typed values, select and edit notes with their anchors, connector and phone behavior, choose tooltip columns, and see notes that are not on the chart. Clicking an axis, series or legend on the chart opens its controls. The engine work lands in OpenChart as general library features released as 9.4.0 and 9.5.0.

In scope: RFC 07 phases 1 to 5; RFC 06 phases 1 to 5 including the Should list; OpenChart E1 to E5, highlighted-only labels, tick step, pie label affixes, the two diagnostics, axis and series selection with in-place mode switching, placement tools with keyboard and touch, per-note hide on phones, chrome links, table and map descriptions; OpenChart bugs #146, #147, #148, #151.
Out of scope: folding `tableColumn` into `selectedPart` (RFC 07's "One selection field"; deferred, recorded in plans/README.md); locale-aware formatting (RFC 10); scheme names resolved against theme palettes (RFC 10); an engine-drawn name tag on a selected part (host UI, not chart output: OpenStudio names the selection in its inspector).
Assumptions (user may override): the Text section stays open by default (boards draw it collapsed only while a note is selected); until phase 7 the canvas hint off Annotate reads "Inspect values below. Open Annotate to edit text and notes on the chart."; "Show on phones" becomes a three-way "On phones" select when Hide lands (no board shows it); `domainMin`/`domainMax` are quantitative only; endpoint labels take their own affixes, not the axis's.
Error model: user-facing refusals are `OperationRefusedError` (rule) or `OperationInputError` (bad field), with the exact sentences in each phase's contracts; settings fields show them inline through `applyInDialog`, other controls on the notice row through `apply`; anything else gets the fixed sentence from `src/core/operations/apply.ts`, logged once. Standing conditions (a note not on the chart, data outside an explicit domain, automatic alt text) are statuses or Publish checks, never alerts. OpenChart reports spec errors through `validateSpec` `INVALID_VALUE` entries and design problems through `diagnoseChart`.

## OpenChart lanes: rules

### Rules every OpenChart lane brief carries

- Work only in your worktree of `/Users/riley/Projects/openchart`. Read `.claude/CLAUDE.md`, `CONVENTIONS.md`, `docs/codebase-map.md` (rows named in your brief), `docs/architecture.md`, and `.claude/rules/testing.md`, `verification.md`, `design-philosophy.md`, `spec-grammar.md` first. Your hand-off lists each one with a "Read" line.
- Dependency direction `core <- engine <- vanilla <- react/vue/svelte`; no upstream imports. Spec and layout types live in `packages/core/src/types/`; the scaffold has already added every new public type and export. New public API is a named export from the package's `src/index.ts`, already in place.
- Every capability is a general OpenChart feature, named for what it does for any chart author or host. No OpenStudio names, no editor-only hooks. No breaking change to an existing spec field, option or method.
- Do not change the API shape in the Contracts section. If the code makes a contract wrong, stop and report it; do not reshape it.
- Tests: Vitest under `packages/*/src/**/__tests__`; `node` environment for core and engine, happy-dom for vanilla. Real-browser geometry in `e2e/invariants/` or `e2e/annotation-invariants/`. Geometry and label-fitting tests sweep `axisTick: 12` and `14` and widths 330, 360 and 680 (`.claude/rules/testing.md`). Write your tests first from the case list, watch each fail once, then implement; say in the hand-off what you broke to see it fail.
- No new `biome-ignore`, `@ts-expect-error`, `.skip`, `.only` or `test.fixme`.
- JSDoc on every export. Files under about 250 lines, functions under about 40. New modules are named for what they do; no new `utils` files.
- If your change to `packages/core/src/types/` makes `bun run check:generated` fail, report it; the orchestrator runs `bun run generate` at landing.
- Visual baselines: if `bun run test:visual` would change because of your intended output change, say which stories in the hand-off; do not update baselines yourself. The orchestrator views each diff and runs `bun run test:visual:update` at landing.
- Update the `docs/codebase-map.md` rows your brief names (one line each, terse).

Gate (OpenChart, from `.github/workflows/ci.yml`): `bun run build && bun run lint && bun run check:boundaries && bun run check:library-bundle && bun run check:tree-shaking && bun run typecheck && bun run check:generated && bun run test:static && bun run test && bun run test:scripts && bunx playwright test --project=invariants --project=invariants-chromium-mobile --project=invariants-chromium-mobile-narrow --project=a11y`. Run once on each scaffold; record the time in the Log.
Filtered tests: `bun run test -- <path>`. One invariant: `bunx playwright test <spec> --project=<project>`. Typecheck: `bun run build && bun run typecheck` (packages type-check against each other's `dist`).
Worktree setup: `bun install --frozen-lockfile && bun run build`. Never symlink the main checkout's `node_modules` (its workspace links resolve to the main checkout's packages).
check-lane: `cd <openchart worktree> && python3 <plan_graph> check-lane <plan file> <phase>/<lane> <scaffold sha>`.

### RFC claims that no longer hold, and how the briefs resolve them

| Claim | Where | What the code says at 3c385cf1 | Resolution |
| --- | --- | --- | --- |
| "Edit mode and reader interactions are mutually exclusive" | RFC 21 Evidence; RFC 07 Engine work | Tooltips, crosshair, hover emphasis and legend toggle are wired in every mode (`vanilla/src/mount.ts:402`, `:413`, `:422`, `:491-499`). The real gaps: the mode is fixed at mount (`mount.ts:129-131`; `chart-editing.ts:93` destructures once; React `Chart.tsx:323`, Vue `Chart.ts:281-293`, Svelte `Chart.svelte:143` recreate on `interaction`), and select-mode hit-testing knows only annotation, chrome, legend and legend entry (`interactions/selection.ts:59-100`) | EB adds `ChartInstance.setInteraction`, wrapper props that call it, and `axis` and `series` refs with hit-testing |
| "Selection mode" is new | RFC 21 row one | `InteractionMode = 'read' \| 'select' \| 'edit'` exists (`mount-types.ts:26`); select gives click and Tab selection without gestures | EB extends `select`/`edit`; no new mode |
| A note whose anchor falls outside the scale domain is left out | RFC 07 Engine work | Only for band, point and ordinal anchors not in the domain and for non-finite or invalid values (`annotations/position.ts:63-112`); linear, log and time scales extrapolate and draw the note | The diagnostic reports what is actually not drawn and is named for that: `annotations.unplaced` |
| Issue 141 (numeric temporal anchors from edits) is open | RFC 07 Engine work | Fixed in 9.2.3 (`interactions/invert.ts:14-24` returns ISO strings) | Placement uses the same inversion; OpenStudio's ISO workaround can go |
| The add gesture emits `add` at `/annotations/-` | RFC 07 | The path is `annotationSource(spec).path + '/-'` (`interactions/edit-transactions.ts:25-26`), so a layer spec gets `/layer/N/annotations/-`; the gesture carries only `TextAnnotation` (`interactions/gesture-edit.ts:50`) | EB widens the gesture to `Annotation`; the path rule stays (correct for layers) |
| Pie labels need new `prefix`/`suffix` | RFC 06 Should | `LabelConfig.prefix`/`suffix` already exist (`core/src/types/spec.ts:1531`); bars use them, pie ignores them (`charts/pie/index.ts:17-28`) | No new field; pie honors the existing ones |
| E2: "a range or scheme turns highlight off" at `index.js:1455-1458`, `:15735-15736` | RFC 06 | Source lines: `compile/color-scale-range.ts:148-153` (`hasExplicitRange` returns `[]`), `legend/compute.ts:256-257`; `scheme` becomes `scale.range` in `compile/spec-sugar.ts:345-356`; muted gray hard-coded at `color-scale-range.ts:47-48`; warning at `compiler/normalize.ts:220-224` | EA/c |
| "Line" placement tool | RFC 07 | OpenChart's annotation type is `refline` (`spec.ts:1290`) | The public tool name is `refline` |
| RFC 21: the engine draws "the element's name tag" | RFC 21 row one | No tag exists; a tag reading "Y axis" is host inspector UI, not chart output | Out of the engine: the engine draws the outline in the host's `selectionColor`; the host names the selection in its own panel |
| `AxisConfig`/`ScaleConfig` reference docs | `docs/reference/encoding.md:80`, `:89` | Stale: list `label` (the type has `title`), omit `values` and `labelSuffix` | Release step fixes only the rows for fields touched here plus the missing `values`/`labelSuffix` rows |

### Why each item belongs in OpenChart on its own

| Item | Why any OpenChart user wants it |
| --- | --- |
| `scale.domainMin` / `domainMax` | "Start the axis at 0, let the top fit the data" is a common chart need; Vega-Lite has the same two fields |
| `axis.labelPrefix`, affixes in tooltips | "$" or "£" before tick values is ordinary unit labeling, and a tooltip that drops the unit its axis shows is inconsistent |
| `endpointLabels.prefix` / `suffix` | Endpoint labels repeat values with units ("$638bn"), and "bn" is not a d3-format |
| Pie label affixes | `labels.prefix`/`suffix` are documented on `LabelConfig` and silently ignored for arcs; a bug-shaped gap |
| `axis.tickStep` | "A tick every 10" or "every 3 months" is a standard axis control in every charting library |
| `data.outside-domain` diagnostic | An explicit domain that hides data is a design error any author can make; `diagnoseChart` exists to catch these |
| `annotations.unplaced` diagnostic | Notes that silently vanish are a correctness problem for every author |
| Highlight with explicit `range`/`scheme`, theme `colors.muted` | Highlight is documented as "the rest are muted"; turning it off when the author picks colors is a bug, and a hard-coded gray ignores the theme |
| `labels.highlightedOnly` | Labeling only the emphasized series is a standard editorial pattern (Datawrapper, FT) |
| #146, #147, #148, #151 | Bugs reported against public behavior |
| `axis`/`series` element refs, `setInteraction`, `selectionColor` | Any host that lets readers or authors pick chart parts (dashboards, inspectors, custom editors) needs them; tables already have `selectionColor` |
| Placement tools | Any annotation-authoring host needs click-to-place for every annotation type, not only text by double-click |
| `responsive: 'hide'` | "Drop this note on small screens" is a per-note authoring choice next to the existing `responsive: false` (pin) |
| `ChromeText.href` | Source lines link to their source in most publications |
| `a11y.description` on tables and maps | Charts already have it; tables and maps need the same author-written description |

Nothing in either phase is OpenStudio-only. The one RFC element that is (the selection name tag) stays out, per the table above.


## OpenStudio findings every lane relies on

RFC 07 (annotations and text): what changed since the RFC, and the boards.

### RFC claims that no longer hold, and the resolution

| RFC claim | Now | Resolution |
| --- | --- | --- |
| Written against OpenChart 9.2.2 with `index.d.ts` line refs | 9.3.0: `generateAltText` at `openchart-core/dist/index.d.ts:8067`, `onSelect`/`onDeselect` `:6792-6794`, `ElementRef` `:6691`, `ChartSpec.description` `:5124`, `A11yConfig` `:5047`, `ConnectorConfig` `:4110`, `connector` `:4217`, per-note `responsive` `:4146`, `ResolvedAnnotation.specIndex` `:1239`, `AnnotationFootnote.specIndex` `:1306`, `ResolvedChrome.footnotes` `:621`; mount types moved to `openchart-vanilla/dist/mount-types-BrALruYO.d.ts` (`InteractionMode` `:275` now includes `'select'`; `ChartInstance.select/deselect/getSelectedElement` `:351-355`; `MountOptions.selectedElement` exists) | Briefs cite 9.3.0. Facts the RFC relies on all still hold. `TableSpec` (`:5396`) and `GeoMapSpec` (`:6081-6118`) still have no `a11y`. |
| `carryOver` keeps `a11y`, top-level `description`, `encoding.tooltip` channels, whole notes | `src/core/chart-types/carry-over.ts:16-30` keeps `a11y` and whole notes that fit (range/responsive/connector kept because the object is copied). It does **not** keep top-level `description` or `encoding.tooltip`; `chartBase` (`build-base.ts:9-21`) copies neither. `carryOver` is called only from `buildColumnAssignment` (`src/core/operations/columns.ts:130`), which `chartType.choose` goes through. | Lane 1/b adds both to `carryOver` with cases in `src/core/chart-types/carry-over.test.ts`. |
| `compose` drops all three (`composition.ts:110-128`, `:157-181`) | `compose` is gone; `composition.ts` keeps `visibleFields`, `encodingRows`, `encodingFields`, `fieldChannel` (`:26`, not `:52`), repeats checks | Drop the reference. `tooltip.set` uses `fieldChannel(spec, field)` from `composition.ts:26`. |
| `annotate.ts` is 174 lines; `annotation.add` `:128-143`; `canvas.edit` `:159-173`; `canvasLabel` names text appends `:93-97`; `responsive: false` at `:46`, `:55` | 191 lines; `annotationFrom` `:51-70` (`responsive: false` at `:59`, `:68`); `canvasLabel` `:99-120`; `annotation.add` `:142-158`; `annotation.remove` `:159-174`; `canvas.edit` `:175-190`; `anchorOf` is private `:38-45` | phase 1 scaffold moves the shared helpers to a new `annotation-input.ts` so 1/a and 1/b do not share `annotate.ts`. |
| `edit.ts` refs `:90-93`, `:99-100`, `:112-114`, `:121-147`, `:164-178`, `:75-87` | append text-only check `:90-93`; anchors `:99-100`, `:112-114`; `targetElementEdit` `:121-147`; `checkAnnotation` `:168-182` (range pairs `:177-178`); `canvasAnchor` `:75-87` | Line refs updated in 7/a's brief. |
| `useCanvasEdit` id at `Canvas.tsx:65-68`; paper edits when unfiltered `:80`; notice `:69-71`; `RenderErrorNotice` `:56` | `useCanvasEdit` `:70-85` (UUID `:77`, notice `:80`); `editing` computed `:143`; `EditHint` `:178-185`; hints `:58-60`; `PaperState` `:63-68` | Updated in 2a. The UUID for canvas appends stays (the target id is needed before `run`); `OperationContext.newId` stays the source for `annotation.add`. |
| `editing` at `state.ts:89-90`, reader `selection` at `state.ts:94` | `editing` `state.ts:97-98`, initial `:149`, action `:182`; reader selection is not in state (it lives in `Canvas.tsx:191-198`, reset by `selectionResets`) | `selectedPart` sits beside `tableColumn` in `EditorState`. |
| `canvasReducers.ts:15-21` couples year and editing | `editingSet` `:14-19`, `previewYearChanged` sets `editing: false` `:20`, `routeChanged` `:27-28` | 2a. |
| `Preview.tsx:155-164`, `:190` mount and remount | edit/read choice `:188-199`, effect deps `:225`; file is 281 lines | phase 3 scaffold moves the design review out (`design-review.ts`) before adding the contract. |
| `CanvasToolbar.tsx:99-109` switch | `EditSwitch` `:99-109`, used `:119` and `:140` | 2a. |
| `state.visualizeTab` set in an effect in `src/app/routes.ts:145-146` | `src/editor/useRouteMemory.ts:9` | Same effect, new file; no change needed. |
| `withAnnotationIds` `annotation-ids.ts:62-98` | `:72-98` | Unchanged behavior. |
| `shipped-data.ts:63-66`, `:184` | `tooltipColumns` `:63`, use `:148`, `:179-184` | Unchanged; the tooltip browser case checks the published sentence (`publishedSentence`, `shipped-data.ts:248-258`). |
| `refFromElement` `chart-ref.ts:145-163`; `CHROME_NAMES` `:31-37`; column variant `:19` | `refFromElement` `:148-168`, `CHROME_NAMES` `:31-37`, column `:19` | Unchanged. |
| Existing tests that change (`state-ui.test.ts:29`, `:201`; `state.test.ts:19`; `canvas.browser.test.tsx:146`; `authoring.browser.test.tsx:143-163`; `annotate-operations` `:11-16`, `:18-38`, `:40`; `AnnotateTab` `:15-23`, `:65-81`, `:39`; `annotations.test.ts`) | `state-ui.test.ts:22-29` and `:192`; `state.test.ts:19`; `canvas.browser.test.tsx:169-180`; `authoring.browser.test.tsx:164-182` (switch), plus the typed form at `:85-97` and `:220-223`; `annotate-operations.browser.test.tsx:11-16`, `:18-38`, `:40-58`, and `enableCanvasEditing` callers `:62`, `:96`, `:125`, `:232`; `AnnotateTab.browser.test.tsx:15-23`, `:39`, `:65-93`; `annotations.test.ts` whole; **missed by the RFC**: `src/core/operations/annotate.test.ts:16`, `:32` (responsive, "the subtitle"), `src/steps/visualize/PhoneSheet.browser.test.tsx:75-109` (typed form, `sectionHead(studio,'Text')` exact name), `src/steps/visualize/chart-type/ChartTypeTab.browser.test.tsx:259-273` (`addSwitchNote` typed form) | Scaffolds rewrite these (lists below), so no two lanes share a test file. |
| "One selection field": fold sprint-tables' `tableColumn` into `selectedPart` by widening `ChartRef`'s column variant to `{ kind: 'column', field, index }` | `tableColumn: TableColumnSelection \| null` exists (`state.ts:64-67`, `:110`, action `tableColumnSelected` `:185`, reducer `:276`, history follow-up `:230-235`, helpers `src/editor/state/table-column-selection.ts`), read by `Canvas.tsx:108-121`, `Preview.tsx`/`useTableColumnSelect.ts`, `TableColumnList.tsx`, `TableColumnSection.tsx`, `TableRefine.tsx`, `ShowAsField.tsx`, `ColumnAlignField.tsx`, `ColumnWidthField.tsx`. `ChartRef` column refs are also the operation input format (`column:<field>` plus a separate `columnIndex`, `src/core/operations/table-target.ts:50`) used by six operation modules | **Deferred out of this sprint.** Widening the column ref changes the operation input format for every `table*`/`tableColumn*` operation and their tests, with no user-visible change, and the files overlap RFC 06's phase 3 Refine lanes. `selectedPart` is typed `ChartRef \| null` but holds only annotation refs (07) and axis/series/legend refs (06 phase 7). Record as a follow-up in plans/README.md. |
| Canvas appends "labels name range and line appends" in phase 1 (skeleton puts `canvasLabel` in 1/a) | `canvas.edit` refuses non-text appends until 7/a changes `edit.ts`, so a phase 1 label case cannot run through the operation | `canvasLabel` for range/line moves to 7/a with the append change. |
| Typed form words "Text, Range and Line" | Today: "Reference line", "Text callout", "Reference axis", "X anchor", "Y anchor", "Annotation text", "Add annotation" | The board's words win (section 2). |

### 2. Boards: facts the UI lanes must match, and where they disagree with the RFC

Renders: `plans/design/renders/Annotate.png` (Annotate, a text note selected); `AnnotatePhone.png` (320px preview, a note moved to note 1, a "Not on the chart" row, "Show on phones" off with its help, Tooltips open); `AnnotateVariants-1.png` (phases 2-3: "Add with values" open on Range); `AnnotateVariants-2.png` (phase 4: Range armed mid-drag); `AnnotateVariants-3.png` (phase 4 on a donut: Range and Line disabled); `AnnotateVariants-4.png` (a range note selected); `AnnotateVariants-5.png` (a line note selected, anchor refused); `AnnotateVariants-6.png` (phase 5: Text open with Source link); `Publish.png` and `PublishHosted-1.png` (Checks with the alt text line); `PhoneSheets.png` (middle screen: Annotate in the phone sheet); `Main.png` (toolbar with no switch). Sources: same names `.dc.html` in `plans/design/mocks/`.

Layout facts (verbatim copy):
- Toolbar (Annotate.png, Main.png): no switch. The desk hint sits in the toolbar after the width field, before Undo/Redo/Replay: Annotate "Double-click text to edit. Drag notes to move them."; no year control on Annotate.
- Annotate tab order: Text, Annotations, Tooltips sections.
- Text section head meta summarizes filled fields: "Title, description, source and 1 more" (AnnotateVariants-6 shows it open). Fields in order: Title; Description (textarea); Notes (textarea, placeholder "Method, caveats or definitions, shown under the chart"); Source name; Source link (phase 5; help "Readers can follow the source name to this page."); Byline (placeholder "Name or desk", help "Shown in the footer when filled in."). Alt text is not drawn on any board; it goes last with the RFC's help.
- Annotations section head meta: the count, or "None" when empty. Body in order: hint "Double-click the chart where the note goes." (PhoneSheets: "Double-tap the chart where the note goes."); "Add with values" disclosure (collapsed); the list (a grid named "Annotations", one row per note: label, then type word "Text" / "Range" / "Line" or the status "Not on the chart" in its place, then "Remove" with accessible name "Remove <label>"; selected row on `panel` fill with 2px `accent` leading rule); empty list text "No notes yet."; then the selected note's settings, no heading.
- Range row with no label shows its start anchor ("2020").
- Typed form (AnnotateVariants-1, PhoneSheets): "Type" with three toggles "Text", "Range", "Line" in a group named "Note type"; "Anchored at" with the anchor inputs (Range: start "to" end, named "Range start year"/"Range end year"); "Label" (Range/Line) or "Text" (Text); button "Add note" / "Add range" / "Add line".
- Text note settings (Annotate.png): "Text" (stacked field); "Anchored at" row with two inputs named "Anchor year" and "Anchor rate" (the field names); checkbox "Draw a connector to the anchor"; checkbox "Show on phones". When off (AnnotatePhone.png), help under it: "On, the note stays on the chart at every width. Off, a narrow chart can move it to the numbered list below; below 400px one note stays on the chart. Here it is note 1."
- Range settings (AnnotateVariants-4): "Label", "Anchored at" start "to" end, "Show on phones". Line settings (AnnotateVariants-5): "Label", "Anchored at" one input "Line value", inline error "Use a numeric anchor on a numeric axis.", "Show on phones".
- Tooltips (AnnotatePhone.png): head meta "Year and Rate"; open: header row "Column", "Label", "Format"; one row per column: name, label input "<Column> label in the tooltip", format input "<Column> format in the tooltip"; button "Add a column"; hint "Hover the chart on Refine to check."
- Phase 4 (AnnotateVariants-2, -3): "Add" label with a group "Add a note" of three toggles Text/Range/Line, none pressed when disarmed; armed Range status "Drag across the years on the chart to place the range. Esc turns Range off."; donut: Range and Line disabled, reason "Range and Line need an axis of numbers or dates, and a donut has none. Text notes still work."; "Add with values" stays.
- Publish (Publish.png): check row "Alt text is automatic. Write one in Annotate." with context "Advice" and a link "Open Annotate".

Disagreements and the call (board for layout and copy, RFC for behavior):
1. Hint placement: RFC/code puts it under the paper; board in the toolbar. Board wins from `lg` up; below `lg` it stays under the paper (the toolbar collapses into "Preview options" there).
2. Off-Annotate hint: RFC and Main.png say "Click any part of the chart to change it." In phase 3 a click on Refine pins an observation, so that sentence is false until RFC 06 phase 4 (phase 7). phase 3 uses "Inspect values below. Open Annotate to edit text and notes on the chart."; 06's phase 7 lane switches it. (User decision U1.)
3. AnnotatePhone.png shows "Click any part…" while on Annotate. RFC wins: Annotate shows its own hint.
4. Typed form words: RFC "Text, Range and Line" matches the board; existing "Text callout"/"Reference line"/"Add annotation" go.
5. List name: Annotate.png names the grid "Annotations"; AnnotateVariants/AnnotatePhone "Notes". Use "Annotations" (main board, existing tests).
6. "Show on phones" is a checkbox on Annotate/AnnotatePhone, a switch on AnnotateVariants-4/-5. Use `Checkbox` everywhere.
7. "Show on phones" help: board copy wins over the RFC's ("Off, it may move…"). The trailing "Here it is note 1." needs the footnote number from the layout; dropped in this sprint (no engine number per note is surfaced). Help shows only while unchecked, as on the boards.
8. Text section open or collapsed by default: every Annotate board draws Text collapsed. Kept open by default (today's behavior; existing tests and the phone-sheet "closed stays closed" case depend on it); meta summary added. (User decision U2.)
9. Unit suffix on anchor inputs ("%"): not built; anchors are text inputs with no unit. Listed for follow-up.
10. Publish row has "Dismiss" on the board; no check row has Dismiss today. Not built (outside 07). The alt text row does not count toward "N open" or the Publish badge (it is advice, not a failed check).
11. Tooltips: the board has no remove or reorder per row. Behavior needs remove: each row gets a text button "Remove" named "Remove <Column> from the tooltip". No reorder; order is the order added.
12. Phase 4: the RFC removes "Add with values" once keyboard and touch placement ship; AnnotateVariants-2/-3 keep it. Board wins: it stays.
13. Phase 4 disarmed hint is not on a board; RFC's "Press one, then click the chart where it goes. For a range, drag across the years." is used.


RFC 06 (Refine controls): what changed since the RFC, and the boards.

### RFC claims that no longer hold, and the resolution

#### Against the code

| # | RFC claim | What the code says (aefc320) | Resolution in this plan |
| --- | --- | --- | --- |
| 1 | Types declare Refine lists "in the family modules" (`bars.ts`, `lines.ts`, ...); "Shared arrays in the family modules" | Family modules hold only `fits`/`build` (`ChartTypeBehavior`). `refine` is static metadata in `src/core/chart-types/metadata.ts` (`CHART_TYPE_METADATA`, every entry `refine: []`), typed by `ChartTypeMetadata.refine: readonly { section: RefineSection; operations: readonly OperationName[] }[]` (`types.ts:116-117`) | Lists go in `metadata.ts`, with shared arrays at the top of that file. The lists are a contract both phase 1 lanes read, so the phase 1 scaffold writes them (not lane 1/c); phase 3 and phase 5 scaffolds append their phase's operations. No family module changes. |
| 2 | Declaration table rows `bar`, `column`, `stacked-bar`, ..., `histogram` | All 19 ids exist in `GalleryTypeId` (`types.ts:8-27`): the RFC table misses `election-donut` and `table` | `election-donut` gets the pie/donut row. `table` keeps `refine: []` (Refine routes tables to `TableRefine`, `RefineTab.tsx:17-18`). |
| 3 | `refine-chart.ts` "at 217 lines", 13 ops at `:87-217` | 238 lines; the same 13 ops at `:95-237` (`axis.setField`, `setTitle`, `setShown`, `setFormat`, `setZeroBaseline`, `setIntervalEndpoint`, `labels.setEndpointLabels`, `setDataLabels`, `colors.setField`, `setSeriesColor`, `mark.setSmallMultiples`, `setAreaComparison`, `sorting.setCategoryOrder`) | phase 1 scaffold moves the shared helpers (`chartEdit`, `axisEdit`, `axisInput`, `AXES`, `AXIS_NAMES`, `Axis`) to a new `src/core/operations/refine-chart-edit.ts` and moves `colors.setField` and `colors.setSeriesColor` into `refine-colors.ts`, so every area module shares one `chartEdit` and colors have one owner. |
| 4 | `AREA_OPERATIONS` at `registry.ts:17-26` | `registry.ts:28-48` | Scaffold appends four arrays after `refineChartOperations`. |
| 5 | "OperationName entries" for new ops | `OperationName` is `` `${string}.${string}` `` (`operations/types.ts:10`); `TypedOperationCall` is derived from `AREA_OPERATIONS` (`registry.ts:58-63`) | No name list to edit: registering a module's array is the whole registration. Stub arrays are `[] as const satisfies readonly AnyOperationDef[]`. |
| 6 | `chart-options.ts:72-104` readers; `:18-25` re-exports for tests | Readers at `:58-91` (`endpointLabelsValue`, `dataLabelsValue`, `zeroBaselineValue`, `categoryOrderValue`, `areaComparisonValue`); `:4-23` are `import type` of the builders plus choice type aliases, not re-exports; `markSectionTitle` at `:109-111` | 1/c moves the five readers and the five choice types to `src/core/refine/readers.ts` and edits the four section files' imports. The `*_OPTIONS` arrays (UI) stay in `chart-options.ts`. `markSectionTitle` goes with `MarkSection` in phase 5. |
| 7 | `updateSpec` at `project.ts:112` | `project.ts:89` | Line ref only. |
| 8 | `requireRefineOperation` names the type "from `CHART_TYPE_LABELS`" | Exists (`chart-type.ts:10-32`): "Line chart", "Area chart", "Scatter plot", "Election donut chart", "Histogram" | Sentence uses the label lowercased with `a`/`an` by first letter: "Stack mode does not apply to a line chart.", "... to an area chart.", "... to a histogram." |
| 9 | Guard runs on every listed op; `custom` skips | Table and map specs reach `chartEdit`, which refuses with "These settings apply to charts. Choose a chart type first." (`refine-chart.ts:67`) | Guard also returns without refusing when `chartOf(spec)` is null, so table and map keep that sentence. |
| 10 | `colors.setSingleColor` writes `encoding.color = { value }` | Engine 9.3.0 turns a color `ValueDef` into `mark.fill` (`stroke` for line) as `{ ...markExtra, ...markDef }` (`openchart-engine/dist/index.js:523-535`, `:604`), so an authored `mark.fill` wins. The bar sample has `mark: { type: 'bar', fill: '#0f766e' }` (`src/samples/patterns.ts:86`) | `setSingleColor` also deletes `fill`, `stroke` and `color` from an object `mark`; touches include `/mark/fill`, `/mark/stroke`, `/mark/color`. |
| 11 | Palettes "in `SUPPORTED_SCHEME_NAMES`" | 9.3.0 names: `blue green orange purple teal redBlue brownTeal categorical` plus lowercase and Vega aliases (`blues`, `category10`, `tableau10`, ...); aliases resolve to the same stops (`openchart-core/dist/index.js:1429-1439`) | The picker offers Theme (null) plus 7 canonical names; the operation accepts any name in `SUPPORTED_SCHEME_NAMES` (input error otherwise). |
| 12 | `colors.setSeriesColor` "as today" on `split-bars`, `range` series/palette | Split bars encode Group by on `column`, never `color` (`bars.ts:50-56`); Range has no Group by role (`metadata.ts:106`), so neither ever has a series color field | `split-bars` Colors = bar's row (one color, per bar, highlight), no Legend. `range` Colors = one color only. |
| 13 | `MAX_SERIES` 20, `ColorsSection.tsx:14` | Same | Kept. |
| 14 | `e2e/color-history.spec.ts` covers one undo step per pick | No such file. `SeriesColor.browser.test.tsx:40-101` covers it | 3/c renames that file's labels (below); it stays the cover. |
| 15 | Readers derive the bar spacing default | Engine default band padding is 0.2 (`openchart-engine/dist/index.js` near `:10014`, `channel.scale?.padding ?? 0.2`); line default `LINE_STROKE_WIDTH = 2` (`:12134`) | Readers return 20 (%) and 2 (px) when the spec has none. |
| 16 | RFC 06 phase 2 retires `mark.setAreaComparison` and `sorting.setCategoryOrder` (skeleton: lane 3/d) | `MarkSection.tsx:44` and `SortingSection.tsx:40` call them and are rewritten only in phase 5; retiring them in 3/d breaks typecheck on 3/c's and 3/d's branches (`TypedOperationCall`) | 3/d adds `mark.setStack` and `sorting.setOrder` beside them. A phase 5 cleanup commit (orchestrator, after 5/a and 5/b merge) deletes both old ops, `withAreaComparison`, `withCategoryOrder`, their metadata entries and the tests the RFC names. |
| 17 | `ui/MultiSelect` for highlighting several series (phase 5 5/b) | The boards draw it differently (boards item 3) | No MultiSelect in 06. Highlight UI ships whole in 2c. |
| 18 | Axis setters "spread existing objects" | `withAxisShown` writes `axis: {}` (drops `labelAngle`, `refine-chart-spec.ts:52-54`); `labels.setDataLabels('none')` writes `labels: false` | Out of scope; `touches` for these cover the whole object so the round trip states the real contract. Listed as known loss, not fixed. |
| 19 | `axis.setFormat` message "“format” is not a number format, such as ,.1f." | Board `Pickers` quotes the value: "“.1%%” is not a number format, such as ,.1f." | Board wins: `` `“${format}” is not a number format, such as ,.1f.` `` (phase 3 labels, phase 5 axis). |
| 20 | Axis prefix gated until E3 | This sprint ships E3 (OpenChart 9.4.0 at phase 5) | The Axis prefix field is enabled; the board help "Axis prefixes arrive with a later engine release." (Main, Selected, RenderError renders) is dropped. `axis.setAffixes` has no pre-E3 refusal. |
| 21 | Engine line refs `index.d.ts` against 9.2.2 | 9.3.0 core: `SUPPORTED_SCHEME_NAMES :7477`, `buildD3Formatter :8008`, `buildTemporalFormatter :8049`, `contrastRatio :7335`, `CATEGORICAL_EXTENDED_PALETTE :7453`, `ElementRef :6691`, `LegendConfig :4521`, `LabelConfig :4500`, `SeriesStyle :4664` | Briefs cite names, not lines. |

#### RFC versus boards (board wins for layout and copy, RFC for behavior)

1. Sections: the RFC says "Axes"; every board draws two sections, "Horizontal axis" and "Vertical axis". `SECTION_ORDER` keeps `'axes'`; `RefineSections` renders it as those two sections (x first), each only when the channel exists.
2. Colors mode control: Main/Selected/Pickers (bar, column) use a Segmented named "Color by" with "Bars" and "Highlight", even on a column chart. RefineHighlight (lines) uses a Segmented named "Color mode" with "Series" and "Highlight". Both kept, by chart: bar-style charts ("Color by") versus series charts ("Color mode").
3. Highlight several: RFC says a multi-select listbox; RefineHighlight draws one checkbox row per series ("Highlight Amazon", ...) with help "Ticked series keep their color and the rest are drawn in gray."; Main draws a single "Highlighted bar" select for bars. Board wins: checkboxes on series charts, a single Select on bar-style charts.
4. Highlighted row swatch: RefineHighlight shows an editable swatch button on the ticked series. Without E2 an edited color writes `scale.range`, which turns highlight off. Until phase 8 (E2) the ticked row shows a non-interactive swatch (`role="img"`, name "Amazon color, #b0518f"); muted rows show the gray square named "Apple is muted".
5. "Highlight color" row (Main, bars): drawn as static "Theme highlight" with help "The highlight uses the theme’s color for now." Kept as static text in phase 3 (RFC open decision 3 said drop it; the board is newer). phase 8 makes it a control with E2.
6. Label rows: Main has "Show value labels" switch, a "Placement" select, "Prefix" ("Label prefix") and "Suffix" ("Label suffix") rows. RefineBars has "Show values" switch, a Segmented "Label placement" (Automatic, Inside, Outside), and "Around values" with two inputs named "Prefix" and "Suffix" plus the example line. RefineVariants-3 (donut) has "Show values" and a "Label format" select. Decision: RefineBars layout for bar types, RefineVariants-3 for arcs. Decided here, but listed for the user.
7. Legend position: `LegendPosition` has 6 values; RefineBars shows a Segmented "Legend position" with Automatic, Top, Right, Bottom. The operation takes all 6 plus `auto`; the UI shows 4, plus the authored value as a fifth segment only when the spec holds `top-left`, `bottom-right` or `inline`.
8. Line style: RefineHighlight shows Solid and Dashed only; `SeriesStyle.lineStyle` also has `dotted`, and the revenue sample uses it (Alphabet). UI shows Solid, Dashed, plus Dotted only when that series is dotted.
9. Line width: RFC has a chart-wide `lines.setWidth`; the board shows a width per series ("Amazon line width", px). Series lines use `lines.setSeriesStyle`; a line with no series shows one "Line width" row on `lines.setWidth`.
10. Sorting: the board has a Segmented "Bar order" (Data, Value, Name, By hand), a grid "Bar order, top first" with handles "Move Nevada", help "Drag a handle to reorder. With the keyboard: Enter, then the arrow keys, then Enter.", and a "Reverse the order" checkbox. Reverse is enabled for Value and Name only (it maps to `descending`); disabled for Data and By hand.
11. Spacing slider: board names "Bar spacing" / "Column spacing" and the paired number "Bar spacing in percent". `ui/Slider` names the number "<label> value". The primitive keeps its naming (one rule for every slider); listed for the user.
12. Section summaries (`Section` `meta`) differ per board ("Series, theme palette", "Series, 5 lines", "Amazon selected", "2020 highlighted"). One formula per section is fixed in each brief; "N highlighted" wins over "selected" (three boards to one).
13. Swatch naming: boards name series swatches "Amazon color" (hex "Amazon color hex"); today's code says "Color for Amazon" and the hex input is named exactly the label (`ColorField.tsx:7-9`). Labels become "<name> color"; the hex input keeps `ColorField`'s exact-label rule.


## Contracts

Each phase's scaffold commit writes the contracts it names below; later phases add theirs in their own scaffold.

### RFC 07 contracts


```ts
// src/core/operations/annotation-input.ts (phase 1 scaffold, moved from annotate.ts and implemented)
export function anchorOf(chart: ChartSpec, axis: 'x' | 'y', typed: string): string | number; // unchanged body, messages "Enter an anchor value." / "Use a numeric anchor on a numeric axis."
export function requireChart(project: StudioProject): ChartSpec; // "This edit requires a chart."
export function readAnnotationRef(input: unknown, field?: 'ref'): Extract<ChartRef, { kind: 'annotation' }>; // "“ref” must name an annotation."
export function noteLabel(text: string): string; // '' -> 'the note', else 'the note “…”'
/** "2021-03-01" for an ISO date-time string, String(value) otherwise. */
export function anchorText(value: string | number): string;
/** The one note with `id` and its index. @throws OperationRefusedError "There is no note with id “…” in this chart." / "More than one note has the id “…”." */
export function findNote(chart: ChartSpec, id: string): { note: Annotation; index: number };
/** The axis a typed Line or Range uses: line 'y' when y is quantitative, else 'x' when x is quantitative or temporal; range 'x' when x is quantitative or temporal, else 'y' when y is; undefined when neither axis is quantitative or temporal. */
export function noteAxes(chart: ChartSpec): { line?: 'x' | 'y'; range?: 'x' | 'y' };

// src/core/operations/annotate.ts (phase 1 scaffold widens the type; 1/a implements)
export interface AnnotationDraft {
  kind: 'text' | 'range' | 'refline';
  axis: 'x' | 'y';          // refline and range: the axis; text: ignored
  x: string; y: string;     // text: both; refline: the one named by axis
  start?: string; end?: string; // range only, on `axis`
  text: string;             // text note's text, or the range/line label
}
export function altTextOf(spec: SupportedSpec): string; // a11y.description ?? description ?? '' for a chart; '' for table/map

// src/core/chart-ref.ts (phase 1 scaffold)
/** The engine element for `ref` in `spec`: an annotation ref by id -> { type: 'annotation', index, id, path: `/annotations/${index}` } when exactly one note has the id; chrome -> { type: 'chrome', key, path: `/chrome/${key}` }; legend -> { type: 'legend', path: '/legend' }; anything else or no match -> null. */
export function elementFromRef(ref: ChartRef, spec: SupportedSpec): ElementRef | null;

// src/editor/state/state.ts + selection.ts (phase 1 scaffold, implemented)
// EditorState gains:
selectedPart: ChartRef | null; // initial null; cleared by chartOpened and imported
unplaced: string[];            // ids of notes not drawn; initial []; cleared by chartOpened and imported
// EditorAction gains:
| { type: 'partSelected'; part: ChartRef }
| { type: 'partDeselected'; part: ChartRef }   // clears only when equal to selectedPart
| { type: 'placementReported'; ids: string[] } // keeps state identity when ids equal unplaced element-wise
// src/editor/state/selection.ts exports, beside EMPTY_SELECTION:
export function samePart(a: ChartRef | null, b: ChartRef | null): boolean; // formatRef equality, null-safe
export const partReducers: { partSelected; partDeselected; placementReported } satisfies Partial<ActionReducers>;
// partSelected returns `state` unchanged when samePart(state.selectedPart, part).

// src/editor/canvas/Preview.tsx (phase 1 scaffold adds types; phase 3 scaffold implements)
export interface PreviewHandle {
  export(...): ...; clearSelection(): void;
  /** Select `element` on a chart in edit mode, or deselect with null. No-op for tables, maps, a read mount, or an element not drawn. */
  select(element: ElementRef | null): void;
}
interface PreviewProps { // additions; charts only, ignored for tables and maps
  onSelect?: (element: ElementRef) => void;   // edit mount only
  onDeselect?: (element: ElementRef) => void; // edit mount only
  onDrawn?: (layout: ChartLayout) => void;    // after every successful mount, update, and data-oc-render-gen change
  selectedElement?: ElementRef | null;        // passed as MountOptions.selectedElement on an edit mount
}

// src/editor/canvas/selection-route.ts (phase 3 scaffold, implemented) — the onSelect routing. RFC 06's phase 7 lane owns it in phase 7.
export interface PartRoute { part: ChartRef; tab?: VisualizeTab } // tab: navigate there when the route is on another tab
export function routeSelection(element: ElementRef, spec: SupportedSpec, route: EditorRoute): PartRoute | null;
// phase 3: on route visualize/annotate, an element whose refFromElement is an annotation ref -> { part }; everything else -> null.

// src/core/annotation-placement.ts (1/b)
/** Ids (non-empty, in spec order) of `chart.annotations` whose index is not a specIndex in layout.annotations, any layout.facet.panels[].annotations, or layout.chrome.footnotes. Notes without an id are skipped. */
export function unplacedAnnotationIds(chart: ChartSpec, layout: ChartLayout): string[];
```

Operations (all through `apply`/`applyInDialog`; registry entries by scaffolds):

| Operation | Lane | Input | Refusals (exact) | Undo labels |
| --- | --- | --- | --- | --- |
| `text.set` | 1/a (labels only) | unchanged | unchanged | `CHROME_NAMES`: subtitle "the description", footer "the notes"; e.g. "Set the description to “…”", "Clear the notes", "Set the byline to “…”" |
| `text.setAltText` | 1/a | `{ text: string }` | table/map: `OperationRefusedError` "Alt text applies to charts. Tables and maps describe themselves." | "Set the alt text"; empty text "Use automatic alt text" |
| `annotation.add` | 1/a | `{ draft: AnnotationDraft }`; writes no `responsive` | existing "Enter text for the annotation.", anchor refusals; range with blank start or end: "Enter both ends of the range."; range or refline on a chart where `noteAxes(chart)` has no `range`/`line`: "Range and Line need an axis of numbers or dates. Text notes still work."; `start`/`end` missing from input on a range: `OperationInputError` "“draft.start” must be text." (readString's message) | text "Add the note “Peak”"; range "Add the range “Recession”"; refline "Add a line at 300" (anchor as typed, trimmed) |
| `annotation.update` | 1/b | `{ ref, changes }`, changes any of `text`, `label`, `x`, `y`, `x1`, `x2`, `y1`, `y2` (strings, as typed), `connector: boolean`, `phone: 'show' \| 'notes'` | parse: empty changes `OperationInputError` "“changes” must name at least one field to change."; run: wrong field for the type, `OperationInputError`: "“changes.text” applies to text notes.", "“changes.label” applies to ranges and lines.", "“changes.x” applies to text notes and vertical lines.", "“changes.y” applies to text notes and horizontal lines.", "“changes.x1” applies to ranges." (same for x2, y1, y2), "“changes.connector” applies to text notes."; `findNote` refusals; anchors via `anchorOf` (x, x1, x2 on the x axis; y, y1, y2 on y) | only anchors: "Move the note “…”"; only `phone: 'show'`: "Show the note “…” on phones"; only `phone: 'notes'`: "Let the note “…” move below the chart on phones"; only `connector: true`: "Draw a connector for the note “…”"; only `connector: false`: "Remove the connector from the note “…”"; anything else "Edit the note “…”" ("the note" when unlabeled; named from the note before the change) |
| `tooltip.set` | 1/b | `{ fields: { field: string; title?: string; format?: string }[] }` | table/map: "Tooltips apply to charts."; field not in `encodingFields(spec)`: "There is no column “…”."; repeated: "“…” is listed twice." | `Show ${namesText(fields)} in tooltips` ("Show year and revenue in tooltips"); empty list "Use the default tooltip" |
| `canvas.edit` | 7/a | the append accepts `range` and `refline` | range with no anchors: "A range needs a start and an end."; append of another type: "Notes on the canvas are text, ranges or lines." | "Add the range “…”" ("Add the range" unlabeled), "Add a line at 2021-03-01" |
| `text.setSourceLink` | 7/b | `{ url: string }` | not http(s): "Use a link that starts with http:// or https://."; no source text: "Enter a source name before its link." | "Set the source link", "Remove the source link" |

Semantics: `text.setAltText` writes `a11y: { ...a11y, description: text }` and deletes top-level `description`; empty deletes `a11y.description` (and `a11y` when it becomes `{}`) and `description`. `annotation.update`: `connector: false` writes `false`; `true` deletes the key when current is `undefined`, `true` or `false`, otherwise leaves it (an authored object, `'curve'`, `'straight'`, `'drop-line'`). `phone: 'show'` writes `responsive: false`; `'notes'` deletes `responsive`. Empty `text`/`label` strings are written as given. `tooltip.set` writes `encoding.tooltip` as an array of `{ ...fieldChannel(spec, field), title?, format? }` (title/format omitted when empty); an empty list deletes `encoding.tooltip`. `namesText` is `src/core/replace-notice.ts:9`.


### RFC 06 contracts


    src/
      core/refine/controls.ts           RefineControl, SECTION_ORDER, SETTING_NAMES, refineOf, requireRefineOperation, REFINE_CONTROLS (scaffold, implemented)
      core/refine/readers.ts            readers moved from chart-options.ts (1/c)
      core/refine/chart-controls.ts     controls for ops in refine-chart.ts (1/c; 3/d adds sorting.setOrder)
      core/refine/color-controls.ts     controls and readers for refine-colors.ts (1/d)
      core/refine/legend-label-controls.ts  legend controls (1/d); label controls (3/d)
      core/refine/mark-controls.ts      stack, spacing, lines (stub `{}`; 3/d)
      core/refine/axis-scale-controls.ts  range, ticks, grid, affixes, swap (stub `{}`; 5/c)
      core/refine/palettes.ts           PALETTES, paletteSwatches (1/d)
      core/operations/refine-chart-edit.ts  chartEdit, axisEdit, axisInput, AXES, AXIS_NAMES, Axis (scaffold, moved, implemented)
      core/operations/refine-colors.ts  colors.setField, colors.setSeriesColor (moved by scaffold); new color ops (1/d)
      core/operations/refine-legend-labels.ts  legend ops (1/d); label ops (3/d)
      core/operations/refine-marks.ts   stub (3/d)
      core/operations/refine-axis-scale.ts  stub (5/c)
      test/fixtures/refine-projects.ts  refineProject(type) for every gallery chart type (scaffold, implemented)
      test/json-pointers.ts             changedPointers, isTouched (phase 3 scaffold, implemented)

#### `src/core/refine/controls.ts` (phase 1 scaffold, implemented, ~120 lines)

```ts
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { RefineSection } from '../chart-types/types';
import type { OperationName } from '../operations/types';
import type { StudioProject } from '../project';
import type { SupportedSpec } from '../spec-kind';

/** How the round trip and the panel read one operation back from a spec. */
export interface RefineControl<I = unknown> {
  /** The control's value in the operation's parsed input shape; axis, ref and the like are taken from `input`. */
  read(chart: ChartSpec, input: I): I;
  /** RFC 6901 pointers the operation may change for `input`; a changed pointer is allowed when it equals one or lies under one. */
  touches(chart: ChartSpec, input: I): readonly string[];
}

/** Section render order. 'axes' renders as "Horizontal axis" then "Vertical axis". */
export const SECTION_ORDER: readonly RefineSection[] =
  ['axes', 'colors', 'labels', 'bars', 'lines', 'areas', 'slices', 'points', 'sorting', 'legend'];

/** The subject of the refusal sentence for every operation any phase lists. */
export const SETTING_NAMES: Readonly<Record<string, string>>;

/** Every listed operation's control, keyed by name. */
export const REFINE_CONTROLS: Readonly<Record<string, RefineControl<unknown>>> = {
  ...CHART_CONTROLS, ...COLOR_CONTROLS, ...LEGEND_LABEL_CONTROLS, ...MARK_CONTROLS, ...AXIS_SCALE_CONTROLS,
};

/** The spec's derived type's Refine list in SECTION_ORDER; [] for custom, map, table and non-charts. */
export function refineOf(spec: SupportedSpec): readonly { section: RefineSection; operations: readonly OperationName[] }[];

/**
 * Refuses an operation the chart's derived type does not list. Returns without refusing for a
 * custom chart (validateSpec is the check) and for a table or map (the operation's own chart
 * check refuses). Reads `deriveChartType(project.spec)`, never `project.chartType`.
 * @throws {OperationRefusedError} `${SETTING_NAMES[name]} does not apply to ${a|an} ${label}.`
 * @throws {Error} When `name` has no SETTING_NAMES entry (a bug: a listed op with no name).
 */
export function requireRefineOperation(project: StudioProject, name: OperationName): void;
```

Imports: `chartTypeMetadata` from `../chart-types/metadata` (not the registry, which imports every family), `deriveChartType` and `CHART_TYPE_LABELS` from `../chart-type`, `chartOf` from `../spec-kind`, `OperationRefusedError` from `../operations/types`. It imports no operation module (operations import it). Label text: `CHART_TYPE_LABELS[type].toLowerCase()`, article `an` when it starts with a, e, i, o or u.

`SETTING_NAMES` (all phases, written once):

| Operation | Name | Operation | Name |
| --- | --- | --- | --- |
| axis.setTitle | Axis title | mark.setStack | Stack mode |
| axis.setShown | Axis visibility | bars.setSpacing | Bar spacing |
| axis.setFormat | Axis format | lines.setWidth | Line width |
| axis.setZeroBaseline | Zero baseline | lines.setSeriesStyle | Line style |
| labels.setEndpointLabels | Endpoint labeling | sorting.setOrder | Sorting |
| labels.setDataLabels | Value labeling | axis.setRange | Axis range |
| labels.setFormat | Label format | axis.setTickCount | Tick count |
| labels.setPlacement | Label placement | axis.setGrid | Grid |
| colors.setSeriesColor | Color per series | axis.setAffixes | Axis prefix and suffix |
| colors.setPalette | Palette choice | axis.swap | Swapping axes |
| colors.setSingleColor | One color | axis.setScaleType | Log scale |
| colors.setHighlight | Highlight | axis.setTickStep | Tick interval |
| legend.setPosition | Legend position | colors.setByValue | Color by value |
| legend.setShown | Legend visibility | lines.setInterpolation | Line interpolation |
| mark.setAreaComparison | Area comparison | lines.setPoints | Point symbols |
| sorting.setCategoryOrder | Category sorting | labels.setHighlightedOnly | Labels on highlighted only |
| labels.setEndpointAffixes | Endpoint label prefix and suffix | colors.setHighlightColor | Highlight color |

("Axis prefix and suffix does not apply to a pie chart." reads oddly but is never reachable from the panel; kept singular verb for one sentence shape.)

#### Declarations (`src/core/chart-types/metadata.ts`)

Shared arrays at the top of `metadata.ts`. phase 1 values (scaffold 1):

```ts
const AXES = ['axis.setTitle', 'axis.setShown', 'axis.setFormat', 'axis.setZeroBaseline'] as const;
const VALUE_LABELS = ['labels.setDataLabels'] as const;
const END_LABELS = ['labels.setEndpointLabels'] as const;
const BAR_COLORS = ['colors.setSingleColor', 'colors.setSeriesColor', 'colors.setPalette', 'colors.setHighlight'] as const;
const SERIES_COLORS = ['colors.setSeriesColor', 'colors.setPalette', 'colors.setSingleColor', 'colors.setHighlight'] as const;
const SLICE_COLORS = ['colors.setSeriesColor', 'colors.setPalette', 'colors.setHighlight'] as const;
const STACK_COLORS = SLICE_COLORS; // stacked and grouped bars and columns: no one-color row
const SORTING = ['sorting.setCategoryOrder'] as const;
const LEGEND = ['legend.setPosition', 'legend.setShown'] as const;
```

| Type ids | axes | colors | labels | type section | sorting | legend |
| --- | --- | --- | --- | --- | --- | --- |
| bar, column, split-bars | AXES | BAR_COLORS | VALUE_LABELS | (phase 3 bars) | SORTING | — |
| stacked-bar, grouped-bar, stacked-column, grouped-column | AXES | STACK_COLORS | VALUE_LABELS | (phase 3 bars) | SORTING | LEGEND |
| lollipop, dot | AXES | SERIES_COLORS | VALUE_LABELS | — | SORTING | LEGEND |
| range | AXES | ['colors.setSingleColor'] | VALUE_LABELS | — | SORTING | — |
| line | AXES | SERIES_COLORS | END_LABELS | (phase 3 lines) | — | LEGEND |
| area, stacked-area | AXES | SERIES_COLORS | END_LABELS | areas: ['mark.setAreaComparison'] | — | LEGEND |
| pie, donut, election-donut | — | SLICE_COLORS | VALUE_LABELS | — | — | LEGEND |
| histogram | AXES | ['colors.setSingleColor'] | VALUE_LABELS | — | — | — |
| point | AXES | SERIES_COLORS | VALUE_LABELS | — | — | LEGEND |
| table | `refine: []` | | | | | |

phase 3 scaffold appends: bar-type labels `labels.setFormat`, `labels.setPlacement`; lollipop, dot, range, pie, donut, election-donut labels `labels.setFormat`; bars section `bars.setSpacing` on bar, column, split-bars, and `mark.setStack`, `bars.setSpacing` on the four stacked/grouped types; lines section `lines.setWidth`, `lines.setSeriesStyle` on line; areas `mark.setStack` beside `mark.setAreaComparison`; `sorting.setOrder` after `sorting.setCategoryOrder` wherever SORTING appears. phase 5 scaffold appends AXES `axis.setRange`, `axis.setTickCount`, `axis.setGrid`, `axis.setAffixes`, and `axis.swap` on point and dot; the phase 5 cleanup removes `mark.setAreaComparison` and `sorting.setCategoryOrder`. phase 8 appends its own (outline).

Not listed by any type, not guarded, no Refine control: `axis.setField`, `axis.setIntervalEndpoint`, `colors.setField`, `mark.setSmallMultiples` (scripts and the assistant keep them; Columns owns the fields and small multiples).

#### `src/test/fixtures/refine-projects.ts` (phase 1 scaffold, implemented)

```ts
/** A project of `type` built through chartType.choose, with JSON-authored extras the setters must keep. @throws {Error} When the build is refused. */
export function refineProject(type: Exclude<GalleryTypeId, 'table'>): StudioProject;
```

Data: `categoryRows` = `{company:'Acme',region:'North',revenue:20,profit:5}`, `{company:'Beta',region:'South',revenue:30,profit:8}`, `{company:'Core',region:'North',revenue:40,profit:12}`; `seriesRows` = years `2023-01-01`, `2024-01-01` by companies `Acme`, `Beta` with revenue 20, 30, 25, 35 and region North, South, North, South. Assignments: bar, column, lollipop, dot `{labels:[company],values:[revenue]}` on categoryRows (lollipop, dot with no Group by); range `{labels:[company],values:[revenue],end:[profit]}`; pie, donut, election-donut `{labels:[company],values:[revenue]}`; histogram `{values:[revenue]}`; point `{x:[revenue],y:[profit],groupBy:[region]}`; stacked-bar, grouped-bar, split-bars, stacked-column, grouped-column `{labels:[year],values:[revenue],groupBy:[company]}` on seriesRows; line, area, stacked-area the same. After the build, it adds through `updateSpec`: `labels: { color: '#333333' }`, `legend: { columns: 2 }`, `seriesStyles: { Other: { opacity: 0.5 } }`, and `axis.labelAngle: -45` on the value channel (x for horizontal, y otherwise; none for arcs). The scaffold asserts once, in `controls.test.ts`, that `deriveChartType` of each fixture is its own type.


## Phases

### Phase 1: alt text, byline and range notes; note and tooltip operations; Refine declarations, guard, color and legend operations

Demo: this is a foundation phase; most of its operations get their UI in phases 3 and 5. What a user sees: `bun run dev`, revenue sample, Visualize, Annotate: the Text section has Byline and Alt text, and after writing alt text Publish drops the "Alt text is automatic" advice. Everything else is shown by `bun run test -- src/core/refine src/core/operations src/core/annotation-placement src/core/chart-types/carry-over`, including the refusal "Axis title does not apply to a pie chart." for `axis.setTitle` on a pie.
Depends on: none
Scaffold: 529ee36
Tag: ra-phase-1
Test cases: see the 07 and 06 test case lists below; the scaffold writes them as failing tests.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/core/operations/annotate.ts, src/core/chart-ref.ts, src/steps/visualize/annotate/TextSection.tsx, src/steps/visualize/annotate/text-summary.ts, src/steps/publish/ChecksSection.tsx, src/steps/publish/PublishStep.tsx, src/core/evaluation/cases/alt-text-round-trip.json, src/core/evaluation/cases/range-note.json, src/steps/visualize/annotate/text-regressions.browser.test.tsx | contracts, src/core/operations/annotation-input.ts, src/steps/DraftTextField.tsx, src/ui/Field.tsx, src/ui/Section.tsx, plans/design/mocks/AnnotateVariants.dc.html, plans/design/renders/AnnotateVariants-6.png, plans/design/mocks/Publish.dc.html, plans/design/renders/Publish.png, plans/design/renders/PublishHosted-1.png, src/core/replace-notice.ts (`namesText`) | src/core/operations/annotate.test.ts, src/steps/visualize/annotate/annotations.test.ts, src/steps/visualize/annotate/AnnotateTab.browser.test.tsx, src/steps/visualize/annotate/annotate-operations.browser.test.tsx, src/steps/publish/checks-alt-text.browser.test.tsx, src/steps/visualize/PhoneSheet.browser.test.tsx, src/core/evaluation/run.test.ts | gpt-6.1-terra | merged |  | listed tests and `bun run typecheck` pass; screenshots of the Text section open (1280 wide, revenue) and Publish Checks, checked by the orchestrator against AnnotateVariants-6.png (minus Source link) and Publish.png |
| b | M | src/core/operations/annotation-update.ts, src/core/operations/tooltip.ts, src/core/annotation-placement.ts, src/core/chart-types/carry-over.ts, src/core/evaluation/cases/tooltip-set.json, src/core/operations/annotation-update-regressions.test.ts | contracts, src/core/operations/annotation-input.ts, src/core/composition.ts, src/core/replace-notice.ts | src/core/operations/annotation-update.test.ts, src/core/operations/tooltip.test.ts, src/core/annotation-placement.test.ts, src/core/chart-types/carry-over.test.ts, src/core/evaluation/run.test.ts | gpt-6.1-sol | merged |  | listed tests and `bun run typecheck` pass |
| c | M | src/core/refine/readers.ts, src/core/refine/chart-controls.ts, src/core/operations/refine-chart.ts, src/core/operations/refine-chart.test.ts, src/core/operations/refine-chart.regressions.test.ts, src/steps/visualize/refine/chart-options.ts, src/steps/visualize/refine/chart-options.test.ts, src/steps/visualize/refine/AxisSection.tsx, src/steps/visualize/refine/LabelsSection.tsx, src/steps/visualize/refine/MarkSection.tsx, src/steps/visualize/refine/SortingSection.tsx, src/core/refine/controls-regressions.test.ts | contracts, src/core/refine/controls.ts, src/core/chart-types/metadata.ts, src/core/operations/refine-chart-edit.ts, src/core/operations/refine-chart-spec.ts | src/core/refine/readers.test.ts, src/core/operations/refine-guard.test.ts, src/core/refine/controls.test.ts | gpt-6.1-terra | merged |  | `bun run test -- src/core/refine src/core/operations/refine-chart src/core/operations/refine-guard src/steps/visualize/refine src/core/evaluation` and `bun run typecheck` pass |
| d | M | src/core/operations/refine-colors.ts, src/core/operations/refine-legend-labels.ts, src/core/refine/color-controls.ts, src/core/refine/legend-label-controls.ts, src/core/refine/palettes.ts, src/core/series-style.ts, src/core/series-style.test.ts, src/core/operations/refine-colors-regressions.test.ts | contracts, src/core/refine/controls.ts, src/core/chart-types/shape.ts, src/core/operations/refine-chart-edit.ts, src/core/operations/define.ts, src/core/operations/refine-chart-spec.ts (`checkedEncoding`), src/core/series-style.ts (`seriesNames`, `seriesColors`), src/core/operations/define.ts (`readOneOf`), `resolveTheme`/`resolveSchemeName` from @opendata-ai/openchart-core | src/core/operations/refine-colors.test.ts, src/core/operations/refine-legend-labels.test.ts, src/core/evaluation/run.test.ts | gpt-6.1-sol | merged |  | `bun run test -- src/core/operations/refine-colors src/core/operations/refine-legend-labels src/core/series-style src/core/evaluation src/steps/visualize/refine/SeriesColor src/steps/visualize/refine/refine-operations` and `bun run typecheck` pass |

#### Scaffold for phase 1 (one commit, the orchestrator)

RFC 07 items, then RFC 06 items. Typecheck and lint pass; the listed tests fail only where a lane makes them pass.

#### phase 1 scaffold (07 part)
1. `src/core/operations/annotation-input.ts`: move `anchorOf`, `requireChart`, `readAnnotationRef`, `noteLabel` out of `annotate.ts` unchanged; add `anchorText`, `findNote`, `noteAxes` (implemented, JSDoc). `annotate.ts` imports them; `annotation.remove` uses `findNote` (same messages). Widen `AnnotationDraft` (contract); `annotationFrom` throws `new Error('not implemented')` for `kind: 'range'` only. Add `altTextOf` stub returning `''`.
2. Stubs: `src/core/operations/annotation-update.ts` exporting `annotationUpdateOperations` with `annotation.update` defined (parse implemented per contract, `run` throws "not implemented", label stub), `src/core/operations/tooltip.ts` exporting `tooltipOperations` likewise, `src/core/annotation-placement.ts` stub; in `annotate.ts` define `text.setAltText` with `run` throwing "not implemented". Registry: append `annotationUpdateOperations` and `tooltipOperations` after `annotateOperations` in `AREA_OPERATIONS` (`registry.ts:28-48`).
3. `chart-ref.ts`: `elementFromRef` implemented, with cases in `src/core/chart-ref.test.ts`.
4. Editor state: fields, actions and `partReducers` (contract), spread into `reducers` (`state.ts:279-284`); `chartOpened`/`imported` clear `selectedPart` and `unplaced`. Cases in `state-ui.test.ts`: partSelected sets; repeated partSelected keeps identity; partDeselected with a different ref keeps it, with the same ref clears; placementReported equal ids keeps identity; chartOpened clears both; add the three actions to the frozen-state action list (`:181-210`). `state.test.ts:9-31` gains `selectedPart: null, unplaced: []`.
5. `Preview.tsx`: contract types; handle `select()` body `{}` with a comment "implemented in the phase 3 scaffold".
6. Failing tests (lane-owned files below), including rewrites of existing tests: `annotate.test.ts` (`:16` drop `responsive`, `:23-33` label "Set the description to “The latest estimates”"); `annotations.test.ts` `annotationFrom` expectations without `responsive`; `annotate-operations.browser.test.tsx:40-58` label "Set the description to …"; `AnnotateTab.browser.test.tsx:35-40` "Source" → "Source name"; `PhoneSheet.browser.test.tsx:90` becomes `sectionHead(studio, 'Text Title, description, notes and 1 more')` (the helper matches the exact name, which now includes the meta).
7. Typecheck, lint; record SHA.

#### phase 1 test cases
- (1/a, node `annotate.test.ts`) `text.setAltText` "Sales over time" on revenue writes `a11y.description` and removes a top-level `description`, label "Set the alt text"; empty removes both and an `a11y` left empty, label "Use automatic alt text"; on a table refuses "Alt text applies to charts. Tables and maps describe themselves."; `altTextOf` reads `a11y.description` over `description`.
- (1/a) `annotation.add` text note has no `responsive` key (whole note asserted); range `{ kind: 'range', axis: 'x', start: '2020-01-01', end: '2021-06-01', text: 'Recession' }` on revenue gives `{ id, type: 'range', x1: '2020-01-01', x2: '2021-06-01', label: 'Recession' }`, label "Add the range “Recession”"; range on y numeric axis gives numbers; blank end refused "Enter both ends of the range."; refline label "Add a line at 300"; range on a pie refused "Range and Line need an axis of numbers or dates. Text notes still work."
- (1/a) `text.set` labels: subtitle "Set the description to “…”", footer "Clear the notes", byline "Set the byline to “Jane Doe”".
- (1/a, evaluation cases) `src/core/evaluation/cases/alt-text-round-trip.json` (set then clear returns the original project), `range-note.json` (add a range; pointers `/spec/annotations/0` whole).
- (1/a, browser `AnnotateTab.browser.test.tsx`) Title, Description, Notes, Source name, Byline, Alt text each commit one undo step on blur and all read back together (`chrome.byline`, `a11y.description` in `readDocument`); Byline placeholder "Name or desk" and help "Shown in the footer when filled in."; Notes placeholder "Method, caveats or definitions, shown under the chart"; Alt text placeholder equals `generateAltText(revenueSpec, revenueSpec.data)`; after writing "Revenue for five companies", the preview has an element labelled with that text and none labelled `Line chart showing Amazon pulls away…`; after clearing, the generated label returns (assert it was gone first); a project seeded with top-level `description: 'Seeded alt'` shows "Seeded alt" in the field; on a table the Alt text field is absent and the other fields show; Text head meta on the revenue sample is "Title, description, notes and 1 more", and "Title" alone after clearing the others.
- (1/a, browser `src/steps/publish/checks-alt-text.browser.test.tsx`) revenue on Publish shows "Alt text is automatic. Write one in Annotate." with "Advice" and "Open Annotate"; "Open Annotate" opens `#/visualize/annotate`; after writing alt text the row is gone (assert present first); a table never shows it; "N open" count unchanged by the row.
- (1/a, browser) alt text survives a type switch: write alt text, Chart type → Column, back to Annotate: same text (`ChartTypeTab`-free; in `AnnotateTab.browser.test.tsx`).
- (1/b, node `annotation-update.test.ts`) every refusal and label in the operations table; text, anchors, connector and phone changes asserted as the whole note; `connector: true` on `'curve'` keeps `'curve'`, on `false` deletes the key; `phone: 'show'` writes `responsive: false`, `'notes'` deletes it; range `x1` on a temporal axis kept as typed string; a quantitative `y` "lots" refused and the project unchanged.
- (1/b, node `tooltip.test.ts`) `[{ field: 'year' }, { field: 'revenue', title: 'Revenue ($bn)', format: '$,.0f' }]` writes `[{ field: 'year', type: 'temporal' }, { field: 'revenue', type: 'quantitative', title: 'Revenue ($bn)', format: '$,.0f' }]`, label "Show year and revenue in tooltips"; empty list deletes `encoding.tooltip`, "Use the default tooltip"; "There is no column “rate”."; "“year” is listed twice."; table refused "Tooltips apply to charts."; an authored transform output counts as a column.
- (1/b, node `annotation-placement.test.ts`) plain layout: note 2 of 3 with no resolved entry → `['n2']`; a note only in `chrome.footnotes` is placed; faceted layout uses panel annotations; notes without ids skipped. Layouts come from `compileChart` on real specs (revenue with a note at `y: 5000`, out of domain), not hand-built objects.
- (1/b, node `carry-over.test.ts`) through `chartType.choose`: Line with top-level `description: 'Alt'` → Stacked area keeps it; tooltip `[year, revenue]` survives Line → Stacked area whole; a tooltip channel on `average`, a chart `transform` output the switch keeps, is kept; a tooltip channel on `gone`, a field absent from data (seeded with `updateSpec`), is dropped and the other channels kept in order.
- (1/b, evaluation case) `tooltip-set.json`.


#### Scaffold brief items (06)

1. `src/core/operations/refine-chart-edit.ts`: move from `refine-chart.ts` unchanged, exported with JSDoc and `@throws`: `AXES`, `AXIS_NAMES`, `type Axis`, `axisInput(input: unknown): Axis`, `chartEdit(project, edit): StudioProject`, `axisEdit(project, axis, edit): StudioProject`. `refine-chart.ts` imports them.
2. `src/core/operations/refine-colors.ts`: `export const refineColorOperations = [ <colors.setField>, <colors.setSeriesColor> ] as const satisfies readonly AnyOperationDef[];` moved from `refine-chart.ts` with `seriesColorInput`, unchanged. Stub files with empty arrays: `refine-legend-labels.ts` (`refineLegendLabelOperations`), `refine-marks.ts` (`refineMarkOperations`), `refine-axis-scale.ts` (`refineAxisScaleOperations`).
3. `registry.ts`: append `refineColorOperations, refineLegendLabelOperations, refineMarkOperations, refineAxisScaleOperations` after `refineChartOperations` in `AREA_OPERATIONS`.
4. `src/core/operations/define.ts`: add `readStringList(input, field): string[]` (“values” must be a list of text.) and `readNullable<T>(input, field, reader): T | null` (null when the field holds null, else `reader`).
5. `src/core/refine/controls.ts` (above, implemented). Control modules as stubs exporting empty records typed `Readonly<Record<string, RefineControl<unknown>>>`: `chart-controls.ts` (`CHART_CONTROLS`), `color-controls.ts` (`COLOR_CONTROLS`), `legend-label-controls.ts` (`LEGEND_LABEL_CONTROLS`), `mark-controls.ts` (`MARK_CONTROLS`), `axis-scale-controls.ts` (`AXIS_SCALE_CONTROLS`). `readers.ts` and `palettes.ts` as stubs with full signatures throwing `new Error('not implemented')`.
6. `metadata.ts`: the phase 1 declaration table above. Update `types.ts:116` JSDoc to "Refine membership; order comes from SECTION_ORDER in core/refine/controls.ts."
7. `src/test/fixtures/refine-projects.ts` (above).
8. Tests the scaffold writes: `src/core/refine/controls.test.ts` (passing), and failing `src/core/refine/readers.test.ts`, `src/core/operations/refine-guard.test.ts`, `src/core/operations/refine-colors.test.ts`, `src/core/operations/refine-legend-labels.test.ts`. Typecheck and `bun run test -- src/core/operations src/core/refine/controls src/core/evaluation` pass except the failing files.

#### Test cases (phase 1, 06)

`controls.test.ts` (scaffold, passing):
- `SECTION_ORDER` equals the list above.
- `refineOf` for bar lists sections axes, colors, labels, sorting in that order; for line axes, colors, labels, legend; for pie colors, labels, legend; for a custom chart, a map and a table `[]`.
- Every `refineProject(type)` derives to `type`.
- Every operation in every type's list has a `SETTING_NAMES` entry.
- `requireRefineOperation(refineProject('line'), 'colors.setPalette')` returns; on `refineProject('pie')` with `'axis.setTitle'` throws `OperationRefusedError` "Axis title does not apply to a pie chart."; on `refineProject('area')` with `'sorting.setCategoryOrder'`: "Category sorting does not apply to an area chart."; on `refineProject('histogram')` with `'legend.setShown'`: "Legend visibility does not apply to a histogram."
- Stale stored type: `{ ...refineProject('pie'), chartType: 'line' }` with `'axis.setTitle'` still refuses with the pie sentence.
- A custom chart (vertical bar faceted on `column`, which derives `custom`) passes any name; a table project passes any name.
- Field operations are not guarded: `axis.setField` and `colors.setField` apply on a pie fixture through `run()` exactly as before (no `requireRefineOperation` call in them).

`refine-guard.test.ts` (1/c makes it pass): through `run()` from `src/test/fixtures/operation-assertions.ts`, each guarded op in `refine-chart.ts` refuses on one type that does not list it, whole result `{ ok:false, reason:'refused', message }`:
- `axis.setTitle` `{axis:'x',title:'T'}` on pie: "Axis title does not apply to a pie chart."
- `axis.setShown` on donut: "Axis visibility does not apply to a donut chart."
- `axis.setFormat` on election-donut: "Axis format does not apply to an election donut chart."
- `axis.setZeroBaseline` on pie: "Zero baseline does not apply to a pie chart."
- `labels.setEndpointLabels` `{choice:'on'}` on bar: "Endpoint labeling does not apply to a bar chart."
- `labels.setDataLabels` `{choice:'all'}` on line: "Value labeling does not apply to a line chart."
- `mark.setAreaComparison` on line: "Area comparison does not apply to a line chart."
- `sorting.setCategoryOrder` on point: "Category sorting does not apply to a scatter plot."
- Near miss: each of the eight applies on a type that lists it (bar for data labels and sorting, line for endpoint labels, area for comparison).

`readers.test.ts` (1/c): the reader cases now in `src/steps/visualize/refine/chart-options.test.ts:58-115` (endpoint, data labels, zero baseline, category order, area comparison), moved verbatim with imports from `core/refine/readers`.

`refine-colors.test.ts` (1/d), each with `expectEdit` (whole project, exact label) or the exact refusal:
- `colors.setPalette {scheme:'blue'}` on `refineProject('line')`: color scale `{ scheme: 'blue' }` plus any authored `domain` kept, `range` removed; label "Use the Blues palette".
- Palette after highlight: a line with `highlight: ['Acme']`: highlight removed; label "Use the Blues palette and turn off highlight".
- `{scheme:null}`: `scheme` and `range` removed; label "Use the theme palette".
- `{scheme:'neon'}`: reason `input`, message names “scheme”.
- No color field (`refineProject('bar')`): refused "This chart has one color. Color the bars by category first."
- `colors.setSingleColor {color:'#1b7fa3'}` on `refineProject('bar')` built from the bar sample shape (object mark with `fill`): (superseded at lane 1/d: `mark.fill = '#1b7fa3'` and `encoding.color` removed, see the #153 Log entry) other mark keys kept; label "Use one color, #1b7fa3".
- On a line with a series: refused "One color would merge the series. Use Highlight, or remove Group by in Columns."
- Bad hex `'blue'`: input, names “color”.
- `colors.setHighlight {values:['Acme']}` on the line fixture with an authored `scale.range`: `highlight: ['Acme']`, `range` and `scheme` removed; label "Highlight Acme". Two values: "Highlight 2 series". Empty list: highlight key removed; label "Turn off highlight".
- On `refineProject('bar')` (no color): writes `color: { field: 'company', type: 'nominal', legend: null, highlight: ['Beta'] }`; label "Highlight Beta"; derived type stays `bar`.
- Two values on bar: "Highlight 2 bars"; on column "Highlight 2 columns".
- Unknown value on line: "There is no Zeta series in this chart."; on bar: "There is no Zeta bar in this chart."
- No series and no category (scatter with no Group by, `point` built with no groupBy): "Highlight needs series or categories. Choose a Group by column in Chart type first."
- `colors.setSeriesColor` per category on `refineProject('bar')`: writes `color: { field:'company', type:'nominal', legend:null, scale:{ domain:['Acme','Beta','Core'], range:[<new>, <2nd>, <3rd>] } }` with the 2nd and 3rd from the compiled palette written out in the test; label "Set the Acme bar color to #d9622b"; on column "Set the Acme column color to #d9622b"; series wording unchanged on line ("Set the Acme series color to #c0392b").
- Guard: `colors.setPalette` on bar... is listed; `colors.setSingleColor` on pie: "One color does not apply to a pie chart."; `colors.setPalette` on range: "Palette choice does not apply to a range chart."; `colors.setHighlight` on histogram: "Highlight does not apply to a histogram."
- Readers: `colorModeOf` on each fixture: bar 'single', bar after per-category 'category', line 'series', line with highlight 'highlight', ValueDef 'single'; `highlightOf` returns `[]`, a string as `[s]`, a list as is; `paletteOf` returns `scale.scheme` or null.

`refine-legend-labels.test.ts` (1/d):
- `legend.setPosition {position:'top'}` on line fixture: `legend: { columns: 2, position: 'top' }`; label "Move the legend to the top". `'top-left'` "Move the legend to the top left"; `'bottom-right'` "Move the legend to the bottom right"; `'right'`/`'bottom'` likewise; `'inline'` "Move the legend inline"; `'auto'` removes `position` (and an emptied `legend` object stays `{ columns: 2 }`), label "Place the legend automatically". `'middle'`: input, names “position”.
- `legend.setShown {choice:'off'}`: `legend.show: false` and `encoding.color.legend` removed; label "Hide the legend". `'on'` "Show the legend"; `'auto'` removes `show`, label "Show the legend automatically".
- Guard: `legend.setShown` on bar: "Legend visibility does not apply to a bar chart."
- Readers: `legendPositionOf` 'auto' when absent; `legendShownOf` 'off' for `show:false` and for `color.legend: null`, 'on' for `show:true`, else 'auto'.

`run.test.ts` runs every case; each lane runs `bun run test -- src/core/evaluation -t "<case name>"` for its own and the whole file at the phase gate.

##### Lane 1/a brief
Added cases from the plan critique (write them first, in the lane's own test files or its regressions file):
- `annotation.add` range with equal ends refuses with `OperationInputError` on “end”: "The range has to end after it starts."; with start after end on a number or ISO date axis, the same; on a band axis ends are not compared.
- `text.setAltText` with only whitespace behaves as empty (removes `a11y.description`, label "Use automatic alt text"); stored alt text is trimmed.
- Single-line fields (Title, Source name, Byline) turn pasted line breaks (`\r\n`, `\n`) into single spaces before `text.set`; Description, Notes and Alt text store `\r\n` as `\n`.
- The alt text round-trip evaluation case starts from a project with no top-level `description` (set then clear returns it unchanged); a second assertion in `annotate.test.ts` shows clearing removes a seeded top-level `description` on purpose.
- The Text section meta follows the field order with the project's filled fields; AnnotateVariants-6 had Title, description, source and byline filled, so compare its structure with the render, not the summary string.

1. `annotate.ts`: implement `altTextOf`, `text.setAltText` (contract semantics, table/map refusal via `chartOf`), and `annotationFrom` for range (`start`/`end` on `axis`, both through `anchorOf`; blank either → "Enter both ends of the range."), drop `responsive: false` from text and refline. In `annotation.add` `run`, refuse range/refline when `noteAxes(chart)` lacks the kind's axis with "Range and Line need an axis of numbers or dates. Text notes still work."; `readDraft` reads `kind` from `['text', 'range', 'refline']` and `start`/`end` with `readString` only when `kind === 'range'`. Label: text `Add ${noteLabel(text)}`; range `Add the range “${text}”` (`Add the range` when blank); refline `Add a line at ${draft[axis].trim()}`. Keep `canvasLabel` as is. Check: `bun run test -- src/core/operations/annotate src/steps/visualize/annotate/annotations`.
2. `chart-ref.ts`: `CHROME_NAMES.subtitle = 'the description'`, `footer = 'the notes'`. Check: `bun run test -- src/core/chart-ref`.
3. `src/steps/visualize/annotate/text-summary.ts`: `textSummary(spec: SupportedSpec): string` over filled entries in field order with names `['Title','description','notes','source','byline','alt text']` (alt text counts only when `altTextOf` is non-empty): 0 → "None"; 1-3 → `namesText(names)` ("Title, description and notes"); 4+ → first three joined with ", " plus ` and ${n - 3} more` ("Title, description, notes and 1 more"). First name capitalized.
4. `TextSection.tsx`: fields in order Title (row), Description (stack, rows 2), Notes (stack, rows 2, placeholder above), Source name (row, `text.set` key `source`), Byline (row, placeholder "Name or desk", `Field help` "Shown in the footer when filled in."), Alt text (stack, rows 3, charts only, placeholder `generateAltText(chart, chart.data)` from `@opendata-ai/openchart-core`, help "Left empty, the generated description shown here is used.", commits `text.setAltText`). `Section title="Text" meta={textSummary(spec)}`. The `TEXT_FIELDS` table gains `placeholder` and `help`. File stays under 100 lines.
5. `PublishStep.tsx` computes `automaticAltText = isChart && altTextOf(spec) === ''` and passes it; `ChecksSection` takes `automaticAltText: boolean` and `onOpenAnnotate(): void` (PublishStep passes `() => navigate({ name: 'visualize', tab: 'annotate' })`); the row renders after diagnostics and image warnings as a `CheckRow` with message "Alt text is automatic. Write one in Annotate.", context "Advice" and a text `Button` "Open Annotate" calling `onOpenAnnotate`. The empty-state sentence shows only when there are no diagnostics, no image warnings and no alt row. `failedChecks` untouched.
6. Evaluation cases (step 1 semantics). Regressions file: one case per bug found while working, or one guarding the byline undo label if none.
- Out of scope: Source link (7/b), the Annotations section (3/b), table/map alt text (engine item).
- Done when: `bun run test -- src/core/operations/annotate src/steps/visualize/annotate src/steps/publish/checks-alt-text src/core/chart-ref`, `bun run test -- src/core/evaluation -t "alt text|range"`, `bun run typecheck`; screenshots as in the row.

##### Lane 1/b brief
Added case from the plan critique: `tooltip.set` validates `format` the way `axis.setFormat` does (number format on quantitative fields, date format on temporal), `OperationInputError` on “format”: `“${format}” is not a number format, such as ,.1f.` (or `“${format}” is not a date format, such as %b %Y.`); `title` is trimmed and an empty title drops the key.

1. `annotation-update.ts`: `run` per the operations table: `requireChart`, `findNote`, field-type checks (`OperationInputError`), anchors through `anchorOf`, connector and phone semantics; returns `updateSpec(project, { ...chart, annotations })` with the note replaced at its index. `label(input, before)` per table, with the note's name from `before`. Functions under 40 lines: split into `checkFields(note, changes)`, `applyChanges(chart, note, changes)`, `updateLabel(changes, before, id)`. Check: `bun run test -- src/core/operations/annotation-update`.
2. `tooltip.ts`: `tooltip.set` per table; parse with `readObject`/`readString`/`readOptional`; `fields` must be an array (`OperationInputError` "“fields” must be a list of columns."). Check: `bun run test -- src/core/operations/tooltip`.
3. `annotation-placement.ts`: `unplacedAnnotationIds`. Check: `bun run test -- src/core/annotation-placement`.
4. `carry-over.ts`: in the chart branch, `description: chartOf(previous)?.description` (omit key when undefined) and `encoding.tooltip`: previous tooltip channels (array or single) whose `field` is in `encodingFields(next)`, written as an array, key omitted when none. Check: `bun run test -- src/core/chart-types/carry-over`.
5. Evaluation case `tooltip-set.json`.
- Out of scope: `phone: 'hide'` (7/b), any UI, `chartBase`.
- Done when: `bun run test -- src/core/operations/annotation-update src/core/operations/tooltip src/core/annotation-placement src/core/chart-types/carry-over`, `bun run test -- src/core/evaluation -t "tooltip"`, `bun run typecheck`.

phase 1 file conflicts: none between 1/a and 1/b (`annotation-input.ts` and the registry are scaffold-only). `carry-over.ts`: if RFC 06's phase 1 lanes also touch it, move 1/b's step 4 to the phase 1 scaffold.



No shared file between 1/c and 1/d: the declarations, the guard, the helpers module, the registry and `define.ts` are scaffold; colors ops moved to 1/d's module by the scaffold.

##### Lane 1/c brief: declarations wired, guard calls, readers in core

Goal: every Refine operation in `refine-chart.ts` that some type lists refuses on a type that does not, with the exact sentence; readers live in core; existing Refine keeps working.

1. `src/core/refine/readers.ts`: move `endpointLabelsValue`, `dataLabelsValue`, `zeroBaselineValue`, `categoryOrderValue`, `areaComparisonValue` and the types `EndpointLabelsChoice`, `DataLabelsChoice`, `ZeroBaselineChoice`, `CategoryOrderChoice`, `AreaComparisonChoice` from `chart-options.ts` unchanged (bodies and JSDoc). Add `axisTitleOf(channel: EncodingChannel): string` (`axis.title` of an object axis, else ''), `axisShownOf(channel): boolean` (false when `axis` is `false` or `null`).
2. `src/steps/visualize/refine/chart-options.ts`: delete the moved code; import the choice types from core for the `*_OPTIONS` arrays. `AxisSection.tsx`, `LabelsSection.tsx`, `MarkSection.tsx`, `SortingSection.tsx`: change only the import lines to take readers from `../../../core/refine/readers`. `chart-options.test.ts`: delete the moved reader cases (they are in the scaffold's `readers.test.ts`); keep the options and `markSectionTitle` cases.
3. `src/core/refine/chart-controls.ts`: `CHART_CONTROLS` with entries for `axis.setTitle` (read `{axis, title: axisTitleOf(channel)}`; touches `[/encoding/<axis>/axis]`), `axis.setShown` (`{axis, shown}`; `[/encoding/<axis>/axis]`), `axis.setFormat` (`{axis, format: channel.format}`; `[/encoding/<axis>/format, /encoding/<axis>/axis]`), `axis.setZeroBaseline` (`{axis, choice}`; `[/encoding/<axis>/scale/zero]`), `labels.setEndpointLabels` (`endpointLabelsValue(chart)`; `[/endpointLabels]`), `labels.setDataLabels` (`dataLabelsValue`; `[/labels]`), `mark.setAreaComparison` (`areaComparisonValue`; `[/encoding/y/stack]`), `sorting.setCategoryOrder` (`{axis, choice}` with `'custom'` read as `'source'`; `[/encoding/<axis>/sort]`). A missing channel reads as the operation's neutral value (title '', shown true, choice 'auto' or 'source').
4. `src/core/operations/refine-chart.ts`: first line of `run` in those eight operations: `requireRefineOperation(project, '<name>')`. Do not add it to `axis.setField`, `axis.setIntervalEndpoint`, `mark.setSmallMultiples`. Keep every existing inner refusal.
5. `refine-chart.test.ts`: the cases whose start type no longer lists the op change start, never expectation shape: `labels.setDataLabels` starts on a bar built as `{ ...line, encoding: { x: {field:'Rate',type:'quantitative'}, y: {field:'Company',type:'nominal'} } }` with `labels: { format: '.2f' }` (write the expected spec out); `sorting.setCategoryOrder` starts on a column (`mark:'bar'`, x ordinal `Region`, y `Rate`, no color) with data whose Regions are distinct. `refine-chart.regressions.test.ts`: the sorting refusal now comes from the guard for a line ("Category sorting does not apply to a line chart."); keep the old sentence covered by calling `{axis:'y'}` on a column (its y is quantitative): "Category sorting requires a category field on the vertical axis."
6. `src/core/refine/controls-regressions.test.ts`: create, empty `describe('Refine controls regressions')` with one case: `REFINE_CONTROLS['axis.setTitle'].read` on a chart whose y axis is `false` returns `{ axis:'y', title:'' }`.
7. Watch `refine-guard.test.ts` fail before step 4 and pass after; say so in the handback.

Out of scope: any new operation; `refine-colors.ts`; the sections' behavior (imports only); `metadata.ts` (report a list you think is wrong). Done when: the row's command.

##### Lane 1/d brief: color and legend operations
Added cases from the plan critique: `colors.setSingleColor` on a bar that already has per-category color or a highlight removes both (whole encoding asserted); on a string `mark: 'bar'` it leaves the mark a string; hex input accepts 3 and 6 digits in either case and stores lowercase 6-digit. `colors.setHighlight` on a pie (label names "slices") and on a column with a temporal x (values are the ISO strings of the x field).


Goal: palette, one color, per-bar color, highlight, legend position and visibility as named operations with readers, guarded by type.

1. `src/core/refine/palettes.ts`: `PALETTES: readonly { scheme: string | null; name: string }[]` = Theme (null), Blues (`blue`), Greens (`green`), Oranges (`orange`), Purples (`purple`), Teals (`teal`), Red to blue (`redBlue`), Brown to teal (`brownTeal`). `paletteName(scheme: string | null): string` (unknown authored scheme returns the raw name). `paletteSwatches(chart: ChartSpec, scheme: string | null): string[]`: null gives the chart theme's categorical colors through openchart-core `resolveTheme` (read its signature in `node_modules/@opendata-ai/openchart-core/dist/index.d.ts`), a name gives `resolveSchemeName(scheme)`.
2. `src/core/series-style.ts`: add `categoryField(chart: ChartSpec): string | undefined` (arc: the color field; horizontal: `y.field`; otherwise `x.field`; same orientation rule as `chart-types/shape.ts`'s `seriesField`, which it may import). Widen `withSeriesColor(chart, name, color)`: when `deriveChartType` of the chart is bar, column or split-bars and the chart has no color field, first set `encoding.color = { field: categoryField, type: 'nominal', legend: null }`, then resolve colors and change as today. Refusal for a missing name on those types: "There is no Zeta bar in this chart." ("column" for column). Add `singleColorOf(chart): string`: the ValueDef value, else the first compiled mark's fill or stroke, lowercased.
3. `src/core/operations/refine-colors.ts`: `colors.setSeriesColor` label becomes `Set the ${name} bar color to ${color}` (bar, split-bars; "column" for column; "blank" for an empty name), series wording otherwise; add `requireRefineOperation`. New ops, each starting with `requireRefineOperation`, built on `chartEdit` and `checkedEncoding` (`refine-chart-spec.ts`) when the color field changes:
   - `colors.setPalette`, `callInput<{ scheme: string | null }>()`; parse with `readNullable(..., readOneOf(SUPPORTED_SCHEME_NAMES))`. Run: no color field refuses "This chart has one color. Color the bars by category first."; sets `scale.scheme` (or deletes it for null), deletes `scale.range` and `highlight`. Labels: "Use the Blues palette" / "Use the theme palette", with " and turn off highlight" when `before` had a non-empty highlight.
   - `colors.setSingleColor`, `{ color: string }`, six-digit hex (same message as `seriesColorInput`), lowercased. Run: `seriesField(chart)` set refuses "One color would merge the series. Use Highlight, or remove Group by in Columns."; writes `encoding.color = { value }`, deletes `fill`, `stroke`, `color` from an object `mark`. Label `Use one color, ${color}`.
   - `colors.setHighlight`, `{ values: string[] }` via `readStringList`. Run: names from `seriesNames` (series charts) or the category field's distinct values; unknown name refuses "There is no Zeta series in this chart." (category: "There is no Zeta bar|column in this chart.", arcs use "series"); no color field and no categorical category field (nominal or ordinal, or a column chart's temporal x) refuses "Highlight needs series or categories. Choose a Group by column in Chart type first."; with no color field adds `{ field: categoryField, type: 'nominal', legend: null }`; writes `highlight: values` (array always), deletes `scale.range`, `scale.scheme`; empty `values` deletes `highlight` only. Labels: 0 "Turn off highlight", 1 `Highlight ${v}`, n `Highlight ${n} series` (bars `bars`, columns `columns`, arcs `slices`).
4. `src/core/operations/refine-legend-labels.ts`: `legend.setPosition` `{ position: LegendPosition | 'auto' }`, writes `chart.legend.position` (spread existing legend; `auto` deletes the key); labels per the test cases. `legend.setShown` `{ choice: 'auto' | 'on' | 'off' }`, writes `legend.show` (auto deletes) and deletes `encoding.color.legend`; labels "Show the legend automatically" / "Show the legend" / "Hide the legend". Both guarded.
5. `src/core/refine/color-controls.ts`: readers `colorModeOf(chart): 'single' | 'category' | 'series' | 'highlight'` (ValueDef or no color: single; non-empty highlight: highlight; color field equal to `categoryField` on a non-arc: category; else series), `highlightOf(chart): string[]`, `paletteOf(chart): string | null`; `COLOR_CONTROLS` for `colors.setSeriesColor` (read `{ref, color: seriesColors(chart).get(ref.name)}`; touches `[/encoding/color]`), `colors.setPalette` (`{scheme: paletteOf}`; `[/encoding/color/scale, /encoding/color/highlight]`), `colors.setSingleColor` (`{color}` from ValueDef; `[/encoding/color, /mark/fill, /mark/stroke, /mark/color]`), `colors.setHighlight` (`{values: highlightOf}`; `[/encoding/color]`). `legend-label-controls.ts`: `legendPositionOf`, `legendShownOf`, and `LEGEND_LABEL_CONTROLS` for the two legend ops (touches `[/legend/position]`; `[/legend/show, /encoding/color/legend]`).
6. `series-style.test.ts`: add `categoryField` and `singleColorOf` cases. `refine-colors-regressions.test.ts`: create with one case: per-category color on a column whose x is temporal still derives `column`.
7. Check the evaluation cases still pass unchanged (`series-color.json`, `refuse-missing-series.json`, `refuse-second-operation.json`).

Out of scope: any UI; E2 behavior (highlight colors); label ops (phase 3). Done when: the row's command.


### Phase 2: OpenChart axis and label options, diagnostics, highlight, and four bugs (release 9.4.0)

Repo: `/Users/riley/Projects/openchart`. Landing branch `sprint/refine-annotate`; lane branches `sprint/refine-annotate-ea-a` to `-ea-d`; tag `ra-phase-2`.
Demo: `bun run dev`, story "Testing / Fixtures / Refine options" (scaffold): a line chart with `domainMin: 0` and data to 640 shows the y axis from 0 to a fitted top; the y axis reads "$100bn"; hovering a point shows "$638bn"; the endpoint label reads "$638bn"; a highlighted bar chart with an explicit `range` shows the two highlighted bars in their range colors and the rest in the theme's muted color, with value labels only on the highlighted bars; a donut with `innerRadius: 0.3` has a small hole and left labels ending at their leader lines.

Depends on: none
Scaffold: 152df3bc (OpenChart)

#### EA contracts (scaffold commit)

```ts
// packages/core/src/types/spec.ts
export interface ScaleConfig {
  /* existing fields unchanged */
  /**
   * Fixed lower end of a quantitative scale. The upper end still fits the data (with `zero`
   * and `nice` applied to it). Ignored when `domain` is set; validation rejects both together.
   */
  domainMin?: number;
  /** Fixed upper end of a quantitative scale; the lower end still fits the data. */
  domainMax?: number;
}

/** A time interval for temporal axis ticks. `quarter` is three months. */
export type TimeTickInterval = 'year' | 'quarter' | 'month' | 'week' | 'day' | 'hour' | 'minute';
/** A tick every `step` intervals, e.g. `{ interval: 'month', step: 3 }`. `step` defaults to 1. */
export interface TimeTickStep { interval: TimeTickInterval; step?: number }

export interface AxisConfig {
  /* existing fields unchanged */
  /** Text before every tick label, e.g. "$". Also shown before this channel's values in tooltips. */
  labelPrefix?: string;
  /**
   * Distance between ticks: a number in data units on a quantitative axis, a `TimeTickStep`
   * on a temporal axis. `values` wins over `tickStep`, which wins over `tickCount`.
   */
  tickStep?: number | TimeTickStep;
}
// AxisConfig.labelSuffix doc gains: "Also shown after this channel's values in tooltips."

export interface EndpointLabelsConfig {
  /* existing fields unchanged */
  /** Text before the formatted value, e.g. "$". */
  prefix?: string;
  /** Text after the formatted value, e.g. "bn". */
  suffix?: string;
}

export interface LabelConfig {
  /* existing fields unchanged */
  /** Bar and column value labels: label only the values named in `encoding.color.highlight`. */
  highlightedOnly?: boolean;
}
// LabelConfig.prefix / suffix docs gain: "Applies to bar, column and arc (pie, donut) labels."
// mark.innerRadius doc (spec.ts:221) becomes: "Inner radius for arc marks: 0 for a pie; a value
// below 1 is a fraction of the outer radius (0.6 = 60%); 1 or more is pixels."

// ThemeConfig.colors object form gains:
  /** Color for values that highlight mutes. Accepts a TokenValue for light/dark pairs. */
  muted?: TokenValue;

// packages/core/src/types/theme.ts: ThemeColors gains
  /** Color for non-highlighted values. Light default #d4d4d8; dark default the neutral ramp's fgFaint. */
  muted: string;

// packages/core/src/types/layout.ts: ChartLayout gains (after `annotations`)
  /**
   * Spec indices of annotations that were not drawn because their anchor does not resolve on
   * the chart's scales (a category not in the domain, an invalid date or number). Excludes notes
   * skipped at compact widths, demoted to footnotes, or hidden by `responsive: 'hide'`.
   */
  unplacedAnnotations: number[];

// packages/engine/src/annotations/compute.ts: AnnotationContext gains
  /** Called with the spec index of each annotation whose resolver returned nothing. */
  onUnplaced?: (specIndex: number) => void;

// packages/vanilla/src/export.ts
/** Font bytes to embed in an exported SVG or PNG, instead of finding them in the page's stylesheets. */
export interface ExportFont {
  family: string;
  /** CSS weight, e.g. 400 or '400'. Defaults to 400. */
  weight?: number | string;
  /** Defaults to 'normal'. */
  style?: 'normal' | 'italic';
  data: ArrayBuffer | Uint8Array;
  /** Defaults to 'woff2'. */
  format?: 'woff2' | 'woff' | 'truetype' | 'opentype';
}
/** A font the export uses but could not embed. */
export interface FontEmbedWarning {
  family: string;
  weight: string;
  style: string;
  /** `no-source`: no @font-face rule or `fonts` entry; `fetch-failed`: its URL did not load;
   *  `unsupported-source`: loaded through the FontFace API or a source the export cannot read. */
  reason: 'no-source' | 'fetch-failed' | 'unsupported-source';
  url?: string;
}
export interface SVGExportOptions {
  /* embedFonts, theme unchanged */
  /** Fonts to embed. A family/weight/style given here wins over one found in the page. */
  fonts?: ExportFont[];
  /** Called once per font the export uses but could not embed. */
  onFontWarning?: (warning: FontEmbedWarning) => void;
}
// PNGExportOptions, JPGExportOptions, ExportOptions and TableExportOptions inherit both fields.
export function embedFonts(svg: SVGElement, options?: Pick<SVGExportOptions, 'fonts' | 'onFontWarning'>): Promise<void>;
```

Exports: `TimeTickInterval`, `TimeTickStep` from core's `src/index.ts` (and the re-export blocks in engine and vanilla that re-export core spec types); `ExportFont`, `FontEmbedWarning` from vanilla's `src/index.ts` next to `SVGExportOptions` (`index.ts:23`).

#### EA scaffold brief (one agent on `sprint/refine-annotate`, one commit)

1. Add every type above in `packages/core/src/types/spec.ts`, `theme.ts`, `layout.ts` with the JSDoc shown; add the exports.
2. Theme plumbing for `colors.muted` (mechanical, so lanes only read `theme.colors.muted`): default `'#d4d4d8'` in `packages/core/src/theme/defaults.ts`; map the config field in `theme/resolve.ts` (`themeConfigToPartial`, next to `annotationMuted`); dark mode in `theme/dark-mode.ts`: when not authored, `ACHROMATIC_RAMP.fgFaint` (`core/src/colors/palettes.ts:37`), when authored, adapt it the way `annotationMuted` is adapted (the `authoredColor` list at about 167-215). Add it to `styles/token-definitions.ts` only if `collectTokenPairs` requires every `ThemeColors` key; then `bun run generate:tokens`.
3. `unplacedAnnotations` plumbing: in `packages/engine/src/compile/chart.ts` (call at `:534`) pass `onUnplaced: (i) => unplaced.push(i)` and set `layout.unplacedAnnotations = unplaced`; in `compile/faceted.ts` (call at `:408`) collect per panel and report an index only when it was unplaced in every panel; every other `ChartLayout` literal the typecheck flags (layer compile, test fixtures) gets `unplacedAnnotations: []`. `computeAnnotations` does not call `onUnplaced` yet (EA/c).
4. Validation hooks, stubs that push nothing: `validateAxisScaleOptions(spec, errors)` in new `packages/engine/src/compiler/validation/axis-scale.ts`, called from `validateChartSpec` (`compiler/validation/chart.ts:42`, beside the mark-rule calls at `:220-236`); `validateArcRadius(spec, errors)` added to `compiler/validation/mark-rules.ts` and called from the same place.
5. `ExportFont`, `FontEmbedWarning` and the two `SVGExportOptions` fields in `export.ts` (types only; behavior unchanged).
6. Story `examples/src/testing/fixtures-refine-options.stories.tsx` with the demo's five charts, each `animation: false`.
7. `bun run generate`; gate once; record scaffold SHA and gate time.

Each EA lane writes its own tests first from the cases below (its test files are in its Owns).

#### EA test cases

E1 one-sided domain (EA/a, `packages/engine/src/layout/__tests__/one-sided-domain.test.ts`):
- y quantitative, data 120..640, `domainMin: 0`: domain starts at exactly 0; the top is the niced data max (700 with default nice).
- `domainMax: 700`, data 120..640, `zero` default true: domain is [0, 700]; with `zero: false`, the bottom is the niced data min and the top exactly 700.
- `domainMin: 100` with data 120..640 and `nice: false`: domain is [100, 640].
- `domainMax: 50` with `zero: false` and data 120..640 (the fitted bottom lies above the fixed top): domain is `[fixed - span, fixed]` with `span = max(|fixed| * 0.1, 1)`, so [45, 50].
- `domainMin: 1000` above all data: `[fixed, fixed + span]` = [1000, 1100].
- log scale with `domainMin: 1`: lower end 1, upper fitted; pow, sqrt and symlog follow linear's rule.
- a stacked bar chart with `domainMax: 100` and stack sums to 80: domain [0, 100].
- `domain: [0, 10]` without min/max is unchanged (regression).
- faceted chart with shared y and `domainMin: 0`: every panel's domain starts at 0; layer with `domainMax: 500` on the primary: the shared domain tops at 500.
- the y ticks the planner sizes (`layout/plan.ts` `yTicksFor`) equal the ticks the axis draws.
- Validation (`packages/engine/src/compiler/__tests__/validate-axis-scale.test.ts`), each `INVALID_VALUE` at the named path with this exact message:
  - `/encoding/y/scale/domainMin`: "encoding.y.scale.domainMin must be a finite number." (NaN, string, Infinity)
  - `/encoding/y/scale`: "encoding.y.scale.domainMin must be less than domainMax." (equal and reversed)
  - `/encoding/y/scale`: "Use either encoding.y.scale.domain or domainMin/domainMax, not both."
  - `/encoding/x/scale`: "encoding.x.scale.domainMin and domainMax apply to quantitative scales only. Use scale.domain for other scales." (temporal and nominal x)

E3 axis prefix and tooltips:
- (EA/a, `packages/engine/src/layout/__tests__/axis-label-prefix.test.ts`) `labelPrefix: '$'` with `labelSuffix: 'bn'` gives tick labels "$100bn" … on y; numeric, temporal and string branches of `formatTickLabel` (`layout/axes/ticks.ts:130`) all prefix; tick label widths used for margins include the prefix (a long prefix widens the y-axis margin at 330 and 680, ticks 12 and 14); no prefix and no suffix leaves labels byte-identical (regression).
- (EA/b, `packages/engine/src/tooltips/__tests__/axis-affixes.test.ts`) a line chart with y `labelPrefix: '$'`, `labelSuffix: 'bn'`, `format: ',.0f'`: the y row reads "$638bn"; an x quantitative axis with `labelSuffix: '%'` shows it on the x row; an explicit `encoding.tooltip` channel on the same field shows no affixes; a temporal x title row is unchanged; an arc tooltip is unchanged; with no affixes every row is unchanged (regression on `tooltips/__tests__/compute.test.ts`).

E5 endpoint affixes (EA/b, `packages/engine/src/endpoint-labels/__tests__/affixes.test.ts`): `endpointLabels: { prefix: '$', suffix: 'bn' }` gives "$638bn" for each series' value; the label column's measured width includes the affixes (`predict.ts` and `compute.ts` agree: the reserved column equals the drawn widest label at 360 and 680); `content: 'name'` (no value) shows no affixes; affixes apply to both ends when `ends: 'both'`; the y axis's `labelSuffix` is not inherited (explicit only).

Pie affixes (EA/b, `packages/engine/src/charts/pie/__tests__/labels.test.ts`, extended): `labels: { prefix: '~', suffix: ' seats' }` with `format: ',.0f'` gives "Labour ~180 seats"; with no `format` the percent text takes the affixes ("Labour ~44.4% seats"); no affixes leaves the text unchanged.

tickStep (EA/a, `packages/engine/src/layout/__tests__/tick-step.test.ts`): y domain [0, 700] with `tickStep: 100` gives ticks 0, 100, …, 700; `tickStep: 0.1` on [0, 0.5] gives 0, 0.1, …, 0.5 with no float residue (0.30000000000000004 never appears); a domain [5, 95] with step 20 gives 20, 40, 60, 80; a temporal x over 2023-01 to 2024-12 with `{ interval: 'month', step: 3 }` gives ticks on the first of Jan, Apr, Jul, Oct; `{ interval: 'quarter' }` gives the same; `{ interval: 'year' }` on a UTC scale gives Jan 1 UTC; a step yielding more than 100 ticks falls back to the automatic ticks; `values` wins over `tickStep`; `tickStep` wins over `tickCount`; tickStep ticks are not thinned (same as `values`) at 330 and 680 with ticks 12 and 14; the planner's y ticks equal the drawn ones. Validation (in `validate-axis-scale.test.ts`), `INVALID_VALUE`:
  - `/encoding/y/axis/tickStep`: "encoding.y.axis.tickStep must be a positive number." (0, -5, NaN)
  - `/encoding/x/axis/tickStep`: "encoding.x.axis.tickStep on a temporal axis takes { interval, step }, such as { interval: 'month', step: 3 }."
  - `/encoding/y/axis/tickStep`: "encoding.y.axis.tickStep on a quantitative axis takes a number."
  - `/encoding/x/axis/tickStep`: "encoding.x.axis.tickStep applies to quantitative and temporal axes only."
  - `/encoding/x/axis/tickStep/step`: "encoding.x.axis.tickStep.step must be a positive whole number."
  - `/encoding/x/axis/tickStep/interval`: "encoding.x.axis.tickStep.interval must be one of year, quarter, month, week, day, hour, minute."

E4 out-of-domain diagnostic (EA/c, `packages/engine/src/design/__tests__/domain-diagnostic.test.ts`): `diagnoseChart` on y `domain: [0, 500]` with 3 of 10 values above 500 gives exactly one diagnostic `{ code: 'data.outside-domain', path: '/encoding/y/scale', severity: 'warning', status: 'failed', origin: 'author', message: '3 observations fall outside the y axis domain (0 to 500).' }`; one value gives "1 observation falls outside the y axis domain (0 to 500)."; `domainMax: 500` alone gives "(auto to 500)"; `domainMin: 0` alone with a negative value gives "(0 to auto)"; x quantitative works the same with "x axis" and `/encoding/x/scale`; a temporal x `domain: ['2024-01-01', '2024-06-30']` with rows in July counts them and prints the domain as authored; `scale.clip: true` gives nothing; no authored domain gives nothing; all values inside gives nothing; null and non-numeric values are not counted; a stacked bar (`stack` resolving to zero) compares per-x positive sums and negative sums, so segments of 60 and 60 under `domainMax: 100` count as 1; `normalize` and `center` stacks give nothing.

Unplaced annotations (EA/c, `packages/engine/src/design/__tests__/annotation-diagnostic.test.ts` and `annotations/__tests__/compute.test.ts` extended): a text note at x "Atlantis" on a band x axis is absent from `layout.annotations`, `layout.unplacedAnnotations` is `[1]` (its spec index), and `diagnoseChart` gives `{ code: 'annotations.unplaced', path: '/annotations/1', severity: 'warning', status: 'failed', origin: 'author', message: 'Annotation 2 ("Peak") is not drawn: its position is not on the chart\'s axes.' }`; the quoted text is the note's `text` or the range/refline `label`, cut to 40 characters with "…"; with no text the message is 'Annotation 2 is not drawn: its position is not on the chart\'s axes.'; an invalid date anchor on a time axis is unplaced; a numeric anchor beyond a linear domain is drawn and not reported; a note demoted to a footnote by thinning is not reported; a note skipped at compact width with `autoThin: false` is not reported; a range with one end outside a band domain that the resolver drops is reported; a faceted chart reports an index only when no panel drew it.

E2 highlight (EA/c, `packages/engine/src/compile/__tests__/highlight-explicit-range.test.ts`, `layout/__tests__/scales-highlight.test.ts` extended, `compiler/__tests__/normalize-highlight.test.ts` rewritten case):
- color domain [A, B, C, D], `scale.range: ['#111', '#222', '#333', '#444']`, `highlight: ['B', 'D']`: B is '#222', D is '#444', A and C are the theme's `colors.muted`; the legend swatches show the same four colors.
- `scale.scheme: 'blues'` with highlight: highlighted values keep the scheme color at their domain index; the rest are muted.
- a theme with `colors: { muted: '#eeeeee' }`: muted values are '#eeeeee'; in dark mode with no authored muted, '#52525b'; with an authored light/dark pair, the dark value.
- no highlight with an explicit range: colors unchanged (regression); highlight without a range: unchanged except the muted color now comes from `theme.colors.muted` (same default value, so byte-identical output).
- the old warning "has no effect on color assignment when encoding.color.scale.range is explicitly provided" is gone (the `normalize-highlight.test.ts` case at `:84` "warns when highlight is combined with explicit scale.range" is rewritten to assert no such warning).
- line and area: muted series still get the thinner stroke and lower stacked opacity with an explicit range.

Highlighted-only labels (EA/c, `packages/engine/src/charts/_shared/__tests__/highlight-filter.test.ts`, `charts/bar/__tests__/labels.test.ts` and `charts/column/__tests__/labels.test.ts` extended): a bar chart colored by its category field with `highlight: ['Germany']` and `labels: { highlightedOnly: true }` labels only Germany's bar; a grouped column chart labels only the highlighted series' columns in every group; without highlight the option has no effect and normalize warns exactly "labels.highlightedOnly has no effect without encoding.color.highlight."; `density: 'none'` still shows no labels; the label plan's measured frame matches the filtered set (`label-plan.test.ts` regression).

#146 innerRadius (EA/b, `packages/engine/src/charts/pie/__tests__/compute.test.ts` extended, `compiler/__tests__/validate-arc-radius.test.ts` new): at 600x400, `innerRadius` 0 → 0; 0.2 → 0.2 × outer; 0.9 → 0.9 × outer; 20 → 20 px; 500 (more than outer) → 0.95 × outer; the default `donut` path with 0.6 is unchanged; validation `INVALID_VALUE` at `/mark/innerRadius`: "mark.innerRadius must be 0 or more: a fraction of the radius below 1, or pixels from 1 up." for -0.1 and NaN.

#151 pie labels (EA/b, `charts/pie/__tests__/labels.test.ts`, `compute.test.ts`, and new `e2e/invariants/pie-labels.spec.ts`):
- the issue's repro: every left label has `textAnchor: 'end'` and `label.x` equal to its leader end (`labelX`); right labels unchanged.
- collision boxes still span `[labelX - textWidth, labelX]` on the left (two overlapping left labels are still separated).
- half sweep (`startAngle: -π/2, endAngle: π/2`) at 656x446, 360x446 and 330x446: no label's estimated box starts below x = 0 or ends past the width; the outer radius shrinks only as far as the labels need; with `labels: false` the radius equals today's.
- full sweep radius unchanged (regression).
- Chromium invariant: on the "Testing / Fixtures / Donuts" half-sweep story (scaffold adds it there if missing: add to `fixtures-donuts.stories.tsx` within EA/b's Owns), every `.oc-mark-labels text` bbox lies inside the SVG at 656 and 360, ticks 12 and 14.

#147/#148 fonts (EA/d, `packages/vanilla/src/__tests__/font-embed.test.ts` new, `export.test.ts` and `table-export.test.ts` extended):
- `export('svg-with-fonts', { fonts: [{ family: 'Brand', data }] })` embeds `data:font/woff2;base64,…` for Brand with weight 400 and style normal, and fetches nothing.
- a `fonts` entry wins over a page @font-face for the same family/weight/style; page fonts for other families still embed.
- a page rule `src: url(blob:…) format('woff2')` embeds (fetched); `url(data:font/woff2;base64,…)` embeds as is without a fetch; `url(/fonts/X.woff2)` in a sheet at `/css/site.css` resolves against the sheet's href; `format('woff')` embeds with `font/woff`.
- a used family with no source calls `onFontWarning({ family, weight, style, reason: 'no-source' })` once; a failing fetch calls it with `'fetch-failed'` and the URL; a family present in `document.fonts` with no @font-face rule gives `'unsupported-source'`.
- PNG and JPG export pass `fonts` and `onFontWarning` through; `TableInstance.export('png', { fonts })` embeds them.
- #148: a family `Brand'; } * { display: none } @font-face { font-family: 'x` produces one `@font-face` rule whose family string is escaped (`\'`, and `\\`, newline as `\a `), and the style block parses to exactly one rule per font (check with the CSSOM in happy-dom or a parser count of top-level `@font-face`).
- `embedFonts: false` embeds nothing and warns nothing; existing export tests pass unchanged.

#### EA lanes

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | packages/engine/src/layout/domain-ends.ts, packages/engine/src/layout/scales.ts, packages/engine/src/layout/axes/tick-step.ts, packages/engine/src/layout/axes/ticks.ts, packages/engine/src/layout/axes.ts, packages/engine/src/layout/plan.ts, packages/engine/src/compile/faceted.ts, packages/engine/src/compile/layer.ts, packages/engine/src/compiler/validation/axis-scale.ts, packages/engine/src/layout/__tests__/one-sided-domain.test.ts, packages/engine/src/layout/__tests__/tick-step.test.ts, packages/engine/src/layout/__tests__/axis-label-prefix.test.ts, packages/engine/src/compiler/__tests__/validate-axis-scale.test.ts | contracts, packages/engine/src/layout/temporal-interval.ts, packages/engine/src/legend/continuous.ts | packages/engine/src/__tests__/scales.test.ts, packages/engine/src/__tests__/axes.test.ts, packages/engine/src/layout/__tests__/axis-defaults.test.ts, packages/engine/src/compile/__tests__/shared-axis-domain.test.ts, packages/engine/src/__tests__/temporal-bars.test.ts | gpt-6.1-sol | merged | foreman/ra-2a | listed tests pass; typecheck, lint, check-lane clean |
| b | M, examples/src/gallery/charts-pie-donut.stories.tsx | packages/engine/src/tooltips/compute.ts, packages/engine/src/endpoint-labels/formatter.ts, packages/engine/src/charts/pie/index.ts, packages/engine/src/charts/pie/labels.ts, packages/engine/src/charts/pie/compute.ts, packages/engine/src/compiler/validation/mark-rules.ts, examples/src/testing/fixtures-donuts.stories.tsx, packages/engine/src/tooltips/__tests__/axis-affixes.test.ts, packages/engine/src/endpoint-labels/__tests__/affixes.test.ts, packages/engine/src/charts/pie/__tests__/labels.test.ts, packages/engine/src/charts/pie/__tests__/compute.test.ts, packages/engine/src/compiler/__tests__/validate-arc-radius.test.ts, e2e/invariants/pie-labels.spec.ts, packages/vanilla/src/__tests__/static-parity.test.ts, examples/src/__tests__/migration-v8-parity.test.ts, packages/vanilla/src/__tests__/__snapshots__/static/pie-off.svg, packages/vanilla/src/__tests__/__snapshots__/static/pie-force.svg | contracts, packages/engine/src/endpoint-labels/predict.ts, packages/engine/src/endpoint-labels/compute.ts, packages/engine/src/charts/post-process.ts | packages/engine/src/tooltips/__tests__/compute.test.ts, packages/engine/src/endpoint-labels/__tests__/compute.test.ts, packages/engine/src/endpoint-labels/__tests__/fit-budget.test.ts, packages/engine/src/charts/__tests__/post-process.test.ts, packages/engine/src/compiler/__tests__/mark-options.test.ts | gpt-6.1-sol | merged | foreman/ra-2b | listed tests and the pie-labels invariant pass; typecheck, lint, check-lane clean |
| c | L | packages/engine/src/design/diagnostics.ts, packages/engine/src/design/domain-diagnostic.ts, packages/engine/src/design/annotation-diagnostic.ts, packages/engine/src/annotations/compute.ts, packages/engine/src/compile/color-scale-range.ts, packages/engine/src/legend/compute.ts, packages/engine/src/compiler/normalize.ts, packages/engine/src/charts/_shared/highlight-filter.ts, packages/engine/src/charts/bar/index.ts, packages/engine/src/charts/column/index.ts, packages/engine/src/design/__tests__/domain-diagnostic.test.ts, packages/engine/src/design/__tests__/annotation-diagnostic.test.ts, packages/engine/src/compile/__tests__/highlight-explicit-range.test.ts, packages/engine/src/charts/_shared/__tests__/highlight-filter.test.ts, packages/engine/src/compiler/__tests__/normalize-highlight.test.ts, packages/engine/src/layout/__tests__/scales-highlight.test.ts, packages/engine/src/charts/bar/__tests__/labels.test.ts, packages/engine/src/charts/column/__tests__/labels.test.ts, packages/engine/src/annotations/__tests__/compute.test.ts, packages/engine/src/compiler/validation/chart.ts, packages/engine/src/compiler/__tests__/validate-color-value.test.ts, packages/engine/src/compiler/types.ts, packages/engine/src/charts/bar/label-plan.ts, packages/engine/src/charts/bar/__tests__/label-plan.test.ts, packages/engine/src/charts/bar/mirror-labels.ts, packages/engine/src/charts/column/compute.ts, packages/engine/src/layout/color-domain.ts, packages/engine/src/layout/__tests__/color-domain.test.ts, packages/engine/src/layout/scales.ts (call site in `buildOrdinalColorScale` only) | contracts, packages/engine/src/annotations/position.ts, packages/engine/src/compile/spec-sugar.ts, packages/engine/src/charts/_shared/density-filter.ts, packages/engine/src/layout/scales.ts | packages/engine/src/design/__tests__/design.test.ts, packages/engine/src/compile/__tests__/color-scale-range.test.ts, packages/engine/src/charts/line/__tests__/area-highlight.test.ts, packages/engine/src/__tests__/legend.test.ts, packages/engine/src/compiler/__tests__/validate-highlight.test.ts, packages/engine/src/charts/bar/__tests__/label-plan.test.ts, packages/vanilla/src/__tests__/highlight-transition.test.ts | gpt-6.1-sol | merged | foreman/ra-2c | listed tests pass; typecheck, lint, check-lane clean |
| d | M | packages/vanilla/src/font-embed.ts, packages/vanilla/src/export.ts, packages/vanilla/src/chart-export.ts, packages/vanilla/src/table-export.ts, packages/vanilla/src/__tests__/font-embed.test.ts, packages/vanilla/src/__tests__/export.test.ts, packages/vanilla/src/__tests__/table-export.test.ts, packages/vanilla/src/race/__tests__/export.test.ts | contracts, packages/vanilla/src/mount-types.ts, packages/vanilla/src/table-mount.ts | packages/vanilla/src/__tests__/font-race.test.ts, packages/vanilla/src/__tests__/export-mount-themes.test.ts, packages/vanilla/src/__tests__/export-canvas.test.ts | gpt-6.1-terra | merged | foreman/ra-2d | listed tests pass; `bun run build && bun run test:static`; typecheck, lint, check-lane clean |

Order: all four start from the EA scaffold. a and c both read `layout/scales.ts`'s stack handling, but only a edits it. c's E4 rule reads authored `domain`/`domainMin`/`domainMax` from the spec, not a's implementation, so it does not wait for a. a is L because E1 has to reach five scale builders plus the facet and layer domain injection, and tickStep has to reach both the axis and the planner; splitting them would put `ticks.ts` and `plan.ts` in two lanes.

##### Lane 2/a brief: one-sided domains, axis prefix, tick step

Goal: an author can fix one end of a quantitative axis, put text before tick labels, and set the tick interval.

1. `packages/engine/src/layout/domain-ends.ts` (new): `export function applyDomainEnds(fitted: [number, number], scale: ScaleConfig | undefined): [number, number]`. Returns `fitted` when neither end is set. Otherwise `[domainMin ?? fitted[0], domainMax ?? fitted[1]]`; if the result is not increasing, the open end is replaced: max-only gives `[max - span, max]`, min-only gives `[min, min + span]`, where `span = Math.max(Math.abs(fixed) * 0.1, 1)`. JSDoc states the rule.
2. `layout/scales.ts`: in `buildLinearScale` (`:289`), `buildLogScale` (`:335`), pow (`:362`), sqrt (`:397`), symlog (`:429`): when `scale.domain` is absent and `domainMin` or `domainMax` is set, fit the data domain as today (zero padding, then `nice()` when `nice !== false`, then the `zero === false` re-nice), then call `applyDomainEnds` on the result and set it on the scale without a second nice. With `domain` present nothing changes. Time, UTC and band builders ignore the fields (validation rejects them).
3. `compile/faceted.ts:298-311` and `compile/layer.ts:213-217` / `withXDomain` (`:933`): where a shared `domain` is injected, compute the union as today, then pass it through `applyDomainEnds` with the authored channel's `scale`, so authored ends survive the injected domain.
4. `layout/axes/ticks.ts` `formatTickLabel` (`:130`): `const prefix = axisConfig?.labelPrefix ?? ''` and prepend it in every branch where the suffix is appended (`:143`, `:145`, `:157`, `:167`, `:170`). Plain concatenation, the same as bar labels (`charts/bar/labels.ts:175-176`).
5. `layout/axes/tick-step.ts` (new): `export function stepTicks(scale: ContinuousScale, step: number | TimeTickStep, scaleType: ScaleType): unknown[] | null`. Numbers: `start = Math.ceil(d0 / step) * step`, then `start + k * step` while `<= d1 + step * 1e-9`, each value passed through `Number(v.toPrecision(12))`. Temporal: map interval to d3-time (`utcYear`/`timeYear`, `utcMonth`/`timeMonth` with `quarter` as month `every(3 * step)`, `utcWeek`/`timeWeek`, `utcDay`/`timeDay`, `utcHour`/`timeHour`, `utcMinute`/`timeMinute`), UTC functions when the scale type is `utc`, and call `scale.ticks(interval.every(step))`. Return `null` when more than 100 ticks would result.
6. `layout/axes.ts` `computeAxes` (`:507`): x priority becomes `mirrorXTicks` → `values` (`:567`) → `tickStep` (new, via `stepTicks`; on `null` fall through) → categorical → `continuousTicks` (`:574`); y the same at `:766`-`:789`. tickStep ticks count as explicit values: `hasExplicitValues` (`:624`) is true for them, so `fitContinuousTicks` and the `maxXTicks` cap and y thinning (`:796`) skip them. Labels format through `formatTickLabel` as usual.
7. `layout/plan.ts` `yTicksFor` (`:519-527`) and the y-tick builds at `:756` and `:808`: use the same `stepTicks` result when `tickStep` is set, so the planned margin matches the drawn ticks.
8. `compiler/validation/axis-scale.ts` `validateAxisScaleOptions`: for each of `x`, `y` channels, the rules and exact messages in the E1 and tickStep validation cases. "Quantitative" means the channel's `type` is `quantitative` and its `scale.type` is absent or one of linear, log, pow, sqrt, symlog. `code: 'INVALID_VALUE'`, `suggestion` one short sentence each (your wording).
9. Codebase map rows: "Default y-tick density" (`:57`) gains "`axis.tickStep` → `layout/axes/tick-step.ts`, treated as explicit values"; add "One-sided scale domains | `layout/domain-ends.ts` `applyDomainEnds`, called by the five continuous builders in `layout/scales.ts` and the facet/layer domain injection".

Out of scope: `domainMin`/`domainMax` on temporal scales; tooltips (lane b); diagnostics (lane c); a `tickStep` on legends.
Done when: `bun run test -- packages/engine/src/layout packages/engine/src/__tests__/scales packages/engine/src/__tests__/axes packages/engine/src/__tests__/temporal-bars packages/engine/src/compile/__tests__/shared-axis-domain packages/engine/src/compiler/__tests__/validate-axis-scale`, `bun run build && bun run typecheck`, `bun run lint` pass, and check-lane is clean.

##### Lane 2/b brief: affixes in tooltips, endpoint and pie labels; #146 and #151

Goal: tooltips, endpoint labels and pie labels show the units their author set, a donut's hole follows `innerRadius`, and pie labels sit at their leader lines.

1. `tooltips/compute.ts` `buildFields` (`:196`): for the y row (`:226-231`) and the x row (`:239-244`) built from `encoding.y`/`encoding.x`, wrap the formatted value as `${axis.labelPrefix ?? ''}${text}${axis.labelSuffix ?? ''}` where `axis` is that channel's `axis` config when it is an object. Explicit `encoding.tooltip` channels (`:176`, `:185`), the temporal x title (`:309`) and arc rows (`:414`, `:428`) are unchanged.
2. `endpoint-labels/formatter.ts` `endpointFormatter` (`:8`): the returned formatter wraps its output as `${config.prefix ?? ''}${text}${config.suffix ?? ''}`. Since `predict.ts:88` and `compute.ts:285` both get their formatter here, measurement and drawing agree with no change to those files. No inheritance from the axis affixes.
3. `charts/pie/index.ts` `pieLabelOptions` (`:17-28`): also pass `spec.labels.prefix` and `spec.labels.suffix`; `charts/pie/labels.ts` `PieLabelOptions` (`:34-42`) gains `prefix?: string; suffix?: string`; the value text at `:99-101` becomes `${prefix}${valueText}${suffix}` (the slice name is not wrapped).
4. #151, `labels.ts:105-140`: keep `anchorX: labelX` for both sides (left labels keep `textAnchor: 'end'`). The candidate passed to `resolveCollisions` (`:158`) gets its box from a separate `boxLeft = isRight ? labelX : labelX - textWidth`; after collision resolution, write `label.x` from the resolved box (`isRight ? box.x : box.x + textWidth`).
5. #151 half sweep, `labels.ts`: export `pieLabelReserve(texts: string[], fontSize: number): number` = `Math.max(...texts.map(estimateTextWidth)) + LEADER_LINE_OFFSET + 8` (0 for no texts). `pie/index.ts` computes the label texts first (same formatter) and passes the reserve to `computePieMarks`. In `compute.ts` (`:269-273`), only when the sweep is partial and labels are not `density: 'none'`: `availableWidth = chartArea.width - 2 * Math.min(reserve, chartArea.width * 0.25)`, and the radius uses `availableWidth / sweepWidth` in place of `chartArea.width / sweepWidth`. The full circle is unchanged.
6. #146, `compute.ts`: `computePieMarks` takes `innerRadiusSpec: number` instead of `isDonut: boolean` (`:179`; update the `:172` doc). `innerRadius = spec <= 0 ? 0 : spec < 1 ? outerRadius * spec : Math.min(spec, outerRadius * 0.95)`. `donutRenderer` (`pie/index.ts:118`) passes `spec.mark.innerRadius`; the pie renderer passes 0. Routing in `charts/post-process.ts:173-174` stays.
7. `compiler/validation/mark-rules.ts` `validateArcRadius`: when `mark.innerRadius` is present and not a finite number `>= 0`, push `INVALID_VALUE` at `/mark/innerRadius` with the exact message in the cases.
8. Add a half-sweep donut story to `examples/src/testing/fixtures-donuts.stories.tsx` (the issue's four parties, `animation: false`) if none exists; `e2e/invariants/pie-labels.spec.ts` drives it.
9. Codebase map: the "Arc angle range" row (`:181`) gains "partial sweeps reserve label width (`pieLabelReserve`)"; add "Arc inner radius: fraction below 1, pixels from 1 (`charts/pie/compute.ts`)".

Out of scope: inheriting axis affixes into endpoint labels; affixes on dot, range or parliament labels; real text measurement for pie labels.
Done when: `bun run test -- packages/engine/src/tooltips packages/engine/src/endpoint-labels packages/engine/src/charts/pie packages/engine/src/charts/__tests__/post-process packages/engine/src/compiler/__tests__/validate-arc-radius packages/engine/src/compiler/__tests__/mark-options`, `bunx playwright test e2e/invariants/pie-labels.spec.ts --project=invariants`, `bun run build && bun run typecheck`, `bun run lint` pass, and check-lane is clean. Hand-off names the donut and pie stories whose baselines change.

##### Lane 2/c brief: diagnostics for hidden data and unplaced notes; highlight with explicit colors

#153 (added at the phase 2 scaffold; found by OpenStudio lane 1/d): `validateSpec` rejects `encoding.color: { value: '#ff0000' }` with "Spec error: encoding.color must have a \"field\" string" (generic channel rule in `compiler/validation/chart.ts` near `:349`), while the types allow a `ValueDef` and `compileChart` renders it as the mark fill. Write `compiler/__tests__/validate-color-value.test.ts` first: a bar, a line and a point chart with `color: { value: '#ff0000' }` validate with no errors and compile with that fill (stroke on the line); `color: { value: 5 }` gives one `INVALID_VALUE` at `/encoding/color/value`: "encoding.color.value must be a color string."; a color object with neither `field` nor `value` keeps today's error. Then make the rule accept a string `value` on `color` only. Closes #153 at release.


Goal: `diagnoseChart` reports observations an explicit domain hides and notes that are not drawn; highlight keeps the author's colors and mutes the rest in the theme's color; bar and column labels can follow the highlight.

1. `annotations/compute.ts`: in pass 1 (`:144`), when the switch leaves `resolved` null (the `if (resolved)` at about `:220`), call `ctx.onUnplaced?.(specIndex)`. Auto-placed text that resolves later (`:183`) reports the same way when its resolve returns null. The compact skip (`:155`) does not report.
2. `design/annotation-diagnostic.ts` (new): `export function unplacedAnnotationDiagnostics(spec: ChartSpec, layout: ChartLayout): DesignDiagnostic[]`, one per `layout.unplacedAnnotations` entry, shape and message exactly as in the cases (index shown 1-based; quote from `text` for text notes, `label` for range and refline; cut at 40 characters plus "…").
3. `design/domain-diagnostic.ts` (new): `export function outsideDomainDiagnostics(spec: ChartSpec, layout: ChartLayout): DesignDiagnostic[]`. For `x` and `y`: skip unless the channel is quantitative or temporal and has an authored `scale.domain`, `domainMin` or `domainMax`; skip when `scale.clip` is true or the stack mode is `normalize` or `center`. Bounds: `[domain[0], domain[1]]` or `[domainMin ?? -Infinity, domainMax ?? Infinity]`; temporal bounds and values through `Date.parse`. Values: the field's finite values in `spec.data`; for a y channel whose stack resolves to zero (read the stack mode the way `computeScales` does, `layout/scales.ts:920`), the per-x sums of positive values and of negative values instead. Message exactly as in the cases; the bounds print as authored, an open end as `auto`.
4. `design/diagnostics.ts`: before `return diagnostics` (`:177`), push the results of both functions.
5. `compile/color-scale-range.ts`: `mutedSeriesColor(theme)` (`:47-48`) returns `theme.colors.muted`. `categoricalColorsForDomain` (`:117-120`) takes the palette as a parameter: the explicit `scale.range` when present, else the theme palette it uses today; the `hasExplicitRange` early return (`:148-153`) applies only when there is no highlight. Highlighted values take `palette[i % palette.length]` by domain index; the rest take the muted color.
6. `legend/compute.ts:256-257`: build swatches from the same `categoricalColorsForDomain` call with the explicit range as its palette, so legend and marks agree.
7. `compiler/normalize.ts`: remove the range warning (`:220-224`); add the warning "labels.highlightedOnly has no effect without encoding.color.highlight." when `labels.highlightedOnly` is true and there is no highlight.
8. `charts/_shared/highlight-filter.ts` (new): `export function filterHighlighted<T extends Mark>(marks: T[], highlight: readonly string[] | undefined, colorField: string | undefined): T[]`; a mark passes when `mark.seriesKey ?? String(mark.data?.[colorField])` is in `highlight`; with no highlight it returns `marks`. Call it in `charts/bar/index.ts` and `charts/column/index.ts` where `targetMarks` is computed (about `:76`, next to `filterByDensity`) when `labels.highlightedOnly` is true, and pass the same filtered set to the label plan so measurement matches.
9. Codebase map: the "Stroke-vs-fill palette selection, muted color" row (`:34`) gains "muted from `theme.colors.muted`; explicit range/scheme keeps highlight"; add "Design diagnostics `data.outside-domain`, `annotations.unplaced` | `design/{domain,annotation}-diagnostic.ts`; drops recorded through `AnnotationContext.onUnplaced` into `ChartLayout.unplacedAnnotations`".

Out of scope: labels on highlighted line or area series (lines have no value labels; endpoint labels already skip muted series); diagnosing anchors that extrapolate beyond a linear domain.
Done when: `bun run test -- packages/engine/src/design packages/engine/src/annotations packages/engine/src/compile/__tests__ packages/engine/src/compiler/__tests__/normalize-highlight packages/engine/src/compiler/__tests__/validate-highlight packages/engine/src/layout/__tests__/scales-highlight packages/engine/src/charts/_shared packages/engine/src/charts/bar packages/engine/src/charts/column packages/engine/src/charts/line packages/engine/src/__tests__/legend packages/vanilla/src/__tests__/highlight-transition`, `bun run build && bun run typecheck`, `bun run lint` pass, and check-lane is clean. Hand-off names stories with highlight plus explicit colors whose baselines change.

##### Lane 2/d brief: font embedding (#147, #148)

Goal: exports embed the fonts the caller passes, find fonts from any `woff`/`woff2` source the page declares, say which fonts they could not embed, and never let a family name break out of its CSS rule.

1. `packages/vanilla/src/font-embed.ts` (new): move `collectUsedFonts` (`export.ts:117`), `findFontFaceRules` (`:141`), `fetchFontsAsBase64` (`:200`), `injectFontsIntoSVG` (`:239`) and `embedFonts` (`:270`) here unchanged first (one commit, export tests green), with `export.ts` re-exporting `embedFonts` so every import path keeps working.
2. `findFontFaceRules`: accept any `url(...)` whose `format()` is `woff2` or `woff`, or whose path ends in `.woff2`/`.woff`; resolve relative URLs against the rule's `parentStyleSheet.href` (fall back to `document.baseURI`); a `data:` URL is used as is with no fetch; `blob:` and other URLs are fetched.
3. `embedFonts(svg, { fonts, onFontWarning })`: explicit `fonts` are base64-encoded from `data` and win over page rules for the same family, weight (normalized to a string, default `'400'`) and style (default `'normal'`); `fetchFontsAsBase64` reports a failure as `onFontWarning({ ..., reason: 'fetch-failed', url })` instead of swallowing it; each used family/weight/style with no source reports `'unsupported-source'` when `document.fonts` holds a loaded face of that family, else `'no-source'`. One warning per family/weight/style per export.
4. #148: `injectFontsIntoSVG` writes `font-family: ${cssString(family)}` where `function cssString(value: string): string` (in `font-embed.ts`) returns the value in single quotes with `\` → `\\`, `'` → `\'`, newline → `\a `, and other control characters dropped. Weight and style are written from the normalized values only (`/^\d{3}$|^normal$|^bold$/` and `normal|italic`; anything else becomes `400`/`normal`).
5. `export.ts` `exportSVGWithFonts` (`:348`), `prepareRasterSVG` (`:472`), `exportPNG` (`:500`), `exportJPG` (`:532`): pass `fonts` and `onFontWarning` from the options to `embedFonts`. `chart-export.ts` `createChartExporter` (`:52`) passes them through for every format; plain `'svg'` still never embeds.
6. `table-export.ts` `exportTable` (`:41`): pass both fields to its `embedFonts` call.
7. Codebase map: the "Export (SVG/PNG/JPG/CSV)" row (`:118`) points font embedding at `font-embed.ts` (`embedFonts`, explicit `fonts`, `onFontWarning`).

Out of scope: subsetting fonts; reading bytes from FontFace objects; fonts in GIF export beyond what `embedFonts` already gives it.
Done when: `bun run test -- packages/vanilla/src/__tests__/font-embed packages/vanilla/src/__tests__/export packages/vanilla/src/__tests__/table-export packages/vanilla/src/__tests__/font-race`, `bun run build && bun run test:static`, `bun run build && bun run typecheck`, `bun run lint` pass, and check-lane is clean.

#### EA release (9.4.0), after `ra-phase-2` and the user's go-ahead (it pushes and publishes)

1. On `sprint/refine-annotate` at the tag: `bun run test:visual`; view each diff; `bun run test:visual:update` only for stories whose change is the intended one (pie/donut labels and hole sizes, highlight with explicit colors); commit baselines with a line per story.
2. Docs: `docs/reference/encoding.md` (ScaleConfig `domainMin`/`domainMax`; AxisConfig `labelPrefix`, `tickStep`, plus the missing `values` and `labelSuffix` rows and `label` → `title`); `docs/reference/chrome.md` (LabelConfig `highlightedOnly` and arc affixes; EndpointLabelsConfig `prefix`/`suffix`); `docs/reference/marks.md` (`innerRadius` units); `docs/reference/theme.md` (`colors.muted`); `docs/reference/export.md` (`fonts`, `onFontWarning`, `ExportFont`, `FontEmbedWarning`); `docs/reference/authoring.md` (the two diagnostic codes). Then `bun run generate && bun run check:generated`.
3. Root `CHANGELOG.md`: a `## [9.4.0] - <date>` section: Added (one-sided domains, axis prefix and tooltip affixes, endpoint affixes, pie affixes, tickStep, two diagnostics, highlight with explicit colors and theme muted color, highlightedOnly, export `fonts`/`onFontWarning`); Fixed (#146, #147, #148, #151, each with its issue number); Changed (`innerRadius` 1 and up is pixels; a range or scheme no longer disables highlight).
4. `docs/codebase-map.md` rows from each lane brief (check they landed).
5. `bun run test:scripts`; `node scripts/release.mjs minor --dry-run` and show the user the printed entry.
6. Stop for the user's go-ahead. Then merge `sprint/refine-annotate` into OpenChart main, `node scripts/release.mjs minor`, wait until `npm view @opendata-ai/openchart-vanilla@9.4.0 version` prints 9.4.0, close #146, #147, #148, #151 with the release link, record the release commit in the Log.

---


### Phase 3: direct editing on Annotate, note list, settings and tooltips; Refine shows only its sections, colors and legend UI, marks, labels and sorting operations

Demo: `bun run dev`, revenue sample, Annotate: click a note on the chart to select it and edit its text and anchors in the settings; add a typed range note; pick tooltip columns. Refine on a line chart shows Horizontal axis, Vertical axis, Colors, Labels, Lines, Legend only; pick a palette and highlight Amazon.
Depends on: phase 1
Scaffold: c839e37
Test cases: see the 07 and 06 lists below.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/editor/state/state.ts, src/editor/state/canvasReducers.ts, src/editor/state/selectors.ts, src/editor/Canvas.tsx, src/editor/CanvasToolbar.tsx, src/editor/canvas/useCanvasParts.ts, src/editor/canvas-regressions.browser.test.tsx | contracts, src/editor/canvas/selection-route.ts, src/core/annotation-placement.ts, src/editor/canvas/Preview.tsx, plans/design/mocks/Annotate.dc.html, plans/design/renders/Annotate.png, plans/design/mocks/Main.dc.html, plans/design/renders/Main.png | src/editor/canvas-annotate.browser.test.tsx, src/editor/canvas.browser.test.tsx, src/editor/state/state-ui.test.ts, src/editor/state/state.test.ts, src/editor/state/selectors.test.ts, src/steps/visualize/annotate/annotate-operations.browser.test.tsx (its title, temporal and canvas cases), src/steps/data/authoring.browser.test.tsx -t "direct title" | gpt-6.1-sol | merged | foreman/ra-3a | listed tests and `bun run typecheck` pass; 1440×900 screenshot of Annotate's toolbar and Refine's toolbar checked by the orchestrator against Annotate.png and Main.png |
| b | L | src/steps/visualize/annotate/AnnotateTab.tsx, src/steps/visualize/annotate/AnnotationsSection.tsx, src/steps/visualize/annotate/AnnotationList.tsx, src/steps/visualize/annotate/AddWithValues.tsx, src/steps/visualize/annotate/AnnotationSettings.tsx, src/steps/visualize/annotate/TooltipsSection.tsx, src/steps/visualize/annotate/annotations.ts, src/ui/SelectList.tsx, src/steps/visualize/annotate/annotate-regressions.browser.test.tsx, src/ui/Section.tsx (named disclosure group only), src/ui/Section.browser.test.tsx | contracts, src/core/operations/annotation-input.ts, src/core/replace-notice.ts, src/ui/ReorderList.tsx (row classes), src/ui/Menu.tsx, src/ui/Checkbox.tsx, plans/design/mocks/Annotate.dc.html, plans/design/renders/Annotate.png, plans/design/mocks/AnnotatePhone.dc.html, plans/design/renders/AnnotatePhone.png, plans/design/mocks/AnnotateVariants.dc.html, plans/design/renders/AnnotateVariants-1.png, plans/design/renders/AnnotateVariants-4.png, plans/design/renders/AnnotateVariants-5.png, plans/design/mocks/PhoneSheets.dc.html, plans/design/renders/PhoneSheets.png | src/steps/visualize/annotate/AnnotationsSection.browser.test.tsx, src/steps/visualize/annotate/TooltipsSection.browser.test.tsx, src/steps/visualize/annotate/AnnotateTab.browser.test.tsx, src/steps/visualize/annotate/annotations.test.ts, src/steps/visualize/PhoneSheet.browser.test.tsx, src/steps/visualize/chart-type/ChartTypeTab.browser.test.tsx -t "switch keeps notes", src/steps/data/authoring.browser.test.tsx -t "annotation" | gpt-6.1-sol | merged | foreman/ra-3b | listed tests and `bun run typecheck` pass; `annotate-selection.browser.test.tsx` passes at the phase gate; screenshots at 1440×900 (text note selected; range selected; line with refused anchor; Tooltips open) and 390×844 (sheet with Add with values open) checked against Annotate.png, AnnotateVariants-1/-4/-5, AnnotatePhone.png, PhoneSheets.png |
| c | L | src/steps/visualize/refine/RefineSections.tsx, src/steps/visualize/refine/RefineTab.tsx, src/steps/visualize/refine/ChartRefine.tsx, src/steps/visualize/refine/ColorsSection.tsx, src/steps/visualize/refine/LegendSection.tsx, src/steps/visualize/refine/HighlightRows.tsx, src/steps/visualize/refine/AxisSection.tsx, src/steps/visualize/refine/MarkSection.tsx, src/steps/visualize/refine/ChartRefine.browser.test.tsx, src/steps/visualize/refine/refine-operations.browser.test.tsx, src/steps/visualize/refine/SeriesColor.browser.test.tsx, src/ui/PalettePicker.tsx, src/ui/ColorField.tsx, src/specimen/StatusSpecimens.tsx, src/steps/visualize/refine/refine-sections-regressions.browser.test.tsx, src/steps/data/authoring.browser.test.tsx (the two cases at :126 and :153 only), src/steps/visualize/PhoneSheet.browser.test.tsx (the Color by Escape case at :55 only), src/steps/visualize/chart-type/ChartTypeTab.browser.test.tsx (the "Color for Amazon" query at :269 only), src/steps/visualize/refine/LabelsSection.tsx (optional operations prop only), src/steps/visualize/refine/SortingSection.tsx (optional operations prop only) | contracts, src/core/refine/color-controls.ts, src/core/refine/legend-label-controls.ts, src/core/refine/palettes.ts, src/core/series-style.ts, plans/design/mocks/Main.dc.html, plans/design/renders/Main.png, plans/design/mocks/Pickers.dc.html, plans/design/renders/Pickers.png, plans/design/mocks/RefineHighlight.dc.html, plans/design/renders/RefineHighlight.png, plans/design/mocks/RefineBars.dc.html, plans/design/renders/RefineBars.png, plans/design/mocks/RefineVariants.dc.html, plans/design/renders/RefineVariants-3.png, plans/design/renders/RefineVariants-6.png, plans/design/mocks/Phone.dc.html, plans/design/renders/Phone.png, DESIGN.md | src/steps/visualize/refine/RefineSections.browser.test.tsx, src/steps/visualize/refine/ColorsSection.browser.test.tsx, src/steps/visualize/refine/LegendSection.browser.test.tsx, src/ui/PalettePicker.browser.test.tsx | gpt-6.1-sol | merged | foreman/ra-3c | `bun run test -- src/steps/visualize/refine src/ui/PalettePicker src/ui/inputs` and `bun run typecheck` pass; screenshots of Refine at 1440x900 for the bar sample in Highlight (against Main.png Colors), the revenue line in Highlight (RefineHighlight.png Colors), a stacked column Legend (RefineBars.png Legend), and a 51-category bar (RefineVariants-6.png Colors), plus the phone sheet at 390x844 (Phone.png), checked by the orchestrator |
| d | M | src/core/operations/refine-marks.ts, src/core/operations/refine-legend-labels.ts, src/core/operations/refine-chart.ts, src/core/operations/refine-chart-spec.ts, src/core/refine/mark-controls.ts, src/core/refine/legend-label-controls.ts, src/core/refine/chart-controls.ts, src/core/refine/readers.ts, src/core/operations/refine-marks-regressions.test.ts | contracts, src/core/refine/controls.ts, src/core/series-style.ts, src/core/operations/refine-chart-edit.ts | src/core/operations/refine-marks.test.ts, src/core/operations/refine-labels.test.ts, src/core/operations/sorting-order.test.ts, src/core/refine/round-trip.test.ts | gpt-6.1-sol | merged | foreman/ra-3d | `bun run test -- src/core/operations/refine src/core/operations/sorting-order src/core/refine` and `bun run typecheck` pass |

#### Scaffold for phase 3 (one commit, the orchestrator)

#### phase 3 scaffold (07 part)
1. `src/editor/canvas/design-review.ts`: move the body of `review` (`Preview.tsx:106-127`) into `designReview(spec: SupportedSpec, instance: ChartInstance | TableInstance | GeoMapInstance, container: HTMLElement): DesignDiagnostic[]`.
2. `Preview.tsx` implements the contract: the edit mount passes `onSelect`/`onDeselect` (through `latest.current`) and `selectedElement` when given; `select(element)` calls `chart.select(element)` or `chart.deselect()` when the instance is a chart mounted with `editing`, else nothing; a `drawn()` callback replaces `review` at every call site (mount, update, MutationObserver) and calls `onReview(designReview(...))` then, for a chart, `onDrawn(chart.layout)`. Browser cases in `src/editor/canvas/preview-contract.browser.test.tsx` (mount `Preview` through `renderStudio` on `#/visualize/annotate` once 3/a lands; until then it mounts `Preview` directly with `editing`): `onDrawn` fires after mount and after an update with the new layout; `select` of an annotation element selects it (the engine's `getSelectedElement`, observed through `onSelect`); `select(null)` fires `onDeselect`.
3. `src/editor/canvas/selection-route.ts` implemented, cases in `selection-route.test.ts` (annotation on Annotate → part; annotation on Refine → null; chrome on Annotate → null; repeated id → null).
4. `src/ui/SelectList.tsx` stub (props below, renders `null`) and its export in `src/ui/index.ts`.
5. `src/test/annotate-step.ts`: `openAddWithValues(studio)` (opens the "Add with values" head if `aria-expanded="false"`), `addTypedNote(studio, { kind: 'Text' | 'Range' | 'Line', anchors: string[], text: string })` (opens, presses the kind in group "Note type", fills the "Anchored at" inputs in order, the "Text"/"Label" field, presses "Add note"/"Add range"/"Add line"), `annotationList(studio)` (grid "Annotations"), `annotationRow(studio, label)` (row whose name starts with label). `src/test/canvas-step.ts`: move `pinObservation`, `details`, `yearSelect` and `choose2021` out of `canvas.browser.test.tsx` unchanged.
6. Rewrite existing tests to the new behavior (they fail until the lanes land): `annotate-operations.browser.test.tsx` (delete `enableCanvasEditing`; tests open `#/visualize/annotate`; `:18-38` uses `addTypedNote({ kind: 'Text', anchors: ['2022-01-01', '300'], text: 'Peak' })`; Remove names "Remove Midpoint", "Remove First imported note", "Remove First note"; list queries use `annotationList`); `AnnotateTab.browser.test.tsx:15-23`, `:65-93` (typed add via helper; refusal case with `kind: 'Line', anchors: ['lots'], text: 'Target'` expecting the inline alert "Use a numeric anchor on a numeric axis."; empty list text "No notes yet."); `annotations.test.ts` (kind options `[['text','Text'],['range','Range'],['refline','Line']]`, drop `REFERENCE_AXIS_OPTIONS`); `authoring.browser.test.tsx:85-97` (open the disclosure before and after `leaveAndReturn`; Text kind, the "Anchored at" inputs "Anchor revenue", field "Text"), `:164-182` (open Annotate with `goToTab(studio, 'Annotate')` instead of the switch), `:220-223` (`addTypedNote({ kind: 'Line', anchors: ['20'], text: 'Target' })` — `noteAxes` gives the bar's x); `PhoneSheet.browser.test.tsx:75-109` (open the disclosure; field "Text"; the last field case scrolls "Text" inside the disclosure into view); `ChartTypeTab.browser.test.tsx:259-273` (`addSwitchNote` uses `addTypedNote`); `canvas.browser.test.tsx:169-180` becomes "entering Annotate clears the year filter" (choose 2021 on Refine, `goToTab(studio, 'Annotate')`, "Preview through" gone from the preview, no "Preview through year" button; back on Refine the select reads 2024); `state-ui.test.ts:22-29` becomes "entering Annotate clears the preview year" (routeChanged to annotate sets `previewYear: null`; to refine keeps it) and `:192` drops `editingSet`; `state.test.ts:19` drops `editing`.
7. Typecheck, lint; dispatch.

```ts
// src/ui/SelectList.tsx (3/b implements): React Aria GridList, selectionMode 'single', selection follows press
export interface SelectListProps<T> {
  label: string;                         // accessible name, e.g. "Annotations"
  items: readonly T[];
  getKey: (item: T) => string;
  getTextValue: (item: T) => string;     // row name, e.g. "Peak, Text"
  selectedKey: string | null;
  onSelect: (item: T) => void;           // press, Enter or Space on a row
  children: (item: T) => ReactNode;      // row content; may hold buttons
}
```

#### phase 3 test cases
- (3/a, `src/editor/canvas-annotate.browser.test.tsx`) no "Edit chart elements" switch on any route (desktop and inside "Preview options" at 390px); on Annotate the title double-click edit works with undo "Edit the title"; Annotate → Publish → Refine: `pinObservation` pins on Publish and on Refine; toolbar hint reads "Double-click text to edit. Drag notes to move them." on Annotate and "Inspect values below. Open Annotate to edit text and notes on the chart." on Refine (assert the Annotate text gone first); a click on the chart title on Annotate selects it without moving it (download: `chrome.title` unchanged, undo disabled); a double-click note on the revenue chart is listed and its row selected; with a filter (year 2021 picked on Refine) the Annotate canvas is not in edit mode until the year is cleared (covered by the year case).
- (3/a, node `selectors.test.ts`) `isCanvasEditing` true only for visualize/annotate with `previewSpec === spec`; `deskHint(route)` returns the two strings.
- (3/b, `AnnotationsSection.browser.test.tsx`) hint "Double-click the chart where the note goes."; head meta "None" and "No notes yet." with no notes, "2" with two; typed Text, Range and Line each add by keyboard alone (Tab, Space, typing, Enter) with labels "Add the note “Peak”", "Add the range “Recession”", "Add a line at 300"; on a pie, choosing Range shows "Range and Line need an axis of numbers or dates, and a pie has none. Text notes still work." in place of the anchor fields, with no Add button and no note added; rows read "<label>, Text|Range|Line"; a range with no label lists its start "2020"; pressing a row selects it (`aria-selected="true"`, the other row false) and shows its settings; "Anchored at" edit moves the note (download whole note) with "Move the note “Peak”"; "lots" in "Anchor revenue" shows "Use a numeric anchor on a numeric axis." under Anchored at and the note keeps its anchor; Text edit "Edit the note “Peak”"; connector off writes `connector: false` with "Remove the connector from the note “Peak”"; Show on phones on writes `responsive: false` with "Show the note “Peak” on phones" and hides the help; off shows the board help verbatim; range settings show "Label", "Range start year", "Range end year", "Show on phones" and no connector; line settings "Label", "Line value".
- (3/b, phone) 320px Phone preset with two notes and Show on phones off for both: one label in place and numbered note "1" text below the chart; turn it on for the second: both labels in place, no numbered note.
- (3/b, `TooltipsSection.browser.test.tsx`) collapsed meta "Default"; "Add a column" menu adds year then revenue, meta "year and revenue" (column names as in data); label "Revenue ($bn)" commits on blur; one undo step per change named "Show year and revenue in tooltips"; Remove year → "Show revenue in tooltips"; removing the last → "Use the default tooltip"; hint "Hover the chart on Refine to check."; open Refine, hover the 2024 Amazon point: the preview's `tooltip` role shows the title "2024" (the engine's shared tooltip uses the x field as its title) and then exactly one row, "Revenue ($bn)" 638 (if the engine tooltip has no `tooltip` role, `foreman defer`); on a project with an extra column Note, Publish says "The Note column stays in this project." before and lists Note among leaving columns after adding it to tooltips.
- (3/b, phase gate, needs 3/a; `annotate-selection.browser.test.tsx`) start with the first note's row selected; click the second note on the chart: its row selected, first not; a note filtered out in Data (seed a note at 2019, Data filter year ≠ 2019) reads "<label>, Not on the chart", its row still selects and its anchor edits; Undo the filter clears the status.


#### Scaffold brief items (06)

1. `metadata.ts`: the phase 3 appends (section 2).
2. `src/test/json-pointers.ts`: `changedPointers(before: unknown, after: unknown): string[]` (recurse into plain objects present on either side, a missing side read as `{}`; arrays and primitives compared whole by `JSON.stringify`; RFC 6901 escaping) and `isTouched(pointer: string, touches: readonly string[]): boolean` (equal, or under a touch).
3. `src/core/refine/round-trip.test.ts` (below), failing for the phase 3 operations.
4. `src/ui/PalettePicker.tsx` stub exporting `PalettePickerProps` and a component throwing "not implemented"; export from `src/ui/index.ts`. `PalettePickerProps = { label: string; options: readonly { id: string; name: string; colors: readonly string[] }[]; value: string; onChange(id: string): void }` (a React Aria `Select`; trigger shows the selected strip, options a strip plus name; `id` for Theme is `'theme'`).
5. `ColorFieldProps` gains `swatches?: readonly string[]` (types only in the scaffold).
6. DESIGN.md component rows: "Palette picker" (Select whose trigger and options show a strip of up to 7 swatches and the palette name; Pickers board) and "Color field swatches" (theme colors as a "Palette colors" group of pressed-state swatch buttons below the hue slider).
7. Failing tests: `src/core/operations/refine-marks.test.ts`, `src/core/operations/refine-labels.test.ts`, `src/core/operations/sorting-order.test.ts`, `src/steps/visualize/refine/RefineSections.browser.test.tsx`, `src/steps/visualize/refine/ColorsSection.browser.test.tsx`, `src/steps/visualize/refine/LegendSection.browser.test.tsx`, `src/ui/PalettePicker.browser.test.tsx`.

#### Round-trip test (`src/core/refine/round-trip.test.ts`, phase 3 scaffold)

For every gallery type except table, for every operation in `refineOf(refineProject(type).spec)`, for each representative input in the table below that the type admits: run through `applyOperation` with the deterministic context; when ok, assert `REFINE_CONTROLS[name].read(after, parsed)` deep-equals `operations[name].parse(input)`, and every pointer in `changedPointers(before.spec, after.spec)` is `isTouched` by `touches(before chart, parsed)` (minus `/chartType`, which is not in the spec); when refused, the case must be in the expected-refusal list in the file (written out: e.g. `mark.setStack` on area without a series is not in the fixtures, so no entry). Also asserted: every listed op has a `REFINE_CONTROLS` entry and is registered in `operations`.

Representative inputs: axis ops on each existing axis (`title:'T'`, `shown:false`, `format:',.1f'`, `choice:'true'`); `labels.setEndpointLabels {choice:'off'}`; `labels.setDataLabels {choice:'all'}`; `labels.setFormat {format:',.0f',prefix:'$',suffix:'bn'}` (arcs `{format:'.0%'}`); `labels.setPlacement {placement:'inside'}`; `colors.setSeriesColor {ref: series:<first name>, color:'#d9622b'}`; `colors.setPalette {scheme:'blue'}` then `{scheme:null}`; palette then highlight and highlight then palette as two sequences; `colors.setSingleColor {color:'#1b7fa3'}` (types without a series only); `colors.setHighlight {values:[<first name>]}`; `legend.setPosition {position:'top'}`; `legend.setShown {choice:'off'}`; `mark.setStack` each choice; percent on a value axis with and without an axis format; `bars.setSpacing {percent:30}` on bar and on a column whose x is temporal; `lines.setWidth {width:3}` (line built with no Group by) and `lines.setSeriesStyle {ref: series:Acme, lineStyle:'dashed'}`; `sorting.setOrder` each `by` on the category axis.

#### Test cases (phase 3, 06)

Node (3/d):
- `mark.setStack {choice:'grouped'}` on stacked-bar: value channel `x.stack: null`, derived `grouped-bar`; label "Group the bars". `'stacked'` on grouped-column: `y.stack: 'zero'`, "Stack the columns". `'percent'` on stacked-bar with no format: `x.stack: 'normalize'`, `x.axis.format: '.0%'`; label "Show bars as share of total". Percent with `x.axis.format: ',.1f'` keeps it. On stacked-area `'grouped'`: `y.stack: null`, "Overlap the areas"; `'stacked'` "Stack the areas"; `'percent'` "Show areas as share of total". On area with no series: refused "Choose a Group by column in Chart type first." Guard: line "Stack mode does not apply to a line chart."
- `bars.setSpacing {percent:20}` on bar: `y.scale.paddingInner: 0.2`, label "Set bar spacing to 20%"; on column (ordinal x) `x.scale.paddingInner`, "Set column spacing to 20%"; on column with temporal x: `x.scale.padding: 0.2`. `{percent:95}`: input “percent” must be between 0 and 90. Guard on line: "Bar spacing does not apply to a line chart."
- `lines.setWidth {width:3}` on a line with no series: mark becomes `{ type:'line', strokeWidth:3 }` (object mark spread); "Set line width to 3". `{width:9}`: input “width” must be between 0.5 and 8.
- `lines.setSeriesStyle {ref:'series:Acme', lineStyle:'dashed'}`: `seriesStyles.Acme.lineStyle 'dashed'`, `seriesStyles.Other` kept; "Dash the Acme line". `'dotted'` "Dot the Acme line"; `'solid'` "Make the Acme line solid"; `{strokeWidth:3}` "Set the Acme line width to 3"; both fields "Change the Acme line style". Unknown series: "There is no Zeta series in this chart." No field given: input “lineStyle” or “strokeWidth” is required.
- `labels.setFormat {prefix:'$',suffix:'bn'}` on bar: `labels: { color:'#333333', prefix:'$', suffix:'bn' }`; "Set label prefix to “$” and suffix to “bn”". `{format:',.0f'}` "Set label format to “,.0f”". All three: "Set label format to “,.0f”, prefix to “$” and suffix to “bn”". `{prefix:''}` deletes `labels.prefix`; label "Clear the label prefix" ("Clear the label suffix", "Clear the label format"; with other fields set, the cleared one reads "no prefix", e.g. "Set label format to “,.0f” and no prefix"). `{format:'.1%%'}`: input "“.1%%” is not a number format, such as ,.1f." Labels hidden (`labels:false`): "Show value labels first." Prefix on pie: "Slice labels take a number format only, not a prefix or suffix." Guard on line: "Label format does not apply to a line chart."
- `labels.setPlacement {placement:'inside'}` on bar: "Place labels inside the bars"; `'outside'` "Place labels outside the bars"; `'adaptive'` "Place labels automatically"; columns say "columns". Hidden: "Show value labels first." Guard on dot: "Label placement does not apply to a dot plot."
- `sorting.setOrder` on bar (category y): `{axis:'y',by:'value',descending:true}` writes `y.sort: '-x'`, "Sort the bars by value, largest first"; ascending `'x'`, "..., smallest first"; on column `'-y'`/`'y'`, "columns"; `by:'name'` `'ascending'` "Sort the bars by name, A to Z", descending "Z to A"; `by:'data'` `null` "Use data order for the bars"; `by:'manual', order:['Core','Acme','Beta']` writes the list, "Put the bars in a hand-set order". `by:'data', descending:true`: input “descending” must be false for data order. Same for manual. Manual missing or repeating a name: input “order” must name every category exactly once. On dot/lollipop/range the noun is "categories". Quantitative axis: "Category sorting requires a category field on the vertical axis." Guard on line.

Browser (3/c), `renderStudio` and role queries:
- `RefineSections.browser.test.tsx`: full section heading list (Section head button names, `meta` included as today's ChartRefine test does) for: bar sample "A clear comparison": Horizontal axis, Vertical axis, Colors One color, Labels, Sorting Data order; revenue line (default sample, which has an authored `scale.range`): Horizontal axis, Vertical axis, Colors Series, custom colors, Labels, Legend Automatic; a stacked bar (choose Stacked bar in Chart type on the revenue sample): Horizontal axis, Vertical axis, Colors, Labels, Sorting, Legend; pie (seeded `project` shaped exactly as `chartType.choose` writes it, since filtering the revenue sample to one year through the UI is impractical): Colors, Labels, Legend; scatter: Horizontal axis, Vertical axis, Colors, Labels, Legend. No "Field", "Color by" select, "Small multiples" or "Interval endpoint" control in any Refine section (scoped to the Refine tabpanel).
- `ColorsSection.browser.test.tsx`: highlight Amazon on the revenue line: Color mode "Highlight", tick "Highlight Amazon"; Undo label "Highlight Amazon"; the four other rows show "<name> is muted"; the chart's legend or endpoint labels still name all five; Undo restores the document's `scale.range` (five custom colors) exactly. Bar sample: Color by "Highlight", choose "Highlighted bar" India: Undo "Highlight India"; section meta "India highlighted". Bar sample "Bars" mode: "Bar color" hex `#1b7fa3` + Enter writes `mark.fill = '#1b7fa3'` with no `encoding.color` (the mark-paint shape phase 1 shipped, see the #153 Log entry), Undo "Use one color, #1b7fa3". One color is refused inline on a stacked bar (via API is the guard; in the UI the row is absent): assert the "Bar color" row is absent on the stacked bar and present on the bar. Palette: choose "Blues" in "Palette" on the revenue line: Undo "Use the Blues palette", rows' swatches change. 13 categories (seeded bar colored per category): "Colors repeat after 12. Consider highlighting a few." 21 categories: also "Rows for single colors stop at 20 series; this chart has 21 categories." and no rows.
- `LegendSection.browser.test.tsx`: revenue line: Legend position "Top" writes `legend.position:'top'`, Undo "Move the legend to the top"; Legend shown "Hidden" → "Hide the legend"; help "Hidden while endpoint labels name the lines." shown on the revenue line with Legend shown Automatic, absent after choosing Shown.
- `PalettePicker.browser.test.tsx`: options named by palette name; keyboard choose calls `onChange` once with the id; the trigger is named "Palette" and shows the selected name.
- Rewritten existing tests (3/c owns): `ChartRefine.browser.test.tsx` section-order cases replaced by `RefineSections.browser.test.tsx` (old asserted line: axes, Colors, Labels, Lines; bar: + Bars, Sorting; new lists above assert the same sections that remain, Lines and Bars arrive in phase 5); "Small multiples splits the chart by company" deleted (covered by `chart-type-operations.browser.test.tsx:167`). `refine-operations.browser.test.tsx`: "refusing one color" and "splitting by company clears the color field refusal" and "a column named __none__ can be chosen as Color by" stay in that file but drive the Chart type tab's Group by instead of the removed Refine "Color by" select (the `__none__` case has no twin elsewhere, so it is rewritten, not deleted); the blank series row is named "Blank series color" and its undo label stays "Set the blank series color to <hex>". `SeriesColor.browser.test.tsx`: names change from "Color for Amazon" to "Amazon color"; assertions unchanged.

##### Lane 3/a brief
1. `state.ts`: delete `editing` (field, doc, initial, action `editingSet`); `selectionResets` doc drops "turning editing on or off". `canvasReducers.ts`: delete `editingSet`; `previewYearChanged` sets only `previewYear`; `routeChanged` also sets `previewYear: null` when `route.name === 'visualize' && route.tab === 'annotate'`, and keeps state identity otherwise as today. Check: `bun run test -- src/editor/state`.
2. `selectors.ts`: `isCanvasEditing(route: EditorRoute, previewSpec: SupportedSpec, spec: SupportedSpec): boolean` and `deskHint(route: EditorRoute): string` (Annotate: "Double-click text to edit. Drag notes to move them."; else "Inspect values below. Open Annotate to edit text and notes on the chart."). Check: `bun run test -- src/editor/state/selectors`.
3. `Canvas.tsx`: `Paper` computes `editing = useShownValue(isCanvasEditing(route, previewSpec, spec), isHidden) ?? false` and passes to `Preview`: `editing`, `onSelect` (via `routeSelection`; on a result dispatch `partSelected` and `navigate({ name: 'visualize', tab })` when `tab` differs), `onDeselect` (`refFromElement` → `partDeselected`), `onDrawn` (when `previewSpec === spec` and the spec is a chart: `placementReported(unplacedAnnotationIds(chart, layout))`, else `placementReported([])`), `selectedElement` (`state.selectedPart ? elementFromRef(state.selectedPart, spec) : null`). `useCanvasEdit`: after a successful append (`apply` returns true) dispatch `partSelected({ kind: 'annotation', id })`. `EditHint` renders `deskHint(route)` and only below `lg` (`lg:hidden`), and only for charts with data. Remove `EDITING_HINT`/`READING_HINT`. Keep the file under 250 lines by moving `useCanvasEdit` and the new select/draw handlers into `src/editor/canvas/useCanvasParts.ts` (owned by 3/a; add to Owns at dispatch).
4. `CanvasToolbar.tsx`: delete `EditSwitch` and the `Switch` import; the year control renders only when `years.length > 1` and the route is not visualize/annotate (desktop and popover); from `lg` up a `<span className="type-label text-ink-2">{deskHint(route)}</span>` sits after `WidthControls` and before `HistoryControls` when the spec is a chart with data. Update the module doc comment.
5. Regressions file: a case per bug found, or "a hidden canvas does not remount when the route changes from Annotate to Data" (the chart SVG element is the same object after returning).
- Out of scope: the inspector list and settings (3/b), `Preview.tsx` (scaffold), selection on other tabs (RFC 06 phase 7).
- Done when: the Tests column passes (`bun run test -- src/editor/canvas-annotate src/editor/canvas.browser src/editor/state`, `bun run test -- src/steps/visualize/annotate/annotate-operations -t "title|temporal|canvas"`, `bun run test -- src/steps/data/authoring -t "direct title"`), `bun run typecheck`, screenshots.

##### Lane 3/b brief
1. `src/ui/SelectList.tsx`: GridList with `selectionMode="single"`, `selectedKeys` from `selectedKey`, `onAction`/`onSelectionChange` → `onSelect`; rows use `ReorderList`'s `ROW_CLASSES` look (`option-row`, `data-selected:border-l-accent data-selected:bg-panel`, 2px accent leading rule); no drag. One line in the choices report (new primitive). Browser cases in the lane's section test (selection by press and by Enter).
2. `annotations.ts`: `ANNOTATION_KIND_OPTIONS` `[text 'Text', range 'Range', refline 'Line']`; delete `REFERENCE_AXIS_OPTIONS`; `annotationLabel(note)`: text → `text`; else non-empty `label`; else `anchorText` of `x1 ?? y1` (range) or `x ?? y` (line); `TYPE_WORDS = { text: 'Text', range: 'Range', refline: 'Line' }`; `rangeLineReason(spec): string | undefined` = "Range and Line need an axis of numbers or dates, and a <name> has none. Text notes still work." with `<name>` = `chartTypeDef(deriveChartType(spec))?.name.toLowerCase() ?? 'chart'`, undefined when `noteAxes` gives both.
3. `AddWithValues.tsx` (inside `<Section title="Add with values" defaultExpanded={false}>`): `Field label="Type"` with `Segmented label="Note type"` over the kinds; "Anchored at" row: Text → two `TextField`s "Anchor <x field>", "Anchor <y field>"; Range → "Range start <field>" "to" "Range end <field>" on `noteAxes(chart).range`; Line → "Line value" on `noteAxes(chart).line`; then "Text" (Text kind) or "Label" field; button "Add note"/"Add range"/"Add line" (disabled while text is blank). Drafts persist with `useAuthoringDraft` keys `annotation.kind`, `annotation.x`, `annotation.y`, `annotation.start`, `annotation.end`, `annotation.text` (default kind `'text'`). Submit through `applyInDialog`; refusal shown under the Type field's group as today (`Field error`); success clears text. On a chart with `rangeLineReason`, choosing Range or Line shows that sentence instead of the anchor fields and no Add button.
4. `AnnotationList.tsx`: `SelectList label="Annotations"` over `chart.annotations` (rows keyed by id, index fallback), text value `${label}, ${state.unplaced.includes(id) ? 'Not on the chart' : TYPE_WORDS[type]}`, content: label (truncate), muted type word or status, "Remove" (`aria-label` `Remove ${label}`; note without id keeps today's notice "This note needs an id. Give it one in View JSON."). Press: `dispatch({ type: 'partSelected', part })` then `previewRef.current?.select(elementFromRef(part, spec))`. Empty: "No notes yet.".
5. `AnnotationSettings.tsx`: for the note `findNote`-ed from `state.selectedPart` (nothing when absent), per board: text note → "Text" (`DraftTextField`, stack), "Anchored at" (two `DraftTextField width="short"` named as in step 3), `Checkbox` "Draw a connector to the anchor" (checked when `connector !== false`), `Checkbox` "Show on phones" (checked when `responsive === false`) plus, when unchecked, the help paragraph without "Here it is note 1."; range → "Label", start/end, "Show on phones"; line → "Label", "Line value", "Show on phones". Each commit is one `annotation.update` via `applyInDialog`; a refusal shows under that field (`Field error`), cleared on the next success.
6. `AnnotationsSection.tsx`: `Section title="Annotations" meta={count || 'None'}` with, in order: hint paragraph ("Double-click the chart where the note goes." with `pointer-coarse:hidden`, "Double-tap the chart where the note goes." with `hidden pointer-coarse:inline`), `AddWithValues`, `AnnotationList`, `AnnotationSettings`.
7. `TooltipsSection.tsx` (charts only): `Section title="Tooltips" defaultExpanded={false} meta={fields.length ? namesText(fields) : 'Default'}`; header row "Column", "Label", "Format"; one row per channel of `encoding.tooltip`: column name, `DraftTextField` "<field> label in the tooltip" (value `title ?? field`; a commit equal to the field name writes no title), `DraftTextField` "<field> format in the tooltip", text Button "Remove" named "Remove <field> from the tooltip"; `Menu label="Add a column"` with trigger `Button` "Add a column" listing `encodingFields(spec)` not yet chosen; hint "Hover the chart on Refine to check.". Every change calls `tooltip.set` with the whole list via `apply`.
8. `AnnotateTab.tsx`: `TextSection`, then for charts `AnnotationsSection`, `TooltipsSection`.
- Out of scope: Canvas, state, Preview (3/a and scaffold); phone hide and placement tools (phase 7); unit suffixes; reordering tooltip columns.
- Done when: the Tests column passes (`bun run test -- src/steps/visualize/annotate src/steps/visualize/PhoneSheet`, `bun run test -- src/steps/visualize/chart-type/ChartTypeTab -t "switch keeps notes"`, `bun run test -- src/steps/data/authoring -t "annotation"`), `bun run typecheck`, screenshots.

phase 3 file conflicts: `authoring.browser.test.tsx`, `annotate-operations.browser.test.tsx` and `AnnotateTab.browser.test.tsx` are needed by both lanes — fixed by the scaffold rewriting them and lanes running them with `-t` filters, owning none. `src/ui/index.ts` (3/b's `SelectList`, 06's 2c `PalettePicker`) — scaffold adds both exports. `state.ts` is 2a-only; 3/b only dispatches existing actions. The selection and "Not on the chart" cases need both lanes and run at the phase gate.



Shared files: none. `ui/index.ts` and DESIGN.md are scaffold edits. `refine-legend-labels.ts` and `legend-label-controls.ts` were 1/d's in phase 1 and are only 3/d's in phase 3. 3/c reads only phase 1 readers, so it never waits on 3/d; the round trip needs only 2d.

##### Lane 3/c brief: Refine renders the type's sections; Colors and Legend

Goal: Refine shows only the sections the chart's type lists, in `SECTION_ORDER`, with no field pickers; Colors and Legend match the boards.

1. `RefineSections.tsx` (new): `RefineSections({ chart }: { chart: ChartSpec })` reads `refineOf(spec)` and renders, in order: `axes` as `<AxisSection axis="x">` then `axis="y"`; `colors` `<ColorsSection>`; `labels` `<LabelsSection>`; `areas` `<MarkSection>`; `sorting` `<SortingSection>` (only when an axis is nominal or ordinal, as today); `legend` `<LegendSection>`. `bars`, `lines`, `slices`, `points` render nothing until phase 5. Each section receives `operations: readonly OperationName[]` for its section (prop added to every section component it renders; existing sections ignore it except where below). `ChartRefine.tsx` becomes `<RefineSections chart={chart} />`. `RefineTab.tsx` unchanged unless the import needs it.
2. Field pickers removed: `AxisSection.tsx` deletes the "Field" select and the "Interval endpoint" select (and `fieldOptions` imports); `MarkSection.tsx` deletes the "Panels" / "Small multiples" select, so it holds only "Area comparison" (title stays `markSectionTitle`). Nothing else in these two files changes.
3. `ColorsSection.tsx` (keep under ~200 lines; put the highlight list in `HighlightRows.tsx`). Content by `colorModeOf` and type, from the boards:
   - Bar-style charts (derived bar, column, split-bars; Main, Pickers, Selected renders): Segmented "Color by" with "Bars" and "Highlight" (value Highlight when mode is highlight). Bars: "Palette" `PalettePicker` only in category mode; "Bar color" row: `ColorField label="Bar color"` with `swatches` = theme colors, value `singleColorOf(chart)`, calling `colors.setSingleColor`; in category mode, one row per category (up to 20) `ColorField label="<name> color"` calling `colors.setSeriesColor`. Highlight: Select "Highlighted bar" (options = categories) calling `colors.setHighlight { values: [v] }`; row "Highlight color" with static text "Theme highlight" and help "The highlight uses the theme’s color for now." Choosing "Highlight" with nothing highlighted applies the first category; choosing "Bars" calls `colors.setHighlight { values: [] }`.
   - Series charts (series field present) and arcs (RefineHighlight, RefineVariants-3): Segmented "Color mode" with "Series" and "Highlight". Series: "Palette" picker (`colors.setPalette`, id 'theme' maps to null), then up to 20 rows `<name> color`. Highlight: `HighlightRows`: per series a checkbox "Highlight <name>" (ticking calls `colors.setHighlight` with the new full list, in series order), a static swatch `role="img"` named "<name> color, <hex>" on ticked rows, and on others the gray square `role="img"` named "<name> is muted"; help "Ticked series keep their color and the rest are drawn in gray." Choosing Highlight applies the first series; choosing Series turns highlight off.
   - Charts with no series and no bar-style (line, area, point, lollipop, dot, histogram, range without Group by): one row `ColorField label="Chart color"` on `colors.setSingleColor`.
   - Notes (RefineVariants-6): more than 12 names: "Colors repeat after 12. Consider highlighting a few."; more than 20: "Rows for single colors stop at 20 series; this chart has N categories." (N series on series charts) and no rows.
   - Meta: single "One color"; category "N categories"; series "Series, <palette> palette" with Theme as "theme" and an authored range "Series, custom colors"; highlight one "<v> highlighted", several "N highlighted".
   - Rows render only when their operation is in `operations`. Refusals from `applyInDialog` show inline under the Colors section as today's `fieldError` pattern (`ColorsSection.tsx:42-58`), cleared on any project change.
   - Swatch reading failure keeps today's `useSeriesColors` logging.
4. `src/ui/ColorField.tsx`: `swatches` renders a `role="group"` named "Palette colors" below the hue slider in the popover, one button per color named the hex, `aria-pressed` when equal to the draft; pressing sets the draft (committed on close, so still one undo step). Existing names and behavior unchanged.
5. `src/ui/PalettePicker.tsx` per the scaffold contract (React Aria Select, no native select, 28px trigger, `type-data` not needed). Add a "Palette picker" entry to `src/specimen/StatusSpecimens.tsx`.
6. `LegendSection.tsx` (RefineBars): title "Legend"; meta "Hidden" when `legendShownOf` is off, else the position label; Segmented "Legend position": Automatic, Top, Right, Bottom (+ the authored extra, labelled "Top left", "Bottom right" or "Inline"); Segmented "Legend shown": Automatic, Shown, Hidden (values auto, on, off); help "Hidden while endpoint labels name the lines." when the mark is line or area, the chart has a series, `endpointLabelsValue` is not off, and shown is auto.
7. Rewrite the existing tests listed in the phase 3 test cases; create `refine-sections-regressions.browser.test.tsx` with one case: a split bars chart shows no Legend section.

Out of scope: Labels, Bars, Lines, Sorting and axis content (phase 5, phase 6); E2. Done when: the row's command plus the screenshots.

Existing tests that use the pickers this lane removes (found by the phase 3 scaffold; rewrite only these cases, keep every other assertion in them): `authoring.browser.test.tsx:126` checks the Y axis field picker, so assert instead that the downloaded `encoding.y.field` is `average`; `authoring.browser.test.tsx:153` removes grouping through Refine Color by, so drive Chart type Group by → None and assert the same repeated-category decision message and retained grouping there; `PhoneSheet.browser.test.tsx:55` opens Refine Color by for its Escape case, so use Chart type Group by and keep the focus and expanded-sheet assertions; `ChartTypeTab.browser.test.tsx:269` queries "Color for Amazon", so query the new row name "Amazon color". Lane 3/b runs PhoneSheet and ChartTypeTab read-only; these edits are yours alone.

##### Lane 3/d brief: marks, labels and sorting operations

Goal: stack mode, spacing, line width and dash, label format, affixes and placement, and value/name/manual sorting as guarded operations with controls.

1. `refine-marks.ts`: `mark.setStack` `{choice:'stacked'|'grouped'|'percent'}`; `bars.setSpacing` `{percent:number}` (integer 0 to 90); `lines.setWidth` `{width:number}` (0.5 to 8); `lines.setSeriesStyle` `{ref, lineStyle?, strokeWidth?}` (strokeWidth 0.5 to 8). Value channel: x when horizontal, else y. Behavior and labels exactly as the phase 3 node cases; every op starts with `requireRefineOperation`; spread existing objects.
2. `refine-legend-labels.ts`: `labels.setFormat` `{format?, prefix?, suffix?}` validated in `parse` (`buildD3Formatter(format) === null` is the input error with the board sentence); `labels.setPlacement` `{placement:'adaptive'|'inside'|'outside'}`.
3. `refine-chart.ts`: `sorting.setOrder` `{axis, by:'data'|'value'|'name'|'manual', descending:boolean, order?:string[]}` after `sorting.setCategoryOrder` (both stay); spec builder `withSortOrder` in `refine-chart-spec.ts`. Leave `mark.setAreaComparison` and `sorting.setCategoryOrder` untouched (retired in the phase 5 cleanup).
4. Readers in `readers.ts`: `stackOf(chart): 'stacked'|'grouped'|'percent'` (normalize: percent; null or false: grouped; else stacked); `spacingOf(chart): number` (paddingInner or padding times 100, rounded; else 20); `lineWidthOf(chart, series?: string): number` (series style, mark strokeWidth, else 2); `lineStyleOf(chart, series): 'solid'|'dashed'|'dotted'`; `sortOf(chart, axis): {by, descending, order?}` (`'-x'`/`'-y'` value descending; `'x'`/`'y'` value ascending; `'ascending'`/`'descending'` name; array manual; null or absent data). `labelAffixesOf(chart): {format?, prefix?, suffix?}`, `labelPlacementOf(chart)`.
5. Controls: `MARK_CONTROLS` (`mark.setStack` touches `[/encoding/<value>/stack, /encoding/<value>/axis/format]`; `bars.setSpacing` `[/encoding/<category>/scale/paddingInner, /encoding/<category>/scale/padding]`; `lines.setWidth` `[/mark]`; `lines.setSeriesStyle` `[/seriesStyles/<escaped name>]`); `LEGEND_LABEL_CONTROLS` adds `labels.setFormat` `[/labels/format, /labels/prefix, /labels/suffix]`, `labels.setPlacement` `[/labels/placement]`; `CHART_CONTROLS` adds `sorting.setOrder` `[/encoding/<axis>/sort]`. `read` returns the parsed shape (for setFormat only the fields present in the input).
6. `refine-marks-regressions.test.ts` with one case: value sort on a stacked bar writes `-x` and compiles with the bars ordered by stack total (the risk the RFC names); assert the compiled y order.

Out of scope: UI; axis ops; retiring old ops. Done when: the row's command, including the round trip.


### Phase 4: OpenChart selection, placement tools, note visibility, source links, table and map descriptions (release 9.5.0)

Repo: `/Users/riley/Projects/openchart`. Starts after 9.4.0 is released and OpenChart main is merged back into `sprint/refine-annotate`. EB scaffold de7ab0c6. Lane branches `foreman/ra-4a` to `ra-4e`; tag `ra-phase-4`.
Demo: story "Testing / Selection and placement" (scaffold): a line chart with a mode switch (Read, Select, Edit) that calls `setInteraction` (the chart does not flash or replay its entrance; hover tooltips work in all three); in Select, clicking the y axis outlines it in the story's accent and logs `{ type: 'axis', axis: 'y', path: '/encoding/y/axis' }`, clicking a line logs `{ type: 'series', series: 'Germany', path: '/encoding/color' }`; in Edit, the Text, Range and Line buttons arm a tool; a drag across three months draws a preview band, opens a text box, and on Enter logs one transaction `add /annotations/- { type: 'range', x1: '2024-03-01…', x2: '2024-05-31…', label: '…' }`; Escape disarms and the button un-presses through `onPlacementToolChange(null)`; a note with `responsive: 'hide'` disappears below 400 px; the source line "Eurostat" is a link.

Depends on: phase 2

#### EB contracts (scaffold commit)

```ts
// packages/core/src/types/events.ts: ElementRef gains
| { type: 'axis'; axis: 'x' | 'y' | 'y2'; /** `/encoding/x/axis` or `/encoding/y/axis`; absent for y2 */ path?: string }
| { type: 'series'; /** the series key; null on a chart with one unnamed series */ series: string | null;
    /** `/encoding/color` when color is encoded, else `/mark` */ path?: string }
// elementRef gains: axis(axis, path?), series(series, path?).

/** An annotation tool the host arms in edit mode. `axis` fixes a range's or line's direction. */
export interface AnnotationPlacementTool {
  type: 'text' | 'range' | 'refline';
  /** range: absent means the drag direction decides. refline: absent means 'y' when the y scale
   *  is continuous, else 'x'. Ignored for text. */
  axis?: 'x' | 'y';
}
// ChartEventHandlers gains:
  /** The engine disarmed or changed the placement tool (Escape, a finished placement, or leaving
   *  edit mode). Not called for the host's own setPlacementTool calls. */
  onPlacementToolChange?: (tool: AnnotationPlacementTool | null) => void;

// packages/core/src/types/spec.ts
// AnnotationBase.responsive becomes:
  /** At compact widths (below 400 px): true (default) thins or demotes the note to a footnote,
   *  false always shows it, 'hide' leaves it out entirely. */
  responsive?: boolean | 'hide';
export interface ChromeText {
  /* text, style, offset unchanged */
  /** Makes the text a link. http, https and mailto only; opens in a new tab. */
  href?: string;
}
/** An author-written description for assistive technology. */
export interface A11yDescriptionConfig { description?: string }
// A11yConfig extends A11yDescriptionConfig (its own `description` field moves to the base, doc unchanged).
// TableSpec gains:   a11y?: A11yDescriptionConfig;
// GeoMapSpec gains:  a11y?: A11yDescriptionConfig;

// packages/core/src/types/layout.ts
// ResolvedChromeElement gains:  href?: string;
// TableLayout.a11y becomes:     { caption: string; summary: string; description: string | null };

// packages/vanilla/src/mount-types.ts
// MountOptions gains:
  /** Outline color for the selected element in select and edit modes. Defaults to the theme's first categorical color. */
  selectionColor?: string;
// ChartInstance gains:
  /** Switches read, select or edit mode in place: no remount, no entrance replay, reader state kept. */
  setInteraction(mode: InteractionMode): void;
  /** The current interaction mode. */
  getInteraction(): InteractionMode;
  /** Arms an annotation tool in edit mode, or disarms with null. Ignored outside edit mode. */
  setPlacementTool(tool: AnnotationPlacementTool | null): void;
  /** The armed tool, or null. */
  getPlacementTool(): AnnotationPlacementTool | null;

// packages/vanilla/src/interactions/gesture-edit.ts: the add gesture becomes
| { type: 'add'; annotation: Annotation }

// packages/vanilla/src/interactions/placement.ts (scaffold stub; EB/b implements)
export interface PlacementSession {
  attach(svg: SVGSVGElement, layout: ChartLayout): void;
  detach(): void;
  setTool(tool: AnnotationPlacementTool | null): void;
  getTool(): AnnotationPlacementTool | null;
  destroy(): void;
}
export function createPlacementSession(deps: {
  root: HTMLElement;
  emit: (gesture: GestureEdit) => void;
  onToolChange: (tool: AnnotationPlacementTool | null) => void;
}): PlacementSession;
```

Wrapper props (React `Chart.tsx`, Vue `Chart.ts`, Svelte `Chart.svelte`): `selectionColor?: string`, `onPlacementToolChange` (through the existing handler pass-through), and `interaction` changes call `setInteraction` instead of recreating.

Exports: `AnnotationPlacementTool`, `A11yDescriptionConfig` from core (and the engine/vanilla re-export blocks).

#### EB scaffold brief (one agent on `sprint/refine-annotate`, one commit)

1. Add the types above with their JSDoc; `elementRef.axis` and `elementRef.series` in `events.ts` (`:86-118`); exports.
2. Fix every exhaustive `ElementRef` switch the typecheck flags (`interactions/selection.ts` `findElementByRef` `:17` and ref equality near `:220`, table code): return the existing "no target" value for `axis` and `series`.
3. `interactions/placement.ts`: the stub keeps the tool in a variable (`setTool` stores, `getTool` returns) and does nothing else. `mount.ts`: create the session once per mount (`root` = the chart wrapper, `emit` = the same gesture-to-transaction path the edit session uses, `onToolChange` = `options.onPlacementToolChange`); call `attach` after each render when the mode is `edit` and `detach` in the render disposers (`renderDisposers`); `setPlacementTool` stores through the session only in edit mode; `getPlacementTool`; `getInteraction` returns the mode; `setInteraction` throws `new Error('setInteraction is not implemented')` (EB/a). `destroy` calls `placement.destroy()`.
4. `gesture-edit.ts`: widen `add`; `edit-transactions.ts` needs no change beyond what the typecheck flags (it already writes `edit.annotation`).
5. `chart-editing.ts`, the SVG click handler (`:233-250`): when the target is inside `a.oc-chrome-link`, call `event.preventDefault()` before building the ref, so a link selects instead of navigating in select and edit modes.
6. `packages/core/src/styles/placement.css` (empty, with a header comment) imported from `styles/index.css`.
7. `TableLayout.a11y.description: null` in `engine/src/tables/compile-table.ts` (EB/c fills it).
8. Story `examples/src/testing/selection-placement.stories.tsx`: the demo, written against the contracts (mode switch, three tool buttons that read `onPlacementToolChange`, an event log, a `responsive: 'hide'` note, a source with `href`), `animation: false`.
9. `bun run generate`; gate once; record SHA and time.

#### EB test cases

Selection (EB/a, `packages/vanilla/src/__tests__/select-axis-series.test.ts`):
- select mode: clicking a y tick label calls `onSelect({ type: 'axis', axis: 'y', path: '/encoding/y/axis' })`; the x axis title gives `axis: 'x'`, `/encoding/x/axis`; a y2 axis in a dual-axis layer gives `{ type: 'axis', axis: 'y2' }` with no path.
- clicking a line, an area, a bar or a point of series "Germany" gives `{ type: 'series', series: 'Germany', path: '/encoding/color' }`; a single-series bar chart gives `{ type: 'series', series: null, path: '/mark' }`.
- a click on an annotation, chrome text, legend entry and legend still gives today's refs (regression on `selection-events.test.ts`); empty plot area deselects.
- the selection overlay for an axis is one rect around the axis group; for a series, one rect per mark element of that series (at most 200); `selectionColor: '#ff0000'` strokes them red; without it the stroke is `theme.colors.categorical[0]` (today's).
- `select({ type: 'axis', axis: 'y' })` and `select({ type: 'series', series: 'France' })` draw the overlay and `getSelectedElement()` returns the ref; a series not in the chart is a silent no-op (as today).
- Tab order is chrome, annotations, legend, then x axis, y axis, y2; series are not in the Tab order; Enter on an axis does not open a text box; Delete on an axis or series emits no transaction.
- hover outline: axes get the hover outline; series marks do not (reader hover emphasis shows them).
- with select mode, hovering a mark still shows its tooltip, the crosshair still follows on a line chart, and a legend click still toggles the series and also selects the entry (regression, now asserted together in one test).
- `onMarkClick` still fires on a mark click in select mode.

setInteraction (EB/a, `packages/vanilla/src/__tests__/set-interaction.test.ts`):
- `createChart(…, { interaction: 'read' })` then `setInteraction('select')`: the same SVG root element stays in the container (identity check), no entrance animation class is re-applied, and a click on the y axis now calls `onSelect`.
- `select` → `edit`: drags and nudges work; `edit` → `read`: clicks no longer select, the selection overlay is gone, `onDeselect` is not called, and an armed placement tool is disarmed with `onPlacementToolChange(null)`.
- `select` → `edit` keeps the current selection; a legend series hidden by the reader stays hidden across every switch; `setHighlight` state survives.
- `getInteraction()` reflects each switch; `setInteraction` with the current mode does nothing (no re-render).
- after `destroy()`, `setInteraction` is a no-op.

Wrappers (EB/d, `packages/react/src/__tests__/chart-interaction.test.tsx`, `packages/vue/src/__tests__/chart-interaction.test.ts`, `packages/svelte/src/__tests__/chart-interaction.test.ts`): changing the `interaction` prop calls `setInteraction` and does not recreate (the container's SVG root is the same node); adding an `onEdit` listener with no `interaction` prop switches the inferred mode in place too; `selectionColor` reaches the mount; `onPlacementToolChange` is called; a theme change still recreates (regression).

Placement (EB/b, `packages/vanilla/src/__tests__/placement.test.ts`, happy-dom with `getBBox`/`getScreenCTM` stubs as `annotation-gestures.test.ts` does):
- outside edit mode `setPlacementTool({ type: 'text' })` is ignored and `getPlacementTool()` is null.
- armed: a transparent `rect.oc-placement-surface` covers `layout.area`, the chart root has class `oc-chart--placing`, and the surface has focus; hovering a mark under it shows no tooltip.
- text: a click at a point on a temporal x / linear y line chart opens the text box at the click; typing "Peak" and Enter emits one transaction `{ ops: [{ op: 'add', path: '/annotations/-', value: { type: 'text', x: '<ISO>', y: <number>, text: 'Peak' } }] }`; the tool disarms and `onPlacementToolChange(null)` fires once; Enter with empty text emits nothing and keeps the tool armed; Escape in the box emits nothing and keeps the tool armed; Escape with nothing in progress disarms, fires `onPlacementToolChange(null)` and returns focus to the element focused before arming.
- range: a mostly horizontal drag over a temporal x draws `rect.oc-placement-preview` spanning the plot height with `fill` equal to `theme.colors.annotationRangeFill`, and the preview follows the pointer; release opens the text box at the preview's top-left; Enter with "Recession" emits `{ type: 'range', x1: <left ISO>, x2: <right ISO>, label: 'Recession' }` with x1 left of x2 whichever way the drag went; Enter with empty text emits the range with no `label`; a mostly vertical drag on a linear y emits `{ type: 'range', y1: <lower>, y2: <upper> }`; `axis: 'x'` forces x even for a vertical drag; a drag under 3 px emits nothing; on a band x the ends are the categories under the start and end (`x1: 'Feb'`, `x2: 'Apr'`).
- refline: a click on a linear-y chart emits `{ type: 'refline', y: <value>, label? }` after the text box; on a horizontal bar chart (band y) it emits `{ type: 'refline', x: <value> }`; `axis: 'x'` on a line chart emits an `x` line at the clicked date.
- on a layer spec the path is `/layer/0/annotations/-`.
- a spec `update()` while a drag is in progress cancels the drag and removes the preview; the tool stays armed across updates and re-renders.
- `setPlacementTool(null)` from the host disarms without calling `onPlacementToolChange`.
- double-click to add a text note still works when no tool is armed (regression on `edit-events.test.ts`).

Placement keyboard (EB/b, `packages/vanilla/src/__tests__/placement-keyboard.test.ts`):
- after arming text, the first arrow press shows `g.oc-placement-cursor` at the plot center (band axes: the middle category); Right moves one category on a band x or 2% of the plot width on a continuous x; Shift+Right moves five steps; the cursor stays inside the plot.
- the live region announces the arm message exactly: text "Placing a text note. Click the chart, or use the arrow keys and press Enter. Escape cancels."; range "Placing a range. Drag across the chart, or use the arrow keys and press Enter at each end. Escape cancels."; refline "Placing a line. Click the chart, or use the arrow keys and press Enter. Escape cancels."; each move announces "x <x value>, y <y value>" (categories as is, dates as YYYY-MM-DD, numbers to 3 significant digits).
- Enter places: text opens the box at the cursor; refline opens its label box; range takes Enter at the start, arrows extend along x (or y with `axis: 'y'`, or when x is not invertible), Enter at the end opens the box; the emitted values equal what a pointer placement at the same pixels emits.
- while armed, arrows do not nudge a selected annotation and do not move the reader crosshair.

Placement in a browser (EB/b, `e2e/invariants/placement.spec.ts`, on the scaffold story): Chromium (project `invariants`) mouse drag gives one range transaction and the preview rect's box matches the dragged span within 1 px; WebKit mobile (project `invariants-webkit-mobile`) tap places a text note and a one-finger drag places a range, each emitting exactly one transaction.

Hide on phones (EB/c, `packages/engine/src/annotations/__tests__/responsive-hide.test.ts`): at width 360 a note with `responsive: 'hide'` is not in `layout.annotations`, not in `layout.chrome.footnotes`, and not in `layout.unplacedAnnotations`; at 680 it is drawn; the other notes keep their `specIndex`; with `autoThin: false` it is hidden at 360 too; `responsive: false` still pins and `true` still thins (regression on `thinning.test.ts`); a faceted chart hides it in compact panels.

Source link (EB/c, `packages/vanilla/src/__tests__/chrome-link.test.ts`, `packages/engine/src/compiler/__tests__/validate-chrome-links.test.ts`):
- `chrome.source: { text: 'Eurostat', href: 'https://ec.europa.eu/eurostat' }` renders the source `<text>` inside `<a class="oc-chrome-link" href=… target="_blank" rel="noopener noreferrer">`; the text's position and wrapping are unchanged; a title with `href` works the same.
- `renderStaticSVG` output contains the same `<a>`, and the xlink namespace rule in `static-common.ts:94-95` still holds.
- a live table's source with `href` renders an HTML `<a>` with the same attributes; a geo map's source renders the SVG `<a>`.
- validation `INVALID_VALUE` at `/chrome/source/href`: "chrome.source.href must be an http, https or mailto link." for `javascript:alert(1)`, `data:text/html,x`, `ftp://x` and a relative path; the renderer also drops any href that fails the same check (defense when validation is skipped).
- in select and edit modes a click on the link selects the source chrome and does not navigate (`defaultPrevented`).

Descriptions (EB/c, `packages/engine/src/tables/__tests__/compile-table.test.ts` extended, `packages/vanilla/src/__tests__/table-description.test.ts`, `packages/engine/src/geo/__tests__/compile-geo-map.test.ts` extended):
- a table with `a11y: { description: 'Unemployment by state' }`: `layout.a11y.description` is that text; the live grid keeps `aria-label` = caption and gains `aria-describedby` pointing at a visually hidden element holding the description; the static SVG's `aria-label` is the description; without it, live and static output are unchanged (regression on `sr-table-caption.test.ts` and `static-table.test.ts`).
- a geo map with `a11y.description`: `layout.a11y.altText` equals it exactly (no "Color ranges" sentence appended); without it, today's generated text.

#### EB lanes

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | packages/vanilla/src/__tests__/placement-scaffold.test.ts (replace its throwing-setInteraction cases), packages/vanilla/src/interactions/selection.ts, packages/vanilla/src/renderers/axes.ts, packages/vanilla/src/mount.ts, packages/vanilla/src/chart-editing.ts, packages/core/src/styles/interaction.css, packages/vanilla/src/__tests__/select-axis-series.test.ts, packages/vanilla/src/__tests__/set-interaction.test.ts | contracts, packages/vanilla/src/chart-events.ts, packages/vanilla/src/renderers/marks.ts, packages/vanilla/src/table-mount.ts | packages/vanilla/src/__tests__/interaction-mode.test.ts, packages/vanilla/src/__tests__/selection-events.test.ts, packages/vanilla/src/__tests__/edit-events.test.ts, packages/vanilla/src/__tests__/lifecycle-contracts.test.ts, packages/vanilla/src/__tests__/mount.test.ts, packages/vanilla/src/__tests__/layer-interaction.test.ts | gpt-6.1-sol | merged | foreman/ra-4a | listed tests pass; typecheck, lint, check-lane clean |
| b | L | packages/vanilla/src/interactions/placement.ts, packages/vanilla/src/interactions/placement-keyboard.ts, packages/vanilla/src/interactions/placement-preview.ts, packages/core/src/styles/placement.css, packages/vanilla/src/__tests__/placement.test.ts, packages/vanilla/src/__tests__/placement-keyboard.test.ts, e2e/invariants/placement.spec.ts | contracts, packages/vanilla/src/chart-editing.ts, packages/vanilla/src/text-edit-overlay.ts, packages/vanilla/src/interactions/invert.ts, packages/vanilla/src/interactions/drag-handler.ts, packages/vanilla/src/interactions/edit-transactions.ts | packages/vanilla/src/__tests__/annotation-gestures.test.ts, packages/vanilla/src/__tests__/edit-transactions.test.ts, packages/vanilla/src/__tests__/invert.test.ts | gpt-6.1-sol | merged | foreman/ra-4b | listed tests and the placement invariant (both projects) pass; typecheck, lint, check-lane clean |
| c | M | packages/engine/src/annotations/compute.ts, packages/core/src/layout/chrome.ts, packages/vanilla/src/renderers/chrome.ts, packages/core/src/styles/chrome.css, packages/engine/src/compiler/validation/chrome-links.ts, packages/engine/src/compiler/validate.ts, packages/vanilla/src/table-renderer.ts, packages/vanilla/src/table-svg-renderer.ts, packages/engine/src/tables/compile-table.ts, packages/engine/src/geo/compile-geo-map.ts, packages/engine/src/annotations/__tests__/responsive-hide.test.ts, packages/vanilla/src/__tests__/chrome-link.test.ts, packages/engine/src/compiler/__tests__/validate-chrome-links.test.ts, packages/vanilla/src/__tests__/table-description.test.ts, packages/engine/src/tables/__tests__/compile-table.test.ts, packages/engine/src/geo/__tests__/compile-geo-map.test.ts | contracts, packages/engine/src/annotations/thinning.ts, packages/vanilla/src/static-common.ts, packages/vanilla/src/renderers/brand.ts | packages/engine/src/annotations/__tests__/thinning.test.ts, packages/engine/src/annotations/__tests__/compute.test.ts, packages/vanilla/src/__tests__/chrome-renderer.test.ts, packages/vanilla/src/__tests__/sr-table-caption.test.ts, packages/vanilla/src/__tests__/static-table.test.ts, packages/core/src/layout/__tests__/chrome.test.ts | gpt-6.1-terra | merged | foreman/ra-4c | listed tests pass; `bun run build && bun run test:static`; typecheck, lint, check-lane clean |
| d | S | packages/react/src/Chart.tsx, packages/vue/src/Chart.ts, packages/svelte/src/Chart.svelte, packages/react/src/__tests__/chart-interaction.test.tsx, packages/vue/src/__tests__/chart-interaction.test.ts, packages/svelte/src/__tests__/chart-interaction.test.ts | contracts, packages/vanilla/src/mount-types.ts | packages/react/src/__tests__, packages/vue/src/__tests__, packages/svelte/src/__tests__ | gpt-6.1-terra | merged | foreman/ra-4d | listed tests pass; typecheck (svelte-check for svelte), lint, check-lane clean |
| e | L | packages/core/src/types/spec.ts (the contract JSDoc lines only), packages/core/src/types/layout.ts (the two contract fields only), packages/engine/src/layout/scales.ts, packages/engine/src/annotations/resolve-range.ts, packages/engine/src/endpoint-labels/placement.ts, packages/engine/src/endpoint-labels/compute.ts, packages/engine/src/endpoint-labels/source.ts, packages/engine/src/compile/layer.ts, packages/vanilla/src/renderers/endpoint-labels.ts, examples/src/gallery/charts-bar-column.stories.tsx, examples/src/gallery/showcase.stories.tsx, examples/src/gallery/design-chart-candidates.stories.tsx, examples/src/testing/fixtures-bars.stories.tsx, examples/src/testing/pyramid.stories.tsx, examples/src/testing/pyramid-playback.stories.tsx, packages/engine/src/layout/__tests__/categorical-y-order.test.ts, packages/engine/src/endpoint-labels/__tests__/placement.test.ts, packages/engine/src/endpoint-labels/__tests__/muted-names.test.ts, packages/engine/src/endpoint-labels/__tests__/compute.test.ts, packages/vanilla/src/__tests__/endpoint-muted.test.ts, packages/engine/src/charts/range/__tests__/compute.test.ts, packages/engine/src/playback/__tests__/bar-playback.test.ts, packages/engine/src/__tests__/compile-snapshot.test.ts, packages/engine/src/__tests__/__snapshots__/compile-snapshot.test.ts.snap, packages/vanilla/src/__tests__/edit-events.test.ts, packages/vanilla/src/__tests__/static-parity.test.ts, packages/vanilla/src/__tests__/highlight-transition.test.ts, packages/vanilla/src/__tests__/__snapshots__/static, examples/src/__tests__/migration-v8-parity.test.ts, examples/src/__tests__/migration-v8-y-order-changes.ts | contracts, packages/engine/src/legend/suppression.ts, packages/engine/src/endpoint-labels/predict.ts, packages/engine/src/annotations/position.ts, packages/engine/src/compile/scale-invert.ts, packages/engine/src/layout/axes/ticks.ts, packages/core/src/theme/defaults.ts, packages/core/src/theme/dark-mode.ts, examples/src/__tests__/migration-v8-attribution-changes.ts | packages/engine/src/endpoint-labels/__tests__, packages/engine/src/__tests__/legend.test.ts, packages/engine/src/__tests__/fixed-frame.test.ts, packages/engine/src/__tests__/layer-endpoint-identification.test.ts, packages/engine/src/annotations/__tests__, packages/vanilla/src/__tests__/static-platform.test.ts, packages/vanilla/src/__tests__/site-static.node.test.ts, packages/vanilla/src/__tests__/static.node.test.ts, packages/vanilla/src/__tests__/transition.test.ts | gpt-6.1-sol | merged | foreman/ra-4e | listed tests and the v8 parity test pass; invariants and a11y projects pass; typecheck, lint, check-lane clean; visual diffs listed |

Order: all five start from the EB scaffold. d's tests need a's `setInteraction` to pass end to end, so d merges after a; d writes its tests against the contract and runs them on a branch rebased on a once a lands. b depends on no other lane: the scaffold already wires the session into `mount.ts`. a owns `chart-editing.ts` because the edit session has to rebuild on a mode switch; b only reads it.

##### Lane 4/a brief: axis and series selection, mode switch in place

Goal: in select and edit modes any axis or series can be picked on the chart while reader interactions keep working, and a host can switch modes without remounting.

1. `renderers/axes.ts` (`:47-50`): stamp `data-axis="x" | "y" | "y2"` on each axis group.
2. `interactions/selection.ts` `buildElementRef` (`:59-100`): after the existing checks (annotation, chrome, legend entry, legend), `closest('[data-axis]')` gives the axis ref (path `/encoding/x/axis` or `/encoding/y/axis`, none for y2), then `closest('[data-series]')` or `closest('[data-mark-id]')` gives the series ref (series from `data-series`, null when absent; path `/encoding/color` when the spec encodes color, else `/mark`). `findElementByRef` (`:17`) resolves both kinds (series: all `[data-series="<key>"]` mark elements, or all `[data-mark-id]` for null). Ref equality covers both.
3. `renderSelectionOverlay` (`:229`): stroke `selectionColor ?? layout.theme.colors.categorical[0]` (pass it in); axis: one rect around the group; series: one rect per matched element, first 200.
4. `getEditableElements` (`:127`): append axes x, y, y2 after the legend. Hover selector (`chart-editing.ts:254`) gains `[data-axis]` (not series). Enter and Delete do nothing for axis and series refs (`chart-editing.ts` `:349-356`, `:391-398`).
5. `mount.ts` `setInteraction(mode)`: no-op when equal or destroyed. Otherwise set the mode variable that replaces the `const` flags at `:129-131`, rebuild the edit session with the new `selectable`/`editing` (recreate through `createEditSession`, which takes them at construction, `chart-editing.ts:93`), disarm placement through the session when leaving edit (`onPlacementToolChange(null)`), clear the selection without `onDeselect` when entering read, and re-run the render cycle the way `update()` does with the entrance suppressed and reader state (legend visibility, highlight) preserved. The SVG root must stay the same node; if the render cycle replaces it today, the switch re-renders into the existing root.
6. `mount.ts`: pass `options.selectionColor` to the overlay.
7. `interaction.css`: the axis hover outline uses the existing `--oc-editable-hover`.
8. Codebase map: "Chart select/edit interaction" (`:91`) gains "axis and series refs (`data-axis`, `data-series`); `setInteraction` rebuilds the session in place"; "Vanilla mount + lifecycle" (`:90`) gains `setInteraction`, `setPlacementTool`.

Out of scope: a name tag on the selection; point or datum refs; selecting gridlines.
Done when: `bun run test -- packages/vanilla/src/__tests__/select-axis-series packages/vanilla/src/__tests__/set-interaction packages/vanilla/src/__tests__/interaction-mode packages/vanilla/src/__tests__/selection-events packages/vanilla/src/__tests__/edit-events packages/vanilla/src/__tests__/lifecycle-contracts packages/vanilla/src/__tests__/mount packages/vanilla/src/__tests__/layer-interaction`, `bun run build && bun run typecheck`, `bun run lint` pass, and check-lane is clean.

##### Lane 4/b brief: placement tools

Goal: in edit mode a host arms a text, range or line tool, and the engine takes the click, drag, tap or keys, previews a range, opens its text box and emits one `add`.

1. `interactions/placement.ts`: implement `createPlacementSession`. `setTool(tool)` stores it; while attached and armed, add `rect.oc-placement-surface` over `layout.area` (transparent, `pointer-events: all`, `tabindex="0"`, `role="application"`, `aria-label` = the arm message), add `oc-chart--placing` to `root`, remember `document.activeElement`, and focus the surface. Disarm removes them and restores focus when that element is still connected. `detach()` cancels any gesture in progress and removes the surface (the tool stays stored and is re-applied on the next `attach`). Host calls never fire `onToolChange`; Escape and completion do.
2. Pointer input on the surface uses `createDragHandler` (`interactions/drag-handler.ts`, mouse and touch, 3 px threshold): under threshold is a click or tap; over threshold is a drag (range only; text and refline treat a drag's end point as the click). Client to viewBox coordinates as `chart-editing.ts:299-302` does.
3. Values through `invertScale(layout.xInvert, px)` / `yInvert` (`interactions/invert.ts`): bands snap to categories, time gives ISO strings. Range direction: `tool.axis`, else `|dx| >= |dy|` → x, else y; if the chosen axis has no inversion, the other; if neither, nothing. Ends ordered: x left to right, y bottom to top (`y1` the lower value).
4. `interactions/placement-preview.ts`: `drawRangePreview(svg, layout, from, to, axis)` returns the `rect.oc-placement-preview` (full plot height for x, full width for y; `fill` = `layout.theme.colors.annotationRangeFill`); `drawPlacementCursor(svg, x, y)` draws `g.oc-placement-cursor` (two 12 px lines in the theme text color).
5. Text box: `createTextEditOverlayAtPosition` from `text-edit-overlay.ts` (as `chart-editing.ts:275-329` uses it), at the click (text, refline) or the preview's top-left (range). Commit: text requires non-empty text; range and refline omit `label` when empty. Emit `{ type: 'add', annotation }` through `deps.emit` (the scaffold routes it through `editToTransaction`, giving `<source path>/-`). Then disarm and `onToolChange(null)`. Escape in the box cancels the placement, keeps the tool.
6. `interactions/placement-keyboard.ts`: `wirePlacementKeyboard(surface, state)`: keydown on the surface, `stopPropagation` for the keys it handles so nudges and reader navigation do not see them. Arrow steps, Shift ×5, Enter, Escape and the live-region strings exactly as in the cases; the live region is a visually hidden `div[aria-live="polite"]` inside `root`, created on arm and removed on disarm.
7. `placement.css`: `.oc-chart--placing .oc-placement-surface { cursor: crosshair; }`, focus ring on the surface with `--oc-focus`, preview opacity from the theme token the range annotation uses.
8. Codebase map: add "Annotation placement tools | `vanilla/src/interactions/placement{,-keyboard,-preview}.ts`; armed through `ChartInstance.setPlacementTool`, emits one add through `onEdit`".

Out of scope: placing on faceted panels (no `xInvert` there: tools stay armed and do nothing; document it); multi-point or arrow annotations; sticky (repeat) placement.
Done when: `bun run test -- packages/vanilla/src/__tests__/placement packages/vanilla/src/__tests__/annotation-gestures packages/vanilla/src/__tests__/edit-transactions packages/vanilla/src/__tests__/invert packages/vanilla/src/__tests__/edit-events`, `bunx playwright test e2e/invariants/placement.spec.ts --project=invariants --project=invariants-webkit-mobile`, `bun run build && bun run typecheck`, `bun run lint` pass, and check-lane is clean.

##### Lane 4/c brief: hide on phones, chrome links, table and map descriptions

Goal: a note can be left out at compact widths, chrome text can link out, and tables and maps take an author's description.

1. `annotations/compute.ts` pass 1 (`:144`): before the compact skip (`:155`), `if (annotation.responsive === 'hide' && ctx.strategy.annotationPosition === 'tooltip-only') continue;` (no `onUnplaced` call). Comparisons elsewhere use `responsive === false` and `!== false`, which already treat `'hide'` like `true` above compact; check `thinning.ts:97` and leave it unchanged if so.
2. `core/src/layout/chrome.ts` `normalizeChromeText` (`:39`): carry `href` when it passes `isSafeLink`; `computeChrome` copies it to `ResolvedChromeElement.href`. Put `export function isSafeLink(href: string): boolean` (absolute `http:`, `https:` or `mailto:` via `new URL`) in `core/src/layout/chrome.ts` and export it from core's index (engine validation and vanilla renderers both use it).
3. `vanilla/src/renderers/chrome.ts` `renderChromeElement` (`:21`): when `element.href` is set, create `<a class="oc-chrome-link" href target="_blank" rel="noopener noreferrer">` (also `xlink:href`, as `renderers/brand.ts:32-38` does) and put the `<text>` inside it; `data-chrome-key` stays on the `<text>`. Every renderer that draws chrome through `renderChromeElement` (charts, layers, maps, static tables) gets it; for barlist, sankey and tilemap, if their source text is drawn without `renderChromeElement` (grep `oc-source` in `barlist-renderer.ts`, `sankey-renderer.ts`, `tilemap-renderer.ts`), wrap it the same way only if the file is in your Owns, else list it in the hand-off as not covered.
4. `vanilla/src/table-renderer.ts`: the HTML chrome element for a text with `href` becomes an `<a>` with the same attributes.
5. `core/src/styles/chrome.css`: `.oc-chrome-link { cursor: pointer; } .oc-chrome-link:hover text, .oc-chrome-link:hover { text-decoration: underline; }`; no color change.
6. `engine/src/compiler/validation/chrome-links.ts`: `validateChromeLinks(spec, errors)` over `spec.chrome` keys of every spec kind that has chrome; message exactly as in the cases with the key name; called from `validateSpec` (`compiler/validate.ts`) for all kinds.
7. `engine/src/tables/compile-table.ts` (`:652-675`): `a11y.description = spec.a11y?.description?.trim() || null`. `table-renderer.ts` (`:386-398`): when set, a visually hidden `<p class="oc-sr-only" id="<table id>-desc">` and `aria-describedby` on the grid. `table-svg-renderer.ts:155`: `aria-label` = description ?? caption.
8. `engine/src/geo/compile-geo-map.ts` (`:1963-1983`): when `spec.a11y?.description` is non-empty, `altText` is it and the color-range sentence is not appended.
9. Codebase map: chrome row gains `ChromeText.href` → `<a class="oc-chrome-link">`; annotations thinning row (`:74`) gains "`responsive: 'hide'` skipped at compact in `annotations/compute.ts`".

Out of scope: links inside note text (RFC 07 Should, later); `description` sugar at top level of tables and maps.
Done when: `bun run test -- packages/engine/src/annotations packages/core/src/layout packages/vanilla/src/__tests__/chrome packages/engine/src/compiler/__tests__/validate-chrome-links packages/vanilla/src/__tests__/table-description packages/vanilla/src/__tests__/sr-table-caption packages/vanilla/src/__tests__/static-table packages/engine/src/tables packages/engine/src/geo`, `bun run build && bun run test:static`, `bun run build && bun run typecheck`, `bun run lint` pass, and check-lane is clean.

##### Lane 4/d brief: wrappers switch modes in place

Goal: React, Vue and Svelte `Chart` components switch interaction modes without recreating the chart and pass `selectionColor` and `onPlacementToolChange`.

1. React `Chart.tsx`: remove `interaction` and the `hasEdit/Select/DeselectListener` flags from the recreate dependencies (`:323`, `:144-147`); add an effect that computes `resolveInteractionMode({ interaction, onEdit, onSelect, onDeselect })` and calls `instance.setInteraction(mode)` when it differs from `instance.getInteraction()`. Add `selectionColor` to props and mount options (recreate on change, like `theme`). `onPlacementToolChange` rides the existing handler trampoline.
2. Vue `Chart.ts`: same change to the watch at `:281-293` and the prop list (`:58`, `:125`).
3. Svelte `Chart.svelte`: same change to effect 1 (`:143-180`); a separate effect calls `setInteraction`.
4. Update each wrapper's prop JSDoc.

Out of scope: wrappers for `setPlacementTool` (hosts call it on the instance the wrappers already expose).
Done when: the three `chart-interaction` tests and each package's existing tests pass (`bun run test -- packages/react packages/vue packages/svelte`), `bun run build && bun run typecheck`, `bun run lint`, and check-lane is clean.

##### Lane 4/e brief: categorical y reads top to bottom (#154), endpoint labels name muted series

Goal: a band or point `y` draws `domain[0]` at the top, so data order and `sort: '-x'` read top to bottom as in Vega-Lite; with `highlight` set, endpoint labels name every series, muted ones in a quieter ink, placed after and dropped before the highlighted ones.

Measured at 9.4.0 (a48d1923, `compileChart` via bun): a hbar with `sort: '-x'` draws Eng y=161, Prod 102, Sup 44 (Eng at the bottom); a heatmap draws r1 lowest; `mark: 'point'` and `mark: 'circle'` with nominal y draw the first value lowest. A line chart with three series and `highlight: ['Germany']` at 680 px names only Germany and hides the legend, so France and Italy are named nowhere. A scratch copy with only step 1 applied fails 18 package tests and 42 v8-parity fixtures (both widths); every failure is listed below.

Contract (lane e adds it in its first commit; the EB scaffold was already running when this lane was planned). Also fix the stale `sort` JSDoc item "undefined: ascending" to say the engine keeps data order:

```ts
// core/src/types/spec.ts EncodingChannel.sort JSDoc (:761-774) gains, after the string[] item:
 * On a categorical (band or point) `y`, the first domain value is drawn at the top, so data order and
 * `sort: '-x'` (largest first) read top to bottom. `scale.reverse` flips it.
// LabelConfig.highlightedOnly (:1572) JSDoc becomes:
/** Label only the series or values named in `encoding.color.highlight`: bar and column value labels, and the
 *  endpoint labels of line and area charts, which otherwise also name muted series in a quieter ink. */
// core/src/types/layout.ts EndpointLabelEntry (:1119) gains:
  /** Set on a series that `highlight` mutes; its name, value and date draw in `EndpointLabelsLayout.mutedTextColor`. */
  muted?: true;
// EndpointLabelsLayout (:1157) gains:
  /** Ink for muted entries' text: the theme's axis tick-label color (4.8:1 on the light canvas, 7.8:1 on dark). */
  mutedTextColor: string;
```

Decisions: muted text uses `theme.colors.axis`, not `theme.colors.muted` (#d4d4d8 is 1.5:1 on white, #52525b is 2.6:1 on the dark canvas; `axis` is documented to clear AA and follows an author's axis override). Swatch, marker and leader keep `entry.color`, which is already the muted mark color. Muted names appear only when the endpoint column is on by the suppression table (`sup.showEndpointLabels`); over `maxSeries`, demoted, or compact, the column keeps today's highlighted-only naming. `legend/suppression.ts` is not touched, so legend visibility is identical in every case. Interior area labels stay highlighted-only. A range annotation on a categorical y spans both named bands whatever order `y1`/`y2` come in (today `resolve-range.ts` assumes `y1` is the lower band).

1. `layout/scales.ts` (`:1252-1263`): after `buildPositionalScale(...)` for y, when `result.y.type` is `'band'` or `'point'`, swap its range (`const [r0, r1] = scale.range(); scale.range([r1, r0])`); rewrite the `:1252` comment to "continuous y runs bottom to top (SVG y goes down); categorical y runs top to bottom so domain[0] is first". This composes with `scale.reverse` (`:631-634`, `:657-660`), which then puts domain[0] at the bottom. Nothing else in the engine compensates: axis ticks (`axes/ticks.ts:384-389`), tick thinning (`axes/thinning.ts:57-68` sorts by position), bar/dot/range/beeswarm/rect/errorbar/mirror geometry, grouped sub-bands (`charts/bar/compute.ts:392-407`, first group already on top), facets (`compile/faceted.ts:266`), `yInvert` (`compile/scale-invert.ts:14-28` snaps to positions), the a11y data table (data order), mark keyboard order (DOM/data order; ArrowDown now moves visually down on a hbar) and tooltips all follow the scale. Barlist and race have their own layouts and are untouched.
2. `annotations/resolve-range.ts` (`:54-62`): resolve `start` and `end` edges for both `y1` and `y2`; `y` = min of the four, `height` = max minus min (continuous scales give start = end = center, so they are unchanged; `extendToEdges: false` still spans centers).
3. Migrate specs whose intent was "largest at the top" (they compensated for the old order): `sort: 'x'` → `'-x'` on band y in `examples/src/gallery/charts-bar-column.stories.tsx:37`, `showcase.stories.tsx:100`, `design-chart-candidates.stories.tsx:101`, `testing/fixtures-bars.stories.tsx:376`; pyramid age order oldest first, `sort: [...JAPAN_AGE_GROUPS].reverse()`, in `testing/pyramid.stories.tsx:16` and `testing/pyramid-playback.stories.tsx:24` (Vega-Lite's pyramid also sorts age descending). `gallery/motion-compare.stories.tsx:50` (`'-x'`) is now correct as written.
4. New `endpoint-labels/placement.ts`: move `bidirectionalSweep` (`compute.ts:125-170`) here unchanged and update its importers (`compute.ts`, `compile/layer.ts:32`, `endpoint-labels/__tests__/compute.test.ts:21`). Add `placeEndpointEntries(entries: { naturalTop: number; height: number; muted: boolean }[], areaTop: number, areaBottom: number): Array<number | null>` (heights include `endpointEntryGap`, as the sweep's do): (a) the non-muted entries get `bidirectionalSweep` alone, so their tops equal today's; (b) muted entries in ascending `naturalTop`, ties by input index, each take the free gap position nearest `n = clamp(naturalTop, areaTop, areaBottom - height)` (per gap: `clamp(n, gapStart, gapEnd - height)`; equal distance takes the upper one) if it is within `height` of `n`, else `null` (dropped); a placed muted entry occupies its box for later ones. With no muted entries the result equals `bidirectionalSweep`.
5. `endpoint-labels/compute.ts`: after `:219`, `const nameMuted = highlightActive && sup.showEndpointLabels && !spec.labels.highlightedOnly;` and `isMuted(key) = highlightActive && !highlight.includes(key)`. The `:270-272` filter keeps a mark when `!isMuted(key) || nameMuted`; delete the now-redundant skips at `:384` and `:555`. `interior` (`:327`) maps only non-muted marks. `Provisional` (`:362`) and `LeadingProvisional` (`:535`) gain `muted`. Replace the sweeps at `:470-475` and `:630-640` with `placeEndpointEntries`; build entries (`:498`, `:650`) only for non-null tops, setting `muted: true` on muted ones. Column widths (`:478`, `:641`) stay over every provisional entry so they match the prediction. `mutedTextColor: theme.colors.axis` in the returned layout (`:690-707`) and in `emptyLayout` (`:69`).
6. `endpoint-labels/source.ts:40`: skip a non-highlighted series only when `spec.labels.highlightedOnly` is set, so `predict.ts` reserves width for muted names (its `maxSeries` early return already covers the over-cap case).
7. `compile/layer.ts` `mergeEndpointColumns` (`:855-892`): the merged sweep uses `placeEndpointEntries` with each entry's `muted`, drops null tops, and keeps `first.mutedTextColor`.
8. `vanilla/src/renderers/endpoint-labels.ts`: when `entry.muted`, name fill (`:88`) is `ep.mutedTextColor`, and value (`:112`) and date (`:122`) get `fill` = `ep.mutedTextColor` after `applyTextStyle`. Static output uses the same renderer.
9. Codebase map: "Layout: scales" (`:68`) gains "categorical y range runs top to bottom (domain[0] first)"; "Endpoint labels: compute" (`:88`) gains "`highlight`: muted series named in `mutedTextColor`, placed after highlighted ones by `placement.ts`, dropped first".

Test cases (write first, watch each fail; say what you broke):
- `packages/engine/src/layout/__tests__/categorical-y-order.test.ts`, at widths 360 and 680, height 300: hbar Eng 142 / Prod 118 / Sup 44 with `sort: '-x'` → rects by ascending `y` are Eng, Prod, Sup; y ticks by ascending position read the same; `layout.yInvert.domain` is `['Eng','Prod','Sup']` with ascending `positions`. No sort, data C, A, B → C, A, B top to bottom. `scale: { reverse: true }` on A, B → B on top. Heatmap (`mark: 'rect'`, y r1..r3) → r1's cell topmost; `mark: 'point'` and `mark: 'circle'` with nominal y → first value has the smallest `cy`. Grouped hbar (`x.stack: null`, color g1, g2) → categories top to bottom and g1's sub-bar above g2's in each band; stacked hbar → categories top to bottom, segment x order unchanged. Mirror pyramid with `sort: ['20+','10-19','0-9']` → 20+ topmost. Column chart (quantitative y) → the larger value's rect has the smaller `y` (regression). Faceted hbar (`facet` on a 2-value field) → every panel top to bottom.
- Same file, range on band y: hbar A, B, C, `{ type: 'range', y1: 'A', y2: 'B' }` → `annotations[0].rect.y` = A's rect `y`, `rect.y + rect.height` = B's `y + height`; `y1: 'B', y2: 'A'` gives the identical rect; `extendToEdges: false` spans A's center to B's center. (Fails with step 1 in and step 2 out: the rect covers only the gap between A and B.)
- `packages/engine/src/endpoint-labels/__tests__/placement.test.ts`: area [0, 400], every height 40, non-muted B at 200; muted, by input order, A 200, C 360, D 200, E 200, F 0 → B 200, A 160, D 240, E null, F 0, C 360. Three crowded non-muted entries → equal to `bidirectionalSweep` on the same input.
- `packages/engine/src/endpoint-labels/__tests__/muted-names.test.ts`, line chart, years 2020-2022, Germany 10/12/14, France 9/10/11, Italy 5/6/7, `highlight: ['Germany']`, 680x300: entries name France, Italy and Germany; France and Italy have `muted: true` and `color` = `theme.colors.muted`; Germany has no `muted` and today's color; `mutedTextColor` is `#71717a` (light) and `#a1a1aa` with `darkMode: true`; the legend has no entries (hidden, as today). With `labels: { highlightedOnly: true }` → entries are Germany alone, Germany's `labelY` equals its `labelY` in the all-names compile, legend still hidden, no warning. Ten series with `highlight: ['S0']` and no `endpointLabels` → legend shows 10 entries, endpoint entries are S0 alone (cap unchanged). `endpointLabels: { ends: 'both' }` → `leading` holds the same three with the same `muted` flags. A muted name 'United Kingdom of Great Britain' widens `endpointLabels.bounds.width` and narrows `layout.area.width` against the `highlightedOnly` compile, and the column starts at or right of `area.x + area.width`. Layer: `compileLayer` of two line layers (A, B with `highlight: ['A']`; C, D) with `resolve: { scale: { y: 'independent' } }` → merged entries include B with `muted: true`, and A, C, D keep the `labelY` they have when layer 1 sets `highlightedOnly`.
- `packages/vanilla/src/__tests__/endpoint-muted.test.ts`: the Germany spec mounted → `[data-endpoint-key="France"] .oc-endpoint-label` fill `#71717a`, its `.oc-endpoint-value` fill `#71717a`, Germany's label fill its series color; `renderStaticSVG` of the same spec carries the same fills.

Existing tests that change, each only because the new order or names are correct (update, and name each in the hand-off): `engine/src/charts/range/__tests__/compute.test.ts:375-403` (Japan gets the smallest `cy`; rewrite the comment); `engine/src/playback/__tests__/bar-playback.test.ts:258` and `:287` pass `[...JAPAN_AGE_GROUPS].reverse()` (oldest-on-top and phone period-label cases then pass as written); `engine/src/__tests__/compile-snapshot.test.ts` "clipped-domain bar chart" snapshot (`-u` on that file only); `vanilla/src/__tests__/edit-events.test.ts:174` (note on bar A now at the top: confirm the note box stays inside the plot, then update the expected `dy` and any following values); static goldens `vanilla/src/__tests__/__snapshots__/static/{bar,legend-notes,site-byPreset,site-byAgent}-{off,force}.svg` (`static-platform.test.ts`, `site-static.node.test.ts`, `static.node.test.ts`; `-u` after viewing each diff is the flip); `vanilla/src/__tests__/static-parity.test.ts:202-245` cannot hold for `bar` and `legend-notes` against rc.2: exclude them through a named `RC2_GEOMETRY_CHANGED` set with a comment citing #154 (their full output stays pinned by the updated goldens and the serializer block at `:19`); `vanilla/src/__tests__/highlight-transition.test.ts:78-112` (Gas is present before and after: assert it starts with `.oc-endpoint-label` fill `#71717a` and opacity not 0, and ends in its series color); `examples/src/__tests__/migration-v8-parity.test.ts`: new `examples/src/__tests__/migration-v8-y-order-changes.ts` exporting `APPROVED_CATEGORICAL_Y_ORDER` (shape of `APPROVED_C7_ATTRIBUTION`, reasons "Categorical y runs top to bottom (#154)." or "Endpoint labels name muted series."), generated from `PARITY_DUMP=<scratch file> bun run test -- examples/src/__tests__/migration-v8-parity.test.ts` by a throwaway script outside the repo, never typed by hand; wire it in everywhere `APPROVED_C7_ATTRIBUTION` is read, including the `latestPair` chain (`:1314-1318`; the style reads at `:1396` and `:1410`). The 3 "keeps v8 styling" failures (fullChromeSpec, dumbbellSpec, manyRowsSpec: bar-label connectors appear or vanish as collisions reorder) go in its `style` field.

Order: starts from the EB scaffold; shares no owned file with a-d, so it merges in any order.

Out of scope: the site and docs (release step below); categorical x order; barlist and race; band-y placement in lane 4/b, which step 2 makes order-free; a CSS class for muted entries.
Done when: `bun run test -- packages/engine packages/vanilla examples/src/__tests__/migration-v8-parity.test.ts`, `bun run build && bun run typecheck`, `bun run lint`, `bun run build && bun run test:static`, `bunx playwright test --project=invariants --project=invariants-chromium-mobile --project=invariants-chromium-mobile-narrow --project=a11y` pass, check-lane is clean, and `bun run test:visual` has run with every diff listed in the hand-off. Expected diffs: stories with a band or point y not migrated in step 3 (likely `bar-horizontal-gradient`, `platform-static-bar`, `site-static-by-preset`, `site-static-by-agent`, `stats-horizontal-intervals`) and multi-series line or area stories with `highlight` (muted names appear); the pyramid and `sort: 'x'` stories must not diff. Any other diff is a bug. `bun run check:generated` will fail on the JSDoc change; report it (the orchestrator runs `bun run generate`).

#### EB release (9.5.0), after `ra-phase-4` and the user's go-ahead

1. `bun run test:visual` (the only expected diffs are the ones lane 4/e listed in its hand-off; update those baselines after viewing each, and treat any other diff as a bug to fix before release). `bunx playwright test --project=annotation-invariants --project=annotation-invariants-webkit` (regression on edit gestures).
2. Docs: `docs/reference/events.md` (`axis` and `series` refs, `onPlacementToolChange`), `docs/reference/vanilla.md` (`setInteraction`, `getInteraction`, `setPlacementTool`, `getPlacementTool`, `selectionColor`, `AnnotationPlacementTool`), `docs/reference/annotations.md` (`responsive: 'hide'`), `docs/reference/chrome.md` (`href`), `docs/reference/table-spec.md` and `geomap-spec.md` (`a11y.description`), `docs/reference/react.md`, `vue.md`, `svelte.md` (in-place mode switch, `selectionColor`). `bun run generate && bun run check:generated`.
3. Root `CHANGELOG.md` `## [9.5.0]`: Added (axis and series selection, `setInteraction`, `selectionColor`, placement tools with keyboard and touch, `responsive: 'hide'`, chrome links, table and map descriptions); Changed (wrappers no longer recreate the chart when `interaction` changes).
4. Codebase map rows from each lane brief.
5. `bun run test:scripts`; `node scripts/release.mjs minor --dry-run`; show the user.
6. Stop for the go-ahead; merge to OpenChart main; `node scripts/release.mjs minor`; wait for `npm view @opendata-ai/openchart-vanilla@9.5.0 version`; record in the Log.

Lane 4/e additions to this release:

docs and site text that describes the old order: `site/src/content/docs/comparison/bar.mdx:22`, `correlation/heatmap.mdx:34`, `comparison/pyramid.mdx:26,58`, and blog posts `pie-chart-vs-bar-chart-vs-waffle.mdx:1441`, `export-a-chart-as-png-svg-or-gif.mdx:135`, `how-to-make-a-beeswarm-plot.mdx:457`, `how-to-make-a-population-pyramid-in-javascript.mdx:45,111`; every `sort: "x"` on a band y in `site/src` and `docs` (`rg -n "sort\"?: ?[\"']x[\"']" site/src docs`) becomes `-x`; sort arrays that list rows bottom-up (`site/src/demos/correlation/heatmap.ts:100`, the pyramid demos) are reversed; `docs/reference/encoding.md` (`sort`) and the labels reference (`highlightedOnly`); `bun run generate`. Outside this repo, the openchart skill's ranked-bar guidance.

CHANGELOG `## [9.5.0]`:
- **Changed:** A categorical (band or point) `y` axis now draws its first domain value at the top, matching Vega-Lite (#154). Data order reads top to bottom and `sort: '-x'` puts the largest bar first; heatmap rows, dot plots, dumbbells, beeswarm lanes and mirrored bars follow. Specs that used `sort: 'x'` to put the largest bar on top now need `sort: '-x'`, and an explicit order array lists rows top first (a population pyramid lists the oldest group first). `scale.reverse: true` restores bottom-to-top. Range annotations on a categorical y cover both named rows in either `y1`/`y2` order.
- **Changed:** With `encoding.color.highlight`, endpoint labels on line and area charts name every series. Muted series use the theme's axis ink, are placed after the highlighted labels and are dropped first when the column is crowded. `labels.highlightedOnly: true` restores highlighted-only naming. Legend visibility and the `endpointLabels.maxSeries` cutoff are unchanged.



### Phase 5: Refine marks, labels and sorting UI; axis range, ticks, grid, affixes and swap operations (OpenChart 9.4.0)

Demo: Refine on the bar sample: Bar spacing slider, Label placement, "Around values" prefix; Sort by value, Reverse; scripts set a one-sided axis range.
Depends on: phase 3, phase 2
Not on phase 4 (OpenChart 9.5.0); see "OpenChart 9.5.0 and bar order" below.

All paths and line numbers below were checked against `sprint/refine-annotate` at 2525ac5 ("deps: OpenChart 9.4.0"). Paths under `src/core/operations/` and `src/core/refine/` are spelled in full because `refine-chart-spec.ts` and `refine-chart-edit.ts` live in `operations/`, not `refine/`.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | src/steps/visualize/refine/BarsSection.tsx, src/steps/visualize/refine/LinesSection.tsx, src/steps/visualize/refine/AreasSection.tsx, src/steps/visualize/refine/LabelsSection.tsx, src/steps/visualize/refine/MarkSection.tsx (deleted), src/steps/visualize/refine/RefineSections.tsx, src/steps/visualize/refine/chart-options.ts, src/steps/visualize/refine/chart-options.test.ts, src/ui/Slider.tsx, src/steps/visualize/refine/marks-regressions.browser.test.tsx, src/steps/visualize/refine/RefineSections.browser.test.tsx (heading lists only), src/steps/visualize/refine/ChartRefine.browser.test.tsx (the "Hidden removes data labels" case only) | contracts, src/core/refine/readers.ts, src/core/series-style.ts, src/steps/visualize/refine/NumberFormatSelect.tsx, src/steps/visualize/refine/number-formats.ts, src/steps/visualize/refine/ColorsSection.tsx, plans/design/mocks/Main.dc.html, plans/design/renders/Main.png, plans/design/mocks/RefineBars.dc.html, plans/design/renders/RefineBars.png, plans/design/mocks/RefineHighlight.dc.html, plans/design/renders/RefineHighlight.png, plans/design/mocks/RefineVariants.dc.html, plans/design/renders/RefineVariants-3.png | src/steps/visualize/refine/BarsSection.browser.test.tsx, src/steps/visualize/refine/LinesSection.browser.test.tsx, src/steps/visualize/refine/LabelsSection.browser.test.tsx, src/steps/visualize/refine/RefineSections.browser.test.tsx, src/steps/visualize/refine/ChartRefine.browser.test.tsx, src/steps/visualize/refine/chart-options.test.ts | gpt-6.1-sol | merged | foreman/ra-5a | listed tests, typecheck and lint pass; screenshots against RefineBars.png (Labels, Bars), RefineHighlight.png (Lines), RefineVariants-3.png (donut Labels) |
| b | M | src/steps/visualize/refine/SortingSection.tsx, src/core/refine/category-order.ts, src/core/refine/category-order.test.ts, src/ui/ReorderList.tsx (one optional prop), src/ui/ReorderList.browser.test.tsx (one case), src/steps/visualize/refine/sorting-regressions.browser.test.tsx, src/steps/visualize/refine/ChartRefine.browser.test.tsx (deletes the "Descending sets the category order" case only) | contracts, src/core/refine/readers.ts, src/core/operations/refine-chart-spec.ts, src/core/operations/refine-chart.ts, src/core/composition.ts, src/steps/visualize/refine/TableColumnList.browser.test.tsx, plans/design/mocks/RefineVariants.dc.html, plans/design/renders/RefineVariants-5.png, plans/design/renders/Main.png | src/steps/visualize/refine/SortingSection.browser.test.tsx, src/core/refine/category-order.test.ts, src/ui/ReorderList.browser.test.tsx | gpt-6.1-sol | merged | foreman/ra-5b | listed tests, typecheck and lint pass; screenshot against RefineVariants-5.png |
| c | M | src/core/operations/refine-axis-scale.ts, src/core/refine/axis-scale-controls.ts, src/core/number-format.ts, src/core/operations/refine-chart.ts (`axis.setFormat` only), src/core/operations/axis-scale-regressions.test.ts | contracts, src/core/refine/controls.ts, src/core/operations/refine-chart-edit.ts, src/core/operations/refine-chart-spec.ts, src/core/operations/refine-legend-labels.ts, src/core/operations/tooltip.ts, src/core/operations/refine-table.ts | src/core/operations/refine-axis-scale.test.ts, src/core/number-format.test.ts, src/core/refine/round-trip.test.ts, src/core/operations/refine-chart.test.ts | gpt-6.1-sol | merged | foreman/ra-5c | listed tests, typecheck and lint pass |

`ChartRefine.browser.test.tsx` is shared by 5/a and 5/b, each editing one named case (5/a rewrites :32-42, 5/b deletes :44-49). The hunks don't overlap, so the merges are textual only; whoever lands second rebases. `RefineSections.tsx` stays 5/a's alone (SortingSection is already mapped at :32-33).

#### Scaffold for phase 5 (one commit, the orchestrator)

The OpenChart 9.4.0 bump is already on the branch (2525ac5). The scaffold keeps the following items.

1. **Metadata appends** in `src/core/chart-types/metadata.ts`:
   - `AXES` (:9) becomes `['axis.setTitle', 'axis.setShown', 'axis.setFormat', 'axis.setZeroBaseline', 'axis.setRange', 'axis.setTickCount', 'axis.setGrid', 'axis.setAffixes']`.
   - Add `const swapAxes = { section: 'axes', operations: [...AXES, 'axis.swap'] } as const;` after `axes` (:29), and use it in place of `axes` on dot (:145) and point (:270).
   - `SORTING` (:26) and `areas` (:48-51) are unchanged here; the cleanup trims them.
   - Mirror the changes in `src/core/chart-types/registry.test.ts`: its `axes` const at :45 gets the four names; the dot expectation (:102-108) and the point expectation (:179-184) use the swap list.
2. **SETTING_NAMES**: no change. `src/core/refine/controls.ts:57-61` already names all five new ops.
3. **Round-trip inputs** in `src/test/fixtures/refine-inputs.ts`:
   - Change :16 to `axes.map((axis) => ({ axis, format: chart.encoding[axis]?.type === 'temporal' ? '%Y' : ',.1f' }))`. 5/c starts validating date formats, and `,.1f` is not one.
   - Add these cases before :32:
     ```ts
     case 'axis.setRange': return axes.filter((axis) => chart.encoding[axis]?.type === 'quantitative').flatMap((axis) => [{ axis, min: 0, max: 100 }, { axis, min: null, max: 50 }]);
     case 'axis.setTickCount': return axes.map((axis) => ({ axis, count: 5 }));
     case 'axis.setGrid': return axes.map((axis) => ({ axis, choice: 'on' }));
     case 'axis.setAffixes': return axes.map((axis) => ({ axis, prefix: '$', suffix: 'bn' }));
     case 'axis.swap': return [{}];
     ```
   - Without these, `round-trip.test.ts` throws "No representative input for axis.setRange." (:36) as soon as the metadata lists the op. That is the intended red state for 5/c.
4. **`singleLineProject()`** in `src/test/fixtures/refine-projects.ts`: a line chart with no Group by, built exactly as `refineProject('line')` builds its chart but with the assignment `{ labels: ['year'], values: ['revenue'] }` over the same `seriesRows`, and with the same authored extras. LinesSection needs a no-series line, and reaching one through the UI (clearing Group by on the revenue sample) is several unrelated steps. The seeded data is what `chartType.choose` writes.
5. **`unplacedAnnotationIds` switch** in `src/core/annotation-placement.ts:4-15`. The body becomes:
   ```ts
   const unplaced = new Set(layout.unplacedAnnotations);
   return (chart.annotations ?? []).flatMap(({ id }, index) => (id && unplaced.has(index) ? [id] : []));
   ```
   Update the module doc to "Reads the engine's unplaced-note indexes."
   - This is a refactor. `annotation-placement.test.ts` passes before and after; I compiled at widths 680, 330, 200 and 120 under 9.4.0 and the two sources agree.
   - The only caller is `src/editor/canvas/useCanvasParts.ts:54`, which is unchanged.
   - The first case where they diverge (a `responsive: 'hide'` note) is 9.5.0 behavior, so its test belongs to the phase 7 scaffold.
   - Check: `bun run test -- --project core src/core/annotation-placement`.
6. **Slider type**: add `onChangeEnd?: (value: number) => void;` to `SliderProps` in `src/ui/Slider.tsx:13-33`. The doc reads: "Called once when a drag ends, a key step lands, or the number commits; apply edits here so one gesture is one undo step." This is a type only. The behavior is 5/a's.
7. **Contract stubs** so the failing tests compile:
   - `src/core/number-format.ts` exports the three signatures below. Each throws `new Error('Not implemented')`.
   - `src/core/refine/category-order.ts` exports `categoryOrderOf`, which throws the same way.
8. **Failing tests**, written in full (cases below):
   - `src/core/operations/refine-axis-scale.test.ts`
   - `src/core/number-format.test.ts`
   - `src/core/refine/category-order.test.ts`
   - `src/steps/visualize/refine/BarsSection.browser.test.tsx`
   - `src/steps/visualize/refine/LinesSection.browser.test.tsx`
   - `src/steps/visualize/refine/LabelsSection.browser.test.tsx`
   - `src/steps/visualize/refine/SortingSection.browser.test.tsx`
   - The `axis.setFormat` validation cases appended to `src/core/operations/refine-chart.test.ts`

   Existing tests the lanes rewrite are listed in each brief, not in the scaffold.
9. **Worktree install**:
   - The landing worktree's `node_modules` is a symlink to the main checkout's (header line 10). Main's `package.json` still pins 9.3.0, but its `node_modules` now holds 9.4.0, only because the bump's `bun install` ran through the link.
   - A `bun install` on main would silently take every lane back to 9.3.0.
   - Before dispatching, replace the link with a real `bun install` in the landing worktree. Lanes then link the landing checkout's install, which is what line 10 already says.

#### Contracts (phase 5)

New operations go in `src/core/operations/refine-axis-scale.ts` (`refineAxisScaleOperations`, already registered as an empty list). Their controls go in `src/core/refine/axis-scale-controls.ts` (`AXIS_SCALE_CONTROLS`, already spread into `REFINE_CONTROLS` at `src/core/refine/controls.ts:77`).

Every op follows the same pattern:
- `run` starts with `requireRefineOperation(project, '<name>')`.
- Edits go through `axisEdit` from `src/core/operations/refine-chart-edit.ts:33-43`, which refuses "This chart has no <axis name>." and "These settings apply to charts. Choose a chart type first."
- `<axis name>` is `AXIS_NAMES` (:11): "horizontal axis" or "vertical axis".
- Existing objects are spread, never replaced.

```ts
// axis.setRange
callInput<{ axis: 'x' | 'y'; min: number | null; max: number | null }>()
```
- parse:
  - `axisInput(input)`.
  - `min` and `max` are finite numbers or null (use the nullable number reader in `define.ts`).
  - When both are numbers and `min >= max`, throw `OperationInputError` with "The minimum has to be below the maximum, <max>." The number is the max as typed (e.g. "…, 500."). The sentence names the minimum because that is the field the UI marks.
- run:
  - Refused "Axis ranges apply to number axes." unless the channel's `type === 'quantitative'`.
  - Sets `scale.domainMin = min` when min is not null, else deletes it; the same for `domainMax`.
  - Always deletes `scale.domain`, because OpenChart refuses domain together with domainMin/domainMax.
  - Deletes `scale` when it ends up `{}`.
- labels:
  - both ends: "Set the vertical axis range to 0 to 700"
  - min only: "Start the vertical axis at 0"
  - max only: "End the vertical axis at 700"
  - both null: "Use an automatic range"
- control:
  - read returns `{ axis, min: scale.domainMin ?? numericDomain[0] ?? null, max: scale.domainMax ?? numericDomain[1] ?? null }`. `numericDomain` is `scale.domain` when it is two numbers.
  - touches `[/encoding/<axis>/scale]`.

```ts
// axis.setTickCount
callInput<{ axis: 'x' | 'y'; count: number | null }>()
```
- parse: `count` is null or an integer ≥ 2. Otherwise throw input "“count” must be a whole number of at least 2."
- run:
  - Refused "Show the <axis name> first." when `axis === false || axis === null`.
  - Sets `axis.tickCount`, or deletes it when count is null (spreading an existing axis object).
- labels: "Show about 5 ticks on the vertical axis"; with null, "Use automatic ticks on the vertical axis".
- control:
  - read: `{ axis, count: axis.tickCount ?? null }`
  - touches: `[/encoding/<axis>/axis/tickCount]`

```ts
// axis.setGrid
callInput<{ axis: 'x' | 'y'; choice: 'auto' | 'on' | 'off' }>()
```
- run:
  - Same hidden-axis refusal as tickCount.
  - 'on' sets `axis.grid = true`, 'off' sets `false`, 'auto' deletes `grid`.
- labels:
  - on: "Show gridlines on the vertical axis"
  - off: "Hide gridlines on the vertical axis"
  - auto: "Use automatic gridlines on the vertical axis"
- control:
  - read: `grid === true ? 'on' : grid === false ? 'off' : 'auto'`
  - touches: `[/encoding/<axis>/axis/grid]`

```ts
// axis.setAffixes
callInput<{ axis: 'x' | 'y'; prefix: string; suffix: string }>()
```
- parse: both are strings (an empty string is allowed).
- run:
  - Same hidden-axis refusal as tickCount.
  - A non-empty value sets `axis.labelPrefix` / `axis.labelSuffix`; an empty string deletes the key.
- labels:
  - prefix only: "Set the vertical axis prefix to “$”"
  - suffix only: "Set the vertical axis suffix to “bn”"
  - both: "Set the vertical axis prefix to “$” and suffix to “bn”"
  - both empty: "Clear the vertical axis prefix and suffix"
- control:
  - read: `{ axis, prefix: labelPrefix ?? '', suffix: labelSuffix ?? '' }`
  - touches: `[/encoding/<axis>/axis/labelPrefix, /encoding/<axis>/axis/labelSuffix]`

```ts
// axis.swap
callInput<Record<string, never>>()
```
- run: `checkedEncoding(chart, { ...chart.encoding, x: chart.encoding.y, y: chart.encoding.x })` from `src/core/operations/refine-chart-spec.ts:27`.
  - I probed it: dot stays dot, point stays point, and both specs pass validation.
  - Lollipop would refuse "Lollipops require a numeric X field and a category Y field.", but it never lists the op.
- label: "Swap the axes".
- control: read `{}`; touches `[/encoding/x, /encoding/y]`.

```ts
// src/core/number-format.ts
export type NumberFormatFields =
  | { decimals: number; thousands: boolean; percent: boolean }
  | { custom: string };
/** Reads a d3 format as builder fields, or `{ custom }` when the builder cannot express it. @throws Never. */
export function parseNumberFormat(format: string): NumberFormatFields;
/** Writes builder fields back as a d3 format; `{ custom }` returns its string. @throws Never. */
export function numberFormatOf(fields: NumberFormatFields): string;
/** Whether OpenChart can format numbers with `format` (d3 or its percent/currency keywords). @throws Never. */
export function isNumberFormat(format: string): boolean;
```
- `parseNumberFormat` matches `/^(,)?\.(\d+)([f%])$/`:
  - `thousands` is group 1 being present.
  - `decimals` is `Number(group 2)`.
  - `percent` is `group 3 === '%'`.
  - Anything else returns `{ custom: format }`, including `''`, `~s`, `.3~s`, `$,.0f`, `,d`, `e` and `0.0%`.
- `numberFormatOf` is the inverse: `${thousands ? ',' : ''}.${decimals}${percent ? '%' : 'f'}`.
- `isNumberFormat` is:
  - `resolveNumberFormatter(format) !== null`, so the authored keywords `percent` and `currency` stay valid, as they do in tooltips (`src/core/operations/tooltip.ts:26-31`);
  - and not matching the repeated-percent rule from `src/core/operations/refine-legend-labels.ts:12-26`. `.1%%` passes `buildD3Formatter`, so the extra rule is needed.
  - Move that regex into `number-format.ts` and import it back into `refine-legend-labels.ts`. That is the only edit 5/c makes in that file.

`axis.setFormat` (`src/core/operations/refine-chart.ts:89-104`) keeps its input shape. Its run now validates before writing, throwing `OperationInputError` (reason 'input'):
- On a quantitative channel, a format failing `isNumberFormat` gives "“<format>” is not a number format, such as ,.1f."
- On a temporal channel, a format failing `isDateFormat` (`src/core/operations/refine-table.ts:115`) gives "“<format>” is not a date format, such as %b %Y."
- Nominal and ordinal channels are not checked.
- Clearing (empty string, parsed to undefined at :92-95) is never checked.

Why run and not parse, as the outline says: parse has no project, so it can't tell a date axis from a number axis. `OperationInputError` thrown from run already maps to reason 'input'. `buildTemporalFormatter` accepts any string ("garbage" and "YYYY" both pass), so it can't be the date check.

```ts
// src/core/refine/category-order.ts (5/b)
/** The categories of a nominal or ordinal axis in the order OpenChart lists them (domain order). @throws Never. */
export function categoryOrderOf(chart: ChartSpec, axis: 'x' | 'y'): string[];
```
This mirrors `resolveSortSugar` and `applyCategoricalSort` in the engine dist (`index.js:653-735`, `:15200`). `rows = encodingRows(chart)`, and names are `String(row[field] ?? '')`, first-seen and deduplicated.
- An authored `scale.domain` returns `domain.map(String)`.
- An array `sort` returns the listed names that occur, then the rest in first-seen order.
- `'ascending'` / `'descending'` sort with `a.localeCompare(b, undefined, { numeric: true })`, reversed for descending.
- `'-x' | 'x' | '-y' | 'y'` sum the named channel's field per category across all rows (so stacked series add up). The minus sign sorts descending; the sort is stable on ties.
- null or absent returns first-seen order.

#### Test cases (phase 5)

Node, `src/core/operations/refine-axis-scale.test.ts`:
- **Setup and helpers**:
  - Fixtures from `refineProject` (`src/test/fixtures/refine-projects.ts`). Its value channel carries `axis.labelAngle: -45`, and every case asserts that survives.
  - Assert edits with `expectRefineEdit(project, call, edit, label)` from `src/test/fixtures/refine-assertions.ts:21`, which checks the whole project and the label.
  - Assert refusals as `{ ok: false, reason: 'refused', message }` with the exact sentence.
  - Assert input errors with `expectBadInput` plus the exact message.
- **`axis.setRange`**
  - `{axis:'y',min:0,max:700}` on line: `y.scale` gains `{ domainMin: 0, domainMax: 700 }` with other scale keys kept; label "Set the vertical axis range to 0 to 700".
  - `{min:0,max:null}`: only `domainMin: 0`; "Start the vertical axis at 0".
  - `{min:null,max:700}`: "End the vertical axis at 700".
  - On a line authored with `y.scale = { domainMin: 0, domainMax: 700 }`, `{min:null,max:null}` removes both keys and, the scale now being empty, `scale` itself; "Use an automatic range".
  - On a line authored with `y.scale.domain = [0, 500]`, `{min:0,max:700}` deletes `domain` and writes domainMin/Max. The result compiles with `compileChart` without throwing.
  - `{min:500,max:500}` is input "The minimum has to be below the maximum, 500."; `{min:600,max:500}` the same.
  - `{axis:'y',min:'0',max:null}` is input naming “min”.
  - Bar y (nominal) is refused "Axis ranges apply to number axes."; line x (temporal) likewise.
  - On pie, the guard refuses "Axis range does not apply to a pie chart."
- **`axis.setTickCount`**
  - `{axis:'y',count:5}` on line: `y.axis` becomes `{ labelAngle: -45, tickCount: 5 }`; "Show about 5 ticks on the vertical axis".
  - `{count:null}` after it deletes `tickCount` only; "Use automatic ticks on the vertical axis".
  - `{count:1}` and `{count:2.5}` are input "“count” must be a whole number of at least 2."
  - With `y.axis = false` it is refused "Show the vertical axis first."
- **`axis.setGrid`**
  - on: `y.axis.grid: true`, "Show gridlines on the vertical axis".
  - off: `false`, "Hide gridlines on the vertical axis".
  - auto on an axis with `grid: true` deletes `grid` and keeps `labelAngle`; "Use automatic gridlines on the vertical axis".
- **`axis.setAffixes`**
  - `{axis:'y',prefix:'',suffix:'bn'}`: `labelSuffix: 'bn'`, no `labelPrefix`; "Set the vertical axis suffix to “bn”".
  - `{prefix:'$',suffix:''}`: "Set the vertical axis prefix to “$”".
  - Both: "Set the vertical axis prefix to “$” and suffix to “bn”".
  - Both empty on an axis with both set: both keys deleted; "Clear the vertical axis prefix and suffix".
  - Hidden axis: "Show the vertical axis first."
- **`axis.swap`**
  - On point (`refineProject('point')`): `encoding.x` deep-equals the old `encoding.y` and vice versa (the `labelAngle: -45` moves with its channel); `deriveChartType` is still 'point'; "Swap the axes".
  - On dot: x and y exchanged, mark still `dot`, derived type still 'dot'.
  - On bar: the guard refuses "Swapping axes does not apply to a bar chart."

Node, `src/core/operations/refine-chart.test.ts` (appended `axis.setFormat` cases):
- `{axis:'y',format:'.1%%'}` on line: input "“.1%%” is not a number format, such as ,.1f."
- `{axis:'y',format:'abc'}`: input "“abc” is not a number format, such as ,.1f."
- `{axis:'x',format:'abc'}` on line (temporal x): input "“abc” is not a date format, such as %b %Y."
- `{axis:'x',format:'%Y'}` on line writes `x.axis.format: '%Y'`; label unchanged from today.
- `{axis:'y',format:'percent'}` is accepted.
- `{axis:'y',format:''}` clears as today.
- On bar y (nominal), `{format:'abc'}` is accepted (not checked).

Node, `src/core/number-format.test.ts`:
- `parseNumberFormat`, as a table:
  - `',.1f'` → `{decimals:1,thousands:true,percent:false}`
  - `'.0%'` → `{decimals:0,thousands:false,percent:true}`
  - `',.2%'` → `{decimals:2,thousands:true,percent:true}`
  - `'.3f'` → `{decimals:3,thousands:false,percent:false}`
  - `''`, `'~s'`, `'.3~s'`, `'$,.0f'`, `',d'`, `'e'`, `'0.0%'`, `'.1%%'` → `{custom: <same string>}`
- `numberFormatOf`:
  - `{decimals:1,thousands:true,percent:false}` → `',.1f'`
  - `{decimals:0,thousands:false,percent:true}` → `'.0%'`
  - `{custom:'~s'}` → `'~s'`
- Round trip: for every builder row above, `parseNumberFormat(numberFormatOf(fields))` deep-equals `fields`.
- `isNumberFormat`:
  - true for `',.1f'`, `'~s'`, `'$,.0f'`, `'0.0%'`, `'percent'`, `'currency'`
  - false for `'abc'`, `'.1%%'`, `',.1f bn'`, `''`

Node, `src/core/refine/category-order.test.ts` (5/b), on the "A clear comparison" spec (`src/samples/patterns.ts:79-104`, data order India, China, United States, Indonesia, Pakistan, Nigeria, Brazil, Bangladesh, Russia, Ethiopia):
- `sort: null` gives data order.
- `'ascending'` gives Bangladesh, Brazil, China, Ethiopia, India, Indonesia, Nigeria, Pakistan, Russia, United States. `'descending'` gives the reverse.
- `'-x'` gives data order (the data is already largest first).
- `'x'` gives Ethiopia, Russia, Bangladesh, Brazil, Nigeria, Pakistan, Indonesia, United States, China, India.
- `['China', 'India']` gives China, India, then the other eight in data order.
- An authored `y.scale.domain` of three names returns exactly those three.
- Engine agreement: for each of the six sorts above, `categoryOrderOf(spec, 'y')` equals the compiled y-axis tick labels from `compileChart(spec, { width: 680, height: 600 })`, in order. All ten fit at that height, so no band-label stride thins them. This compares domain order, which #154 does not change.
- Stacked sum: on `refineProject('stacked-bar', rows)`, where `rows` has a nominal `region` category (South 10+30, North 25+5, West 12+2), `'-x'` gives South, North, West (matching `src/core/operations/refine-marks-regressions.test.ts`).

Browser, all through `renderStudio` and role or name queries. Segmented options are pressed with `.getByRole('radiogroup', { name }).getByText(option, { exact: true }).click()` as in `LegendSection.browser.test.tsx:8-11`. Undo labels are asserted with `toHaveAccessibleDescription` on the "Undo" button (:12-13). Documents are read with `readDocument`.

`BarsSection.browser.test.tsx` (5/a):
- **"Bar spacing commits one undo step when the number is typed"**
  - Steps: bar sample ("A clear comparison"). Section head "Bars Spacing 20".
  - Type `35` into the textbox "Bar spacing value", then press Enter.
  - Expect:
    - the document's `encoding.y.scale` is `{ paddingInner: 0.35 }`;
    - Undo reads "Set bar spacing to 35%";
    - the head reads "Bars Spacing 35";
    - the slider "Bar spacing" has value 35.
  - One Undo click restores a document with no `encoding.y.scale`.
- **"Dragging the spacing slider is one undo step"**
  - Steps: bar sample. Drag the slider "Bar spacing" to the right end of its track with `studio.userEvent.dragAndDrop(thumb, track, { targetPosition })`. The track is the `group` named "Bar spacing"; the Playwright provider sends real pointer moves.
  - Expect: "Bar spacing value" shows 90 and `encoding.y.scale.paddingInner` is 0.9.
  - One Undo click restores a document deep-equal to the one read before the drag.
  - A second Undo makes no change (it undoes the sample choice, so instead assert Undo's description changed to the sample's label).
- **"A key step on the slider writes one edit"**
  - Steps: focus the slider "Bar spacing" and press ArrowRight.
  - Expect: `paddingInner` 0.21; Undo "Set bar spacing to 21%".
- **"Stack mode on a stacked bar"**
  - Steps: revenue sample, Chart type tab, press the row "Stacked bar" in the grid "Bars" (as in `RefineSections.browser.test.tsx:47-53`), back to Refine.
  - Expect: radiogroup "Stack mode" has "Stacked" checked.
  - Press "Grouped": `encoding.x.stack` is null; Undo "Group the bars"; "Grouped" checked.
  - Press "Percent": `encoding.x.stack` is 'normalize' and `encoding.x.axis.format` is '.0%'; Undo "Show bars as share of total".
  - The spacing slider on this chart is named "Bar spacing" (horizontal).
- **"Columns name their spacing Column spacing"**
  - Steps: seeded `refineProject('column')`.
  - Expect: the slider "Column spacing" and the textbox "Column spacing value" exist, and "Bar spacing" is absent from the Refine tabpanel.
  - Type 30 + Enter: `encoding.x.scale.paddingInner` 0.3; Undo "Set column spacing to 30%".
- **"A bar chart has no Stack mode"**
  - Expect: on the bar sample, the radiogroup "Stack mode" is absent within the Bars section (scoped to the section's region), after first asserting the section's slider is visible.

`LinesSection.browser.test.tsx` (5/a), revenue sample (default). `seriesStyles`: Amazon `{strokeWidth:3}`, Apple `{lineStyle:'dashed'}`, Alphabet `{lineStyle:'dotted'}`.
- **"Each series has a width and a style row"**
  - Expect, in Lines section order:
    - textboxes "Amazon line width" 3, "Apple line width" 2, "Alphabet line width" 2, "Microsoft line width" 2, "Meta line width" 2;
    - radiogroups "<name> line style" with checked Solid, Dashed, Dotted, Solid, Solid;
    - section head "Lines 5 lines, 2px".
- **"Typing a width writes that series only"**
  - Steps: "Microsoft line width" `4` + Enter.
  - Expect: `seriesStyles` deep-equals `{ Amazon:{strokeWidth:3}, Apple:{lineStyle:'dashed'}, Alphabet:{lineStyle:'dotted'}, Microsoft:{strokeWidth:4} }`; Undo "Set the Microsoft line width to 4".
- **"Dashed on Meta then Solid on Apple"**
  - Steps: press Dashed in "Meta line style".
  - Expect: `seriesStyles.Meta` is `{lineStyle:'dashed'}`; Undo "Dash the Meta line".
  - Then press Solid in "Apple line style": `seriesStyles.Apple` is `{lineStyle:'solid'}`, Meta keeps dashed; Undo "Make the Apple line solid".
- **"A line without series has one Line width row"**
  - Steps: seeded `singleLineProject()`.
  - Expect: one textbox "Line width" (2) and no radiogroup in the Lines section.
  - Type 3 + Enter: `mark` is `{ type:'line', strokeWidth:3 }`; Undo "Set line width to 3".
- **"Area stack mode"**
  - Steps: choose sample "Parts of the whole".
  - Expect: radiogroup "Stack mode" with options Overlapping, Stacked, Percent and Stacked checked.
  - Press Percent: `encoding.y.stack` 'normalize' and `encoding.y.axis.format` '.0%' (the sample's axis has only a title); Undo "Show areas as share of total".
  - Press Overlapping: `encoding.y.stack` null; Undo "Overlap the areas".
  - The select "Area comparison" is absent from the Refine tabpanel.

`LabelsSection.browser.test.tsx` (5/a):
- **"Show values off and on"**
  - Steps: bar sample. Head "Labels Values"; switch "Show values" checked.
  - Turn it off.
  - Expect:
    - `labels` is false;
    - Undo "Hide data labels";
    - head "Labels Off";
    - radiogroup "Label placement" and textboxes "Prefix"/"Suffix" absent.
  - Turn it on: `labels` is `{ density:'all' }`; Undo "Show all data labels"; placement and affixes visible again.
- **"Placement writes adaptive, inside or outside"**
  - Steps: bar sample. Radiogroup "Label placement" has Automatic checked.
  - Press Inside: `labels.placement` 'inside', other `labels` keys kept (`density:'all'`, `format:'.3~s'`); Undo "Place labels inside the bars".
  - Press Automatic: `placement` 'adaptive'; Undo "Place labels automatically".
- **"Around values updates the live example"**
  - Steps: bar sample. Help reads "Prefix and suffix. Labels read 1.46B. Automatic puts a label inside each part tall enough to hold it." (1.46B is India, the first row, through the label format, matching the chart's drawn label as in `ChartRefine.browser.test.tsx:36`).
  - Type `$` into "Prefix", then Tab.
  - Expect: `labels.prefix` '$'; Undo "Set label prefix to “$”"; help now "…Labels read $1.46B. …"; the chart shows "$1.46B".
  - Type `!` into "Suffix", then Tab: "…Labels read $1.46B!. …" and Undo "Set label suffix to “!”".
- **"Donut labels offer format only"**
  - Steps: seeded `refineProject('donut')`.
  - Expect:
    - switch "Show values";
    - select "Label format" showing "Automatic";
    - help "A donut has no axes and no sorting: slices are ordered by value.";
    - no "Label placement", "Prefix" or "Suffix".
  - Choose "Percent (fraction times 100)": `labels.format` '.1%'; Undo "Set label format to “.1%”".
- **"Lines keep Endpoint labels"**
  - Steps: revenue sample.
  - Expect: head "Labels Names at line ends"; select "Endpoint labels"; no switch "Show values".

`SortingSection.browser.test.tsx` (5/b), bar sample unless noted. `rows` means the accessible names of the rows of the grid "Bar order, top first", in order, compared as the full list.
- **"Name, Value and Reverse each rewrite the full order"**
  - Start: head "Sorting Data order", radiogroup "Bar order" with Data checked, rows in data order, checkbox "Reverse the order" absent.
  - Name:
    - `encoding.y.sort` 'ascending';
    - Undo "Sort the bars by name, A to Z";
    - head "Sorting Name, A to Z";
    - rows A to Z (list as in the node case);
    - checkbox "Reverse the order" unchecked.
  - Value (from Name, so a stale list fails):
    - `sort` '-x';
    - Undo "Sort the bars by value, largest first";
    - head "Sorting Value, descending";
    - rows in data order.
  - Check Reverse:
    - `sort` 'x';
    - Undo "Sort the bars by value, smallest first";
    - head "Sorting Value, ascending";
    - rows Ethiopia … India.
  - Name again, then check Reverse: `sort` 'descending'; Undo "Sort the bars by name, Z to A"; head "Sorting Name, Z to A".
  - Data: `sort` null; Undo "Use data order for the bars"; head "Sorting Data order"; the checkbox is absent.
- **"Keyboard reorder writes a hand-set order"**
  - Steps: Name first, so the list is A to Z. Focus the button "Move China" and press Enter, ArrowUp, Enter (the pattern in `TableColumnList.browser.test.tsx:129-145`).
  - Expect:
    - `sort` deep-equals Bangladesh, China, Brazil, Ethiopia, India, Indonesia, Nigeria, Pakistan, Russia, United States;
    - rows in that order;
    - Undo "Put the bars in a hand-set order";
    - "By hand" checked;
    - head "Sorting By hand";
    - "Reverse the order" absent.
- **"By hand keeps the order on screen"**
  - Steps: Value, check Reverse, then press "By hand".
  - Expect: `sort` is the ascending-by-value list as an array; Undo "Put the bars in a hand-set order"; rows unchanged.
- **"Columns read left first"**
  - Steps: seeded `refineProject('column')` (Acme 20, Beta 30, Core 40).
  - Expect: radiogroup "Column order", grid "Column order, left first".
  - Press Value: `encoding.x.sort` '-y'; rows Core, Beta, Acme; Undo "Sort the columns by value, largest first".
- **"Other types say Category order"**
  - Steps: seeded `refineProject('dot')`.
  - Expect: radiogroup "Category order", grid "Category order, top first".
  - Press Name: Undo "Sort the categories by name, A to Z".
- **"A fixed domain cannot be sorted"**
  - Steps: seeded bar project whose `encoding.y.scale.domain` is ['Core', 'Acme', 'Beta'] (authored in View JSON; no UI writes it).
  - Expect:
    - the help "This axis lists its categories in a fixed order, so sorting cannot change it." under Order;
    - the radiogroup "Bar order" disabled;
    - rows Core, Acme, Beta;
    - every "Move …" button disabled.

#### OpenChart 9.5.0 and bar order (tryopendata/openchart#154)

- **What 9.4.0 does today.** The band/point y range is inverted, so `domain[0]` draws at the bottom. Data order also reads bottom to top, and `'-x'` puts the largest bar last on screen. Tick order and the compiled domain are unaffected: they are the domain order in both versions.
- **What OpenStudio writes.** `withSortOrder` (`src/core/operations/refine-chart-spec.ts:145-171`) writes the semantic sort (`'-x'` on a y category axis, `'-y'` on x, names, or an array), never a reversed one. I searched `src/` for code that compensates for the inverted range and found none. So nothing in OpenStudio changes when 9.5.0 lands; only the drawing does.
- **How 5/b is written.** The list is labeled "top first", and `categoryOrderOf` returns domain order, which means the top bar under 9.5.0.
- **Assertions that are stable across 9.4.0 and 9.5.0** (they stay in phase 5):
  - every document assertion (`encoding.<axis>.sort` values and arrays);
  - every list-row assertion;
  - section metas and undo labels;
  - the `categoryOrderOf` node cases, including the compiled tick-order comparison.
- **Assertions that depend on 9.5.0** (none in phase 5): drawn position. The phase 7 scaffold adds them after its bump. Add to `src/steps/visualize/refine/sorting-regressions.browser.test.tsx`:
  - "Value sort draws the largest bar at the top". Bar sample, Value: the preview's bar for India has the smallest `y` of the ten bar rects. Under 9.4.0 it has the largest, which is how that test is seen to fail before the bump.
  - "The first listed bar is drawn on top". After the keyboard reorder above, Bangladesh's bar has the smallest `y`.
  - The scaffold also re-runs the full app project after the bump to catch any existing case that assumed bottom-to-top.
- **Interim.** Until phase 7, a horizontal bar chart's "top first" list is drawn upside down in the preview. Columns (x axis) are correct now. The branch doesn't ship to main before phase 7, so this is accepted rather than worked around. A compensation in OpenStudio would have to be removed again and would put reversed orders into saved documents.

##### Lane 5/a brief: Labels, Bars, Lines and Areas sections

Goal: the board's Labels, Bars, Lines and Areas sections on the phase 3 operations, with a spacing slider that writes one edit per gesture, and MarkSection gone.

Styling order:
- Compose the existing `src/ui` primitives with Tailwind utilities, in the class vocabulary those components already use.
- Add CSS only if a board look can't be expressed in utilities. Nothing in these boards needs it.
- No inline `style`; no value here is a runtime number.

1. **`src/ui/Slider.tsx`**.
   - Destructure `onChangeEnd` at :36: `{ label, unit, onChange, onChangeEnd, step = 1, ...props }`, so it no longer reaches NumberField through the spread at :69.
   - Pass `onChangeEnd={onChangeEnd}` to `AriaSlider` (:42-48).
   - In the NumberField `onChange` (:74-76), call `onChange(next)` then `onChangeEnd?.(next)` when `next !== null`. A typed number is one commit.
   - Keep the "<label> value" naming (Log decision), even though the board says "<label> in percent".
2. **`chart-options.ts`**.
   - Delete `DATA_LABEL_OPTIONS` (:21-26), `AREA_COMPARISON_OPTIONS` (:41-45), `MARK_TITLES` (:47-56) and `markSectionTitle` (:58-65), along with their imports (`AreaComparisonChoice`, `DataLabelsChoice`, and `markOf` if now unused).
   - Keep `ENDPOINT_LABEL_OPTIONS`, `ZERO_BASELINE_OPTIONS` (phase 6) and `CATEGORY_ORDER_OPTIONS`. SortingSection imports the last one until 5/b merges; the cleanup deletes it.
   - Add:
     - `STACK_OPTIONS_BARS: readonly SegmentedOption<'grouped'|'stacked'|'percent'>[]` = Grouped, Stacked, Percent;
     - `STACK_OPTIONS_AREAS` = `grouped` "Overlapping", `stacked` "Stacked", `percent` "Percent";
     - `PLACEMENT_OPTIONS` = `adaptive` "Automatic", `inside` "Inside", `outside` "Outside";
     - `LINE_STYLE_OPTIONS` = `solid` "Solid", `dashed` "Dashed", `dotted` "Dotted" (see Conflicts 2).
   - In `chart-options.test.ts`, remove the cases at :15-43 for the deleted options (keep ENDPOINT, ZERO_BASELINE and CATEGORY_ORDER) and the `markSectionTitle` cases at :60-73. Add one case listing each new option array's labels in order.
3. **`LabelsSection.tsx`**. Rewrite the file, keeping its props (:13-18), and use `operations`.
   - **Line and area** marks: today's Endpoints field (:26-34), unchanged. Meta: `endpointLabelsValue(chart) === 'off' ? 'Off' : 'Names at line ends'` (RefineHighlight).
   - **Other marks**:
     - `Switch label="Show values"` in the section body with no Field label (RefineBars). Value is `dataLabelsValue(chart) !== 'none'`. Changing it calls `apply({ name: 'labels.setDataLabels', input: { choice: on ? 'all' : 'none' } })`.
     - When values are shown and `operations` includes `labels.setPlacement`: `Field label="Placement" layout="stack"` with `Segmented label="Label placement"` over `PLACEMENT_OPTIONS`. Value is `labelPlacementOf(chart)` (`src/core/refine/readers.ts:131`). Apply `labels.setPlacement`.
     - When values are shown, `operations` includes `labels.setFormat`, and the mark is not `arc`: `Field label="Around values"` (row) holding `TextField label="Prefix" placeholder="Prefix" width="short"` and `TextField label="Suffix" placeholder="Suffix" width="short"`.
       - Each keeps a draft and commits on blur or Enter with `applyInDialog({ name: 'labels.setFormat', input: { prefix } })` (or `{ suffix }`).
       - A refusal shows as the Field `error`, cleared on the next success (the pattern at `ColorsSection.tsx:62-63, 78-82`).
       - The Field `help` is `Prefix and suffix. Labels read ${example}.` plus, when placement is listed, ` Automatic puts a label inside each part tall enough to hold it.`
       - `example` is prefix + the first row's value-channel number formatted with `labelAffixesOf(chart).format` + suffix. Format with `buildD3Formatter` from `@opendata-ai/openchart-core` when a format is set, else `String(value)`.
       - The example must equal the chart's drawn label for the same row. The LabelsSection test checks "1.46B" against the chart; if the formatter gives "1.46G", use the formatter the engine uses for labels (find it from the label path in the engine dist) rather than patching the string.
     - **Arc** mark (pie, donut, election donut):
       - the switch, then, when shown, `Field label="Format"` with `NumberFormatSelect label="Label format"` (`src/steps/visualize/refine/NumberFormatSelect.tsx`) on `labelAffixesOf(chart).format`, applying `labels.setFormat { format }` (format `''` when Automatic is chosen, which clears it);
       - and a static paragraph "A donut has no axes and no sorting: slices are ordered by value." for donut and election donut, or "A pie has no axes and no sorting: slices are ordered by value." for pie.
     - Meta:
       - 'Off' when hidden;
       - otherwise `[stackOf(chart) !== 'grouped' && the chart has a color series ? 'Each part' : 'Values', affixText].filter(Boolean).join(', ')`. `affixText` is `${prefix} and ${suffix}` when both are set, else the one set, else for arcs the formatted example when a format is set ("Values, 12%" on the donut board), else empty.
4. **`BarsSection.tsx`** (new).
   - Props `{ chart, operations }`. Noun: `sortNoun(chart) === 'columns' ? 'Column' : 'Bar'` (`src/core/operations/refine-chart-spec.ts:174`).
   - When `operations` includes `mark.setStack`: `Field label="Stack" layout="stack"` with `Segmented label="Stack mode"` over `STACK_OPTIONS_BARS`. Value is `stackOf(chart)`. Apply `mark.setStack { choice }`.
   - `Field label="Spacing"` (row) with `Slider label="${noun} spacing" unit="%" minValue={0} maxValue={90}`.
     - Value is `draft ?? spacingOf(chart)`, with `const [draft, setDraft] = useState<number | null>(null)`.
     - `onChange={setDraft}`.
     - `onChangeEnd={(percent) => { setDraft(null); if (percent !== spacingOf(chart)) apply({ name: 'bars.setSpacing', input: { percent } }); }}`.
   - Meta:
     - `Spacing ${spacingOf(chart)}` (RefineVariants-5 "Spacing 56");
     - with stack listed, `${label of stackOf}, spacing ${n}` (e.g. "Stacked, spacing 44").
5. **`LinesSection.tsx`** (new).
   - Series are `seriesNames(chart, encodingRows(chart))` (`src/core/series-style.ts:11`, `src/core/composition.ts:14`).
   - Per series, in that order, one `Field label={name}` (row) holding:
     - `NumberField label="${name} line width" unit="px" minValue={0.5} maxValue={8} step={0.5}` on `lineWidthOf(chart, name)`, committing `lines.setSeriesStyle { ref: \`series:${name}\`, strokeWidth }`;
     - `Segmented label="${name} line style"` over `LINE_STYLE_OPTIONS` on `lineStyleOf(chart, name)`, applying `lines.setSeriesStyle { ref, lineStyle }`.
   - With no series: one `Field label="Width"` holding `NumberField label="Line width" unit="px"` on `lineWidthOf(chart)` applying `lines.setWidth { width }`.
   - Meta: `${n} lines, ${lineWidthOf(chart)}px`, or `${lineWidthOf(chart)}px` with no series ("5 lines, 2px" on RefineVariants).
6. **`AreasSection.tsx`** (new).
   - `Field label="Stack" layout="stack"` with `Segmented label="Stack mode"` over `STACK_OPTIONS_AREAS` on `stackOf(chart)`, applying `mark.setStack`.
   - With no color series, the Segmented is disabled and the Field help reads "Choose a Group by column in Chart type first." (the op's own refusal sentence).
   - Meta: the checked option's label.
7. **`RefineSections.tsx`**.
   - :30-31: `case 'areas'` renders `<AreasSection key=… chart={chart} operations={operations} />`.
   - Add `case 'bars'` (BarsSection) and `case 'lines'` (LinesSection) before `default`.
   - Pass `operations` to LabelsSection (:28-29).
   - Delete `MarkSection.tsx` and its import.
8. **Rewritten existing tests** (each old assertion is kept or moved):
   - `ChartRefine.browser.test.tsx:32-42` becomes "Turning off Show values removes the bar labels". It keeps the ten visible values and `labels: false`, and only switches from the Select to `Switch "Show values"`.
   - `RefineSections.browser.test.tsx` heading lists:
     - bar (:11-12) becomes Horizontal axis, Vertical axis, Colors One color, Labels Values, Bars Spacing 20, Sorting Data order;
     - line (:14-23) becomes …, Labels Names at line ends, Lines 5 lines, 2px, Legend Automatic;
     - the stacked-bar case (:47-59) gets a Bars entry and is renamed "…shows a legend and Bars without sorting".
   - pie and point lists are unchanged (they match by prefix).
   - `src/steps/data/authoring.browser.test.tsx:196` still uses "Endpoint labels" and needs no change.
9. **`marks-regressions.browser.test.tsx`**: one case per bug found while doing the above, named for the behavior.
10. **Screenshots**: Labels and Bars on a stacked column against `plans/design/renders/RefineBars.png`; Lines on the revenue sample against `RefineHighlight.png`; the donut's Labels against `RefineVariants-3.png`. Report each in the handback.

Out of scope:
- Sorting (5/b) and axis controls (phase 6).
- New operations or reader changes. All readers used already exist in `src/core/refine/readers.ts` (`stackOf` :66, `spacingOf` :80, `lineWidthOf` :93, `lineStyleOf` :102, `labelAffixesOf` :121, `labelPlacementOf` :131).
- Retiring `mark.setAreaComparison` (cleanup).

Done when:
- `bun run test -- --project app src/steps/visualize/refine/BarsSection src/steps/visualize/refine/LinesSection src/steps/visualize/refine/LabelsSection src/steps/visualize/refine/RefineSections src/steps/visualize/refine/ChartRefine src/steps/visualize/refine/marks-regressions src/steps/data/authoring`
- `bun run test -- --project core src/steps/visualize/refine/chart-options`
- `bun run typecheck`
- `bun run lint`
- The three screenshots.

##### Lane 5/b brief: Sorting

Goal: one order control per chart, on `sorting.setOrder`, with a drag list that always shows the order the chart uses.

Styling order as in 5/a. Compare against `plans/design/renders/RefineVariants-5.png`.

1. **`src/core/refine/category-order.ts`**: implement `categoryOrderOf` exactly as the contract. Node tests are in the scaffold. Run them first, including the compiled tick comparison; if any sort disagrees with the engine, the engine wins, so fix the mirror and note it in the handback.
2. **`src/ui/ReorderList.tsx`**:
   - Add `getHandleLabel?: (item: T) => string` to `ReorderListProps` (:22-44), documented as "The drag handle's accessible name, such as "Move Nevada". Defaults to React Aria's."
   - `DragHandle` (:67-73) takes `label?: string` and sets `aria-label={label}` on the `AriaButton` only when given.
   - `TableColumnList` doesn't pass it, so its tests are unchanged.
   - Add one case to `src/ui/ReorderList.browser.test.tsx`: with `getHandleLabel={(name) => \`Move ${name}\`}` the handle buttons are named "Move A", "Move B", …
3. **`SortingSection.tsx`**. Rewrite the file.
   - **Axis**: `y` when `encoding.y` is nominal or ordinal, else `x` when nominal or ordinal. RefineSections only mounts the section when one exists (`RefineSections.tsx:13-15`).
   - **Noun**: from `sortNoun(chart)`, "Bar", "Column" or "Category". Direction is "top first" on y and "left first" on x.
   - **Mode**: `sortOf(chart, axis)` (`src/core/refine/readers.ts:107`).
   - **Order**: `categoryOrderOf(chart, axis)`.
   - **Fixed domain**: when the channel has `scale.domain`, show the Field help "This axis lists its categories in a fixed order, so sorting cannot change it." Disable the Segmented, the Checkbox and every row (`isDraggable={() => false}`).
   - **Order field**: `Field label="Order" layout="stack"` with `Segmented label="${noun} order"` over Data, Value, Name, By hand (`data`, `value`, `name`, `manual`).
     - Choosing data writes `{ axis, by:'data', descending:false }`.
     - Value writes `{ by:'value', descending:true }`; largest first is the default.
     - Name writes `{ by:'name', descending:false }`.
     - By hand writes `{ by:'manual', descending:false, order: categoryOrderOf(chart, axis) }`.
     - All through `applyInDialog`, with a refusal shown as the Field `error`.
   - **List**: `ReorderList label="${noun} order, ${direction}"` with `items={order}`, `getKey={(name) => name}`, and `getHandleLabel={(name) => \`Move ${name}\`}`. `onReorder(from, to)` moves the name and applies `{ axis, by:'manual', descending:false, order: moved }`. No `onSelect`.
   - **Help** below the list: "Drag a handle to reorder. With the keyboard: Enter, then the arrow keys, then Enter."
   - **Reverse**: `Checkbox label="Reverse the order"`, only when the mode is value or name.
     - For value, checked means `descending === false`, since descending is the default.
     - For name, checked means `descending === true`.
     - Toggling writes the same `by` with `descending` flipped.
   - **Meta**: Data "Data order"; Value "Value, descending" or "Value, ascending"; Name "Name, A to Z" or "Name, Z to A"; By hand "By hand".
   - Remove the `categoryOrderValue` and `CATEGORY_ORDER_OPTIONS` imports. The cleanup deletes the definitions.
4. **Delete** `ChartRefine.browser.test.tsx:44-49` ("Descending sets the category order"). The name A-to-Z/Z-to-A cases in SortingSection cover it, now on `sorting.setOrder`.
5. **`sorting-regressions.browser.test.tsx`**: one case per bug found. The phase 7 scaffold appends the two drawn-order cases (see "OpenChart 9.5.0 and bar order").
6. **Screenshot** of the bar sample in By hand mode against `RefineVariants-5.png`, compared by eye. The drawn bars are upside down until 9.5.0; compare the panel, not the chart.

Out of scope:
- Drawn-order assertions (phase 7 scaffold, after 9.5.0).
- Any compensation for #154.
- Retiring `sorting.setCategoryOrder` (cleanup).
- Sorting on charts with two category axes (none in the gallery lists `sorting` with both).

Done when:
- `bun run test -- --project core src/core/refine/category-order`
- `bun run test -- --project app src/steps/visualize/refine/SortingSection src/steps/visualize/refine/sorting-regressions src/steps/visualize/refine/ChartRefine src/steps/visualize/refine/RefineSections src/steps/visualize/refine/TableColumnList src/ui/ReorderList`
- `bun run typecheck`
- `bun run lint`
- The screenshot.

##### Lane 5/c brief: axis range, ticks, grid, affixes, swap; number formats

Goal: the five axis operations with controls, the format helpers phase 6's builder needs, and checked axis formats.

1. **`src/core/number-format.ts`**:
   - `parseNumberFormat`, `numberFormatOf` and `isNumberFormat` per the contract.
   - Move the repeated-percent regex here from `src/core/operations/refine-legend-labels.ts:12-26` and import it there. That is the only edit in that file, and `refine-legend-labels.test.ts` must still pass.
2. **`src/core/operations/refine-axis-scale.ts`**:
   - The five ops per the contract, in the order setRange, setTickCount, setGrid, setAffixes, swap.
   - Spec edits stay in this file as private `withAxisRange`, `withTickCount`, `withGrid`, `withAxisAffixes`. `axisConfig` in `refine-chart-spec.ts:43-45` is private; copy its three-line logic (an object axis or `{}`) rather than exporting it, so 5/c doesn't edit that file.
   - `axis.swap` imports `checkedEncoding` (:27).
3. **`src/core/refine/axis-scale-controls.ts`**: `AXIS_SCALE_CONTROLS` with read and touches per the contract.
4. **`axis.setFormat` run** (`src/core/operations/refine-chart.ts:100-103`): before `withAxisFormat`, look up `chart.encoding[axis]?.type` and validate per the contract. Import `isDateFormat` from `./refine-table` and `isNumberFormat` from `../number-format`.
5. **`round-trip.test.ts`** needs no new code. With the scaffold's inputs, every new op runs on every type that lists it.
   - If a new op has an expected refusal on a fixture, add it to `expectedRefusals` (:15-25) with the exact sentence. Example: `axis.setTickCount` where a fixture hides an axis; none do today.
6. **`axis-scale-regressions.test.ts`**: one case per bug found, named for the behavior.

Out of scope:
- Any UI (phase 6).
- `axis.setScaleType` and `axis.setTickStep` (phase 8).
- Out-of-range warnings (phase 6).
- `refine-chart-spec.ts`.

Done when:
- `bun run test -- --project core src/core/operations/refine-axis-scale src/core/number-format src/core/refine/round-trip src/core/operations/refine-chart src/core/operations/refine-legend-labels src/core/refine/controls`
- `bun run typecheck`
- `bun run lint`

#### Cleanup commit after 5/a, 5/b and 5/c merge (the orchestrator)

Line numbers are as of 2525ac5. 5/c changes `refine-chart.ts:100-103` first, so recheck the numbers after its merge.

Code:
- `src/core/operations/refine-chart.ts`:
  - imports `withAreaComparison` (:20) and `withCategoryOrder` (:24);
  - `AREA_COMPARISONS` (:50-54);
  - `mark.setAreaComparison` (:162-177);
  - `sorting.setCategoryOrder` (:178-199).
- `src/core/operations/refine-chart-spec.ts`: `withAreaComparison` and `withCategoryOrder` (:113-130).
- `src/core/refine/readers.ts`:
  - the type imports at :4-5;
  - `CategoryOrderChoice` (:17) and `AreaComparisonChoice` (:19);
  - `categoryOrderValue` (:43-47) and `areaComparisonValue` (:49-54).
- `src/core/refine/chart-controls.ts`: imports :5 and :8; the `mark.setAreaComparison` and `sorting.setCategoryOrder` controls (:59-70).
- `src/core/refine/controls.ts:50-51`: the two SETTING_NAMES entries.
- `src/core/chart-types/metadata.ts`: `SORTING` (:26) becomes `['sorting.setOrder']`; `areas` (:48-51) becomes `['mark.setStack']`.
- `src/steps/visualize/refine/chart-options.ts`: `CATEGORY_ORDER_OPTIONS` (:34-39) and the `CategoryOrderChoice` import.
- `src/test/fixtures/refine-inputs.ts:32-33`.

Tests:
- `src/core/chart-types/registry.test.ts`: `sorting` (:62) and the areas lists (:149, :156).
- `src/core/operations/refine-guard.test.ts:49-62`.
- `src/core/refine/controls.test.ts:49`.
- `src/core/refine/readers.test.ts`: imports :6-7 and :13-14; cases :63-68 and :70-78.
- `src/core/operations/refine-chart.test.ts:191-215`. The outline's ":174-196" is stale. Then drop `categoryChart` (:24-29) and `area` (:15) if nothing else uses them.
- `src/core/operations/refine-chart.regressions.test.ts`: delete the whole file. Both cases (:9-17, :19-27) use `setCategoryOrder`.
- `chart-options.test.ts`: the CATEGORY_ORDER case (:32-37 before 5/a's edits).

The `ChartRefine` "Descending" case is already gone (5/b). Check that `grep -rn "setAreaComparison\|setCategoryOrder\|areaComparisonValue\|categoryOrderValue\|CATEGORY_ORDER_OPTIONS" src` is empty, then run `bun run test`, `bun run typecheck` and `bun run lint`.

#### Conflicts with the outline, and resolutions

1. **"`axis.setFormat` parse gains the board sentence"** (outline 5/c). Parse has no project, so it can't tell a number axis from a date axis. Resolution: validate in run with `OperationInputError`, which already reports reason 'input'. Dates use `isDateFormat`, because `buildTemporalFormatter` accepts any string. `isNumberFormat` uses `resolveNumberFormatter`, so authored `percent`/`currency` axis formats stay valid; `buildD3Formatter` alone would reject them.
2. **Line style options.**
   - The conflict: RefineHighlight shows only Solid and Dashed, but `lines.setSeriesStyle` accepts dotted and the default revenue sample has Alphabet dotted. A two-option Segmented can't show that state.
   - Resolution: Solid, Dashed, Dotted. The RFC wins on behavior; copy is unaffected.
3. **Slider number name.**
   - The conflict: the board says "Column spacing in percent", and the Log keeps "<label> value".
   - Resolution: "<label> value", as the Log says.
4. **Labels meta when hidden.** RefineVariants shows "Labels Off". The old Select said "Hidden". Board wins: "Off".
5. **"Bar order, top first" under 9.4.0.**
   - The conflict: the label is wrong on screen for horizontal bars until 9.5.0.
   - Resolution: write to the corrected semantics now, with no compensation (see the 9.5.0 section).
6. **"Move <name>" handles.**
   - The conflict: ReorderList's handle has no accessible-name prop, and 5/b's Owns in the outline doesn't include `src/ui/ReorderList.tsx`.
   - Resolution: widen 5/b's Owns to one optional prop plus one test.
7. **Stale outline citation.** `refine-chart.test.ts:174-196` is now :191-215; `refine-chart.regressions.test.ts:8-16` is the whole file.
8. **`RefineSections.browser.test.tsx` and `ChartRefine.browser.test.tsx`** are in no lane's Owns in the outline, but 5/a's new sections and 5/b's control rename break them. Resolution: assigned as in the table above.
9. **Areas with no series.** `mark.setStack` refuses on them, but metadata still lists the Areas section for `area`. Resolution: a disabled Segmented with the refusal sentence as help, rather than an empty section.
10. **Donut "Values, 12%" meta and "12%" select value.**
    - The conflict: the board's format select shows an example ("12%"), while `NumberFormatSelect` shows preset names.
    - Resolution: reuse `NumberFormatSelect` (phase 6 owns the format builder); the meta carries the formatted example.

### Phase 6: axes and formats UI, out-of-range check

Demo: Refine, Vertical axis: set range 0 to empty, ticks, grid, prefix "$"; Publish warns when data falls outside the range.
Depends on: phase 5
Scaffold: 409357a
Tag: ra-phase-6

Decisions (settled 2026-11-30): rows the boards omit (Title, Show axis, Zero baseline) stay, in the brief's order; when an authored range exists the invalid-range body ends "The chart keeps its last range until this is fixed." (otherwise "…its automatic range…"); no percent control (the parsed `%` is kept, custom mode covers it); Date labels lists Automatic first; metas as drafted ("Time axis" for temporal axes); Publish copy "N points fall outside the Y axis." with context "Data · At W px". The Refine length check runs in Vitest browser mode (no Playwright boundary).

**Corrected lane table**

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | src/steps/visualize/refine/AxisSection.tsx, src/steps/visualize/refine/FormatBuilder.tsx (new), src/steps/visualize/refine/AxisRangeField.tsx (new), src/steps/visualize/refine/AxisDateFormat.tsx (new), src/steps/visualize/refine/axis-summary.ts (new), src/steps/visualize/refine/date-formats.ts (adds `AXIS_DATE_FORMATS` only), src/steps/visualize/refine/chart-options.ts, src/ui/NumberField.tsx, src/core/number-format.ts, src/steps/publish/checks.ts, src/steps/visualize/refine/axes-regressions.browser.test.tsx; plus heading and group-name edits only in RefineSections.browser.test.tsx, refine-sections-regressions.browser.test.tsx, ChartRefine.browser.test.tsx and refine-operations.browser.test.tsx | contracts, src/core/refine/axis-scale-controls.ts, src/core/operations/refine-axis-scale.ts, src/core/axis-ticks.ts, Main.dc.html/png, Selected.dc.html, RefineVariants.dc.html, RefineVariants-1/-2/-4.png, RefineHighlight.png, Pickers.dc.html/png, Publish.png | scaffold-written AxisSection.browser.test.tsx, FormatBuilder.browser.test.tsx, axis-summary.test.ts, RefineLength.browser.test.tsx, checks.test.ts additions, number-format.test.ts additions | gpt-6.1-sol | merged |  | listed tests, `bun run typecheck` and `bun run lint` pass; 1440×900 screenshots against Main.png (Vertical axis), RefineVariants-1, -2 and -4 |

Changes from the outline:
- DateFormatSelect.tsx and NumberFormatSelect.tsx are removed from Owns. Tables (TableColumnSection) and maps (MapRefine), as well as LabelsSection, use them; the axis gets its own components instead.
- number-formats.ts is removed from Owns because nothing in it changes.
- The Playwright case moves to Vitest browser mode (see conflicts).

**Scaffold for phase 6** (one commit, by the orchestrator)
1. `src/core/axis-ticks.ts` (new):
   - `export interface DrawnAxisTicks { first: number; last: number; count: number }`.
   - `export type DrawnTicks = Partial<Record<'x' | 'y', DrawnAxisTicks>>`.
   - `export function drawnTicksOf(layout: ChartLayout): DrawnTicks`: for each of `layout.axes.x` and `layout.axes.y`, take the ticks whose `value` is a finite number; when there are 2 or more, return `{first, last, count}` (first and last tick values, number of numeric ticks). Pure.
   - Stub: `return {}`.
2. `src/editor/state/state.ts`:
   - EditorState gains `drawnTicks: DrawnTicks` (initial `{}`, next to `unplaced`, around :96-153).
   - Action `| { type: 'ticksReported'; ticks: DrawnTicks }` (next to :183).
3. `src/editor/state/selection.ts:15-24`: add the `ticksReported` reducer to `partReducers`. It returns the same `state` when JSON-equal, else `{...state, drawnTicks: ticks}`.
4. `src/editor/canvas/useCanvasParts.ts:52-56`: in `onDrawn`, when `previewSpec === spec`, also `dispatch({ type: 'ticksReported', ticks: drawnTicksOf(layout) })`. When the specs differ, do not dispatch, so a hover preview never moves placeholders.
5. `src/ui/NumberField.tsx`:
   - Props gain `placeholder?: string` and `isInvalid?: boolean`.
   - The input gets `placeholder`; `isInvalid={isInvalid ?? field?.isInvalid}` (:59).
6. `src/core/number-format.ts`: `export function decimalsIn(values: readonly number[]): number`. It returns the largest count of fraction digits among finite values, capped at 6, and 0 for an empty list. Stub: `return 0`.
7. `src/steps/publish/checks.ts`: `export function checkMessage(item: DesignDiagnostic): string`. Stub: `return item.message`. `ChecksSection.tsx` renders `checkMessage(item)` where it renders `item.message`.
8. `src/steps/visualize/refine/axis-summary.ts`:
   - `export function axisSummary(chart: ChartSpec, axis: 'x'|'y', ticks: DrawnAxisTicks | undefined, invalid: boolean): string | undefined`.
   - Stub: `return undefined`.
9. Empty component stubs that render `null`:
   - `FormatBuilder({chart, axis})`
   - `AxisRangeField({chart, axis, onInvalid(invalid: boolean): void})`
   - `AxisDateFormat({chart, axis})`
10. `date-formats.ts`: `export const AXIS_DATE_FORMATS: readonly { value: string; label: string; meta: string }[] = []` (stub).
11. Failing tests written: AxisSection.browser.test.tsx, FormatBuilder.browser.test.tsx, axis-summary.test.ts, axis-ticks.test.ts, RefineLength.browser.test.tsx, checks.test.ts additions, number-format.test.ts additions. Also the reducer case in `state-ui.test.ts`; the scaffold implements and passes items 1–5 itself.

**phase 6 test cases**

- (scaffold, node `src/core/axis-ticks.test.ts`)
  - A layout whose y ticks are values 0, 200, 400, 600 and whose x ticks are Date objects gives `{ y: {first: 0, last: 600, count: 4} }`.
  - Near miss: one numeric tick gives `{}`.
- (scaffold, node `state-ui.test.ts`)
  - `ticksReported` with equal ticks returns the identical state (`toBe`).
  - A changed `last` returns `{...state, drawnTicks}`.
- (6/a, node `number-format.test.ts`)
  - `decimalsIn([280, 386.5, 5.25])` = 2.
  - `decimalsIn([])` = 0.
  - `decimalsIn([0.1234567])` = 6.
  - Near miss: `decimalsIn([1e21])` = 0.
- (6/a, node `axis-summary.test.ts`; uses `refineProject('line')` for a temporal x and quantitative y, `refineProject('bar')` for a nominal axis, and authored ranges)
  - Quantitative y with `domainMin 0, domainMax 700` → "0 to 700".
  - Quantitative y with only `domainMax 700` and ticks `{first:0,last:600,count:4}` → "0 to 700". The missing end comes from `first`.
  - No authored ends, ticks `{first:0,last:700,count:8}` → "0 to 700, automatic".
  - No authored ends, no ticks → "Automatic".
  - `invalid: true` → "Not applied".
  - Temporal x → "Time axis".
  - Nominal category axis on bar → "<first category> to <last category>" in `categoryOrderOf` order.
  - Near miss: a hidden axis (`axis: false`) still summarizes its scale.
- (6/a, node `checks.test.ts` additions)
  - `checkMessage({code:'data.outside-domain', path:'/encoding/y/scale', message:'3 observations fall outside the y axis domain (auto to 500).', …})` → "3 points fall outside the Y axis."
  - Count 1 → "1 point falls outside the Y axis."
  - Path `/encoding/x/scale` → "… the X axis."
  - Near miss: a message without a leading integer returns the engine message unchanged.
  - Any other code returns `item.message`.
  - `checkContext` for `data.outside-domain` at width 768 → "Data · At 768 px".
  - Near miss: other codes keep "warning · author · At 768 px".
- (6/a, browser `AxisSection.browser.test.tsx`; `renderStudio()` default revenue line, Refine tab)
  1. Section heads:
     - Head `Horizontal axis Time axis`.
     - Head `Vertical axis ${min} to ${max}, automatic`, where min and max are read from the `placeholder` attributes of textboxes "Range minimum" and "Range maximum" inside group "Vertical axis…" (regex). The placeholders are numeric strings.
  2. Range edits on Vertical axis:
     - Type 0 in "Range minimum" and press Enter. Undo description "Start the vertical axis at 0".
     - `readChartDocument` y.scale equals `{ domainMin: 0 }` and the rest of y is unchanged.
     - The head becomes `Vertical axis 0 to ${placeholderMax}`.
  3. Invalid range:
     - Type 700 in "Range minimum" and 500 in "Range maximum".
     - A notice with role alert, titled "Range not applied", reads "The minimum has to be below the maximum, 500. The chart keeps its automatic range until this is fixed."
     - "Range minimum" has `aria-invalid="true"`; "Range maximum" does not.
     - The head ends "Not applied".
     - The document is unchanged from before step 3. Undo still describes the last valid edit.
     - Clearing the minimum and pressing Enter removes the alert and applies "End the vertical axis at 500".
  4. Ticks: type 5 in "Number of ticks" → "Show about 5 ticks on the vertical axis", and `y.axis.tickCount` is 5.
  5. Grid:
     - `pressChoice(studio, 'Grid', 'Off')` → "Hide gridlines on the vertical axis".
     - Then "Automatic" → "Use automatic gridlines on the vertical axis", and `axis.grid` is absent.
  6. Horizontal axis (temporal):
     - It has no "Range minimum", "Number of ticks" or "Decimals".
     - It has "Grid" and the select "Date labels" with options in this order: Automatic, 2024 (meta YYYY), ’24 (’YY), Jan 2024 (MMM YYYY), January 2024 (MMMM YYYY), 2024-01 (YYYY-MM), Custom format.
     - The current value is "2024", since the authored `%Y` matches.
     - Choose "Jan 2024" → "Set the horizontal axis format to “%b %Y”".
     - Choose "Custom format" → textbox "Date format" appears, holding "%b %Y".
     - Type "%Q%%" → error "“%Q%%” is not a date format, such as %b %Y." and the document is unchanged.
  7. Scatter (`refineProject('point')`):
     - Button "Swap axes" in Vertical axis, help `${xName} is across and ${yName} is up. Swapping exchanges X and Y in Columns.`
     - Press it → Undo "Swap the axes", and the x/y channels are exchanged in full.
     - Near miss: `refineProject('line')` has no "Swap axes".
  8. Kept rows: "Y axis title", "Show axis" and "Zero baseline" still apply as before (one case each; the existing undo labels).
- (6/a, browser `FormatBuilder.browser.test.tsx`; revenue line, Vertical axis)
  1. Initial state:
     - "Decimals" shows 0 and "Thousands separator" is checked (from `axis.format ',.0f'`).
     - Status text "In your data, 280 is shown as 280."
  2. Decimals 1 + Enter → "Set the vertical axis format to “,.1f”"; status "In your data, 280 is shown as 280.0."
  3. Uncheck "Thousands separator" → "Set the vertical axis format to “.1f”".
  4. Type "$" in "Axis prefix" and blur → "Set the vertical axis prefix to “$”"; `axis.labelPrefix` is "$"; status "…280 is shown as $280.0."
  5. Type "bn" in "Axis suffix" + Enter → "Set the vertical axis prefix to “$” and suffix to “bn”".
  6. Custom format:
     - Press "Write a custom format": textbox "Number format" holds ".1f" and "Decimals" disappears.
     - Type ".1%%" + Enter → field error "“.1%%” is not a number format, such as ,.1f." and the document is unchanged.
     - Type "~s" + Enter → "Set the vertical axis format to “~s”"; custom mode stays.
     - Clear it + Enter → "Use automatic formatting on the vertical axis"; builder rows return, with the "Decimals" placeholder equal to `decimalsIn` of the revenue values ("0").
  7. Near miss: a bar sample ("A clear comparison", `axis.format '.2~s'`) opens directly in custom mode showing ".2~s".
- (6/a, browser `RefineLength.browser.test.tsx`)
  - `renderStudio({ project: refineProject(type), viewport: {width:1280,height:900} })` for every gallery type except table, plus the default sample.
  - Expand every Section in the Refine tabpanel.
  - `tabpanel.scrollHeight <= 1800`, the RFC 06 metric "two screens at 900px".
- (6/a, browser `publish.browser.test.tsx` new case)
  - Revenue line: set Vertical axis "Range maximum" to 500, then go to Publish.
  - Check row text "3 points fall outside the Y axis." with context "Data · At 768 px"; the section meta reads "1 open".
  - Near miss: maximum 700 → no such row.

**Lane 6/a brief**
1. AxisSection layout:
   - `AxisSection.tsx:24-69`: read `operations` (passed by `RefineSections.tsx:19-27` today and ignored) and gate each new row on its op.
   - Row order: Title, Show axis, Range, Baseline, Ticks, Grid, format rows, Swap.
   - Keep the Title, Show axis and Zero baseline controls and names unchanged.
2. Section meta: `meta={axisSummary(chart, axis, state.drawnTicks[axis], invalid)}`, where `invalid` is lifted from `AxisRangeField` via `onInvalid`.
3. `AxisRangeField.tsx` (quantitative axes listing `axis.setRange`):
   - Field "Range" holds two NumberFields, "Range minimum" and "Range maximum", with a "to" span between them (Main).
   - Each NumberField's `value` is the authored `domainMin`/`domainMax` or null; `placeholder` is `String(ticks.first)`/`String(ticks.last)` when drawn ticks exist; `unit` is `axis.labelSuffix` when set.
   - Commit uses `applyInDialog({name:'axis.setRange', input:{axis, min, max}})`, where the other end is the current draft.
   - Failure:
     - Keep both drafts in `useState<{project, min, max, message}>`, cleared when `project` changes; same pattern as `LabelsSection.tsx:151-156`.
     - Mark only "Range minimum" `isInvalid`.
     - Render `<Notice tone="warning" title="Range not applied">` (RefineVariants-2) with body `${message} The chart keeps its automatic range until this is fixed.`, `role="alert"`.
     - Call `onInvalid(true)`.
   - No help line: E1 is in 9.4.0, so one end may be empty.
4. Ticks: Field "Ticks" with NumberField "Number of ticks":
   - min 2, max 20, step 1.
   - placeholder `String(ticks.count)`; value `axis.tickCount ?? null`.
   - Applies `axis.setTickCount`; clearing sends null.
   - Quantitative only.
5. Grid: Field "Grid", `Segmented label="Grid"` with options Automatic/On/Off → `auto|on|off`.
   - Value: `grid === undefined ? 'auto' : grid ? 'on' : 'off'`. Add `GRID_OPTIONS` to `chart-options.ts`.
   - Shown on every axis whose section lists `axis.setGrid`.
6. `FormatBuilder.tsx` (quantitative axes):
   - Parse `numberFormatOf`/`parseNumberFormat` of `axis.format ?? channel.format ?? ''`.
   - Builder mode applies when the result is not `{custom}`, or when the format is `''`.
   - Builder rows:
     - "Decimals": NumberField "Decimals", min 0, max 6; placeholder `String(decimalsIn(field values from encodingRows))`; clearing applies `axis.setFormat {format:''}`.
     - Checkbox "Thousands separator": automatic counts as checked. Toggling from automatic writes `numberFormatOf({decimals: placeholder, thousands, percent:false})`.
     - The parsed `percent` flag is kept on every write; there is no percent control.
     - "Prefix" row: TextField "Axis prefix". "Suffix" row: TextField "Axis suffix". Each commits on blur or Enter (the `AffixInput` pattern) via `applyInDialog` `axis.setAffixes {axis, prefix, suffix}`; the error shows as the Field error.
     - Status `<p role="status">`: "In your data, {v} is shown as <code class="type-mono">{s}</code>." Here `v` is the first finite field value printed with `String(v)`, and `s = prefix + (resolveNumberFormatter(fmt, ctx) ?? defaultNumberFormatter(ctx))(v) + suffix`, with `ctx = computeFieldFormatContext(...)` as in `LabelsSection.tsx:33-45`.
     - `<Button variant="text">` "Write a custom format".
   - Custom mode: Field "Number format" with TextField "Number format" (mono). Commit uses `applyInDialog axis.setFormat`; the op's message is the Field error. Committing `''` returns to builder mode.
7. `AxisDateFormat.tsx` (temporal axes):
   - Field "Date labels", Select "Date labels".
   - Options: `{value:'__auto__', label:'Automatic'}`, then `AXIS_DATE_FORMATS` = `%Y` 2024/YYYY, `’%y` ’24/’YY, `%b %Y` Jan 2024/MMM YYYY, `%B %Y` January 2024/MMMM YYYY, `%Y-%m` 2024-01/YYYY-MM (labels and metas from RefineVariants-1), then `{value:'__custom__', label:'Custom format'}`.
   - An unknown authored format selects Custom.
   - Custom shows Field and TextField "Date format", committing `axis.setFormat`; the error shows inline.
   - Automatic sends `format:''`.
8. Swap:
   - In the `axis === 'y'` section, when `axis.swap` is listed: `<Button>` "Swap axes", help `${name(x)} is across and ${name(y)} is up. Swapping exchanges X and Y in Columns.` (RefineVariants-4).
   - `name` = `axis.title`, else `channel.title`, else `field`.
9. `checks.ts`: implement `checkMessage` and the "Data" context per the test cases; parse the axis from `/encoding/(x|y)/`.
10. Rewrite the exact section names in the four listed test files to regex heads (`/^Vertical axis/`); change nothing else in them.
11. Add regressions in `axes-regressions.browser.test.tsx` for any bug found.
- Out of scope:
  - Log scale and tick interval (8/a, 8/c).
  - DateFormatSelect and NumberFormatSelect (shared).
  - Axis position.
  - Selection routing (phase 7).
  - Any `src/core/operations` change.
- Done when: `bun run test -- src/steps/visualize/refine/AxisSection src/steps/visualize/refine/FormatBuilder src/steps/visualize/refine/axis-summary src/steps/visualize/refine/RefineLength src/steps/visualize/refine/axes-regressions src/steps/publish src/core/number-format src/core/axis-ticks`, the four rewritten files pass, `bun run typecheck` and `bun run lint` pass, and the screenshots are taken. If RefineLength fails for a type, run `foreman defer` with the type and its height; do not loosen the bound.

**phase 6 conflicts**
- Single lane.
- `state.ts`, `selection.ts`, `useCanvasParts.ts` and `ChecksSection.tsx` are scaffold-only.
- Phase 7/c later owns `RefineSections.tsx`; 6/a does not touch it.


### Phase 7: placement tools, source link, hide on phones; click a chart part to open its Refine controls (OpenChart 9.5.0)

Demo: Annotate: press Range, drag across 2020 to 2021 on the chart, the note appears selected; set "On phones" to Hide; the source line links. Refine: click the y axis, the Vertical axis section opens.
Depends on: phase 6, phase 4
Scaffold: 409357a
Tag: ra-phase-7
Alt text for tables and maps: phase 4 adds `TableSpec.a11y` and `GeoMapSpec.a11y`, so lane 7/b also makes `text.setAltText` write `a11y.description` on tables and maps and deletes the refusal "Tables and maps describe themselves." (its test case is rewritten in the phase 7 scaffold).
Engine API: the names and behavior in phase 4's EB contracts are binding (`AnnotationPlacementTool` is an object `{ type, axis? }`; `onPlacementToolChange` fires only when the engine changes the tool, never for the host's own `setPlacementTool`, so the host updates its own state when it calls it; `ChromeText.href` works on any chrome text; `responsive: 'hide'`). Where the RFC 07 items below say otherwise, phase 4 wins.

Decisions (settled 2026-11-30, user): select mode on Chart type, Refine and Layout (pinning values happens on Publish; hover tooltips everywhere); on donuts all three placement tools are disabled with "Notes need an axis to anchor to, and a donut has none." and "Add with values" stays. Settled by the orchestrator on the drafts' recommendations: a series click with no color field selects nothing; a note click on a Refine-side tab switches to Annotate; chrome clicks route nowhere; alt-text help "Screen readers read this before the table." / "…before the map."; head mark per Selected.png (meta hidden, "Clear the selection"), row mark per RefineHighlight; only a new part re-reveals a collapsed section; coarse pointers read "Tap…" and "Press X again to turn it off."; source links http/https only. Phase 6 and phase 7 lanes run at the same time (disjoint files); both scaffolds land first, phase 6's then phase 7's.

#### Lanes

The phase 7 scaffold (the orchestrator, one commit) owns: `package.json`, `bun.lock`, `src/editor/canvas/Preview.tsx`, `src/editor/canvas/preview-contract.ts`, `src/editor/canvas/preview-contract.browser.test.tsx`, `src/editor/Canvas.tsx`, `src/editor/state/{state.ts,selection.ts,canvasReducers.ts,selectors.ts,selectors.test.ts}`, `src/core/operations/index` registry file, `src/core/operations/alt-text.ts` (moved code only), `src/core/operations/source-link.ts` (stub), `src/ui/ToolButtons.tsx` (stub + export), `src/ui/Section.tsx`, `src/ui/index.ts`, `src/steps/visualize/refine/refine-mark.ts` (new), the marking hooks in `ColorsSection.tsx` and `HighlightRows.tsx`, `src/steps/publish/PublishStep.tsx` (import path only), `src/steps/visualize/annotate/text-summary.ts` (import path only), `src/editor/canvas.browser.test.tsx`, `src/editor/canvas-annotate.browser.test.tsx`, `src/editor/canvas-regressions.browser.test.tsx`, `src/steps/visualize/refine/sorting-regressions.browser.test.tsx`, `annotation-placement.test.ts` (hide case).

| Lane | Size | Model | Owns files | Status | Branch |
| --- | --- | --- | --- | --- | --- |
| a | M | gpt-6.1-sol | `src/core/edit.ts`, `src/core/edit.test.ts`, `src/core/operations/annotate.ts`, `src/core/operations/annotate.test.ts`, `src/ui/ToolButtons.tsx` (body), `src/ui/ToolButtons.browser.test.tsx`, `src/steps/visualize/annotate/AnnotationsSection.tsx`, `AnnotationsSection.browser.test.tsx`, `PlacementTools.tsx` (new), `annotations.ts`, `annotations.test.ts`, `placement-regressions.browser.test.tsx` (new) | merged |  |
| b | S | gpt-6.1-terra | `src/core/operations/alt-text.ts` (behavior), `alt-text.test.ts`, `src/core/operations/annotation-update.ts`, `annotation-update.test.ts`, `src/core/operations/source-link.ts` (body), `source-link.test.ts`, `src/steps/visualize/annotate/AnnotationSettings.tsx`, `TextSection.tsx`, their browser tests, `source-link-regressions.browser.test.tsx` (new) | merged |  |
| c | M | gpt-6.1-sol | `src/core/chart-ref.ts`, `src/core/chart-ref.test.ts`, `src/editor/canvas/selection-route.ts`, `selection-route.test.ts`, `src/editor/canvas/useCanvasParts.ts`, `src/steps/visualize/refine/refine-target.ts` (new), `refine-target.test.ts`, `RefineSections.tsx`, `select-regressions.browser.test.tsx` (new) | merged |  |

Lanes keep away from phase 6's files: `AxisSection.tsx`, `FormatBuilder.tsx`, `DateFormatSelect.tsx`, `NumberFormatSelect.tsx`, `number-formats.ts`, `chart-options.ts`, `ui/NumberField.tsx`, `publish/checks.ts`. 7/c marks the axis section through the Section context, so it never edits AxisSection.tsx.

#### 1. Scaffold for phase 7 (RFC 07 and RFC 06 parts merged)

Do the steps in this order. Run `bun run check` after each numbered step.

##### S1. OpenChart 9.5.0 bump and migration
1. In `package.json`, set `@opendata-ai/openchart-core`, `-engine` and `-vanilla` to `9.5.0`. Run a real `bun install` in the landing worktree and commit `bun.lock`.
2. Categorical y now draws `domain[0]` at the top. Ticks keep domain order with ascending pixel position. Nothing in `src` compensated, so no code changes. Add these cases to `src/steps/visualize/refine/sorting-regressions.browser.test.tsx` (deferred from the phase 5 log):
   - "Value sort draws the largest bar at the top": bar sample, Sorting set to Value. Of the ten bar rects, India's has the smallest `y`.
   - "The first listed bar is drawn on top": after the keyboard reorder moves Bangladesh first, Bangladesh's rect has the smallest `y`.
   - Near miss in the same file: before the reorder, Bangladesh's rect does not have the smallest `y`.
3. In `annotation-placement.test.ts`, add the case deferred from phase 5: a note with `responsive: 'hide'` drawn below 400px is not in `layout.unplacedAnnotations`, and `unplacedAnnotationIds` returns `[]` for it. Near miss: the same note with `responsive: true` at the same width keeps its place and is not reported either. The `false` note that phase 5 already covers stays.
4. Run the full `core` and `app` vitest projects. Fix any test that assumed bottom-first categorical order by comparing tick order, never pixel constants.

##### S2. Interaction policy (selectors)
In `src/editor/state/selectors.ts`:
- Replace `isCanvasEditing` (179-185) with:
  ```ts
  /** How the canvas chart responds to the pointer on this route. @throws Never. */
  export function canvasInteraction(route: EditorRoute, previewSpec: SupportedSpec, spec: SupportedSpec): 'read' | 'select' | 'edit'
  ```
  Rules:
  - Return `'read'` when `previewSpec !== spec` (a year-filtered preview), when the spec is a table or map, or when the step is not visualize.
  - Return `'edit'` on visualize/annotate.
  - Return `'select'` on visualize/chart-type, refine and layout.
- Change `deskHint(route)` (188-192):
  - annotate: "Double-click text to edit. Drag notes to move them." (unchanged)
  - other visualize tabs: "Click any part of the chart to change it."
  - everywhere else: "Inspect values below. Open Annotate to edit text and notes on the chart."
- Update `selectors.test.ts` (around :351). Cover each of the three hints, and cover `canvasInteraction` for chart-type, refine, layout, annotate and publish, for a filtered preview on refine (read), and for a table on refine (read).

##### S3. Preview: switch modes in place, placement tool plumbing
`src/editor/canvas/preview-contract.ts`:
- `PreviewProps`: replace `editing?: boolean` with `interaction?: 'read' | 'select' | 'edit'` (default `'read'`). Add `onPlacementToolChange?: (tool: AnnotationPlacementTool | null) => void`.
- `PreviewHandle`: add `setPlacementTool(tool: AnnotationPlacementTool | null): void`, documented as "No-op unless the chart is in edit mode."

`src/editor/canvas/Preview.tsx`:
- Remove `editing` from the mount effect deps (line 204).
- Mount with `interaction` and always pass `onSelect`, `onDeselect`, `selectedElement`, `onPlacementToolChange` and `onEdit`. The engine ignores `onEdit` outside edit, so the `edit` closure is always safe. Read every callback through `latest`.
- Create the reader only when the mounted interaction is `'read'`.
- Add an effect on `[interaction]`:
  - When the instance is a chart and `getInteraction() !== interaction`:
    - If the new mode is not read, destroy the reader and set it to null first.
    - Call `setInteraction(interaction)`.
    - If the new mode is read, create the reader with `mountedSpec.current`.
  - Leaving edit makes the engine fire `onPlacementToolChange(null)` itself (`mount.ts:732-735`). Do not dispatch it a second time.
- `select()` returns early when `interaction === 'read'`, instead of `!editing`.
- `setPlacementTool(tool)` calls `(instance as ChartInstance).setPlacementTool(tool)` only for charts. Add `interaction` to the handle deps.
- Update the comment at line 119. It now applies only to tables.

Update `preview-contract.browser.test.tsx` to use the `interaction` prop. Add these cases:
- "Switching from edit to read keeps the same SVG node and observation pins work again": `interaction='edit'` → `'read'`. The `svg` element is identical, then click a bar and the pinned details appear.
- "Select mode reports a clicked axis": with `interaction='select'`, clicking the x-axis calls `onSelect` with `{type:'axis', axis:'x'}`. Near miss: with `'read'`, it is not called.

File size: Preview.tsx is already 260 lines. Move the mode-switch effect and the reader lifecycle into a new `src/editor/canvas/useChartInteraction.ts` (scaffold-owned) so Preview stays near 250.

##### S4. Canvas
`src/editor/Canvas.tsx`:
- `Paper`: `interaction = useShownValue(canvasInteraction(route, previewSpec, spec), isHidden)`. Pass it as `interaction`.
- Pass `onPlacementToolChange={(tool) => dispatch({ type: 'placementToolChanged', tool })}`.
- Render `ObservationDetails` only when `interaction === 'read'`, which already covers tables and maps (they are always read).
- `EditHint` keeps using `deskHint(route)`.

##### S5. State
- `state.ts`: add `placementTool: AnnotationPlacementTool | null` (JSDoc "The note tool armed on the canvas, or null.") with initial `null`. Add the action `{ type: 'placementToolChanged'; tool: AnnotationPlacementTool | null }`. Set `placementTool: null` in `chartOpened` and `imported`. Also add the missing JSDoc on `selectedPart` and `unplaced` (111-112).
- `selection.ts`: add the reducer `placementToolChanged: (state, { tool }) => state.placementTool === tool ? state : { ...state, placementTool: tool }`.
- `canvasReducers.ts` `routeChanged`: set `placementTool: null` unless the route is visualize/annotate.
- Tests in `state.test.ts`:
  - The tool is stored.
  - It is cleared by routeChanged to refine.
  - It is kept by routeChanged to annotate (near miss).
  - It is cleared by chartOpened.

##### S6. Registry, moves and stubs
1. Create `src/core/operations/alt-text.ts`. Move `text.setAltText` (`annotate.ts:150-169`) and `altTextOf` (`annotate.ts:229-233`) into it unchanged, exporting `altTextOperations` and `altTextOf`. Register it next to the annotate operations. Update the importers:
   - `src/steps/visualize/annotate/TextSection.tsx`
   - `src/steps/visualize/annotate/text-summary.ts`
   - `src/steps/publish/PublishStep.tsx:2`
   Move the alt cases from `annotate.test.ts:135-159` to `alt-text.test.ts` unchanged.
2. Create `src/core/operations/source-link.ts` exporting `sourceLinkOperations = {}`, with JSDoc. Register it after `tooltipOperations`.
3. Create `src/ui/ToolButtons.tsx` and export it from `src/ui/index.ts`:
   ```ts
   export interface ToolButtonsProps<T extends string> { label: string; options: readonly { value: T; label: string; isDisabled?: boolean }[]; value: T | null; onChange(value: T | null): void }
   ```
   The stub body renders nothing. 7/a implements it with React Aria `ToggleButtonGroup` (`selectionMode="single"`, `disallowEmptySelection={false}`, `aria-label={label}`).
4. `src/ui/Section.tsx`: add `SectionMarkContext` (exported):
   ```ts
   export interface SectionMark { clearLabel: string; onClear(): void; revealKey: string }
   export const SectionMarkContext = createContext<SectionMark | null>(null)
   ```
   When a Section reads a non-null mark:
   - The head gets the panel fill and `shadow-[inset_0_-1px_0_var(--accent)]` (or the existing accent token).
   - The meta is hidden.
   - An icon button named `clearLabel` (X icon) is shown in the head, outside the trigger button.
   - The Disclosure becomes controlled: expanded is forced to true and the section scrolls into view (`scrollIntoView({block:'nearest'})`) whenever `revealKey` changes. It is not re-forced when `revealKey` stays the same.
   - Every Section wraps its children in `SectionMarkContext.Provider value={null}`, so the mark does not leak into nested Sections.
   - With no mark, Section behaves exactly as today.
   - Add `Section.browser.test.tsx` cases: marked, collapsed, then revealKey changes → expanded; clear button calls onClear; unmarked section has no clear button (near miss).
5. Create `src/steps/visualize/refine/refine-mark.ts` exporting `RefineRowMarkContext = createContext<string | null>(null)`, with JSDoc "The series whose color row the canvas selection marks."
   - In `ColorsSection.tsx`, the series `Field` (around lines 152-164) is wrapped in a `div` with `aria-current="true"` and the classes HighlightRows uses for a checked row (`border-l-2` accent, panel fill) when the context equals `name`.
   - Do the same for the row div in `HighlightRows.tsx`.
   - Neither file changes in any other way.
6. Rewrite the pin tests. Select mode drops the reader on Visualize, so pins are made on Publish.
   - `src/editor/canvas.browser.test.tsx:13-95`: pin on `#/publish`. The survival case becomes Publish→Data→Publish.
   - `src/editor/canvas-annotate.browser.test.tsx:46-68`: pin on Publish, then go to Annotate and back. Drop the "Switching views remounts the chart" comment.
   - `:69-85`: the hint case asserts "Click any part of the chart to change it." on Refine and the Inspect text on Publish.
   - `src/test/canvas-step.ts` helpers stay.
   - `canvas-regressions.browser.test.tsx`: keep the "same SVG node from Annotate to Data" case and add "same SVG node from Refine to Annotate", now that modes switch in place.

Scaffold done when: `bun run check`, the core project and the full app project are green, and the lanes can import every name above.

#### 2. Test cases

Use `renderStudio` in browser tests. Never mock `src/`. Query by role and name and assert full results. Near misses are marked (NM). No Playwright in this phase.

##### 7/a (node)
`edit.test.ts`:
- An append of `{type:'range', x1:'2008', x2:'2009', label:''}` from a canvas placement is accepted. The anchors go through `canvasAnchor`, so a temporal x stays the field's source string.
- An append of `{type:'refline', y: 5}` is accepted.
- An append of `{type:'range'}` with no anchors is refused with "A range needs a start and an end."
- (NM) An append of `{type:'range', x1:'2008'}` with only one end is refused with the same message.
- (NM) A text append with empty text is still refused with "Enter text to add a note on the canvas."
- An `annotationEdit` field write of `x1` on a range rewrites the anchor. `annotationEdit`'s rewrite (`edit.ts:112-114`) is extended from `x|y` to `x|y|x1|x2|y1|y2`.

`annotate.test.ts`:
- The `canvas.edit` append labels follow the Contracts row: range "Add the range" (unlabeled) or "Add the range “<label>”", refline "Add a line at <value>" (for example "Add a line at 2021-03-01").
- (NM) The text append label is unchanged.

`annotations.test.ts`, for `placementAxis(chart, type)`:
- A line chart with temporal x gives range → `'x'`.
- A horizontal bar with quantitative x gives `'x'`.
- (NM) A donut gives null.
- `placementWords(chart)` returns `'years'` only for temporal x and `'chart'` otherwise.

##### 7/a (browser) — `placement-regressions.browser.test.tsx`, `AnnotationsSection.browser.test.tsx`
- On Annotate for a line sample, the group "Add a note" has exactly the buttons Text, Range and Line, none pressed.
- Press Range:
  - Range is pressed.
  - The status reads "Drag across the years on the chart to place the range. Esc turns Range off."
  - The chart's `getPlacementTool()` is `{type:'range', axis:'x'}` (read through the chart container's data attribute or a drag that creates a note, whichever the engine exposes; prefer the drag).
- Drag across the plot: one new note, list row "Range", and the status falls back to the disarmed hint. The engine disarms after placement and onPlacementToolChange(null) unpresses Range.
- Press Range, then press Escape: Range is unpressed, the status is the disarmed hint, and the notes list is unchanged.
- Press Range, then go to Refine and back: Range is unpressed.
- Press Line, then click the plot: one refline note is added.
- (NM) Press Text, then click the plot: one text note. Then press Text twice: unpressed, and a click adds nothing.
- For a bar sample with categorical x: the status for Range reads "Drag across the chart to place the range. Esc turns Range off." (NM to "years").
- For a donut: all three buttons are disabled, with help "Notes need an axis to anchor to, and a donut has none." and "No notes yet." (See Open decision D5. If the board copy is kept, use the board's two sentences and leave Text enabled.)
- Coarse pointer (`matchMedia('(pointer: coarse)')` via the existing test helper): the Range status reads "Drag across the years on the chart to place the range. Press Range again to turn it off."
- `AnnotationsSection.browser.test.tsx:13-19`: the disarmed hint stays "Double-click the chart where the note goes.". Keep it.
- Undo after a range placement removes exactly that note.

##### 7/b (node)
`annotation-update.test.ts`:
- `phone:'hide'` writes `responsive:'hide'`, label "Hide the note “Peak” on phones".
- `phone:'show'` writes `responsive: false` (the engine's "always show"; `true` and undefined both adapt).
- `phone:'notes'` deletes `responsive`. Keep the current mapping at `annotation-update.ts:96-97`.
- (NM) `phone:'off'` is refused by readOneOf with the existing message.

`source-link.test.ts`, for `text.setSourceLink {href}`:
- `https://ex.org/a` with source name "BLS" writes `chrome.source = {text:'BLS', href:'https://ex.org/a'}`, label "Link the source to https://ex.org/a".
- A string source is upgraded to an object.
- `href:''` removes `href` and collapses back to the string. Label "Remove the source link".
- `mailto:a@b.c` is refused with "Enter a link that starts with http:// or https://."
- (NM) `javascript:alert(1)` gets the same refusal.
- (NM) `ex.org` gets the same refusal.
- With no source name: refused with "Add a source name first, then its link."

`alt-text.test.ts`:
- Charts behave as before.
- A table writes `a11y.description`, label "Set the alt text".
- A map writes `a11y.description`.
- An empty string deletes `description` and drops an empty `a11y`.
- The old refusal "Alt text applies to charts. Tables and maps describe themselves." is gone. Delete the case at old `annotate.test.ts:150-153`.
- `altTextOf` reads `a11y.description` for tables and maps.

##### 7/b (browser)
- AnnotationSettings: the select "On phones" offers exactly "Keep on the chart", "Move to the numbered list" and "Hide on phones". Picking "Hide on phones" writes and undoes as one step.
- (NM) The help under the select matches the chosen option. See copy in the 7/b brief.
- TextSection:
  - The textbox "Source link" sits after "Source name", with help "Readers can follow the source name to this page."
  - Type a link and blur: the publish preview's source text is a link with that `href`.
  - Type `ftp://x` and blur: role alert "Enter a link that starts with http:// or https://."
- TextSection on a table: the textbox "Alt text" is present with no placeholder. Typing writes, and Publish's automatic-alt check (`PublishStep.tsx:22`) is unaffected for tables.
- `source-link-regressions.browser.test.tsx`: after undoing the link, the source renders as plain text again (no `a` element).

##### 7/c (node)
`chart-ref.test.ts`:
- `refFromElement({type:'axis', axis:'x'})` → `{kind:'axis', axis:'x'}`.
- `y2` → null.
- `{type:'series', series:'Amazon'}` → `{kind:'series', name:'Amazon'}`.
- `{type:'series', series:null}` → null.
- `{type:'series', series:''}` → `{kind:'series', name:''}` (NM to null).
- `elementFromRef({kind:'axis', axis:'y'})` → `{type:'axis', axis:'y', path:'/encoding/y/axis'}`.
- `elementFromRef` for series `Amazon` → `{type:'series', series:'Amazon', path:'/encoding/color'}`.
- Round trip through both functions for axis, series, legend and annotation.

`selection-route.test.ts`:
- On refine: axis/series/legend → `{part, tab:'refine'}`.
- On chart-type: axis → `{part, tab:'refine'}`.
- On refine: annotation → `{part, tab:'annotate'}`.
- On annotate: annotation → `{part}`.
- On annotate: axis → `{part}` with no tab (NM).
- Chrome on any tab → null.
- On publish: anything → null.
- y2 → null.

`refine-target.test.ts`:
- Axis x on a line chart → `{section:'axes', axis:'x'}`.
- Series Amazon on a multi-series line → `{section:'colors', series:'Amazon'}`.
- A legend ref → `{section:'legend'}`.
- (NM) A series on a chart whose Colors section lists no rows (more than 20 series) → `{section:'colors', series:null}`, so the section is marked but no row is.
- A ref for a section not in this chart type's list → null.

##### 7/c (browser) — `select-regressions.browser.test.tsx`
- On Refine, click the x-axis:
  - The "Horizontal axis" section head shows the button "Clear the selection".
  - The other sections have none.
  - The desk hint is "Click any part of the chart to change it."
- Click "Clear the selection": the button is gone and the engine selection is cleared (no element carries the selection outline attribute).
- Click the Amazon line on a multi-series sample:
  - The "Colors" section is marked.
  - The row containing the "Amazon color" field has `aria-current="true"`.
  - The meta is hidden while marked.
  - (NM) the "Google color" row has no `aria-current`.
- Collapse Colors, click Amazon: Colors expands. Collapse it again and click Amazon again: it stays collapsed (no re-reveal on the same part).
- From Layout, click the y-axis: the route is `#/visualize/refine` and "Vertical axis" is marked.
- From Refine, click a note: the route is `#/visualize/annotate` and that note's row is selected.
- On Annotate, click the x-axis: the route stays annotate (NM).
- On Publish, clicking a bar pins an observation and the route is unchanged (read mode).
- Clicking a title selects nothing on Refine (chrome → null), and no section is marked.

#### 3. 7/a brief (corrected)

Goal: Text, Range and Line placement tools on Annotate, plus range and line appends from the canvas.

Steps:
1. `src/ui/ToolButtons.tsx`: implement the stub with React Aria `ToggleButtonGroup`/`ToggleButton` and the existing segment tokens (copy classes from `Segmented`). `onSelectionChange` maps an empty set to `null`. Add JSDoc. Add `ToolButtons.browser.test.tsx`:
   - One pressed at a time.
   - Pressing the pressed one clears it.
   - A disabled option cannot be pressed.
2. `annotations.ts`: add
   ```ts
   export function placementAxis(chart: ChartSpec, type: 'range' | 'refline'): 'x' | 'y' | null
   ```
   - It returns x when the x encoding is temporal or quantitative.
   - Otherwise it returns y when y is quantitative or temporal.
   - Otherwise it returns null.
   Also add `placementWords(chart): 'years' | 'chart'`. Keep `rangeLineReason` and adjust its text per step 3.
3. `PlacementTools.tsx` (new, at most about 90 lines):
   - Reads `state.placementTool` and gets `previewRef` from the editor context. Use the handle the Canvas registers; if none is exposed to steps, the scaffold must add `usePreviewHandle()`. Check `EditorProvider` first; `useCanvasEdit` already reaches the preview.
   - Renders `<ToolButtons label="Add a note" options=[Text, Range, Line]>`.
   - `onChange(v)` builds `v === 'text' ? {type:'text'} : {type:v, axis: placementAxis(chart, v)}` and calls `handle.setPlacementTool(tool)`. Then it dispatches `placementToolChanged`, because the engine does not echo host calls.
   - Status `<p role="status" className="type-caption text-muted">`:
     - text: "Click the chart where the note goes. Esc turns Text off."
     - range: "Drag across the {years|chart} on the chart to place the range. Esc turns Range off." For the 'chart' word, render "Drag across the chart to place the range." with no "on the chart".
     - refline: "Click the chart where the line goes. Esc turns Line off."
     - On a coarse pointer, "Click" becomes "Tap" and "Esc turns X off." becomes "Press X again to turn it off."
     - When disarmed, the existing hint from `AnnotationsSection.tsx:22-27`.
   - Arc charts (`markOf(chart)==='arc'`): every option is disabled and the help is "Notes need an axis to anchor to, and a donut has none." (D5).
   - Non-arc charts where `placementAxis` is null: Range and Line are disabled with the `rangeLineReason` help.
4. `AnnotationsSection.tsx`: replace the hint spans (22-27) with `<PlacementTools chart>`. Keep AddWithValues, AnnotationList and AnnotationSettings in order.
5. `edit.ts`:
   - `annotationEdit` append check (90-103): accept `type` text (existing string-text rule, same refusal), `range` and `refline`. Pass the six anchor keys `x,y,x1,x2,y1,y2` through `canvasAnchor` (75-87).
   - Field rewrite (112-114): extend to the same six keys.
   - `checkAnnotation` (168-182): for a range, at least one complete pair (`x1`+`x2` or `y1`+`y2`) is required, else return "A range needs a start and an end.". Keep `isAnchorPair` (177-178).
   - A refline needs `x` or `y`, else "A line needs a position on the chart."
   - `applyCanvasEdit` (188-199) is unchanged.
6. `annotate.ts` `canvasLabel` (107-128): the append branch gains range → "Add the range" (or "Add the range “<label>”") and refline → "Add a line at <value>", matching the Contracts row and `annotation.add`. `useCanvasEdit` already assigns ids and selects the new part, so do not change it.
7. Tests per section 2.

Do not touch: Preview, Canvas, state and the alt text.

#### 4. 7/b brief (corrected)

1. `annotation-update.ts`:
   - `AnnotationChanges.phone` (line 30) becomes `'show' | 'notes' | 'hide'`.
   - `readChanges` (41-43) adds 'hide'.
   - `applyChanges` (96-97): 'hide' sets `responsive: 'hide'`.
   - `updateLabel` (108-109): 'hide' gives "Hide the note “{name}” on phones".
   - Keep functions under 40 lines; split `phoneOf(annotation)` out if needed.
2. `AnnotationSettings.tsx` `NoteStyleFields` (60-87): replace the Checkbox and help (72-84) with `<Select label="On phones">`. The value is read from `responsive` (`'hide'` → hide, `false` → show, undefined or `true` → notes, matching the engine: `false` always shows, `true` is the adaptive default). Help per value:
   - show: "The note stays on the chart at every width."
   - notes: "A narrow chart can move the note to the numbered list below; below 400px one note stays on the chart."
   - hide: "Phones and other narrow screens leave this note out."
   Writes go through `applyInDialog({name:'annotation.update', ...})` as today.
3. `source-link.ts`: implement `text.setSourceLink` with input `{href: string}`.
   - Validate: trim, `new URL()` parses, protocol is `http:` or `https:`, and `isSafeLink` from core agrees. Otherwise refuse with "Enter a link that starts with http:// or https://."
   - Refuse "Add a source name first, then its link." when the source text is empty.
   - Write `{text, href}`. An empty href removes the link and collapses to the string.
   - Labels as in the tests.
4. `alt-text.ts`: tables and maps write and delete `a11y.description` (an empty `a11y` is deleted). Charts keep their current field. Remove the refusal (old 157-160). `altTextOf` reads the right field per kind.
5. `TextSection.tsx`:
   - Add the "Source link" text field after `source` in `TEXT_FIELDS` (11-33). Its help is "Readers can follow the source name to this page." It commits on blur through `text.setSourceLink` and shows the refusal as role alert. The value is read from `chrome.source.href`.
   - The Alt text field (64-84) renders for every kind. The generated placeholder and its help are charts only. For a table the help is "Screen readers read this before the table."; for a map, "Screen readers read this before the map." (D6).
6. Tests per section 2.

#### 5. 7/c brief (full)

Goal: clicking an axis, series or legend on the canvas in select mode marks the matching Refine section (and the color row), switching to Refine from other visualize tabs.

1. `chart-ref.ts`:
   - `refFromElement` (148-168): add `case 'axis'` (x and y map; y2 returns null; comment "Studio has no y2 axis section.") and `case 'series'` (a string maps to `{kind:'series', name}`, null returns null, D2).
   - `elementFromRef` (201-210): add axis `{type:'axis', axis, path:`/encoding/${axis}/axis`}` and series `{type:'series', series:name, path:'/encoding/color'}`.
   - Keep `ChartRef` unchanged: series uses `name`, and axis is `'x'|'y'` only.
2. `selection-route.ts`: extend `routeSelection(element, spec, route)` per the section 2 table. Keep `PartRoute`. The file stays small.
3. `useCanvasParts.ts`:
   - `onSelect` already dispatches `partSelected` and navigates on `tab`.
   - `selectedElement` now resolves axis and series through `elementFromRef`.
   - Add `clearPart()`: calls `previewRef.current?.select(null)` and dispatches `partDeselected` with the current part. Expose it through the hook's return value.
   - If steps cannot reach it, put it on the editor context in the same file's provider glue. It is only added if `EditorProvider` already exposes canvas helpers; otherwise expose `useClearPart()` from this file.
4. `refine-target.ts` (new): `refineTargetOf(ref: ChartRef | null, chart: ChartSpec, sections: readonly RefineSectionId[]): RefineTarget | null`, with
   ```ts
   type RefineTarget = { section: 'axes'; axis: 'x'|'y' } | { section: 'colors'; series: string | null } | { section: 'legend' }
   ```
   - `series` is null when the Colors section shows no per-series rows (more than 20 names, or no `colors.setSeriesColor`).
   - Return null when the section is not in `sections`.
5. `RefineSections.tsx`: keep the signature `RefineSections({chart})`.
   - Read `state.selectedPart`, compute the target, and build `mark = { clearLabel:'Clear the selection', onClear: clearPart, revealKey: formatRef(selectedPart) }`.
   - Wrap only the targeted section in `SectionMarkContext.Provider`. For axes, wrap the single AxisSection for that axis. The axes are rendered as two siblings (current `<div key><AxisSection axis="x"/><AxisSection axis="y"/></div>`), so wrap each individually.
   - Wrap Colors additionally in `RefineRowMarkContext.Provider value={target.series}`.
   - Do not edit AxisSection, ColorsSection, HighlightRows or LegendSection.
6. Tests per section 2. Use the scaffold's Section tests as the contract; do not re-test Section internals.

Copy: the clear button is "Clear the selection". While a section is marked its meta is hidden (D7, D8).

#### 6. Conflicts note
- Phase 6 runs concurrently. No phase 7 lane touches its files, and 7/c marks AxisSection only through `SectionMarkContext`. The scaffold touches `ui/Section.tsx`; phase 6's `FormatBuilder` and `AxisSection` render Section but do not edit it. Land the scaffold before phase 6 lands, or rebase phase 6 on it; the conflict risk is only an import line.
- Phase 8/c owns `ColorsSection.tsx` and `HighlightRows.tsx`, and phase 8 follows phase 6, so it can overlap phase 7. The scaffold's row-mark edits there are small (one wrapper div each). Phase 8/c must start from the phase 7 scaffold commit (D9).
- `selection-route.ts`: the plan contradicts itself (line 2010 gives it to RFC 06's phase 7 lane; line 2075 says "07 owns routing; 7/c reads it"). The code settles it: routing and tab switching both live in `routeSelection` plus `useCanvasParts.onSelect` via `PartRoute.tab`, so 7/c owns both files and 7/a touches neither.
- `annotate.ts` holds `text.setAltText` and `altTextOf`, which 7/b must change while 7/a owns the file. The scaffold moves them to `alt-text.ts`.
- `state.ts`, `selection.ts`, `canvasReducers.ts`, `selectors.ts`, `Preview.tsx`, `preview-contract.ts`, `Canvas.tsx` and the pin tests are scaffold-only. No lane edits them.
- `PublishStep.tsx` is touched only for the altTextOf import path; it is not in `publish/checks.ts`, so there is no phase 6 overlap.

#### 7. Decisions considered (settled in the Decisions paragraph above)
- D1 (U-A). Select mode turns off the observation reader on Visualize: on chart-type, refine and layout, clicking a bar selects instead of pinning, and "Inspect the evidence" disappears there. Engine tooltips still work without a reader.
  - Recommendation: accept this. Pins stay on Publish (and on Annotate? no: edit mode also has no reader), and the hint on Publish says so.
  - Alternative: keep read on chart-type and only select on refine and layout.
- D2. Clicking a series mark on a chart with no color field gives `series: null`. Recommendation: no selection (null ref), no route change.
- D3. Clicking a note on chart-type, refine or layout. Recommendation: switch to Annotate with the note selected.
- D4. Chrome clicks (title, source) in select mode. Recommendation: route to nothing for now; the text fields live on Annotate, so a later phase could route to the Text section.
- D5. The Text tool on donuts. 9.5.0 `placementAnnotation` needs both `xInvert` and `yInvert`, and arcs have neither, so a text note cannot be placed. The AnnotateVariants-3 board says "Text notes still work".
  - Recommendation: disable all three tools with "Notes need an axis to anchor to, and a donut has none." "Add with values" stays available.
  - Or ask OpenChart for arc placement and keep the board copy.
- D6. Alt-text help for tables and maps. Recommendation: "Screen readers read this before the table." / "…before the map."
- D7. The board shows two head treatments: Selected.png (inset 1px accent rule, meta hidden, X button) and RefineHighlight.png (row mark plus a head meta "Amazon selected"). Recommendation: use Selected.png for the head and RefineHighlight for the row. Hide the meta rather than rewriting it to "Amazon selected"; the marked row already says which series.
- D8. If D7 goes the other way, the Colors meta changes from "N highlighted" to "Amazon selected" while a series is selected. That would need ColorsSection to read the selection (phase 8 conflict). Recommendation: no.
- D9. Phase 8 sequencing: phase 8/c must branch from the phase 7 scaffold. Recommendation: gate phase 8 on the phase 7 scaffold commit, not on all of phase 7.
- D10. Re-clicking the same part re-reveals a section the user collapsed. Recommendation: no. Only a new part re-reveals (revealKey).
- D11. Touch copy. Recommendation: "Tap…" and "Press Range again to turn it off." on coarse pointers, because phones have no Esc.
- D12. Source link schemes. Engine `isSafeLink` allows mailto; the plan says http/https. Recommendation: http/https only.

#### 8. Places where the plan's phase 7 text was wrong against the code or 9.5.0
1. The `canvasLabel` ref `annotate.ts:99-120` is now `:107-128`. `annotationEdit` is `edit.ts:89-115`, with the append check at 90-103 and the anchor rewrite at 112-114. `checkAnnotation` is at 168-182.
2. The plan quotes the text-append refusal as "Enter text for the annotation."; the code says "Enter text to add a note on the canvas."
3. The plan assumes ranges without anchors are refused; `checkAnnotation` accepts a range with no anchors (it only checks pairs that are present).
4. `ChartRef` series is `{kind:'series', name}`, not `series`. The 7/c outline's "names to match the engine" would break `formatRef`, `parseRef`, `isChartRef` and `colors.setSeriesColor` (`ColorsSection.tsx:160`).
5. Engine `ElementRef` axis includes `'y2'` and series may be `null`; the outline maps them one-to-one. Studio's axis ref is only x and y.
6. `onPlacementToolChange` fires when the chart leaves edit (`mount.ts:732-735`) as well as on Escape and after a placement. It does not fire for the host's own `setPlacementTool`, so the host must dispatch its own change.
7. `text.setAltText` and `altTextOf` live in `annotate.ts`, which the lane table gives to 7/a, yet 7/b must change them. Also, `altTextOf` is imported by `PublishStep.tsx:2,22`, which the plan does not list.
8. `selection-route.ts` ownership: line 2010 and the line-2075 table row contradict each other. In code, tab switching already exists via `PartRoute.tab` in `useCanvasParts.onSelect`.
9. The plan says `src/editor/canvas/Canvas.tsx`; the file is `src/editor/Canvas.tsx`.
10. Preview does not switch modes. It recreates the chart when `editing` changes (`Preview.tsx:204`), and the reader exists only in read mode (174-177). A "select" mode was not planned at all. Engine `isEditing = selectable || isTextEditing` (`mount.ts:1066`) turns the observation reader off in select mode, which breaks the tests that pin on Refine (`canvas.browser.test.tsx:13-95`, `canvas-annotate.browser.test.tsx:46-68`). The plan does not mention this.
11. Text placement is impossible on arc charts in 9.5.0 (it needs `xInvert` and `yInvert`), contradicting the board and the plan's "Text notes still work".
12. Phase 8/c owns `ColorsSection.tsx` and `HighlightRows.tsx` and can overlap phase 7. The plan's 7/c needs to mark rows there and does not flag the conflict.
13. The "Show on phones" checkbox becomes a three-way select, so the plan's checkbox help copy ("On, the note stays…") no longer fits.
14. 9.5.0 draws categorical y `domain[0]` at the top. The phase 5 log's drawn-order cases were never added; they belong in this scaffold.
15. The `responsive:'hide'` unplaced case deferred from phase 5 is not in the plan's phase 7 scaffold. A 9.5.0 hidden note is not reported in `layout.unplacedAnnotations`.
16. There is no ToggleButtons primitive in `src/ui`. The plan's 7/a assumes the Add-a-note group can reuse `Segmented`, but that is a RadioGroup and cannot be empty, so a new `ToolButtons` is needed.
17. The plan's lane models included names other than gpt-6.1-sol and gpt-6.1-terra; the table above uses only those two.


### Phase 8: the RFC 06 Should list

Demo: Refine: log scale, tick interval, color by value, highlight color, line interpolation and points, labels on highlighted only, endpoint label affixes, low-contrast warning.
Depends on: phase 6
Scaffold: 409357a
Tag: ra-phase-8

Decisions (settled 2026-11-30): the user accepted the drafted copy for controls the boards do not draw (names, undo labels, refusals as written in the test cases); color by value on bar and column only, single-hue palettes; points are chart-level `mark.point` (per-series later); tick interval on number axes only (`TimeTickStep` deferred); highlight color control on bar types only; log scale on line and point only; contrast caption below 3:1. Phase 8 starts after phase 6 lands and branches from the phase 7 scaffold commit (8/c owns `ColorsSection.tsx`/`HighlightRows.tsx`, which that scaffold touches).

Phase 8 runs after phase 6 because 8/c edits `AxisSection.tsx`. It uses only 9.4.0 APIs; every field below exists in the 9.4.0 `index.d.ts`.

| Lane | Size | Model | Owns files | Status | Branch |
| --- | --- | --- | --- | --- | --- |
| a | M | gpt-6.1-sol | `src/core/operations/refine-axis-scale.ts`, `src/core/operations/refine-colors.ts`, `src/core/refine/axis-scale-controls.ts`, `src/core/refine/color-controls.ts`, `src/core/operations/should-core-regressions.test.ts` (new) | merged |  |
| b | M | gpt-6.1-sol | `src/core/operations/refine-marks.ts`, `src/core/operations/refine-legend-labels.ts`, `src/core/refine/mark-controls.ts`, `src/core/refine/legend-label-controls.ts`, `src/core/operations/should-marks-regressions.test.ts` (new) | merged |  |
| c | M | gpt-6.1-sol | `src/steps/visualize/refine/AxisScaleRows.tsx` (new), `src/steps/visualize/refine/AxisSection.tsx`, `src/steps/visualize/refine/HighlightRows.tsx`, `src/steps/visualize/refine/ValueColors.tsx` (new), `src/steps/visualize/refine/ColorsSection.tsx`, `src/steps/visualize/refine/ContrastNote.tsx` (new), `src/steps/visualize/refine/LinesSection.tsx`, `src/steps/visualize/refine/LabelsSection.tsx`, `src/steps/visualize/refine/should-regressions.browser.test.tsx` (new) | merged |  |

8/c runs after 6/a merges (both edit `AxisSection.tsx`) and after 8/a and 8/b, whose operations its controls apply.

**Corrected lane table**
- 8/a and 8/b: as in the plan, plus the scaffold-rewritten old cases listed below.
- 8/c adds new files:
  - `src/steps/visualize/refine/ContrastNote.tsx`.
  - `src/steps/visualize/refine/ValueColors.tsx`. `ColorsSection.tsx` is 208 lines.
  - `src/steps/visualize/refine/AxisScaleRows.tsx`, so AxisSection stays small.

**Scaffold for phase 8** (one commit)
1. `metadata.ts` (:9-62):
   - `AXES` += `'axis.setTickStep'`.
   - New `scaleAxes = {section:'axes', operations:[...AXES,'axis.setScaleType']}` for line (:205).
   - New `pointAxes = {..., [...AXES,'axis.swap','axis.setScaleType']}` for point (:280); dot keeps `swapAxes`.
   - `BAR_COLORS` += `'colors.setHighlightColor'`.
   - New `valueBarColors = [...BAR_COLORS,'colors.setByValue']` for bar (:105) and column (:135).
   - `lines` += `'lines.setInterpolation','lines.setPoints'`.
   - `endLabels` += `'labels.setEndpointAffixes'`.
   - New `highlightBarLabels = [...barLabels ops,'labels.setHighlightedOnly']` for bar and column.
2. Stub operations (registered; `run` throws `new Error('Not implemented')`), with parse fully implemented:
   - In `refine-axis-scale.ts`:
     - `axis.setScaleType {axis, type: readOneOf ['linear','log']}`.
     - `axis.setTickStep {axis, step: readNullable number}`; input error "“step” must be above 0." when ≤ 0.
   - In `refine-colors.ts`:
     - `colors.setByValue {scheme: readNullable oneOf Object.keys(SEQUENTIAL_PALETTES)}`.
     - `colors.setHighlightColor {color: hexColor}`.
   - In `refine-marks.ts`:
     - `lines.setInterpolation {curve: oneOf ['monotone','linear','step']}`.
     - `lines.setPoints {choice: oneOf ['none','all','endpoints']}`.
   - In `refine-legend-labels.ts`:
     - `labels.setHighlightedOnly {on: boolean}`.
     - `labels.setEndpointAffixes {prefix: string, suffix: string}`.
   - Final labels are written by the scaffold (see the tests).
3. Control stubs (`read` returns the default input shape, `touches` returns `[]`) in `axis-scale-controls.ts`, `color-controls.ts`, `mark-controls.ts` and `legend-label-controls.ts`.
4. `src/test/fixtures/refine-inputs.ts:13-39`, new cases:
   - `axis.setScaleType`: quantitative axes → `{axis, type:'linear'}`.
   - `axis.setTickStep`: quantitative axes → `{axis, step: 10}`.
   - `colors.setByValue` → `[{scheme:'blue'},{scheme:null}]`.
   - `colors.setHighlightColor` → `first === undefined ? [] : [{color:'#d9622b'}]`; the round trip highlights `first` before the call if the harness allows, otherwise `[]`.
   - `lines.setInterpolation` → `[{curve:'linear'}]`.
   - `lines.setPoints` → `[{choice:'all'}]`.
   - `labels.setHighlightedOnly` → `[{on:false}]`.
   - `labels.setEndpointAffixes` → `[{prefix:'$', suffix:'bn'}]`.
5. Rewrite old cases now contradicted by E2 or the plan:
   - `refine-colors.test.ts:49-56` becomes "keeps highlight when applying a palette": result `{field:'company', type:'nominal', scale:{scheme:'blue'}, highlight:['Acme']}`, label "Use the Blues palette".
   - `refine-colors.test.ts:100-115` becomes "highlights and keeps palette overrides": the scale keeps `range` and `scheme`.
   - `refine-labels.test.ts:82-88`: the pie prefix refusal is removed.
6. Failing tests written: `src/core/operations/should-core.test.ts`, `should-marks.test.ts`, `src/steps/visualize/refine/ShouldControls.browser.test.tsx`.

**phase 8 test cases**

- (8/a, `should-core.test.ts`; `authored`/`expectRefineEdit`)
  - `axis.setScaleType`:
    - Line y `{type:'log'}` → `y.scale = {type:'log'}`, label "Use a log scale on the vertical axis".
    - `{type:'linear'}` on that result deletes `type` and the empty scale; label "Use a linear scale on the vertical axis".
    - With rows where 3 revenue values are 0 or negative, it is refused: "Log scale needs values above zero. 3 values are zero or below."
    - With authored `domainMin: 0` it is refused: "Log scale needs a minimum above zero. Clear the range minimum first."
    - On a temporal x it is refused: "Log scale applies to number axes."
    - Near miss: 1 non-positive value → "… 1 value is zero or below."
  - Interaction with `axis.setRange`: on a log axis, `{min: 0}` is refused with "A log scale needs a minimum above zero."
  - `axis.setTickStep`:
    - `{axis:'y', step:100}` → `axis.tickStep = 100` and deletes `tickCount`; label "Show a tick every 100 on the vertical axis".
    - `null` → deletes it; label "Use automatic tick spacing on the vertical axis".
    - `axis.setTickCount` now deletes `tickStep`.
    - Temporal axis → refused "Tick intervals apply to number axes."
    - Hidden axis → refused "Show the vertical axis first."
  - `colors.setByValue`:
    - On bar `{scheme:'blue'}` → `encoding.color = {field:<value field>, type:'quantitative', scale:{scheme:'blue'}}`; mark `fill` removed; highlight gone; label "Color the bars by value with the Blues palette" ("columns" on column).
    - `{scheme:null}` → `encoding.color` deleted; label "Stop coloring by value".
    - `'redBlue'` → input error naming the allowed list.
    - `colorModeOf` → `'value'`.
    - It compiles (`compileChart`).
  - `colors.setHighlightColor`:
    - On bar highlighted "India", `{color:'#d9622b'}` keeps `highlight:['India']` and sets "India" to `#d9622b` in the frozen `scale.domain`/`scale.range`; the other entries are the colors rendered without highlight. Label "Set the highlight color to #d9622b".
    - With no highlight it is refused: "Turn on highlight first."
  - `colors.setSeriesColor` under a line highlight on Acme keeps `highlight:['Acme']` and freezes non-gray colors.
  - `colors.setHighlight` keeps `scale.range` and `scheme`.
  - E2 compile check: a highlighted Acme with range color `#123456` renders Acme `#123456`, and the others render `resolveTheme().colors.muted`.
- (8/b, `should-marks.test.ts`)
  - `lines.setInterpolation`:
    - `{curve:'linear'}` → `mark: {type:'line', interpolate:'linear'}`, label "Draw straight lines".
    - `'step'` → "Draw stepped lines".
    - `'monotone'` deletes `interpolate`, label "Draw smooth lines".
  - `lines.setPoints`:
    - `'all'` → `mark.point = true`, label "Show points on the lines".
    - `'endpoints'` → `'endpoints'`, label "Show points at the line ends".
    - `'none'` deletes `point` and every `seriesStyles[*].showPoints`, label "Hide points on the lines".
  - `labels.setHighlightedOnly`:
    - On bar with highlight and labels shown: `{on:true}` → `labels.highlightedOnly = true`, label "Label only highlighted bars"; `false` deletes it, label "Label every bar".
    - Labels off → refused "Show value labels first."
    - No highlight → refused "Turn on highlight first."
  - `labels.setEndpointAffixes`:
    - On revenue line `{prefix:'$', suffix:'bn'}` → `endpointLabels = {format:'$,.0f', prefix:'$', suffix:'bn'}`, label "Set the endpoint label prefix to “$” and suffix to “bn”".
    - Both empty delete both, label "Clear the endpoint label prefix and suffix".
    - `endpointLabels: false` → refused "Show endpoint labels first."
    - `endpointLabels: true` → `{show: true, prefix…}`.
  - Pie `labels.setFormat {prefix:'$'}` is accepted: `labels.prefix = '$'`, with the existing label.
- (8/c, `ShouldControls.browser.test.tsx`)
  1. Revenue line, Vertical axis:
     - Checkbox "Log scale" → Undo "Use a log scale on the vertical axis".
     - NumberField "Tick interval" 100 + Enter → "Show a tick every 100 on the vertical axis", and "Number of ticks" becomes empty.
  2. Colors:
     - Choose Color mode Highlight, then edit ColorField "Amazon color" to `#d9622b` → Undo "Set the Amazon series color to #d9622b"; checkbox "Highlight Amazon" stays checked.
     - Apple is still img "Apple is muted".
  3. Bar sample ("A clear comparison"):
     - Choose Color by Highlight, then "Highlighted bar" India.
     - ColorField "Highlight color" `#d9622b` → "Set the highlight color to #d9622b".
     - Static "Theme highlight" text is absent.
     - Choose Color by Value → "Color the bars by value with the Blues palette"; PalettePicker "Value palette" shows Blues; the Colors head reads "Colors By value, Blues palette".
  4. Contrast:
     - Set "Amazon color" to `#f5f5f5` (Series mode) → caption "Low contrast, 1.2:1 on the background." under it (ratio computed with `contrastRatio`; the test asserts the exact string the formula gives at one decimal).
     - Near miss: `#0f766e` shows no caption.
  5. Lines:
     - Segmented "Line shape" → "Straight" → "Draw straight lines".
     - Segmented "Points" → "Ends" → "Show points at the line ends".
  6. Labels:
     - Line: "Endpoint prefix" "$" → the endpoint label prefix undo.
     - Pie (`refineProject('pie')`, Show values on): "Prefix" "$" → "Set the label prefix to “$”" (the existing `labelFormatLabel` text).
     - Bar with highlight: checkbox "Label highlighted bars only" → "Label only highlighted bars".

**Lane 8/a brief**
1. `refine-axis-scale.ts`:
   - Implement `withScaleType`:
     - Quantitative only: "Log scale applies to number axes."
     - Count values ≤ 0 or non-finite-positive over `encodingRows(chart)` for the field. If any: "Log scale needs values above zero. N value(s) is/are zero or below." (RFC).
     - Authored `domainMin <= 0` is refused with the new copy above.
   - Linear deletes `scale.type` and an empty scale (reuse the empty-scale rule from `withAxisRange` :26-38).
   - `withAxisRange` refuses `min <= 0` when `scale.type === 'log'`.
   - `withTickStep` deletes `tickCount`; `withTickCount` (:54-58) deletes `tickStep`.
2. `axis-scale-controls.ts`:
   - Reads: `{axis, type: scale.type === 'log' ? 'log':'linear'}` and `{axis, step: typeof tickStep === 'number' ? tickStep : null}`.
   - Touches: `/encoding/${axis}/scale/type`, and for both tick ops both `/axis/tickCount` and `/axis/tickStep`.
3. `refine-colors.ts`:
   - Remove the range and scheme deletion in `withHighlight` (:117-122).
   - Remove the highlight deletion in `withPalette` (:56) and the label suffix (:163).
   - `setSeriesColor` run (:146-149): strip `highlight`, call `withSeriesColor`, then restore `highlight`.
   - `withByValue`: value field = the quantitative axis field; delete mark fill, stroke and color; refuse "This chart has no value axis." if there is none.
   - `withHighlightColor`: refuse "Turn on highlight first."; for each highlighted value, apply `withSeriesColor` on the unhighlighted chart, then restore highlight.
4. `color-controls.ts`:
   - `colorModeOf` returns `'value'` when `color.type === 'quantitative'`.
   - Controls for `setByValue` read `{scheme: color.scale?.scheme ?? null}` when in value mode, touches `/encoding/color`.
   - `setHighlightColor` reads the rendered color of `highlightOf[0]` via `seriesColors`, touches `/encoding/color/scale`.
- Out of scope: UI; marks and labels ops (8/b); time tick intervals (`TimeTickStep`).
- Done when: `bun run test -- src/core/operations/should-core src/core/operations/refine-colors src/core/operations/refine-axis-scale src/core/refine src/core/operations/should-core-regressions` and the gallery round trip (`src/core/chart-types`) pass, and `bun run typecheck` passes.

**Lane 8/b brief**
1. `refine-marks.ts`:
   - `lines.setInterpolation`: normalize `chart.mark` to an object, then set or delete `interpolate`.
   - `lines.setPoints`: set or delete `mark.point`; for `'none'`, also delete `showPoints` from each `seriesStyles` entry and drop entries left empty.
   - Both are line-only via `requireRefineOperation`.
2. `mark-controls.ts`:
   - Reads `{curve: interpolate ∈ {linear, step} ? it : 'monotone'}` and `{choice: point === true ? 'all' : point === 'endpoints' ? 'endpoints' : 'none'}`.
   - Touches `/mark/interpolate`, `/mark/point` and `/seriesStyles`.
3. `refine-legend-labels.ts`:
   - Delete the arc refusal (:98-102).
   - Add `labels.setHighlightedOnly`; the highlight check reads `highlightOf` from color-controls.
   - Add `labels.setEndpointAffixes`, normalizing a boolean `endpointLabels` to `{show}`.
4. `legend-label-controls.ts`: add reads and touches (`/labels/highlightedOnly`, `/endpointLabels/prefix`, `/endpointLabels/suffix`).
- Out of scope: per-series point toggles (`SeriesStyle.showPoints` on one series); area interpolation; UI.
- Done when: `bun run test -- src/core/operations/should-marks src/core/operations/refine-marks src/core/operations/refine-labels src/core/operations/refine-legend-labels src/core/operations/should-marks-regressions src/core/refine` and the gallery round trip pass, and `bun run typecheck` passes.

**Lane 8/c brief**
1. `AxisScaleRows.tsx`, rendered by `AxisSection` after Grid:
   - Checkbox "Log scale" when `axis.setScaleType` is listed and the axis is quantitative.
   - NumberField "Tick interval": min 0 exclusive, step any, value `tickStep` or null.
   - Errors use the `applyInDialog` field-error pattern.
2. `HighlightRows.tsx`:
   - `HighlightRows` (:43-55): a checked row renders `ColorField label="${name} color"` applying `colors.setSeriesColor`; an unchecked row keeps the muted img.
   - `BarHighlight` (:89-101): replace the static row and its help with Field "Highlight color", using `ColorField label="Highlight color"` → `colors.setHighlightColor`.
   - `ColorModeControls` (:126-137): when `colors.setByValue` is listed, the "Color by" options are Bars, Value, Highlight. Value applies `colors.setByValue {scheme:'blue'}`; leaving Value applies `{scheme:null}` before any highlight call.
3. `ValueColors.tsx`: Field "Value palette" with a PalettePicker over the single-hue PALETTES (blue, green, orange, purple, teal) → `colors.setByValue`.
4. `ColorsSection.tsx`:
   - `colorSummary` handles `'value'` → `By value, ${paletteName(scheme)} palette`.
   - Render `ValueColors` in value mode.
5. `ContrastNote.tsx`: `ContrastNote({color, background})` renders `<p class="type-caption">` containing `<span class="text-warning">Low contrast</span>, {ratio.toFixed(1)}:1 on the background.` when `contrastRatio(color, background) < 3` (RefineVariants-7). `background = resolveTheme(chart.theme).colors.background`. Use it under every ColorField in the Colors section.
6. `LinesSection.tsx`:
   - Field "Shape", Segmented "Line shape": Smooth, Straight, Steps → monotone, linear, step.
   - Field "Points", Segmented "Points": None, All, Ends.
7. `LabelsSection.tsx`:
   - The arc branch (:120-131) also renders `LabelAffixes`.
   - The line/area branch (:80-95) adds a "Around values" pair "Endpoint prefix"/"Endpoint suffix" → `labels.setEndpointAffixes` when listed and endpoints are not off.
   - Bar labels add Checkbox "Label highlighted bars only" when listed, highlight is on and labels are shown.
- Out of scope: core ops; the selection routing; per-series points.
- Done when: `bun run test -- src/steps/visualize/refine` and `bun run typecheck` pass; screenshots against RefineVariants-7.png and RefineHighlight.png.

**phase 8 conflicts**
- 8/a and 8/b own disjoint op and control files. `highlightOf` (color-controls, 8/a) is only read by 8/b.
- 8/c owns the UI files listed plus its three new files.
- `metadata.ts`, `refine-inputs.ts`, the registry and the rewritten old tests are scaffold-only.
- `series-style.ts` is read-only for everyone.
- If phase 7 has landed, `RefineSections.tsx` belongs to 7/c; phase 8 does not touch it.


### Phase 9: live typing in the rail; Replay plays the entrance in every mode (release 9.6.0)

Demo: Annotate: click into Title and type "Revenue growth"; the chart title changes on every key without the chart re-animating; Tab out, press Undo once and the old title returns whole. Select a note, press Replay: the chart plays its entrance and the note stays selected.
Depends on: phase 7, phase 8

Decisions (settled 2026-11-30, from the user's request): free-text fields in the rail update the chart as the author types; one focus-to-blur edit stays one undo step; typing never replays the entrance; the Replay button replays it on demand, including on Annotate (edit mode), where the engine skips entrances today (`openchart/packages/vanilla/src/mount.ts:340-347`). Fields that validate partial input (anchors, numbers, formats, feature identifier) and alt text keep committing on blur. The data grid is out of scope.

Why these choices. Committing every keystroke with grouped undo keeps the document the one source of truth: a separate draft spec for the preview would break `useCanvasParts` and the Annotate overlay, which compare `previewSpec === spec`. Updates already snap without an entrance (`mount.ts:157-163`), and typing changes none of Preview's remount dependencies, so 9/a only has to keep it that way and test it. Replay is a general engine call: any host with a "play again" button needs it, and remounting cannot replay in edit mode. It fits OpenChart on its own.

Lanes 9/a (OpenStudio) and 9/b (OpenChart) run in parallel. Release 9.6.0 after 9/b merges. 9/c runs after the release.

| Lane | Size | Model | Owns files | Status | Branch |
| --- | --- | --- | --- | --- | --- |
| a | M | gpt-6.1-sol | `src/core/history.ts`, `src/core/history.test.ts` (new), `src/editor/state/state.ts`, `src/editor/commands/run-operation.ts`, `src/editor/commands/commands.ts`, `src/editor/EditorProvider.tsx`, `src/steps/DraftTextField.tsx`, `src/steps/visualize/annotate/TextSection.tsx`, `src/steps/visualize/annotate/TooltipsSection.tsx`, `src/steps/visualize/annotate/AnnotationSettings.tsx`, `src/steps/visualize/refine/AxisSection.tsx`, `src/steps/visualize/refine/TableColumnSection.tsx`, `src/editor/live-typing.browser.test.tsx` (new) | merged |  |
| b | S | gpt-6.1-sol | OpenChart: `packages/vanilla/src/mount.ts`, `packages/vanilla/src/mount-types.ts`, `packages/vanilla/src/entrance-lifecycle.ts`, `packages/vanilla/src/__tests__/replay-entrance.test.ts` (new), `packages/vanilla/src/interactions/selection.ts`, its tests, the endpoint label renderer if the label needs a series attribute, `docs/reference/vanilla.md`, `CHANGELOG.md` | merged |  |
| c | S | gpt-6.1-sol | `package.json` (three OpenChart versions), `bun.lock`, `src/editor/canvas/Preview.tsx`, `src/editor/canvas/replay.browser.test.tsx` (new), `src/editor/canvas/preview-regressions.browser.test.tsx` (new), `src/steps/visualize/refine/select-regressions.browser.test.tsx` | merged |  |

**Lane 9/a brief**
1. `history.ts`:
   - `NamedHistory` gains `group?: string`: the open edit group the newest past entry belongs to.
   - `recordOperation(history, project, label, group?: string)`:
     - An identical project returns `history` unchanged, as today.
     - No `group`: as today; the result has no `group`.
     - `group` equal to `history.group` with a non-empty `past`: keep `past` except that the last entry's `label` becomes `label`; `present` becomes `project`; `future` is `[]`. If `project` equals that last entry's `project` (JSON equality, as the identical check), drop the entry and the group instead, so typing back to the original text leaves no step.
     - Any other `group`: push as today and set `group`.
   - `undoHistory` and `redoHistory` return no `group`.
   - New `closeGroup(history)`: `history` without `group`, or `history` itself when it has none.
2. `state.ts`:
   - `operationApplied` gains `group?: string`, passed to `recordOperation`.
   - New action `editGroupClosed`: `history: closeGroup(history)` with nothing else changed (no autosave arming, no `unsavedSince`).
3. `run-operation.ts`, `commands.ts`, `EditorProvider.tsx`:
   - `applyOperationResult(deps, call, group?)` passes `group` through `commit` to `operationApplied`.
   - `EditorApi.applyLive(call: TypedOperationCall, group: string): boolean`: applies through `applyOperationResult` and returns `ok`, showing no notice for a refusal or for the result's own notice.
   - `EditorApi.closeEditGroup(): void` dispatches `editGroupClosed`.
   - JSDoc with `@throws` on each.
4. `DraftTextField.tsx`:
   - New optional prop `operation?: (value: string) => TypedOperationCall`. With it, the field is live; without it, behavior is unchanged (blur commit through `onCommit`). `onCommit` becomes optional; exactly one of the two is given (type it as a union).
   - Live behavior:
     - Focus creates a group id (`crypto.randomUUID()`).
     - Each change sets the draft and schedules one `requestAnimationFrame` that calls `applyLive(operation(draft), group)` with the latest draft (at most one apply per frame).
     - Blur flushes a pending frame first. If the last live apply was refused, it runs the normal `apply(operation(draft))`, so the refusal shows as it does today and the draft keeps the typed text. Then it calls `closeEditGroup()`.
     - A live field must not remount on its own commits. The current `key={props.value}` remount resets the draft and drops focus. A live field adopts a new `value` into the draft only while it is not focused, using React's adjust-state-during-render pattern, not an effect.
     - Cancel a pending frame on unmount.
5. Callers switch to `operation`:
   - `TextSection`: every `TEXT_FIELDS` field, keeping the newline replacement inside the call builder. Alt text stays on `onCommit`.
   - `TooltipsSection`: the label field only; format stays.
   - `AnnotationSettings`: the Text/Label field only; the anchors stay.
   - `AxisSection`: the axis title.
   - `TableColumnSection`: Column heading.
   - `MapRefine` is unchanged.
6. Tests: `history.test.ts`, every rule in step 1, plus the undo and redo results having no group. `live-typing.browser.test.tsx`, through `renderStudio`:
   - Typing "Rev" into Title, without blurring, shows "Rev" as the chart's title; typing on to "Revenue growth" shows that. Start from the fixture's own title, so a stale title fails.
   - Tab out, press Undo once: the chart and the Title field show the original title. Redo shows "Revenue growth". The Undo tooltip before undoing names the final text ("Undo: set the title to “Revenue growth”", following `HistoryButtons`' format and the operation's real label).
   - Typing then deleting back to the original and tabbing out adds no undo step: the Undo label is what it was before focus.
   - Two separate focus/type/blur edits are two undo steps.
   - Wait for the entrance to end (no `.oc-animate` in the preview), then hold the preview's `svg` element. After each typed key the same `svg` is connected and no `.oc-animate` appears.
   - A note's Text cleared to empty while focused shows no notice and the chart keeps the last text. Tabbing out with it empty shows the existing refusal, and the field keeps the empty draft.
   - Near miss: typing "2020" into a note's "Anchored at" field does not move the note until blur.
   - The axis title and Column heading each get one live case.
- Out of scope: the data grid, `TextField`/`TextArea` in `src/ui`, alt text, Preview, any engine change.
- Done when: `bun run test -- src/core/history src/editor/live-typing src/steps/visualize/annotate src/steps/visualize/refine` and `bun run typecheck` pass, and the full `bun run test` has no new failures.

**Lane 9/b brief** (OpenChart, from main after 9.5.0)
1. `ChartInstance.replayEntrance(): void` in `mount-types.ts`, with JSDoc: "Plays the entrance animation again on the current chart, in any interaction mode. Keeps the selection, interaction mode and armed placement tool. Does nothing when the spec has no entrance (`animation: false` or none resolved) or is a playback spec. Under reduced motion it settles at once, as a first entrance does."
2. `mount.ts`:
   - Cancel any data-update transition and any in-progress entrance.
   - Mark the entrance owed: add `owe()` to `EntranceLifecycle` if `reset`/`claim` cannot express it.
   - Re-render once with the entrance allowed in edit mode for that render only. Thread it through `render()` beside `suppressEntrance`; don't flip `editing`.
   - A replay during a playing entrance restarts it once.
   - After `destroy()`, it does nothing.
3. Tests in `replay-entrance.test.ts`, following `entrance-lifecycle-mounts.test.ts` for setup:
   - A chart mounted with `interaction: 'edit'` and an entrance: after `replayEntrance()` the entrance is armed or playing (assert the same signal the existing mount tests use). `getInteraction()` is still `'edit'`, and a selected element is still selected.
   - Read mode: the same.
   - `animation: false`: no entrance, and no re-render (same SVG node).
   - Reduced motion: no animation classes, and it settles.
   - After `destroy()`: nothing happens and nothing throws.
   - Called twice during one entrance: one entrance plays.
4. Endpoint labels select their series. In select and edit modes, a click on a line or area endpoint label selects that series, so `onSelect` gets the same `series` ref a click on its line gives. This fits the library on its own: the label is the series' name drawn at its end. Today `buildElementRef` recognizes marks, axes, annotations, chrome and legend entries, but not endpoint labels. Test it in the same file or beside the existing selection tests: clicking a label selects its series, and clicking a muted series' label selects that series.
5. `docs/reference/vanilla.md`: document `replayEntrance`. Root `CHANGELOG.md`: `## [Unreleased]` Added. The orchestrator renames it to 9.6.0 at release. Run `bun run generate` if `check:generated` covers the instance API docs.
- Out of scope: table, map, graph and sankey instances (they have no edit mode, so a host remount already replays them). Framework wrappers expose the instance and need nothing.
- Done when: build, typecheck, lint, `check:generated` and `bun run test -- replay-entrance entrance-lifecycle` pass, plus the CI invariant Playwright projects.

**Lane 9/c brief** (after 9.6.0 is published)
1. Bump the three `@opendata-ai/openchart-*` dependencies to 9.6.0 and run a real `bun install`.
2. `Preview.tsx`:
   - A `replay` change on a chart instance calls `instance.replayEntrance()` instead of remounting.
   - Tables and maps keep remounting on `replay`.
   - Move `replay` out of the mount effect's dependencies for charts only. Keep the existing `biome-ignore` comment accurate, or drop it if the dependency list no longer needs it.
3. `replay.browser.test.tsx`, through `renderStudio`:
   - On Annotate with a note selected: wait for the entrance to end, then press Replay. `.oc-animate` appears in the preview (9.6.0 redraws the SVG on replay, so re-query it), the Preview did not remount (the same chart container element stays connected), and the note is still selected and outlined.
   - On Refine: the same, without a selection.
   - On a table chart: Replay still replays (`.oc-animate` appears).
   - Near miss: pressing nothing for a while after the entrance ends shows no `.oc-animate`.
4. In `select-regressions.browser.test.tsx`, add a case: clicking the "Amazon" endpoint label on Refine marks the Amazon color row, the same as clicking its line. Replace lane 7/c's `lineClick` helper (it measures the SVG path) with that label click, keeping every assertion.
5. Found at 7/a's landing: Preview does not apply `selectedElement` after mount, so a range placed with the Range tool is selected in the list with no canvas outline. Preview applies `selectedElement` whenever it changes and after a mount or replay. Regression in `preview-regressions.browser.test.tsx`: place a range, the canvas shows it selected; select another note in the list, the outline moves.
- Done when: `bun run test -- src/editor` and `bun run typecheck` pass and the full suite has no new failures.

**phase 9 conflicts**
- 9/a and 9/c own disjoint files. 9/b is in OpenChart.
- 9/a's callers were last edited by 6/a (`AxisSection`), 7/b (`AnnotationSettings`) and 8/c. Phase 9 starts after phase 8 is tagged, so it builds on their merged versions.


### Phase 10: remove the editor's phone layout

Demo: open the editor in a 900px-wide window: it shows the desk layout (top bar, canvas, inspector side by side) and scrolls sideways, with no bottom sheet. `bun run test:e2e` runs one Playwright project.
Depends on: phase 9

Decisions (settled 2026-11-30, by the user): the editor targets laptop screens and wider, and its phone support is removed. Phones stay in scope wherever the charts themselves render on them: the canvas's preview width presets (including the phone chart width), the "On phones" note setting, label thinning, table export at the Phone preview, and published pages and embeds. Defaults taken by the orchestrator, which the user can override:
- The desk layout applies at every width.
- Below 1024px the page keeps the desk layout and scrolls horizontally (`min-w-desk` on the shell, a new 1024px token).
- The `@media (pointer: coarse)` touch-target rule in `tokens.css` stays, because touchscreen laptops use it.

| Lane | Size | Model | Owns files | Status | Branch |
| --- | --- | --- | --- | --- | --- |
| a | M | gpt-6.1-sol | `src/editor/Shell.tsx`, `src/editor/PhoneSheet.tsx` (delete), `src/steps/visualize/PhoneSheet.browser.test.tsx` (delete), `src/editor/Canvas.tsx`, `src/editor/CanvasToolbar.tsx`, `src/editor/TopBar.tsx`, `src/editor/EditorNotice.tsx`, `src/steps/data/DataStep.tsx`, `src/styles/app.css`, `src/styles/tokens.css`, `DESIGN.md`, `docs/testing.md`, `playwright.config.ts`, `e2e/phone.spec.ts` (delete), `e2e/shell.spec.ts`, `e2e/data-grid.spec.ts`, `e2e/specimen.spec.ts`, `e2e/table-export.spec.ts`, `e2e/two-tabs.spec.ts`, `e2e/support/fixtures.ts`, and the phone cases in `src/editor/{TopBar,canvas-annotate,history,navigation,samples,table-pins}.browser.test.tsx`, `src/steps/data/{authoring,column-header,column-notices,filter-rows,grid,preview,recipe-list,stack-columns}.browser.test.tsx`, `src/steps/publish/publish.browser.test.tsx`, `src/steps/visualize/chart-type/ChartTypeTab.browser.test.tsx` | merged |  |

**Lane 10/a brief**
1. Layout:
   - `Shell.tsx` renders the inspector and Publish panel directly in the desk grid, without `PhoneSheet`. Delete `PhoneSheet.tsx` and its test.
   - Drop every `lg:` prefix that only switched between the phone and desk layouts, so the desk classes apply unprefixed (`Shell`, `Canvas`, `TopBar`, `EditorNotice`, `DataStep`). Delete the `max-lg:` and `lg:hidden` branches.
   - In `CanvasToolbar`, delete `PreviewOptions` and unwrap `DESKTOP_ONLY_CLASSES`.
   - In `Canvas`, show `deskHint(route)` where the desk layout shows it. If it was phone-only, keep the desk behavior as it is today and say which in the hand-off.
   - Add the `desk` min-width token (1024px) and put `min-w-desk` on the shell root.
2. CSS:
   - Delete `--sheet-handle-h` and `--spacing-sheet-handle`.
   - Delete the `max-lg` `scroll-padding-bottom` block in `app.css`.
   - Keep the `pointer: coarse` rule.
3. `DESIGN.md`:
   - Remove the `sheet-handle-h` token row and the phone sheet mentions: `focus-ring-inset`'s list and the `PhoneSheet` exception in the components paragraph.
   - Add one line to the window description: "The editor is built for laptop screens and wider; below 1024px the window scrolls sideways."
4. Playwright:
   - Delete the `studio-phone`, `studio-narrow` and `studio-webkit` projects and `phone.spec.ts`.
   - In the other specs, remove phone-only cases and the per-project `test.skip(info.project.name ...)` filters that only existed for those projects.
   - Keep the table export's Phone-preview check, which is a chart width, not a device.
   - Update `docs/testing.md`: the viewport line, the phone.spec and studio-narrow lines.
5. Browser tests:
   - Delete each case or block that sets `viewport: { width: 390, ... }` to test editor UI.
   - Keep any case at a narrow width that tests chart output.
   - Per `.claude/rules/testing.md` ("When moving or deleting a test"), list in the hand-off every deleted case. For each, name either the desktop case that still asserts the same behavior or "phone-only".
6. Leave `src/samples/data/*` and `src/core/series-style.test.ts` alone. Their `390` is data, not a viewport.
- Out of scope: chart responsiveness, preview width presets, any engine change, restyling the desk layout.
- Done when: `bun run typecheck`, `bun run lint` and `bun run test` pass. `bunx playwright test` passes with the single `studio-desktop` project. A screenshot at 900px and one at 1440px show the desk layout.


## Files two lanes would both need (RFC 06), and the fix

| Phase | File | Lanes | Fix |
| --- | --- | --- | --- |
| phase 1 | `core/chart-types/metadata.ts` (refine lists) | 1/c (guard tests) and 1/d (guard tests for its ops) | Scaffold writes the lists. |
| phase 1 | `core/refine/controls.ts` (`REFINE_CONTROLS`) | 1/c and 1/d | Composed from per-area control modules; each lane owns its own. Refusal names in scaffold's `SETTING_NAMES`. |
| phase 1 | `refine-chart.ts` helpers (`chartEdit`) | 1/c owns the file; 1/d needs the helpers | Scaffold moves them to `refine-chart-edit.ts`. |
| phase 1 | `refine-chart.ts` (`colors.setSeriesColor` label) and `series-style.ts` | 1/c and 1/d | Scaffold moves the colors ops to `refine-colors.ts` (1/d). |
| phase 1 | `operations/define.ts` (`readStringList`, `readNullable`) | 1/d, and 07's 1b may add readers | Scaffold. |
| phase 1, phase 3 | `operations/registry.ts`, `ui/index.ts`, DESIGN.md | 06 and 07 lanes | Scaffold. |
| phase 3 | `MarkSection.tsx`/`SortingSection.tsx` callers of the ops 3/d was to retire | 3/c, 3/d | Retirement moves to the phase 5 cleanup. |
| phase 5 | `RefineSections.tsx` | 5/a (new sections), 5/b | 5/a only; SortingSection's mapping already exists. |
| phase 5 | `refine-chart.ts` | 5/c (`axis.setFormat` parse) and the cleanup | Cleanup runs after all phase 5 lanes merge. |
| phase 5/phase 6 | `chart-options.ts` | 5/a (labels/mark options) and phase 6 (zero baseline options) | Different phases; no conflict. |
| phase 7 | Tab switching on select | 06 7/c and 07 phase 7 | 07 owns routing; 7/c reads it. |
| Any | `src/core/operations/columns*.ts`, `src/core/chart-types/assign.ts` | other agent | No 06 lane touches them. |


## Log

- 2026-11-30: plan written. Decisions taken as defaults (user may override): RefineBars labels layout for bar types, the donut layout for arcs; `range` Colors is one color only and `split-bars` has no Legend; the highlighted-row swatch is read-only and "Highlight color" is static text until phase 8 (E2); Slider keeps its "<label> value" naming; Reverse only for Value and Name; off-Annotate canvas hint "Inspect values below. Open Annotate to edit text and notes on the chart." until phase 7; Text section open by default; `tableColumn` fold deferred; "On phones" is a three-way select; no engine-drawn name tag on a selected part (host UI).
- 2026-11-30: plan critique (sonnet). Applied: phase 1 demo now says it is a foundation phase; added input cases to lanes 1/a, 1/b and 1/d (range end order, whitespace alt text, line breaks in text fields, tooltip format validation, single color over per-category color and string marks, highlight on arcs and temporal x); missing Reads added to 1/a and 1/d; phase 7 now replaces the table and map alt text refusal. Rejected: splitting 1/a and 1/b, because a fifth lane breaks the four-lane cap and each lane's pieces share files and helpers (text operations with their section; note and tooltip operations with `annotation-input.ts`), and both are M. The Text section meta mismatch is a data difference (the board had byline filled, not notes), noted in 1/a.

- 2026-11-30: lane 1/c merged (gpt-6.1-terra). Scaffold fix during the lane: control records are `RefineControl<unknown>` (`never` could not hold a real control). The lane added `src/core/refine/controls-regressions.test.ts` (hidden-axis title read-back) and moved the data-label and sorting fixtures in `refine-chart.test.ts` to types that list those operations. Review: no defects.
- 2026-11-30: OpenChart 9.3.0 `validateSpec` rejects `encoding.color: { value }` (filed tryopendata/openchart#153, folded into lane 2/c). Lane 1/d writes single colors as `mark.fill` (`mark.stroke` on lines) instead, which 9.3.0 accepts.
- 2026-11-30: lane 1/b merged (gpt-6.1-sol). The duplicate-id case in `annotation-update.test.ts` was replaced (with authorization): `updateSpec` repairs repeated ids to `annotation-1`/`annotation-2`, so the test asserts that repair and that `annotation:peak` is refused. Review: no defects.
- 2026-11-30: lane 1/a merged (gpt-6.1-terra). Sent back once: the brief put Title, Source name and Byline in side-by-side rows, but AnnotateVariants-6 stacks every label above its field; the lane now matches the board (screenshot checked at 1440x900). The Publish alt text advice row made two pie tests in `publish.browser.test.tsx` count one more list item; they now assert the full list (authorized). Review: one finding (whitespace-only alt draft), fixed with a regression test.
- 2026-11-30: lane 1/d merged (gpt-6.1-sol). Single colors are written as mark paint (see #153 entry); one locked expectation in `refine-colors.test.ts` changed to that shape (authorized). Review: three findings (range/area paint could throw, lollipop read-back returned stem paint, five parser shapes differed from their readers), all fixed with regressions. After all four lanes: lint, typecheck and `bun run test` (2,806 tests) pass.
- 2026-11-30: phase 1 tagged ra-phase-1; rr gate 4/4 green.
- 2026-11-30: lane 2/b Owns widened to static-parity.test.ts, migration-v8-parity.test.ts and the pie-off/pie-force static snapshots: #146 and #151 change pie label x and inner radius by design. Historical rc.2 captures stay untouched; static parity gets a #151 normalization scoped to pie label x, and v8 parity gets exact per-path approvals naming #146 or #151.
- 2026-11-30: phase 3 scaffold asked about the ColorsSection "Bar color" case, which still named `encoding.color.value`. The case now asserts the mark-paint shape phase 1 shipped; the phase 1 contract line is marked superseded.
- 2026-11-30: lane 2/d Owns widened to `packages/vanilla/src/race/__tests__/export.test.ts`. Its race GIF case expected a `data:` font URL to be fetched and re-encoded (`data:font/woff2;base64,AQID`); the EA contract embeds a `data:` URL as written with no fetch, so the expectation becomes the authored URL and the case also asserts no fetch. The case still checks the font in every frame.
- 2026-11-30: lane 2/c review decisions. The domain diagnostic follows what the renderer draws, not the brief's shorthand: column stacking uses the renderer's own default (nominal and ordinal columns stack unless told not to), and area sums come from `computeAreaStack`, so the diagnostic and the geometry cannot disagree. `highlightedOnly` also applies to mirrored bars; Owns widened to `charts/bar/mirror-labels.ts`.
- 2026-11-30: phase 3 scaffold found the pie Range case still quoting the generic refusal; it now asserts lane 3/b's `rangeLineReason` sentence, which matches AnnotateVariants ("…and a donut has none."). The operation's generic refusal in `annotate.ts` stays for the API.
- 2026-11-30: lane 2/c needs a partial explicit color domain completed with the observed categories (review finding 6), so the scale, the legend and highlight muting all see the same categories. d3's `scaleOrdinal` already appends unknown values in the order it meets them; this makes that order explicit (explicit entries first, then observed values in first-seen data order) and puts them in the legend. The logic lives in a new `layout/color-domain.ts`; `layout/scales.ts`, which lane 2/a owns, gets a single call site in `buildOrdinalColorScale` that 2/a does not edit. 2/a lands first and the orchestrator resolves any conflict. `charts/column/compute.ts` joins 2/c's Owns for the shared column stack-mode decision.
- 2026-11-30: lane 2/b QA by eye (before/after screenshots of every pie and donut story at 390 and 1280): desktop changes are the intended #146 and #151 ones. At 390, full-circle pies without affixes still clip labels on both sides ("afari 19.8%", "Chrome 63.6"); this predates the lane. Since the radius is min(width bound, height bound), reserving label width on every labelled sweep shrinks only charts whose width is the binding limit, so 2/b applies its reserve to full sweeps too, reversing my earlier "stop if full-sweep radius changes" guard.
- 2026-11-30: phase 3 scaffold: the Tooltips hover case expected a separate year row, but OpenChart's shared line tooltip uses the x field as its title. The case now asserts title "2024" then the single Revenue row; the document assertion still requires `encoding.tooltip` exactly [year, revenue].
- 2026-11-30: lane 2/b second QA by eye at 390: labels fit, but (a) pixel inner radii capped at 0.95 × outer leave a hairline ring once the outer radius shrinks (budget and smartphone donuts), and (b) reserving the widest label on both sides makes pies far smaller than needed (CO2 pie radius about 40). Fix: reserve each side by the labels on that side and shift the center so the labels and sweep together are centered; cap a pixel inner radius at outer − max(12, 0.25 × outer) so the ring keeps at least a quarter of the radius (desktop donuts unchanged); report radii at 390 and stop if any labelled chart falls below 0.25 × min(width, height).
- 2026-11-30: lane 2/b stopped at the desktop parity gate: centering the sweep plus uneven label columns moved height-limited desktop pies 3 to 10px. Revised rule: keep the sweep centered; shift centerX only by the minimum that keeps both label columns inside the frame (no shift when they already fit). The radius report threshold drops to 0.15 × min(width, height); the CO2 pie at 390 × 520 gets radius 66 (a third of the width), which reads fine.
- 2026-11-30: lane 2/b q5: the 25% ring floor would shrink an authored 80px hole on a desktop donut (interactiveSpec). Replaced: a pixel innerRadius is scaled by outer / unreservedOuter when the label reserve shrinks the radius, then capped at 0.95 × outer as before. Desktop holes keep their authored pixels; phone donuts keep their proportions.
- 2026-11-30: phase 3 scaffold found four existing tests that use the Refine field pickers lane 3/c removes (authoring :126 and :153, PhoneSheet :55, ChartTypeTab :269). Lane 3/c owns those cases only and rewrites them as its brief says.
- 2026-11-30: lane 2/b: the electricity fixture's two side-by-side donuts (about 180px each at 390) disappear once both label columns are reserved. Rule: if the reserved outer radius would fall below 0.15 × min(chart width, height), the chart draws no slice labels and keeps its unreserved radius; the legend identifies the slices. The radius gate becomes this fallback.
- 2026-11-30: lane 3/a Owns gains `src/editor/canvas/useCanvasParts.ts`, which its brief named for dispatch.
- 2026-11-30: lane 2/b fallback details: the threshold uses chartArea (the renderer's only size), so electricity2023 at 390x400 keeps its labels at radius 55; the regression uses the ElectricityMix panel size instead. When the fallback drops labels, the chart compiles once more with labels.density 'none' so the legend (suppressed for labelled arcs) comes back; scope widened to the compile module that runs the legend, arc marks only.
- 2026-11-30: lane 3/b tooltip hint. The editor's evidence reader suspends OpenChart's hover tooltips by design, so "Hover the chart on Refine to check." (AnnotatePhone board) is untrue in OpenStudio. The Tooltips section hint reads "Readers see these when they hover the published chart." instead, overriding the board copy, and the hover test mounts the saved spec with the plain OpenChart mount (`src/test/published-chart.ts`). The phone sheet scroll test now uses the Tooltips column label, the panel's last field, since the Add form's Text field is already in view.
- 2026-11-30: lane 3/c may add only the optional `operations` prop and its type import to `LabelsSection.tsx` and `SortingSection.tsx` (no other phase 3 lane owns them; phases 5 and 6 rewrite them).
- 2026-11-30: lane 2/b visual QA at 390: reserving both label columns can shrink a donut's hole below its center text (gallery budget "$6.9T" overlay spills over the ring). Lane 2/b adds a fit rule to `centerLabelMarks` (shrink the value to 11px minimum, then drop the secondary line, then omit) and moves the gallery budget story from its HTML overlay to `mark.centerLabel`. Owns gains `packages/engine/src/charts/pie/index.ts` (already owned) and `examples/src/gallery/charts-pie-donut.stories.tsx`.
- 2026-11-30: lane 3/c: the default sample's Stacked bar has a temporal year axis, so per the brief's gate it shows no Sorting section; the scaffold case expecting Sorting was wrong and now lists Horizontal axis, Vertical axis, Colors, Labels, Legend.
- 2026-11-30: lane 3/c: the Colors and Legend scaffold cases clicked Segmented radios by role, which React Aria's hidden inputs cannot take; they now click the option's visible text inside the named radiogroup, as the Annotations cases already do. `Segmented` is unchanged.
- 2026-11-30: lane 3/c: the 13/21-category Colors fixture replaced the data without `_rowId` while the seeded key still pointed at it, so the project failed to open. Each row now carries a `_rowId`.
- 2026-11-30: lane 3/d review: `sorting.setOrder` refuses when the category axis has an authored `scale.domain` (OpenChart draws the domain's order over `sort`), with the sentence "This axis lists its categories in a fixed order, so sorting cannot change it." Touches stay `/encoding/<axis>/sort`.
- 2026-11-30: lane 3/c: the category Colors fixture now builds its 13/21 rows through `refineProject(type, rows)` so source and spec agree (replacing `chart.data` left the source at three rows), and the highlight case reads endpoint names inside the chart image, not the accessible data table beside it.
- 2026-11-30: lane 3/b review: a nested Section's caret rotated with its open parent because `Section.tsx` used an unnamed Tailwind `group`. Lane 3/b names the group (`group/disclosure`, `group-data-expanded/disclosure:rotate-90`) and adds `src/ui/Section.browser.test.tsx`. Its regression reads the caret's computed transform, the one place a test reaches inside the button, because the rotation is the only observable difference.
- 2026-11-30: lane 3/c: OpenChart's endpoint labels skip muted series when `highlight` is set, while RefineHighlight.png keeps gray names on the muted lines. The highlight case asserts only Amazon's name on the chart. Gray names for muted series are an engine change not in this sprint; raised with the user. The Group by case ends by proving that clearing Group by after small multiples is refused again with the repeat message and leaves the document unchanged, since clearing Group by also drops the facet.
- 2026-11-30: lane 3/d: OpenChart draws horizontal bar categories bottom to top, so `sorting.setOrder` writing `-x` (correct Vega-Lite meaning, largest first) shows the largest bar at the bottom. Filed tryopendata/openchart#154; the fix is an engine change that reorders every existing horizontal bar chart, raised with the user.
- 2026-11-30: lane 3/c may add `HighlightRows.tsx` and `PalettePicker.tsx` to the inline-style allowlist in `src/styles/design-rules.test.ts` (that allowlist entry only), each with a runtime-swatch reason: their swatch colors come from the document, so a style prop is the only way to set them.
- 2026-11-30: final-review items from lane 3/b QA: "Anchored at" inputs are too narrow for ISO dates ("2020-0" visible); each Tooltips row's Remove wraps onto its own line instead of sitting in the row.
- 2026-11-30: lane 3/c: the Palette picker shows a first option "Custom colors" only while the chart has an authored color range that matches no scheme; it is selected then, choosing it changes nothing, and choosing Theme clears the range in one undo step. Without it, Theme looked already selected and could not be chosen. The boards do not cover this state.
- 2026-11-30: final-review item from lane 3/c QA: the stacked-column fixture (two yearly dates) draws a stray "Jul 02, 2024" tick at the right end of its band axis; check whether it is the engine's temporal band ticks.
- 2026-11-30: user approved fixing #154 in phase 4 and naming muted series at line ends (gray, after highlighted, dropped first; `labels.highlightedOnly` opts out). Both are lane 4/e, one lane because both halves touch the v8 parity approvals. Muted name ink is `theme.colors.axis` (AA on both canvases), not `colors.muted`. static-parity excludes bar and legend-notes against rc.2 (their output stays pinned by the updated goldens). User authorized the 9.5.0 release and the final merge to main as part of finishing the sprint.
- 2026-11-30: phase 5 briefs written in full. Decisions: `axis.setFormat` validates in `run` (parse cannot see the axis type); ReorderList gains an optional `getHandleLabel` (5/b); Line style adds Dotted (the sample has a dotted series); section metas where the boards are silent as in the brief; until the 9.5.0 bump in phase 7, horizontal bars in the preview draw bottom-to-top against the "top first" list (spec and list assertions hold on both versions; drawn-order cases go in the phase 7 scaffold). Turning values off and on drops authored label settings (existing phase 3 behavior; final-review item). Lanes symlink the landing worktree's own node_modules (main keeps its 9.3.0 install).
- 2026-11-30: OpenChart 9.5.0 released (7bc815c5). The first release run stopped at its typecheck because the main checkout's dist predated the merge; reverted the staged bumps, ran `bun run build`, released again. Lane 4/f fixed a muted endpoint name outside a clipped domain reserving width (found by the 9.5.0 visual comparison against 9.4.0). openchart#155 filed for WebKit table static parity (pre-existing).
- 2026-11-30: final review (three opus reviewers split by core, steps, editor; 22 findings). Fixing 16 in lanes fx-core, fx-editor, then fx-steps. Rejected: `annotation.update` refusing empty text (the Contracts write empty strings as given, and live typing passes through an empty field while retyping); the canvas Line tool preferring x while typed Line uses `noteAxes` (the 7/a brief chose prefer-x for the tools; logged as a follow-up, as is typed Range hidden when x is nominal and y temporal); a `useInlineRefusal` hook for the repeated `{ project, message }` state (cosmetic). Accepted as known: a `$` prefix with a `$,.0f` format renders `$$` (two user choices that both apply); the canvas refline undo label shows the raw anchor value; OpenChart's selection overlay has no accessible selected state.
- 2026-11-30: post-merge code-quality review of `590128f..80b795e` (agy gemini-4-neon, run `rv-neon`, ce:code-reviewer guidance; 58 findings, saved in the run archive). Kept the bugs, boundary leaks, duplicated rules and tests that cannot fail, in five Codex lanes on main: rq-core-a (one source for orientation nouns, authored domain and color-target nouns; `changeSeriesColor` leaking `undefined` into `scale.range`; `labels.setFormat` accepting `{}`), rq-core-b (`readStringList` aliasing, table format validation matching axes, `source.setLink` dropping authored source props, `labelValues` blank-first-row and null-as-0, live-group labeling moved from `run-operation.ts` into core `apply.ts`, pure tests moved out of a browser file), rq-editor (tagged renderer instance in `Preview` replacing 9 casts and the mid-swap `drawn()` race, the flaky table-pins "More details" case from CI run 46499512302 fixed at its product cause, renderer throws in `useChartInteraction`/`useControlledSelection` routed to `onFailure`, `editGroupClosed` no-op re-render), rq-steps (live input losing the last keystroke on unmount and flashing stale text on blur, stuck anchor refusal, duplicate note ids crashing render, "a donut"/"a election donut" wording, ColumnHeader memo, HoverCard on `overlay-frame`, design-rules test skipping `.test.tsx` so tests use plain hex), rq-refine (range maximum invalid state, empty axis title in the swap sentence, stuck label affix refusal, `Segmented` layout props replacing four arbitrary child selectors, Colors row role, palette list from `SEQUENTIAL_PALETTES`, refine-target names for single-color bars, two tests that could not fail or queried by structure). The `isDateFormat` move to `src/core/date-format.ts` crosses lane files and is done by the orchestrator after the lanes merge. Dropped as nitpicks: function and file length splits with no other defect (Canvas `Paper`, `state.ts`, `TextSection`, `AxisDateFormat`, `BarsSection`, `FormatText`, `ColorsSection`, `HighlightRows`, `LabelsSection`, `LegendSection`, `LinesSection`), `@throws` wording (`categoryOrderOf`, `LegendSection`, `SortingSection`, `ColorsSection`), the `LEGEND_LABEL_CONTROLS` doc line, per-row `resolveTheme` hoisting, the `ChartRefine` passthrough, the stale 9.3 comment, the `alt-text.ts` cast, `seriesStyles` left as `{}`, the stack refusal wording, tooltip field index in refusals, label example computed when unused, and duplicated UI readers in Axis, Labels and Lines sections.
- 2026-11-30: rq lanes landed, merged to main 7e6d876 after `rr gate` (7/7), CI green and checked live. Rejected by the lanes with evidence: the duplicate-annotation-id crash (`newProject`, `parseEnvelope` and `updateSpec` repair ids through `project-format/annotation-ids.ts`), the stale-text flash on blur (render-time reconciliation in `DraftTextField.tsx` already prevents it), the shared names helper for single-color bars (that mode has no per-category color rows), and `valueAxisOf` in `labelValues` (a test pins x values for two numeric axes). The flaky table-pins case was a product bug: OpenChart's table re-renders on height-only resizes and rebuilds row disclosures closed, so opening "More details" closed it again; tables now mount with `autoResize: false` and resize on width changes only (filed tryopendata/openchart#158). Orchestrator moved `isDateFormat` to `src/core/date-format.ts` (f7d7fee). Deferred: a keystroke typed less than one frame before leaving the whole chart is lost (needs an `EditorProvider` and leave-save change).
