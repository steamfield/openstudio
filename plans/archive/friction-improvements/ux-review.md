# OpenStudio UX review, 17 December 2026

**5.5 → 8.5 out of 10 for the audited workflows.** The biggest gain is confidence in a chart after its data changes. An author could previously publish an old total of 100 after importing values that added to 300. Now the editor explains why the previous picture is still on screen, blocks stale files and lets the author repair the filter after reopening. The repaired CSV and the agent's calculation agree.

The [original audit](../friction-report.md) covered `25141ca1`. The [production release](https://github.com/steamfield/openstudio/commit/a0791bf3d934ddd83a6580ca30e9097fcdd63f38) addressed [all 36 findings across 11 RFCs](README.md#feedback-tracker). Twelve affected people alone, 15 affected both people and agents, and nine affected agents alone. The ratings cover the 27 findings that affected authors or readers.

## What changed

| Workflow | Before | After | Evidence from the same tasks |
| --- | ---: | ---: | --- |
| [Refresh and repair](02-refresh.md#verification) | 4 | 9 | A broken filter could leave stale results publishable. Replacement now previews lost fields and period changes. Mapping Area to Region restored 120 and 180. Undo blocked output again. |
| [Publish and share](03-publishing.md#verification) | 5 | 9 | Five visible routes added to 4,154 while the total said 6,307. The [exported table](../deliver-friction-output.md#log) now includes all eight routes and sums Trips alone. Working downloads warn about hidden fields and IDs. Publish identifies what readers get. |
| [Make a first chart](05-first-chart.md#delivery-checks) | 7 | 8 | A route ID could become the measure and a percentage could lose its unit. The routes chart now starts with Trips. Two years can become four grouped marks, and 92.0% survived Phone, PNG and embed checks. |
| [Edit and navigate](07-marks.md#verification) | 7 | 8 | Switching Bar to Column used to remove a highlight and note. Central kept its note at 8,700 after sorting, rotation and reload. [Visualize tabs](11-editor-navigation.md#verification) stay in reach while settings scroll. |
| [Check map coverage](04-map-repair.md#verification) | 6 | 8 | Matched names could hide uncolored regions. The editor now distinguishes matches from regions with values. Repairs took the example from four filled regions to six. Combining Texas and TX produced 53 and survived reopening. |
| [Recover and hand off](09-drafts.md#verification) | 6 | 8 | A duplicate could change the public headline. Copies now preserve it and have distinct IDs. A reviewer could identify three agent changes after a later personal save. [Reconnecting to OpenData](10-opendata.md#verification) preserved the question and waited for Send. |

## How to read the scores

These are retrospective expert judgments based on the original reproductions, regression checks and recorded manual replays. There was no participant study or usage telemetry. A score of 4–5 means a plausible wrong result can reach readers without warning. At 6–7 the task works, but a person needs to spot a trap or know a workaround. At 8 the main path works with visible limits. At 9 the tested mistakes have safeguards and a demonstrated recovery path. A 10 would also need evidence that unfamiliar authors succeed unaided.

Refresh and publishing count twice because one unnoticed error can affect every reader. Each other workflow counts once. Dividing the weighted totals of 44 and 68 by eight gives 5.5 and 8.5. These scores describe the audited tasks. They do not estimate a change in completion rates, satisfaction or time saved.

## What still costs effort

- **After another refresh**, TX and Texas can return as separate spellings. The warning returns too. Authors still need to decide whether summing or averaging is valid and supply the right weights for a pooled rate.
- **When editing**, direct mark actions require a unique category on a single-series Bar or Column. Keyboard users can use [Highlight and Add with values](../deliver-friction-editing.md#follow-ups). Intake fits narrow windows, and the editor still requires a 1024 px workspace.
- **When reviewing a chart**, the annual check is optional. A reader note preserves the original observations and needs revisiting after refresh. The latest agent edit covers one batch on the running server. It cannot reconstruct a full history.

## Next evidence to collect

Give five first-time authors the [same assignment](../friction-report.md#the-assignment) without hints. Ask them to identify the plotted measure, repair the broken refresh and send a reader file without private notes. Record unaided completion, help requests, incorrect files and recovery time separately for each task. Ask a second editor to explain which revision and fields reached readers. Reopen the relevant tracker item if an incorrect file passes as current.
