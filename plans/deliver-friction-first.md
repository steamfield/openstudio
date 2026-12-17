# Plan: Trust the current chart

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-16. Timebox: none. Landing branch: deliver/friction-first.
Gate: `rr gate` plus `bun run test:embed-build` or `bun run gate` locally. Filtered tests: `bun test apps/api/tests/mcp`, `bun run test -- <path>`. Typecheck: `bun run typecheck`.
Runner: plain commands for focused runs. Use rr for the distributed gate.
Worktree setup: `bun install --frozen-lockfile`.

## Spec

Start the [reviewed queue](friction-improvements/README.md) at ranks 1 through 3 in order, after upgrading OpenChart. Keep existing drafts editable when a check fails. Work on lower-ranked parts of these RFCs stays in the queue. Preserve the saved project format and use the existing operation path.

## Contracts

The catalog owns all OpenChart versions. The API reads one live record for each inspection. A stale pin refuses before geography or rendering. Core derives preparation problems from recipe reads and writes. Reader output and agent feedback consult the same result. Preserve the last good picture only for editing. Chart type changes carry compatible data coordinates in core. The editor and agent preview share any loss notice from the proposed change.

## Phases

### Phase 1: Check the right draft

Demo: Save a draft twice. Check the first revision and then the current one through MCP.
Test cases: unpinned, pinned match, missing ID, stale after save, stale after Undo, unsaved report and picture, saved feedback even when PNG fails. Verify updated map summaries, labeled totals and note placement on 9.18.1.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/mcp/, apps/api/tests/mcp/, docs/agents.md, docs/mcp-architecture.md | RFC 01 | | opus | pending | | QA 10 passes in both protocol eras |

#### Lane a brief

- Upgrade dependencies in the scaffold. Check the actual map copy against fixtures. Use the existing write receipt on failure.
- Inline. Share the read guard across plain checks, renders and previews. Require an explicit ID with a revision. Reject missing inputs through MCP errors and malformed revisions through the strict schema. Preserve live unpinned exploration. Identify the chart and revision in checks and the unsaved base in both kinds of preview.
- Verify against the SDK client and a live local server. Removing the comparison or omitting revision text must break the checks. Leave Phone sizing for rank 18.

### Phase 2: Keep old figures out of output

Depends on: phase 1
Demo: Replay the loans refresh, reopen and repair Region from Area. The sum changes from a withheld answer to 300.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/assistant/, apps/api/src/mcp/, apps/api/tests/mcp/, apps/web/src/assistant/, packages/assistant/src/ | RFC 02 | | opus | pending | | Agent answers refuse stale data |
| b | M | apps/web/src/editor/, apps/web/src/steps/publish/, packages/core/src/embed-document.ts | RFC 02 | | opus | pending | | Reader files and previews are guarded |
| c | M | packages/core/src/replace-source.ts, apps/web/src/steps/data/, packages/core/src/operations/ | RFC 02 | | opus | pending | | Reimport repairs a missing input |

### Phase 3: Preserve the marked branch

Depends on: phase 2
Demo: Change a sorted and annotated Bar to Column and back, then cancel a lossy switch.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/chart-types/, packages/core/src/operations/, apps/web/src/steps/visualize/chart-type/, apps/api/src/mcp/, apps/api/tests/mcp/ | RFC 07 | | opus | pending | | Product 1 survives rotation and warns of losses |

## Log

- Base 25141ca1. The prior plan critiques covered the RFCs and execution order. This run follows the first three increments. It leaves each group open for its remaining items.

## Follow-ups

See the remaining ranked items in the tracker.
