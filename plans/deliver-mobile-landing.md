# Plan: landing demos on a phone

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.1.4/shared/scripts/plan_graph.py
Started: 2026-12-05. Timebox: none. Landing branch: deliver/mobile-landing.
Gate: `bun run lint && bun run typecheck && (cd apps/site && bun run check) && bun run test -- --project site --project site-browser && (cd apps/site && bun run build && bun run e2e)` per phase; the repository's full gate (root AGENTS.md) once before the merge. Filtered tests: `bun run test -- --project site-browser <files> --maxWorkers=4` (`--project site` for `*.test.ts`). Typecheck: `bun run typecheck && (cd apps/site && bun run check)`.
Runner: plain commands; `rr run --host prod "<command>"` for the full gate and Linux-only failures.
Worktree setup: `bun install --frozen-lockfile`.
Progress: plan critiqued and scaffold committed; phase 1 lanes next.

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
    export type DemoDock = { stageRef: RefObject<HTMLElement | null>; docked: boolean };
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
Demo: `bun run --cwd apps/site dev`, open http://127.0.0.1:4321/ at 375 px wide with touch emulation: each demo plays by itself when its island is half in view, with a ring on each press and no arrow. The playbar is exercised by its own browser test until phase 2 mounts it.
Test cases: in the lane briefs below.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | `apps/site/src/components/shared/demo-pointer/script.ts`, `apps/site/src/components/shared/demo-pointer/script.test.ts`, `apps/site/src/components/shared/demo-pointer/caption.ts`, `apps/site/src/components/shared/demo-pointer/caption.test.ts`, `apps/site/src/components/shared/demo-pointer/resolve-target.ts`, `apps/site/src/components/shared/demo-pointer/run-script.ts`, `apps/site/src/components/shared/demo-pointer/controller.ts`, `apps/site/src/components/shared/demo-pointer/cursor.ts`, `apps/site/src/components/shared/demo-pointer/stage.ts`, `apps/site/src/components/shared/demo-pointer/use-demo-pointer.ts`, `apps/site/src/components/shared/demo-pointer/DemoPointer.tsx`, `apps/site/src/components/shared/demo-pointer/DemoControl.tsx`, `apps/site/src/components/shared/demo-pointer/demo-pointer.css`, `apps/site/src/components/shared/demo-pointer/demo-pointer.browser.test.tsx`, `apps/site/src/components/landing/desk/desk.browser.test.tsx`, `apps/site/src/components/landing/refine/refine.browser.test.tsx`, `apps/site/src/components/landing/annotate/annotate.browser.test.tsx`, `apps/site/src/components/landing/tables/tables.browser.test.tsx`, `apps/site/src/components/landing/publish/publish.browser.test.tsx`, `apps/site/src/test/landing-demo.ts` | contracts, `.claude/rules/testing.md`, `apps/site/AGENTS.md` | | gpt-6.1-sol | running | foreman/ml-1a | filtered tests, typecheck and lint pass |
| b | S | `apps/site/src/components/shared/demo-pointer/DemoPlaybar.tsx`, `apps/site/src/components/shared/demo-pointer/demo-playbar.css`, `apps/site/src/components/shared/demo-pointer/demo-playbar.browser.test.tsx` | contracts, `DESIGN.md`, `apps/site/src/components/shared/demo-desk.css` | | gpt-6.1-terra | running | foreman/ml-1b | filtered tests, typecheck and lint pass |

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

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | `apps/site/src/components/landing/desk/`, `apps/site/src/landing/desk.ts` | | | gpt-6.1-sol | pending | | |
| b | M | `apps/site/src/components/shared/DemoDesk.tsx`, `apps/site/src/components/shared/demo-desk.css`, `apps/site/src/components/landing/refine/`, `apps/site/src/components/landing/annotate/`, `apps/site/src/landing/refine.ts`, `apps/site/src/landing/annotate.ts` | | | gpt-6.1-sol | pending | | |
| c | M | `apps/site/src/components/landing/data/`, `apps/site/src/landing/data.ts` | | | gpt-6.1-sol | pending | | |
| d | S | `apps/site/src/components/landing/tables/`, `apps/site/src/landing/tables.ts` | | | gpt-6.1-terra | pending | | |

(Test cases and briefs written during phase 1.)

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
