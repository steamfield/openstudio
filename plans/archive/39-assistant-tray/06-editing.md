# 39.6 · Make chat and the editor agree

[Cases and setup](README.md) · [Technical RFC](../technical/39-assistant-tray/06-editing.md) · Daily editing friction

## A1 · The inspector knows which column I mean

**Replay.** On I3 ask for a plain table with State, Year and Income, keeping all five rows. Click the assistant's Move the Year column to position 2 entry. Confirm Year is selected in Refine. Ask “Rename just the column I currently have selected to ‘Survey year’. Keep the underlying field name unchanged.” Then say “Yes.”

**Observed.** The change link focused the right inspector. Chat said it could not see the selection and asked for confirmation. Yes worked. In contrast, manually changing the bar highlight from Massachusetts to Maryland and asking what changed correctly identified Maryland.

**Expected.** Surface an unambiguous target beside the request, allow removing it and use it for “this column”. Change only the display heading. Verify selection on keyboard, pointer and change-link paths. If a target disappears or becomes ambiguous while composing or running, clarify instead of guessing. Preserve the underlying field and recipe.

**Investigate.** Compare [selectedPart with tableColumn](../../../apps/web/src/editor/state/state.ts#L196) in the editor. They are separate fields. Follow [change reveal](../../../apps/web/src/assistant/useRevealChanges.ts), [panel](../../../apps/web/src/assistant/AssistantPanel.tsx), [composer](../../../apps/web/src/assistant/Composer.tsx) and [chart request](../../../apps/web/src/assistant/chart-request.ts). Do not send cell contents as selection metadata.

## A2 · “Only this bar” changes every other bar

**Replay.** On R ask “Make just South orange. Leave everything else unchanged.” Repeat on the income bar chart with “Make the top state stand out. Do not change the other colors. Keep dollar labels.” Compare the marks before and after.

**Observed.** The assistant used highlighting, which dims other marks. It explained the compromise after applying it. On income it first described colors as unchanged, then acknowledged the dimming.

**Expected.** If exact recoloring is supported, use it and preserve untouched marks, labels and legend. Otherwise offer the highlight alternative and explain the effect before changing anything. A refusal or canceled choice should consume no undo entry. Explicit highlight requests should still work directly.

**Investigate.** Compare [highlight and per-category color operations](../../../packages/core/src/operations/refine-color-spec.ts) with the actual mounted rendering. Verify the installed engine capability independently of the model's description. Check light and dark mode. Separate an unsupported request from a successful approximation.

## A3 · The conversation still reports an undone change as done

**Replay.** On the income table enable reader search. Ask to hide it, change the title and edit the footer. Use the response's Undo. Check search, title, footer, transcript and Redo. Redo from the editor. Separately start a grouped bar conversion on R and Stop after the intermediate table and stacking operations. Undo once. Also make a manual edit after a settled reply.

**Observed.** The real settings reverted correctly as a group. The transcript still said “Search: hidden.” Undo disappeared without a visible reversal marker. Editor Redo on the highlight restored color but the response's Undo did not return. The stopped message still talked about undoing changes already undone. Chat could read the current state if asked. A manual change correctly retired the previous reply's Undo.

**Expected.** Preserve the historical answer and label its current status. Distinguish undone, redone, partial, stopped and superseded. Only show an actionable Undo when it targets that reply safely. Keep valid change links useful and explain stale targets. After reopening without history, avoid implying a stored edit remains undoable. Verify a manual edit during streaming separately. QA lost browser control during that experiment, so a race is unconfirmed.

**Investigate.** Trace [undoTarget and reply state](../../../apps/web/src/assistant/session-reply.ts), [Conversation](../../../apps/web/src/assistant/Conversation.tsx), [change rows](../../../apps/web/src/assistant/ReplyChanges.tsx) and [operation history](../../../apps/web/src/editor/commands/run-operation.ts). Verify both editor and tray undo paths, intervening edits and failed batches.

## A4 · A draft survives everything except switching documents

**Replay.** Type a multiline question with Shift+Enter. Switch Data → Visualize → Publish, move the panel, then close and reopen it. Leave through the library, open another chart and return. Compare the transcript, composer and displayed usage.

**Observed.** The first transitions retained the text. Leaving the chart lost the draft without warning. The other chart correctly saw none of it. On return the sent conversation survived. The usage counter had restarted despite the visible older messages.

**Expected.** Restore unsent text locally for the same member and chart within the tab. Never submit it on restore. Keep suggestion briefs and review questions distinct. Clear on explicit discard, sign-out or account change. Label whether usage is for this session or the retained conversation. Avoid silently overwriting a draft with a shortcut.

**Investigate.** Follow draft ownership in [AssistantPanel](../../../apps/web/src/assistant/AssistantPanel.tsx), [session usage](../../../apps/web/src/assistant/session-usage.ts) and [per-chart reset](../../../apps/web/src/editor/state/per-chart.ts). Keep drafts out of shared projects, exports and other charts. Check unavailable storage and navigation during a reply.

## A5 · Progress fragments become confusing final copy

**Replay.** Submit R's multipart chart request. Read the completed reply, then try a highlight and a table heading change. Compare activity, final prose and the change list.

**Observed.** Progress and final prose ran together as “first.Now” and “first.Done.” Replies exposed names such as `colors_setHighlight`, `tableColumn_setHeading` and `revise_opendata`. A simple edit could produce an explanation, tool notation and an almost identical list of changes.

**Expected.** Keep understandable progress while waiting. Separate rounds without inserting spaces inside streamed words. Summarize the outcome and remaining work in editor language. Keep precise change links and put technical diagnostics in Details. Check keyboard and screen-reader announcements as activity settles.

**Investigate.** Follow [loop events](../../../packages/assistant/src/loop.ts), [ReplyActivity](../../../apps/web/src/assistant/ReplyActivity.tsx), [ReplyText](../../../apps/web/src/assistant/ReplyText.tsx) and [Conversation](../../../apps/web/src/assistant/Conversation.tsx). Distinguish model-generated jargon from boundaries the UI lost.

## A6 · Generated alt-text preview trails the chart

**Replay.** With Annotate open on extended U and Alt text empty, ask for the corrected title “US unemployment, 2019–2022”. Compare the accessible chart name with the Alt text placeholder before and after reload.

**Observed.** The chart name updated immediately. The placeholder still used the previous 2021 title until reload. Stale exported alt text was not observed.

**Expected.** Keep the fallback preview and reader-facing description consistent on assistant and manual edits, Undo and Redo. Preserve authored alt text. Verify the actual exported fallback before making any claim about reader impact.

**Investigate.** Compare [the generated placeholder in TextSection](../../../apps/web/src/steps/visualize/annotate/TextSection.tsx#L124) with [Preview](../../../apps/web/src/editor/canvas/Preview.tsx) and the mounted description update. Check timing, subscriptions and stale references before changing the renderer.
