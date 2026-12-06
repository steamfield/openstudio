# Landing demo baseline

Retaken after the mobile-landing merge, from `a73ac05b89b35f6290aeb89648e538496de395aa` (the retained WIP commit), against current `main` at capture start, `bf081d93ac957434a7ae2c0085ce43377bda6b11`. [comparison.md](comparison.md) records every main/repeat pair. [test-inventory.md](test-inventory.md) lists the browser tests and assertion counts.

From the worktree root:

```sh
bun run --cwd apps/site build && bunx playwright test -c apps/site/playwright.baseline.config.ts
```

The separate config inherits the site's desktop and Pixel 7 projects and Astro preview server. The normal e2e config does not discover this support script. `LANDING_BASELINE_DIR` selects an absolute PNG/inventory directory; `PORT_E2E` selects an unused preview port. `LANDING_BASELINE_VIDEO=off` skips both videos for comparison runs.

Recordings are outside the repository:

- Desktop: `/private/tmp/claude-501/s/281821523121/scratchpad/baseline/landing-played.webm` (1280 by 800).
- Pixel 7: `/private/tmp/claude-501/s/281821523121/scratchpad/baseline/landing-played-phone.webm` (Pixel 7 viewport 412 by 839; encoded video 412 by 838).

`LANDING_BASELINE_VIDEO` and `LANDING_BASELINE_PHONE_VIDEO` override those paths individually. Playwright rounds the odd phone video height down to an even number; the browser viewport remains 412 by 839.

## Files

| Island | Still + end, both viewports | Desktop settle frames | Mobile mid-run | PNGs |
| --- | ---: | ---: | ---: | ---: |
| HeroDesk (`hero-desk`) | 4 | 4 | 1 | 9 |
| DataDemo (`data`) | 4 | 8 | 1 | 13 |
| RefineDemo (`refine`) | 4 | 5 | 1 | 10 |
| AnnotateDemo (`annotate`) | 4 | 5 | 1 | 10 |
| TablesDemo (`tables`) | 4 | 0 | 1 | 5 |
| PublishFrame (`publish`) | 4 | 0 | 1 | 5 |
| ThemesCarousel (`themes`) | 4 | 0 | 1 | 5 |
| AgentsDemo (`agents`) | 4 | 0 | 1 | 5 |
| Total | 32 | 22 | 8 | 62 |

Stills and ends capture the whole section. Each `step-1-mobile` captures the viewport at a paused mid-run state. The five shared-playbar demos preserve the docked control position; HeroDesk, RefineDemo and AnnotateDemo also show their compact chart. The old pre-Play `step-0-mobile` frames were retired. PNGs retain Playwright's original bytes without resizing or recompression.

## Decisions

Both builds ran on this Mac: macOS 27.2.1 (26B131), arm64, Playwright 1.65.1 and Chromium 159.0.8154.6. This replaces the plan's Linux rr host. Desktop uses 1280 by 800 at scale 1; Pixel 7 uses 412 by 839 at scale 2.625 with touch and a coarse pointer.

Stills use reduced motion with JavaScript disabled, preserving the server-rendered SVG. For played screenshots, the reveal bootstrap runs under reduced motion while requests for the eight island modules are held. Every declared font loads before motion is enabled and island modules are released. HeroDesk mounts immediately, so this order avoids measuring a chart during its entrance scale transition. Videos use the normal motion-on page and entrances.

Playback runs at the real landing pace. No FAST_TIMING, Vitest helper, product export or test-only prop is injected. Desktop frames observe cancellation of the player's actual 5000 ms settle deadline and synchronously press the public Pause control, then capture and resume. Counts follow each script's settle calls, including redraws and selection-only steps. DataDemo has no Undo control, so its frames need this settle method.

Mobile starts by scrolling the live chart stage into view and waiting for autoplay. It never presses Play before the run. The shared-playbar frames assert the paused Play control, exact caption and absence of a pointer arrow. After capture, Play resumes the same run to its stated end condition.

| Mobile frame | Paused state | Control and caption |
| --- | --- | --- |
| HeroDesk | First settle | Shared playbar: Grouped column |
| DataDemo | Second settle | Shared playbar: Conservatives |
| RefineDemo | Third settle | Shared playbar: Title |
| AnnotateDemo | Second settle | Shared playbar: Highlight Amazon |
| TablesDemo | Second settle | Shared playbar: Search |
| PublishFrame | Second settle | Native toolbar: Tablet radio and width readout |
| ThemesCarousel | Quarterly focus | Native Pause/Play and theme names |
| AgentsDemo | First completed OpenData import | Native Pause/Play and transcript; imported table loaded |

Only the first five islands implement the shared docked playbar. Publish, Themes and Agents retain separate controls in the merged product. Their mid-run frames capture those controls and labels; adding a shared caption would require a product change outside this task.

Themes loops without Replay. Its end is a full Broadsheet, Quarterly, Loud, Broadsheet cycle, paused synchronously on the final focus change. Agents ends at Replay. Its stacked layout includes a hidden static fallback with the same data attribute as the live demo. Capture targets the nonstatic container and keeps its visibility gate centered as the transcript grows.

Screenshots wait for fonts and finite CSS transitions, then require two consecutive decoded pixel frames to match. The original PNG is saved. Whole-section captures fix the document clip and scroll position to avoid fractional-scale scroll jitter; mobile mid-run captures preserve the current viewport. The native caret is hidden; the demo's tap/press ring remains visible.

## Desktop frames

| Island | Settle frames |
| --- | --- |
| HeroDesk | 1 Grouped column; 2 Line; 3 committed title; 4 highlighted Amazon |
| DataDemo | 1 Bar; 2 Conservatives cell edit; 3 Greens cell edit; 4 Column; 5 Donut; 6 title; 7 subtitle; 8 source |
| RefineDemo | 1 initial chart; 2 title selected; 3 committed title; 4 vertical axis selected; 5 committed axis title |
| AnnotateDemo | 1 initial chart; 2 highlighted Amazon; 3 note added; 4 committed note text; 5 note moved |

The final settle can complete the script immediately, so its frame can already show Replay.

## Inventory verification

All 28 `*.browser.test.tsx` files under `src/components/landing/` and `src/demo/` have an inventory section. The TypeScript parser counts literal assertion call sites, including multiline `expect.element` and `expect.poll`; loops can execute one call site multiple times. Shared helper assertions are listed separately. Parameterized declarations retain their template names; shared demo-contract chapter and takeover names are expanded.

Hand-checked against source: `demo/editor-look/UndoButton.browser.test.tsx` has per-test counts 2, 1, 2; `demo/editor-look/CheckRow.browser.test.tsx` has 5, 9, 3. The plan's older `shared/` location is now `src/demo/`, as the contract specifies.

## Read and applied

| File | Applied rule or behavior |
| --- | --- |
| `plans/27-docs-and-demos/02-landing-on-the-kit.md` | Capture stills, played ends and settle frames; use the same capture for parity against main. |
| `apps/site/playwright.config.ts` | Inherit both projects and the preview server without editing the gate config. |
| `apps/site/e2e/site.spec.ts` | Drive the built landing by scrolling its named sections and setting reduced motion. |
| `apps/site/e2e/test.ts` | Keep GitHub and PostHog calls local in the extra capture contexts. |
| `apps/site/src/demo/test/landing-demo.ts` | Use completion conditions and browser timer observation rather than importing Vitest helpers. |
| `apps/site/src/demo/test/timing.ts` | Keep FAST_TIMING in component tests; capture the built page at its real pace. |
| `apps/site/src/components/landing/desk/HeroDesk.tsx` | Capture four redraw boundaries and wait for Replay; account for its immediate chart mount. |
| `apps/site/src/components/landing/data/DataDemo.tsx` | Capture eight redraw boundaries, including per-field edits; no Undo-label substitute exists. |
| `apps/site/src/components/landing/refine/RefineDemo.tsx` | Capture all five settles, including selection-only steps, and the played end. |
| `apps/site/src/components/landing/annotate/AnnotateDemo.tsx` | Include the final note move in the five settle frames. |
| `apps/site/src/components/landing/tables/TablesDemo.tsx` | Wait for Replay after the filter and row-edit script. |
| `apps/site/src/components/landing/publish/PublishFrame.tsx` | Pause its native toolbar at Tablet; it does not use the shared docked playbar. |
| `apps/site/src/components/landing/themes/ThemesCarousel.tsx` | Use a full carousel cycle and Pause as the end condition. |
| `apps/site/src/components/landing/agents/AgentsDemo.tsx` | Pause after the first import; keep the live, nonstatic visibility gate in view until Replay. |
| `.claude/rules/testing.md` | Use real controls, condition waits and the built app; change no product code or existing tests. |
| `docs/testing.md` | Keep this artifact capture outside the Playwright gate's specs. |
| `apps/site/AGENTS.md` | Build the static site before browser capture; keep product hydration and CSP rules unchanged. |
| `AGENTS.md` | Run the required root/site checks and leave the work uncommitted. |
| `plans/deliver-mobile-landing.md` | Capture coarse-pointer autoplay, the docked caption and compact phone chart. |
| `apps/site/e2e/landing-phone.spec.ts` | Use the chart stage as the phone visibility target and inspect the playbar. |
| `apps/site/src/demo/react/DemoPlaybar.tsx` | Read its accessible Demo controls group and current caption. |
| `apps/site/src/demo/react/use-demo.ts` | Let coarse pointers autoplay; pause through the public control. |
