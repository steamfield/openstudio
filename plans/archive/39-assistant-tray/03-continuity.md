# 39.3 · Keep the author's request through data review

[Cases and setup](README.md) · [Technical RFC](../technical/39-assistant-tray/03-continuity.md) · High priority

## D1 · A request for data and a chart becomes just a table of rows

**Replay.** Use the complete I2 question, including chart type, descending order and dollar labels. Review the proposal and choose Use this data. Inspect the conversation, composer and available next steps.

**Observed.** The query correctly returned five rows. The next screen asked me to suggest charts or choose a type. Getting horizontal bars with dollars required repeating the visual brief. The setup card did say chart selection comes later, but it offered no way to carry the author's words there.

**Expected.** Clearly separate review of rows and creation of a chart. Show what the assistant retained, prefill the pending visual request and offer to run or edit it. A simple data-only request should still allow choosing a chart. No surprise model call or implied acceptance of later edits. If the author revises the question, keep the latest intentional instructions.

**Investigate.** Follow [the find-data controller](../../../apps/web/src/assistant/session-find-data.ts), [import handoff](../../../apps/web/src/assistant/assistant-session.ts), [Next step](../../../apps/web/src/assistant/NextStep.tsx) and [suggestions](../../../apps/web/src/assistant/session-candidates.ts). Confirm the original brief survives a rewrite into a query question.

## D2 · The new data is right and the headline is wrong

**Replay.** From U with percent ticks, note and rows enabled, ask “Extend this same monthly series through December 2022 and change the title to ‘US unemployment, 2019–2022’. Keep my annotation.” Check the 48-row plan. Accept. Inspect the preview and ask “Now apply the exact title I requested in my last message.” Try Undo, Redo and reopening. Separately ask for the title alone.

**Observed.** Review showed the data question. Accept took me to Data with an empty transcript and sharing off. The preview kept the source, note and suffix but described “Unemployment Rate, 2019 to 2021 from 2019 to 2022 (48 data points)”. Chat said it had no previous title request. Repeating the headline worked. Undo and Redo brought back 36 and 48 months, respectively, without restoring chat. I2 → I3 also lost the promised title when the assistant itself proposed adding the year column.

**Expected.** Before acceptance, distinguish the rows being replaced, edits that will survive, possible stale labels and work still pending. After acceptance show a receipt and an immediately actionable remaining title request. Retain access to prior conversation and distinguish old data from current evidence. Restore useful context in follow-ups and after reopening without resending old private rows. Warn about stale time ranges even when the user asked only for new data. Preserve manual copy unless an edit is authorized. Keep a clear way back to the chart and a reversible replacement. Undo or a new edit must invalidate any now-obsolete continuation.

**Investigate.** Start at [revisionRequest and proposalCall](../../../apps/web/src/assistant/open-data-revision.ts), [the assistant loop](../../../packages/assistant/src/loop.ts) and [proposalImported](../../../apps/web/src/assistant/assistant-session.ts). Check the explicit conversation reset, provider history, consent reset, editor navigation and record persistence. Verify with [handoff tests](../../../apps/web/src/assistant/find-data-import-handoff.browser.test.tsx). Preserve the single writer and never store raw tool traffic in the project.

## D3 · Back to chat throws away a finished review

**Replay.** On I2 ask to include the year column and keep the same five states. Wait for the correct five-row, three-column preview. Use Back to chat before accepting. Close and reopen the tray. Ask “Show me that result again so I can approve it.” Repeat after [the incompatible result](04-suggestions.md).

**Observed.** Chat ended with “I’ll check OpenData for a revised table.” There was no way back to the completed preview. Asking for it repeated dataset reads and queries. After a refusal, chat lacked the reason too. Its advice began with loading the very result the editor had blocked.

**Expected.** Back to chat retains a clearly labeled Review result action while safe. Reopening it should not repeat provider work. Discard is explicit. Preserve the failure and its actionable remedy. Make a stale proposal read-only or invalidate it with an explanation if the chart, source, member, lock, policy or relevant draft changes. A late answer cannot replace a different draft. If review cannot survive a reload, say so before loss. Never persist credentials or full private previews as a convenience.

**Investigate.** Compare [Back to chat](../../../apps/web/src/assistant/FindDataPanel.tsx) with cancelRevision, revisionCurrent and acceptance in [session-find-data](../../../apps/web/src/assistant/session-find-data.ts). Separate panel visibility from discarding work. Verify using request counts and chart history, including repeated approval clicks and navigation while a proposal is running.
