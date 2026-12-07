# 27 Phase 1: the demo kit

> **Status:** DONE (2026-12-06), on `feat/demo-kit`. Built in four Codex runs (the move, the player, `editor-look/`, then state and the contract), each reviewed by opus. "As built" below records where the code differs from this design.
> **Product plan:** [README.md](README.md). **Next:** [02-landing-on-the-kit.md](02-landing-on-the-kit.md). **Experience:** [experience.md](experience.md).

Phase 1 moves the landing's demo code into one kit at `apps/site/src/demo/`, removes the duplication between islands, and adds what docs walkthroughs need: chapters, checkpoints, seek, paste, file drop, a no-autoplay mode, and one test contract. Readers see no change.

### As built (2026-12-06)

- Phase 2 upgrades OpenChart to 9.13.0. The temporary focus-restoration helper was removed; demos pass `{ focus: false }` through mount. The shared contract rejects every focus move, even one restored in the same step.

- No re-export files. The move updated every importer instead, because a re-export left at an old path breaks git's rename detection. Islands import the kit through `src/demo/index.ts`; kit files import each other directly.
- Metadata modules (`src/landing/*.ts`, later `src/docs-demos/**`) import `src/demo/authoring.ts`, a pure entry point. `site-boundary.test.ts` walks their runtime imports transitively and fails on React, GSAP, `@openstudio/mount`, `.tsx`, CSS or `src/demo/react/`, naming the chain.
- `FieldRow` was dropped: `DraftField` is the kit's text row, and nothing else would use it.
- `useDemoProject` takes `context` as a factory, `fieldCall(project, key, text)` and `fieldValue(project, key)`, and a `draftUndo` option (the hero's Undo drops an open draft). `apply` takes a call or a function of the latest project, and records nothing for `null` or an unchanged project. A refused checkpoint changes nothing and rethrows. `end()` may return a history, so the server-rendered Undo label survives.
- `DemoStill` adds no sizing of its own: none of the five still blocks reserved height on the still (the island root or the publish stage does). Per-chapter stills are React nodes for now; phase 3 needs a shape Astro can pass.
- `seek` returns a promise. Under reduced motion it moves `chapterIndex` without applying a checkpoint, for stepping through stills. Resuming from Pause sends a `play` event.
- The site carries the editor's size tokens in rem (`--spacing-control` 1.75rem and so on), so landing sizes don't change; `tokens.test.ts` converts at 16px. The site's `focus-ring` utility now reads `--focus-ring`.
- Sizes where the lookalikes still differ from the editor, kept for phase 2's pixel parity: chrome transition 150 vs 160 ms; inputs and options 14px vs 13px; Undo and checkbox rows 32px vs 28px; paste buttons 36px; the paste box 8 rows at 13/24 vs 12 rows at 12/16; publish's underlined width options vs the editor's filled segment.
- The mobile-landing merge keeps the player in the kit layout. Landing demos autoplay with a travelling arrow for every pointer. Docked desks start only when 85% of the whole island is in view. `autoplay: false` keeps `ready` and the end state until Play; autoplay seeks pause at their checkpoint. A refused seek preserves a resting status (including Replay after completion); an interrupted run waits for Play. Case 5 checks landing autoplay with the travelling arrow on every pointer, while walkthroughs wait for Play. Step captions feed the docked playbar independently of chapter captions and the optional frame footer. The frame also owns the compact pinned chart. Refine tracks the selection supplied at mount and synchronizes it before paint, clearing its end-state axis outline at the first settle.
- The site package declares its side effects (CSS, font registrations, config validation and browser entry scripts). Unused barrel exports then drop out, keeping ThemesCarousel’s static chunk graph free of chart code.

## What exists

The player is in `apps/site/src/components/shared/demo-pointer/` (1,518 lines without tests):

| File | Role |
| --- | --- |
| `script.ts` (144) | `DemoTarget {role, name}`; `DemoStep` union (`move`, `click`, `type`, `drag {by, ms}`, `wait`, `settle`); `DEFAULT_TIMING` (700 ms per move, 180 ms per press, 55 ms per character, 5 s settle timeout); `compileScript` (pure, unit-tested in Node) |
| `resolve-target.ts` (193) | A small `getByRole`. `DemoTargetError` when a target matches nothing or more than one element |
| `run-script.ts` (208) | `runScript` and `playStep`. Clicks dispatch an untrusted `MouseEvent`, with `data-demo-pressed` while pressed, and cancel `a[href]` navigation. `type` hands the island `{element, text, complete}` per character. `drag` hands `{element, x, y, complete}` once a frame, eased. `settle` races the island's promise against the deadline. `RunIsland = {type?, drag?, settle?}` |
| `pausable-clock.ts` (116) | `setTimeout` delays that pause and resume, cancelled with an `AbortSignal` |
| `cursor.ts` (179) | `gsapCursor` (aim at 55%/60% of the target, rest at 88%/90% of the island, press shrink, ring) and `silentCursor` |
| `controller.ts` (241) | `DemoStatus` = `still`, `ready`, `waiting`, `playing`, `paused`, `done`. Modes `auto` (fine pointer) and `manual` (coarse). `applyHolds` holds the demo when paused, offscreen or the tab is hidden. A trusted `pointerdown`/`click`/`keydown` ends it. `DemoHandlers = RunIsland & {reset, showEnd}` |
| `stage.ts` (145) | `watchStage` (half in view, tab visibility), `whenEntranceEnded` |
| `use-demo-pointer.ts` (134) | `useDemoPointer(rootRef, script, handlers, {timing, label})` returns `{status, playing, cursor, cursorRef, ringRef, play, pause, replay}` |
| `DemoPointer.tsx` (28), `DemoControl.tsx` (46), `demo-pointer.css` (38) | Cursor markup, Play/Pause/Replay button, styles |

Other shared files:

| File | Role |
| --- | --- |
| `DemoDesk.tsx` | Stage, still, part targets, panel, Undo, control and pointer. Props: `rootRef`, `stageRef`, `hostRef`, `sizes`, `hydrated`, `chartState`, `drawnHeight`, `targets`, `panelLabel`, `fields`, `undoLabel`, `onUndo`, `player`, `children` |
| `demo-history.ts` | `startHistory`, `record`, `undo`, `undoLabel`, `recordStep`, `playCalls`, `DemoScriptError` |
| `demo-stills.ts` | `StillId` `wide`/`narrow`, `STILL_WIDTHS` 880/335, `demoStills`, `chartHeightStyle` |
| `use-live-chart.ts` | Mounts through `mountVisualization`: `settle`, `draws`, `waitForEntrance` |
| Others | `part-targets.tsx`, `StillNote.tsx`, `UndoButton.tsx`, `DraftField.tsx`, `Tabs.tsx`, `tab-keys.ts`, `use-motion-tools.ts`, `use-media-query.ts`, `use-hydrated.ts`, `use-measured-stage.ts`, `demo-still.css`, `demo-desk.css`, `part-targets.css`, `still-note.css` |

Test helpers: `src/test/landing-demo.ts` (`region`, `browserMatches`, `preferReducedMotion`, `holdClock`, `playUntil`, `walkScript`) and `src/test/script-targets.ts`.

### Duplication this phase removes

| Duplicated | Where |
| --- | --- |
| Visibility gate, three versions | `stage.ts` `watchStage`; `ThemesCarousel.tsx:60` `useOnScreen`; the `@steamfield/ui` playback gate in AgentsDemo |
| Reduced-motion check, four styles | `useMotionTools`, also called a second time in `AnnotateDemo.tsx:49`; `useMediaQuery(MOTION_OK_QUERY)` in `AgentsDemo.tsx:53` and `ThemesCarousel.tsx:91`; CSS in `themes.css:160` |
| Play/pause control, three versions | `DemoControl`; the themes Pause button; AgentDemo's `controls="full"` |
| Drag, two engines | The runner's `drag` step; annotate's `note-drag.ts:35` plus `use-note-drag.ts`. Annotate tweens a note offset in chart coordinates from a start to an end it measures, moves the cursor itself with `gsap.set`, and mirrors pause through a status effect instead of the pausable clock. It exists because the runner's `drag` takes a fixed pixel `by` known when the script is written |
| Still markup, five copies | `HeroDesk.tsx:107`, `DataDemo.tsx:131`, `DemoDesk.tsx:66`, `TablesDemo.tsx:92`, `PublishFrame.tsx:203` |
| `[data-demo-pressed]` style, four copies | `desk.css:186`, `data.css:115`, `demo-desk.css:94`, `publish.css:89` |
| State hooks of one shape | `use-refine-state.ts:35`, `use-annotate-state.ts:27`, `desk-state.ts` (`applyCall`, `startDesk`, `endDesk`) |
| Start and end functions | `startDesk`/`endDesk`, `startData`/`endData`, `refineStart`/`refineEnd`, `annotateStart`/`annotateEnd`, `START_PROJECT`/`END_PROJECT` |
| Draft-then-commit typing | HeroDesk (`:89-92`), Refine (`dataset.field` routing), Annotate |
| Selection focus | OpenChart 9.13.0 and mount accept `{ focus: false }`; demos select without moving focus or interrupting a reader’s scroll |
| Scheduling outside the clock | `table-search.ts:34`'s 1.5 s `setTimeout` deadline; `use-reveal-again.ts:22` frame waits |
| Fast test timing | `QUICK` in `desk.browser.test.tsx:38` and `data.browser.test.tsx:41`; only HeroDesk and DataDemo accept a `timing` prop |
| `demoInteracted` | Defined in `lib/events.ts:11`; nothing fires it |

## Lanes and file ownership

Two lanes, in order: 1b starts after 1a lands, because both touch `demo-desk.css`, `DraftField`, `UndoButton` and the barrel.

**Commit 0, before 1a.** Split `demo-desk.css` into:
- `demo-desk.css`: pressed, pointer and still rules (to 1a)
- `editor-look.css`: `.demo-input`, `.demo-option`, `.demo-undo` (to 1b)

**Lane 1a** owns:
- `src/demo/` except `editor-look/`
- `src/test/landing-demo.ts` and `src/test/script-targets.ts` (moved)
- importers of the moved files (import lines only)

**Lane 1b** owns:
- `src/demo/editor-look/`, adding files only
- `src/styles/tokens.test.ts`
- the `editor-look` exports line in `src/demo/index.ts`

## 1a. Player, state and test contract

### Layout

```
apps/site/src/demo/
  index.ts                 the only import path for islands and docs
  player/                  no React, no site imports (D2)
    script.ts              + chapter(), paste(), dropFile(); drag `by` may be a function
    chapters.ts            chapter boundaries, caption and checkpoint lookup
    run-script.ts          + paste/drop handlers; drag resolves `by` at run time; start index `from`
    pausable-clock.ts
    cursor.ts              + carry(file) for dropFile's file icon
    controller.ts          + autoplay option, seek(), onEvent, onChapter, page-level single play;
                           play() after a seek skips reset; forwards paste and drop
    stage.ts
    resolve-target.ts
  react/
    use-demo.ts            replaces use-demo-pointer.ts
    DemoPointer.tsx  DemoControl.tsx  DemoStill.tsx  DemoFrame.tsx
    use-motion-tools.ts  use-media-query.ts  use-hydrated.ts  use-measured-stage.ts
    use-live-chart.ts  part-targets.tsx  StillNote.tsx
  state/
    use-demo-project.ts    replaces use-refine-state, use-annotate-state, desk-state's hook part
    demo-history.ts        moved
    bind-field.ts
  styles/
    demo.css               pressed, pointer, ring, still (one copy of each)
  registry.ts              demo id -> metadata module and island loader
  test/
    describe-demo.ts       the contract
    timing.ts              FAST_TIMING
    landing-demo.ts  script-targets.ts   moved from src/test/
```

Files move with `git mv`, and importers are updated in the same commit.

### Types and APIs

```ts
// player/script.ts
export type DemoTarget = { role: string; name: string | RegExp; proxy?: string };
//   proxy: why this target is a site-laid button over the chart, e.g. 'chart part'. D6 skips it.

export type DemoStep =
  | { kind: 'move'; target: DemoTarget }
  | { kind: 'click'; target: DemoTarget }
  | { kind: 'type'; target: DemoTarget; text: string }
  | { kind: 'drag'; target: DemoTarget; by: DemoOffset | ((element: HTMLElement) => DemoOffset); ms: number }
  | { kind: 'paste'; target: DemoTarget; text: string }
  | { kind: 'dropFile'; target: DemoTarget; file: DemoFile }
  | { kind: 'wait'; ms: number }
  | { kind: 'settle' };

export type DemoFile = { name: string; type: string; text?: string; rows?: Record<string, unknown>[] };
//   rows: a fixture parsed ahead of time (XLSX), since the real reader is editor-only.

export type DemoChapter = {
  caption: string;              // 25 words or fewer (checked by describeDemo for walkthroughs)
  steps: readonly DemoStep[];
  checkpoint: DemoCheckpoint;   // the state at the START of this chapter
};

export type DemoCheckpoint = {
  calls: readonly OperationCall[];       // applied to the demo's start project, in order
  ui?: Readonly<Record<string, string>>; // active tab, selected part, open section, dialog
};

export function chapter(caption: string, steps: readonly DemoStep[], checkpoint: DemoCheckpoint): DemoChapter;
export function paste(target: DemoTarget, text: string): DemoStep;
export function dropFile(target: DemoTarget, file: DemoFile): DemoStep;

// A script is either a flat step list (the landing, one implicit chapter) or chapters (docs).
export type DemoScript = readonly DemoStep[] | readonly DemoChapter[];
export function compileScript(script: DemoScript, timing?: Partial<DemoTiming>): DemoTimeline;
// DemoTimeline gains `chapters: { caption; startStep; startMs; checkpoint }[]`.
// DemoTiming gains `chapterHoldMs` (default 600; 0 on the landing).
```

`OperationCall` comes from `src/lib/studio-demo.ts`. `player/` imports only its type, which keeps it free of runtime site imports (D2). If the move to `@steamfield/ui` happens later, it becomes a generic parameter.

```ts
// player/run-script.ts
export type RunIsland = {
  type?: (typing: DemoTyping) => void;
  drag?: (dragging: DemoDragging) => void;
  paste?: (pasting: { element: HTMLElement; text: string }) => void;
  drop?: (dropping: { element: HTMLElement; file: DemoFile }) => void;
  settle?: () => Promise<unknown>;
};
```

`drag` with a function `by` asks the island for the offset once the pointer reaches the target. This covers annotate's measured note drop. The runner keeps owning the cursor, the clock and pausing, so `note-drag.ts` and the pause mirroring in `use-note-drag.ts` go away in phase 2. Annotate's `drag` handler maps the pixel offset to a note offset, as `PublishFrame`'s maps it to a width.

`paste` and `dropFile` move the pointer to the target and press it, then call the island's handler. They don't dispatch untrusted `ClipboardEvent`s or `DragEvent`s: those have no default action, and the handlers are site code anyway (D1). `dropFile` also draws a small file chip that travels with the cursor from outside the frame (`cursor.carry`), which `silentCursor` skips.

```ts
// player/controller.ts
export type DemoEvent =
  | { kind: 'play' | 'pause' | 'replay' | 'done' | 'takeover' }
  | { kind: 'seek'; chapter: number }
  | { kind: 'error'; message: string };

export type ControllerOptions = {
  // ...today's options, plus:
  autoplay: boolean;                 // landing true; docs false (D3)
  onEvent?: (event: DemoEvent) => void;
  onChapter?: (index: number) => void; // each chapter start, played or sought; drives the step list and live region
  applyCheckpoint: (checkpoint: DemoCheckpoint) => Promise<void>; // resolves after the redraw
};

export type DemoController = {
  play(): void; pause(): void; replay(): void;
  seek(chapter: number): void;       // see below
  readonly chapterIndex: number;
  dispose(): void;
};
```

`seek(i)` does four things in order:

1. Aborts the running script, without counting as a takeover.
2. Awaits `applyCheckpoint(chapters[i].checkpoint)`, which applies the calls in one step and draws the chart once.
3. Places the cursor at the chapter's first target, without travel.
4. Sets the status to `ready`, positioned at chapter `i`.

Two changes to today's code make this work. `runScript` gains a start index (`runScript(steps, island, { from })`), so play after a seek starts at the chapter's first step instead of step 0. And `play()` from `ready` stops calling `reset` when the controller is positioned by a seek: today `play` from `ready` always resets (`controller.ts:206-210`), which would throw the checkpoint away. Replay still resets and starts from chapter 0. Both get player tests.

The controller also forwards `paste` and `drop` to the island. Today it passes only `type`, `drag` and `settle` through to `runScript` (`controller.ts:133-137`), so a new step kind with a handler needs that list extended, or the step would run with no handler.

It ignores the stage hold, because the click that called it may have scrolled the page. It never replays earlier steps: that would cost a clamped `setTimeout` per typed character and a redraw per keystroke, show visible flicker, and could stall under `applyHolds` (`controller.ts:104`).

There is one visible, playing demo per page. A module-level set of controllers lets `play()` pause another playing controller only when its stage is neither offscreen nor hidden. Landing runs held by their stage keep their automatic hold and resume when the reader returns, without a reader `pause` event. The guard rechecks viewport geometry so a fast scroll cannot turn a pending observer update into a reader pause.

```ts
// react/use-demo.ts
export function useDemo(
  rootRef: RefObject<HTMLElement | null>,
  script: DemoScript,
  handlers: DemoHandlers & { applyCheckpoint?: (c: DemoCheckpoint) => Promise<void> },
  options?: { id: string; timing?: Partial<DemoTiming>; autoplay?: boolean; label?: string },
): DemoPlayer;

export type DemoPlayer = {
  status: DemoStatus; playing: boolean; cursor: boolean;
  cursorRef: RefObject<HTMLDivElement | null>; ringRef: RefObject<HTMLDivElement | null>;
  play(): void; pause(): void; replay(): void;
  chapters: readonly { caption: string }[];  // empty for a flat landing script
  chapterIndex: number;
  seek(chapter: number): void;
};
```

`useDemo` wires `onEvent` to `demoInteracted` from `lib/events.ts`, with `{ demo: id, page: location.pathname, action }`. It does this in `react/`, never in `player/`.

```ts
// state/use-demo-project.ts
export function useDemoProject(options: {
  start: () => StudioProject;           // the script's start state
  end: () => StudioProject;             // the server-rendered end state
  context: OperationContext;            // from demoContext()
}): {
  project: StudioProject;
  apply(call: OperationCall): RecordResult;   // through demo-history's record(): real Undo label
  undo(): void;
  undoLabel: string | null;
  draft(key: string, text: string): void;      // live preview without a history step
  commit(key: string): RecordResult;          // one history step
  reset(): void;                               // start()
  showEnd(): void;                             // end()
  applyCheckpoint(checkpoint: DemoCheckpoint): Promise<void>;
};

// state/bind-field.ts
export function bindField(
  project: ReturnType<typeof useDemoProject>,
  fieldFor: (element: HTMLElement) => string | null,  // element -> draft key; null: not ours
): NonNullable<RunIsland['type']>;
```

`DemoStill` renders the build-time stills (`demoStills`, `chartHeightStyle`) with reserved height, and the alt text. For walkthroughs it takes one still set per chapter (see phase 3).

`DemoFrame` takes the props `DemoDesk` takes today, plus optional `chapters`, `chapterIndex`, `onSeek` and `footer`. `DemoDesk` becomes a thin wrapper over it, so refine and annotate change only their imports in phase 2.

### New capabilities in phase 1, and when the rest arrive

| Capability | Phase | First user |
| --- | --- | --- |
| Chapters, checkpoints, `seek` | 1 | Phase 3 sample walkthrough (W1) |
| `autoplay: false`, one playing demo per page | 1 | Every docs walkthrough |
| `paste` | 1 | DataDemo (phase 2), W1, W2 |
| `dropFile` | 1 | W3 |
| `drag` with a measured `by` | 1 | AnnotateDemo (phase 2), W10 |
| `onEvent` and `demoInteracted` | 1 | Landing and docs |
| `hover(target)` | 5 | W5 (column hover card) |
| `scrollWithin(target, offset)` | 6 | W7 (gallery) |
| `press(target, keys)` | When a walkthrough needs a key; none does in the catalog today | none |
| `selectText(target, start, end)` | Same | none |

Each later step is a step builder in `script.ts`, a case in `playStep`, and one player test.

### Player tests (added to `demo-pointer.browser.test.tsx`, which moves to `src/demo/test/`, beside the contract it shares helpers with)

Existing cases stay unchanged (`:357-756`, plus press ring `:868`, drag `:900`, `resolveTarget` parity `:923`). New cases, each seen failing once by breaking the behavior:

1. A chaptered script reports `chapterIndex` as it crosses each boundary, and holds `chapterHoldMs` between chapters.
2. `seek(2)` applies checkpoint 2 once (one `applyCheckpoint` call, one redraw), plays no earlier step, and leaves status `ready` at chapter 2. Play then runs chapter 2's steps only.
3. `seek` while offscreen still applies the checkpoint (the stage hold doesn't block it).
4. `seek` during a play aborts the run without counting as a takeover. A later Play works.
5. With `autoplay: false`, a fine pointer in view stays `ready` until Play is pressed.
6. Two demos on one page: Play on the second pauses the first.
7. `paste` calls the island's `paste` handler once with the full text, after the pointer reaches the target, and dispatches no `paste` DOM event.
8. `dropFile` calls `drop` once with the file, and `silentCursor` draws no chip.
9. A `drag` whose `by` is a function calls it once, after travel, with the target element, and pausing mid-drag holds both the cursor and the handler's frames.
10. `onEvent` receives `play`, `pause`, `seek`, `takeover`, `done` and `error` in the right order for a scripted run.
11. `compileScript` (Node) adds `chapterHoldMs` between chapters and none on a flat script; it throws a `RangeError` for an empty chapter.

### The `describeDemo` contract

`describeDemo(entry)` runs the same browser cases for every registered demo, the way `describeChartStore` (`packages/library/test/describe-chart-store.ts`) runs one contract over every store. A demo's own test file calls it, then adds that demo's specific cases.

| # | Case | Applies to |
| --- | --- | --- |
| 1 | Every non-proxy target resolves at every step (`walkScript`). Proxy targets resolve inside the island | All |
| 2 | A full play under `FAST_TIMING` ends with the same project, Undo label and visible field values as the server-rendered still | All |
| 3 | For each chapter `k`, `seek(k)` produces the same project, UI state and live chart as playing chapters `0..k`; under reduced motion, so do chapter `k`'s step button and Next and Back from its neighbors | Chaptered |
| 4 | Reduced motion: the live end state shows, with no pointer and no Play | All |
| 5 | Every pointer gets the travelling arrow: landing autoplays, docked desks start at 85% of the whole island in view, and walkthroughs wait for Play | All |
| 6 | A trusted click or key ends the script; the island stays usable and its live controls run real operations | All |
| 7 | Playing never moves focus, scrolls the page, navigates or downloads | All |
| 8 | `autoplay: false`: nothing plays until Play, and a second demo's Play pauses the first | Docs |
| 9 | 5 to 9 chapters, each caption 25 words or fewer | Docs walkthroughs |
| 10 | The registry metadata's captions equal the script's captions (the Markdown export reads the metadata) | Chaptered |

### The registry

```ts
// demo/registry.ts
export type DemoEntry = {
  id: string;                                // 'landing/hero', 'docs/add-data/paste-a-table'
  kind: 'landing' | 'walkthrough' | 'transcript';
  meta: () => Promise<DemoMeta>;             // pure module: captions, checkpoints, stills spec; Node-safe
  island: string;                            // component name, for the build test's island check
};
export type DemoMeta = { title: string; chapters: readonly { caption: string; checkpoint: DemoCheckpoint }[] };
```

Metadata modules live in `src/landing/<id>.ts` (landing, as today) and `src/docs-demos/<section>/<id>.ts` (walkthroughs). They import only step builders, `OperationCall` types and data. The build reads them in Node for the Markdown export and the per-chapter stills, so they must never import React, GSAP or the DOM. `src/site-boundary.test.ts` gains that rule.

### Done when

- The player test passes, with the new cases.
- `describeDemo` runs against a two-chapter fixture demo in `src/demo/test/fixture/`, and each contract case was seen failing once.
- The landing's per-island browser tests pass with only import lines changed.
- `bun run lint`, `bun run --cwd apps/site check` and `bunx vitest run --project site-browser src/demo` pass.

## 1b. `editor-look/`

One module of site-written editor chrome, built from the site's tokens. `W` is `apps/web/src`.

| Component | Moved from or replacing | Imitates (editor file) | Role and name it must have |
| --- | --- | --- | --- |
| `Tabs` | `components/shared/Tabs.tsx` + `tab-keys.ts` | `W/ui/Tabs.tsx` | `tablist`/`tab`, with the editor's tab names |
| `UndoButton` | `components/shared/UndoButton.tsx` | `W/editor/HistoryButtons.tsx` | Keeps today's visible text as its name: `Undo: <label>` (label as core returns it, first letter not lowercased) or `Nothing to undo yet`. The editor's icon button is named `Undo` and lowercases the label in its tooltip; targets use `/^Undo\b/` to match both, and the landing's assertions stay unchanged in phase 2 |
| `DraftField` | `components/shared/DraftField.tsx` | `W/steps/DraftTextField.tsx` | `textbox "<label>"` |
| `CheckRow` | Highlight rows in hero, refine, annotate | `W/steps/visualize/refine/HighlightRows.tsx` | `checkbox "Highlight <series>"` |
| `SegmentedRow` | Publish width radios | `W/ui/Segmented.tsx` | `radiogroup` / `radio` |
| `InspectorPanel` | Panel shells in the three inspectors | `W/ui/Section.tsx` in the inspector | `region` or `group` named by the panel |
| `PasteBox` | `data/PastePanel.tsx` | `W/library/ImportBox.tsx` | `textbox "Your data"`, `button "Create chart"` |

Rules:

- Components take props only. No demo state lives inside them.
- Each file's header comment names the editor file it imitates, so a reader on either side can find the other.
- Where islands disagree, the editor's role wins. "Highlight X" is a checkbox in the editor (`HighlightRows.tsx:44`) and in the hero (`landing/desk.ts:82`), but a pressed button in refine and annotate (`RefineFields.tsx:70-78`, `landing/annotate.ts:81`). `CheckRow` is a checkbox, and phase 2 moves refine and annotate onto it.
- An `inert` prop renders `aria-disabled="true"` with the tooltip "Try this in the editor." This is for walkthrough takeover ([experience.md](experience.md)).
- Phase 1 builds only what the landing draws today. Later phases add the pieces [05-product-docs.md](05-product-docs.md) sizes, when their first walkthrough needs one.

### Size tokens

`apps/site/src/styles/tokens.test.ts` pins 13 colors today (L93-107). It gains the size tokens the lookalikes copy from `apps/web/src/styles/tokens.css:69-125`:

- `--control-h` (fine pointer)
- the `--type-*` sizes and line heights the lookalikes use
- `--icon`
- the focus-ring width
- the chrome transition duration

The site's values come from `global.css` `@theme`. Where the site has no such token today, 1b adds one with the editor's value, rather than hard-coding it in `editor-look.css`.

### Tests

- One browser test per component, of its role, name and states (enabled, inert, checked, pressed), queried the way the rules require.
- `tokens.test.ts`, seen failing on a changed size value.

### Done when

- The tests above pass.
- Nothing on the landing has changed: no island imports `editor-look/` until phase 2.

## The D1 cost record

These numbers were measured on 2026-12-05 to decide against a shared `packages/ui`. They're kept here so the decision can be revisited with the same yardstick:

| Measure | Value |
| --- | --- |
| Editor files importing `ui/` | 161 |
| `@utility` recipes in `apps/web/src/styles/app.css` the primitives use | 21. Most used: `h-control` 17, `type-body` 16, `type-caption` 13, `min-h-control` 12, `type-data` 11 |
| Commits touching `apps/web/src/ui`, 2026-11-27 to 2026-12-05 | 44 |
| Site lookalike code a package would replace | About 650 lines |
| Editor pieces a package couldn't share without `EditorProvider` | Inspector sections (40 of 47 files call `useEditor`), DataGrid, DataToolbar, TopBar, CanvasToolbar |

Revisit when either of these happens:

- The primitives get a second consumer outside the editor, such as an RFC 12 admin UI.
- D6 or a reader catches drift that the checks missed, twice.
