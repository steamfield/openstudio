# Plan: Trust the current chart

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Status: Done for ROI ranks 1–3 on 2026-12-17. Started: 2026-12-16. Timebox: none. Landing branch: deliver/friction-first.
Gate: `rr gate` plus `bun run test:embed-build` or `bun run gate` locally. Filtered tests: `bun test apps/api/tests/mcp`, `bun run test -- <path>`. Typecheck: `bun run typecheck`.
Runner: plain commands for focused runs. Use rr for the distributed gate.
Worktree setup: `bun install --frozen-lockfile`.

## Result

Merged into local main on 2026-12-17. The three phase tags below are demo checkpoints. Use the final implementation at `acf5d0e5` or later for the reviewed fixes. The [tracker](friction-improvements/README.md#progress-and-next-work) owns the remaining work, starting with RFC 03 at rank 4.

Manual QA covered stale pins, a broken refresh and repair, and switching a marked Bar to Column and back. The final local gate and all six Linux shards passed, including 12,438 Vitest tests. The server suite passed 1,838 tests, including 390 MCP cases. All 31 release tests passed. MCP conformance matched the existing baseline.

## Spec

Start the [reviewed queue](friction-improvements/README.md) at ranks 1 through 3 in order, after upgrading OpenChart. Keep existing drafts editable when a check fails. Work on lower-ranked parts of these RFCs stays in the queue. Preserve the saved project format and use the existing operation path.

## Contracts

The catalog owns all OpenChart versions. The API reads one live record for each inspection. A stale pin refuses before geography or rendering. Core derives preparation problems from recipe reads and writes. Reader output and agent feedback consult the same result. Preserve the last good picture only for editing. Chart type changes carry compatible data coordinates in core. The editor and agent preview share any loss notice from the proposed change.

## Phases

### Phase 1: Check the right draft
Scaffold: 636d4798
Tag: friction-first-phase-1

Demo: Save a draft twice. Check the first revision and then the current one through MCP.
Test cases: unpinned, pinned match, missing ID, stale after save, stale after Undo, unsaved report and picture, saved feedback even when PNG fails. Verify updated map summaries, labeled totals and note placement on 9.18.1.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/mcp/, apps/api/tests/mcp/, docs/agents.md, docs/mcp-architecture.md | RFC 01 | | opus | merged | deliver/friction-first | QA 10 passes in both protocol eras |

#### Lane a brief

- Upgrade dependencies in the scaffold. Check the actual map copy against fixtures. Use the existing write receipt on failure.
- Inline. Share the read guard across plain checks, renders and previews. Require an explicit ID with a revision. Reject missing inputs through MCP errors and malformed revisions through the strict schema. Preserve live unpinned exploration. Identify the chart and revision in checks and the unsaved base in both kinds of preview.
- Verify against the SDK client and a live local server. Removing the comparison or omitting revision text must break the checks. Leave Phone sizing for rank 18.

### Phase 2: Keep old figures out of output
Scaffold: de4bb65b
Tag: friction-first-phase-2

Depends on: phase 1
Demo: Replay the loans refresh, reopen and repair Region from Area. The sum changes from a withheld answer to 300.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/assistant/, apps/api/src/mcp/, apps/api/tests/mcp/, apps/web/src/assistant/, packages/assistant/src/, packages/core/src/preparation.ts, packages/core/src/recipe/broken.test.ts, docs/agents.md, plans/archive/deliver-friction-first.md | RFC 02 | | opus | merged | deliver/friction-first | Agent answers refuse stale data |
| b | M | apps/web/src/editor/, apps/web/src/steps/publish/, apps/web/src/steps/data/DataToolbar.tsx, apps/web/src/steps/data/RecipeList.tsx, packages/core/src/embed-document.ts, packages/core/src/embed-document.test.ts | RFC 02 | | opus | merged | deliver/friction-first | Reader files and previews are guarded |
| c | M | packages/core/src/replace-source.ts, packages/core/src/replace-source.test.ts, apps/web/src/steps/data/ImportDialog.tsx, apps/web/src/steps/data/ReplacementColumns.tsx, apps/web/src/steps/data/broken-steps.browser.test.tsx, packages/core/src/operations/ | RFC 02 | | opus | merged | deliver/friction-first | Reimport repairs a missing input |

#### Lane a brief

Use the core preparation decision before row computation, context building, raw step reads, attached copies, preview reports, renders and write feedback. Return the diagnosis alone with the chart identity on ordinary reads. Refuse calculations and current proofs. A saved write keeps the ID and revision. Check proposed results after applying operations so a repair can preview safely. Do not expose hidden values in a diagnostic. Test both proof paths, filtered totals, reads and previews against the real MCP client. A missing gate on any call must fail. Keep the existing sequence and projection policy.

#### Lane b brief

Keep the previous picture in the editor. Put “Showing previous data” and a route to the affected step on Data, Visualize and Publish. No reader CSV, embed, test tab or image may leave a stale snapshot. Check the project inside the command even on retry. Preserve project download and source access. Cover the warning, the recovery route and every command through the editor harness. Dropping any guard or trusting a dismissed toast must fail. Verify the UI on a laptop after reopening, including keyboard access to the repair action.

#### Lane c brief

Share the set of valid targets across the replacement resolver and the dialog. Include missing recipe inputs but exclude identity fields, generated fields, collisions and fields a previous step produced or removed. Use the current mapping direction and metadata, update source columns, keep the single undo label and show the mapping before commit. Cover mapped repair after reopen, an unchanged broken recipe, and collisions. Do not implement the later replacement protocol. A resolver using only the current source or allowing an arbitrary destination must fail.

### Phase 3: Preserve the marked branch
Scaffold: 3f3a49e5
Tag: friction-first-phase-3

Depends on: phase 2
Demo: Change a sorted and annotated Bar to Column and back, then cancel a lossy switch.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/chart-types/, packages/core/src/operations/, apps/web/src/steps/visualize/chart-type/, apps/web/src/editor/live-changes-reload.browser.test.tsx, apps/web/src/editor/commands/, apps/web/src/steps/data/DataStep.tsx, apps/api/src/mcp/, apps/api/tests/mcp/, packages/core/test/generate/branch-visits.ts, docs/authoring.md, docs/agents.md, plans/archive/friction-improvements/README.md, plans/archive/deliver-friction-first.md | RFC 07 | | opus | merged | deliver/friction-first | Product 1 survives rotation and warns of losses |

#### Lane a brief

- Test the original attendance chart through operations, the editor and the MCP SDK. A switch in either direction keeps the category ranking, the highlight, and the note's ID, text and coordinates. A different measure or a missing branch must not inherit an unrelated callout.
- Use a shared sort helper for axis references. Limit rotation to Bar and Column. Check the destination rows before retaining anchors or highlights. Keep existing transfers for other chart types.
- Compare the authored edits with the actual candidate in core. Return a bounded loss notice in the operation result. Preview tools show the notice with the base revision, and write receipts use the same words. Keep one operation and one Undo on confirmation.
- Both suggestions and gallery tiles ask before losing edits. Use the existing dialog, return focus on cancel, and forget an unanswered choice on a project change. The geography picker remains the only path to choose boundaries. At 1280 × 800 check that the callout, category ranking and dialog controls are legible.
- Verify that restoring the original transfer, removing a preview notice or bypassing confirmation fails its case. Test cancel without an Undo and Undo after confirmation.

## Log

- Base 25141ca1. The prior plan critiques covered the RFCs and execution order. This run follows the first three increments. It leaves each group open for its remaining items.

- The 9.18.1 map descriptions distinguish the regions drawn from those with data. Kept the fixture-specific counts, including 50 of 51 for the color controls. Saw all three upstream probes change on the installed packages.
- After the unguarded implementation failed 16 MCP cases, 373 passed on the shared read guard. The guide and tool discovery name both pins. A separate mutation of the missing-preview refusal failed the sequence test.

- The phase 1 review found two gaps. Shared the missing-ID refusal and target resolution across previews and plain inspections, and exercised pins and preview labels in both MCP eras. Sequence writes keep their separate message.
- Phase 2 uses disjoint files on the landing branch so all three lanes test the same scaffold. The agent paths now pass 385 MCP tests and 25 isolated cases. Removing the guard, checking the saved chart before a repair or dropping the preview label each failed a targeted case.

- Shared the missing-input choices across import and the resolver. Only headings are needed to check them. Excluded generated and reserved names, including a later stack output. Existing column settings survive when recorded. A field absent from saved source columns is appended on repair.
- On the 1280 × 800 editor, the old picture stayed under a persistent notice. The first draft still showed zero checks, a stale row count and lost keyboard focus. Now the inspector says Paused, the row count is withheld and Enter on Review filter focuses the broken step. The notice wrapped without covering the controls. After mapping Area to Region and reloading, the CSV contained 120 and 180 and MCP computed 300.
- Kept prepared downloads separate from reader projections to preserve the existing shippedData rule. All 1,868 focused checks and five embed build tests passed.

- The phase 2 review found that two selectors could claim a replacement column that only one field would get. The resolver now owns the displayed defaults and the API passes explicit mappings only. The other finding was a missing shortcut when opening directly on Data. Review now opens a collapsed recipe and focuses the broken step there too. Both regressions failed before the fixes.
- The phase 3 tests failed with the old transfer and missing MCP notice. Rotating the real branch chart kept Central first and the note at 8,700. Pie warned about all three losses through MCP and the gallery. The editor asks in a dialog on tile activation so keyboard users can cancel. A map asks before the geography picker because no set keeps these edits. An outside edit cancels an unanswered question.
- Live Undo restored the note but left its removal notice on screen. The regression caught the stale notice. Pass the acknowledged warning through single and batch commands, including the geography picker, so a different warning can still appear.

- The release suite had three expectations for the pre-pin check report. Kept the full font report and PNG assertions and added the chart ID and revision. Removing the revision broke each distribution. All three passed alone after restoring it and all 31 release checks passed together.

- The final review found no blockers. Accepted the typo finding. MCP checks explicit mapping targets on each attempted write, after the revision check. A misspelled Regin saved revision 2 before the fix. The new test also failed when the hint included a hidden heading. The core resolver still ignores unrelated keys from internal callers.
- Accepted the preview label finding. Use the resolved ID. The incoming ID stays optional because the shared inspection guard owns the refusal for an incomplete pin.
- Accepted the import boundary finding. Shared row identifiers now live in core, and the point-specific policy stays with the assistant.
- Moved the preparation cases into preparation.test.ts. Both the collision diagnosis and the refusal, and the masked row identifier message, keep their original assertions.

- Fix review confirmed all four changes. Both additional findings reproduced. An identity now gets a specific refusal, and the hint shortens each heading separately so the missing input stays visible after long names. The two failed requests leave the entire record untouched.

- On the live MCP endpoint both Regin and _rowId were refused and the complete read before and after matched at revision 6. The 390 MCP cases, release checks and conformance baseline passed.
- A Linux shard timed out after the View JSON button was pressed in the symbol map test. The isolated case passed five times. The dialog had to lay out 52,247 lines to check a feature binding. The project download skips bundled geometry and records the chosen match column. Kept the original binding assertion and added the City check. Substituting Region for City failed the test, then all five isolated Linux runs passed. Kept the original timeout.

## Follow-ups

Next is [QA 9](friction-improvements/03-publishing.md#qa-9), the working CSV disclosure. Follow the [ranked queue](friction-improvements/README.md) for the rest of each RFC.
