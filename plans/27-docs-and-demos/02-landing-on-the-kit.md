# 27 Phase 2: the landing page on the kit

> **Status:** PLANNED (2026-12-05). Starts after phase 1. Size M (four lanes, a few days each).
> **Product plan:** [README.md](README.md). **Previous:** [01-demo-kit.md](01-demo-kit.md). **Next:** [03-docs-platform.md](03-docs-platform.md).

The eight landing islands move onto the kit with no change a reader can see. They keep following `plans/deliver-landing-site.md`, "Motion: demos that play themselves" (L105-155):

- play once when half in view
- the reader's first input takes over
- one Pause/Replay control
- no cursor on a coarse pointer
- the server-rendered end state under reduced motion

The fixes in `plans/sprint-landing-polish.md` also stay: no layout jump on reset, and a redraw on every typed key.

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
| Focus | `refine/keep-focus.ts` is deleted; the kit's `withoutFocusMove` replaces it |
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
