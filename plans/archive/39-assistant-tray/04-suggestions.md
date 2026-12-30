# 39.4 · Recommend a chart the editor can build

[Cases and setup](README.md) · [Technical RFC](../technical/39-assistant-tray/04-suggestions.md) · High priority

## G1 · Five observations from one year turn into a request for 50 states

**Replay.** Start I3 as a horizontal bar chart of the five states. Check that all five year values equal 2024. Open Assistant on Data. Choose “Show median_household_income by year as a line chart” and Send. Compare the current rows to the resulting proposal.

**Observed.** The suggested prompt looked like a chart edit. Sending it started a fresh OpenData request for every state across all available years. Review proposed 700 rows across 2010–2024. The query retained the exclusions for DC and Puerto Rico but silently expanded the five states to 50. No rows had been replaced yet.

**Expected.** A constant year cannot support a trend. Suggest a useful comparison on the current snapshot, with readable field labels. If a trend is offered, label the need for more years before the query. Ask whether the author wants these same five states across time, each year's leaders, or a broader population. Preserve the fixed cohort by name if chosen. Show scope, date coverage, missing periods and comparable units in review. Do not silently switch from nominal to inflation-adjusted figures or invent missing observations.

**Investigate.** Compare [the example generator](../../../apps/web/src/assistant/next-step-examples.ts), [example requests](../../../apps/web/src/assistant/example-requests.ts), [Next step](../../../apps/web/src/assistant/NextStep.tsx) and [revision routing](../../../apps/web/src/assistant/open-data-revision.ts). The example generator chooses a time field by type or name and gives it priority over a category. Inspect distinct usable x values and available series before prioritizing it. Test one row, five equal years, multiple years per group and missing/blank years. Retain useful suggestions for U.

## G2 · Retry spends more and repeats an impossible import

**Replay.** Continue G1 with the original bar chart. The QA preview had state_name, year and median_household_income, sorted by state and year. Click Use this data, inspect the top of the tray as well as the button, then Retry and accept again. If the live model chooses differently, exercise the same case with two years for each of two states and a one-bar-per-state chart.

**Observed.** “Reported as complete” appeared beside the result. Import failed twice with “50 categories repeat. Sum them, average them, or show a table.” The error was above the long preview. Use this data remained available. Usage increased from 58k to 82k displayed tokens during Retry. The five original rows survived. A median summed across years is especially poor advice.

**Expected.** Distinguish query completeness from compatibility. Check the actual mapping and intended result before enabling an action that promises to work. If a safe conversion exists, offer to review the line chart with year on x, income on y and state as series. Otherwise explain the conflict next to the action and offer a compatible table, a different result or a return to the old chart. Make consequences for annotations and formatting visible. Do not rerun a deterministic refusal without a change. Preserve Retry for temporary failures. Announce and focus the remedy for keyboard users.

**Investigate.** Trace [DataPlanCard](../../../apps/web/src/assistant/DataPlanCard.tsx), [acceptance](../../../apps/web/src/assistant/session-find-data.ts), [proposalCall](../../../apps/web/src/assistant/open-data-revision.ts), [the repeated-category refusal](../../../packages/core/src/composition.ts#L56) and [operation application](../../../packages/core/src/operations/apply.ts). Check if intermediate validation of the existing bar chart prevents the intended end state. Use the same validated operations for review and commit. Prove a failed import changes neither chart nor history, a success has one coherent undo boundary, and a stale review cannot be applied.

## G3 · Two Suggest charts controls, one lost brief

**Replay.** After accepting I2, leave the composer empty. Compare the Next step button with the composer action by keyboard and accessible name. Enter “Horizontal bars, highest first. Use dollar labels and include the year in the title.” Choose the composer suggestion action. Watch the first two cards appear as the third builds. Open the bar option and inspect title, labels, history and draft.

**Observed.** One Suggest charts was enabled, another disabled. Both were enabled after typing. Suggestions cleared the typed prompt and left no transcript entry. The model built horizontal bars, a lollipop and a table, using about 245k displayed tokens in that run. Dollars and order were correct. The year was lost, as detailed in [E1](05-evidence.md).

**Expected.** Make it obvious whether an action uses the typed brief, explores alternatives or directly edits the chart. Avoid two identically named actions with conflicting states. Let the author recover and refine the exact brief after success, Stop or failure. Keep ready alternatives accessible, account for work already done and prevent accidental duplicate runs. Verify keyboard focus as cards arrive. Treat the observed usage as an example, not a budget threshold.

**Investigate.** Trace [composer](../../../apps/web/src/assistant/Composer.tsx), [panel handlers](../../../apps/web/src/assistant/AssistantPanel.tsx), [candidate session](../../../apps/web/src/assistant/session-candidates.ts) and [one-composer tests](../../../apps/web/src/assistant/one-composer.browser.test.tsx). Some current behavior is intentional and tested. Update the product contract alongside those tests.
