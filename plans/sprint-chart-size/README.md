# Sprint: chart size controls and a zoomable canvas

Skill: sprint. On resume, re-read `/Users/riley/.claude/plugins/cache/claude-essentials/ce/6.2.1/skills/sprint/SKILL.md` and this file first.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.2.1/shared/scripts/plan_graph.py
Started: 1796932800. Timebox: none. Landing branch: sprint/chart-size (worktree `.claude/worktrees/chart-size`).
Approved plan: `/Users/riley/.claude/plans/we-need-the-ability-eager-hopcroft-of-84a6b3c5-d658-455a-8f7e-210168b0d4df.md` (its Phase 2, the OpenChart work, shipped as OpenChart 9.16.0: tryopendata/openchart#207 and #208).
Executor: Codex lanes through the foreman CLI (gpt-6.1-sol, never 6.2), one foreman contract per lane built from the brief in the phase file. No in-run `codex exec` review. Reviews: neon (agy:gemini-4-neon, read-only, reading ce's code-reviewer.md) once after phase 1 and once over the whole diff at the end; opus `ce:code-reviewer` if neon's quota runs out.
Gate: the full gate in `AGENTS.md`, plus `rr vitest-ci` on the Linux host before the merge to main.
Filtered tests: `bun run test -- --project web-browser <files> --maxWorkers=4` (core files: `--project core`; server: `bun test <files>` in `apps/api`). Each changed test file runs once per change; rerunning after a correction is expected. No full-suite runs from a lane. Typecheck: `bun run typecheck`. Lint: `bun run lint`.
Worktree setup: `bun install --frozen-lockfile`.
Demo: `bun run dev`, open the State Median Household Income bar chart (52 bars), then the per-phase steps below.

## Spec

Authors can set a chart's or map's height (saved on the chart, Auto by default) by typing it or by dragging the paper's bottom edge or corner; width stays the editor's preview and export width, set by typing or by dragging the right edge or corner. The paper draws at its true width and the desk scrolls; phase 2 adds zoom so a wide chart fits the desk without changing what is drawn.

- In scope (MVP): saved height for charts and maps through `layout.setHeight`, the Height field, true-size paper, the three resize handles, image export, embed, MCP picture and phone check following the saved height.
- Error model: `layout.setHeight` refuses tables (`OperationRefusedError`, "Tables grow with their rows, so they have no height.") and out-of-range or fractional heights (`OperationInputError`, "Use a whole number of pixels from <min> to 2400 for the height.", min 320 for small multiples, else 200). The Height field is disabled for tables with that reason.
- Decisions (user): height saved, width stays preview (Datawrapper model); bounded scroll plus zoom, not an infinite board; map height fixed in OpenChart (done, 9.16.0).
- Assumptions: Height means the chart box before a growing notes band; `setHeight` never touches `chromeLayout`. Zoom is editor-only state, never saved; like the preview width it starts fresh (Fit width) when a chart opens, since App remounts the editor per chart (decided 2026-12-10 on lane 2/a's question).

## Contracts and layout

Scaffold (`7f478117`): OpenChart 9.16.0 (map and tile map `width`/`height`/`chromeLayout`; every mount measures layout pixels under CSS transforms), and in `packages/core/src/operations/layout.ts`: `layout.setHeight({ height: number | null })` (labels "Set chart height" / "Reset chart height"), `CHART_HEIGHT_RANGE = { min: 200, max: 2400 }`, `FACET_HEIGHT_MIN = 320`, `minimumHeight(chart: ChartSpec | null): number`.

- `apps/web/src/editor/canvas/ResizeHandles.tsx` (new, phase 1 lane b): the three handles and the drag readout.
- `apps/web/src/editor/canvas/ZoomControl.tsx` (new, phase 2): the zoom control.
- Design: board `plans/design/mocks/CanvasSize.dc.html` (generator `plans/design/build_size_boards.py`), DESIGN.md entries "Resize handle" and "Zoom control".

## Phase dictionary and cut line

| Phase | Band | Focus | Brief file |
| --- | --- | --- | --- |
| Phase 1 (MVP) | Committed | Saved height, true-size canvas, resize handles | [phase-1-mvp.md](phase-1-mvp.md) |
| Phase 2 | Committed | Zoom | [phase-2.md](phase-2.md) |

### Cut line: Deferred (ask before starting)

- **Saved width per chart** - Deferred by the user's size-model decision; embeds keep filling their column.

## Phases

### Phase 1: saved height and true-size canvas (MVP)

Demo: set Height to 1100 on the 52-bar chart and the state labels stop overlapping; drag the bottom edge, the right edge and the corner; Esc mid-drag restores; Desktop 1280 on a laptop window scrolls at true size; Publish > Image at Chart size reads 1280 × 1100; a map takes a height.
Scaffold: 539bed4a
Tag: chart-size-phase-1

| Lane | Size | Owns files | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/chart-types/carry-over.ts, packages/core/src/chart-types/carry-over-height.test.ts, packages/core/src/export-options.ts, packages/core/src/export-options-height.test.ts, packages/core/src/render-report/sizes.ts, packages/core/src/render-report/sizes.test.ts, packages/core/src/project-format/height-round-trip.test.ts, packages/core/src/assistant/tool-specs/layout.ts, apps/api/src/mcp/inspect-tools.ts, apps/api/src/mcp/render.ts, apps/api/tests/mcp/chart-height.test.ts, packages/embed/src/runtime-height.browser.test.ts, docs/agents.md, packages/core/src/export-options.test.ts | gpt-6.1-sol | merged | foreman/chart-size-1a | core, embed and server tests pass |
| b | L | apps/web/src/editor/Canvas.tsx, apps/web/src/editor/CanvasToolbar.tsx, apps/web/src/editor/canvas/ResizeHandles.tsx, apps/web/src/editor/canvas/Preview.tsx, apps/web/src/editor/canvas/resize.browser.test.tsx, apps/web/src/editor/canvas/height-field.browser.test.tsx, apps/web/src/editor/commands/image-export.ts, apps/web/src/steps/publish/image-height.browser.test.tsx, apps/web/src/styles/design-rules.test.ts, apps/site/src/content/docs/share/export-an-image.mdx, apps/site/src/demo/editor-look/, apps/web/src/ui/NumberField.tsx | gpt-6.1-sol | merged | foreman/chart-size-1b | browser tests pass and the demo works by eye |

### Phase 2: zoom

Demo: Desktop 1280 on a laptop window opens at Fit width; zoom 50%, 100%, 200% from the control and Cmd/Ctrl+wheel; click, tooltip, note drag and title edit land under the pointer at 67%; Space+drag pans.
Depends on: phase 1
Scaffold: 449c304d

| Lane | Size | Owns files | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| a | L | apps/web/src/editor/Canvas.tsx, apps/web/src/editor/canvas/ZoomControl.tsx, apps/web/src/editor/canvas/ResizeHandles.tsx, apps/web/src/editor/canvas/zoom.browser.test.tsx, apps/web/src/editor/state/, DESIGN.md, apps/web/src/ui/Icon.tsx, apps/web/src/editor/canvas/resize.browser.test.tsx | gpt-6.1-sol | merged | foreman/chart-size-2a | zoom browser tests pass and the demo works by eye |

## Log

- 2026-12-10: OpenChart 9.16.0 published with #207 and #208; scaffold bumps it and adds `layout.setHeight` (charts and maps; tables refused).

- 1/a merged: saved height through carry-over, width presets (responsive defaults to true), phone check and MCP picture. Owns widened to the existing export test whose old width-preset assertion this lane changes on purpose; inspect-tools.ts needed no change (it reads reportSizes).
- 1/b q1 answered: Height follows the chart's own chromeLayout on every path; no draw-time 'subtract'. Tests for an exact drawn height use a chart without chromeLayout.

- Scaffold `rr vitest-ci`: 2 of ~12,400 failed under shard load (keys.browser.test.tsx "a refused key keeps its form open", 15.8 s; overwrite-retry.browser.test.tsx "a stopped overwrite retried by autosave refuses a newer member revision", 17.8 s); both pass alone on prod and touch no sizing code. Watching at the final gate.
- 1/b merged: Height field, true-size paper, resize handles; checked by eye at 1440x900 (Tablet and Desktop 1280 scroll, typed 600, bottom drag). Fixed inline: the toolbar-wide hidden Field added the desk hint to the year picker's description (canvas.browser.test failed), replaced by `aria-describedby` on NumberField for the table reason (Owns widened to NumberField.tsx); a drag started from the drawn height, so on a 'grow' chart the first drag jumped the saved value by the chrome height (by eye: 600 dragged up 100 saved 645), now starts from the saved height, with a regression test seen failing.
- Phase 1 review (neon): 3 block, 3 follow-up. All 3 blocks held (lane 1/a ran only its new files): exposing `layout.setHeight` to the assistant broke the structure allowlist, call-ref and change-section gate tests and the hand-editable control table; fixed inline (`changeSection` returns `{ route: null }` for setHeight, like `document.rename`, since the Height field is on every Visualize tab). The 3 follow-ups are in `ResizeHandles.tsx`, owned by running lane 2/a; applied after it merges.
- Neon follow-up (viewer width drag) rejected: `Shell.tsx` makes the whole canvas inert for viewers, so no viewer control there is reachable by design.
- Phase 1 gate: `rr vitest-ci` on 01e26f87 green except one site test under shard load (publish frame "after widening a measured narrow column, Replay uses the edge script ending on Desktop"; the run before failed the themes carousel instead). Both pass 3/3 alone on prod and use no code this sprint changed; the bug-sweep log records the same publish flake. Tagged chart-size-phase-1.
- 2/a merged: zoom (Fit width default, control and menu, Cmd/Ctrl+wheel and shortcuts scoped to the desk, Space+drag, map gestures excluded). Sent back once: Fit shrank the zoom mid-drag so the right edge left the pointer (existing resize test, 1133 vs 1050); fixed by holding the level during a drag, new test seen failing. Two existing resize tests now choose 100% first, since Fit is the default (approved, assertions unchanged). Neon's readout and aria-valuenow follow-ups fixed in this lane. Checked by eye at 1440x900: Desktop opens at 75% Fit, centred; menu; 50%.
- Final review (neon): 4 block, 2 follow-up, all held. Fixed inline: library thumbnails drew a chart's saved height (128x1100; `withoutDecoration` now drops width and height), test seen failing. Sent to the fix lane: trackpad pinch stepped a full level per wheel event; Space+drag ignored drags starting on the chart (confirms the follow-up below); Space entered pan mode with focus on React Aria widgets; and both follow-ups taken as cheap fixes (scrollbar-gutter flicker, zoom control covering the corner handle).
- Phase 2 tip `rr vitest-ci` (944ed502): one failure under shard load, live-typing "blur leaves one final named step" (the Undo hover tooltip did not appear in time); 11/11 three times alone on prod. Watching at the final gate.
- Final fix lane merged: all five findings fixed, each with a test seen failing. On review I made a notched wheel in line or page mode (Firefox reports 3 lines, 48 px) step at once; new test failed before. By eye at 1440x900: 200% scrolled to the end keeps the corner handle above the zoom control; Space held shows grab over the chart.
- OpenChart 9.16.1 (ae3524cf): typecheck, lint and the sizing tests in core, library, embed, api and the canvas pass.
- Final gate on 34934c81: full AGENTS.md gate green (11935 Vitest, 1775 server, 196 + 144 Playwright, routes 49). `rr vitest-ci` failed 3 unrelated tests under shard load, each 3/3 alone; the same run on main (28553040) fails a different one (theme-review oversized import, 30 s timeout), so the load flakes predate this sprint. They are being fixed on branch `flake-purge`. Tagged chart-size-final.

## Follow-ups


- Site landing tests `publish.browser.test.tsx` (Replay ending on Desktop) and `themes-carousel.browser.test.tsx` (holds while focused) fail now and then under CI shard load on main as well; they need the flaky-test procedure in their own change.


- `apps/web/src/admin/assistant/settings/keys.browser.test.tsx` and `apps/web/src/editor/overwrite-retry.browser.test.tsx` timed out once each under CI shard load on 9.16.0; if they fail again at the final gate, they get the flaky-test procedure in `.claude/rules/testing.md`.
