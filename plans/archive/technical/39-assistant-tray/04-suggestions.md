# RFC 39.4 · Recommend a chart the editor can build

> **Status** · DRAFT
>
> **Product plan** · [39.4 Recommend a chart the editor can build](../../39-assistant-tray/04-suggestions.md), cases G1, G2, G3
>
> **Design boards** · No board yet. The interface is proposed.
>
> **Depends on** · verified periods from [39.5](05-evidence.md). The commit and review states are shared with [39.3](03-continuity.md)
>
> **Written against** · main at 01d3d9c1, OpenChart 10.0.2

## Summary

Offer a trend only when the current data has one, or say that it needs more years. Test a proposed import with the same operation calls that acceptance will commit. Give the two Suggest actions different names and keep the brief they use.

## Current state

The following behavior is visible in the current code.

- The example generator picks a time field from its type or name and always prefers it over a category ([next-step-examples.ts:30-32](../../../../apps/web/src/assistant/next-step-examples.ts#L30-L32)). It never counts distinct times. Running it on three I3 rows, all from 2024, returned “Show median_household_income by year as a line chart.”
- The plan card calls a result “Reported as complete” ([DataPlanCard.tsx:54-56](../../../../apps/web/src/assistant/DataPlanCard.tsx#L54-L56)) and leaves Use this data enabled until pressed ([DataPlanCard.tsx:130-134](../../../../apps/web/src/assistant/DataPlanCard.tsx#L130-L134)).
- A refused import only sets `error` ([session-find-data.ts:304-306](../../../../apps/web/src/assistant/session-find-data.ts#L304-L306)). The panel shows it above the plan and offers Retry ([FindDataPanel.tsx:351-361](../../../../apps/web/src/assistant/FindDataPanel.tsx#L351-L361)). That Retry runs a new data request ([session-find-data.ts:106-118](../../../../apps/web/src/assistant/session-find-data.ts#L106-L118)).
- A batch validates after every call and returns no partial project on failure ([apply.ts:167-169](../../../../packages/core/src/operations/apply.ts#L167-L169)). It keeps only the last notice ([apply.ts:172](../../../../packages/core/src/operations/apply.ts#L172)).
- Next step and the composer both say Suggest charts ([NextStep.tsx:51-57](../../../../apps/web/src/assistant/NextStep.tsx#L51-L57), [Composer.tsx:166-180](../../../../apps/web/src/assistant/Composer.tsx#L166-L180)). The composer action needs a draft, and running it clears that draft ([AssistantPanel.tsx:214-220](../../../../apps/web/src/assistant/AssistantPanel.tsx#L214-L220)).

I also ran the core operations on I2 as a bar chart with a title, subtitle and one note, importing 15 rows for the same five states over three years.

| Calls | Result |
| --- | --- |
| Import | Refused with “5 categories repeat. Sum them, average them, or show a table.” |
| Import, then line | Same refusal, because the import is validated while the chart is still a bar |
| Table, import, then line | Accepted 15 rows, year on x, income on y, state as series |

The accepted route kept the title and subtitle and removed the note. It is a feasible path with real consequences, which review must show.

## Design

### Modules and boundaries

#### G1 · suggest what the data supports

`nextStepExamples` counts usable distinct values for a possible time field, excluding blank and invalid values. It offers a trend only with at least two. With several series, at least one series must have two times. Otherwise it uses the category comparison. If the current chart already shows that comparison, omit it, as the existing match check does.

| Current rows | Suggestion |
| --- | --- |
| One row | No chart comparison. Keep text suggestions |
| Five states, all 2024 | Compare income by state, unless already shown |
| Several years per state | Trend by year, one line per state |
| Some blank years | Trend from valid years. Review names the gaps |
| U monthly series | Keep the current monthly trend |

Labels use `spec.fields[].label`. When none is saved, format an identifier for display only, so `median_household_income` reads “Median household income.” Do not edit the field.

When a public-data chart has one period, offer “See this over time · needs more years.” Pressing it makes no request. It shows three choices that populate an editable question.

- These same 5 states, listed by name.
- Each year's top 5 states. The states can change each year.
- All available states.

Offer the first option for 2 to 20 named groups. Above 20, the author describes the scope in the composer. The generated question says to keep the current measure and units. Send remains the consent point.

Remember a fixed cohort as structured review state across text revisions. Recheck names and coverage on each new result and at acceptance. A changed scope requires an explicit new choice. A typed request can still change scope. For both typed and generated requests, compare distinct groups, dates, rows, measure name, known units and missing group/time combinations. “5 states now, 50 in this result” appears before the preview. If the author chose the fixed cohort, compare the set of names and block acceptance when they differ, with “Request the same states again” and “Edit request.”

The app can compare field names and metadata. It cannot always prove whether values are nominal or inflation-adjusted. A changed measure name or unit is highlighted. Missing unit metadata says “Units not reported.” Asking the model not to change measures is a behavior improvement.

#### G2 · one plan for review and commit

Add pure `packages/core/src/opendata/import-plan.ts`. It accepts a project, the import call and operation context, and returns options with calls, result project, all notices and compatibility.

Evaluate these options in order using `applyOperation` one call at a time.

1. Direct import into the current chart.
2. If direct import fails or the author requested a trend the current chart cannot show, try table → import → line with explicit x, y and series assignments. Require a usable time field, a separate numeric measure, a grouping field and at least two distinct periods within a series. A numeric year used for time cannot double as the measure. Flag gaps, duplicate pairs and single-point groups. Never manufacture continuity by joining unrelated states.
3. Table → import.

Do not infer a line when several measures or groupings fit equally well. The author chooses columns first. Do not suggest summing or averaging a median. For other measures, aggregation is only a possible new data question, not an automatic conversion.

Collect every step's notice and diff the title, notes, labels, colors, axes and size layouts between the original and result. This is necessary because the batch result keeps only one notice. Each option shows “Keeps” and “Changes.” The verified example must say “Removes the note ‘Highest’.”

The web session runs the plan after a proposal arrives and stores calls, not a mutable candidate project. Review draws the plan's result with the existing static chart rendering used for suggested charts. Use the following checks when the author accepts.

1. Require the same current project, allowing the existing attached-map exception.
2. Require edit access and an unused proposal.
3. Recompute locally. If the calls, cohort, preview or losses changed, require fresh review. Require explicit approval of removals, including the note. For a `SocialLossError`, list the affected sizes and adjustments. Use [the existing confirmed-loss path](../../../../apps/web/src/editor/commands/run-operation.ts#L370-L395) to prepend exactly the approved resets to the same batch. Cancel leaves the chart alone.
4. Commit a direct import with [applyOperationResult](../../../../apps/web/src/editor/commands/run-operation.ts#L160-L184) to retain the map replacement notice. Commit conversions with [applyBatchResult](../../../../apps/web/src/editor/commands/run-operation.ts#L419-L431) and label “Use OpenData data.” Include applicable map notices in review and confirmed batches too. Both paths use the editor's existing commit function. Hand off to 39.3 only after success.

Generated ids and timestamps can differ from the dry run, so equality is over the calls and visible result. A map plan uses the already attached boundaries. If a set is missing, use the existing boundary-loading path before the check.

Place the plan status beside its action.

| Compatibility | Primary action |
| --- | --- |
| Direct | Use this data |
| Line conversion | Review as line chart, then Use data and change chart |
| Table only | Review as table, then Use data as table |
| None | Edit request. Use this data is disabled |

“Return to current chart” hides the review through 39.3. A compatibility refusal has no Retry. Retry stays for provider and network failures. Changing the chart enables a free local “Check again.” Only an explicit `truncated === false` warrants “All query rows received.” Show “Partial result” for true and “Completeness unknown” when absent. Keep all three independent of chart fit.

#### G3 · name the action and keep its brief

- Next step says “Explore chart ideas” and uses the fixed request.
- The composer action says “Suggest from this request” and uses the typed text.
- Send asks about or edits the open chart. Remove the implicit switch to suggestions when text equals [a chart shortcut](../../../../apps/web/src/assistant/AssistantPanel.tsx#L194-L196) in [the submit handler](../../../../apps/web/src/assistant/AssistantPanel.tsx#L243). If a shortcut selects suggestion mode, show that choice. Enter, the primary button's accessible name and the disclosure must all use that same mode.

The composer action remains disabled for an empty draft and its description says why. Next step stays available, so the controls no longer appear to disagree.

Candidates already retain `request` while a run is active ([session-candidates.ts:153](../../../../apps/web/src/assistant/session-candidates.ts#L153)). Show it above the cards as “Suggestions for,” with Edit request. On success, candidate selection, Stop or failure, that action restores the exact text. Exploring ideas leaves a typed draft untouched. If the composer has another draft, ask whether to replace it. Clear suggestions keeps the last brief until the author clears it, sends another request or leaves the chart. Do not add the brief to the ordinary transcript.

Keep completed cards usable during a run. `suggestCharts` already exits when no reply target is available ([session-candidates.ts:129-130](../../../../apps/web/src/assistant/session-candidates.ts#L129-L130)). Disable both start actions as well, so a double press has visible feedback. New cards append without moving focus and announce “2 chart suggestions ready.” When Stop is removed, return focus to Edit request. Report the latest run's tokens with its cards. Do not set a usage threshold from the QA example.

The year requested in the brief comes from the source facts in 39.5. A verified period does not guarantee the model includes it. Do not label a candidate “matches your request.”

### Project format and operations

No format change or new operation. The import plan uses `chartType.choose` and `data.importOpenData`. Both already belong to the operation registry. A direct or converted import is one undo step. A refusal and a dry run add none.

### Engine work

None. OpenChart 10.0.2 and the current validators already accept the tested line result.

### Interface

Place the compatibility message and actions together above the preview, with the row table below. When acceptance finds a newly refused plan, focus its heading and announce the reason. Do not focus a card as it arrives.

### Errors

Malformed model input uses its existing refusal. A failed dry run is a compatibility result, not a provider failure. An unexpected exception follows `applyOperation`'s fixed message and log. Viewer, stale and already-used proposals cannot commit.

### Privacy

The plan runs locally and makes no request. A fixed cohort puts selected category names into the author's visible question. Pressing Send sends them to the model and possibly OpenData. Offer it only for an accepted public source, with the 39.2 disclosure.

## Testing

- Node, `next-step-examples.test.ts` · U, one row, five equal years, two years, blank years, one year per series and saved labels.
- Core, new `packages/core/src/opendata/import-plan.test.ts` · direct, line, table and impossible plans. Assert full final data, mappings, title, note loss, formatting changes and every notice. Assert the original project is unchanged.
- Browser, `find-data-session-plan.browser.test.tsx` · I2 with two years for each state. Dry run, conversion, acceptance, one Undo and one Redo. Repeat with I3 and three years per state, the “Highest” note and a size adjustment. Assert exact restored content after Undo and no additional provider or OpenData requests during refusal, recheck, cancellation or acceptance. Include fixed-cohort drift, a working direct import into a table and unknown completeness.
- Same file · failed plan leaves chart and history untouched. A stale approval and double press commit nothing extra. Provider failure still has Retry.
- Browser, `one-composer.browser.test.tsx` · separate names and enabled states, exact brief after success, Stop and failure, no extra request after double press, and stable focus as cards arrive. Update the case at [one-composer.browser.test.tsx:118](../../../../apps/web/src/assistant/one-composer.browser.test.tsx#L118).
- Manual provider pass · trend wording and cohort choice. Scripted replies cannot establish how often a real model follows them.

## Phases

1. G2 · compute compatibility before acceptance and commit the reviewed calls. Touches `core/opendata`, the find-data session and plan card.
2. G1 · use distinct times and add the cohort choices.
3. G3 · distinguish the actions and restore their briefs.

G2 can be built alone, but ship its conversion path after 39.3 has a safe receipt and the crossed D and G journeys pass.

## Alternatives considered

A combined import-and-chart operation could avoid the temporary table and might keep more notes. It adds another mutation contract for behavior the current batch already handles. Reconsider it if consequence checks show common losses that notices cannot justify.

Skipping validation between batch calls would weaken an invariant for every caller.

## Risks

The table conversion can lose chart-specific edits beyond the note tested here. The full consequence diff must cover those before the option ships. Dry-running up to 10,000 imported rows can take noticeable time. Run it once per proposal and project identity.

## Open decisions

1. Default cohort for “See this over time” · Proposed default is these same groups, preselected but not sent.
2. Offer another chart type after a compatible import only when needed for the stated request. Keep general exploration in chart suggestions.
