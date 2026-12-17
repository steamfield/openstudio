# Plan: From imported data to a trustworthy published graphic

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Status: Done for ROI ranks 11–15, 18, 27 and 28 on 2026-12-17. Started: 2026-12-17. Timebox: none. Landing branch: deliver/friction-output.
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
Scaffold: 6df69a6d
Tag: friction-output-phase-1

Demo: Paste the branches and compare Maryland and Utah for two years. Verify the routes rate and monthly Sales.
Test cases: 92 and 0.92, a plain decimal, mixed units, dollars, an authored format after reopen, Trips over Route, a unique measure, deliberate numeric labels, actual assignments and hidden alternatives, single and multiple Values, refusal and Undo, a separate sample, the waiting state and the Chart type destination.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/new-chart.ts, packages/core/src/new-chart.test.ts, packages/core/src/operations/columns.ts, packages/core/src/operations/columns-operations.test.ts, packages/core/src/operations/columns-several-values.test.ts, packages/core/src/operations/source-reading.ts, packages/core/src/operations/source-reading.test.ts, packages/core/src/operations/map-scale.test.ts, packages/core/src/operations/refine-chart.ts, packages/core/src/operations/refine-chart-spec.ts, packages/core/src/operations/refine-chart.test.ts, packages/core/src/operations/refine-table-map.ts, packages/core/src/chart-types/unit-defaults.ts, packages/core/src/chart-types/table.ts, packages/core/src/reading/, apps/web/src/steps/visualize/refine/ | RFC 05 | | Codex | merged | deliver/friction-output | Recognized units reach the drawing and presets have examples |
| b | M | apps/web/src/steps/visualize/chart-type/, apps/web/src/ui/TileGrid.tsx, apps/site/src/docs-demos/make-the-chart/choose-a-chart-type/ | RFC 05 | | Codex | merged | deliver/friction-output | Single Values and the comparison action are explicit |
| c | M | apps/web/src/steps/data/, apps/web/src/steps/StepFooter.tsx, apps/web/src/editor/, apps/web/src/assistant/, e2e/assistant-connect.spec.ts | RFC 05 | | Codex | merged | deliver/friction-output | Imported chart appears beside the grid |
| d | M | packages/core/src/chart-types/assign.ts, packages/core/src/chart-types/assign.test.ts, packages/core/src/chart-types/measure.ts, packages/core/src/chart-types/measure.test.ts, apps/api/, docs/agents.md | RFC 05 | | Codex | merged | deliver/friction-output | Editor and agent identify the same fields |

#### Lane a brief

Apply units to new tables and chart builds through the shared construction path. Preserve custom formats and keep calculations numeric. Remove a suffix and the preset and actual rendered examples must fail. Keep ambiguous imports plain.

#### Lane b brief

Use the active role and current Group by to decide cardinality. Offer a deliberate comparison with a complete assignment. Exercise refusal, focus, the loss guard and Undo. Removing the comparison or restoring unconditional help must fail tests.

#### Lane c brief

Reuse the thumbnail path. Put the assignment near the grid, distinguish samples and preserve validation, keyboard access and the waiting state. Exercise the Data footer and Back. Verify at 1024, 1280 and 1536 wide.

#### Lane d brief

Demote likely numeric identifiers when other measures exist. Keep explicit assignments authoritative. Share the actual assignment and numeric alternatives with the preview and creation receipt, excluding private columns. Document wide and long inputs in discovery.

### Phase 2: Reconcile table totals and files
Scaffold: a74c2f2c
Tag: friction-output-phase-2
Depends on: phase 1

Demo: Sum Trips, search Downtown, clear it and export the second page at Desktop and Phone.

The scaffold supplies table/totals.ts for numeric candidates, operations/table-totals.ts for validated choices, and table/static-image.ts for image-only scope, size limits and SVG verification. A typed ProjectFormatError explains an incomplete image. A failed picture cannot undo a successful write.

Test cases include a partial legacy selection, repeated fields, bad indexes, hidden and removed selected fields, empty search results, two-page sorting, PNG and SVG, priority fallback, the numeric first cell, the 200-link limit, a preflight refusal, measured overflow and a script-free fallback.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/ | RFC 06 | | Codex | merged | deliver/friction-output | Total selection survives changes to the table |
| b | M | apps/web/src/steps/visualize/refine/, packages/mount/, packages/embed/, bun.lock | RFC 06 | | Codex | merged | deliver/friction-output | Select and read sums and alignment |
| c | M | apps/web/src/editor/, apps/web/src/steps/publish/, e2e/ | RFC 06 | | Codex | merged | deliver/friction-output | Proof, image and fallback agree |
| d | M | apps/api/, docs/agents.md, docs/authoring.md, apps/site/src/content/docs/make-the-chart/tables.mdx | RFC 06 | | Codex | merged | deliver/friction-output | MCP reports selection and uses shared static export |

#### Lane a brief

Persist explicit flags in project, source and stored column settings. Reconcile old and new table specs through existing operations. On rename, reorder, hide, show, add, delete, recipe or replacement, preserve unambiguous selections and exclude additions. A rebuild without a surviving selection must turn totals off and give a repair notice. Cover legacy and partial flags, reload, resets and switching away and back. Check that deleting a selected column never starts summing its neighbor.

#### Lane b brief

Use the shared total candidates and table.setTotalRow with columns containing ref and optional columnIndex. Name sums in Refine. Keep search counts visible with live filtered sums across pages in the editor and embed. Check a single match, clearing, no matches, radio focus and all alignment choices. Check that the browser-only interaction never changes an exported image.

#### Lane c brief

Use the export-only copy in measurement and downloads, validate the SVG row count and display the measured proof and omissions next to Image. Test sorted pages at wide and narrow widths, hidden columns, a large table, and an interactive embed with an explicitly labelled excerpt if necessary. Changing pagination or using the excerpt for the actual embed must fail tests.

#### Lane d brief

Own the selection operation, schema, safe readout and the static preparation contract. Use it for render and write pictures. Prove the server never advertises a partial image as complete and the saved receipt survives refusal. Exercise 200 image links plus overflow. Keep the operation input backward compatible.

### Phase 3: Check the file a reader gets
Scaffold: 9e1199f7
Tag: friction-output-phase-3
Depends on: phase 2

Demo: Compare MCP check and render against the browser Phone PNG and verify a pinned step at both widths.

Use core/export-frame.ts for the export copy and requested frame. Core/render-report/automatic-height.ts models the width-only chart budget. Use the engine layout for charts and maps, and check the drawing when a table or step needs it. Keep playback validation independent. Reuse the typed project and operation refusals. Tests cover a Census line, title wrapping, authored height, a narrow table, a growing chart, a fixed size, fallback fonts, the pixel cap, a stale pin, an unavailable renderer and the East destination from the sequence replay.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/, apps/api/tests/mcp/settled.test.ts, apps/api/tests/mcp/proof.test.ts, docs/agents.md | RFC 01 | | Codex | merged | deliver/friction-output | Check and render agree on pinning, steps and file size |
| b | M | e2e/ | RFC 01 | | Codex | merged | deliver/friction-output | Real downloads match bounds |
| c | M | apps/api/tests/mcp/map-attached-copy.test.ts, apps/api/tests/mcp/map-boundary-loading.test.ts, apps/api/tests/mcp/map-change-chart.test.ts, apps/api/tests/mcp/map-create-chart.test.ts, apps/api/tests/mcp/map-loader.test-support.ts, apps/api/tests/mcp/map-match-line.test.ts, apps/api/tests/mcp/map-readers.test.ts, apps/api/tests/mcp/map-saved-form.test.ts, apps/api/tests/mcp/map-symbols.test.ts, apps/api/tests/mcp/map.test-support.ts, apps/api/tests/mcp/uploaded-map.test.ts | RFC 01 | | Codex | merged | deliver/friction-output | Map proofs distinguish real dimensions and fallback viewports |
| d | M | apps/api/tests/mcp/render-write-report.test.ts, apps/api/tests/mcp/render.test-support.ts, apps/api/tests/mcp/render.test.ts, apps/api/tests/mcp/chart-height.test.ts | RFC 01 | | Codex | merged | deliver/friction-output | Existing render and write contracts cover the resolved file |

#### Lane a brief

Resolve preset sizing in the export path. Use the browser effective width and authored or automatic height. Distinguish input size, SVG bounds and capped PNG output. Check fallback fonts and unavailable rendering. Keep sequence validation viewports distinct from final dimensions.

#### Lane b brief

Check and render a settled step through the same revision and privacy checks. Exercise the base and step against the Census and story fixtures. A real browser download supplies the independent file dimensions.

#### Lane c brief

Keep map and table receipts accurate with and without server rendering. Verify static geometry against the rendered file and preserve exact privacy, status, warnings and report expectations.

#### Lane d brief

Exercise the existing real font fixtures and write responses with and without pictures. Keep receipt and SVG checks independent. Use actual published PNGs to test dimension changes, preserving coverage for old failures.

## Log

Started from 056524ce. The three RFCs already received independent design and architecture review. As in the refresh delivery, lanes share the isolated landing checkout with disjoint edits and path-specific commits. The lead owns shared contracts, integration and manual QA.

Phase 1 manual checks used the local editor at 1024, 1280 and 1536 px and its HTTP MCP. The 280 by 160 preview lost all five category labels. At 300 by 200 they fit. Both surfaces showed Trips by Neighborhood, Sales by Month and 2023 by State with 2024 available. Comparing the two years produced four marks. Undo restored Bar. Transformed charts show the assigned fields without guessing at original alternatives. A refresh keeps authored display formats because the file cannot distinguish those from a previously suggested format.

The full run found a map accessibility check that still expected an unemployment rate without its unit. Updated the assertion to require the rate and percent sign. In a live table the values 92 and 0.92 both read 92.0% with the corresponding presets in Phone details, PNG and the extracted embed. The independent editor replay used the audit data. No outside participants were recruited.

Phase 1 review found no blockers. Accepted all three follow-ups. Column comparisons now keep their orientation. A changed design question clears the previous refusal. Symbol size and color use source units on shared rows and preserve the format on a radius change. All three regression cases failed on the previous implementation and passed after the fixes. The full Vitest rerun before review passed all 12,563 tests.

Phase 2 replay. On page two the routes fixture still showed 6,307 Trips. Downtown showed one matching row and 800, a nonsense query showed zero with no total, and clearing restored all eight rows. The extracted embed behaved the same way. The UI uses “matching row” for any table, with no assumption about what a row represents. At 1024 and 1536 px the four alignment choices were fully legible. Right and ArrowLeft selected Right and Center.

The Desktop and Phone SVG downloads contained the same labels, rows and sum as their enlarged proofs. Browser PNGs were 2560 × 1205 and 640 × 1005 at 2×. MCP rendered all eight rows with the same sole sum, a capped 1568 px Desktop PNG and the omitted Phone headings. The 500-row case refused Image without blocking Download embed. The fallback identified five rows and omitted totals. The live embed sorted Stop 500 first and showed 125,250 across 500 rows. The MCP operation returned the saved revision despite the picture refusal.

The 412 px site replay caught a 27 px overflow when the count sat below Search. The count now fits beside the field and wraps only when needed. The same test passed on Linux. The live replacement kept Cost out of the sum and restored only Rides after Trips was hidden and renamed.

Phase 2 review found two blockers. A paginated iframe inherited the static fallback height, and MCP could turn an empty totals row back on after the last chosen column was hidden. Both reproduced in tests. The fixes measure the initial interactive page and refuse an empty choice. The recheck confirmed both and caught redundant table mounting during ZIP creation. Downloads now prepare files only. Paste-in code uses the live measurement on demand and includes the data link and playback controls.

Phase 3 replay. A matched-font Census chart used a 320 × 511.9 layout and a 320 × 547.1 SVG. Its actual browser PNG was 320 × 547 at 1x, and MCP produced 640 × 1094. The sequence base was 522.95 high and East 507.35. The matching browser check covered the base only. Verified PNGs against SVGs for the long title (619 px), map (500), table (502) and authored 630 px chart with title (665). Chart size on the server defaults to a fixed 768 × 480 chart frame or 768 × 500 map frame because no editor width is available. Phone, Tablet and Desktop match the named width in Publish. Private, unknown, unpinned, outdated and unavailable step checks all refused. The measured table receipt now lists only the columns visible in the file. A width of 0.1 keeps the saved revision and reports an unavailable raster.

Final review found missing assertions for unavailable table and map proofs and a settled step's font substitution. Both new tests failed when the messages changed. The browser and server now use the same fixed map height, parse SVG bounds once and distinguish a malformed image from an oversized one. Sequence layout has its own function. The recheck confirmed all five findings. It also caught the old default map height mismatch and a table width error that said “chart.” Fixed both and removed an unreachable refusal. The browser's default map download was 768 × 500. The live MCP returned that exact SVG viewBox and a 1536 × 1000 PNG.

The full local gate passed with 12,634 Vitest cases, 1,880 server cases and five embed build checks. Playwright passed 173 editor cases, 125 site cases and 23 deploy routes. The editor skipped one case and the site skipped 95 across its viewport projects. No new skips were added. MCP conformance matched the existing baselines of 70 failed checks for 2026-07-28 and 26 for 2025-11-25. All review findings were accepted. The search announcement follow-up below depends on OpenChart.

The nested-path CSP run passed nine cases with one skip. The six Linux shards did not pass in a single run. Seven browser failures in the earlier build cleared on the final code. The final run passed 12,633 of 12,634 cases. Clicking Refine in the county picker exceeded five seconds. Repeating shard 4 cleared that case but the editor heartbeat test observed an extra report before its expected boundary. All 50 tests in the nine affected files then passed together on Linux with the same worker count and CPU allocation. No timeouts or assertions were relaxed.

Merged into local main on 2026-12-17. The final tag `friction-output-phase-3` includes the iframe and totals corrections made after phase 2. The [tracker](friction-improvements/README.md#progress-and-next-work) continues at RFC 07, Product 9.

## Follow-ups

OpenChart 9.18.1 announces the current page size as the search result count. Confirmed in a standalone table and filed [OpenChart #216](https://github.com/tryopendata/openchart/issues/216). Studio corrects the announcement and supplies a visible count. Remove the announcement override when the engine fixes it. The visible count still depends on the search control markup. No new engine UI is requested.
