# Plan: landing demos on a phone

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.1.4/shared/scripts/plan_graph.py
Started: 2026-12-05. Timebox: none. Landing branch: deliver/mobile-landing.
Gate: `bun run lint && bun run typecheck && (cd apps/site && bun run check) && bun run test -- --project site --project site-browser && (cd apps/site && bun run build && bun run e2e)` per phase; the repository's full gate (root AGENTS.md) once before the merge. Filtered tests: `bun run test -- --project site-browser <files> --maxWorkers=4` (`--project site` for `*.test.ts`). Typecheck: `bun run typecheck && (cd apps/site && bun run check)`.
Runner: plain commands; `rr run --host prod "<command>"` for the full gate and Linux-only failures.
Worktree setup: `bun install --frozen-lockfile`.
Progress: phase 1 gated green (500 tests, 87 e2e) and tagged mobile-landing-phase-1; phase 2 lanes a to d running.

Execution: the orchestrator plans, scaffolds contracts, reviews and lands. Every lane is a Codex run through foreman (`gpt-6.1-sol` for judgment, `gpt-6.1-terra` for work against a settled contract, never 6.2), started with `foreman start ml-<phase><lane> --new-worktree --from <phase scaffold sha> --setup "bun install --frozen-lockfile" --contract <file> --write --model <model> --wait`. A lane writes its own tests from the brief's case list, leaves its work uncommitted, and the orchestrator commits it on `foreman/ml-<phase><lane>` after reading the diff. Each lane then gets an opus `ce:code-reviewer` lane review before it merges. Files move only with `git mv`.

## Spec

A phone reader can't use the editor (it is laptop-only), so the landing page's demos are the whole product pitch on a phone. Today they don't carry it: on a 375 by 812 screen every demo stacks its chart (400 to 660 px tall) over its controls, the demo plays only after the reader finds a small Play button (under the controls in the hero, refine and annotate; 780 px above the chart in data), no pointer shows what is pressed, and the script then types into a field on one screen while the chart redraws on another. This plan makes the cause and the effect share the screen on a stacked layout, and lets the demos play by themselves on touch screens as they do with a mouse. The desktop page (side-by-side layout, fine pointer) keeps its DOM, timing and behavior.

Who: a graphics editor or developer who opens the link on a phone. Job: see what the editor does before opening it on a laptop. Qualities: obvious (no instructions, nothing to find) and transparent (every chart change has a visible cause).

Success: at 360 by 640 and 375 by 812, in every pointer-driven section, the chart's top and the caption of the control being used are in the viewport together for the whole run; the demo starts without a tap; nothing above or at the chart moves while it plays; and no existing test of the fine-pointer 1280 px page changes.

In scope:
- Playbar: on a stacked layout a bar docked under the chart holds the demo's Pause, Play or Replay control and a caption that mirrors the control the script is using (a field's label and the text typed so far, or the pressed option). It sticks to the bottom of the viewport while the chart crosses it, and rests under the chart otherwise. The panel's own control is not rendered while the bar is.
- Tap ring: on a coarse pointer the script has no arrow; each press sends the existing ring out from the pressed control.
- Autoplay on coarse pointers (decided by Riley, 2026-12-05, reversing the 2026-12-03 "no autoplay on coarse pointers"): one play when the stage is half in view, stopped for good by the reader's first tap inside the island, as with a mouse. The `manual` mode and the `ready` status go away.
- On a stacked layout the stage (the chart), not the whole island, decides "in view".
- Stable layout during a run on a stacked layout: the stage's top edge doesn't move relative to its island's top, and the hero inspector keeps one height across its tabs.
- The agents section (its own player from `@steamfield/ui`) shows its transcript's latest line and its chart in one phone viewport.
- A compact chart pinned to the top of the screen on a stacked layout, for the hero, refine and annotate (asked for by Riley, 2026-12-05): the chart is drawn short enough that the panel's controls sit under it in the same viewport, and it stays put while the panel scrolls, so a reader's own press on a control redraws a chart they can see. Tried first on the hero alone; refine and annotate follow only after Riley approves the hero sample, and a chart that can't keep a readable title and plot at that height keeps its full-height drawing.
- DESIGN.md's Site rows and `apps/site/AGENTS.md` describe the playbar, the tap ring and autoplay on touch.

Out of scope:
- Any change to the fine-pointer side-by-side page.
- A compact pinned chart for data, tables and publish. Data's controls sit above and below its chart, and the other two have their controls on the chart.
- Scroll-driven playback, auto-scrolling the page, new copy describing each demo, the themes carousel, the publish section's layout (it gets autoplay and the tap ring through the shared player; its toolbar already sits on the chart).
- Phone layouts for the editor, the docs or the blog.

Assumptions:
- "Stacked" is each island's own fact, passed to the player as a boolean. Refine, annotate, data and tables stack below 1024px and use `useMediaQuery('(max-width: 1023.98px)', false)`. The hero desk stacks by container query (desk.css, 56.25rem), so it measures its own layout: docked while the inspector sits under the paper. Tables has no side-by-side layout; it docks below 1024px so its control is under the thumb like the others.
- The caption's words are the target's accessible name unless the step carries a `caption`.
- The bar is always sticky while docked, at rest too, so Play or Replay is under the thumb whenever a chart is on screen.
- Rotating the phone or crossing the breakpoint mid-play ends the demo in its end state, as a pointer switch does today.

Error model: unchanged for the player (`DemoTargetError`, `DemoSettleError`; a broken script logs once and shows the end state). `captionFor` never throws: an element with no accessible name and no step caption gives no caption. A docked island whose stage element is missing when the player starts falls back to the island's root and logs one `console.warn` naming the island, so a phase 2 lane that wires the wrong ref sees it. A caption from a run that is no longer the current one is dropped. The playbar renders nothing while the player is `still`, so readers under reduced motion and without JavaScript never see an empty bar.

## Contracts (scaffold commit)

All under `apps/site/src/components/shared/demo-pointer/`.

    script.ts             steps as data; click, type and drag take `{ caption?: string }`, carried on the step
    caption.ts            new. DemoCaption and captionFor: what the playbar says for a step on its resolved element; reads the DOM, no state
    resolve-target.ts     also exports accessibleName(element), the name it already computes
    run-script.ts         plays steps; reports each caption through RunContext.caption
    cursor.ts             gsapCursor (arrow), tapCursor (ring only, new), silentCursor; press and pressDown take the pressed element
    stage.ts              watches one element's visibility and entrance; unchanged contract
    controller.ts         state machine; always auto; takes the watched element and onCaption
    use-demo-pointer.ts   the hook; owns pointer kind, docked, caption state
    DemoPointer.tsx       arrow and ring for 'arrow', ring alone for 'tap'
    DemoControl.tsx       the button; no `ready` face
    DemoPlaybar.tsx       new. The docked bar: control plus caption view; presentational. An island renders it as the last child of the block that already holds its chart (`.desk-paper`, `.demo-stage`, `.data-output`), never as a grid sibling: a grid item's containing block is its own area, so a bar in its own row could not stick
    demo-playbar.css      new. The bar's layout, stickiness and caption styles
    index.ts              wiring only; scaffold adds every new export

Types the scaffold fixes:

    // caption.ts
    export type DemoCaption =
      | { kind: 'press'; label: string }
      | { kind: 'type'; label: string; text: string }
      | { kind: 'drag'; label: string };
    export function captionFor(step: CaptionedStep, element: HTMLElement, typed?: string): DemoCaption | null;
    // CaptionedStep = Extract<DemoStep, { kind: 'click' | 'type' | 'drag' }>

    // script.ts
    export type StepOptions = { caption?: string };
    click(target, options?), type(target, text, options?), drag(target, by, ms, options?)

    // use-demo-pointer.ts
    export type DemoDock = { stageRef: RefObject<HTMLElement | null>; docked: boolean | null };  // null: not measured yet, the player holds
    DemoPointerOptions.dock?: DemoDock
    DemoPlayer.cursor: 'arrow' | 'tap' | null   // was boolean
    DemoPlayer.docked: boolean
    DemoPlayer.caption: DemoCaption | null

    // controller.ts
    DemoStatus = 'still' | 'waiting' | 'playing' | 'paused' | 'done'
    ControllerOptions: `mode` removed; adds `watched: HTMLElement` and `onCaption: (caption: DemoCaption | null) => void`

    // run-script.ts
    RunContext.caption: (caption: DemoCaption) => void

    // cursor.ts
    CursorMover.press(ms, signal, on: HTMLElement); CursorMover.pressDown(ms, signal, on: HTMLElement)

    // DemoPlaybar.tsx
    export function DemoPlaybar(props: { player: DemoPlayer; className?: string }): JSX.Element | null

The scaffold commits the types, `tapCursor`, `captionFor` and `DemoPlaybar` as stubs (`captionFor` and `tapCursor` throw "not implemented"; `DemoPlaybar` returns null; the hook returns `docked: false`, `caption: null` and `cursor: 'arrow' | null`), keeps `mode` and `ready` compiling until lane 1/a removes them, and adds the exports to `index.ts`.

## Phases

### Phase 1: the player on touch screens, and the playbar component (MVP)

Scaffold: 2bab35125e0b7e28995cdcab8fa3aedfaf784494
Tag: mobile-landing-phase-1
Demo: `bun run --cwd apps/site dev`, open http://127.0.0.1:4321/ at 375 px wide with touch emulation: each demo plays by itself when its island is half in view, with a ring on each press and no arrow. The playbar is exercised by its own browser test until phase 2 mounts it.
Test cases: in the lane briefs below.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | `apps/site/src/components/shared/demo-pointer/script.ts`, `apps/site/src/components/shared/demo-pointer/script.test.ts`, `apps/site/src/components/shared/demo-pointer/caption.ts`, `apps/site/src/components/shared/demo-pointer/caption.test.ts`, `apps/site/src/components/shared/demo-pointer/resolve-target.ts`, `apps/site/src/components/shared/demo-pointer/run-script.ts`, `apps/site/src/components/shared/demo-pointer/controller.ts`, `apps/site/src/components/shared/demo-pointer/cursor.ts`, `apps/site/src/components/shared/demo-pointer/stage.ts`, `apps/site/src/components/shared/demo-pointer/use-demo-pointer.ts`, `apps/site/src/components/shared/demo-pointer/DemoPointer.tsx`, `apps/site/src/components/shared/demo-pointer/DemoControl.tsx`, `apps/site/src/components/shared/demo-pointer/demo-pointer.css`, `apps/site/src/components/shared/demo-pointer/demo-pointer.browser.test.tsx`, `apps/site/src/components/landing/desk/desk.browser.test.tsx`, `apps/site/src/components/landing/refine/refine.browser.test.tsx`, `apps/site/src/components/landing/annotate/annotate.browser.test.tsx`, `apps/site/src/components/landing/tables/tables.browser.test.tsx`, `apps/site/src/components/landing/publish/publish.browser.test.tsx`, `apps/site/src/test/landing-demo.ts` | contracts, `.claude/rules/testing.md`, `apps/site/AGENTS.md` | | gpt-6.1-sol | merged | foreman/ml-1a | filtered tests, typecheck and lint pass |
| b | S | `apps/site/src/components/shared/demo-pointer/DemoPlaybar.tsx`, `apps/site/src/components/shared/demo-pointer/demo-playbar.css`, `apps/site/src/components/shared/demo-pointer/demo-playbar.browser.test.tsx` | contracts, `DESIGN.md`, `apps/site/src/components/shared/demo-desk.css` | | gpt-6.1-terra | merged | foreman/ml-1b | filtered tests, typecheck and lint pass |

#### Lane a brief

- Goal: the shared player plays by itself on a coarse pointer with a ring on each press and no arrow, reports a caption for every click, typed character and drag, and on a docked island lets the stage decide when it is in view.
- Interface: the contracts above. `accessibleName(element)` is `nameOf(element, roleOf(element) ?? '')` exported from `resolve-target.ts`. `tapCursor(ring, tools, clock)` returns a `CursorMover`. The hook builds `gsapCursor` for a fine pointer, `tapCursor` for a coarse one when the ring element exists, `silentCursor` otherwise; `DemoPlayer.cursor` is `'arrow'`, `'tap'` or null to match. `docked` is `dock?.docked ?? false`. The controller is created with `watched: docked ? dock.stageRef.current ?? root : root` (with one `console.warn` naming the island's label when docked and the stage is null), and `docked` joins `coarse` in the effect's dependencies, so a change mid-play disposes the controller as a pointer switch does. `run-script.ts` passes the element it resolved again after the travel to `press` and `pressDown`; `gsapCursor` ignores it.
- Behavior:
  - Coarse pointer: the island resets to its start state, waits until `watched` is half in view and the entrance is over, plays once, ends `done` with Replay. No arrow is rendered; the ring is.
  - `tapCursor`: `travelTo` spends `ms` on the clock; `press` and `pressDown` measure the element they are given at that moment (the same `AIM` share of `aimFor(element)`'s box, against the ring's containing block) and send the ring out from there, since the layout can move during the travel; `dragBy` does nothing; `pause`, `resume` and `hide` act on the ring's animation. Durations equal `gsapCursor`'s, so a script takes the same time on both pointers.
  - Captions from `run-script.ts`: a click reports `captionFor(step, element)` after the travel and before the press. A type step reports once on arrival with `typed` `''`, then after each character with the text so far. A drag reports when the press goes down. Wait, settle and move report nothing, so the last caption stays up while the chart redraws.
  - `captionFor`: label is `step.caption ?? accessibleName(element)`; an empty label gives null. A click on a single-line field (an `<input>` whose role is `textbox` or `searchbox`) gives `{ kind: 'type', label, text: element.value }`; a click on a `<textarea>` gives `press`, because its value is many lines and the bar has one; any other click gives `press`; a type step gives `{ kind: 'type', label, text: typed ?? '' }`; a drag gives `drag`.
  - A caption reaches `onCaption` only from the current run: one reported by a run that was aborted or replaced is dropped, the way `runScript`'s results already are (`run !== current`).
  - The reader's input before the player exists counts as taking over: from mount, the hook listens on the root for the controller's takeover events (same trusted, non-control, non-touch-down rules), and if one arrives before the controller is created, the controller starts `done` and never resets the island. Today a reader who presses a control before GSAP loads has the change wiped by the reset.
  - The controller calls `onCaption(null)` whenever a run ends: finished, failed, taken over by the reader, replaced by Replay (before the new run's first caption) and disposed. The hook holds the caption in state and returns it.
  - `play()` only continues a paused demo. `DemoControl` has no `ready` face.
- Entry points: `createDemoController` (construction, `startRun`, `endRun`, `onReaderInput`, `replay`, `dispose`, the error branch of `runScript`), `useDemoPointer`'s effect (re-created when `tools`, `coarse` or `docked` change; `playedRef` must still make a re-created controller start `done`), `playStep` for click, type and drag, `DemoPointer`. `silentCursor` stays for a coarse pointer whose ring isn't mounted.
- Invalid inputs: a step `caption` of `''` falls back to the accessible name; a dock whose `stageRef.current` is null falls back to the root with the warning; no `dock` leaves `docked` false; a target with no accessible name and no caption reports nothing and the step still plays.
- Existing tests that change. These nine cases set a coarse pointer and press "Play demo"; several use it only to start a run on command and guard something unrelated to touch, so each keeps what it guards:
  - `demo-pointer.browser.test.tsx` "on a coarse pointer the end state shows, and Play runs the beats without a cursor" (line 756): becomes new case 1.
  - `demo-pointer.browser.test.tsx` "a finger swiping across the island scrolls past without stopping it; a tap stops it" (498): the run starts by itself on the held clock; every swipe and tap assertion stays.
  - `desk.browser.test.tsx` "a failed chart keeps a still matching the script's start and completed inspector" (420): the clock is already held before render; wait for the start state in place of pressing Play; every later assertion stays.
  - `desk.browser.test.tsx` "the $id paper keeps a chart at full height across reset and draws before the entrance ends" (453): it relied on `play()` skipping the stage wait. The reset now happens when the controller is created, so wait for the start state in place of pressing Play; the press on Grouped column is then the reader taking over, and the later Replay still runs. The frame samples, the `data-revealed` check and both `chartSize` checks stay.
  - `publish.browser.test.tsx` "plays Tablet, Phone, a drag of the edge..." (200) and "on a phone rests at Phone..." (231): hold the clock before render so the run starts on held timers; the readout lists and drag assertions stay. The resting-at-Phone assertions (width 320, no edge, zoom 1) are true only before the reset, so they move to a reduced-motion case in the same file.
  - `refine.browser.test.tsx` (123), `annotate.browser.test.tsx` (126), `tables.browser.test.tsx` (120): the same treatment, keeping every assertion about what the run does.
  An assertion of the end state before Play can no longer be made on a coarse pointer; each one dropped must still be made under reduced motion in the same file, added there if absent. The hand-off lists each changed case with what it asserted before and after. No case that runs on a fine pointer changes; "Pause holds the script where it is and Play continues it from there" (719) is a fine-pointer case and stays as it is.
- New test cases (browser tests in `demo-pointer.browser.test.tsx` unless noted):
  1. On a coarse pointer the island waits in its start state, plays when half in view, renders no arrow, and ends in the server's state with Replay.
  2. On a coarse pointer each press sends the ring out from inside the pressed control's box.
  3. On a held clock a coarse run's click step ends exactly `moveMs + pressMs` after it starts, and not 1 ms earlier, so a script keeps its length without an arrow (`gsapCursor` runs on GSAP's ticker, so the two pointers can't be compared on one clock).
  4. The captions of the fixture script, collected in order, equal the exact expected list, and the caption is null after the run.
  5. A step's `caption` replaces the accessible name; `''` does not.
  6. The caption is null after the reader takes over mid-type, after dispose, and after a script error; Replay clears it before the first new caption; and a step still in flight when the reader takes over reports no caption afterwards.
  7. Docked (`dock.docked` true): an island whose root is half in view while its stage is off screen waits; it plays once the stage is half in view. Not docked: the root decides, as today.
  8. `dock.docked` turning true mid-play shows the end state and the demo comes back `done`. Docked with a null stage ref, the root decides and one warning names the island.
  11. A reader's click on an island control before the motion tools have loaded keeps their change: once they load, the island isn't reset and the control reads Replay. Without that click, the island resets as before.
  9. `caption.test.ts` (project `site`): `captionFor` for a button named by its text, a checkbox named by its label, a textbox clicked with a value, a typed step, a drag on a slider named by `aria-label`, an override, and an unnamed element.
  10. `script.test.ts`: the builders carry `caption`, and a captioned script compiles to the same timeline as an uncaptioned one.
- Mutations: the tap ring starts from where the target was when the travel began (move the target during the travel); the caption isn't cleared when the reader takes over; `watched` stays the root when docked; a step's `caption` is ignored; a coarse pointer still waits for Play.
- Decisions already made: autoplay on coarse pointers; no arrow on coarse; captions come from accessible names; each island says whether it is docked.
- Out of scope: `DemoPlaybar.tsx` and `demo-playbar.css` (lane b); any island component; scrolling the page; any change to what a fine-pointer run does or renders.
- Done when: `bun run test -- --project site-browser apps/site/src/components/shared/demo-pointer/demo-pointer.browser.test.tsx apps/site/src/components/landing/desk/desk.browser.test.tsx apps/site/src/components/landing/refine/refine.browser.test.tsx apps/site/src/components/landing/annotate/annotate.browser.test.tsx apps/site/src/components/landing/tables/tables.browser.test.tsx apps/site/src/components/landing/publish/publish.browser.test.tsx --maxWorkers=4`, `bun run test -- --project site apps/site/src/components/shared/demo-pointer`, `bun run lint` and the typecheck pass.

#### Lane b brief

- Goal: the docked bar as a presentational component: given a player it shows the demo control and the caption, and sticks to the bottom of the viewport while its container crosses it.
- Interface: `DemoPlaybar({ player, className })` from the contracts. It reads `player.docked`, `player.status` and `player.caption` and renders `<DemoControl player={player} />`. It imports `demo-playbar.css`.
- Behavior:
  - Renders nothing unless `player.docked` and `player.status !== 'still'`.
  - The whole bar carries `CONTROL_ATTRIBUTE` (from `controller.ts`), so a tap anywhere on it, the caption included, never counts as the reader taking over the demo.
  - A `div.demo-playbar` with the control first, then the caption region, which is `aria-hidden="true"` (the real control carries the semantics) and empty when the caption is null.
  - A `type` caption: the label in `text-label` `ink-2`, then the text in a box drawn like `.demo-input` (hairline `line-control`, `canvas`, 28px tall) followed by a caret, an `accent` 1.5px rule. Long text keeps its end and the caret in view and clips its start; it never wraps or widens the bar.
  - A `press` or `drag` caption: the label as a chip drawn like a pressed `.demo-option` (ink fill, canvas text), truncated with an ellipsis when it doesn't fit.
  - The bar: `position: sticky; bottom: 0`, `z-1` so it covers the chart it overlaps and stays under the pointer's ring (`z-2` in demo-pointer.css), `canvas` background, a `line-strong` top hairline, 12px side padding, a bottom padding of `env(safe-area-inset-bottom)` on top of its own, and a control at least 44px tall at every pointer type. No shadow, tint, radius on the bar, gradient or transition (DESIGN.md "Do not").
- Entry points: the one component; it has no state and no effects.
- Invalid inputs: a caption with an empty label or empty text still renders its box without collapsing the bar's height; a label of 200 characters stays on one line.
- Test cases (`demo-playbar.browser.test.tsx`, with player objects built in the test and `src/styles/global.css` imported):
  1. Not docked, or `still`: nothing renders, in the DOM or the accessibility tree.
  2. Docked in `waiting` and `playing`: the button is "Pause demo"; `paused`: "Play demo"; `done`: "Replay demo"; pressing it calls the matching player method once.
  3. A `type` caption shows its label and text; with a 120-character text in a 320px-wide container the caret's right edge is inside the bar and the bar is no wider than its container.
  4. A `press` caption shows its label as the chip; a `drag` caption does too.
  5. The caption text is absent from the accessibility tree while the button is present.
  6. The bar's height is the same with a null caption, a `type` caption and a `press` caption, and the button is at least 44px tall.
  8. The same holds when that block is one item of a CSS grid with a second item under it, the shape the islands have: the bar is the last child of the block that holds a tall chart stand-in, and it sticks while that block crosses the viewport's bottom.
  9. The bar's root element has the control attribute, and its caption region is inside it.
  7. Inside a 1,400px-tall block container in a scrolling page, with the container's top in view and its bottom below the fold, the bar's bottom edge is at the viewport's bottom; scrolled to the container's end, the bar sits at the container's bottom edge.
- Mutations: the bar renders when `docked` is false; the caption shows the start of a long text and pushes the caret out of the bar; the caption region is readable by assistive technology; the bar is `static` instead of `sticky`; only the button, not the bar, carries the control attribute.
- Decisions already made: the bar is always sticky while docked; no idle description text; no icon in the button (DESIGN.md forbids unicode icons, and the control is the site's `.btn .btn-sm`).
- Out of scope: mounting the bar in any island, the hook, captions' wording, animation of any kind.
- Done when: `bun run test -- --project site-browser apps/site/src/components/shared/demo-pointer/demo-playbar.browser.test.tsx --maxWorkers=4`, `bun run lint` and the typecheck pass, and the lane has looked at the bar rendered at 360px in both themes.

### Phase 2: every pointer-driven section docks on a stacked layout

Demo: at 375 by 812 and 360 by 640, the hero, data, refine, annotate and tables demos each play by themselves with the bar pinned under the chart and its caption following the script.
Depends on: phase 1
Scaffold: 8e46e3d33ae5704f4e68b18abec2de2a140c0cd1

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | `apps/site/src/components/landing/desk/`, `apps/site/src/landing/desk.ts` | | | gpt-6.1-sol | running | foreman/ml-2a | |
| b | M | `apps/site/src/components/shared/DemoDesk.tsx`, `apps/site/src/components/shared/demo-desk.css`, `apps/site/src/components/landing/refine/`, `apps/site/src/components/landing/annotate/`, `apps/site/src/landing/refine.ts`, `apps/site/src/landing/annotate.ts` | | | gpt-6.1-sol | running | foreman/ml-2b | |
| c | M | `apps/site/src/components/landing/data/`, `apps/site/src/landing/data.ts` | | | gpt-6.1-sol | running | foreman/ml-2c | |
| d | S | `apps/site/src/components/landing/tables/`, `apps/site/src/landing/tables.ts` | | | gpt-6.1-terra | running | foreman/ml-2d | |

#### Docking an island (every phase 2 lane)

Each lane does these five things to its island, and tests them in the island's own browser test file with the real island, real charts and the real player:

1. Work out `docked` (below) and pass `dock: { stageRef, docked }` to `useDemoPointer`, where `stageRef` is on the block that already holds the chart. No new wrapper element, at any width: the desktop DOM stays as it is.
2. Render `<DemoPlaybar player={player} />` as the last child of that block, and render the panel's own `<DemoControl>` only while `!player.docked`, so an island has exactly one demo control at every width.
3. Keep the stage's top edge still while docked: from the start state to the end of the run, the distance from the island's top to the stage's top doesn't change.
4. Give a step a `caption` where the control's accessible name reads badly in the bar, and leave the rest derived.
5. Correct every doc comment in its files that still says a coarse pointer shows the end state until Play.

Shared test cases, at `page.viewport(375, 812)` unless noted, each restoring the viewport when it ends:
- D1. Docked: the island has one demo control and it is inside the bar's block with the chart; at 1280 wide there is no bar, and the control is where it is today.
- D2. Docked, a full run on a held clock: the captions the bar showed, in order (recorded with `recordBarCaptions(page.getByRole('group', { name: 'Demo controls' }))` from `apps/site/src/test/landing-demo.ts`, never by CSS class and never by calling `captionFor`), equal the exact expected list for this island's script (written out in the test from the script's data), and the bar shows no caption once the run ends.
- D3. Docked: scrolled so the island's controls are in view and its chart is not, the island stays in its start state; scrolled so the chart is half in view, it plays. (Lane 1/a's case 7 on the real island; it fails if the stage ref is on the wrong element.)
- D4. Docked: the stage's top offset inside the island, read at every caption change through a run, is one value.
- D5. At 360 by 640, docked, mid-run: the bar's bottom edge is at the viewport's bottom while the chart's top is in view, the page has no horizontal scroll, and the bar's control is at least 44px tall.
- D6. A fine pointer at 1280: the island's existing fine-pointer cases pass unedited.

Mutations every lane's tests must catch: the stage ref on the island's root; both the bar and the panel control rendered when docked; the bar rendered as a sibling of the chart's block instead of inside it; a caption override dropped.

Each lane also looks at its section in the dev server (`bun run --cwd apps/site dev`) at 375 by 812 and 360 by 640, in both themes, through a full run, and says in its hand-off what it saw and changed.

#### Lane a brief

- Goal: the hero desk docks on a stacked layout: the bar sits in the paper under the chart, the desk plays when the paper is in view, and the inspector keeps one height across its tabs so nothing under the chart jumps when the script opens Refine.
- Interface: `useDemoPointer(root, DESK_SCRIPT, handlers, { label, timing, dock })`. The stage is `.desk-paper`. `docked` is measured, because the desk stacks by container query (desk.css, `@container (min-width: 56.25rem)`) and no viewport query matches it: a hook in `landing/desk/` (its own file) that watches the desk with a `ResizeObserver` and is true while `.desk-side`'s top is at or below `.desk-paper`'s bottom. False on the server.
- Behavior: the five docking steps. The bar goes after the still note inside `.desk-paper`; the paper's padding stays around the chart, and the bar spans the paper's width edge to edge. `DeskInspector`'s `control` slot gets the control only while not docked, and `.desk-foot` keeps its layout with Undo alone. While stacked, both tab panels take the taller panel's height: they share one grid cell and the inactive one is hidden from sight and from assistive technology (`visibility: hidden` over the `hidden` attribute's `display: none`, inside the stacked layout only), so `resolveTarget` and the tests still treat it as hidden.
- Entry points: `HeroDesk` (render, the player's `reset` and `showEnd`, `chart.state` changes that swap the still for the live chart, which must not move the bar), `DeskInspector` (both panels, the foot), `desk.css` (both container-query branches), `Desk.astro`'s server render (unchanged markup).
- Invalid inputs: a desk frame exactly at the breakpoint, and one resized across it mid-run (the demo ends in its end state and reads Replay, with one control throughout).
- Test cases: D1 to D6 with the desk's frame at 335px wide for docked and 900px for side by side, plus: H1. Stacked, the inspector's height is the same with Chart type selected and with Refine selected, and the hidden panel's controls are absent from the accessibility tree. H2. Side by side, the inspector's markup and the tab panels' `hidden` behavior are as today. H3. The frame widened from 335px to 900px mid-run: the end state, Replay in the inspector's foot, no bar. H4. The expected captions (D2) are: "Grouped column", "Line", "Refine", the Title field with its start text, each prefix of the typed title, then "Highlight Amazon".
- Mutations: the shared four, plus: `docked` from a viewport media query (fails at a 900px frame inside a 1280 viewport and a 335px frame inside it); the inactive panel left at `display: none` when stacked.
- Decisions already made: `docked` starts null, is measured once in a layout effect on mount and then follows the ResizeObserver, so the player never starts undocked on a phone and restarts; measure, don't query; one control per island; no compact chart here (phase 4 does that).
- Out of scope: the chart's height or drawing, the script's steps and timing, `shared/` files.
- Done when: `bun run test -- --project site-browser apps/site/src/components/landing/desk/desk.browser.test.tsx --maxWorkers=4`, lint and the typecheck pass.

#### Lane b brief

- Goal: the shared desk that refine and annotate use docks below 1024px: the bar sits in the stage under the chart, and the panel's control goes away while it does.
- Interface: `RefineDemo` and `AnnotateDemo` pass `dock: { stageRef, docked: useMediaQuery('(max-width: 1023.98px)', false) }`, with the `stageRef` that `useMeasuredStage` returns (the `.demo-stage` element). `DemoDesk` renders the bar as the last child of `.demo-stage`, after the still note, and the `.demo-actions` control only while `!player.docked`.
- Behavior: the five docking steps. The bar must not change what `useMeasuredStage` measures or where `PartTargets` sit: the part targets stay on the drawn chart's parts with the bar present, at the stage's `minHeight` and after a redraw. On annotate, a run's note drag ends where it does today.
- Entry points: `DemoDesk` (before the chart draws, drawn, failed), `RefineDemo` and `AnnotateDemo` (the hook call, `settle`'s `flushSync(measure)`), `demo-desk.css` (the stacked and `lg` branches), `useMeasuredStage`'s consumers.
- Invalid inputs: a viewport resized across 1024px mid-run (end state, Replay, one control); a failed chart (the still note shows, the bar still docks).
- Test cases: D1 to D6 in both `refine.browser.test.tsx` and `annotate.browser.test.tsx`, plus: B1. Docked, after a run, each part target's box still covers the part it names (the test presses "Select the title" and the Title field appears). B2. Annotate, docked: the note's drag caption shows while it drags, and the note ends at the same offset as in the existing fine-pointer case. B3. The expected captions for refine are "Select the title", the Title field empty then each prefix of the typed title, "Select the vertical axis", then the axis title field the same way; for annotate, the highlight target, the point target, the note's Text field typed, then the note's drag.
- Mutations: the shared four, plus: the bar rendered before the chart's host inside the stage (part targets shift down by its height).
- Decisions already made: below 1024px is this desk's stacked layout (`lg:grid-cols-12` in demo-desk.css).
- Out of scope: chart heights, `REFINE_CHART_SIZES` and annotate's sizes, the scripts' steps.
- Done when: `bun run test -- --project site-browser apps/site/src/components/landing/refine/refine.browser.test.tsx apps/site/src/components/landing/annotate/annotate.browser.test.tsx --maxWorkers=4`, lint and the typecheck pass.

#### Lane c brief

- Goal: the data demo docks below 1024px, where its chart sits between the suggestions and the text fields: the bar sits in the output block under the chart, the head's control goes away, and the chart's top doesn't move while the script fills in the table and the suggestions above it.
- Interface: the stage is `.data-output` in `PastePanel` (it takes the ref as a prop). `docked` is `useMediaQuery('(max-width: 1023.98px)', false)`. The bar is the last child of `.data-output`, after the paper.
- Behavior: the five docking steps. Today the run starts from an empty paste box with no suggestions and an empty 16rem paper, so on a phone the paper's top drops when the suggestions arrive. While docked, the suggestions block reserves the height the sample's suggestions take at that width from the start of the run, measured from the rendered list and not a hard-coded number, and gives it back once the reader takes over and pastes a table with fewer suggestions. The paper keeps its empty and drawn heights as they are; only its top must hold. Captions: each table edit is captioned with its party (`click(..., { caption: party })` then `type(..., seats, { caption: party })`), so the bar reads "Conservatives" then "Conservatives 98" and not the paste box's label; the other steps keep their derived names.
- Entry points: `DataDemo` (render, `reset`, `showEnd`, the tab switch, which hides the paste panel with its stage and bar), `PastePanel` (empty, refused and read pastes; the suggestions' reveal), `data.css` (the stacked and `lg` branches, where `.data-output` is `lg:sticky`), `Data.astro`'s server render.
- Invalid inputs: a paste that can't be read and an empty paste while docked (the reserved height applies only while the script's run owns the island); the Search tab opened mid-run (the reader has taken over: no bar, since its panel is hidden, and the head has no control while docked, so check the island is left in a sound state with Replay reachable on returning to the Paste tab).
- Test cases: D1 to D6, plus: C1. Docked, start state: the suggestions block is as tall as it is with the sample's three suggestions shown. C2. Docked, after the reader takes over and clears the paste box, the block gives the reserved height back. C3. The expected captions (D2) are written from `DATA_SCRIPT`: "Use the sample table", "Bar", then for each `DATA_EDITS` entry its party and each prefix of its seats, "Column", the picked type's name, then the Title, Subtitle and Source fields typed. C4. At 1280 the output block is sticky at the top as today and has no bar.
- Mutations: the shared four, plus: the reserved height applied at 1280 too; the party caption on the click but not the type step.
- Decisions already made: the phone order stays paste box, suggestions, chart, fields (commit 568ebd5); the chart isn't moved above the paste box.
- Out of scope: the search panel, the script's steps and timing apart from captions, chart sizes.
- Done when: `bun run test -- --project site-browser apps/site/src/components/landing/data/data.browser.test.tsx --maxWorkers=4`, lint and the typecheck pass.

#### Lane d brief

- Goal: the tables demo docks below 1024px: the bar sits in the stage under the table, and the control under the table goes away while it does.
- Interface: `TablesDemo` adds a ref on its `.demo-stage` and passes `dock: { stageRef, docked: useMediaQuery('(max-width: 1023.98px)', false) }`. The bar is the last child of `.demo-stage`; `.tables-actions` renders its control only while `!player.docked` (the block is already `empty:hidden`).
- Behavior: the five docking steps. The table has no side-by-side layout, so docking here only moves the control under the thumb and adds the caption. The table's own search box and sort headers stay the reader's.
- Entry points: `TablesDemo` (render, `show('start')` and `show('end')`, which remount the table through `replay()`; the bar must survive both without moving), `tables-desk.css`.
- Invalid inputs: a viewport resized across 1024px mid-run.
- Test cases: D1 to D6, plus: T1. The expected captions (D2) are the search box with each prefix of `TABLE_SEARCH`, then the 2024 sort header's name twice. T2. Docked, after a run and a Replay, the stage holds one table and one bar.
- Mutations: the shared four.
- Out of scope: the table's spec, its stills, the script.
- Done when: `bun run test -- --project site-browser apps/site/src/components/landing/tables/tables.browser.test.tsx --maxWorkers=4`, lint and the typecheck pass.

### Phase 4: a compact chart pinned over the controls

Demo: at 375 by 812 and 360 by 640 the hero's chart stays at the top of the screen while the reader presses Chart type, Highlight and the Title field beneath it; then the same for refine and annotate.
Depends on: phase 2

A spike on main (2026-12-05, hero desk at 375 by 812 with `--desk-height-narrow: 330px` and the paper `position: sticky; top: 0`) showed that the mechanics work: OpenChart redraws at the short height by dropping the subtitle, the unhighlighted end labels and the source lines, no ancestor clips the sticky paper, and the whole inspector fits under it. It also showed what the lane has to fix: the three-line title and two-line legend leave a plot about 70 px tall with blank paper under it, and the inspector shows through the paper's margins while pinned.

Lane a is the sample. The orchestrator sends Riley a phone screenshot and a short recording of it and waits for a yes before lane b starts (the batch rule in `~/.claude/CLAUDE.md`).

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | `apps/site/src/components/landing/desk/`, `apps/site/src/landing/desk.ts` | | | gpt-6.1-sol | pending | | |
| b | M | `apps/site/src/components/shared/DemoDesk.tsx`, `apps/site/src/components/shared/demo-desk.css`, `apps/site/src/components/shared/demo-stills.ts`, `apps/site/src/components/landing/refine/`, `apps/site/src/components/landing/annotate/`, `apps/site/src/landing/refine.ts`, `apps/site/src/landing/annotate.ts` | | | gpt-6.1-sol | pending | | |

(Test cases and briefs written during phase 2. Lane b is dispatched only after the sample is approved.)

### Phase 3: agents on a phone, phone checks on the built page, and the rulebook

Demo: `bun run --cwd apps/site e2e` passes its mobile cases; the agents section at 375 by 812 shows the transcript's newest line and the chart together; the publish demo on a phone ends on a width it can show unscaled (its script resets to Desktop and ends there, which a 335px column shows at about a quarter size once it autoplays).
Depends on: phase 2

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | `apps/site/src/components/landing/agents/`, `apps/site/src/landing/agents.ts` | | | gpt-6.1-sol | pending | | |
| b | S | `apps/site/e2e/`, `DESIGN.md`, `apps/site/AGENTS.md` | | | gpt-6.1-terra | pending | | |
| c | S | `apps/site/src/components/landing/publish/`, `apps/site/src/landing/publish.ts` | | | gpt-6.1-sol | pending | | |

(Test cases and briefs written during phase 2.)

## Log

- 2026-12-05: audit at 375 by 812 on main (58bd2db). Play's distance from its chart's top: hero 1,107 px below, refine 664 below, annotate 948 below, data 778 above, tables 569 below. Chart heights: hero 661, data 598, refine 400, annotate 553, tables 535, publish 512.
- 2026-12-05: plan critique (opus devil's advocate), eight findings, all held and applied: the bar lives inside the chart's own block because a grid sibling can't stick; docking is a boolean the island computes, since the hero stacks by container query and `scrollbar-gutter` puts any viewport query off by a scrollbar; the nine coarse-pointer cases are listed with what each keeps; the equal-pace test measures the tap cursor on the clock; a textarea click captions as a press and stale captions are dropped; the whole bar is exempt from takeover and a press before the player exists counts as one; a docked island with no stage warns; the ring is measured at press time and sits above the bar. Added lane 3/c for publish's end width on a phone.
- 2026-12-05: Riley chose the caption bar over compact sticky charts, and autoplay on phones over tap to play. Later the same day Riley asked for the compact pinned chart as well on the highest-value demos if it can be high quality: phase 4, hero first as a sample.
- 2026-12-05: phase 1 lane reviews (opus): 1/b four findings and 1/a four findings, all held and fixed by the delegates in one follow-up each; no product bug in 1/a. Phase 1 boundary review: four findings, all held: the bar gets `role="group"` named "Demo controls" and a shared `recordBarCaptions` test helper; `index.ts` stops exporting `captionFor`; `DemoDock.docked` is `boolean | null` so an island that measures its layout holds the player until it knows; the folder's docs state the docking rules.
