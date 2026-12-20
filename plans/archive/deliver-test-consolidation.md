# Plan: test-suite consolidation

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.2.2/shared/scripts/plan_graph.py
Started: 2026-12-11. Timebox: none. Landing branch: deliver/test-consolidation.
Gate: `rr gate` (about 5 min across hosts), then `rr vitest-ci` (about 15 min on the Linux host). Filtered tests: `bun run test -- --project <project> <files>` (web-browser, web-node, site-browser, site, core, library, geography, mount, embed), `bun test <files>` from `apps/api` for server tests. Typecheck: `bun run typecheck`. Lint: `bun run lint`.
Runner: plain commands for lanes; the orchestrator runs the gate and Linux loops through `rr`.
Worktree setup: `bun install --frozen-lockfile`.
Spec: `plans/archive/test-suite-consolidation.md` (the RFC). This file adds the lanes; the RFC's sections, appendix and Testing section are the spec each lane cites.

## Spec

Carry out every design section of the RFC: the placement rule and coverage map, production React for `web-browser`, duration sharding, pure-logic moves, shared harnesses, duplicate removal, Playwright moves, site Playwright workers and one clock per API app. Users of this are the people and agents who write and run OpenStudio's tests.

In scope: RFC sections 1 to 8 and the appendix, phased as below.
Out of scope: merging the 98 `*-regressions` files or regrouping folders (RFC "Alternatives"); new coverage beyond what a moved or deleted case needs; product changes other than the extractions the RFC names (`checkAssets`, `localToken`, the site's analytics settings, the API clock).
Assumptions (the RFC's open decisions, taken as recommended; the user can override):
1. The 320 px overflow checks in `e2e/library.spec.ts` and `e2e/specimen.spec.ts` are deleted and `docs/testing.md` stops keeping them.
2. Wall-clock thresholds (`apps/web/src/store/capacity.test.ts` median, `e2e/data-grid.spec.ts` frame rate) keep their functional assertions; the timings move to a script that reports and does not gate.
3. `e2e/mcp.spec.ts:7` is kept only if the MCP SDK transport is otherwise untested end to end; phase 5's lane checks and decides, and says which.
4. Production React for `web-browser` is adopted only if `rr vitest-ci` on the Linux host shows it faster with every test passing; one CI shard stays on development React. The frame-rate flags are adopted only if their Linux numbers hold.
Error model: tests only. A moved or deleted case keeps every assertion somewhere, named in the lane's hand-off; a new or strengthened test is seen failing under a product-code break (never a test-input change).

Every lane follows `.claude/rules/testing.md`, the RFC's Testing section and the `ce:writing-tests` skill. Every lane hand-off includes: a "Read:" line per file read; for each deleted or moved case, what it asserted and where each assertion lives now; for each new or strengthened test, the product line broken to see it fail and the failure message.

## Contracts (scaffold commit)

No shared contracts: lanes change tests and test harnesses, plus the small product extractions named in their briefs. The scaffold for each phase is this plan file at the phase's start.

## Phases

### Phase 1: rules and speed

Demo: `bun run test -- --project web-browser apps/web/src/editor` on production React, and the shard script printing six balanced shards.
Scaffold: 5801637f
Tag: test-consolidation-phase-1
Test cases: the sequencer's own unit tests (lane b); every existing `web-browser` test passing on production React (lane a); the placement rule readable in `.claude/rules/testing.md` (lane c).

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/vitest.config.ts, apps/web/src/test/studio.tsx, apps/web/src/test/visualize-step.ts, apps/web/src/editor/editor-notice.browser.test.tsx, apps/web/src/steps/DraftTextField.browser.test.tsx, apps/web/src/editor/autosave-attach-older-write.browser.test.tsx, apps/web/src/test/theme-editor.ts, apps/web/src/library/ChartThumb.browser.test.tsx, apps/web/src/ui/inputs.browser.test.tsx, apps/web/src/editor/canvas/preview-contract.browser.test.tsx, apps/web/src/editor/canvas/renderer-regressions.browser.test.tsx, apps/web/src/assistant/assistant-panel.browser.test.tsx, apps/web/src/assistant/find-data-panel.browser.test.tsx, apps/web/src/assistant/no-auto-run.browser.test.tsx, apps/web/src/test/find-data.tsx, apps/web/src/test/find-data-import.tsx | plans/archive/test-suite-consolidation.md | | opus | merged | deliver/test-consolidation-1a | web-browser passes on production React, measured |
| b | M | vitest.config.ts, scripts/vitest-sequencer.ts, scripts/vitest-sequencer.test.ts, scripts/vitest-durations.json, scripts/refresh-vitest-durations.ts, scripts/vitest-ci-shards.sh, .github/workflows/ci.yml | plans/archive/test-suite-consolidation.md | | opus | merged | deliver/test-consolidation-1b | sequencer tests pass, shards balanced |
| c | S | .claude/rules/testing.md, docs/testing.md, AGENTS.md | plans/archive/test-suite-consolidation.md, docs/testing.md | | sonnet | merged | deliver/test-consolidation-1c | rule and map written |

#### Lane a brief

- Goal: run the `web-browser` project on React's production build (RFC section 2), with `renderStudio` waiting for the app to mount, and cut `readDocument`'s cost.
- Interface: `apps/web/vitest.config.ts` (the `web-browser` project only; `web-node` unchanged), `renderStudio` in `apps/web/src/test/studio.tsx`, `readDocument` in `apps/web/src/test/visualize-step.ts`.
- Behavior:
  - `web-browser` compiles React in production mode: `define` for `process.env.NODE_ENV` set to `"production"`, the dep optimizer prebundles React's production entries, and Vite's JSX uses the production runtime. Confirm in a Chromium profile or by checking the served module graph that `react_jsx-dev-runtime` and `react-dom.development` are not loaded.
  - When the environment variable `VITEST_REACT_DEV` is `1`, the project uses development React exactly as today. Lane b sets that variable on one CI shard and in `scripts/vitest-ci-shards.sh` for the same shard.
  - `renderStudio` waits for a landmark the mounted app always renders (pick one that exists on every route `renderStudio` opens, including `#/library`, `#/data` and the theme editor; check the routes), then for the "Opening your charts" notice to be gone, before returning. Today it relies on `act()` making `render()` synchronous, which production React lacks.
  - Measure the Chromium flags `--disable-frame-rate-limit --disable-gpu-vsync` (through the playwright provider's launch options). Adopt them only if they cut time with every test passing; report numbers either way.
  - `readDocument` closes the JSON dialog with Escape instead of clicking Close, keeping the wait for the dialog to be gone.
- Entry points: every test calls `renderStudio`; some call `render` from `vitest-browser-react` directly (grep `from 'vitest-browser-react'` under `apps/web/src`) and also lose `act()`. Run those files; if one fails only on production React because it read the DOM before mount, report it with the file and line (it is not in your owned files) rather than editing it.
- Invalid inputs: `VITEST_REACT_DEV` unset, empty or any value other than `1` means production React.
- Mutations: remove the landmark wait (some tests must fail at their first query, or report that none do and why); leave `NODE_ENV` as development (the profile check must show the dev runtime); make Escape not close the dialog (any `readDocument` caller fails).
- Decisions already made: production React only for `web-browser`; dev React kept on one shard; flags gated on numbers.
- Out of scope: changing any test file other than the two helpers; the CI workflow (lane b); the site's browser projects.
- Done when: `bun run test -- --project web-browser` passes in full on production React locally (this lane may run the whole `web-browser` project once at the end, and again after a fix, because the change affects every file); the same with `VITEST_REACT_DEV=1`; report wall time for both, and for the flags if tried, from the same machine at the same `--maxWorkers`; typecheck and lint pass.

#### Lane b brief

- Goal: shard Vitest by recorded duration so CI's six shards take about the same time (RFC section 7), and keep one shard on development React.
- Interface: a custom sequencer in `scripts/vitest-sequencer.ts` set as `test.sequence.sequencer` in the root `vitest.config.ts` (Vitest reads the sequencer from the root config only; check the installed Vitest's `BaseSequencer` and `TestSpecification` types in `node_modules/vitest` for the exact `shard` and `sort` signatures). Durations in `scripts/vitest-durations.json`, keyed by `<project name>\u0000<repo-relative path>` or an equivalent unambiguous key. `scripts/refresh-vitest-durations.ts` rebuilds that file from Vitest JSON reporter output (one file per shard, as CI can upload them).
- Behavior:
  - `shard()` sorts all specifications by a stable key (project name, then path) before assigning, so six independent CI jobs compute the same partition.
  - Assignment is greedy longest-first into the currently lightest shard, using recorded durations; a file with no record takes the median recorded duration of its project (or a fixed default when the project has none).
  - Every specification lands in exactly one shard; with `--shard=i/n` for i in 1..n the union is all files and the shards are disjoint.
  - `sort()` keeps Vitest's default ordering behavior within a shard (delegate to `BaseSequencer`).
  - `.github/workflows/ci.yml`: shard 1 runs with `VITEST_REACT_DEV=1` (lane a reads it). CI uploads each shard's JSON report as an artifact so the refresh script can read it; add the reporter flags without changing what the job prints.
  - `scripts/vitest-ci-shards.sh` runs shard 1 with `VITEST_REACT_DEV=1` too, so `rr vitest-ci` matches CI.
  - Seed `scripts/vitest-durations.json` from real timings: run `bun run test --reporter=json --outputFile=<tmp>` once locally, or parse the per-file times in the CI logs of run 48892607432 (`gh run view 48892607432 --log`), and say which.
- Entry points: CI workflow, the rr shard script, local `bun run test` (no `--shard`: the sequencer must not change which files run or their order beyond Vitest's default).
- Invalid inputs: missing durations file (fall back to even spread, never crash); a durations entry for a file that no longer exists (ignored); `--shard` with n larger than the file count (some shards empty, no crash).
- Mutations: sort by insertion order instead of the stable key (a test that feeds the same files in two orders must see different partitions fail); assign round-robin instead of by duration (the balance test fails); drop unknown files (the coverage test fails).
- Decisions already made: shard count stays six; more shards were rejected.
- Out of scope: React mode itself (lane a); test files under `apps/` or `packages/`.
- Done when: `bun test scripts/vitest-sequencer.test.ts` passes; with the seeded durations, the predicted shard totals are within 15% of each other (print them); `bun run test --shard=1/6` and `--shard=6/6` run disjoint file sets that, over all six, equal the unsharded set (prove it with `--reporter=json` file lists or `vitest list`); typecheck and lint pass. Add `scripts/vitest-sequencer.test.ts` to the gate wherever `scripts/assemble-deploy.test.ts` is run (check `package.json` scripts and `.rr.yaml`; if the gate wiring is outside your files, report the exact line to add).

#### Lane c brief

- Goal: write the placement rule into the repo's test rules and add the coverage map (RFC section 1), and record the open decisions taken.
- Behavior:
  - `.claude/rules/testing.md` "Pick the layer": widen rule 2 from pure logic in `packages/core/src/` to pure logic anywhere (an exported helper in `apps/web/src` gets a `web-node` test beside it; `apps/api` and `apps/site` likewise in their node projects). Add, in that file's plain style: regression cases go in the feature's own test file and no new `*-regressions` file; test file basenames are unique across `apps/web/src`; a pure helper an editor feature calls gets a node test and the browser test keeps one row per path; a loop or `.each` over rows that take the same UI path keeps one row per path; search for the behavior's visible text and operation name before adding a test, and extend the test that asserts it.
  - `docs/testing.md`: a coverage map, one row per area (import, operations, chart types, maps, library and storage, autosave and live sync, export and embed, themes, assistant, MCP and accounts, site and demos), naming the folders that own its tests at each layer (node, browser, server, Playwright). Build it from the actual tree (`git ls-files '*test*'`), not from memory, and check every folder named exists. Remove the 320 px checks from the Playwright keep list (assumption 1) and note that wall-clock timings report but do not gate (assumption 2).
  - `AGENTS.md`: only if a line there contradicts the new rule; otherwise leave it.
- Out of scope: moving or editing any test.
- Done when: both docs read cleanly, every path in the map exists (show the check), `bun run lint` passes.

### Phase 2: pure-logic moves

Demo: the moved node tests run in seconds; the browser files they came from are shorter and still pass.
Depends on: phase 1
Scaffold: c8c7d0da
Tag: test-consolidation-phase-2

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/assistant/reply-text.browser.test.tsx, apps/web/src/assistant/organization.browser.test.tsx, apps/web/src/assistant/organization.test.ts, apps/web/src/assistant/no-auto-run.browser.test.tsx, apps/web/src/assistant/model-choice.test.ts, apps/web/src/assistant/assistant-panel.browser.test.tsx, apps/web/src/assistant/assistant-session.browser.test.tsx | plans/archive/test-suite-consolidation.md | | opus | merged | deliver/test-consolidation-2a | |
| b | M | apps/web/src/steps/visualize/chart-type/ChartTypeTab.browser.test.tsx, apps/web/src/steps/visualize/chart-type/ColumnsSection.browser.test.tsx, packages/core/src/chart-types/registry.test.ts, apps/web/src/steps/visualize/refine/map/match-regressions.browser.test.tsx, apps/web/src/ui/option-rank.test.ts, apps/web/src/steps/visualize/refine/map/match/region-options.test.ts, apps/web/src/steps/visualize/refine/map/match/issue-fixes.test.ts, packages/core/src/geography/near-matches.test.ts, apps/web/src/steps/visualize/chart-type/UploadBoundaries.browser.test.tsx, apps/web/src/steps/visualize/chart-type/upload-read.test.ts | plans/archive/test-suite-consolidation.md | | opus | merged | deliver/test-consolidation-2b | |
| c | M | apps/web/src/steps/data/project-format.browser.test.tsx, packages/core/src/project-format/migrate-v1.test.ts, packages/core/src/project-format/parse.test.ts, apps/web/src/editor/outside-change-regressions.browser.test.tsx, apps/web/src/charts/chart-session.test.ts, apps/web/src/admin/assistant/usage/refusals.browser.test.tsx, apps/web/src/admin/assistant/usage/usage-report.test.ts | plans/archive/test-suite-consolidation.md | | sonnet | merged | deliver/test-consolidation-2c | |
| d | M | apps/api/tests/mcp/map-regressions.test.ts, apps/api/tests/mcp/match-summary.test.ts, apps/api/tests/cli.test.ts, apps/api/src/main.ts, apps/api/src/cli/, apps/api/tests/cli/, apps/api/tests/file-store/review.test.ts, apps/api/tests/helpers/process.test.ts | plans/archive/test-suite-consolidation.md | | opus | merged | deliver/test-consolidation-2d | |
| e | M | apps/site/tests/build.test.ts, apps/site/astro.config.mjs, apps/site/src/lib/analytics-config.ts, apps/site/src/lib/analytics-config.test.ts, apps/api/src/app.ts, apps/api/src/accounts/users.ts, apps/api/tests/accounts/clock.test.ts, apps/api/src/routes/admin.ts, apps/api/src/routes/accounts.ts, apps/api/src/pages/link-pages.ts, apps/api/tests/accounts/links/invite-revocation.test.ts, apps/api/tests/accounts/identity/users.test.ts, apps/api/tests/accounts/identity/sessions.test.ts, apps/api/tests/attribution/authors.test.ts, apps/api/tests/pages/invite.test.ts, apps/api/tests/accounts-mode/charts.test.ts, apps/api/tests/helpers/ | plans/archive/test-suite-consolidation.md | | opus | merged | deliver/test-consolidation-2e | |
| f | M | apps/web/src/steps/visualize/annotate/AnnotateTab.browser.test.tsx, apps/web/src/admin/system/backup-refresh.browser.test.tsx, apps/web/src/admin/system/ | plans/archive/test-suite-consolidation.md, .claude/rules/testing.md | | opus | merged | deliver/test-consolidation-2f | |

#### Lane 2/a brief (assistant)

- Goal: RFC section 3 rows for `reply-text`, `organization`, `no-auto-run` and `assistant-panel`'s early-ending note.
- Behavior:
  - `reply-text.browser.test.tsx`: render `ReplyText` directly with `vitest-browser-react` (import `app.css` and the OpenChart CSS, wrap it at the assistant panel's width so the fenced-code scroll case holds), instead of mounting the studio, connecting and streaming per case. It stays a browser test (computed styles). Fold `:294` (`js` and `SQL` rows) into one case with the uppercase `SQL` tag and the `js` alias (appendix). The wiring stays in `conversation.browser.test.tsx` (do not edit that file).
  - `organization.browser.test.tsx:703` (5 rows, a server each), `:828`, `:906`: move to a new `organization.test.ts` (web-node) with a fake transport and `vi.stubGlobal('location', ...)`; keep one browser row for the notice and own-key buttons. `:811` stays.
  - `no-auto-run.browser.test.tsx:310` (6 rows): a new `model-choice.test.ts` (web-node) for the five unreadable-choice rows, the wrong-provider case and a round trip. It must stub a `Storage` (Node 24 has no `localStorage`; `readModelChoice` catches everything, so without a stub every row passes vacuously): prove the stub matters by deleting it and showing a row fail. The `gone/model` row stays in the browser.
  - `assistant-panel.browser.test.tsx:522,540,562` (early-ending note): move to the `assistant-session.browser.test.tsx` harness with the real `editorReducer`, carrying undo returning true, the restored title, `UNDONE_NOTE`, `undoReplyId` cleared after editor Undo, and the undone-then-redone `KEPT_NOTE`.
- Mutations: break `ReplyText`'s code-fence styling (a reply-text case fails); make `readModelChoice` accept an unknown provider (a model-choice row fails); stop clearing `undoReplyId` on editor Undo (the moved case fails).
- Common rules: every moved or deleted case gets an assertion inventory in the hand-off (what it asserted, where each item is asserted now); the keeper gains what it lacked before the duplicate goes. Every new node test is seen failing under a product-code break (name the line). The browser rows that stay keep one row per UI path. Line numbers in the RFC are from main at 8e1a31b8 and drift: match tests by name. Filtered runs only, once per change.
- Done when: the owned files pass filtered; the hand-off has the inventory and each break; typecheck and lint pass.

#### Lane 2/b brief (visualize)

- Goal: RFC section 3 rows for `ChartTypeTab`, `ColumnsSection`, `match-regressions` and `UploadBoundaries`.
- Behavior:
  - `ChartTypeTab:205` (5 suggestion rows): core `packages/core/src/chart-types/suggest.test.ts` owns the ranking (read it; do not edit it unless a row's ranking is missing there, and report if so). Keep the dates row (In use, layout above the first group) and the two-numbers row (Scatter label).
  - `ChartTypeTab:65` (7 type rows): keep Pie and Table with the data-and-chrome-unchanged and drawing-changed checks; drop the Area row (covered by "choosing Area changes the chart and Undo restores Line").
  - `ColumnsSection:49` (5 rows): keep Scatter and Bar; add role labels and order to `packages/core/src/chart-types/registry.test.ts` (`chartTypeDef(id).roles.map(r => r.label)` for every type).
  - `match-regressions:53,76,364,315,265,375`: node tests of `ui/option-rank.ts` `rankOptions` and `match/region-options.ts` (`regionOptions`, `ownStateFirst`, `shownCount`) over the real bundled sets; `MatchSection` keeps the wiring (do not edit it).
  - `match-regressions:248,259`: node test of `combineOrder` in `match/issue-fixes.ts`; keep `:248` and `:253` in the browser (`:253` is the only path from "4.1%" cells through format inference to Average first).
  - `match-regressions:102`: covered by core `packages/core/src/geography/near-matches.test.ts` (the `:171` case); add anything it lacks there, then drop.
  - `UploadBoundaries:242`: a web-node test of `readUpload` (`upload-read.ts`) with a 10.5 MB `File`, carrying the exact refusal sentences; drop the browser case. If `readUpload` needs a Worker, test the pure part it calls and report the split.
- Mutations: reverse `rankOptions`' tie order; drop `ownStateFirst`; swap `combineOrder`'s first two entries; raise the upload size limit.
- Common rules: every moved or deleted case gets an assertion inventory in the hand-off (what it asserted, where each item is asserted now); the keeper gains what it lacked before the duplicate goes. Every new node test is seen failing under a product-code break (name the line). The browser rows that stay keep one row per UI path. Line numbers in the RFC are from main at 8e1a31b8 and drift: match tests by name. Filtered runs only, once per change.
- Done when: as 2/a.

#### Lane 2/c brief (data, editor, admin)

- Goal: RFC section 3 rows for `project-format`, `outside-change-regressions` and the usage refusals meter.
- Behavior:
  - `project-format.browser.test.tsx:73` (10 v1 fixtures): core `migrate-v1.test.ts` gains the literal chart type per fixture and `recipe: []` for fixtures without preparation (today core compares against `deriveChartType`, which is circular: assert the literal). Keep the `filtered` row in the browser for the dialog.
  - `project-format.browser.test.tsx:109` "without a writer" row: covered by `parse.test.ts` (the two cases near `:239,247`); keep the "with a writer" row.
  - `outside-change-regressions.browser.test.tsx:49,63,193` never mount the app: move all four cases as they are into `charts/chart-session.test.ts` (web-node); delete the browser file if it is then empty.
  - `admin/assistant/usage/refusals.browser.test.tsx:46` row 0: keep its "$0.00 for Bea" cells, drop the meter checks (the file's last test covers them), add a node test of `limitPercent` in `usage-report.test.ts` (0, partial, at and over the limit, no limit).
- Mutations: make `migrateV1` set the wrong chart type for one fixture; drop the `recipe: []` default; change `limitPercent` rounding.
- Common rules: every moved or deleted case gets an assertion inventory in the hand-off (what it asserted, where each item is asserted now); the keeper gains what it lacked before the duplicate goes. Every new node test is seen failing under a product-code break (name the line). The browser rows that stay keep one row per UI path. Line numbers in the RFC are from main at 8e1a31b8 and drift: match tests by name. Filtered runs only, once per change.
- Done when: as 2/a.

#### Lane 2/d brief (API)

- Goal: RFC section 3 rows for `mcp/map-regressions` and `cli.test.ts`.
- Behavior:
  - `apps/api/tests/mcp/map-regressions.test.ts:673,741,748` and `:685`'s formatting: a new `match-summary.test.ts` over the exported `matchLine` (`src/mcp/match-summary.ts`); `:604` and `:692` stay as wiring; real-data counts stay end to end.
  - `cli.test.ts:399,410` and the folder refusal branches: extract `checkAssets` (`main.ts`, near `:489`) and `localToken` (near `:94`) into `src/cli/` modules that `main.ts` imports, as `folderFailure` already is; in-process tests under `apps/api/tests/cli/` for every `folderFailure` branch, `checkAssets` and `localToken`. Spawns stay for the taken port (`:376`, the only test of the `EADDRINUSE` mapping), redaction (`:423`) and one folder refusal (`:387`).
  - `cli.test.ts:539` restart half and `:635`: covered by `file-store/review.test.ts:433,450`; `:539` keeps one spawn for the first launch's seed content, file name and index.
  - `cli.test.ts:684`: tests the `withFreePort` helper; its retry moves to `tests/helpers/process.test.ts`.
- Entry points: `main.ts` startup order must not change; the extracted modules have doc comments and typed errors as the rest of `src/cli/`.
- Mutations: invert a `folderFailure` branch; make `checkAssets` accept a missing asset; make `localToken` ignore the stored token.
- Common rules: every moved or deleted case gets an assertion inventory in the hand-off (what it asserted, where each item is asserted now); the keeper gains what it lacked before the duplicate goes. Every new node test is seen failing under a product-code break (name the line). The browser rows that stay keep one row per UI path. Line numbers in the RFC are from main at 8e1a31b8 and drift: match tests by name. Filtered runs only, once per change.
- Done when: `bun test` for the owned test files from `apps/api` passes; `bun run typecheck` (both tsc runs) and lint pass; report how many spawns the file had before and after.

#### Lane 2/e brief (site build analytics, API clock)

- Goal: RFC section 3's `build.test.ts` row and section 8.
- Behavior:
  - Move the analytics settings from `apps/site/astro.config.mjs` into `apps/site/src/lib/analytics-config.ts`, a function taking `(mode, cwd, env)` and returning what the config needs (whether analytics ships, the key, the `connect-src` string), throwing the guard error the config throws today. `astro.config.mjs` calls it. Unit-test it (site node project): the guard message, `.env` precedence and the `connect-src` string. Then delete `build.test.ts:888` and `:939` (two of four probe builds) only after the new test is seen failing and a remaining probe still runs the config; `:901` and `:455` stay.
  - API clock: `src/accounts/users.ts` (near `:148,168,220`) writes `updatedAt` with `new Date()` from routes that hold `deps.clock`; `src/app.ts` (near `:94,103,246`) uses `options.now ?? Date.now`, never tied to the accounts clock. Make one clock per app: the accounts store and chart routes read the same injected clock. Test it in `apps/api/tests/accounts/clock.test.ts`: with a fixture clock set to a fixed time, a user update and a chart write both stamp that time.
- Mutations: put `new Date()` back in one `users.ts` write; make the analytics function ignore `.env`; drop the guard.
- Common rules: every moved or deleted case gets an assertion inventory in the hand-off (what it asserted, where each item is asserted now); the keeper gains what it lacked before the duplicate goes. Every new node test is seen failing under a product-code break (name the line). The browser rows that stay keep one row per UI path. Line numbers in the RFC are from main at 8e1a31b8 and drift: match tests by name. Filtered runs only, once per change.
- Done when: site node tests and the owned API tests pass; `bun run check:site` passes; typecheck and lint pass; report the site build test's time before and after.

#### Lane 2/f brief (two load-only flakes)

- Goal: root-cause and fix two tests that failed in `rr vitest-ci` on prod (all six shards on one host) and pass alone on prod every time. Follow `.claude/rules/testing.md` "Flaky tests" and load the `writing-tests` skill first; no retries, longer waits, skips or shorter work.
- Failures:
  - `apps/web/src/steps/visualize/annotate/AnnotateTab.browser.test.tsx` "each text field updates live and commits one undoable edit on blur, preserving the other edits", development React (`VITEST_REACT_DEV=1`, CI shard 1): the 30 s test timeout hit at the Undo click in the loop near `:69`, 26 s into the test; the file took 73.6 s. The test is slow under load: find where its time goes (a trace or per-step timing) and make it do less work for the same assertions, or split it by field if that keeps every assertion.
  - `apps/web/src/admin/system/backup-refresh.browser.test.tsx` "a signed-out refresh after a successful backup keeps sections and shows one notice under the controls", production React (shard 2): `getByRole('region', { name: 'Backups' }).getByRole('alert')` not found within 5 s; the ARIA tree showed the Admin page with its tabs. Decide whether that is slowness or a race (an alert that appears and is replaced, a refresh that lands before the sign-out, an effect ordering that production React exposes); if it is a product bug, fix the product under `apps/web/src/admin/system/`.
- Reproduce under load: on prod, run the failing file while other shards load the host, e.g. `rr run --host prod "VITEST_REACT_DEV= bun run test --shard=3/6 --maxWorkers=2 >/dev/null 2>&1 & VITEST_REACT_DEV= bun run test --shard=4/6 --maxWorkers=2 >/dev/null 2>&1 & for n in 1 2 3 4 5; do bun run test -- <file> --project web-browser || break; done; wait"` (development React for AnnotateTab). Show it failing under load before the fix and passing 5 of 5 under the same load after.
- Done when: both pass 5/5 under load on prod; the hand-off names each cause, what changed, the before and after evidence, and (for a product fix) the product line reverted to see the test fail.

### Phase 3: shared harnesses

Demo: hand-editable, describeDemo and server-themes run faster with the same assertions.
Depends on: phase 1
Scaffold: c8c7d0da
Tag: test-consolidation-phase-3

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/test/hand-editable.ts, apps/web/src/test/hand-editable-checks.ts | plans/archive/test-suite-consolidation.md | | opus | merged | deliver/test-consolidation-3a | |
| b | M | apps/site/src/demo/test/describe-demo.ts, apps/site/src/test/browser-setup.ts, apps/site/src/components/landing/, apps/site/src/docs-demos/style/use-a-theme/, apps/site/src/demo/react/use-live-chart.ts, apps/site/src/demo/react/use-live-chart.browser.test.tsx, apps/site/src/demo/react/spec-fonts.ts | plans/archive/test-suite-consolidation.md | | opus | merged | deliver/test-consolidation-3b | |
| c | M | apps/web/src/themes/server-themes.browser.test.tsx, apps/web/src/test/shared-server.ts | plans/archive/test-suite-consolidation.md | | opus | merged | deliver/test-consolidation-3c | |

#### Lane 3/a brief (hand-editable)

- Goal: RFC section 4, hand-editable rows.
- Behavior: in `apps/web/src/test/hand-editable.ts` (rows around `:170-178`), keep the second pass (switch Visualize tabs, press the change again, re-check the control after a remount) for one row per mark consumer (`LayoutTab`, `ColumnsSection`, `RefineSections`, `AnnotateTab`, `TableRefine`, `MapRefine`, `LegacyMapRefine`), one per ref-bearing operation kind, the Data route and the null route, about 12 rows, and skip it elsewhere. List each kept row's consumer in a comment so none is dropped. Separately, `checkMark` (`hand-editable-checks.ts` or `hand-editable.ts`, around `:135-140`) finds the trigger by position among the heading's buttons: find it by accessible name.
- Mutations: make one consumer not read an already-set mark on mount (its kept second-pass row fails); rename the trigger's position (the by-name lookup still works, the positional one would have failed).
- Common rules: every moved or deleted case gets an assertion inventory in the hand-off (what it asserted, where each item is asserted now); the keeper gains what it lacked before the duplicate goes. Every new node test is seen failing under a product-code break (name the line). The browser rows that stay keep one row per UI path. Line numbers in the RFC are from main at 8e1a31b8 and drift: match tests by name. Filtered runs only, once per change.
- Done when: `hand-editable.browser.test.tsx` and `hand-editable-data.browser.test.tsx` pass; report their time before and after on the same machine.

#### Lane 3/b brief (describeDemo)

- Goal: RFC section 4, `describeDemo` prefix cache.
- Behavior: in `apps/site/src/demo/test/describe-demo.ts`, case 3 plays chapters 0..i from scratch for each chapter in two motion variants. Keep one case per chapter, and cache each played prefix per walkthrough in a lazily filled map that any case can rebuild alone (a case run alone with `-t` must still pass), shared by both motion variants. Case 2 relies on case 3's last chapter for full-play coverage: keep it. Checkpoints taken mid-play can catch geometry mid-transition, so cache only settled end-of-chapter state.
- Mutations: make the cache return a later chapter's state for an earlier one (a chapter case fails); clear the cache between cases (still passes, slower: report timing).
- Common rules: every moved or deleted case gets an assertion inventory in the hand-off (what it asserted, where each item is asserted now); the keeper gains what it lacked before the duplicate goes. Every new node test is seen failing under a product-code break (name the line). The browser rows that stay keep one row per UI path. Line numbers in the RFC are from main at 8e1a31b8 and drift: match tests by name. Filtered runs only, once per change.
- Done when: every `describeDemo` consumer under `apps/site/src` passes (find them with grep), each chapter case passes alone with `-t`; report `site-browser` time for those files before and after.

#### Lane 3/c brief (shared server for server-themes)

- Goal: RFC section 4, server-backed browser files, applied to `server-themes` only; plus `server-themes:380`'s 503 and 401 rows (section 3: covered by the library store tests and `refusal-agreement.test.ts`; keep the 507 row).
- Behavior: a helper in `apps/web/src/test/shared-server.ts` gives a file two file-scoped servers, one empty and one with Herald seeded once at revision 1. Groups (appendix): empty `:105`, `:147`, `:349` (2 rows), `:509`; Herald `:380` (3 rows), `:429`, `:555`, `:613` (2 rows), `:703`. Because `renderStudio` seeds a chart per test and autosave writes on unmount, the helper deletes and purges charts between tests, and checks that themes, the default theme and the chart list are back at baseline. Register teardown and the baseline check with `onTestFinished` at the start of each test so they run after `renderStudio`'s unmount (Vitest runs `afterEach` before `onTestFinished`). The sign-out tests (`:487`, `:738`, `:768`) keep their own servers. Each changed case must pass alone (`-t`) and in file order.
- Mutations: leave a theme behind in one test (the baseline check fails the next test with a clear message); skip the chart purge (the baseline check fails).
- Common rules: every moved or deleted case gets an assertion inventory in the hand-off (what it asserted, where each item is asserted now); the keeper gains what it lacked before the duplicate goes. Every new node test is seen failing under a product-code break (name the line). The browser rows that stay keep one row per UI path. Line numbers in the RFC are from main at 8e1a31b8 and drift: match tests by name. Filtered runs only, once per change.
- Done when: the file passes in order and each case alone; report server spawns and file time before and after.

### Phase 4: duplicate removal

Demo: the suite is smaller with every listed assertion still asserted once.
Depends on: phase 2, phase 3
Scaffold: 468bbf36
Tag: test-consolidation-phase-4

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/editor/, apps/web/src/steps/visualize/, apps/web/src/ui/ | plans/archive/test-suite-consolidation.md | | opus | merged | deliver/test-consolidation-4a | |
| b | M | apps/web/src/assistant/, apps/web/src/steps/data/, apps/web/src/steps/publish/, apps/web/src/library/, apps/web/src/opendata/, apps/web/src/admin/ | plans/archive/test-suite-consolidation.md | | opus | merged | deliver/test-consolidation-4b | |
| c | M | apps/api/tests/, apps/api/src/main.ts, apps/api/src/local-store.ts | plans/archive/test-suite-consolidation.md | | opus | merged | deliver/test-consolidation-4c | |
| d | M | apps/site/src/components/landing/, apps/site/src/demo/, apps/site/src/docs-demos/ | plans/archive/test-suite-consolidation.md | | opus | merged | deliver/test-consolidation-4d | |
| e | M | apps/web/src/assistant/assistant-session.browser.test.tsx, apps/web/src/assistant/next-step.browser.test.tsx, apps/web/src/assistant/output-path.browser.test.tsx, apps/web/src/assistant/conversation.browser.test.tsx, apps/web/src/accounts/api.browser.test.tsx, apps/web/src/steps/visualize/annotate/TooltipsSection.browser.test.tsx, apps/web/src/steps/visualize/refine/SortingSection.browser.test.tsx, apps/web/src/steps/visualize/refine/LabelsSection.browser.test.tsx, apps/web/src/theme-editor/theme-editor.browser.test.tsx, apps/web/src/theme-editor/theme-brand.browser.test.tsx, apps/web/src/steps/publish/EmbedSection.browser.test.tsx, apps/web/src/steps/publish/ImageSection.browser.test.tsx, apps/web/src/steps/data/recipe-list.browser.test.tsx, apps/web/src/opendata/find-data-screen.browser.test.tsx, apps/web/src/admin/assistant/settings/models.browser.test.tsx, apps/web/src/admin/members.browser.test.tsx, apps/web/src/themes/theme-library-write.test.ts, apps/site/src/demo/editor-look/EmbedPanel.browser.test.tsx, apps/site/src/demo/test/demo-pointer.browser.test.tsx, apps/site/src/docs-demos/style/use-a-theme/use-a-theme.browser.test.tsx, apps/api/tests/theme-routes/routes.test.ts | plans/archive/test-suite-consolidation.md | | opus | merged | deliver/test-consolidation-4e | |

Lanes edit test files only inside their folders.
#### Lane 4/a brief (editor and visualize duplicates)

- Goal: RFC section 5's editor bullet and the appendix "Visualize and editor" rows, except the ones phase 2 already handled (`ChartTypeTab` Area, `UploadBoundaries:242`).
- Rows: `match-regressions:118` into `MatchSection:194` (Redo step) and `:197`; `match-keyboard:130,142` (keep one); `color-regressions:58` into `ColorSection:79`, `:160` trimmed, `:373`; `upload-map:119` (keep it or fold its four fills into `UploadBoundaries:170`); `UploadBoundaries:271`; `editor-notice:293` into `:382`; the stopped-server pair (`signed-out:147` into `local-mode:161`, `editor-notice-local:106` carrying the single primary button color); `editor-notice-local:35` into `local-mode:112`; `autosave-attach:133` (keep `autosave-attach-current-write`); the export-notice CSV row (find it by name in `apps/web/src/editor/`).
- Oversized tests (user direction: a test doing too much work is an anti-pattern): in your folders, find tests that string several independent behaviors together, starting from the appendix "single tests over 8 s" and then any other test whose body walks through more than one behavior. Split each into focused cases, each setting up what it needs and asserting its whole result, named for its behavior. Keep a chain in one test only where a later step depends on state an earlier step left (say so in a comment). The split must keep every assertion (inventory before and after) and each new case must fail under a product break for its behavior. A test that is slow for one behavior's inherent cost stays whole; say which you kept and why.
- Common rules: the RFC appendix (section "Appendix: findings by area") is the list; line numbers there are from 8e1a31b8 and drift, and phases 2 and 3 already moved some rows, so match by test name and skip any row already gone (say which). For each duplicate: list everything it asserts, add what the keeper lacks to the keeper, see each added assertion fail under a product break (name the line), then delete the duplicate. A row the appendix marks "optional" is your call; say what you chose. Edit test files only, inside your folders; a product change or a file outside them is a stop-and-report. Filtered runs only: each touched file once after the change, and each changed keeper alone with `-t`. Report the file count and the test count before and after for your folders.

- Also (phase 2 review follow-up): the deleted Show-more case was the only test of `ShowMore`'s grouped count (`match/ShowMore.tsx:21`, `Show 2,997 more`). Give the merged Show-more case in `match-regressions.browser.test.tsx` a group large enough that its label crosses 1,000, assert the grouped label, and see it fail with `${hidden}` in place of `groupedCount`.

#### Lane 4/b brief (assistant, data, publish, library, opendata duplicates)

- Goal: RFC section 5's data/publish and assistant bullets and the appendix "Assistant" and "Data, publish and themes" rows, except rows phases 2 and 3 handled (`reply-text`, `usage refusals`, `server-themes`).
- Rows: `no-auto-run:204` (drop Anthropic); `conversation` Line style and IME rows; `assistant-panel:445`+`:514` merge; `assistant-panel:457` into `setup-card:456`; `organization:609`, `organization:266`; `find-data-session:54`, `:171` into `author-journey:294`; `find-data-final-review:88` into `:535`; `data-edits:249` into `:149`; `grid:55`; the unpublished-column refusal into `EmbedSection:507` (from `:274` and `export-errors:243`); `library/new-chart-theme:88,176,218`; `xlsx-import:138,167`; `backup:148` (library browser file); `find-data-search:472` into `find-data-screen:437` (both under `apps/web/src/opendata/`). `MultiSelect` is under `apps/web/src/ui/`, lane 4/a's folder: leave it.
- Oversized tests (user direction: a test doing too much work is an anti-pattern): in your folders, find tests that string several independent behaviors together, starting from the appendix "single tests over 8 s" and then any other test whose body walks through more than one behavior. Split each into focused cases, each setting up what it needs and asserting its whole result, named for its behavior. Keep a chain in one test only where a later step depends on state an earlier step left (say so in a comment). The split must keep every assertion (inventory before and after) and each new case must fail under a product break for its behavior. A test that is slow for one behavior's inherent cost stays whole; say which you kept and why.
- Common rules: the RFC appendix (section "Appendix: findings by area") is the list; line numbers there are from 8e1a31b8 and drift, and phases 2 and 3 already moved some rows, so match by test name and skip any row already gone (say which). For each duplicate: list everything it asserts, add what the keeper lacks to the keeper, see each added assertion fail under a product break (name the line), then delete the duplicate. A row the appendix marks "optional" is your call; say what you chose. Edit test files only, inside your folders; a product change or a file outside them is a stop-and-report. Filtered runs only: each touched file once after the change, and each changed keeper alone with `-t`. Report the file count and the test count before and after for your folders.

#### Lane 4/c brief (API duplicates and MCP map saving)

- Goal: RFC section 5's API and MCP-map-saving bullets and the appendix "API" rows.
- Rows: `member-scope/charts.test.ts` (whole file, after checking each case against its keepers); `accounts-mode/routes:42` (keep signed-out `/me`, CSRF `/me/tokens`, one admin row); `public-mode-regressions:242`; `mcp/origin-validation:34` (carry the empty body into `guards:126`); `guards:126`'s 413 half; `map-regressions:874`; `map.test:174`; `map.test:532` trimmed to schema and enum agreement; `server.test.ts:21` (health over a socket) and `:48`; `presence-route:63`.
- MCP map saving: rewrite one HTTP chart-route test and one `saveChart` test on `createMemoryStore` so each fails with `withoutBundledGeometry` removed from that path (show both breaks), keep `map.test:549`'s direct file-store `put` half, then delete the rest of `:549` and `:565`.
- Oversized tests (user direction: a test doing too much work is an anti-pattern): in your folders, find tests that string several independent behaviors together, starting from the appendix "single tests over 8 s" and then any other test whose body walks through more than one behavior. Split each into focused cases, each setting up what it needs and asserting its whole result, named for its behavior. Keep a chain in one test only where a later step depends on state an earlier step left (say so in a comment). The split must keep every assertion (inventory before and after) and each new case must fail under a product break for its behavior. A test that is slow for one behavior's inherent cost stays whole; say which you kept and why.
- Common rules: the RFC appendix (section "Appendix: findings by area") is the list; line numbers there are from 8e1a31b8 and drift, and phases 2 and 3 already moved some rows, so match by test name and skip any row already gone (say which). For each duplicate: list everything it asserts, add what the keeper lacks to the keeper, see each added assertion fail under a product break (name the line), then delete the duplicate. A row the appendix marks "optional" is your call; say what you chose. Edit test files only, inside your folders; a product change or a file outside them is a stop-and-report. Filtered runs only (`bun test` from `apps/api`): each touched file once after the change, and each changed keeper alone with `-t`. Report the file count and the test count before and after for your folders.

- Also (phase 2 review follow-up): the single API clock doesn't reach the store production accounts mode uses. `Attribution.storeFor` wraps the file store (`derivesMeta: true`), which stamps with its own `now` (`src/main.ts`, `now: Date.now`), so `clock.test.ts`'s chart case, run on `createMemoryStore`, never takes that path. Pass the accounts clock into the local store in accounts mode, rewrite the chart case over the attributed file store (as production builds it), and see it fail with the store's own `Date.now` put back. This needs `apps/api/src/main.ts` and whatever module builds the local store; they are in your row.

#### Lane 4/d brief (site duplicates)

- Goal: RFC section 5's site bullet and the appendix "Site" rows.
- Rows: the per-landing full plays keep only what `describeDemo` lacks (per landing in the appendix); target identity may move into `describeDemo` case 1 only if `apps/site/src/demo/test/describe-demo.ts` is yours (it is under `apps/site/src/demo/`); the four takeover analytics tests become one `capturesFor(sdk, entry.id)` check in case 6, expecting `play` before `takeover` for autoplaying landings; caption, 40rem, pin and keyboard repeats become shared helpers with the pin and keyboard behavior tested once in the desk landing; `demo-pointer:2836` (keep a drag-failure row if no other test has one); `maps.browser:148` trimmed to its Undo-label sequence.
- Phase 3 lane b changed `describe-demo.ts` (a chapter cache) and `use-live-chart.ts`; start from the phase 4 scaffold, which includes them.
- Oversized tests (user direction: a test doing too much work is an anti-pattern): in your folders, find tests that string several independent behaviors together, starting from the appendix "single tests over 8 s" and then any other test whose body walks through more than one behavior. Split each into focused cases, each setting up what it needs and asserting its whole result, named for its behavior. Keep a chain in one test only where a later step depends on state an earlier step left (say so in a comment). The split must keep every assertion (inventory before and after) and each new case must fail under a product break for its behavior. A test that is slow for one behavior's inherent cost stays whole; say which you kept and why.
- Common rules: the RFC appendix (section "Appendix: findings by area") is the list; line numbers there are from 8e1a31b8 and drift, and phases 2 and 3 already moved some rows, so match by test name and skip any row already gone (say which). For each duplicate: list everything it asserts, add what the keeper lacks to the keeper, see each added assertion fail under a product break (name the line), then delete the duplicate. A row the appendix marks "optional" is your call; say what you chose. Edit test files only, inside your folders; a product change or a file outside them is a stop-and-report. Filtered runs only: each touched file once after the change, and each changed keeper alone with `-t`. Report the file count and the test count before and after for your folders.


#### Lane 4/e brief (multi-behavior tests found by the repo-wide sweep)

- Goal: apply "One test, one behavior" to the candidates a read-only sweep found after lanes 4/a to 4/d (about 7,150 tests read by signal, about 65 by body). Split each test that joins independent behaviors into one case per behavior, each with its own setup, its whole-result assertions and a behavior name. Keep a chain whole only where a later step depends on state an earlier step left, with a comment saying which.
- Strong candidates (split unless reading the body shows a real dependency; say which):
  - `assistant-session` "ignores empty requests, refuses sends in viewer mode, applies suggestions, and treats malformed stored records as none": four behaviors.
  - `accounts/api` "Ada reads profiles and members, manages tokens and invites, and resets an added member": profile and members, tokens, invites, member lifecycle, invite refusals, password change. Invites' link feeding `useLink` can be set up per case. Also read "round trips every assistant API method" in the same file and judge it.
  - `next-step` "clears the composer after Use and guides empty chat…": composer cleared, example buttons, Choose a chart type, draft across navigation, Suggest charts.
  - `TooltipsSection` "columns, label and format edits each leave one undo step…": the rule's own example.
  - `theme-editor` "built-ins disable editing and duplicate immediately…" and `theme-brand` "a built-in Brand is read-only, and its copy saves and reloads…": read-only inventory and Duplicate are separate.
  - `routes.test.ts` (theme routes) "local mode does not mount themes and accounts OpenAPI lists all eight theme operations": two apps, two behaviors.
  - `EmbedPanel` (site editor-look) "shows the editor's named controls, address, code choices and downloadable columns".
  - `demo-pointer` "dropFile carries a file from outside the island, drops once without DOM events, and forwards the same payload without a pointer".
- Weaker candidates (read each and decide; split only where the behaviors are independent and the split costs less than a couple of seconds of repeated setup; say why for each you keep):
  - `SortingSection` "Name, Value and Reverse each rewrite the full order" (the Reverse steps lean on the sort before them).
  - `EmbedSection` "Publish makes Download embed primary and disables both embed actions while making the folder".
  - `ImageSection` "Chart only removes title and footer while transparent SVG keeps legible axis labels".
  - `recipe-list` "derive steps move within the tail and removing thinning restores the source rows".
  - `find-data-screen` "ten rows show full and sparse summaries, and keyboard selection updates the full detail".
  - `output-path` "the key stays out of projects, downloads, storage and console output" (one property over many surfaces; `test.each` over surfaces is one option).
  - `LabelsSection` "Donut labels offer format, prefix and suffix".
  - `models` "search by name and id, filter and allow shown models, then persist the complete policy in list order".
  - `theme-library-write.test.ts` "saves without embedded data, returns complete metadata and announces only successful writes" and "imports assets by their bytes, replaces at the planned revision, copies, and round-trips exports".
  - `members` "shared filters narrow invites, replace unmatched members, and Clear filter restores rows and focus".
  - `use-a-theme` "sets each dark mode and locale, then restores the theme default with core's labels".
  - `conversation` "two change links, then Undo" (name approximate; find it by those steps).
- Each split: list the old test's assertions and the new case holding each; see each new case fail under a product break for its behavior (name the line) and pass alone with `-t`. Test files only; a product change is stop-and-report. Filtered runs only, each touched file once.

### Phase 5: Playwright moves

Demo: root and site Playwright suites are shorter; moved cases fail in Vitest when their product line is broken.
Depends on: phase 4
Scaffold: d2a98fd8
Tag: test-consolidation-phase-5

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | e2e/studio.spec.ts, e2e/local-mode.spec.ts, e2e/account-menu.spec.ts, e2e/accounts.spec.ts, e2e/specimen.spec.ts, e2e/library.spec.ts, e2e/mcp.spec.ts, e2e/support/, apps/web/src/steps/data/, apps/web/src/editor/, apps/web/src/library/, apps/web/src/test/, apps/api/tests/accounts-mode/ | plans/archive/test-suite-consolidation.md | | opus | merged | deliver/test-consolidation-5a | |
| c | M | e2e/embed.spec.ts, e2e/data-grid.spec.ts, apps/web/src/store/capacity.test.ts, packages/embed/test/, packages/embed/vitest.config.ts, scripts/report-timings.ts, scripts/report-timings.test.ts, package.json | plans/archive/test-suite-consolidation.md | | sonnet | merged | deliver/test-consolidation-5c | |
| b | M | apps/site/e2e/, apps/site/playwright.config.ts | plans/archive/test-suite-consolidation.md | | opus | merged | deliver/test-consolidation-5b | |

Lanes 5/a and 5/c add Vitest, node or `bun test` cases for moved Playwright cases beside the code they cover, inside their rows.
#### Lane 5/a brief (root Playwright moves)

- Goal: RFC section 6's root items except the embed build checks and the timings (lane 5/c), and open decisions 1 and 3.
- Rows: `e2e/studio.spec.ts` invalid imports, reduced motion and resize, and data-view exports (to the browser tests beside each feature); `e2e/local-mode.spec.ts` token refresh (the browser harness can stop, rewrite and restart the local server: extend `apps/web/src/test/` if needed); `e2e/account-menu.spec.ts` sign-out network failure (no Vitest test asserts its sentence today); `e2e/accounts.spec.ts` signed-out GET case once an `apps/api/tests/accounts-mode/` test asserts the GET `signed_out` envelope; `e2e/specimen.spec.ts` loading its page twice; the 320 px overflow checks in `library.spec.ts` and `specimen.spec.ts` deleted (assumption 1); `e2e/mcp.spec.ts:7` per assumption 3 (find whether any other test drives the MCP SDK client transport end to end; keep it with its boundary named if none does, else delete; say which).
- Common rules: line numbers in the RFC predate two landings; match by test name. Each move adds the Vitest (or node, or `bun test`) case first, sees it fail under a product break (name the line), then deletes the Playwright case; list everything the Playwright case asserted and where each item lives now, including viewport, persistence and round-trip checks. A Playwright case that does need its boundary stays, with the boundary named in a comment. Apply the "One test, one behavior" rule to specs you touch. Filtered runs only: the touched Vitest files once, and the touched specs with `bunx playwright test <spec>` after `bun run build` (root) or as the site's `e2e` script needs (site); don't run the whole suites. Report spec counts and times before and after.

#### Lane 5/b brief (site Playwright)

- Goal: RFC section 6's site items.
- Rows: `apps/site/e2e/routes.spec.ts` redirects: check each with `request.get(from, { maxRedirects: 0 })` (status and `location`), keeping one full navigation per redirect kind; `site.spec.ts` case that overlaps `routes.spec.ts` (match by what it asserts); `landing-phone.spec.ts` onto `page.clock` as `landing-shift.spec.ts` does (it waits up to 90 s in real time today); `analytics.spec.ts` real-time delivery waits and flush sentinel replaced with a held clock.
- Common rules: line numbers in the RFC predate two landings; match by test name. Each move adds the Vitest (or node, or `bun test`) case first, sees it fail under a product break (name the line), then deletes the Playwright case; list everything the Playwright case asserted and where each item lives now, including viewport, persistence and round-trip checks. A Playwright case that does need its boundary stays, with the boundary named in a comment. Apply the "One test, one behavior" rule to specs you touch. Filtered runs only: the touched Vitest files once, and the touched specs with `bunx playwright test <spec>` after `bun run build` (root) or as the site's `e2e` script needs (site); don't run the whole suites. Report spec counts and times before and after.

#### Lane 5/c brief (embed build checks and timings)

- Goal: RFC section 6's embed build checks and open decision 2.
- Rows: `e2e/embed.spec.ts` "Deployment manifest serves every built file, applies OpenChart CSS and stays within gzip budgets": move the manifest, hash and gzip-budget checks to a node test under `packages/embed/test/` that reads the built output (build it in the test's setup or read `dist/` after the root build, whichever the package's scripts already support; say which and how CI gets the build); keep the CSS cascade block in Playwright with its boundary named. `apps/web/src/store/capacity.test.ts` median-under-200 ms and `e2e/data-grid.spec.ts` median frame rate and longest frame: keep every functional assertion, remove the wall-clock thresholds from the tests, and add `scripts/report-timings.ts` that measures and prints them without failing, plus a `package.json` script to run it and a small `scripts/report-timings.test.ts` for its parsing or formatting. Bundle size is the model (reported, gated only on large jumps).
- Common rules: line numbers in the RFC predate two landings; match by test name. Each move adds the Vitest (or node, or `bun test`) case first, sees it fail under a product break (name the line), then deletes the Playwright case; list everything the Playwright case asserted and where each item lives now, including viewport, persistence and round-trip checks. A Playwright case that does need its boundary stays, with the boundary named in a comment. Apply the "One test, one behavior" rule to specs you touch. Filtered runs only: the touched Vitest files once, and the touched specs with `bunx playwright test <spec>` after `bun run build` (root) or as the site's `e2e` script needs (site); don't run the whole suites. Report spec counts and times before and after.


## Log

- 1/c merged: rule and coverage map; accepted folder-level map and dropping the specimen keep-list line (its only check was 320 px; phase 5 deletes the test).
- 1/b merged: nested durations JSON, ties to the lowest shard index, 1000 ms fallback, durations seeded from CI run 48892607432 (839/839 files). Gate wiring for its test added by the orchestrator (test:site, CI site job). Open: shard 1 runs development React, which is slower than the recorded production timings once 1/a lands; check shard 1's CI time after phase 1 and weight it if it becomes the straggler.
- 1/a merged after one fix round: production React for web-browser (2544/2544, 384 s vs 468 s dev on the Mac at 4 workers, about 18%); landmark banner-or-main then the opening notice; separate optimizer caches per mode; react-dom prebundled. 13 files fixed for production React (act replaced by flushSync-based flushes or condition waits, remounts proven by waiting for the placeholder). Frame-rate flags rejected: 6% faster but zoom "Space drag starting on a bar" failed under load with them. Accepted: the scratch-root `flushEffects` in editor-notice, since production React has no public effect flush.
- Phase 1 review: block (two rerender pairs, EmbedSection:768 and find-data-final-review:339, never remounted on production React) fixed with the placeholder wait; the EmbedSection case passed with `writeSiteAddress` removed before the fix and fails after. Follow-up (zero-span files recorded as 0 ms) fixed with a test seen failing. Not fixed: recorded durations are first-test-start to last-test-end and leave out import and setup; balance on CI is checked after the merge (see Follow-ups).
- Phase 1 gate: `rr gate` 10/10. `rr vitest-ci` on prod: shards 3-6 passed; shard 1 (dev React, 766 s) failed AnnotateTab "each text field updates live…" on the 30 s timeout, shard 2 (609 s) failed backup-refresh "a signed-out refresh…" (alert not found in 5 s). Both pass alone on prod (8/8, 5/5), so they fail only under the six-shard load; neither file changed in phase 1. Root-causing them is lane 2/f. Review-fixed files 3/3 on prod.
- 2/c merged: v1 fixtures pinned to literal chart types and recipes in core; outside-change node cases moved to chart-session.test.ts; limitPercent node-tested.
- 2/d merged: checkAssets and localToken extracted to src/cli; folder-failure, token and asset refusals in-process; cli.test.ts 25 to 18 processes; match-summary node rows. Kept :681 and :632 end to end (real data, nearFirstFew).
- 2/b merged: region ranking, shown counts, combine order, upload size and role labels node-tested; ChartTypeTab keeps Pie and Table type rows, dates and two-numbers suggestion rows; one browser case keeps the Show more wiring for both groups.
- 2/a merged after one fix round: reply-text renders ReplyText directly (16 s to 0.1 s); organization and model-choice node tests (model-choice rows write then read, so they fail without the Storage stub); early-ending note moved to the session harness. Fix round: the toolbar Undo reaching the session through useAssistant is asserted by the next request's history in the failed-reply case, seen failing with editorChanged removed.
- 2/e merged after the ownership widening: analyticsConfig unit-tested, two probe builds deleted (site build tests 41 s to 19 s); one clock per app in accounts mode, ClockConflictError for a second clock, users.ts writes take now. Left: MCP tool writes keep their own mcp.now (production defaults agree; see Follow-ups).
- 3/c merged: shared accounts servers for server-themes (29 to 18 spawns, 29 s to 21 s), baseline checked at each test's start and in its cleanup; 503 and 401 rows deleted with their coverage listed in the hand-off.
- 3/a merged: second pass kept on 12 rows (one per consumer and ref kind, the Data and null routes); checkMark finds the trigger by name. Finding: Visualize tabs force-mount, so the second pass proves navigation back to the route, tab and section from another tab, not a consumer mounting with a mark already set (that case was never covered; see Follow-ups). Saves 15-20 s, below the RFC's estimate.
- test:server after 2/e: 1799 tests, 1 failure in apps/api/tests/system/helpers.test.ts (free space bracketed between two statfs reads; fails when free space moves both ways while other builds write). Rewritten to read in a still window and compare exactly; the change landed inside commit 25b3a117 by mistake. Linux check that it fails with bfree is pending (APFS reports bfree equal to bavail).
- 3/b merged after two widenings: describeDemo caches each chapter's settled prefix per walkthrough (case 3 summed 132 s to 92 s). Found a product bug: a site chart drawn while its theme face loads keeps fallback metrics; useLiveChart now redraws on document.fonts loadingdone (hook test with a late real FontFace, seen failing without the listener); use-a-theme seek(0) passes alone. Editor preview likely has the same gap for bundled faces (unverified); the embed redraws after fonts.ready but not for faces that start loading later (see Follow-ups).
- Phase 3 related tests on the merged branch: site demos, landings and docs demos plus server-themes 112 files, 1148 tests; the four hand-editable files 100 tests. Tagged before phase 2 finished; its review runs while 2/f finishes.
- Phase 3 review: block (the loadingdone redraw snapped running transitions and fired for any face) and follow-up (tables redrawn, dropping the scripted search) both fixed in 3/b: a probe showed any OpenChart update mid-transition snaps it and there is no transition-end hook, so useLiveChart now waits for the spec's faces before drawing (spec-fonts.ts) and has no listener; tables never wait. Three hook tests, each seen failing under its break.
- 2/f merged: AnnotateTab's single test made about 19 chart redraws at 1.5-3 s each under load (dev React), so it split into five cases of two adjacent fields (0/3 before, 5/5 after under 5 shards plus 18 busy loops; each undo now checked against the edit before it only). backup-refresh was slowness: the 5 s poll covered the backup POST, the sign-out command and the refusal; it now waits for the sign-out to complete first, as the file's first test does (5/5 after). No product change.
- Phase 2 review: no blocks; two follow-ups assigned to phase 4 (the Show-more grouped label to 4/a; the clock not reaching the attributed file store to 4/c).
- Phase 2 gate (with phase 3): `rr vitest-ci` on prod all six shards green (12,019 tests), `rr gate` 10/10. The disk test fails on Linux with `bfree` in place of `bavail` and passes restored.
- 4/c merged: API duplicates removed per the appendix (member-scope/charts whole file, one accounts route row, the 421 repeat, origin Host into guards, the 413 half, map-regressions and map.test repeats, server.test to health over a socket, presence guard probe); MCP map saving pinned by the existing memory-store tests, each seen failing with the strip removed from its path; openLocalStore moved to src/local-store.ts and takes the accounts clock (clock test over the real file store). Four map tests split by behavior. API test files outside the touched ones were not audited for oversized tests (none in the >8 s list; bun test files are fast).
- 4/d merged after one fix round: per-landing full plays keep only what describeDemo lacks; four takeover analytics tests became case 6's `[play, takeover]` check; target identity checked in case 1 for every demo; pin, caption and 40rem repeats share helpers in landing-demo.ts; demo-pointer:2836 deleted, maps:148 trimmed; three oversized tests split (WalkthroughIsland seek/Play 11.9 s to 2.9 s). Fix round: a product bug, the data phone still drawn at 316 px so its title was 21 px against the live 20 px; now drawn at 301 px and the full 40rem check is back.
- 4/a merged: editor and visualize duplicates removed with their checks carried (stopped-server pair into local-mode, local conflict row, Redo step into MatchSection, ramp and legend names into ColorSection, the empty live region on the other export rows); Show-more label now crosses 1,000 and fails without groupedCount; four oversized tests split (AnnotateTab guidance and clearing, highlight SQL, AnnotationsSection settings, ReadersSection tooltip). Found a primary-button color check that read mid-transition and could not fail; the carried check waits for animations. Worked from the slow-test list only, not a sweep of every file.
- 4/b merged: assistant, data, publish, library, opendata and admin duplicates removed with their checks carried into keepers (IME into assistant-panel, out-of-credit into setup-card, composed refusal into author-journey Retry, no-match into find-data-final-review, invalid numeric edits into data-edits and cell-errors, the two embed refusals into one EmbedSection case); oversized tests split (author-journey into three, fix-with-assistant into five with the 1440 px row dropped, the Enter test into four, key-lifecycle, attribution). Three negative checks were not seen failing for want of a non-contrived break (data-edits no repeat fix, embed no files, find-data-screen /data hash).
- Phase 4 review (a to d): one block, the merged embed refusal case's no-files and no-console checks ran in the same tick as the click and could not fail (refusal is computed at render); sent to lane 4/e, which owns the file. Two follow-ups taken now as a 4/c fix round: the accounts theme store still stamps Date.now, and main.ts's clock wiring was untested. Kept data-edits' page-wide no-repeat-fix check; find-data-screen's /data hash check kept as a positive check. All the risky deletions checked had keepers.
- Phase 4 Linux run: shards 1-4 and 6 green; shard 5 failed `theme-edit` "name changes leave all four existing drawings undisturbed" (four attribute mutations). Cause, from logged records on prod: the observer started while the Map and Table previews were still mounting and the line chart's font-watch redraw was still owed; `stroke()` waited only for the Line preview. Not the rename (25 settled runs, zero mutations). Fixed in the test: observe only once all four previews are drawn, fonts ready (`data-oc-fonts-state`) and no animations run; fails with 679 records when ThemeSheet's spec memo depends on the whole theme. Unfixed failed at run 1 on prod; fixed 10/10, 5/5 under parallel load, 10/10.
- 4/e merged: 15 multi-behavior tests split (assistant-session, accounts api, EmbedSection, next-step, TooltipsSection, theme-editor and theme-brand, theme routes, site EmbedPanel, demo-pointer dropFile, ImageSection, recipe-list, find-data-screen, LabelsSection, theme-library-write, use-a-theme, conversation change links), 6 kept whole with comments (Sorting, assistant API round trip, output-path, models, members). Every new case seen failing under a product break. The embed refusal checks now wait for a permitted image export through the same export lock before asserting no zip, no window and no console error; each fails under its break. Same 21 files: 374 tests in 181.9 s summed to 430 tests in 175.3 s. The conversation change-link checks now press from another tab, since the running reply switches tabs itself.
- Phase 4 gate: `rr vitest-ci` on prod all six shards green (12,054 tests), `rr gate` 10/10.
- 5/c merged after one fix round: the embed manifest, hash and gzip-budget checks moved to `packages/embed/test/embed-build.test.ts` (`bun test`, builds the folder itself), each seen failing under a build-script break or a lowered budget; serving stays in `e2e/embed.spec.ts` byte for byte (the fix round restored that after a length-only weakening) and the CSS cascade is its own Playwright case. capacity and data-grid keep their functional checks; their timings print `TIMING` lines that `bun run report:timings` collects and never gates on. The orchestrator wired `test:embed-build` into the gate and CI's verify job (not into `test:server`, which stays apps/api only) and added both scripts to AGENTS.md.
- 5/a merged: studio's invalid imports, reduced-motion Replay, Phone round trip and data-view exports, local-mode's token refresh after a restart, account-menu's sign-out network failure and accounts' signed-out GET envelope moved to Vitest or `bun test`, each new case seen failing under a product break; the 320 px checks deleted (assumption 1); `e2e/mcp.spec.ts` deleted (assumption 3: the SDK client transport runs through about 20 `apps/api/tests` files and over a real socket in `tests/release/mcp.test.ts`). Root Playwright 26 cases in 43.8 s to 18 in 33.9 s. The harness gained `restartWithToken()`, and its page proxy routes a cookie-only request to the accounts server. One moved check (the hidden chart's viewBox right after a Data edit) was never seen failing. Orchestrator: updated docs/testing.md and playwright.config.ts, removed the root `@modelcontextprotocol/client` devDependency that only the deleted spec used.
- 5/b merged: the 33 docs redirects checked as one status-and-location table with `maxRedirects: 0` plus one navigation per kind; site.spec's CSP case folded into routes (post page added, search its own case); landing-phone and analytics on an installed, stepped `page.clock`. The analytics decline cases could not fail before (unload does not flush heatmaps, so the web-vitals sentinel never saw them); they now run the clock past the 5 s heatmap flush and wait on a marker, and fail with heatmaps on. The landing-phone pinch case timed out on the base in the full site run; it passes on the clock. analytics 57 s to 16 s, landing-phone about 51 s to 11 s.
- Final review, cross-phase (phases 1 to 4): four blocks. (1) `readDiskSpace` still reported `bfree`: the disk test's deliberate break was committed with the test rewrite in 25b3a117 and never restored; restored to `bavail`. (2) Three test basename pairs broke the new unique-name rule; renamed with `git mv` (seeded-chart-theme, default-theme-at-birth, model-allowances, usage-by-model, uploaded-font-output, theme-font-choice) and `apps/web/src/test/test-names.test.ts` now enforces it (fails on a duplicate). (3) The data phone still's width fix had no test that could catch a revert; sent to a fix lane. (4) No phase logged CI times and the duration weights are from a dev-React run: refresh them from main's first CI run after merge and log the job times then. Follow-ups taken: a Harness section in docs/testing.md and a production-React line in the rules; `textStacks` and `fontLoaded` no longer exported.
- Final review, phase 5: one block, the hidden-chart viewBox read in data-edits cannot fail (the hidden chart doesn't redraw and the read is synchronous); plus reduced motion faked through `matchMedia` instead of emulated, `restartWithToken`'s fixed token can collide across workers and `request()` keeps the old token, `report:timings` prints nothing when a TIMING line is missing, three orphaned e2e helpers, and the embed keep-list line. All taken in the fix round.
- Final fix (stills): `dataStills(project)` in `data/data-stills.ts` draws the four data stills for Data.astro and the test; built index.html byte-identical before and after; the 40rem check now fails when the compact still reverts to 316 px.

- Final fix (web): the hidden-chart viewBox read deleted (export and persistence checks cover the case); reduced motion emulated through an `emulateReducedMotion` browser command (`page.emulateMedia`) instead of a `matchMedia` spy, failing under a reduced-motion guard in `replay()`; `restartWithToken()` generates a random token and `request()` uses the current one; `replay`, `previewThrough` and `closeDialog` removed from e2e support.
- Final gate: changed browser files 5/5 in a loop on prod; `rr vitest-ci` all six shards green (12,063 tests); `rr gate` 10/10.

## Follow-ups

Closeout on `deliver/test-closeout`, 2026-12-12. The appendix records the original loaded run.

- Closed — `change-target.browser.test.tsx` presses an assistant change from Data. Annotate mounts with Tooltips marked, expanded and showing the changed fields. Initializing a disclosure as already revealed left it closed and failed the test.
- Closed — `AssistantPanel` uses empty requests for focus. Leaving Find data clears the draft. Theme export gathers all missing asset ids once, in order. The store's `allowWrite` owns the reserved-id rule. Import checks it before uploading fonts because relying on the final save alone left an orphaned upload.
- Closed — Vitest derived action deadlines from the remaining test time. The Playwright provider now gives locator actions the same five seconds as condition waits in every Chromium project. A temporary missing-control probe covered click, double and triple click, hover, fill and clear. No test asserts elapsed time.
- Closed — Pagefind normally fetches and compiles WebAssembly in a worker. When that worker cannot load, the page fetches the index and compiles the module itself. Removing either `connect-src 'self'` or `'wasm-unsafe-eval'` failed the fallback search in `apps/site/e2e/routes.spec.ts`. Both stay.
- Closed — Astro and the browser tests now share `annotateStills` and `refineStills`. Changing either desktop or phone height breaks the corresponding comparison. The empty Title and Y axis title drafts have separate Undo cases.
- Closed — startup purge uses the clock supplied to accounts bootstrap. First-run samples, the daily purge, live and offline backups and MCP writes read the same clock. Tests drive the production server entry point with a fixed time and advance its daily timer, and check MCP writes through the app.
- Closed — a real bundled face loaded after the first draw left fallback measurements in the preview and embed. `watchDraws` in `packages/mount` now asks a chart or map to remeasure when a matching face arrives. Tables reflow without losing their search. Preview, embed and image export each compare the late result with a fresh render.
- Closed — [job times and shard rebalance](test-suite-consolidation.md#closeout-measurements) from the first successful main run. The six reports refreshed 917 file weights. The 44% gap triggered a new allowance for editor browser files on the development React shard.

### Review of the long cases

The 35 rows below predate the earlier splits. The current tests group steps only where one step supplies the state needed by the next.

| Cases from the appendix | Current coverage and reason |
| --- | --- |
| Text fields, Text summary, note controls, alt text | `AnnotateTab` has adjacent edits to check undo isolation and separate guidance and clearing cases. `AnnotationsSection` separates text, connector and phone settings. Alt text must survive a type switch. |
| Key lifecycle, limit precision, assistant usage | The unreadable key and its replacement are separate tests. The two removal cases exercise a concurrent removal and retention of the entire catalog respectively. Precision errors and a removed member live in `refusals` and `limits`. Each account-menu row checks a distinct response. |
| Backup refresh, deleted file, attribution | The refresh cases each observe one backup through the status response. Deletion needs a folder save. Separate member and agent writes cover different authors. Consecutive conflicts catch a cached editor name after a rename. |
| Suggestions, grouping, county picker, readers, layout | Each suggestion or grouping case follows one selection through rendering and undo. County Change and Cancel are separate outcomes. Zoom undo, tooltip order, and theme snapshot history each need the preceding state. |
| Title focus, version 1 import, request highlighting | Typing replaces the title selected by the click. The filtered migration and the colors of one JSON request each have one result. |
| OpenData author journey, check requests, own key | Query correction, import, charting and repeated refusal have separate cases. Check prefill, reopening, replacement and sending are tested separately. A second workspace exposes a leaked host preference. |
| Walkthrough seek, wrapped entries, Publish, demo replay | Play uses the state left by seeking. The two viewport rows each measure a wrapped layout. Publish checks a single constrained ending. Replay must start from the completed run to catch stale state. |

## Appendix: single tests over 8 s on the loaded Linux run

From `rr vitest-ci` on prod after phase 1 (six shards on one host, so times are inflated by load). Time is a signal to read the test, not the verdict. `?` means the name didn't grep cleanly; find it by its words.

| ms | File | Test |
| --- | --- | --- |
| 32486 | ? | each text field updates live and commits one undoable edit on blur, preserving the other edits |
| 23331 | apps/web/src/admin/system/backup-refresh.browser.test.tsx | backup stays working until status answers, then updates the snapshot and disk banner together |
| 19757 | apps/web/src/steps/visualize/chart-type/geography-picker-counties.browser.test.tsx | Change on a matched county map with another State column is one undo step |
| 19190 | apps/web/src/editor/canvas/canvas-focus.browser.test.tsx | a title click opens Text and typing replaces the selected title in one undo step |
| 19136 | apps/web/src/steps/visualize/chart-type/chart-type-operations.browser.test.tsx | pressing a narrowed suggestion uses the selected Values, keeps chrome and leaves its named undo step |
| 17985 | apps/web/src/admin/system/backup-refresh.browser.test.tsx | a signed-out refresh after a successful backup keeps sections and shows one notice under the controls |
| 17102 | apps/web/src/admin/assistant/settings/key-lifecycle.browser.test.tsx | an unreadable key warns without requesting a catalog, and replacing it loads models |
| 15647 | apps/web/src/steps/visualize/annotate/AnnotateTab.browser.test.tsx | Text fields show their guidance and summary and clear back to Title alone |
| 15483 | apps/web/src/assistant/author-journey.browser.test.tsx | carries corrected OpenData into a chart, then continues a limited setup without losing its edits |
| 14676 | apps/web/src/admin/assistant/settings/key-lifecycle.browser.test.tsx | removing a key already removed in another tab shows Resource not found |
| 13478 | apps/web/src/ui/highlight.browser.test.tsx | highlights JSON values in the Sent request body and keeps property names in ink |
| 12181 | apps/web/src/library/account-menu/assistant-usage.browser.test.tsx | an assistant that has never been enabled adds no account header section |
| 12023 | apps/site/src/demo/react/WalkthroughIsland.browser.test.tsx | a motion-enabled seek renders only its result, and Play then restores that chapter start |
| 11948 | ? | keeps the chart and newest wrapped entry together at 360 by 640 |
| 11843 | apps/web/src/admin/assistant/usage/limits.browser.test.tsx | an invalid precision is refused and saving a removed member reloads a former member |
| 11609 | ? | keeps the chart and newest wrapped entry together at 375 by 812 |
| 11530 | apps/web/src/steps/visualize/annotate/AnnotationsSection.browser.test.tsx | text, connector and phone settings each commit a named note edit |
| 11311 | apps/web/src/steps/visualize/chart-type/chart-type-operations.browser.test.tsx | pressing a suggestion applies the selected Columns with its undo label and moves In use |
| 11138 | apps/web/src/editor/editor-notice-local.browser.test.tsx | a deleted chart file shows the complete folder failed-save notice |
| 10783 | apps/web/src/library/attribution.browser.test.tsx | conflict notices name the saved editor and time, including after Bea renames herself |
| 10241 | apps/web/src/steps/visualize/chart-type/ColumnsSection.browser.test.tsx | "None" clears Group by and records "Clear Group by" when Labels are unique |
| 10233 | apps/web/src/steps/data/project-format.browser.test.tsx | the version 1 filtered file opens upgraded |
| 10128 | apps/web/src/assistant/organization.browser.test.tsx | keeps an own-key choice on its host when another workspace opens in this tab |
| 9936 | apps/web/src/admin/assistant/settings/key-lifecycle.browser.test.tsx | removing a key retains the whole allowed list and its stored prices |
| 9546 | ? | Let readers zoom turns zoom on for a choropleth, and reads off again after Undo |
| 9418 | apps/web/src/steps/visualize/refine/map/ReadersSection.browser.test.tsx | A symbol map’s tooltip lists its columns, not Region id, and shows them in list order |
| 9054 | apps/web/src/steps/visualize/annotate/AnnotateTab.browser.test.tsx | alt text survives switching to Column and returning to Annotate |
| 8643 | apps/web/src/steps/visualize/chart-type/geography-picker-counties.browser.test.tsx | Change on a matched county map opens with County and State filled, and Cancel changes nothing |
| 8460 | apps/web/src/library/account-menu/assistant-usage.browser.test.tsx | a signed-out usage request leaves only the profile and does not warn |
| 8309 | ? | check requests open the panel at 1280 px and send checks once without replacing edits |
| 8276 | apps/web/src/steps/visualize/chart-type/ColumnsSection.browser.test.tsx | Group by Region on a line draws one line per region and records "Group by Region" |
| 8208 | apps/site/src/components/landing/publish/publish.browser.test.tsx | at 1280 a fine-pointer run with an edge keeps the Desktop ending in a column narrower than Desktop |
| 8198 | apps/web/src/library/attribution.browser.test.tsx | member and agent writes update the preview and replace Ada’s own Undo label |
| 8141 | apps/site/src/demo/test/describe-demo.ts | case 2: full play and Replay match the server project, Undo and fields |
| 8133 | apps/web/src/steps/visualize/layout/theme-notices.browser.test.tsx | an updated theme keeps the snapshot until Apply, and Undo and Redo restore the notice and drawing |
