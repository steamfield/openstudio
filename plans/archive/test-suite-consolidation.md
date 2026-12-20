# RFC: test suite consolidation

> **Status:** Implemented on `deliver/test-consolidation` (phases 1 to 5, run plan `plans/archive/deliver-test-consolidation.md`); open decisions taken as recommended. Follow-ups closed in `deliver/test-closeout`. See [closeout measurements](#closeout-measurements) for the CI comparison and shard rebalance.
> **Author:** Riley Hilliard
> **Date:** 2026-12-11
> **Depends on:** `deliver/test-hardening` (timing fixes, Playwright pruning, low-value deletions), merged to main first
> **Written against:** main at 8e1a31b8 plus `deliver/test-hardening`; CI run 48804779504 for timings
> **Sources:** a read-only audit by agy gemini-4-neon; five area reviews and four verification passes against `ce:writing-tests` and `.claude/rules/testing.md`; a devil's-advocate review of this RFC's first draft; a profiling spike of the editor's browser tests; per-file CI durations. The appendix marks what was checked against the code.

## Summary

The suite is disciplined on the basics: no test ids, no snapshots, almost no fixed sleeps, one internal `vi.mock`, every invariant pinned. A separate audit for tests with no value on their own found eight in about 1,050 files. What the suite has accumulated instead is the same behavior asserted two or three times, pure logic driven through a full app mount, shared harnesses that repeat expensive work on every row, and a layout where a feature's coverage is spread across `*-regressions` sidecars and several folders.

This RFC removes the repeats, moves logic to the lightest layer that proves it, makes the shared harnesses do expensive work once, runs the editor's browser tests on production React, and writes down a placement rule so new tests land in one obvious place. It does not reorganize the tree: folder moves and mass renames cost history and review time and make no test faster or clearer.

## What already landed

`deliver/test-hardening` (audit items 1 to 4, and the low-value audit) did the work that was cheap and urgent:

- Flaky and fragile tests: sub-5 s waits, the `holdChartWrites` busy loop, retries around hovers, mid-test `vi.useRealTimers()`, held-clock races in autosave and the export notice, real-clock expiry in the API events test (now driven by the injected clock, a two-line product fix), a dedupe test that could pass without dedupe, CSS-flash polls in change-reveal, midnight-sensitive dates, the fake model host on Ollama's port, order-dependent world-atlas failure tests, and no scrollbar pin in the editor's browser setup.
- Root Playwright: 11 duplicate cases removed with their unique assertions moved to keepers; docs-demo-labels' side-by-side captures and Astro server opt-in (`DOCS_DRIFT_CAPTURES=1`) and its seeds batched per worker; the embed download shared per worker; `networkidle` replaced; `local-desktop` cut to one tagged journey.
- Site Playwright: cases identical on the phone run on desktop only; request-absence checks assert the whole ordered log.
- Eight tests that could not catch a meaningful bug deleted, one dead assertion removed.
- The live Title test types three keys instead of fourteen; the eleven-key tail only checked the final text and timed it out under CI-sharded load.

Measured before merge: the changed browser files passed five loops on the Linux host (651 web, 23 site tests each). On an idle m4-mini the branch runs at main's speed (five slowest-looking files: 16.0 and 15.0 s on main, 15.9 and 15.0 s on the branch). `rr vitest-ci` is not green on main either: main's baseline run timed out 10 tests across five shards, so its failures are host load, which phase 1's production React and duration sharding address.

The canvas resize test's Undo flake (a 400 px paper after Undo where the drawn height was 494, about 1 in 10 runs) was an OpenChart bug, fixed in 9.17.0 ([tryopendata/openchart#209](https://github.com/tryopendata/openchart/issues/209)): `observeResize` delivered a resize entry saved 16 ms earlier, so a height drawn inside that window read as a host resize and flipped the auto-height latch to a fixed 400. Users could see it as a squashed chart after dragging the height and pressing Undo or Reset. With 9.17.0 the test passed 25 of 25 on m4-mini and 10 of 10 on the Linux host. The publish frame's "after widening a measured narrow column" case read the Replay control in the render where the rebuilt player had not returned it yet; it now waits for it (failed 1 in 2 whole-file runs under full CPU load before, 10 of 10 after).

## Current state

CI's critical path is three jobs of 13 to 14 minutes: the slowest Vitest shard (13.9 min), the demo job (13.4 min, of which root Playwright was 8.6 min at one worker before the pruning) and the site job (11.4 min, of which site Playwright is 8.8 min at one worker). Shortening one alone does not shorten CI.

Vitest is about 95 minutes of test time per run. `web-browser` is 82% of it at about 2 s per test. The profiling spike found where that goes: `renderStudio` setup and teardown cost under 10 ms; React's development build is about 30% of CPU; clicks are 50 to 85% of a test's time, at a floor of about 35 ms of Playwright actionability checks each plus the app's work; each file pays about 1.1 s of module import. The six shards range from 574 s to 1,369 s because Vitest shards by file, not duration.

There are about 1,050 test files: 384 node, 399 Vitest browser, 60 happy-dom, 37 Playwright, 175 `bun test`. 98 are `*-regressions` sidecars, some a single 10 to 30 line case.

### Closeout measurements

[Main run 49038426858](https://github.com/steamfield/openstudio/actions/runs/49038426858) on `51b2b2e7` passed on 2026-12-12. Each time runs from job start through completion, including setup. The baseline gives only the slowest Vitest shard.

| CI job | Baseline (min) | Elapsed (m:ss) | Closeout (min) | Change (min) |
| --- | ---: | ---: | ---: | ---: |
| Vitest 1 | — | 8:03 | 8.1 | — |
| Vitest 2 | — | 5:35 | 5.6 | — |
| Vitest 3 | — | 6:14 | 6.2 | — |
| Vitest 4 | — | 5:40 | 5.7 | — |
| Vitest 5 | — | 5:47 | 5.8 | — |
| Vitest 6 | — | 7:31 | 7.5 | — |
| Slowest Vitest shard | 13.9 | 8:03 | 8.1 | -5.8 |
| Production demo | 13.4 | 9:04 | 9.1 | -4.3 |
| Site | 11.4 | 9:16 | 9.3 | -2.1 |

The slowest shard took 44% longer than the fastest (8:03 vs 5:35), above the 20% target. The six reports supplied new weights for all 917 files in `scripts/vitest-durations.json`. On shard 1, editor browser files with prior weights took 545 seconds of test time against 471 recorded. Only that shard runs development React. For the six-way split, the sequencer now budgets 15% extra for editor browser files assigned there. All six jobs compute the same partition. The file records keep the measured durations.

## Goals

1. Each behavior is asserted once, at the lightest layer that can fail for it. A second test exists only when it checks something the first cannot: a real boundary, or a different branch.
2. No test reads the real clock, the host's speed or its scrollbars, or depends on order.
3. Given a feature, an agent finds its coverage in one or two searches and knows where a new case goes.
4. CI wall time drops because all three critical-path jobs get shorter.

## Design

### 1. Placement rule and coverage map

Amend `.claude/rules/testing.md`, "Pick the layer":

- Rule 2 today limits node tests to "pure logic in `packages/core/src/`". Widen it to pure logic anywhere: an exported helper in `apps/web/src` gets a `web-node` test beside it, `apps/api` and `apps/site` the same in their node projects. Without this, the phase 1 lanes contradict the rule they are reviewed against.
- A regression case goes in the feature's own test file. No new `*-regressions` file. Existing ones fold into their sibling when someone next edits either file; there is no mass merge.
- A test file's basename is unique across `apps/web/src` (today `library/new-chart-theme.browser.test.tsx` and `editor/commands/new-chart-theme.browser.test.tsx` share one).
- A pure helper an editor feature calls (ranking, formatting, parsing, mapping a status to a sentence) gets a node test; the browser test proves the UI calls it, with one row per path.
- A loop or `.each` over rows that take the same path in the UI keeps one row per path; the variation belongs in a node test of the function that varies.
- Before adding a test, search for the behavior's visible text and its operation name across `apps/web/src`, `packages/*`, `apps/api/tests`, `apps/site` and `e2e/`. If it is asserted, extend that test.

Add a coverage map to `docs/testing.md`: for each area (import, operations, chart types, maps, library and storage, autosave and live sync, export and embed, themes, assistant, MCP and accounts, site and demos), the folders that own its tests at each layer.

### 2. Run the editor's browser tests on production React

Measured on macOS at two workers, production React cut `web-browser` test time by 25 to 39% with every test passing; disabling Chromium's frame-rate limit (`--disable-frame-rate-limit --disable-gpu-vsync`) cut another 4 to 16%, 37 to 41% combined. This is larger than everything in sections 3 to 5 put together.

- Production React has no `act()`, so `render()` returns before the app mounts and `renderStudio`'s wait for "Opening your charts" to go passes at 0 ms. `renderStudio` first waits for a mounted landmark, then for the opening notice to go.
- Scope the switch to the `web-browser` project: its `define` for `process.env.NODE_ENV`, the dep optimizer's entries, and Vite's JSX dev flag. Confirm `react_jsx-dev-runtime` is absent from a profile.
- React's development warnings (keys, unknown DOM props, hook order) are lost. Keep one CI shard on development React so they still surface.
- Measure both changes with `rr vitest-ci` before adopting. The frame-rate flags risk the app's infinite CSS animations (`pulse-dot`, `placeholder-pulse`) keeping the compositor busy on CI's small runners; adopt them only if the Linux numbers hold.

Cheaper helpers follow the same finding: `readDocument` closes its dialog with Escape instead of clicking Close (about 45 ms a call), and any shared helper that clicks several times is a candidate for fewer clicks or keyboard presses.

### 3. Move pure logic out of full mounts

Each item keeps one browser row for the wiring and moves the variation to a node test of the function that varies. Savings are estimates from CI durations.

| Browser test | Moves to | Saving |
| --- | --- | --- |
| `assistant/reply-text.browser.test.tsx` (17 cases, full mount, connect and streamed reply each) | Render `ReplyText` directly with `vitest-browser-react`, importing `app.css` and the OpenChart CSS and wrapping it at the panel's width (the fenced-code scroll case needs it). Stays a browser test: it asserts computed styles. Wiring stays in `conversation.browser.test.tsx:451,503` | 45 s |
| `assistant/organization.browser.test.tsx:703` (5 rows, a server each); `:828`, `:906` (never mount) | `assistant/organization.test.ts` with a fake transport and `vi.stubGlobal('location', …)`; one browser row keeps the notice and own-key buttons. `:811` is a real UI test and stays | 18 s, 4 servers |
| `assistant/no-auto-run.browser.test.tsx:310` (6 rows) | New `assistant/model-choice.test.ts` for the five unreadable-choice rows, the wrong-provider case and a round trip. It must stub a `Storage`: Node 24 has no `localStorage`, and `readModelChoice` catches everything, so without a stub every row passes vacuously. The `gone/model` row stays in the browser (the filter is in `session-connection.ts`) | 10 s |
| `assistant/assistant-panel.browser.test.tsx:522,540,562` (early-ending note) | `assistant-session.browser.test.tsx` harness with the real `editorReducer`; carry undo returning true, the restored title, `UNDONE_NOTE`, `undoReplyId` cleared after editor Undo, and the undone-then-redone `KEPT_NOTE` | 15 s |
| `steps/visualize/chart-type/ChartTypeTab.browser.test.tsx:205` (5 suggestion rows) | Core `suggest.test.ts` owns the ranking. Keep the dates row (In use, layout above the first group) and the two-numbers row (Scatter label) | 8 s |
| `ChartTypeTab.browser.test.tsx:65` (7 type rows) | Keep Pie and Table, with the data-and-chrome-unchanged and drawing-changed checks; the Area row repeats "choosing Area…" | 10 s |
| `steps/visualize/chart-type/ColumnsSection.browser.test.tsx:49` (5 rows) | Keep Scatter and Bar; add role labels and order to `registry.test.ts` (`chartTypeDef(id).roles.map(r => r.label)`) | 8 s |
| `refine/map/match-regressions.browser.test.tsx:53,76,364,315,265,375` | Node tests of `ui/option-rank.ts` `rankOptions` and `match/region-options.ts` (`regionOptions`, `ownStateFirst`, `shownCount`) over the real bundled sets; `MatchSection:194` keeps the wiring | 10 s |
| `match-regressions.browser.test.tsx:248,259` | Node test of `combineOrder` (`match/issue-fixes.ts`). Keep `:248` and `:253` in the browser: `:253` is the only path from "4.1%" cells through format inference to Average first | 3 s |
| `match-regressions.browser.test.tsx:102` | Core `near-matches.test.ts:171` | 2 s |
| `steps/data/project-format.browser.test.tsx:73` (10 v1 fixtures) | Core `migrate-v1.test.ts:53`, gaining the literal chart type per fixture and `recipe: []` for fixtures without preparation (core compares against `deriveChartType`, which is circular). Keep the `filtered` row for the dialog | 14 s |
| `project-format.browser.test.tsx:109` "without a writer" row | `parse.test.ts:239,247`; keep the "with a writer" row | 2 s |
| `editor/outside-change-regressions.browser.test.tsx:49,63,193` (never mount) | `charts/chart-session.test.ts`, all four cases as they are | layer fix |
| `themes/server-themes.browser.test.tsx:380` 503 and 401 rows | Already covered by the library store tests and `refusal-agreement.test.ts`; keep the 507 row. Optionally a 503 row in `wire.test.ts` | 5 s, 2 servers |
| `steps/visualize/chart-type/UploadBoundaries.browser.test.tsx:242` | `web-node` test of `readUpload` (`upload-read.ts`) with a 10.5 MB `File`, carrying the exact refusal sentences | 3 s |
| `admin/assistant/usage/refusals.browser.test.tsx:46` row 0 meter | Node test of `limitPercent` (`usage-report.ts`); row 0 keeps its "$0.00 for Bea" cells | 2 s |
| `apps/api/tests/mcp/map-regressions.test.ts:673,741,748` and `:685`'s formatting | New `match-summary.test.ts` over the exported `matchLine`; `:604` and `:692` stay as wiring; real-data counts stay end to end | bun time |
| `apps/api/tests/cli.test.ts:399,410` and the folder refusal branches | Extract `checkAssets` (`main.ts:489`) and `localToken` (`main.ts:94`) into `src/cli/` modules `main.ts` imports, as `folderFailure` already is; in-process rows for every `folderFailure` branch. Spawns stay for the taken port (`:376`, the only test of the `EADDRINUSE` mapping `withFreePort` depends on), redaction (`:423`) and one folder refusal (`:387`), which also pin startup order | 3 spawns |
| `cli.test.ts:539` restart half, `:635` | `file-store/review.test.ts:433,450`; `:539` keeps one spawn for the first launch's seed content, file name and index | 2 spawns |
| `cli.test.ts:684` | Tests the `withFreePort` helper; its retry moves to `helpers/process.test.ts` | 1 spawn |
| `apps/site/tests/build.test.ts:888,939` (two of four probe builds) | Analytics settings move from `astro.config.mjs` into a `src/lib` function taking `(mode, cwd, env)`, with a unit test of the guard message, `.env` precedence and the `connect-src` string. `:901` (no key ships no analytics code) and `:455` (the docs loader fails the build) stay. Delete `:888` and `:939` only after the extracted function's test is seen failing and a remaining probe still runs the config | ~30 s of the site job |

### 4. Shared harnesses do the expensive part once

Hand-editable rows (`apps/web/src/test/hand-editable.ts:170-178`). Every row repeats a second pass: switch Visualize tabs, press the change again, re-check the control. The tab switch remounts the destination, so the second pass checks that each mark consumer reads an already-set mark (and its `ref`) on mount, and that the control shows the new value after a remount. It is not a duplicate of the first pass. Keep it for one row per mark consumer (`LayoutTab`, `ColumnsSection`, `RefineSections`, `AnnotateTab`, `TableRefine`, `MapRefine`, `LegacyMapRefine`), one per ref-bearing operation kind, the Data route and the null route, about 12 rows, and skip it elsewhere. List each kept row's consumer in a comment so none is dropped. Separately, `checkMark` finds the trigger by position among the heading's buttons (`:135-140`); find it by name. Estimate 40 to 60 s.

`describeDemo` (`apps/site/src/demo/test/describe-demo.ts`). Case 3 plays chapters 0..i from scratch for each chapter, in two motion variants: 2 × n(n+1)/2 chapter plays, 90 at nine chapters. The per-chapter split is deliberate (a map walkthrough would spend a whole case's budget otherwise, `:254-256`), and checkpoints taken mid-play can catch geometry mid-transition. So keep one case per chapter, and cache each played prefix per walkthrough in a lazily filled map that any case can rebuild alone, shared by both motion variants. That halves the work without making cases depend on order. Case 2 relies on case 3's last chapter for full-play coverage; keep it. Estimate 1 min of `site-browser`.

Server-backed browser files. `server-themes` starts a server per test. Thirteen rows leave theme data unchanged and can share two file-scoped servers, one empty and one with Herald seeded once at revision 1. Two facts shape the helper:

- `renderStudio` opens the HTTP store and seeds a chart in every test, and autosave writes when the app unmounts. So "unchanged" means themes, the default theme and the chart list, and the helper deletes and purges charts between tests.
- Vitest runs `afterEach` before `onTestFinished`, and `renderStudio` unmounts in `onTestFinished`. A baseline check in `afterEach` would run before the unmount save and miss it, and would restore `fetch` in the wrong order. The helper registers its teardown and baseline check with `onTestFinished` at the start of each test, so they run last.

`localDispose` is what clears the per-server cookie prefix, so sessions persist across a shared server: the sign-out tests (`:487`, `:738`, `:768`) keep their own servers. Apply the helper to `server-themes` first and measure; extend to `organization` and `admin/*` only if spawns are a real share of their time. Estimate 13 spawns to 2.

### 5. Remove duplicate coverage

Each pair is in the appendix with its keeper and the assertions to carry over before the duplicate goes. In summary:

- Editor: the stopped-local-server flow (drop `signed-out:147` and `editor-notice-local:106`, carrying the no-Sign-in-link and single-primary-button checks); the local conflict row; `autosave-attach:133` against `autosave-attach-current-write`; map match, keyboard and color regressions; `upload-map:119`; `UploadBoundaries:271`; the export-notice CSV row.
- Data and publish: `data-edits:249`, `grid:55`, the unpublished-column embed refusal in three places, the page-paste rows in `library/new-chart-theme`, the `xlsx-import` dismiss cross product, `backup:148`, `find-data-search:472`.
- Assistant: the conversation Line style row and IME rows; two Undo-and-try-again tests that merge; the credit ending; two organization tests; find-data refusal recovery asserted three times; `find-data-final-review:88`; `reply-text:294`.
- API: `member-scope/charts.test.ts` (whole file); one `accounts-mode/routes` admin row; the 421 and 413 guard repeats; `public-mode-regressions:242`; `mcp/map-regressions:874`; `mcp/map.test:174`; `map.test:532` trimmed to the schema checks; `server.test.ts:21` and `:48`; `presence-route:63`.
- MCP map saving. `map.test:549` and `:565` pin the invariant that bundled geometry is never saved, but they run on the file store, which strips geometry itself, so a route or `saveChart` that forgot to strip would still pass. Rewrite one route test and one `saveChart` test on `createMemoryStore`, see each fail with `withoutBundledGeometry` removed from that path, keep `:549`'s direct file-store `put` half, then delete the rest.
- Site: the per-landing full plays keep only what `describeDemo` lacks (listed per landing in the appendix: note position against the static render, the full Undo list, element kinds, chart sizes, target identity); the four takeover analytics tests become one `capturesFor` check in `describeDemo` case 6; caption, 40rem, pin and keyboard repeats become shared helpers with landing content, the shared pin and keyboard behavior tested once in the desk landing; `demo-pointer:2836` (keep a drag-failure row if no other test has one); `maps.browser:148` trimmed to its Undo-label sequence.

### 6. Move Playwright cases that have no boundary

`e2e/studio.spec.ts:85,107,122` (invalid imports, reduced motion and resize, data-view exports), `e2e/local-mode.spec.ts` token refresh (the harness can stop, rewrite and restart the server), `e2e/account-menu.spec.ts:24` (sign-out network failure; nothing in Vitest asserts its sentence today), and `e2e/embed.spec.ts`'s manifest, hash and gzip checks (a node test against the build; the CSS cascade block stays). Each move adds the Vitest case first and sees it fail. `e2e/accounts.spec.ts:102` goes once an API test asserts the GET `signed_out` envelope. `e2e/specimen.spec.ts:13` loads its page twice. `e2e/mcp.spec.ts:7` depends on open decision 3. Line numbers here predate `deliver/test-hardening`; recheck them.

In the site suite: `apps/site/e2e/routes.spec.ts:245` checks 33 redirects with a full `page.goto` each; use `request.get(from, { maxRedirects: 0 })` and keep one navigation per redirect kind. `site.spec.ts:108` overlaps `routes:87`. `landing-phone.spec.ts` moves to `page.clock` as `landing-shift.spec.ts` does (it waits up to 90 s in real time), and `analytics.spec.ts` replaces its 15 s real-time delivery waits and flush sentinel with a held clock.

### 7. CI shape

- Shard Vitest by recorded duration. A sequencer is set only in the root config and its `shard()` sees every project's files at once. The six CI jobs compute their shards independently, so `shard()` sorts its input by a stable key (project name, then path) before bin-packing, or two jobs could both run or both skip a file. The checked-in timing file keys on project name plus path, because paths repeat across projects. Unknown files fall back to an even spread; a script refreshes the file from a CI run. Expected: the slowest shard from 13.9 to about 9.5 min, before section 2.
- Try `workers: 2` for site Playwright, which serves a static preview. Only after the `landing-phone` and `analytics` clock work in section 6, since their real-time waits would flake under contention.

### 8. Clock injection in the API

`createApp` now passes its clock to the event-stream registry. Two other places still read the real clock where an injected one exists: `src/accounts/users.ts:148,168,220` write `updatedAt` with `new Date()` from routes that hold `deps.clock`, and `src/app.ts:94,103,246` use `options.now ?? Date.now`, never tied to the accounts clock, so an accounts fixture stamps chart routes on the real clock while its store uses the fixture's. Make one clock per app.

## Testing

This RFC changes tests, so its verification is about not losing coverage:

- Every deleted or moved case lists, in its lane's hand-off, what it asserted and which test asserts each item now. The keeper gains what it lacked before the duplicate goes.
- Every new node test, and every keeper that gained assertions, is seen failing once by breaking the product line it covers. The orchestrator repeats a sample of those breaks before merging.
- Each phase ends with the changed files looped five times on the Linux rr host, `rr vitest-ci`, the affected Playwright suites after a build, then CI on the pushed SHA. The phase's log records CI job times before and after.
- No `.skip`, retries or longer waits to get green; a test that fails some runs is fixed per the rules' "Flaky tests" section.

## Phases

Lanes inside a phase touch disjoint files.

1. Rules and speed. The placement rule, coverage map and "Pick the layer" amendment (docs); production React for `web-browser` behind a `renderStudio` landmark wait, with the dev-React shard, measured on Linux; duration sharding.
2. Pure-logic moves (section 3), one lane per area: assistant, visualize, data and themes, api, site build.
3. Harnesses (section 4): hand-editable second pass and `checkMark`; `describeDemo` prefix cache and the case 6 analytics check; the file-scoped server helper on `server-themes`.
4. Duplicate removal (section 5), one lane per area, after phase 3 so the site copies can lean on the extended `describeDemo`.
5. Playwright moves (section 6), site Playwright workers, the API clock (section 8).

## Alternatives considered

Merge all 98 regression files and regroup folders now. Rejected: churn across a tenth of the suite, blame lost, no speed gain; the placement rule plus folding on touch reaches the same end state.

Coverage tooling to find duplicates (per-test coverage diffing). Two tests that run the same lines can still check different rules, so it only shortlists candidates that still need reading. The area reviews already did that reading.

Retries or longer timeouts for slow and flaky tests. Ruled out by `.claude/rules/testing.md`.

More Vitest shards instead of balancing. Each runner pays browser install and build again (about 1.5 min); balancing by duration gets the same cut at no extra cost.

Cutting the hand-editable second pass to one row per destination kind. Rejected after review: the second pass checks mount-with-mark per consumer, which per-kind rows would drop for most consumers.

Recording `describeDemo` checkpoints in one long play. Rejected after review: it either brings back the per-case budget problem for map walkthroughs or makes cases depend on order.

## Risks

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| A deleted duplicate was the only check of something | Medium | High | Assertion inventory per deletion, carried to the keeper first; review checks it. Three were caught this way in `deliver/test-hardening` |
| Production React hides a bug only the dev build shows (a missing key, a hook-order warning) | Medium | Low | One shard stays on development React |
| Production React changes timing so a test passes for the wrong reason | Low | Medium | The landmark wait in `renderStudio`; each phase's Linux loop |
| Shared servers make tests order-dependent | Medium | Medium | Only tests that leave the baseline unchanged share; teardown and baseline check run last through `onTestFinished`; each changed case runs alone once |
| Node tests of extracted helpers drift from the UI path | Low | Medium | One browser row per path stays; the helpers are the functions the UI already calls |
| Duration sharding goes stale | High | Low | Even-spread fallback and a refresh script; stale balance costs minutes |
| A moved Playwright case loses a real boundary | Low | Medium | Each move names why the boundary is not needed |

## Open decisions

1. The 320 px overflow checks in `e2e/library.spec.ts:92` and `e2e/specimen.spec.ts:13,25` contradict "Don't add phone-viewport cases for editor UI", and `docs/testing.md` keeps them. Recommended: delete them and keep the rule, since the editor is laptop-only.
2. Wall-clock thresholds: `apps/web/src/store/capacity.test.ts:21` (median list under 200 ms) and `e2e/data-grid.spec.ts:142-143` (median frame rate and longest frame). Both depend on the runner, and `throttle()` is a no-op because no project sets `cpuThrottle`. Recommended: keep the functional assertions and move the timings to a script that reports and does not gate, as bundle size is treated.
3. `e2e/mcp.spec.ts:7` repeats `outside-change.browser.test.tsx:56,186` except for the real MCP SDK client. Recommended: keep it only if the SDK transport is a contract to pin end to end; otherwise delete.
4. Production React for `web-browser` (section 2). Recommended: yes, gated on the Linux measurement, with one development-React shard.

## Appendix: findings by area

"Verified" means the orchestrator or a verification pass read both sides in the code. Line numbers are from main at 8e1a31b8 and drift; match tests by name.

### Assistant (verified)

- `reply-text.browser`: 17 cases through one `reply()` helper that mounts the studio, connects and sends; the code under test is `ReplyText`. Move per section 3. `:294` (`js`, `SQL` rows): `:213` and `:255` already cover the colors; keep one case with the uppercase `SQL` tag (case-insensitive lookup) and the `js` alias.
- `no-auto-run:204`: all four provider rows take the same empty-choice path. Keep OpenRouter, sign-in and Gemini (the only browser test of the Gemini paste path); drop Anthropic. The literal rgb at `:243` was fixed in `deliver/test-hardening`.
- `conversation:297-345`: drop the Line style row (`change-section.test.ts` pins `lines.setSeriesStyle`); keep Sorting, the only row needing `hasCategories`.
- `conversation:260-282` IME rows: covered by `assistant-panel:96`, which dispatches both composition events.
- `assistant-panel:445` and `:514`: one click produces both; merge, keeping the menu button gone, last user content equal, and history equal to `undoneHistory`.
- `assistant-panel:457`: covered by `setup-card:456`'s 402 row; add "Try again" absent there.
- `organization:609`: subset of `:566`. `organization:266`: covered by `apps/api` `assistant-proxy/turn/concurrency.test.ts:119` and `proxy-client.test.ts:168`.
- `find-data-session:54`: subset of `:109`. `:171`: keeper `author-journey:294`, carrying the recovery after Retry (query fixed, plan appears, alert gone).
- `find-data-final-review:88`: keeper `:535`, gaining the status line, no Disconnect, no sign-up link, no "Describe what you want to show", and the reply cleared after the retry.
- `usage refusals:46` row 0: keep its "$0.00 for Bea" cells, drop the meter checks (the last test in the file covers them), add a `limitPercent` node test.

### Visualize and editor (verified)

- `match-regressions:118`: keeper `MatchSection:194`, gaining the Redo step ("4 of 6", "Pennsylvnia" gone, "Pennsylvania: 3.80"). `:197`: same caption as `:248`; `:209` (plural) stays.
- `match-keyboard:130,142`: identical apart from the button; keep one.
- `color-regressions:58`: fold the ramp and legend names ("Color ramp from 2.90 to 4.60", "Color scale from 2.90 to 4.60") into `ColorSection:79`, then drop. `:160`: keep, dropping only its Continuous-visible line (`ColorSection:360` covers it). `:373` custom-breaks row: same project as `:400`.
- `upload-map:119`: the only TopoJSON-in-editor draw; keep it, or fold its four region fills into `UploadBoundaries:170`.
- `UploadBoundaries:271`: the 200,000-point read is `packages/geography` `uploaded.test.ts:167`; keep the match row string only if `fieldMatches` gets no node test.
- `editor-notice:293`: covered by `:382`; carry the empty Notifications region after expiry.
- Stopped server: drop `signed-out:147` (carry no Sign in link in the notice to `local-mode:161`) and `editor-notice-local:106` (carry the single primary button color).
- `editor-notice-local:35` local row: keeper `local-mode:112`, gaining Not saved at conflict time, the alert role and the button order.
- `autosave-attach:133` vs `autosave-attach-current-write`: keep current-write (it asserts more and now covers the attach-during-save Playwright case).
- `ChartTypeTab:74` Area row: covered by "choosing Area changes the chart and Undo restores Line".

### Data, publish and themes (verified)

- `data-edits:249`: keeper `:149`, gaining the no-repeat-fix-buttons check scoped to the error group and the whole downloaded project equal to before.
- `grid:55`: covered by `cell-errors:292`; optionally carry a committed edit surviving the refused one.
- Unpublished-column refusal: keeper `EmbedSection:507`, gaining from `:274` the empty download bytes and no `console.error`, and from `export-errors:243` the visible status text and no Try again; then delete both.
- `library/new-chart-theme` page-paste rows (`:88,176,218`): both entry points call `startFromPaste`; page paste is covered in `NewChartScreen:149,172`.
- `MultiSelect:66,81`: not duplicates; optional merge carrying the "and 3 more" summary text.
- `xlsx-import:138,167`: keep import dialog with Escape and new chart with Cancel.
- `backup:148`: covered by `import-projects.test.ts:101` and `backup:269`. `:75`, `:90` and `:231` stay (`:231` is a separate guard in `useLibraryBackup.ts:62`).
- `find-data-search:472`: covered by `find-data-screen:437`; carry the `/data` hash check.
- `server-themes` sharing: empty group `:105`, `:147`, `:349` (2 rows), `:509`; Herald group `:380` (3 rows), `:429`, `:555`, `:613` (2 rows), `:703`. Seeds in the Herald group move to the one-time seed.

### API (verified)

- `member-scope/charts.test.ts`: every case is in `accounts-mode/charts.test.ts`, `routes/charts.test.ts:105,192` or `attribution/prune.test.ts:8`.
- `accounts-mode/routes:42`: keep the signed-out `/me` row, the CSRF `/me/tokens` row and one admin row.
- `public-mode-regressions:242` = `public-mode.test.ts:155`. `mcp/origin-validation:34` = `guards:126` Host half (carry the empty body). `guards:126` 413 half = `http-hardening.test.ts:4`. `map-regressions:874` = `:550`. `map.test:174` is a subset of `map-regressions:275`. `map.test:532`: keep only the schema and enum agreement.
- `server.test.ts:21`: reduce to health over a socket; `:48` has an empty body.
- `presence-route:63`: covered by `local.test.ts:144,162`; optionally keep the no-token row.

### Site (verified)

- Per-landing full plays, what each keeps beyond `describeDemo`: `annotate:152` element kinds, first target and drop within 1 px; `annotate:199` intermediate Undo labels, note within 4 px of the static render, `undoAll` equal to `END_STEPS`; `refine:167` element kinds and the axis-title button; `refine:191` pause mid-typing, resume, five series of eight points, two undos; `data:410` drawn texts, chart sizes per still and viewport, target identity; `desk:252` chart text, wide size, target identity on two tabs. Target identity can move into `describeDemo` case 1.
- Takeover analytics (`annotate:1045`, `refine:1398`, `data:1233`, `desk:1975`): one `capturesFor(sdk, entry.id)` in case 6, expecting `play` before `takeover` for autoplaying landings.
- `demo-pointer:2836`: covered by `:2498` except its drag-handler failure.
- `maps.browser:148`: keep the Undo-label sequence only.

### Rejected or corrected claims

- neon: `assistant-session` (5 s) and `demo-pointer` (69 s) are not shard stragglers.
- API reviewer: `routes/accounts/contract.test.ts`'s 500 is a simulated storage failure, not user input.
- First draft: the hand-editable second pass is not a duplicate per destination kind; `describeDemo` checkpoints in one play break case independence; the MCP map file-store tests could not catch a route that forgot to strip; `organization.browser:811` is a real UI test; `combineOrder`'s node test does not cover `:253`'s format inference; `build.test.ts` goes from four probe builds to two, not one.
- The low-value audit's rejected candidates (constant pins with a real consumer, spy assertions where the call is the contract, the dark-mode redraw test) are in its report; none were deleted.
