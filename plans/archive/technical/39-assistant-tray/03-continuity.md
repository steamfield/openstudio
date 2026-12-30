# RFC 39.3 · Keep the author's request through data review

> **Status** · DRAFT
>
> **Product plan** · [39.3 Keep the author's request through data review](../../39-assistant-tray/03-continuity.md), cases D1, D2, D3
>
> **Design boards** · No board yet. The interface is proposed.
>
> **Depends on** · the import plan in [39.4](04-suggestions.md), source facts in [39.5](05-evidence.md), permission resolution in [39.2](02-sharing.md)
>
> **Written against** · main at 01d3d9c1, OpenChart 10.0.2

## Summary

Keep the author's own words separate from the data question, keep the visible conversation across an import, and let Back hide a review without discarding it. After acceptance the remaining request is an editable draft. It never sends itself.

## Current state

The following behavior is visible in the current code.

- `revise_opendata` returns only a model-written `question` ([loop.ts:197-207](../../../../packages/assistant/src/loop.ts#L197-L207)). The loop ends the reply with that value ([loop.ts:474-481](../../../../packages/assistant/src/loop.ts#L474-L481)), although `send` still has the author's text at that point ([session-reply.ts:276-277](../../../../apps/web/src/assistant/session-reply.ts#L276-L277)). `replyFinished` receives only the question ([session-reply.ts:377-378](../../../../apps/web/src/assistant/session-reply.ts#L377-L378)).
- Acceptance clears transcript and history, opens Data and turns sharing off ([assistant-session.ts:573-586](../../../../apps/web/src/assistant/assistant-session.ts#L573-L586)). The panel also clears its draft when finding data ends ([AssistantPanel.tsx:139-148](../../../../apps/web/src/assistant/AssistantPanel.tsx#L139-L148)).
- The import updates the source credit and origin, leaving other chart text as it was ([import-open-data.ts:61-65](../../../../packages/core/src/operations/import-open-data.ts#L61-L65)).
- Back to chat calls `cancelDataRevision` ([FindDataPanel.tsx:172](../../../../apps/web/src/assistant/FindDataPanel.tsx#L172)), which aborts and removes the proposal ([session-find-data.ts:39-45](../../../../apps/web/src/assistant/session-find-data.ts#L39-L45)).
- A revision belongs to one project object, except for an attached map copy ([session-find-data.ts:46-51](../../../../apps/web/src/assistant/session-find-data.ts#L46-L51)). A changed chart discards it without an explanation ([session-find-data.ts:320-321](../../../../apps/web/src/assistant/session-find-data.ts#L320-L321)).

## Design

### Modules and boundaries

`session-find-data.ts` remains the owner of a proposal. Add a small `import-handoff.ts` beside it for the retained request and receipt. It imports core types and assistant copy only.

#### D1 · retain the author's brief

`FindDataRequest` gains an optional `brief`, an ordered list of messages the author sent. Start it with the original request. Add each follow-up to the review as sent. A model rewrite never enters this list. Editing the first question before Send replaces it, because it was not sent before.

Review shows “Your request” with this text, separate from the plan's description of the rows. Include the originating edit message passed through `replyFinished`, even when the data tool rewrites it. Capture a referenced earlier instruction explicitly. For I2 → I3, “yes” alone loses the accepted title. Offer the previous request and the proposed heading beside the review so the author can confirm the exact wording without retyping it. Carry the confirmed text into Still to do. Do not silently replay the entire prior response. After import, prefill the composer with the first message and later instructions in order. Offer Send, Edit, Clear and Choose a chart type. For a request that was only about rows, Clear or choosing a type is enough. The app does not claim it can separate data and visual instructions inside a sentence.

The continuation runs an ordinary edit reply. The host supplies the accepted row and column counts and confirms the replacement is complete. Send it in `edit` mode, so `revise_opendata` is not in its tool list. That prevents a second data request. Which visual edits the model then makes remains model-dependent. If the author edits the draft to ask for new data, provide a separate “Change data” action that returns to normal `opendata-edit` mode.

Nothing runs until Send. The review button says “Use this data,” and nearby text says that chart changes come next.

#### D2 · replace rows and keep the conversation

Before acceptance, group consequences under Rows, Chart edits, Check these labels, and Still to do. The import plan from 39.4 supplies row counts, conversion notes and lost edits. Source evidence from 39.5 supplies old and proposed periods. The retained brief supplies Still to do.

Flag an existing title, subtitle, note, description or alt text when it contains the old verified period and the new period differs. For example, “Title still says 2019 to 2021. New rows cover January 2019 through December 2022.” This is a text match against known periods and will not find every stale claim. Do not rewrite manual text. The author can use it in the continuation or edit the field.

Accept in the following order.

1. Check that the review is current and the tab can edit.
2. Commit the exact reviewed option once through the direct or batch path defined in 39.4.
3. Keep the transcript and mark the boundary with “Data changed: 36 rows to 48 rows.”
4. Clear `nativeMessages`. Their old context can include private rows.
5. Resolve sharing for the new source through 39.2.
6. Show the receipt and prefill the remaining request.

`imported` clears the editor's `assistant` record ([state.ts:531-536](../../../../apps/web/src/editor/state/state.ts#L531-L536)). Change this flow to dispatch a new `proposalAccepted` action that applies the same per-chart reset and clears the find request while leaving the assistant record alone. File and manual imports keep using `imported`. Review its choices in `per-chart.test.ts`.

The first later request includes the current chart context and the draft. It does not replay old native tool messages. Use only the visible, author-approved continuation for earlier instructions, with its accepted period and pending headline identified separately from the current task. Keep that context available for “apply the exact title I requested” until resolved or discarded. Preview it through 39.2. Never silently replay unrelated author messages. A new provider or changed policy requires a fresh eligibility check. Do not add earlier assistant replies, row blocks or tool results, because replies can quote private values. The author can still read those replies, but the model may not be able to refer to them.

Keep the unfinished continuation after reload with optional `continuation` data in the member's assistant record. Include the brief, accepted source digest and row counts. The transcript already stores these author words in the same private record. Parser limits are 20 messages and 20,000 characters. Persist only submitted or explicitly confirmed words here. Unsent edits stay in the tab draft under 39.6. Remove it on explicit Clear or successful completion of the requested work. A refusal, partial reply, stop or unrelated question leaves the outstanding request available. Bound the list before saving. If retaining the full exchange exceeds the limit, show what will be retained and allow editing it. Do not truncate a headline silently.

Check the continuation against the current chart on every transition.

| Event | Continuation |
| --- | --- |
| Attached copy of the same map | Stays |
| Undo import, or another source replacement | Withdraw it and explain that its data is no longer current |
| Redo to the accepted source | Offer it again in this session if it was not sent or cleared |
| Other chart edit | Keep the text, show “The chart changed since this request” and require Send as usual |
| Reopen with matching source digest | Restore as a draft and say it may include work already done |
| Reopen without a match | Drop the draft. Keep the transcript |

#### D3 · hide, review and discard separately

`FindDataView` gains `visibility: 'open' | 'hidden'` and a review state. Back to chat changes visibility only. A “Review result” row in chat shows the title, counts and state. Opening it reads the same in-memory proposal and does not call OpenData or a model. Closing the tray leaves both values alone.

Discard is a separate action. If a search is running, Back leaves it running with a visible status. Stop ends it and keeps any earlier finished proposal.

| State | Result |
| --- | --- |
| Current | Can be reviewed and accepted |
| Refused by the chart | Keeps the reason and fixes from 39.4 |
| Stale because the chart or source changed | Read-only preview with a reason and “Check again” |
| Viewer or lost lock | Read-only. Acceptance returns only if ownership and chart still match |
| Another member, chart or library | Removed from memory |
| Policy or provider changed | Read-only until the new policy and destination have been checked. Drop the preview if access was revoked |
| Accepted | Receipt. A second press cannot apply it |

“Check again” runs the local import plan against the current chart. It does not query OpenData. If the current source no longer matches the revision's base, ask for a new data request.

Update [replyTarget](../../../../apps/web/src/assistant/assistant-session.ts#L515-L530) and [panel routing](../../../../apps/web/src/assistant/AssistantPanel.tsx#L186-L195) together. A hidden, settled review no longer blocks ordinary chat or routes its draft to reviseProposal. Keep its separate review draft. A second data request asks whether to discard the pending result before starting. Store a bounded, human-readable failure summary with the review and pass the reason and available remedies to chat without preview rows. Replace the unfinished “I’ll check” message with a result, refusal or discard status.

Ordinary chat remains blocked during a running search because one session has one active reply. When a finished review is hidden, chat may run. An edit made there makes the review stale. A late result checks finding epoch, chart, member, policy, provider, source and submitted request version before it can update the hidden review. Label unfinished draft edits separately. Require the author to use the reviewed request or submit the new wording before acceptance.

Proposal rows remain in memory because they may be large or private. A normal in-app close keeps them while the chart session exists. On an in-app chart exit, say “This result is not saved. Leaving will discard it,” with Stay and Leave. For browser reload, use the browser's standard unsaved warning only when a finished unaccepted result exists. A crash can still lose it. On reopening, show the saved question if there is one, never a broken Review result link.

### Project format and operations

No portable project fields or operations change. The import is one undo step labeled “Use OpenData data.” A title from the continuation is the next reply and therefore a second undo step. Undo restores rows and chart settings but does not restore or rewrite conversation history.

### Engine work

None.

### Interface

After acceptance, focus the receipt heading, then the composer in normal order. Announce “Data replaced. Your remaining request is ready to edit.” Reopening a review returns focus to its heading. Back focuses the Review result row.

### Errors

A failed acceptance preserves the project, history and proposal. Add its reason and next action to the existing review and status in chat. If the project saves but the assistant record does not, the existing save notice owns that failure and the live draft stays available. If the record parser refuses a continuation, drop that optional field and keep a valid transcript. Log only the error class.

### Privacy

The brief, continuation and visible messages belong to one member. They are absent from project files, chart copies, embeds and public links. A full server backup still contains member records as it does today, and restoring it returns each record to its own member. Credentials, SQL result previews and native tool messages are never saved.

## Testing

- Browser, `find-data-import-handoff.browser.test.tsx` · I2 with its full visual brief. Assert editable text, no model call after acceptance, one edit after Send, and no revision tool in that request.
- Same file · U extended to 48 rows. Assert the complete source, preserved note, stale title warning, exact undo labels, Undo, Redo, reopening and the next request without old row blocks. Repeat with I2 → I3 using “yes” after a proposed title, no repeated wording, a partial refusal and an unrelated follow-up. Update the existing deferred-edits case at [find-data-import-handoff.browser.test.tsx:482](../../../../apps/web/src/assistant/find-data-import-handoff.browser.test.tsx#L482).
- Browser, `find-data-session-plan.browser.test.tsx` · Back, close, reopen, failed acceptance, repeated approval and an intervening edit. Compare request counts before and after.
- Browser, `find-data-session-ownership.browser.test.tsx` · viewer, changed member, changed policy and a late answer.
- Playwright · standard warning before an actual reload and continuation restore afterward. The boundary is a second page load.

## Phases

1. D3 · Back and Review result use one retained proposal. Touches the find-data session and panel.
2. D1 · carry the author's brief into an editable post-import draft.
3. D2 · keep conversation, add the receipt and persist the continuation. Ship after the shared U and I2 journeys pass with 39.4 and 39.5.

## Alternatives considered

Sending visual work on acceptance would combine approval of rows with approval of unseen edits. Saving full previews would put potentially private result rows into the assistant record. Asking the model to split the brief would again replace the author's words.

## Risks

Resending the whole brief may ask the edit reply to repeat work already done. The host context and missing data tool limit that to chart edits. Leaving earlier replies out protects private values but means “do what you suggested earlier” may need a clearer request.

## Open decisions

1. How long should a hidden finished review last? Keep it until discard, chart exit or page reload.
2. Should a restored continuation be prefilled or offered as a button when the composer already has text? Offer “Use previous request.” Never overwrite the current draft.
