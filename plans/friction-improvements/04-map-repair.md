# RFC 04 · Explain missing regions and repair duplicates

[Execution order and status](README.md) · QA 5 · QA 6 · QA 12

Tell the author which supplied places produced a visible value. Show the numerical effect of each repair before applying it. Uncovered states outside the assignment are normal.

## QA 5

Remove the recommendation that averaging suits percentages in [duplicate guidance](../../apps/web/src/steps/visualize/refine/map/match/DuplicatesGroup.tsx) and the preference for a mean based on a rate-like heading. Label it "Unweighted average. Each row counts equally." Preview the proposed values with the same operation that will run.

The [Ohio samples](../friction-report.md#us-state-maps) yield 50% if both samples count equally. For disjoint samples, 90 approvals in each group give 180 of 1,000 people, or 18%. Explain the difference and guide the reporter to combine counts and denominators for the latter. Keep the simple mean available. Defer a weight picker until the operation can validate denominators, missing weights and zero totals. A column called Surveyed cannot establish that the groups are disjoint.

## QA 6

Use [mapDataChecks](../../packages/core/src/geography/data-checks.ts) for the shared issue list. Its [majority rule](../../packages/core/src/geography/data-checks/place-checks.ts) catches a table that generally needs aggregation. One duplicated Ohio among six places falls below it. Add a targeted unresolved-duplicate issue from the existing match report and suppress redundant aggregate advice. Apply this only where one value per region is required. Preserve valid multiple symbols in a place.

Report source rows, matched names and unique regions with drawable values separately. Use the prepared join with the chosen measure, assignments and geometry. Exclude unresolved duplicates, missing values and unmatched rows. Count zero as a value. If renderer visibility cannot be verified, say "regions with values" and keep the visual check separate. Do not infer fills by subtracting unmatched names from the boundary count.

Feed the same result to Match, Publish and [MCP feedback](../../apps/api/src/mcp/results.ts). Link Texs to assignment and Ohio to duplicate repair. Assigning Texas preserves the original spelling in the source. A separate correction edits it. Show unavailable geometry as an incomplete check. Keep intentional partial coverage publishable. Verify the legend and accessible description against the drawing. [OpenChart #212](https://github.com/tryopendata/openchart/issues/212) tracks the generated description. A standalone map with two values said all 51 drawn regions had quantitative data. Verify the corrected count after the dependency update. Keep the Studio checks independent.

## QA 12

[Combine](../../apps/web/src/steps/visualize/refine/map/match/issue-fixes.ts) groups raw strings. When both Texas and TX match the same region, preview the spelling edits and the effect of the summary across the whole table. Offer normalization plus Sum as one atomic edit only when the source rows are unambiguous and editable. Rerun the match on the candidate and require the target duplicate to clear. Preserve published policy and refuse any invalid dependent edit.

For the editor use `data.setCells` and `data.setSummary` through `applyOperations`. Raw cell edits are [excluded from agent tools](../../packages/core/src/assistant/tools.ts). Direct an agent to the exact author repair when spellings differ. It may summarize matching spellings directly. Keep generated region keys out of authored columns, reader CSV and agent output. Where an earlier transformation hides the source row, offer a link to inspect the contributing rows. Do not offer the same ineffective Sum again. An agent should get the aliases, the reason and the supported recovery without hidden values.

Normalization edits the current source only. It does not teach future imports to group aliases. On refresh, run the same duplicate check against the proposed prepared rows and show both spellings again if TX returns. Surface it in the replacement receipt and Publish. A persistent alias transform needs its own recipe semantics. A map assignment alone cannot change a raw-column grouping.

## Acceptance

- With the seven Applications rows, verify four fills, five after assigning Texas, then six after summing Ohio. Check Texas 85 and Ohio 100 against the PNG, accessible description, CSV and agent report. No warning for unrelated background states.
- With Texas 21, TX 32, California 88 and New York 5, preview Texas 53. Cancel keeps both spellings. Apply, reopen and verify the single fill. One Undo restores both rows and the issue. After reapplying, refresh with Texas and TX again. Confirm the issue returns before handoff. Repeat with a locked or ambiguous input and verify no partial edit.
- Preview Ohio 50% before committing and confirm that the explanation distinguishes the 18% pooled rate. Test a missing measure, a real zero and a coordinate-based symbol map.
