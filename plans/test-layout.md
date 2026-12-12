# Test layout and map

> **Status:** Done, merged to main on 2026-12-12. Six lanes merged, references rewritten, map and layout check in, cap raised to 800 lines; five flaky tests root-caused (attribution poll, preview sample race, mount and embed wait pin, zoom gridline hover, long-table picker paste); the six-shard Linux run (12,063 tests) and the gate (10 of 10) are green.
> **Date:** 2026-12-12

## Goal

Make the test tree easy for an agent to navigate: find a feature's tests in one step, put a new test in an obvious place, and open any test file without loading thousands of lines it doesn't need.

## Decisions

- No test file over 800 lines. This change split every file over 500 lines; the check was then set to 800 (2026-12-12) so a growing feature file has room before it must split, with fewer tiny parts and less repeated setup. Oversized files are split by behavior group into files that keep the feature's name as a prefix; shared setup goes to `<feature>.test-support.ts(x)` beside them.
- No `*-regressions` files: all 99 were folded into their feature files, or renamed for the behavior they cover where a fold would pass the cap or no sibling existed.
- Tests stay beside the code they cover in `packages/*/src`, `apps/web/src` and `apps/site/src`. Test-only trees (`apps/api/tests`, `apps/site/tests`) are grouped one folder per domain; accounts tests are one `apps/api/tests/accounts/` tree. Root `e2e/` stays flat with domain prefixes, since configs and CI select its specs by name.
- Basenames are unique within each app or package, except tests named for a module beside them (`operations/columns.test.ts`). Repo-wide uniqueness was dropped: 49 names already repeated across packages, mostly module-named tests.
- `docs/test-map.md` is the entry point (linked from `AGENTS.md`, `.claude/rules/testing.md` and `docs/testing.md`): features to folders by layer, and every test folder with what it covers. `scripts/test-layout.test.ts` enforces the map, the cap and the names, in CI's site job and `test:site`.
- Test bodies, titles and waits were not changed; only import paths and helper names or locations. Every lane proved its title inventory identical before and after, and the lead checked each diff line by line for dropped assertions.

## Lanes (Sonnet, in worktrees)

api (`apps/api`), site (`apps/site`), core (`packages/core`), pkgs (other packages and root `e2e`), web-steps (`apps/web/src/steps`, `charts`), web-app (rest of `apps/web/src`). 243 files moved, renamed, split or folded. Repo-wide: 7,375 test titles before and after, test files 1,068 to 1,146 (plus support files).

## Follow-ups

Closeout on `deliver/test-closeout`, 2026-12-12.

- Closed — `symbol-map-edits` covers edits to the data and saved map. The repeated `map.setSymbols` cases were in `symbol-map-symbols` itself. The square shape and invalid radius rows now have one owner each. The latter assert the whole refusal.
- Closed — the `mapDataChecks` cases have distinct results. Blocking covers the recommended geography and text values. Odd cells covers the absence of a recommendation at zero and half matches, malformed cells and checks that still need to run. Breaking just one direction of the recommendation check confirmed the difference.
- Closed — all three real assistant adapters run `describeAdapterErrors`. The shared contract keeps 44 concrete cases for HTTP and key refusals, malformed or truncated streams and aborts. Provider-specific failures, including the transport cause and errors after partial output, stay beside each adapter.
- Closed — the click and arrow-key case in `map-region-focus` checks the exact next region and carries the focus and membership checks from `map-kinds`. MCP render and write-report expectations use `render.test-support.ts`.
- Closed — the bad-origin refusal table moved from `opendata/query-outline` to `project-format/data-origin`. The parser's error type and full message are checked separately.
- Closed — `scripts/test-layout.test.ts` now includes new files and preserves the editor's stricter basename rule even for tests beside matching modules. It replaces `apps/web/src/test/test-names.test.ts`.
- Closed — the folded suites name the behavior covered by each describe block.

## Helpers, network and fixtures

**Status: Done — 2026-12-12.** Shared operation, refusal, storage and browser helpers replace copied setup. `packages/test-network` wires MSW into the requesting Vitest projects; per-upstream handlers and request logs replace handwritten fetch responses, with documented exceptions for transport identity and response behavior MSW cannot preserve. Seeded Faker tables, chart projects, themes and editor setups live in `packages/core/test/generate/` and the web test harness; fixtures with exact malformed or historical shapes remain literal.

The landing also yields recorded SSE chunks through `MessageChannel`, mounts Refine only while its tab is selected, and suggests a table above 50 distinct categorical labels while leaving explicit gallery choices available. Sorting and the geography dialog are covered over 1,200 bars, without timing assertions. The independent read-only review runs after the full gate and before the merge to main.
