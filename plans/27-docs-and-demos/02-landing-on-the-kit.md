# 27 Phase 2: the landing page on the kit

> **Status:** BUILT (2026-12-06) on `feat/demo-kit`: every island on the kit and registered, main's phone rework ported, parity captured against main `3b3cc0d` in `baseline/`. Lands on main after the full gate.
> **Product plan:** [README.md](README.md). **Previous:** [01-demo-kit.md](01-demo-kit.md). **Next:** [03-docs-platform.md](03-docs-platform.md).

The eight landing islands move onto the kit with no change a reader can see. They keep following `plans/archive/deliver-landing-site.md`, "Motion: demos that play themselves" (L105-155):

- play once when half in view
- the reader's first input takes over
- one Pause/Replay control
- no cursor on a coarse pointer
- the server-rendered end state under reduced motion

The fixes in `plans/archive/sprint-landing-polish.md` also stay: no layout jump on reset, and a redraw on every typed key.

## Baseline, before any change

Record these on `main` before the first lane starts, and keep them in each lane brief:

| What | How | Where |
| --- | --- | --- |
| Still and end state of each island | Playwright at 1280x800 and on Pixel 7, with the clock held, after a full play at `FAST_TIMING`. Run on the prod rr host (`rr run --host prod`) so fonts and scaling match CI | `plans/27-docs-and-demos/baseline/` (PNG files, committed) |
| Mid-script frames | For HeroDesk, DataDemo, RefineDemo and AnnotateDemo, one frame per `settle` step under `playUntil` | same |
| The landing played through | One screen recording at 1280x800, top to bottom | Sent to Riley as the sample before any lane starts (CLAUDE.md, batch media) |
| Test inventory | The test names and assertion counts of every `*.browser.test.tsx` under `components/landing/` and `shared/` | The phase 2 brief |

A small script, `apps/site/e2e/support/landing-baseline.ts`, takes the screenshots, so the same capture runs again after phase 2. It's a support script, not a spec, and isn't in the gate.

## Lanes

There are four lanes. Each owns its islands' folders under `components/landing/` and their `src/landing/<id>.ts` scripts. No lane edits `src/demo/`; a lane that needs a kit change stops and reports.

### Lane a: HeroDesk and DataDemo

| Change | Detail |
| --- | --- |
| State | `desk-state.ts`'s `applyCall`, `startDesk` and `endDesk` become `useDemoProject({ start, end })`. `DESK_SCRIPT_CALLS` stays: the server render uses it, and `end()` plays it |
| Typing | HeroDesk's `type` handler (`HeroDesk.tsx:89-92`) becomes `bindField`. The per-keystroke chart preview (`:73-76`) stays, now driven by `draft` |
| Fake selection | The title's `selecting` wash (`onTitleClick`, `desk.css:146`) stays local; the kit has no text-selection step yet |
| Data paste | `PastePanel` becomes `editor-look/PasteBox`. The script's typing into the paste box stays `type`: the landing types the table, which reads better than an instant paste. W1 and W2 use `paste` |
| Data typing | `DataDemo.tsx:105-121` branches on element type. The textarea branch (CSV row edit) stays a local handler; the inputs become `bindField` |
| Reveal | `use-reveal-again.ts` stays local; it's DataDemo's own entrance |
| Stills | `desk-still` (`HeroDesk.tsx:107-115`) and `data-still` (`DataDemo.tsx:131-145`) become `DemoStill` |
| CSS | `desk.css:186` and `data.css:115` pressed rules are deleted |
| Timing | The `timing` props stay; the tests' `QUICK` becomes `FAST_TIMING` |

### Lane b: RefineDemo and AnnotateDemo

| Change | Detail |
| --- | --- |
| State | `use-refine-state.ts` and `use-annotate-state.ts` are deleted in favor of `useDemoProject` |
| Fields | `RefineFields.tsx` and `AnnotateFields.tsx` become compositions of `DraftField`, `CheckRow` and `InspectorPanel` |
| Highlight | Changes from a pressed button to `CheckRow`, a checkbox. This is the listed assertion change (parity gate, item 1). Scripts change `click({role: 'button', name: 'Highlight X'})` to `role: 'checkbox'`. The chart-part press targets keep role `button` and get `proxy: 'chart part'` |
| Drag | AnnotateDemo's note drag moves to the runner's `drag` with a measured `by` (`by: el => measureNoteDrop(el)`). The script's last `click(note)` becomes `drag(note, measure, 900)`. `note-drag.ts` and `use-note-drag.ts` are deleted, along with the second `useMotionTools` call (`AnnotateDemo.tsx:49`) |
| Focus | `refine/keep-focus.ts` is deleted. Refine selects through mount with `{ focus: false }` on OpenChart 9.13.0 |
| Desk | `DemoDesk` is now the kit's wrapper over `DemoFrame`, so only imports change |

### Lane c: TablesDemo and PublishFrame

| Change | Detail |
| --- | --- |
| Stage | TablesDemo's inline stage (`TablesDemo.tsx:92-96`) becomes `DemoFrame` with no panel |
| Search wait | `table-search.ts`'s `whenFiltered` 1.5 s `setTimeout` deadline moves onto the pausable clock, through the `settle` handler's deadline |
| State | `START_PROJECT` and `END_PROJECT` become `useDemoProject` |
| Publish | The width radios become `SegmentedRow`. The edge slider stays local (it is the publish demo's own control). The `drag` handler (`PublishFrame.tsx:134-138`) is unchanged. `PUBLISH_SCRIPT_NO_EDGE` stays |
| CSS | `publish.css:89` pressed rule is deleted. `PublishFrame.tsx:203` still becomes `DemoStill` |

### Lane d: ThemesCarousel and AgentsDemo

| Change | Detail |
| --- | --- |
| Themes gate | `useOnScreen` (`ThemesCarousel.tsx:60-73`) is replaced by `watchStage` through a small `useStage` hook from the kit |
| Themes control | The local Pause/Play button (`:144-154`) becomes `DemoControl` |
| Themes motion | The CSS dwell (`themes-progress` keyframes, `onAnimationEnd={next}`) stays. The controller's status sets `data-cycling`, which holds it through `animation-play-state` as today. `visibilitychange` now holds it too (it didn't before). The `useMediaQuery(MOTION_OK_QUERY)` check becomes the kit's motion gate. The CSS `@media` rule in `themes.css:160` stays as the no-JS fallback |
| Agents | Keeps `@steamfield/ui/react/agent-demo` and its playback gate. The `StaticTranscript` fallback is wrapped in `DemoStill`, and `useMediaQuery(MOTION_OK_QUERY)` plus `useHydrated` (`AgentsDemo.tsx:53-71`) become the kit's motion gate. `onEvent` is wired from AgentDemo's own callbacks where the package offers them; if it offers none, that is recorded and left |

### Every island

- Registers in `src/demo/registry.ts` (`kind: 'landing'`, `autoplay: true`) and calls `describeDemo` in its browser test. Landing scripts have one implicit chapter, so contract cases 3, 8, 9 and 10 don't apply.
- Imports only from `src/demo/index.ts`; its `src/landing/<id>.ts` metadata imports only `src/demo/authoring.ts`.
- Its test calls `describeDemo(demoEntry('landing/<id>'), harness)` with the landing harness (no test-only props on the island). `src/demo/test/fixture/landing.browser.test.tsx` is the model.

### Last lane to land

- Replaces `site.islands` in `src/config.ts` with the registry. `tests/build.test.ts:360` reads the registry's landing entries. The landing-only rule itself changes in phase 3.

## Parity gate

Phase 2 is tagged only when all of these hold:

1. Every per-island browser test passes with its assertions unchanged. Only imports, helper paths and `QUICK` to `FAST_TIMING` may change. The one exception is Highlight becoming a checkbox in refine and annotate. The affected assertions (for example `refine.browser.test.tsx:86`, `getByRole('button', { pressed: true })`) change to `getByRole('checkbox', { checked: true })`. The lane lists each changed line, and Riley approves the list.
2. `demo-pointer.browser.test.tsx` passes unchanged as the kit's player test, apart from the new cases added in phase 1.
3. The baseline script, run again, matches the baseline images. They're compared by eye, side by side. Expected differences are only the checkbox styling in refine and annotate; anything else is explained or fixed.
4. `e2e/site.spec.ts` passes: axe in light and dark, reduced motion, no JS.
5. The recording, taken again, is sent to Riley and approved.
6. The landing's PostHog events fire: `demoInteracted` arrives with `demo` and `action` for each island in a preview build with a probe key (checked in the browser network panel, not in a test).

## Test commands for lanes

Run the lane's island tests and the contract:

```bash
bunx vitest run --project site-browser apps/site/src/components/landing/<island>
```

Run the player test:

```bash
bunx vitest run --project site-browser apps/site/src/demo
```

Typecheck:

```bash
bun run --cwd apps/site check
```

Lanes run filtered tests only. The full gate runs at the phase landing.

## Done when

- The parity gate holds.
- `grep` finds `[data-demo-pressed]` rules only in the kit's stylesheets (`src/demo/styles/`, `src/demo/editor-look/`) or on a control the island owns and no kit component draws (the hero's chart-type buttons, data's picks, publish's edge), and no `useOnScreen`, `use-refine-state`, `use-annotate-state`, `note-drag` or `keep-focus` in `apps/site/src/`.
- `components/shared/demo-pointer/` no longer exists.
- `plans/27-docs-and-demos/README.md` Progress and the `plans/README.md` row are updated.

## As built (2026-12-06)

All eight islands moved onto the kit in four lanes on `feat/demo-kit`, each reviewed and sent back until it held. The phase 2 close upgrades OpenChart from 9.12.0 to 9.13.0: selection can preserve focus, animated inline y ticks keep their offset, and highlighted series summaries reserve only the rows they draw. Where the build differs from the sections above:

| Area | As built |
| --- | --- |
| Frames | Hero and data keep their own frames, and tables keeps its panel-less stage: `DemoFrame` is the refine/annotate grid. Hosting them needs layout and class slots, a controls-before-chart order (data) and a no-panel mode (tables). The hero keeps its native Title field: `DraftField` lacks its select wash and blur-to-Undo |
| Pressed styles | Kit components' pressed rules live in the kit's CSS, and each kit component imports its own stylesheet. Island-owned controls no kit component draws keep theirs (`.desk-type`, `.data-pick`, publish's edge) |
| `describeDemo` | Themes and agents don't fit it (not pointer scripts); their own tests cover cases 1, 2, 4 and the takeover and side-effect parts of 6 and 7. The contract gained: `harness.act` may handle any step (`Promise<boolean>`, unhandled steps walk by default); case 1 records the reset and every post-step state, requires one to differ from the server render, and checks reset leaves the end state unless the harness declares `roundTrip` (publish: Desktop to Desktop); click takeover goes through a radio or checkbox's visible label and skips only chart proxies; case 7 records every focus move, including a move restored synchronously; playback must leave the list empty |
| Test helpers | `playUntil` advances held timers and GSAP together within a held-time budget (`holdClock({ script, timing })`, else 60 s), with an optional step; `releaseClock` wakes GSAP's ticker after a frames hold |
| Player | Settle handlers get a pausable `delay` and an abort signal (tables carries on after 1.5 s of player time when its filter never lands); drag frames sum exactly to the requested duration; `reportDemo` is the one builder of `demo_interacted` |
| Highlight | Refine: a checkbox (`CheckRow`), one series on or off, "Highlight" labelled in every layout. Annotate: one series at a time, so a radio group (`RadioRow`, user's decision 2026-12-06); choosing the checked series again does nothing, and the old second-press toggle-off is gone. Editor-lookalike controls use 28 px rows with a fine pointer and 44 px rows with a coarse pointer at every viewport width. Undo uses those minimum heights and wraps its full label; stacked refine and annotate reserve the resting label’s wrapped height while shorter labels play. Site playback and theme buttons stay 32 px with a fine pointer and 44 px with a coarse pointer |
| Annotate | Animation stays off for synchronous drop measurement, the immediate restore before paint, and pointer drag frames; the committed drop uses the normal animated update. The note drag runs on the runner's measured drag at 1,400 ms; the runner eases quadratically at 30 fps where the old tween used `power2.inOut` at display rate. A walked reader drag lands within 1 CSS px of the scripted end (OpenChart's native drag commits a different anchor and offset). A keyboard press on the note's chart proxy runs the script's drag step through `player.perform(step)`, so it animates as before (user's decision 2026-12-06) |
| Themes | Its dwell starts once its section has finished entering (DESIGN.md), later than before |
| Publish | The readout names the chart’s layout width, with the frame border outside it. Fit calculations leave two screen pixels for that border even when the chart is zoomed down |
| Agents | OpenChart reserves only the summary rows it draws, so the stacked chart no longer sets `labels.highlightedOnly` to work around unused rows |
| Registry | Hero, data, refine, annotate, tables, publish, themes and agents, each with an analytics id |
