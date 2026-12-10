# Phase 2 brief

Starts from the landing tip after phase 1 merges (it builds on lane 1/b's `Canvas.tsx` and `ResizeHandles.tsx`). OpenChart 9.16.0 lays out every mount at its host's layout size under a CSS transform and places tooltips, the text editor and hit testing correctly at any scale (tryopendata/openchart#207), so zoom is a pure CSS scale of the paper.

## Lane 2/a: zoom

- Goal: a chart wider than the desk fits it without changing what is drawn, and the author can zoom in and out.
- Design: board `plans/design/mocks/CanvasSize.dc.html` frames "Zoom menu open, the paper at 67%" and the closed control in every frame, and DESIGN.md's "Zoom control" row. Steps: 25, 33, 50, 67, 75, 100, 125, 150, 200 (%). The handles stay at screen size.
- Contract and changes:
  - Zoom state is editor-only, kept across charts and never saved: `{ fit: true } | { fit: false, level: number }` in editor state (`apps/web/src/editor/state/state.ts` plus its reducer), not reset by `chartOpened` or `imported` (say so in a comment there, since AGENTS.md lists those as the per-chart reset points).
  - `apps/web/src/editor/Canvas.tsx`: a sizer element sized to the scaled paper (width × z, height × z) plus the desk padding; the paper inside gets `transform: scale(z)` with origin top-left. Pan is the desk's native scroll plus Space+drag (grab cursor), skipped while focus is in a text entry, a control or the chart (Space is OpenChart's keyboard select).
  - New `apps/web/src/editor/canvas/ZoomControl.tsx`: floating at the desk's bottom-right: "Zoom out" (Phosphor `minus`), a percentage button opening a menu (Fit width, 50%, 100%, 200%), "Zoom in" (Phosphor `plus`); React Aria menu, as other menus in `apps/web/src/ui/`.
  - Fit width (default): 100% when the paper fits the desk's width, else the largest step that fits; height never forces a fit; a zero-size (hidden) desk is ignored. Fit stays on as the desk or width changes until the author picks a level.
  - Cmd/Ctrl+wheel and pinch (wheel with ctrlKey) on the desk zoom around the pointer (native `wheel` listener, `passive: false`), except over a map, which owns those gestures. Cmd/Ctrl+0 (100%), Cmd/Ctrl+= and Cmd/Ctrl+− step, only while focus or the pointer is in the desk, so browser zoom keeps working elsewhere.
  - `apps/web/src/editor/canvas/ResizeHandles.tsx`: drag deltas divide by z; the readout shows true pixels.
  - Add `minus` and `plus` to DESIGN.md's Icons list.
- Key behaviors: at 67% the chart's SVG viewBox width equals the preview width; a click selects the intended bar; a note drag lands under the pointer; the tooltip sits at the pointer; a double-click title edit overlays the title; a table keeps its wide layout; a resize drag of 100 screen px at 50% changes the size by 200.
- Quick proof (new files): `apps/web/src/editor/canvas/zoom.browser.test.tsx` covering the key behaviors, Fit width at Desktop 1280 in the default viewport, the menu and buttons, Cmd/Ctrl+0 only inside the desk, and zoom kept after opening another chart.
- Out of scope: an infinite board, saved zoom, minimap.
- Done when: the filtered browser tests, lint and typecheck pass and the demo works by eye.
