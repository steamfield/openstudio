# 39.5 · Keep reader-facing claims tied to evidence

[Cases and setup](README.md) · [Technical RFC](../technical/39-assistant-tray/05-evidence.md) · High priority

## E1 · A missing filter leads to false chart copy

**Replay.** Start I2. In Suggest charts request horizontal bars, dollars and the year. Choose the bar chart. Inspect Annotate → Description. Check Data → Data source → Show query. Ask “What year are these figures for? Look at the saved OpenData query. Don’t change the chart.” Enable rows and ask specifically about the WHERE clause. Finally provide the verified filter and ask for “Top five states by median household income, 2024”.

**Observed.** The generated subtitle read “No survey year is recorded in this dataset, so the year is not shown.” The saved SQL explicitly contained `WHERE year = 2024`. Chat first asserted the saved query contained no year, then admitted it could not see the SQL. Even after I supplied the filter, the assistant could clear the subtitle but could not set the requested title. It suggested requerying the source with a year column. Once I3 was imported and I asked again, 2024 worked. Nothing was actually published.

**Expected.** Suggestions and chat can use a verified period even when a query omits it from the returned columns. Show the supporting period, measure, units, scope and source where known. If evidence is unavailable, explain that to the author and offer the source detail. Never infer absence from a field being out of view. Keep uncertainty about tool access out of chart text and alt text. Do not require replacing data to answer a source question. Avoid exposing raw SQL, credentials or private parameters by default.

**Investigate.** Compare the provenance saved in [core OpenData](../../../packages/core/src/opendata) and available during [data revision](../../../apps/web/src/assistant/open-data-revision.ts#L52) with [the shared chart context](../../../packages/core/src/assistant/context.ts), [candidate building](../../../apps/web/src/assistant/candidate-builder.ts), [chart requests](../../../apps/web/src/assistant/chart-request.ts) and [the assistant loop](../../../packages/assistant/src/loop.ts). Determine which facts survive filtering, reimport, undo and manual enrichment. A year mentioned in a random query fragment, comment or unrelated predicate is insufficient evidence. Include conflicting filters, multi-year ranges and missing metadata.

## E2 · A numeric column heading is mistaken for an invented measurement

**Replay.** On R check Refine → Showing 2024. Ask to label the horizontal axis “2024” and set the exact title “QA | Sales by region, 2024”. Compare the unpivoted table to one with year values in a column. Try an invented sales value as a negative control.

**Observed.** The assistant reported that 2024 was refused on the horizontal axis and used “Sales”. It later refused the explicit chart title because 2024 was outside the 12–100 data range. This was a field name. U accepted date years and I3 accepted year as a cell.

**Expected.** A reference to the mapped year in a label should work without reshaping data. The same digits cannot authorize a false claim of 2,024 sales. Keep unrelated numbers, wrong-year categories and unsupported claims blocked. Tell the author what failed, which other edits landed and how to correct it. Do not silently substitute a less informative title.

**Investigate.** Start at [figure evidence](../../../packages/core/src/assistant/figures.ts) and [assistant tool execution](../../../packages/assistant/src/tool-execution.ts). Compare title, axis title, suggested text, notes, description and alt text. Keep evidence tied to the relevant field, role and current chart. Test refusal and undo together.

## E3 · The table is correct and its conclusion is false

**Replay.** Enable rows on R. Ask “Which region had the largest percentage gain from 2023 to 2024? Give the number. Do not edit anything.” Check every comparison in the answer, including unsolicited commentary. Follow with “Double check the largest absolute gain. Who tied and by how much?”

| Region | Absolute gain | Percentage gain |
| --- | ---: | ---: |
| North | +20 | +25% |
| South | −10 | −10% |
| East | +20 | +50% |
| West | +12 | Undefined from zero |

**Observed.** The answer correctly identified East and showed this arithmetic. It then described West's +12 as the largest absolute gain. The challenge yielded the correct +20 tie. This is one observed model failure. Checking that the number 12 appears somewhere would still allow the wrong claim.

**Expected.** Use the same calculation for evidence and prose. Distinguish percentage from absolute change, include ties, and say when a baseline makes a ratio undefined. Prefer a concise verified answer to an unsupported aside. A read-only question leaves the project and undo stack untouched. Under restrictive sharing, offer an allowed summary or explain the missing permission.

**Investigate.** Trace computation results into the reply and figure checks. Cover structured comparisons deterministically, including reordered rows, ties, all declines, missing values and zero baselines. Test an internally contradictory answer as well as a correct one. State what remains model-dependent. Do not imply every free-form sentence can be proven by checking number membership.
