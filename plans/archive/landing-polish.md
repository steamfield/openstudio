# Plan: Let readers write the headline

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-12. Timebox: none. Landing branch: deliver/landing-polish.
Base: b2952b0c634c6f95d935a52f85c4cd7ad23930f9. Worktree: .claude/worktrees/landing-polish.
Gate: `bun run gate` (time once after approval). Filtered tests: `bun run test -- --project site apps/site/src/components/landing/hero`. Typecheck: `bun run typecheck && bun run check:site`.
Runner: plain commands from the worktree root. Worktree setup: `bun install --frozen-lockfile`.
Status: Done. Both phases implemented after user approval. GPT-6.3 Astra performed the devil’s advocate, phase, final and follow-up reviews. The user authorized merge, cleanup and deployment.

## Spec

Show a reporter the graphic early and give them one editorial decision to make. They can put their own headline above a real chart and see every keystroke in place. Keep the existing path through the sections, giving each a concrete editorial reason to try it.

Keep the newspaper typography, the working inspector, the quiet page and the current order of demos. Put the design effort into the relationship between the headline and the graphic, then give the page a more useful ending.

### Who and why

A reporter has a spreadsheet and an article to file. Before moving their data into a new tool, they want to know if they can make the point clear, fix a last-minute headline and hand over something their publication can run. A graphics editor also checks the output at phone width and whether the desk can keep the files. Both can try the demos on a phone. The full editor targets laptops and wider (DESIGN.md, Layout).

**Hypothesis.** Seeing an editable graphic immediately and making a small, reversible change will give readers a better reason to open the editor. This is a testable opportunity. There is no measured conversion problem, audience breakdown or interview evidence here. The newsroom focus comes from the current positioning and the prior landing decisions in plans/archive/deliver-landing-site.md and plans/archive/landing-pages-openchart-and-openstudio.md.

**What the current build shows.** Chromium at the base commit, local Astro output with fonts ready, reduced motion and the live desk drawn, no scroll. Coordinates are CSS pixels from the top of the page. These are layout measurements, not load times.

| Viewport | Chart top | What the reader gets |
| --- | ---: | --- |
| 1440 × 900 | 187 | The whole chart and inspector alongside the headline. Keep this composition. |
| 1366 × 768 | 645 | The headline and introduction sit over the desk. Almost all the plotted data is out of sight. |
| 1280 × 800 | 645 | Only the top of the Amazon line peeks in. The right side of the introduction is empty. |
| 768 × 1024 | 614 | The chart starts after a long text column and the controls follow the chart. |
| 390 × 844 | 725 | A title, legend and sliver of the plot. |
| 375 × 667 | 725 | No graphic at all. |

**First visit.** The measurements above use a build without an analytics key. On a second build with the CI probe key, a fresh 375 × 667 visit puts the consent banner at y=465–651, over both buttons at y=520–564. At 360 × 640 the same buttons sit behind the banner from y=438–624. Even after consent, the sticky demo bar can cover the plot with motion enabled. Check what a reader can actually see and press in both cases.

At 1280 the table and map demos are several screens down. The downloadable files start at y=8701. At 390 they start at y=10103. The closing band currently fills five of twelve desktop columns. The comment in Start.astro anticipates a picture, but the page ships text alone.

[Datawrapper](https://www.datawrapper.de/) puts the no-account trial and publication formats early. [Flourish](https://flourish.studio/) lets people browse by example. [RAWGraphs](https://rawgraphs.io/) pairs open source with browser processing and portable output. These are patterns, not evidence of conversion. OpenStudio can let the visitor do a piece of the job right here. A new gallery would repeat the demos and push the exports farther away.

### What the reader sees

**1. A working lead graphic.** Proposed opening copy, set in the existing type scale.

> **A chart editor for newsrooms**
>
> Turn your spreadsheet into a chart, table or map ready for publication.
>
> **Open the editor**   Run it yourself
>
> OpenStudio is free and open source. No sign-up.

Keep the Apache-2.0 credit, OpenChart link and the full local-file disclosure including the AI-provider exception legible in the hero. Put the short assurance beside the actions. Keep the disclosure before the desk. If space is tight, the license and engine credit can sit below the desk. The buttons still go to /app/ and #run. The headline is specific to this page. The site title, social cards, footer and other pages keep their current metadata.

The graphic has a small caption immediately above its rule. Keep “Revenue, 2019–2024” visible even on phones, where the compact graphic loses its subtitle. Add **“Try a headline in Refine.”** only when the chart is live. The tab and field already exist. A reader opening Refine and typing “Amazon pulled ahead of Apple” sees the chart change as they type. Enter, then Undo, restores the previous title. The scripted example keeps its type change, title edit and Amazon highlight. Date its final headline to the sample, “Amazon topped $600 billion in 2024”, replacing “now”. The last Amazon point in the sample is $638 billion. Keep the source and reporting-period caveat wherever the desk shows them today.

- At 1440 and up keep the side-by-side composition. Align the caption with the left column's first line. Keep the chart the largest object.
- At 1024–1439 use the width above the 900px desk. Set the heading and short introduction on the left, actions and reassurance on the right, with a compact disclosure line beneath. Align the spread to the desk edges. Preserve whitespace around the spread. A forced side-by-side desk here would stack the inspector at laptop widths.
- Below 1024 keep reading order and the stacked layout. Reduce top padding, paragraph gaps and line count first. Keep the editor link reachable and the chart at its real size. At 320 use the same full-height controls with slightly narrower side padding. Put the actions before the lede on small screens if necessary to clear the banner, keeping the visual and reading orders coherent. Keep OpenStudio visible in the opening text because the header wordmark disappears below 480px. Never hide the disclosure or shrink press targets to make a measurement.
- In both themes use the existing caption face, ink, hairlines and focus style. No new badge, looping motion, overlay, sticky navigation or second primary. On a first visual pass adjust spacing and wording against screenshots before considering any other mechanism.

**2. Guide readers through the examples.** Keep the existing sections. Give an editor a concrete action in each, show what readers gain, name the downloadable sample, keep portability and the hosting caveat explicit, and end on what to do in the editor or the existing guide. Skip the extra navigation and illustration. Each would add another decision or repeat a chart when the existing action suffices.

**3. Show where the demo pressed.** On mouse and touch a fine accent ring over a faint wash expands from the arrow tip and fades. It appears once on contact, stays where the press landed and never takes input. Keep the cursor dip, cadence, control feedback and all real user interactions. Use the shared pointer, including its docs and blog consumers.

### Scope, assumptions and success

Phase 1 tunes the editorial copy and responsive lead. Phase 2 clarifies simulated presses. The bets are reversible. Keep the existing audience and visual language. Use the existing first-chart link in the close.

Exclude editor and OpenChart changes, new datasets, demo choreography changes, new hydration or third-party scripts, telemetry changes, testimonials, wholesale rewrites, new export types and sample handoff. Leave feature sections in place. Keep the maps island's deferred boundary loading and the current docs and blog content. The shared header keeps its links and makes room for narrow viewports as noted in the log.

On a fresh probe-key visit at 320 × 640, 360 × 640, 375 × 667 and 390 × 844, keep both hero actions fully above the consent banner. Keep the banner intact, with both choices available. At desktop widths check the actions too. Verify no overlap by rectangle intersection and confirm pressability without scrolling. No consent or banner code changes.

After a choice, measure the first screen in the same conditions as the baseline. On a 1280 × 800 laptop show at least half of the actual chart and the inspector tabs. At 375 × 667 show at least three quarters of the 200px chart, and at 390 × 844 the entire chart. Preserve the full chart and inspector at 1440 × 900 with overlay scrollbars. These are minimums, subject to the reading and interaction checks below. With default motion, after the entrance require visible data marks above the docked bar at 375 × 667 and the full plot above it at 390 × 844. Count only the unobscured area. Inspect actual marks, labels and the compact two-line title at 320 and 360, since the accessible name can contain words that were clipped on screen.

For a small usability check, show the current and proposed pages to separate groups of five newsroom readers if available. After five seconds ask “What could you make here, and what would you need to start?” Then ask them to change the chart headline without leaving the page, undo it, and find a downloadable example. Aim for four of five to identify the editor and no-account start, change and undo within 30 seconds, and find the sample download in the export section. Compare with the baseline before crediting the change. If the cue goes unnoticed, fix its wording or position before adding UI. Recruiting and external contact are outside this run.

If usable analytics exist later, compare hero `cta_clicked` activations per 100 landing pageviews by device and referrer over comparable periods. Treat `demo_interacted` for `landing/hero` with action `takeover` as a clue only. It can record an interruption without an edit and misses edits after playback. These events cannot establish successful chart creation. No data access assumed.

### Error model

- Static HTML, blocked hydration or failed draw shows the descriptive caption and the existing still. Keep the current live-unavailable message on draw failure, and keep the controls' existing refusal and recovery behavior. A successful redraw restores the invitation. Reduced motion with a live chart still invites editing. Missing motion support never hides the content.
- No new reader input, parser, persistence or player state. Empty, long and Unicode titles follow the existing draft, validation, wrapping and Undo behavior. Fragment navigation is native. Unrelated hashes follow existing behavior, including the legacy #/ editor redirect. A missing internal target fails the build checks.
- Build-time sample, operation, font and renderer errors propagate with their source context. No substituted image, hidden exception or blanket default. Analytics failure has no effect on links.

## Contracts (scaffold commit)

Existing Astro components own their markup and Tailwind styles. No new public API, dependency or shared state. After approval the scaffold contains the plan and focused failing behavior checks. Pin layout measurements only after the first visual pass. Existing components stay live. The orchestrator owns acceptance tests in the scaffold. Use the feature's own tests for regressions as the repo requires. Each phase has one inline lane and gets the deliver phase or final review.

- `src/landing/copy.ts` under apps/site owns the editorial text, hero assurances, headings and close. Keep `LANDING_SECTION_IDS`, `site.editorUrl`, `site.openchartUrl`, `site.license` and `DOCS_HOME` as the authorities. Preserve fragment targets.
- `components/landing/hero/Hero.astro` and `styles/landing-hero.css` own composition. Preserve one h1, `headlineWords`, `afterHeadlineMs`, the shared reveal parent, `data-track-surface="hero"` and logical focus order. `pages/index.astro` stays wiring only.
- `components/landing/desk/HeroDesk.tsx` renders the caption as a sibling immediately before its existing observed root inside the desk frame. Use the same `chart.state === 'drawn'` condition as the main chart slot. In `desk.css`, reserve the cue's inline space with visibility while unavailable, keeping it out of the accessibility tree. The period always shows. No timer, DOM query, new subscription or new state. Keep the short caption strings in `landing/desk.ts`. `landing/desk.ts` owns DESK_TITLE, consumed by both DESK_SCRIPT and DESK_SCRIPT_CALLS.
- `components/landing/publish/Publish.astro` already uses `publishCopy.downloadsHeading` from `landing/publish.ts`. Edit copy only. Preserve the files from publishDownloads and its original sample.
- Keep Start.astro as the text-only ending. Edit only example copy in the existing landing sections and keep all guide URLs.
- The shared demo cursor owns the press animation. DemoPointer supplies the decorative shape. No change to operation timing, pointer API, analytics, reader-initiated silent actions or controllers.

## Phases

### Phase 1: Put an editable headline and chart in reach (MVP)

Scaffold: f07eb05a
Tag: landing-polish-phase-1

Demo: Build apps/site, open / at 1280 × 800 and 375 × 667, switch to Refine during playback, edit Title and undo. Reload with reduced motion, then without JavaScript.

Test cases, after the first visual pass settles dimensions per .claude/rules/ux-polish.md

1. Update the indexed-word expectation to the proposed five words. Keep the punctuation, spacing and empty-input cases. Built h1, reassurance, AI exception, license, OpenChart and exact editor and run destinations survive without scripting.
2. In the existing key-enabled `analytics.spec.ts` harness verify a new visitor can reach both hero actions before consent at 375 × 667, plus the tighter button padding at 320. In `site.spec.ts` check the distinct phone, laptop and wide compositions after consent or on a keyless build. With reduced motion, live chart and fonts ready and no scroll, assert the visible share of the actual drawing, both actions in view and the relevant inspector positioning. Use real geometry, no screenshot equality. Keep the existing overflow, classic scrollbar, phone touch sizes, height stability and motion tests.
3. Check the period, no invitation and dated end title with scripting off. With a live drawing including reduced motion, see both period and invitation. Extend the direct HeroDesk failed-measurement exercise in desk-hero.browser.test.tsx. When real canvas text measurement is unavailable, expect the still, the existing note and only the period. Restore measurement, choose Grouped column and verify the live result, period and invitation with no failure note. Reuse the existing full play and Undo coverage.
4. Verify one complete edit on the real desk, with the visible chart title, field, highlight, tab and exact Undo label together, then the restored state. Reuse the current desk suite wherever it already proves the behavior. Exercise takeover and pinned editing by hand on the assembled page.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/site/src/landing/copy.ts, apps/site/src/landing/desk.ts, apps/site/src/components/landing/hero/Hero.astro, apps/site/src/styles/landing-hero.css, apps/site/src/components/landing/desk/HeroDesk.tsx, apps/site/src/components/landing/desk/desk.css, apps/site/src/landing/agents.ts, apps/site/src/landing/data.ts, apps/site/src/landing/refine.ts, apps/site/src/landing/annotate.ts, apps/site/src/landing/publish.ts, apps/site/src/landing/tables.ts, apps/site/src/landing/themes.ts, apps/site/src/components/landing/maps/maps-copy.ts, apps/site/src/components/landing/start/Start.astro, apps/site/src/styles/landing.css, apps/site/src/layouts/SiteHeader.astro, apps/site/src/components/landing/desk/desk.test-support.tsx, apps/site/src/components/landing/desk/desk-stacked.browser.test.tsx, apps/site/src/components/landing/desk/desk-pinned-chart.browser.test.tsx, apps/site/src/components/landing/desk/desk-pinned-keyboard.browser.test.tsx, apps/site/src/components/landing/desk/desk-pinned-title.browser.test.tsx, apps/site/e2e/site.spec.ts, apps/site/e2e/landing-phone.spec.ts | contracts, apps/site/src/components/landing/desk/Desk.astro, apps/site/src/styles/landing.css | apps/site/src/components/landing/hero/headline-words.test.ts, apps/site/src/components/landing/desk/desk-hero.browser.test.tsx, apps/site/e2e/analytics.spec.ts, apps/site/e2e/site.spec.ts, apps/site/tests/build/build-site-pages.test.ts | gpt-6.3-astra | merged | deliver/landing-polish | The reader sees the plot and can rewrite the title. |

#### Lane a brief

- Goal. Improve first-screen comprehension and invite a real edit without weakening the wide layout or introducing a second control.
- Interface. Preserve `<Desk delayMs={after} />`, the `HeroDesk client:load` slot from `deskStills()`, its state/width variants and the title constant shared by both playback paths. The static strings are authored in the site. Read the drawn slot inside the desk only, never the pinned chart. Preserve host order and sizing for the pointer and observer.
- Behavior. Follow the opening copy, caption states and layout above. A caption is plain text, never a control or live announcement. Keep inspector labels unchanged. Title drafts redraw immediately. Blur and Enter commit, Undo while drafting drops the draft. A draw failure keeps its note and static caption. Restore the invitation when the slot is drawn again.
- Entry points. Astro build, first paint, hydrate, live draw, failed draw and recovery, motion reset, replay, interruption, resize, theme and reduced-motion changes. No new subscriptions or cleanup. HeroDesk uses `wholeIsland: true`, so the docked observer uses 85% of the island or viewport per demo/player/stage.ts. Leave that observer, the 56.25rem desk size, 64rem docking boundary, phone paper and keyboard pin alone. The shared tagline and unrelated long-title fixtures stay as they are.
- Invalid inputs. Static content has no user parameters. Waiting and failed chart states always leave the period alone. No new parsing of title drafts or hashes.
- Mutations. Restore the old stacked spacing on laptops. Show the invitation in failed and server states. Remove the provider caveat. Give the server operation list the old title while the live script types the new one. Confirm the relevant checks fail individually, restore and rerun each changed case alone.
- Decisions. Keep trust copy and the two actions. Keep every existing motion and Undo step. No new animation, hidden content to win a measurement, CTA experiment or editor logic.
- Done when. At 320 × 640 and 360 × 640 inspect the painted title and period. Actions fit clear of the consent banner. At 375 × 667 and 390 × 844 see the plot, then scroll and edit with the keyboard open without covering the field. At 768 × 1024 the paper and fields align. At 1024 × 768, 1280 × 800 and 1366 × 768 the headline, actions and plot read together. At 1440 × 900 preserve the full-size desk. Check either side of 640, 1024 and 1440, including classic scrollbars, zoom, both themes, motion on/off, no JS and focus order. The orchestrator takes matching before/after screenshots, shares a sample and records the by-eye result. Run the commands below.

### Phase 2: Make simulated presses visible

Scaffold: 281eeb67
Tag: landing-polish-phase-2

Depends on: phase 1

Demo: Play the hero and the draggable annotation with a mouse and on touch. Interrupt a press and try a docs walkthrough.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/site/src/demo/player/cursor.ts, apps/site/src/demo/react/DemoPointer.tsx, apps/site/src/demo/styles/demo-pointer.css, apps/site/src/demo/test/demo-pointer-press-drag.browser.test.tsx | contracts, apps/site/src/demo/player/run-script.ts, apps/site/src/demo/player/controller.ts | apps/site/src/demo/test/demo-pointer-press-drag.browser.test.tsx | gpt-6.3-astra | merged | deliver/landing-polish | The ring shows each press and clears reliably. |

#### Lane a brief

- Goal and interface. Add feedback to gsapCursor.press and pressDown on the real DemoPointer. Keep silentCursor silent. Use the same paused clock as the dip and no layout-affecting geometry.
- Behavior and entry points. Click, paste and drop use press. Drag cues at pickup. Movement, hover, typing, seek positioning and reader input alone do not pulse. Pause and resume with the pointer. Clear on hide, abort, end, takeover, replay and unmount. Reduced motion and no JS stay static.
- Invalid inputs. Keep existing target errors and unavailable cursor paths. No new inputs.
- Tests and mutations. Record real frames for click and drag. Verify placement, expansion, cancellation and end state. Remove the cue and see the assertion fail. Keep press timing and real operation tests.
- Done when. At 375 and 390 inspect touch, docked playbar and press. At 1280 and 1440 inspect the cursor against both themes on buttons, text and the chart. No overflow, no obscured controls, no lingering cue. Run site-browser demo tests, site checks and the gate.

## Verification and handoff

Before execution read .claude/rules/testing.md, docs/test-map.md, docs/testing.md and the CE TypeScript, waiting and flaky-test references. Follow the repo's UX rule on settling the look first. Use existing tests for existing behavior. For new cases demonstrate failure, restore, run alone, then together. No snapshots of exact typography or tests of private classes.

- Root: `bun run test -- --project site apps/site/src/components/landing/hero apps/site/src/lib/studio-demo.test.ts` and `bun run test -- --project site-browser apps/site/src/components/landing/desk`.
- From apps/site: `WORKERS_CI_BRANCH=main PUBLIC_POSTHOG_KEY=phc_ci_probe bun run build` (including built HTML checks), then `bunx playwright test e2e/analytics.spec.ts e2e/site.spec.ts e2e/landing-phone.spec.ts e2e/landing-resting-fit.spec.ts e2e/landing-shift.spec.ts e2e/landing-maps.spec.ts` against fresh output. Use a free PORT_E2E if 4322 is occupied.
- Root: `bun run lint`, both typechecks above and `bun run gate` per phase. Phase 1 review blocks its tag. Final review covers the full diff. Revalidate the plan after changes. Record any departures, screenshots, mutation results and remaining risks before seeking merge approval.

## Log

- 2026-12-12. Built the unchanged Astro site and inspected the rendered landing page. Planning only. The primary checkout's prior plan edits stay untouched.

- 2026-12-12. Verified the current Refine edit, exact Undo action and restored title at 390, 1280 and 1440 with motion enabled. The no-key and probe-key builds both completed. No proposed layout has been built or tested.
- 2026-12-12. Astra 6.3 devil’s advocate review complete. Checked all six findings against the code and accepted them. (1) Reproduced banner overlap on the probe build and separated fresh-visit checks from post-consent measurements. (2) Named OpenStudio before the mobile fold. (3) Moved caption ownership into HeroDesk so the real failure/recovery test exercises it directly. This avoids a second canvas fault injection at page level. (4) Kept the date range visible, shortened the sample headline and added a painted-text check. (5) Named example links for their content to suit static fallbacks. (6) Isolated the closing graphic in phase 3 with a size limit and a text fallback.

- 2026-12-13. User approved a messaging and UX pass with explicit simulated press feedback. Keep the design system. The existing desk and demos are the proof. The optional new links and extra closing figure are deferred. Guided by Hallmark, retain the real product and keep one main action. The user authorized merging and pushing main once ready.

- 2026-12-13. Phase 1. Chose “No sign-up” so the full assurance fits a 360px screen. Set the small caption on a 20px line. The previous inherited leading added a fractional pixel above the playbar. Used a single title matcher for the pinned SVG tests so the dollar sign is literal across line breaks. The closing paragraph and links now have seven columns available.
- On the original and updated builds at 640px, the Star link clipped, the editor button wrapped and the theme button extended past the viewport. At 480 the editor button also wrapped. Adjusted the shared header breakpoints only, preserving the controls, links, footer and search sizes. Widened the plan ownership row for this, the closing width, pinned chart tests and built layout checks.
- Original build failed the new small-screen button, first-screen and caption checks. Changed individual builds to restore the old laptop stacking, omit the provider disclosure and expose the invitation before hydration. All three checks failed as intended. Altering the server title broke the played/still comparison. Exposing the invitation during failure broke both paper tests. Restored the intended behavior and reran. The header check caught wrapped button text at 480 on desktop and touch.
- Measured after fonts and a live draw with reduced motion. Chart top at 375 and 390 is 471px. At 1280 it was 443px before the privacy clarification and is now 463px. At 1440 the desk still fits beside the headline. In motion the 375 view shows the upper line above the docked bar and the 390 view shows all of the plot. Changed Title, committed and used Undo on 375, 390, 1280 and 1440. Verified the pinned chart and focused field together at a reduced keyboard height.
- The baseline distributed gate passed. The first changed snapshot caught a temporary site build directory and one timing failure in an existing demo telemetry test. Repeated with the temporary copy gone. The first layout check needed an exact caption locator because the SVG subtitle includes the same words, and a visibility wait because the chart draws after hydration.

- A 360px page test sometimes waited at the top of the page. In three of 20 direct attempts the browser resolved the server SVG and React removed it before the test read its box. A detached SVG reports y=0. The shared Playwright scroll helper now resolves the graphic again if the drawing was disconnected or has no height. No change to the product’s scroll behavior or timeouts.

- Phase 1 Astra review found no blockers. Accepted the suggestion to explain which details the assistant shares and link the existing guide. The old copy failed the new assertion. The new link and copy passed on desktop and phone. Balanced the two lines on laptops.
- Gate coverage for this phase was assembled from reruns. All nine non-site jobs passed together. The remote site machine retained a build probe in its sync directory. Removed only that run’s stale copy and verified the layout check there. The local site build, all browser cases including the corrected phone suite, 23 routes and five embed checks passed across runs. The final gate will run against both phases together.

- Phase 2. The ring is a sibling of the arrow. It expands at the original press point and fades over 400 ms, without extending the action. The same pause, resume and hide paths apply to both. Checked the click on a phone and a desktop, an annotation pickup and a docs walkthrough. On the actual page the ring center aligned with the tip at its one-pixel inset. Pausing and then taking over exposed a stale ring under a frozen animation clock. Forcing the hide to apply immediately fixed the case.
- Five pointer checks and all 278 demo browser checks passed. Final Astra review found no blockers and suggested checking that the ring has visible paint. Added a paused-frame check for a solid edge and translucent center. Removing each style or shifting the center failed the relevant test independently, all five passed again after restoration, and the follow-up Astra review confirmed the fix.
- Checked the assembled deploy with external requests intercepted. In Chromium and WebKit the two actions cleared consent at 320, 375, 390, 640, 1280 and 1440 and the page had no horizontal overflow. Switching to reduced motion removed the pointer mid-press. Verified the tab order, the disclosure link, creating a chart from pasted data through Saved, and the closing guide link. The 101 static build checks and five embed checks passed.

- The combined gate passed all nine non-site jobs. The site job caught a 13px consent overlap on Linux at 320px, where a classic scrollbar takes 15px and the secondary link wrapped. Kept the buttons 44px tall and let their padding share the remaining row. Added the scrollbar case to the banner test, saw it fail and pass locally, and checked both builds in Linux Chromium. Both actions now clear the banner by 42.75px there. Both accepted a trial click without scrolling at nine widths from 320 through 1440.

- Final verification. The complete site job passed after the narrow layout change (34 assembly and harness cases, 101 static build tests, 123 browser tests and 23 deployment route checks). Both typechecks and lint passed. Lint still reports the two existing CSS warnings for hidden controls. The separate six-shard Linux run had one timeout clicking View JSON in an unchanged map editor test. All 12 tests in that file passed on the same host with the same development React setting on retry, without changes. The repository gate also passed both Vitest halves. Rebuilt on the original Linux host and rechecked both consent widths, both header cases and both first-screen cases. All six passed.

## Follow-ups

No additional work scheduled. Reader testing and production evidence depend on availability and are separate from implementation acceptance.
