# 39 · Assistant tray repairs

Product feedback from 29 December 2026. All 21 cases were checked against the six draft RFCs on 29 December. [Roadmap](../../README.md) · [Technical RFC conventions](../../technical/README.md) · [Original assistant RFC](../technical/19-ai-assistant.md) · [OpenData discovery](../24-opendata-data-discovery.md) · [Usage and progress](../assistant-usage.md)

An author who starts with a public table should be able to finish a chart, check the claims in it and revise it without re-explaining the story. The highest risk we saw was a plausible public chart with the wrong period or a false statement about its source.

| Work | Product feedback | Technical design | First acceptance check |
| --- | --- | --- | --- |
| 1 | [Connection and recovery](01-connection.md) | [RFC 1](../technical/39-assistant-tray/01-connection.md) | Return from OpenData to the same waiting draft. |
| 2 | [Row sharing and disclosure](02-sharing.md) | [RFC 2](../technical/39-assistant-tray/02-sharing.md) | Understand what leaves the browser and recover a blocked annotation. |
| 3 | [Data review and conversation](03-continuity.md) | [RFC 3](../technical/39-assistant-tray/03-continuity.md) | Extend the series and keep the requested headline. |
| 4 | [Chart suggestions and compatible imports](04-suggestions.md) | [RFC 4](../technical/39-assistant-tray/04-suggestions.md) | Turn a snapshot into a trend for the same five states. |
| 5 | [Sources, figures and claims](05-evidence.md) | [RFC 5](../technical/39-assistant-tray/05-evidence.md) | Show the correct year and verify who tied. |
| 6 | [Working between chat and editor](06-editing.md) | [RFC 6](../technical/39-assistant-tray/06-editing.md) | Preserve selection, drafts, reversals and accurate reader copy. |

Read the product plan and RFC together. Each finding has a stable ID. Start with the connection and disclosure failures. The import flow crosses plans 3–5. Review it end to end before shipping any of those changes. The sharing defaults are recommendations awaiting a product decision. All of it shipped on 29 December 2026. See the [delivery record](delivery.md).

## Findings from technical review

- **Connection.** The bare callback behaved differently on a cross-site return. Reproduce a complete consent exchange before attributing the failure to the Docker guard. The API key was a workaround.
- **Sharing.** Offer a personal opt-in on this device for future public OpenData charts only. Preserve existing choices and show the active one beside Send. The workspace rule currently relies on the editor. Do not describe it as a server guarantee.
- **Import.** The operation check reproduced the refusal. A table → import → line batch accepted 15 rows but removed a note. Require a review of those consequences. Exercise the same import across [continuity](03-continuity.md), [compatibility](04-suggestions.md) and [source evidence](05-evidence.md).
- **Claims and display.** The figure check reproduced the year rejection. A conditional color preserved other bars in compiled output for a single-color chart. Check actual rendering before promising that behavior. The stale alt-text placeholder and the interrupted manual edit still need isolated reproductions. No stale export was established.

## Replaying the session

The session used desktop Chrome on macOS, the Docker deployment in accounts mode, a workspace OpenRouter connection and DeepSeek Flash Latest. An API key supplied by the tester unblocked OpenData. Use disposable drafts in a test workspace. Leave other people's projects and provider settings alone. No private host, key, account or old chart ID is needed. Check the current model, settings and build when replaying. Model wording, timings and token counts can vary. The cases below pin the data and expected outcome. Treat each observed model mistake as an example, not a frequency estimate.

### U · Unemployment

New chart → Unemployment rate since 2000 → Federal Reserve Economic Data, Unemployment Rate (`fred/unemployment-rate`) → Use this dataset. Press Send. At QA time the first proposal had 321 monthly rows. Revise to “January 2019 through December 2021 only, still monthly. Keep the dates and rate in percent.” Check 36 rows and April 2020 at 14.8, then Use this data. Choose a line chart with date and unemployment_rate. Set the title to “Unemployment Rate, 2019 to 2021”. For extension tests add a percent suffix and a point note “April 2020: 14.8%”. Verify against the saved snapshot if FRED revises the series.

### I · Income

New chart → Median household income by state → State Median Household Income (ACS), Census Bureau (`census/median-household-income`). Ask “Top 5 US states for median household income in 2024, excluding DC and territories, highest first. Make a horizontal bar chart with dollar labels.” Review the filter, descending sort and five-row limit. Use the two-column result for I2. Use Suggest charts and choose horizontal bars. For I3 revise the query to include year as a column, keeping the same rows, order and names. These are separate starting states. Do not start the missing-year case from I3.

| state_name | median_household_income | year in I3 only |
| --- | ---: | ---: |
| Massachusetts | 104828 | 2024 |
| New Jersey | 104294 | 2024 |
| Maryland | 102905 | 2024 |
| Hawaii | 100745 | 2024 |
| California | 100149 | 2024 |

The saved query selected state_name and median_household_income from the Census dataset with `WHERE year = 2024 AND state_name NOT IN ('District of Columbia', 'Puerto Rico') ORDER BY median_household_income DESC LIMIT 5`. Preserve this provenance for query tests. Pasting the grid alone cannot reproduce them.

### R · Regional sales

Paste this controlled table into New chart. Create a chart, open Assistant and ask “Make a horizontal bar chart of 2024 by Region, largest first. Add labels and title it ‘QA | Regional sales’.”

```csv
Region,2023,2024
North,80,100
South,100,90
East,40,60
West,0,12
```

## What to protect

Successful controls included scoped query revisions, refusal without changing the old rows, dollar labels, grouped undo, links from changes to controls, same-tab search recovery, separate conversations per chart and correct table formatting. Confirm both refusal and success states. Model statements are insufficient evidence of a change. Compare the source grid, preview, inspector, transcript, controls and saved result after reopening. Exercise each fix with real operations and the [existing test layers](../../../docs/test-map.md). Keep a manual provider pass for behaviors that scripted replies cannot establish. No publication is required.

## Acceptance journeys across plans

| Start | Exercise these boundaries in sequence | What to inspect |
| --- | --- | --- |
| Fresh accounts session, U | C1–C3 → S1 → D1 | Return to the same draft after provider consent, compare the preview with the operation, then accept once. Count drafts and sends. |
| U, April note and sharing off | S2–S3 → D2 → A3, A6 | Recover the annotation, extend to 48 months, finish the title, then undo and redo. Compare dates, note, sharing, transcript, chart name and alt text at each step. |
| I2, no year in returned columns | G3 → E1–E2 → D3 | Preserve the brief and period without a new query. Review an optional year-column revision, go back to chat, reopen it and count provider calls. |
| I3, five-state snapshot | G1–G2 → D2–D3 → A1 | Review the same states over time. If the chart cannot accept the result, keep five rows, show the reason and give a working next action. Verify the selected column in a table alternative. |
| R, rows off | S2 → E2–E3 → A2–A5 | Compare the answer with the four known rows. Check ties, refusal recovery, color constraints, edit labels and drafts across navigation. |

For each journey record the starting permissions, exact prompt, row and column counts, selected mark or field, visible result, next action and whether it initiated another request. Use public or synthetic examples. Distinguish an unexpected model response from a reproducible editor transition by replaying the same inputs and checking the underlying chart separately.
