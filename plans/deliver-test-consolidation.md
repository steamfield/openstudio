# Plan: test-suite consolidation

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.2.2/shared/scripts/plan_graph.py
Started: 2026-12-11. Timebox: none. Landing branch: deliver/test-consolidation.
Gate: `rr gate` (about 5 min across hosts), then `rr vitest-ci` (about 15 min on the Linux host). Filtered tests: `bun run test -- --project <project> <files>` (web-browser, web-node, site-browser, site, core, library, geography, mount, embed), `bun test <files>` from `apps/api` for server tests. Typecheck: `bun run typecheck`. Lint: `bun run lint`.
Runner: plain commands for lanes; the orchestrator runs the gate and Linux loops through `rr`.
Worktree setup: `bun install --frozen-lockfile`.
Spec: `plans/test-suite-consolidation.md` (the RFC). This file adds the lanes; the RFC's sections, appendix and Testing section are the spec each lane cites.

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
Test cases: the sequencer's own unit tests (lane b); every existing `web-browser` test passing on production React (lane a); the placement rule readable in `.claude/rules/testing.md` (lane c).

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/vitest.config.ts, apps/web/src/test/studio.tsx, apps/web/src/test/visualize-step.ts | plans/test-suite-consolidation.md | | opus | pending | | web-browser passes on production React, measured |
| b | M | vitest.config.ts, scripts/vitest-sequencer.ts, scripts/vitest-sequencer.test.ts, scripts/vitest-durations.json, scripts/refresh-vitest-durations.ts, scripts/vitest-ci-shards.sh, .github/workflows/ci.yml | plans/test-suite-consolidation.md | | opus | pending | | sequencer tests pass, shards balanced |
| c | S | .claude/rules/testing.md, docs/testing.md, AGENTS.md | plans/test-suite-consolidation.md, docs/testing.md | | sonnet | pending | | rule and map written |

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

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/assistant/reply-text.browser.test.tsx, apps/web/src/assistant/organization.browser.test.tsx, apps/web/src/assistant/organization.test.ts, apps/web/src/assistant/no-auto-run.browser.test.tsx, apps/web/src/assistant/model-choice.test.ts, apps/web/src/assistant/assistant-panel.browser.test.tsx, apps/web/src/assistant/assistant-session.browser.test.tsx | plans/test-suite-consolidation.md | | opus | pending | | |
| b | M | apps/web/src/steps/visualize/chart-type/ChartTypeTab.browser.test.tsx, apps/web/src/steps/visualize/chart-type/ColumnsSection.browser.test.tsx, packages/core/src/chart-types/registry.test.ts, apps/web/src/steps/visualize/refine/map/match-regressions.browser.test.tsx, apps/web/src/ui/option-rank.test.ts, apps/web/src/steps/visualize/refine/map/match/region-options.test.ts, apps/web/src/steps/visualize/refine/map/match/issue-fixes.test.ts, packages/core/src/geography/near-matches.test.ts, apps/web/src/steps/visualize/chart-type/UploadBoundaries.browser.test.tsx, apps/web/src/steps/visualize/chart-type/upload-read.test.ts | plans/test-suite-consolidation.md | | opus | pending | | |
| c | M | apps/web/src/steps/data/project-format.browser.test.tsx, packages/core/src/project-format/migrate-v1.test.ts, packages/core/src/project-format/parse.test.ts, apps/web/src/editor/outside-change-regressions.browser.test.tsx, apps/web/src/charts/chart-session.test.ts, apps/web/src/admin/assistant/usage/refusals.browser.test.tsx, apps/web/src/admin/assistant/usage/usage-report.test.ts | plans/test-suite-consolidation.md | | sonnet | pending | | |
| d | M | apps/api/tests/mcp/map-regressions.test.ts, apps/api/tests/mcp/match-summary.test.ts, apps/api/tests/cli.test.ts, apps/api/src/main.ts, apps/api/src/cli/, apps/api/tests/cli/, apps/api/tests/file-store/review.test.ts, apps/api/tests/helpers/process.test.ts | plans/test-suite-consolidation.md | | opus | pending | | |
| e | M | apps/site/tests/build.test.ts, apps/site/astro.config.mjs, apps/site/src/lib/analytics-config.ts, apps/site/src/lib/analytics-config.test.ts, apps/api/src/app.ts, apps/api/src/accounts/users.ts, apps/api/tests/accounts/clock.test.ts | plans/test-suite-consolidation.md | | opus | pending | | |

(Briefs written while phase 1 runs.)

### Phase 3: shared harnesses

Demo: hand-editable, describeDemo and server-themes run faster with the same assertions.
Depends on: phase 1

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/test/hand-editable.ts, apps/web/src/test/hand-editable-checks.ts | plans/test-suite-consolidation.md | | opus | pending | | |
| b | M | apps/site/src/demo/test/describe-demo.ts | plans/test-suite-consolidation.md | | opus | pending | | |
| c | M | apps/web/src/themes/server-themes.browser.test.tsx, apps/web/src/test/shared-server.ts | plans/test-suite-consolidation.md | | opus | pending | | |

(Briefs written while phase 1 runs.)

### Phase 4: duplicate removal

Demo: the suite is smaller with every listed assertion still asserted once.
Depends on: phase 2, phase 3

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/editor/, apps/web/src/steps/visualize/ | plans/test-suite-consolidation.md | | opus | pending | | |
| b | M | apps/web/src/assistant/, apps/web/src/steps/data/, apps/web/src/steps/publish/, apps/web/src/library/, apps/web/src/find-data/ | plans/test-suite-consolidation.md | | opus | pending | | |
| c | M | apps/api/tests/ | plans/test-suite-consolidation.md | | opus | pending | | |
| d | M | apps/site/src/components/landing/, apps/site/src/demo/, apps/site/src/docs-demos/ | plans/test-suite-consolidation.md | | opus | pending | | |

(Briefs written while phases 2 and 3 run. Lanes edit test files only inside their folders.)

### Phase 5: Playwright moves

Demo: root and site Playwright suites are shorter; moved cases fail in Vitest when their product line is broken.
Depends on: phase 4

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | e2e/, playwright.config.ts, apps/web/src/store/capacity.test.ts, scripts/report-timings.ts | plans/test-suite-consolidation.md | | opus | pending | | |
| b | M | apps/site/e2e/, apps/site/playwright.config.ts | plans/test-suite-consolidation.md | | opus | pending | | |

(Briefs written while phase 4 runs. Lane a adds Vitest cases for moved Playwright cases in new files it names in its brief.)

## Log

## Follow-ups
