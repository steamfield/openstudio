# Plan: From imported data to a trustworthy published graphic

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Status: In progress. Started: 2026-12-17. Timebox: none. Landing branch: deliver/friction-output.
Gate: `bun run gate`. Filtered tests: `bun run test -- <path>`, `bun test apps/api/tests/mcp`. Typecheck: `bun run typecheck`.
Runner: plain commands and rr for CI shards. Worktree setup: `bun install --frozen-lockfile`.

## Spec

Complete the reviewed [first chart](friction-improvements/05-first-chart.md), [table](friction-improvements/06-table-output.md) and [Phone proof](friction-improvements/01-mcp-checks.md#qa-19) proposals in order. Use the actual [routes](friction-report.md#routes-table) and [branches](friction-report.md#the-assignment) to test the transitions. Leave engine defaults and saved file versions alone. No automatic conversion to a comparison, new pagination mode, or step PNG.

## Contracts

- Read labels, Values and alternatives from the finished project in packages/core/src/chart-types/measure.ts. The Data preview can fall back to text. The agent must omit hidden and identity columns. Keep gallery refusals at the point of action and use the existing confirmation for losses.
- Keep per-column totals in OpenChart column settings. Report invalid selections as operation refusals. A static export gets its own copy after imageSpec. The interactive embed retains its controls. Use the browser's resolved image size for comparison, bound work before drawing, and make incomplete output explicit.
- Preserve revision checks, private columns and receipts for successful writes even when the drawing fails. Never report a check-only viewport as the delivered image size.

## Phases

### Phase 1: Show the measure and its units

Demo: Paste the branches and compare Maryland and Utah for two years. Verify the routes rate and monthly Sales.
Test cases: 92 and 0.92, a plain decimal, mixed units, dollars, an authored format after reopen, Trips over Route, a unique measure, deliberate numeric labels, actual assignments and hidden alternatives, single and multiple Values, refusal and Undo, a separate sample, the waiting state and the Chart type destination.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/new-chart.ts, packages/core/src/new-chart.test.ts, packages/core/src/operations/columns.ts, packages/core/src/operations/columns.test.ts, packages/core/src/chart-types/table.ts, packages/core/src/reading/, apps/web/src/steps/visualize/refine/ | RFC 05 | | Codex | pending | | Recognized units reach the drawing and presets have examples |
| b | M | apps/web/src/steps/visualize/chart-type/ | RFC 05 | | Codex | pending | | Single Values and the comparison action are explicit |
| c | M | apps/web/src/steps/data/, apps/web/src/steps/StepFooter.tsx, apps/web/src/editor/, apps/web/src/assistant/, e2e/assistant-connect.spec.ts | RFC 05 | | Codex | pending | | Imported chart appears beside the grid |
| d | M | packages/core/src/chart-types/assign.ts, packages/core/src/chart-types/assign.test.ts, packages/core/src/chart-types/measure.ts, packages/core/src/chart-types/measure.test.ts, apps/api/, docs/agents.md | RFC 05 | | Codex | pending | | Editor and agent identify the same fields |

#### Lane a brief

Apply units to new tables and chart builds through the shared construction path. Preserve custom formats and keep calculations numeric. Remove a suffix and the preset and actual rendered examples must fail. Keep ambiguous imports plain.

#### Lane b brief

Use the active role and current Group by to decide cardinality. Offer a deliberate comparison with a complete assignment. Exercise refusal, focus, the loss guard and Undo. Removing the comparison or restoring unconditional help must fail tests.

#### Lane c brief

Reuse the thumbnail path. Put the assignment near the grid, distinguish samples and preserve validation, keyboard access and the waiting state. Exercise the Data footer and Back. Verify at 1024, 1280 and 1536 wide.

#### Lane d brief

Demote likely numeric identifiers when other measures exist. Keep explicit assignments authoritative. Share the actual assignment and numeric alternatives with the preview and creation receipt, excluding private columns. Document wide and long inputs in discovery.

### Phase 2: Reconcile table totals and files
Depends on: phase 1

Demo: Sum Trips, search Downtown, clear it and export the second page at Desktop and Phone.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/ | RFC 06 | | Codex | pending | | Total selection survives changes to the table |
| b | M | apps/web/src/steps/visualize/refine/, packages/mount/, packages/embed/ | RFC 06 | | Codex | pending | | Select and read sums and alignment |
| c | M | apps/web/src/editor/, apps/web/src/steps/publish/, e2e/ | RFC 06 | | Codex | pending | | Proof, image and fallback agree |
| d | M | apps/api/, docs/agents.md | RFC 06 | | Codex | pending | | MCP reports selection and uses shared static export |

### Phase 3: Check the file a reader gets
Depends on: phase 2

Demo: Compare MCP check and render against the browser Phone PNG and verify a pinned step at both widths.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/, docs/agents.md | RFC 01 | | Codex | pending | | Check and render agree on pinning, steps and file size |
| b | M | packages/core/, apps/web/, e2e/ | RFC 01 | | Codex | pending | | Real downloads match bounds |

## Log

Started from 056524ce. The three RFCs already received independent design and architecture review. As in the refresh delivery, lanes share the isolated landing checkout with disjoint edits and path-specific commits. The lead owns shared contracts, integration and manual QA.

## Follow-ups

No open findings yet.
