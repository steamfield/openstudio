# Finish the friction audit

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md first.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-17. Timebox: none. Landing branch: deliver/friction-close.
Gate: rr gate. Filtered tests: bun run test -- <path>, bun test apps/api/tests/mcp. Typecheck: bun run typecheck.
Runner: plain commands, rr vitest-ci. Worktree setup: bun install --frozen-lockfile.

## Spec

Finish [QA 15 and QA 13](friction-improvements/10-opendata.md) and resolve [QA 21](friction-improvements/11-editor-navigation.md) within the documented laptop contract. These plans received product and technical review. User requests Neon code review, independent Astra architecture and release decision and a production push after verification.

## Contracts

Base 18d060f5. Use the existing T3 worktree base for each lane. No new project fields. The author declares annual intent by running a read-only check. Never infer a cadence from a gap. The shared core module packages/core/src/annual-continuity.ts exports lineSpacing(spec: SupportedSpec): string | undefined and checkAnnual(spec: SupportedSpec, withheld?: ReadonlySet<string>): { message: string, gaps: string[], note?: string }. The note is a suggested sentence only. Core owns classification, range compaction, bounds and messages. A failure returns an explanation without private values. The editor and MCP both use these functions. Save approved text only via text.set for notes. Test drawing-only breaks against reader output before offering them. Keep the editor minimum width and preserve horizontal reach.

## Phases

### Phase 1: Check annual data and reach the workspace
Scaffold: 18d060f5

Demo: Inspect an annual line for Maryland and Utah. Restore the missing year in one series. Add a reader note and verify the CSV stays unchanged. Try intake at narrow widths. Resume a private search with live providers.

Test cases:
- Temporal and categorical spacing, order, missing 2020 by state, zero, invalid series, hidden bindings, omitted ranges and ungrouped series.
- Accessible annual check and note, undo, exports, both MCP protocols, stale data and safe refusals.
- At 390, 1024 and 1280 inspect intake and return to the library. Keep the editor laptop-only. Verify a canceled request, expired credentials and recovery.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/annual-continuity.ts, packages/core/src/annual-continuity.test.ts | RFC 10, composition.ts | packages/core/src/chart-types/ | opus | running | t3/annual-continuity-check | Core reports per-series gaps and spacing with bounded results |
| b | M | apps/web/src/library/, apps/web/src/app/StoreProvider.tsx, apps/web/src/editor/Shell.tsx, apps/web/src/styles/app.css, e2e/library.spec.ts | RFC 11, DESIGN.md | apps/web/src/editor/panel-layout.browser.test.tsx | opus | running | t3/responsive-library-intake | Intake fits and laptop controls stay reachable |

#### Lane a brief

Build the shared read-only check per Contracts. Use plotted rows, protect hidden fields and avoid excessive output. Check the example and near misses. No other files.

#### Lane b brief

Stack new chart intake below laptop width, state the editor minimum before input, verify the nested scroll container and preserve the laptop editor. Follow testing policy. The parent exercises the narrow layout by hand.

## Log

The initial narrow-window run found an inner 390 px scroll area with 595 px of intake and 1024 px of editor content. Inspecting only the document width missed this. Baseline screenshots taken for new chart and Refine at all three sizes.

## Follow-ups

Verify pending provider access before claiming QA 13.
