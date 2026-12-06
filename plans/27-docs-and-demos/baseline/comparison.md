# Phase 2 landing comparison

The current baseline compares `feat/demo-kit` at `8e1cbe14fa39796e27b29e6a91669e6f46f0f9a0` plus the uncommitted Annotate fix with main `3b3cc0db701dea7eebab61047fc3be9cf83edeb8`. Captures were taken on 2026-12-06 in `foreman/demo-p2-baseline`. The ten Annotate PNGs and both branch recordings were retaken after diagnosing and fixing the y-axis shift. Other island PNGs retain the first capture.

**46 of 62 pairs are pixel-identical.** All filename sets and dimensions match. Every remaining Annotate difference is confined to the accepted Highlight radio controls. Its desktop steps 3 and 4 now each differ by 5,261 pixels, down from 6,634; all chart pixels match main, including the axes. Six other pairs retain minor line, border or pointer raster differences.

## Annotate diagnosis

The shift was a product regression caused by eager drag measurement. After adding or editing a note, the branch called `prepareDrag()` from both the project effect and the player's settle handler. Each measurement drew the destination note with `animation: false`, then restored the original note with `animation: false`. These updates interrupted the ordinary `animation: "fluid"` update and left the static axis drawing in place. Main performed those measurement/preview updates only when dragging began.

The normal add-note and edit-note specs are deeply identical across main, the original branch and the fixed branch. Data, axes, note content and the fluid animation option match. The extra destination specs add only the note offset `{dx: -180, dy: -30}` and disable animation; the restore specs retain that disabled animation option. Radios, `stageSpec` and `player.perform` do not introduce a different normal spec at these two steps.

OpenChart 9.12.0 renders an inline y-axis statically at `tick.position - 6`; its axis transition writes the tick position itself. Both builds use `oc-axis oc-axis-y oc-axis-inline`, without label or axis transforms and without an explicit dominant-baseline attribute. The branch's extra static redraws therefore moved all six label baselines up by exactly 6 SVG units while leaving gridlines, curves, points and end labels unchanged. Waiting longer did not restore them. Main also uses static drawing during the actual drag, so the final chart already matched; the regression was the earlier change of drawing path at note-add and note-edit.

### Frame evidence

[axis-transition-evidence.json](axis-transition-evidence.json) retains complete update specs and call stacks, frame samples around each capture, and samples around the normal add/edit updates. Full per-frame logs remain at the exact scratch paths recorded in that JSON. Updates were observed at the real mounted visualization's `update` method by instrumenting served JavaScript; the product sources contain no diagnostic hooks. GSAP observations use the actual bundled instance, confirmed available in every sampled capture.

The table shows the 600 tick at the saved frame. Every one of the six ticks has the same offset. All label and group transforms are absent; active axis GSAP and WAAPI animation lists are empty in every row.

| Build and capture | Label y | Gridline y1/y2 | Label minus grid | oc-transitioning | Last update animation |
| --- | ---: | ---: | ---: | --- | --- |
| Main, original step 3 | 138.544828 | 138.544828 | 0 | false | fluid |
| Original branch, step 3 | 132.544828 | 138.544828 | -6 | false | false |
| Main, original step 4 | 138.544828 | 138.544828 | 0 | true | fluid |
| Original branch, step 4 | 132.544828 | 138.544828 | -6 | false | false |
| Main, final step 3 | 138.544828 | 138.544828 | 0 | false | fluid |
| Fixed branch, step 3 | 138.544828 | 138.544828 | 0 | false | fluid |
| Main, final step 4 | 138.544828 | 138.544828 | 0 | false | fluid |
| Fixed branch, step 4 | 138.544828 | 138.544828 | 0 | false | fluid |

At original step 3, samples approximately 593, 393, 310 and 109 ms before the capture, and 7 and 107 ms after it, retain the branch's -6 offset with `oc-transitioning: false`. At original step 4, the branch briefly has the normal aligned fluid drawing about 404 ms before capture, then the preview/restore calls replace it: samples from about 293 ms before through 107 ms after capture are settled at -6. The JSON also includes samples approximately 500 and 800 ms after the captures. This excludes a capture-only timing explanation.

The original helper could save main's step 4 while OpenChart's frame-driven transition was still flagged, even though consecutive PNGs matched. `picture()` now waits for every SVG in the captured section to clear `oc-transitioning` as well as fonts, CSS transitions and stable decoded pixels. Both final captures clear that flag; merely adding this wait to the unfixed branch would leave its -6 static offset unchanged.

### Fix and regression test

`AnnotateDemo` now prepares the measured drop only when `measureNoteDrop()` requests it immediately before a drag. A synchronous event on the existing live host connects the Node-safe script metadata to the island. The project effect no longer prepares a drag after each note update, and the settle handler no longer redraws it. The note proxy's keyboard path still prepares before its reader drag; preparation is reused only for the current project. Reset, project replacement and completed/interrupted drags retain their existing cleanup.

The browser test “Note edits keep every y-axis tick aligned with its gridline before dragging” drives the real player through note addition and text editing, pauses with the public control, waits for the transition to finish, and asserts all six label/gridline positions through their SVG coordinate transforms together with the complete Text value and exact Undo label. It failed without the fix, then passed with it. The two existing failure tests now request measurement at drag time; their logging, usable chart and Undo assertions remain. Suppressing the failure logger made both fail; restoring it made both pass.

[Before-fix axis crop](differences/annotate-step-3-desktop-before-fix-detail.png) and [after-fix axis crop](differences/annotate-step-3-desktop-detail.png) show main on the left and branch on the right. The old repeat numbers remain in [annotate-before-fix-results.json](annotate-before-fix-results.json); [annotate-repeat-results.json](annotate-repeat-results.json) records the ten final Annotate pairs.

## Comparison method and differences

Each original PNG was decoded to RGBA with Sharp 0.35.6. Any channel difference counts a pixel, with no threshold. The maximum delta is the largest absolute difference in an 8-bit channel. Regions are top-left `x, y, width, height` in device pixels, relative to each PNG. The branch PNGs retain Playwright's original bytes.

The first full capture used the same helper on both builds, SHA-256 `93ef44dfa05ff22d7388f03012c0c2f6430e555d7fa73b093d9a7da0588af6f9`. The final Annotate captures used the same revised helper on both builds, SHA-256 `4eb1733e874667bef279cf18342720517d5cc73a1324c2873bdfe0ca918b5474`. The separate support config remains unchanged. Both builds ran on the same Mac and device settings described in [README.md](README.md).

- **R, accepted:** Annotate's rectangular pressed buttons become Highlight radios. The chosen series has a dot and bold label; Microsoft wraps with Meta on the second phone row. Disabled radios are pale in no-JavaScript stills. These are the only differences in all ten final Annotate pairs.
- **A, raster variation:** Hero desktop step 4 has four chart-line pixels differing by one channel level. Refine desktop steps 3, 4 and 5 each have four right-input-border pixels differing by one level. Hero phone step 1 has 2,642 border-edge pixels differing by at most three levels at the fractional device scale. Values and geometry match.
- **P, raster variation:** Tables phone step 1 has 99 pointer-edge pixels differing by at most 21 levels, at the same arrow position.

Every differing pair was inspected. Each linked review crop contains main, branch and a difference mask, in that order. The known 360 px Agents clipping remains accepted by the contract; this run does not claim a separate 360 px measurement.

## Per-pair results

| PNG | Differing pixels | Max channel delta | Region (x, y, width, height) | Explanation and crop |
| --- | ---: | ---: | --- | --- |
| agents-end-desktop.png | identical | 0 | — | — |
| agents-end-mobile.png | identical | 0 | — | — |
| agents-step-1-mobile.png | identical | 0 | — | — |
| agents-still-desktop.png | identical | 0 | — | — |
| agents-still-mobile.png | identical | 0 | — | — |
| annotate-end-desktop.png | 5,261 | 239 | 868, 356, 365, 64 | R; [crop](differences/annotate-end-desktop-review.png) |
| annotate-end-mobile.png | 42,363 | 240 | 52, 1829, 893, 253 | R; [crop](differences/annotate-end-mobile-review.png) |
| annotate-step-1-desktop.png | 3,793 | 197 | 868, 356, 365, 64 | R; [crop](differences/annotate-step-1-desktop-review.png) |
| annotate-step-1-mobile.png | 42,363 | 240 | 52, 1239, 893, 253 | R; [crop](differences/annotate-step-1-mobile-review.png) |
| annotate-step-2-desktop.png | 5,261 | 239 | 868, 356, 365, 64 | R; [crop](differences/annotate-step-2-desktop-review.png) |
| annotate-step-3-desktop.png | 5,261 | 239 | 868, 356, 365, 64 | R; [crop](differences/annotate-step-3-desktop-review.png) |
| annotate-step-4-desktop.png | 5,261 | 239 | 868, 356, 365, 64 | R; [crop](differences/annotate-step-4-desktop-review.png) |
| annotate-step-5-desktop.png | 5,261 | 239 | 868, 356, 365, 64 | R; [crop](differences/annotate-step-5-desktop-review.png) |
| annotate-still-desktop.png | 5,596 | 239 | 868, 356, 365, 64 | R; [crop](differences/annotate-still-desktop-review.png) |
| annotate-still-mobile.png | 46,328 | 240 | 52, 1758, 893, 253 | R; [crop](differences/annotate-still-mobile-review.png) |
| data-end-desktop.png | identical | 0 | — | — |
| data-end-mobile.png | identical | 0 | — | — |
| data-step-1-desktop.png | identical | 0 | — | — |
| data-step-1-mobile.png | identical | 0 | — | — |
| data-step-2-desktop.png | identical | 0 | — | — |
| data-step-3-desktop.png | identical | 0 | — | — |
| data-step-4-desktop.png | identical | 0 | — | — |
| data-step-5-desktop.png | identical | 0 | — | — |
| data-step-6-desktop.png | identical | 0 | — | — |
| data-step-7-desktop.png | identical | 0 | — | — |
| data-step-8-desktop.png | identical | 0 | — | — |
| data-still-desktop.png | identical | 0 | — | — |
| data-still-mobile.png | identical | 0 | — | — |
| hero-desk-end-desktop.png | identical | 0 | — | — |
| hero-desk-end-mobile.png | identical | 0 | — | — |
| hero-desk-step-1-desktop.png | identical | 0 | — | — |
| hero-desk-step-1-mobile.png | 2,642 | 3 | 52, 301, 977, 1875 | A; [crop](differences/hero-desk-step-1-mobile-review.png) |
| hero-desk-step-2-desktop.png | identical | 0 | — | — |
| hero-desk-step-3-desktop.png | identical | 0 | — | — |
| hero-desk-step-4-desktop.png | 4 | 1 | 372, 954, 57, 11 | A; [crop](differences/hero-desk-step-4-desktop-review.png) |
| hero-desk-still-desktop.png | identical | 0 | — | — |
| hero-desk-still-mobile.png | identical | 0 | — | — |
| publish-end-desktop.png | identical | 0 | — | — |
| publish-end-mobile.png | identical | 0 | — | — |
| publish-step-1-mobile.png | identical | 0 | — | — |
| publish-still-desktop.png | identical | 0 | — | — |
| publish-still-mobile.png | identical | 0 | — | — |
| refine-end-desktop.png | identical | 0 | — | — |
| refine-end-mobile.png | identical | 0 | — | — |
| refine-step-1-desktop.png | identical | 0 | — | — |
| refine-step-1-mobile.png | identical | 0 | — | — |
| refine-step-2-desktop.png | identical | 0 | — | — |
| refine-step-3-desktop.png | 4 | 1 | 1246, 406, 2, 28 | A; [crop](differences/refine-step-3-desktop-review.png) |
| refine-step-4-desktop.png | 4 | 1 | 1246, 406, 2, 28 | A; [crop](differences/refine-step-4-desktop-review.png) |
| refine-step-5-desktop.png | 4 | 1 | 1246, 406, 2, 28 | A; [crop](differences/refine-step-5-desktop-review.png) |
| refine-still-desktop.png | identical | 0 | — | — |
| refine-still-mobile.png | identical | 0 | — | — |
| tables-end-desktop.png | identical | 0 | — | — |
| tables-end-mobile.png | identical | 0 | — | — |
| tables-step-1-mobile.png | 99 | 21 | 593, 1494, 29, 46 | P; [crop](differences/tables-step-1-mobile-review.png) |
| tables-still-desktop.png | identical | 0 | — | — |
| tables-still-mobile.png | identical | 0 | — | — |
| themes-end-desktop.png | identical | 0 | — | — |
| themes-end-mobile.png | identical | 0 | — | — |
| themes-step-1-mobile.png | identical | 0 | — | — |
| themes-still-desktop.png | identical | 0 | — | — |
| themes-still-mobile.png | identical | 0 | — | — |

The complete dimensions and numbers are also in [diff-results.json](diff-results.json).

## Commands and checks

Initial checks: both frozen installs passed; main's site build passed 40 acceptance tests and the branch's passed 43. The complete main capture passed both projects in 4.8 minutes; the initial branch capture and recordings passed both in 9.2 minutes. The production deploy build with `WORKERS_CI_BRANCH=main PUBLIC_POSTHOG_KEY=phc_ci_probe` passed, including 43 site acceptance tests. Initial command details and logs remain in the scratch paths below.

The initial complete captures used these commands after installing and building both worktrees:

```sh
LANDING_BASELINE_DIR=/private/tmp/claude-501/s/281821523121/scratchpad/p2-main LANDING_BASELINE_VIDEO=off PORT_E2E=4432 bunx playwright test -c apps/site/playwright.baseline.config.ts
LANDING_BASELINE_DIR=/private/tmp/claude-501/s/281821523121/scratchpad/p2-branch LANDING_BASELINE_VIDEO=/private/tmp/claude-501/s/281821523121/scratchpad/after/landing-played.webm LANDING_BASELINE_PHONE_VIDEO=/private/tmp/claude-501/s/281821523121/scratchpad/after/landing-played-phone.webm PORT_E2E=4433 bunx playwright test -c apps/site/playwright.baseline.config.ts --output /private/tmp/p2-branch-artifacts
```

Follow-up commands ran from this worktree root unless the root argument names the temporary main worktree:

```sh
git worktree add --detach /private/tmp/openstudio-p2-main 3b3cc0d
# In that temporary worktree:
bun install --frozen-lockfile
bun run --cwd apps/site build
# In this worktree:
bun run --cwd apps/site build
bunx vitest run --project site-browser apps/site/src/components/landing/annotate
bun run --cwd apps/site check
bunx biome check apps/site/e2e/support/landing-baseline.ts   apps/site/src/components/landing/annotate/AnnotateDemo.tsx   apps/site/src/components/landing/annotate/annotate.browser.test.tsx   apps/site/src/components/landing/annotate/note-drop.ts   apps/site/src/landing/annotate.ts
# Diagnostic samples, before and after fixing the branch:
node /private/tmp/p2-axis-instrument.mjs /private/tmp/openstudio-p2-main 4436 /private/tmp/claude-501/s/281821523121/scratchpad/p2-axis-main-settled
node /private/tmp/p2-axis-instrument.mjs /Users/riley/Projects/openstudio/.claude/worktrees/demo-p2-baseline 4433 /private/tmp/claude-501/s/281821523121/scratchpad/p2-axis-after
# Uninstrumented final Annotate captures, desktop and Pixel 7:
node /private/tmp/p2-annotate-repeat.mjs /private/tmp/openstudio-p2-main 4436 /private/tmp/claude-501/s/281821523121/scratchpad/p2-annotate-final-main both
node /private/tmp/p2-annotate-repeat.mjs /Users/riley/Projects/openstudio/.claude/worktrees/demo-p2-baseline 4433 /private/tmp/claude-501/s/281821523121/scratchpad/p2-annotate-final-branch both
node /private/tmp/p2-diff.mjs
python3 /private/tmp/p2-axis-summary.py
git diff --check
```

The one-off static server `/private/tmp/p2-static.ts` serves main on port 4436 and the branch on 4433 using Bun. The final capture runner evaluates the actual capture helper with only its island iteration filtered to Annotate; it does not replace product handlers, timing or rendering. Diagnostic requests and all capture requests keep GitHub and PostHog local. No permanent diagnostic hook, config or extra test file was added.

The initial new regression test failed with six -6 offsets. After strengthening it to include SVG transforms, it was also run against the original Annotate component again and failed; restoring the fix made it pass. The two adjusted error tests failed with their logger deliberately disabled, then passed after restoration. The first full suite after changing measurement timing exposed the two old eager-measurement test assumptions (40 passed, 2 failed); the updated suite passed all 42.

The initial follow-up instrumenter needed an SVGRect serialization correction. Concurrent Python static servers also reset some asset/font connections; those exploratory runs were discarded and the servers replaced with Bun. The final diagnostic and uninstrumented captures completed without browser errors. The earlier phase-2 trace-directory collision is documented in the initial logs; final captures use independent artifact paths.

Final follow-up results: all 42 Annotate browser tests passed (68.83 seconds); the rebuilt site passed all 43 acceptance tests; site check reported zero errors, warnings or hints; Biome passed all five changed TypeScript/TSX files; both final Annotate captures, both refreshed recordings and the frame-evidence assertions completed successfully. The 62 original PNG byte copies, all report links and allowed file paths were verified. `git diff --check` passed after trimming a report trailing blank line.

Both temporary static servers were stopped. The copied helper/config and temporary source copy were deleted, and the temporary main worktree was removed successfully. No work was committed or pushed.

## Recordings and retained evidence

Both branch recordings were retaken after the fix at the original requested paths. Their encoded dimensions, durations and sizes are in [video-metadata.json](video-metadata.json). Videos remain outside the repository and await the orchestrator's review.

- `/private/tmp/claude-501/s/281821523121/scratchpad/after/landing-played.webm`
- `/private/tmp/claude-501/s/281821523121/scratchpad/after/landing-played-phone.webm`

Scratch root: `/private/tmp/claude-501/s/281821523121/scratchpad`. The current merged 62-pair sets are `p2-main/` and `p2-branch/`; final Annotate-only sets are `p2-annotate-final-main/` and `p2-annotate-final-branch/`. All four full diagnostic streams are at the paths in `axis-transition-evidence.json`. Current native crops/masks/composites are in `p2-diffs/`.

Initial build/capture/check logs: `/private/tmp/p2-main-build.log`, `/private/tmp/p2-branch-build.log`, `/private/tmp/p2-main-capture.log`, `/private/tmp/p2-branch-final.log`, `/private/tmp/p2-site-check.log`, `/private/tmp/p2-pointer-check.log`, `/private/tmp/p2-production-build.log`. Follow-up logs: `/private/tmp/p2-branch-build-followup-after.log`, `/private/tmp/p2-annotate-suite-final.log`, `/private/tmp/p2-site-check-followup-final.log`, `/private/tmp/p2-axis-test-transform-red.log`, `/private/tmp/p2-axis-test-transform-green.log`, `/private/tmp/p2-error-tests-mutant.log`, `/private/tmp/p2-error-tests-restored.log`, `/private/tmp/p2-annotate-final-main.log` and `/private/tmp/p2-annotate-final-branch.log`.

## Initial analytics payloads

The production deploy build passed, including all 43 site acceptance tests:

```sh
WORKERS_CI_BRANCH=main PUBLIC_POSTHOG_KEY=phc_ci_probe bun run build:deploy
python3 -m http.server 4435 --bind 127.0.0.1 --directory apps/site/dist
node /private/tmp/p2-analytics.mjs
```

Playwright visited the assembled `apps/site/dist` at `http://127.0.0.1:4435/`. A context route allowed only that local host and port to continue; every other request was fulfilled locally, including both PostHog hosts and GitHub. Service workers were blocked. No request was sent to a real PostHog host.

The final probe used headed Chromium with `--disable-blink-features=AutomationControlled`: Chrome user agent, `navigator.webdriver: false`, and no headless browser brand. The installed SDK's bot filter suppressed events in the initial headless probe. The site and SDK were not modified. The probe waited for the first intercepted pageview before interacting, paused the hero, resumed Play through completion, clicked Replay, and took over by clicking its visible Line chart-type button. The Line button was asserted pressed. A preliminary attempt to fill Title after Replay timed out because that field was not visible; the final takeover uses the visible control.

The final probe passed with five intercepted PostHog requests: one config GET and four event POSTs. The initial pageview POST was gzip and was decoded with Node's `gunzipSync`; the later batched payloads were JSON. The requested demo event fields, in received order, were:

| Event | demo | action | page | site |
| --- | --- | --- | --- | --- |
| demo_interacted | landing/hero | pause | `/` | openstudio |
| demo_interacted | landing/hero | play | `/` | openstudio |
| demo_interacted | landing/hero | done | `/` | openstudio |
| demo_interacted | landing/hero | replay | `/` | openstudio |
| demo_interacted | landing/hero | takeover | `/` | openstudio |

The one-off script asserted this complete event sequence and all four requested properties. It recorded no page errors. This checks one demo's manual playback, pause, replay and takeover delivery; it does not establish every island's analytics or the initial autoplay event before SDK readiness.

Raw intercepted requests, headers, base64 bodies, decoded batches and page errors are retained at `/private/tmp/claude-501/s/281821523121/scratchpad/p2-analytics-requests.json`. The selected payloads are in `p2-analytics-events.json` beside it, the final log is `/private/tmp/p2-analytics.log`, and the takeover screenshot is `p2-analytics-takeover.png`. The suppressed headless run is retained separately as `p2-analytics-headless-requests.json`. This probe is not a permanent test. The local server and probe browser were closed after checking.


## Changes and open review

The follow-up expands the original capture-only scope as requested: `AnnotateDemo.tsx`, `note-drop.ts`, `annotate.browser.test.tsx` and `landing/annotate.ts` implement and test measurement at drag time; the capture helper additionally waits for OpenChart's transition flag. The baseline contains the ten retaken Annotate PNGs, refreshed inventory, diff tables/crops, before/after diagnosis evidence and recording metadata. Other island PNGs are unchanged from the initial task.

The y-axis regression is resolved. Remaining visual differences are the accepted radios and the raster differences listed above. The orchestrator should review the final diff crops and recordings. The initial analytics check covered one hero demo; the follow-up changes no analytics code. No commit or push was made. The full repository gate was not run; the site builds, Annotate tests, site check, scoped Biome and artifact checks cover this task.

## Changed files

```text
apps/site/e2e/support/landing-baseline.ts
apps/site/src/components/landing/annotate/AnnotateDemo.tsx
apps/site/src/components/landing/annotate/annotate.browser.test.tsx
apps/site/src/components/landing/annotate/note-drop.ts
apps/site/src/landing/annotate.ts
plans/27-docs-and-demos/baseline/README.md
plans/27-docs-and-demos/baseline/agents-end-mobile.png
plans/27-docs-and-demos/baseline/agents-step-1-mobile.png
plans/27-docs-and-demos/baseline/agents-still-mobile.png
plans/27-docs-and-demos/baseline/annotate-before-fix-results.json
plans/27-docs-and-demos/baseline/annotate-end-desktop.png
plans/27-docs-and-demos/baseline/annotate-end-mobile.png
plans/27-docs-and-demos/baseline/annotate-repeat-results.json
plans/27-docs-and-demos/baseline/annotate-step-1-desktop.png
plans/27-docs-and-demos/baseline/annotate-step-1-mobile.png
plans/27-docs-and-demos/baseline/annotate-step-2-desktop.png
plans/27-docs-and-demos/baseline/annotate-step-3-desktop.png
plans/27-docs-and-demos/baseline/annotate-step-4-desktop.png
plans/27-docs-and-demos/baseline/annotate-step-5-desktop.png
plans/27-docs-and-demos/baseline/annotate-still-desktop.png
plans/27-docs-and-demos/baseline/annotate-still-mobile.png
plans/27-docs-and-demos/baseline/axis-transition-evidence.json
plans/27-docs-and-demos/baseline/comparison.md
plans/27-docs-and-demos/baseline/data-end-mobile.png
plans/27-docs-and-demos/baseline/data-step-1-desktop.png
plans/27-docs-and-demos/baseline/data-step-1-mobile.png
plans/27-docs-and-demos/baseline/data-step-4-desktop.png
plans/27-docs-and-demos/baseline/data-step-5-desktop.png
plans/27-docs-and-demos/baseline/data-still-mobile.png
plans/27-docs-and-demos/baseline/diff-results.json
plans/27-docs-and-demos/baseline/differences/annotate-end-desktop-review.png
plans/27-docs-and-demos/baseline/differences/annotate-end-mobile-review.png
plans/27-docs-and-demos/baseline/differences/annotate-step-1-desktop-detail.png
plans/27-docs-and-demos/baseline/differences/annotate-step-1-desktop-review.png
plans/27-docs-and-demos/baseline/differences/annotate-step-1-mobile-review.png
plans/27-docs-and-demos/baseline/differences/annotate-step-2-desktop-review.png
plans/27-docs-and-demos/baseline/differences/annotate-step-3-desktop-before-fix-detail.png
plans/27-docs-and-demos/baseline/differences/annotate-step-3-desktop-detail.png
plans/27-docs-and-demos/baseline/differences/annotate-step-3-desktop-review.png
plans/27-docs-and-demos/baseline/differences/annotate-step-4-desktop-review.png
plans/27-docs-and-demos/baseline/differences/annotate-step-5-desktop-review.png
plans/27-docs-and-demos/baseline/differences/annotate-still-desktop-review.png
plans/27-docs-and-demos/baseline/differences/annotate-still-mobile-review.png
plans/27-docs-and-demos/baseline/differences/hero-desk-step-1-mobile-review.png
plans/27-docs-and-demos/baseline/differences/hero-desk-step-4-desktop-detail.png
plans/27-docs-and-demos/baseline/differences/hero-desk-step-4-desktop-review.png
plans/27-docs-and-demos/baseline/differences/refine-step-3-desktop-detail.png
plans/27-docs-and-demos/baseline/differences/refine-step-3-desktop-review.png
plans/27-docs-and-demos/baseline/differences/refine-step-4-desktop-review.png
plans/27-docs-and-demos/baseline/differences/refine-step-5-desktop-review.png
plans/27-docs-and-demos/baseline/differences/tables-step-1-mobile-review.png
plans/27-docs-and-demos/baseline/hero-desk-end-mobile.png
plans/27-docs-and-demos/baseline/hero-desk-step-1-desktop.png
plans/27-docs-and-demos/baseline/hero-desk-step-1-mobile.png
plans/27-docs-and-demos/baseline/hero-desk-step-2-desktop.png
plans/27-docs-and-demos/baseline/hero-desk-step-4-desktop.png
plans/27-docs-and-demos/baseline/hero-desk-still-mobile.png
plans/27-docs-and-demos/baseline/publish-end-mobile.png
plans/27-docs-and-demos/baseline/publish-step-1-mobile.png
plans/27-docs-and-demos/baseline/publish-still-mobile.png
plans/27-docs-and-demos/baseline/refine-end-mobile.png
plans/27-docs-and-demos/baseline/refine-step-1-mobile.png
plans/27-docs-and-demos/baseline/refine-step-2-desktop.png
plans/27-docs-and-demos/baseline/refine-step-3-desktop.png
plans/27-docs-and-demos/baseline/refine-step-4-desktop.png
plans/27-docs-and-demos/baseline/refine-still-mobile.png
plans/27-docs-and-demos/baseline/tables-end-mobile.png
plans/27-docs-and-demos/baseline/tables-step-1-mobile.png
plans/27-docs-and-demos/baseline/tables-still-mobile.png
plans/27-docs-and-demos/baseline/test-inventory.md
plans/27-docs-and-demos/baseline/themes-end-desktop.png
plans/27-docs-and-demos/baseline/themes-end-mobile.png
plans/27-docs-and-demos/baseline/themes-step-1-mobile.png
plans/27-docs-and-demos/baseline/themes-still-mobile.png
plans/27-docs-and-demos/baseline/video-metadata.json
```
