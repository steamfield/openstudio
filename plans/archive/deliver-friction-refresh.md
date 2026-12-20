# Plan: Review a data refresh before it changes the chart

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Status: Done for ROI ranks 8–10 on 2026-12-17. Started: 2026-12-17. Timebox: none. Landing branch: deliver/friction-refresh.
Gate: `bun run gate`. Filtered tests: `bun run test -- <path>`, `bun test apps/api/tests/mcp`. Typecheck: `bun run typecheck`.
Runner: plain commands and rr for CI shards.
Worktree setup: `bun install --frozen-lockfile`.

## Spec

Complete [RFC 02](friction-improvements/02-refresh.md) ranks 8–10 in one release. The existing plan has had independent product and technical review. Keep the operation and project format. Refuse invalid inputs through existing operation errors. Save an intentionally broken draft only after disclosing the consequences.

## Contracts

[ReplacementInput and ReplacementReview](../../packages/core/src/replacement-review.ts) connect source choices, operation results, the dialog and MCP. The assessment runs on the successfully applied candidate. A failed operation is already a refusal. Only the agent needs machine-readable confirmation codes. Map checks and reader policy come from the same functions that power Publish.

## Phases

### Phase 1: Review and confirm a replacement
Scaffold: fb662483
Tag: friction-refresh-phase-1

Demo: Replay loans, the two-state comparison and the two-filter story from RFC 02.
Test cases: Keep a new field private, rename a period in one operation, reject conflicting choices, show ignored and removed columns, cancel without a write, repair a missing recipe input, refuse stale and mismatched confirmations, find missing series in more than one step and protect private predicates.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/replace-source.ts, packages/core/src/rename-column.ts, packages/core/src/operations/, packages/core/src/replace-source.test.ts | RFC 02 | | Codex | merged | deliver/friction-refresh | Validated choices work on both operations |
| b | M | apps/web/src/, apps/site/src/, e2e/ | RFC 02 | | Codex | merged | deliver/friction-refresh | The dialog shows effects and commits once |
| c | M | apps/api/, docs/agents.md, docs/mcp-architecture.md | RFC 02 | | Codex | merged | deliver/friction-refresh | A preview never saves and risky changes require confirmation |
| d | M | packages/core/src/replacement-fields.ts, packages/core/src/replacement-review.ts, packages/core/src/replacement-review.test.ts, packages/core/src/sequence.ts, packages/core/src/sequence.test.ts | RFC 02 | | Codex | merged | deliver/friction-refresh | The same review handles both surfaces and every affected step |

#### Lane a brief

Parse keepExtra and renameMapped once. Exercise the existing rename logic, reserved and duplicate destinations, hidden data, source and publication settings, and OpenData credit. Removing validation or dropping references must fail a test.

#### Lane b brief

Use the real operation for files, paste and workbooks. Discard outdated choices and check the current project on commit. Require the heading decision, show a sample and the reader projection. Test cancellation, Undo and stale choices. Inspect the laptop layout for scrolling and clipped text.

#### Lane c brief

Pin preview and confirmation to chart and revision. Compare the exact codes after each application, including retries. Keep routine updates compatible. Test the store after invalid, missing and stale confirmation. Check protocol schemas and document the change.

#### Lane d brief

Inspect the current and proposed projects. Separate preparation, drawing and playback and check references before reporting engine failures. Exercise both sizes, repeated filters, point notes, private inputs and a repaired story. Check review output against the map and publication projections.

## Log

- Base 0d13a78f. One shared delivery worktree with disjoint file ownership. Test changes travel with each implementation so behavioral failures can be verified against the previous code.

- The initial regression run reproduced the missing later step and the partial selection that still plays. Both now pass. The reference scan checks the series drawn by the base chart and skips hidden note references. The engine decides whether playback actually fails.
- OpenData search is available only on an empty chart. Its existing proposal previews the dataset. The two replacement operations now share the same choice parser. An accepted proposal still supplies its own credit and origin.
- Core choices passed all 6,254 core cases. Both operations reject reserved and conflicting headings. An extra can recover its own hidden metadata. A rename cannot overwrite that metadata. Defaults follow a renamed table key and authored labels are preserved.
- The live 1024 and 1280 pixel layouts show the file, matched fields, sample and reader consequences together. Editor tests cover a concurrent change, cancelling, one save and restoring the full project with Undo.
- The MCP checks covered both protocol eras, one unpinned retry, confirmation codes, the saved file, events and privacy. A year change that keeps the old heading and a rename require different codes.

- All three [live replays](friction-improvements/02-refresh.md#verification) passed, including the repaired sequence in the downloaded embed. The reader-download end-to-end test caught a client dropping a selected column without confirmation. It now previews the effect, checks the exact confirmation and resubmits the candidate.
- Review found missing tests for private, published, map, recipe and playback consequences. Generated region keys make a lost place input reachable. Eight tests failed when the codes and Columns remedy were deliberately changed, then passed after restoration. MCP also keeps the point-note reminder for a broken draft.
- The review fixes separate the save retry from replacement assessment and separate confirmation codes from display text. Import explains why choices reset. Year and unit checks ignore ordinary contractions and four-digit thresholds outside the year range. Source links and predicate values do not trigger a prose warning.
- Independent recheck of `f74a9e97..cd1c4dde` confirmed all six findings resolved. All three live replays passed again on the reviewed server and editor. The map case retains the confirmation because dropping a match input can succeed when the spec reads a generated key.

## Verification

- Local Vitest passed 12,529 tests across 927 files. Lint reported two existing site CSS warnings. TypeScript and the Astro site check passed.
- The editor Playwright suite passed 172 cases. The site passed 125 cases and 23 deployment routes. The nested-path policy check passed nine cases. Embed build passed all five tests. MCP conformance matched the checked-in baseline for both protocol versions.
- The server run under concurrent browser load timed out waiting for a directory removal notification. The unchanged watcher suite passed three consecutive runs in isolation. The subsequent full server run passed all 1,859 tests.
- The initial Linux shards synced a test still being edited and timed out on a county map tab click. All 64 tests in the four affected and reviewed files passed together on Linux with the final code. All six Linux CI shards then passed the complete 12,529-test suite.

## Handoff

[Rank 11, RFC 05](friction-improvements/05-first-chart.md#qa-8) is next. The [tracker](friction-improvements/README.md) records all four RFC 02 findings as done. For existing integrations, review [how to confirm a replacement](../../docs/agents.md#replace-source-data) before sending changes that affect reader columns or the meaning of a series. The checks recognize common units, quarters and years from 1800 through 2199. Authors still decide whether to change the wording of titles and notes.
