# RFC 04 · Explain missing regions and repair duplicates

[Execution order and status](README.md) · QA 5 · QA 6 · QA 12

**Done.** See [verification](#verification) for the editor and MCP replays. Continue at [RFC 02 · QA 11](02-refresh.md#qa-11).

Tell the author which supplied places produced a visible value. Show the numerical effect of each repair before applying it. Uncovered states outside the assignment are normal.

## QA 5

Remove the recommendation that averaging suits percentages in [duplicate guidance](../../../apps/web/src/steps/visualize/refine/map/match/CombineRows.tsx) and the preference for a mean based on a rate-like heading. Label it "Unweighted average. Each row counts equally." Preview the proposed values with the same operation that will run.

The [Ohio samples](../friction-report.md#us-state-maps) yield 50% if both samples count equally. For disjoint samples, 90 approvals in each group give 180 of 1,000 people, or 18%. Explain the difference and guide the reporter to combine counts and denominators for the latter. Keep the simple mean available. Defer a weight picker until the operation can validate denominators, missing weights and zero totals. A column called Surveyed cannot establish that the groups are disjoint.

## QA 6

Use [mapDataChecks](../../../packages/core/src/geography/data-checks.ts) for the shared issue list. Its [majority rule](../../../packages/core/src/geography/data-checks/place-checks.ts) catches a table that generally needs aggregation. One duplicated Ohio among six places falls below it. Add a targeted unresolved-duplicate issue from the existing match report and suppress redundant aggregate advice. Apply this only where one value per region is required. Preserve valid multiple symbols in a place.

Report source rows, matched names and unique regions with drawable values separately. Use the prepared join with the chosen measure, assignments and geometry. Exclude unresolved duplicates, missing values and unmatched rows. Count zero as a value. If renderer visibility cannot be verified, say "regions with values" and keep the visual check separate. Do not infer fills by subtracting unmatched names from the boundary count.

Feed the same result to Match, Publish and [MCP feedback](../../../apps/api/src/mcp/results.ts). Link Texs to assignment and Ohio to duplicate repair. Assigning Texas preserves the original spelling in the source. A separate correction edits it. Show unavailable geometry as an incomplete check. Keep intentional partial coverage publishable. Verify the legend and accessible description against the drawing. [OpenChart #212](https://github.com/tryopendata/openchart/issues/212) tracks the generated description. A standalone map with two values said all 51 drawn regions had quantitative data. Verify the corrected count after the dependency update. Keep the Studio checks independent.

## QA 12

A summary groups raw strings. The [repair preview](../../../apps/web/src/steps/visualize/refine/map/match/combine-preview.ts) checks the effect of normalizing them first. When both Texas and TX match the same region, preview the spelling edits and the effect of the summary across the whole table. Offer normalization plus Sum as one atomic edit only when the source rows are unambiguous and editable. Rerun the match on the candidate and require the target duplicate to clear. Preserve published policy and refuse any invalid dependent edit.

For the editor use `data.setCells` and `data.setSummary` through `applyOperations`. Raw cell edits are [excluded from agent tools](../../../packages/core/src/assistant/tools.ts). Direct an agent to the exact author repair when spellings differ. It may summarize matching spellings directly. Keep generated region keys out of authored columns, reader CSV and agent output. Where an earlier transformation hides the source row, offer a link to inspect the contributing rows. Do not offer the same ineffective Sum again. An agent should get the aliases, the reason and the supported recovery without hidden values.

Normalization edits the current source only. It does not teach future imports to group aliases. On refresh, run the same duplicate check against the proposed prepared rows and show both spellings again if TX returns. Surface it in the replacement receipt and Publish. A persistent alias transform needs its own recipe semantics. A map assignment alone cannot change a raw-column grouping.

## Acceptance

- With the seven Applications rows, verify four fills, five after assigning Texas, then six after summing Ohio. Check Texas 85 and Ohio 100 against the PNG, accessible description, CSV and agent report. No warning for unrelated background states.
- With Texas 21, TX 32, California 88 and New York 5, preview Texas 53. Cancel keeps both spellings. Apply, reopen and verify the single fill. One Undo restores both rows and the issue. After reapplying, refresh with Texas and TX again. Confirm the issue returns before handoff. Repeat with a locked or ambiguous input and verify no partial edit.
- Preview Ohio 50% before committing and confirm that the explanation distinguishes the 18% pooled rate. Test a missing measure, a real zero and a coordinate-based symbol map.

## Verification

Implemented in `0e56abcc`. The [shared map reading](../../../packages/core/src/geography/map-data.ts) counts rows before the recipe, distinct supplied names after it and regions with a usable color value. Blank places are reported separately. Static coverage and one-row advice do not apply to playback or symbol maps.

### Applications

Replayed the seven rows in the editor at 1280 × 800 and on a local MCP server. At each step I checked Publish, downloaded the CSV and PNG and inspected the accessible map labels. The MCP write reports and OpenChart descriptions agreed with the fills.

| Action | Matched names | Regions with values | What the author saw |
| --- | --- | --- | --- |
| Import | 5 of 6 | 4 | Publish offered Match Texs and Review Ohio. Unrelated states added no warnings. |
| Assign Texas | 6 of 6 | 5 | Texas showed 85. The source and CSV retained Texs. Ohio still needed one value. |
| Preview Sum and apply | 6 of 6 | 6 | Ohio showed 100. The CSV and `read_chart` contained six rows, including Texs 85 and Ohio 100, without a generated region key. |

The legend spanned 35 to 120. A separate regression with an outlying duplicate verified that the legend and the accessible description use only the two filled regions, with values 5 and 88. An unavailable boundary set leaves the check incomplete. Tests cover missing values, zero and multiple symbols at a place.

### Repairs and recovery

- **Ohio.** Average previewed 50% and named Surveyed as a field the summary would drop. Cancel left both rows intact. The [map guide](../../../apps/site/src/content/docs/make-the-chart/maps.mdx) works through the disjoint samples, where 180 approvals among 1,000 people yield 18%. Studio leaves the decision to pool to the author.
- **Texas.** Sum proposed changing TX to Texas and combining 21 and 32 into 53. Cancel kept both spellings. Apply took one Undo to reverse. Reapplying and reopening the saved chart retained 53. Replacing the source through MCP at revision 3 brought back both spellings and the route to the editor repair. The browser regression checks the import notice and Publish after the same refresh.
- **Unavailable repairs.** Tests cover locked identifiers, ambiguous source rows, a conflicting summary and changes that would remove a promised reader column. Review rows in Data opens the source even after the author last viewed prepared rows. No partial edit is saved.

A spelling correction changes the current source. A reusable alias rule and automated weighting would require separate recipe decisions. Carry these checks into the [replacement preview](02-refresh.md#qa-11) so authors can see a returning duplicate before committing.

### Review decisions

Both code reviews found no blockers. The follow-ups changed the following behavior.

- An MCP Editor link without a step now opens the named chart in Refine (`a34116f8`). After refreshing the saved Texas map, I opened the exact link from the receipt, applied the repair again and verified three regions with values at revision 4. When a year choice replaces the duplicate heading, Publish focuses that choice (`1337232f`).
- Match and Publish reuse the same check result when suggestions load. Coordinate maps no longer offer an irrelevant match repair on refresh. MCP keeps safe coverage and independent checks when the place column is protected (`3d96aaef`, `29d95aa3`). A Playwright regression reloads the saved Texas repair and compares the entire reader CSV.
- OpenChart 9.18.1 refused the review example with Texas and TX in the same year as an invalid duplicate key and period. A valid time series can repeat each region across years. A static summary would collapse those years, so playback keeps its own validation.
- An explicit assignment remains in the match settings when a spelling is corrected. It still applies if that spelling comes back on refresh. Deleting it would discard an author decision. A repeated region on refresh still needs review.

At 1024 × 768, the Ohio preview, weighting explanation, Apply and Cancel fit in the inspector without horizontal scrolling. The preview showed 50%. The map's own accessible value after applying was “Ohio: 50”. Carrying the percent suffix into chart labels remains [RFC 05 · QA 8](05-first-chart.md#qa-8).

### Regression checks

The original tests expected a warning for every unused background region. The updated [geography tests](../../../packages/geography/test/map-warnings.test.ts) preserve the raw OpenChart assertions, then verify Studio's partial coverage and single Ohio warning separately. Disabling the warning filter failed both cases. Undoing the spelling repair before reload failed the Playwright case. The percentage, missing source, unresolved alias, protected column, keyboard focus and editor link cases also failed before their fixes or under targeted mutations.

### Delivery checks

- The local runs passed 12,486 Vitest cases, 1,849 server cases, five embed build checks, 172 editor Playwright cases, nine nested-path policy cases, 125 site cases and 23 deployment routes. The browser projects retained their existing per-project skips. TypeScript and site checks passed. Lint reported two existing site CSS warnings. MCP conformance matched its existing baseline, which still includes failures.
- The county MCP test exceeded five seconds under concurrent load because setup and inspection each rendered the full atlas. It now saves the same chart through the real operation and store, then exercises `check_chart` once (`e5a50e9d`). The neighboring `create_chart` test still covers both sizes. Five isolated runs on each of macOS and Linux passed after the change.
- The old deployment test raced the editor's missing-chart recovery by opening an invented ID. It now saves a real chart and checks the forwarded ID, query, Refine tab and data (`79ed7087`). Removing the forwarded hash failed all four link tests.
- On the first Linux run the county warning comparison rendered the entire map twice. It now checks both warning sets on one compile. The agents demo layout test also exhausted its wall-clock budget waiting on real frames. It now waits for the live transcript and advances the held clock in 125 ms steps for the final change of each turn (`2587cf31`, `c7103649`). A 250 ms trial could run into the next request. Both viewport cases and the county check passed five consecutive Linux runs. Moving the demo off screen still failed each layout assertion.
- The next Linux run passed the map and demo checks but exposed two unrelated site test failures. The boundary test now reads each file once and parses only reachable modules for its island check. The carousel test verifies that the paused theme holds and advances to its successor even when the first interval elapsed before Pause (`91056de8`). Both passed five Linux runs in isolation. A forbidden island import and disabling Pause still failed their respective tests.
- All six Linux shards passed across the runs. Shards 2–5 passed together in the second full run. After the last two test fixes, shards 1 and 6 passed together with 1,780 and 2,356 cases. A final local run passed all 12,486 cases in 924 files.
