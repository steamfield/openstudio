# RFC 39.6 · Make chat and the editor agree

> **Status** · DRAFT
>
> **Product plan** · [39.6 Make chat and the editor agree](../../39-assistant-tray/06-editing.md), cases A1, A2, A3, A4, A5, A6
>
> **Design boards** · No board yet. The interface is proposed.
>
> **Depends on** · refused-edit details from [39.5](05-evidence.md). Draft precedence shared with [39.3](03-continuity.md)
>
> **Written against** · main at 01d3d9c1, OpenChart 10.0.2

## Summary

Send one visible target with a request, recolor one single-color bar without repainting the others, and derive reply status from editor history. Keep unsent text in the current tab. Clean up reply boundaries and reproduce the alt-text problem before changing its rendering.

## Current state

The following behavior is visible in the current code.

- The request uses only `selectedPart` ([AssistantPanel.tsx:239](../../../../apps/web/src/assistant/AssistantPanel.tsx#L239)). Table selection is a separate field ([state.ts:196](../../../../apps/web/src/editor/state/state.ts#L196)), and a changed table column sets it ([state.ts:544-549](../../../../apps/web/src/editor/state/state.ts#L544-L549)). The composer names a selected part but has no way to remove it ([Composer.tsx:123-128](../../../../apps/web/src/assistant/Composer.tsx#L123-L128)).
- `colors.setSeriesColor` first adds category colors to a single-color chart ([refine-colors.ts:82-84](../../../../packages/core/src/operations/refine-colors.ts#L82-L84)), and `withCategoryColor` creates a nominal color field ([refine-color-spec.ts:17-20](../../../../packages/core/src/operations/refine-color-spec.ts#L17-L20)). Running it on I2 changed one requested bar and all four others.
- The reply stores an in-memory undo target ([session-reply.ts:133-138](../../../../apps/web/src/assistant/session-reply.ts#L133-L138)). Its own Undo clears that target ([session-reply.ts:396-398](../../../../apps/web/src/assistant/session-reply.ts#L396-L398)). Conversation offers Undo only on the latest settled reply ([Conversation.tsx:216-217](../../../../apps/web/src/assistant/Conversation.tsx#L216-L217)).
- Ordinary and review drafts are component state ([AssistantPanel.tsx:93-96](../../../../apps/web/src/assistant/AssistantPanel.tsx#L93-L96)). Usage is session state but is named “Conversation usage” ([AssistantPanel.tsx:305](../../../../apps/web/src/assistant/AssistantPanel.tsx#L305)).
- Every streamed delta is appended directly ([transcript.ts:89-90](../../../../packages/core/src/assistant/transcript.ts#L89-L90)). Each model round already calls `onTurnStart` ([loop.ts:446](../../../../packages/assistant/src/loop.ts#L446)).
- The empty alt field calculates its placeholder during render ([TextSection.tsx:124](../../../../apps/web/src/steps/visualize/annotate/TextSection.tsx#L124)). Embeds calculate their fallback again from the final spec ([embed-document.ts:222-224](../../../../packages/core/src/embed-document.ts#L222-L224)). Source reading did not explain A6, and it does not show that exported text was stale.

## Design

### Modules and boundaries

#### A1 · one visible target

Add a selector for `RequestTarget` that returns a chart reference plus its current label. A selected chart part gives that part. In a table, `tableColumn` gives the existing [column ChartRef](../../../../packages/core/src/chart-ref.ts#L20). Encode it with `formatRef` and read it through [optionalChartRef](../../../../apps/web/src/shared/optional-chart-ref.ts). If both exist, use the one selected most recently. The simplest state rule is that selecting either clears the other as a chat target. It does not have to close its inspector.

Show “Selected: Year” with a named remove button. Removing it affects the draft, not the inspector selection. A new explicit selection adds it again. Pointer, keyboard and change-link paths already converge on editor actions, so derive the target there and avoid DOM focus.

Capture the target on Send. Store its display label in the transcript as today and send the reference through `SendContext`. The context may include field name and heading. Do not attach cell contents or withheld fields. When the field is ineligible, explain it locally and ask for a different target.

The host resolves the target against the current project before sending and before applying a target-specific call. If it vanished or changed meaning, stop before the edit and say “That column is no longer in the table. Select it again.” A display-heading edit with a selected table column accepts only `tableColumn.setHeading` for that field. Source-field and recipe renames are not in its allowed call. General requests without “this” may use the wider tool set. Interpreting that phrase remains model-dependent, so show the target before Send.

`state.ts` stays the owner. Existing undo code already rechecks both selections. Any new chat-target key must be listed in `perChartReset`, and an outside chart change must recheck it.

#### A2 · exact recolor and highlight are different

The compile check compared three encodings against OpenChart 10.0.2.

| Input | Untouched bars |
| --- | --- |
| Current `setSeriesColor` on one-color bars | Change to palette colors |
| Every current color written into a range | Preserve light colors, but use those light colors in dark mode |
| Condition with a color for one category and no default | Preserve theme colors in light and dark |

The condition is an OpenChart `ConditionalValueDef` whose predicate names the category. The current project validator accepted it through `document.replaceSpec`. This check compared compiled mark fills. The mounted chart, legend, image export and embed still need the tests below.

Only when `preserveOthers` is true, have `colors.setSeriesColor` on a one-color bar or column write or update a condition for the named category. Keep existing behavior for omitted flags in the inspector, assistant and MCP. Repeated edits update that category's condition and keep the others. Resetting its color removes the condition. Keep sort, mark settings, labels and the absent legend unchanged. Update Refine to read this condition. Several color readers now treat a conditional color as a single color ([color-controls.ts:53](../../../../packages/core/src/refine/color-controls.ts#L53)).

Define how other operations handle the condition.

- Set single color clears conditions.
- Choose palette or color field replaces them and reports it.
- Highlight builds on a field color and currently drops a condition. Convert existing exact colors before highlighting, or refuse with an explanation. Do not silently lose them.
- A chart type change follows the existing carry-over notice when it cannot retain the condition.

For charts already colored by category, `withSeriesColor` freezes the current mapping ([series-style.ts:40-64](../../../../packages/core/src/series-style.ts#L40-L64)). In the R check it preserved the other light colors, but changed their dark-theme colors. Do not call that exact in both modes. For this case, offer “Recolor using the current light colors” and disclose the dark-mode change, or offer Highlight. A true exact edit needs an engine color override that leaves the field scale intact.

For an exact request, the host exposes `colors.setSeriesColor` with a `preserveOthers: true` input. The operation checks the chart and refuses an inexact result. The refusal offers “Highlight South and mute other bars” and Cancel. It applies nothing first.

Guard the alternative even if the model chose Highlight immediately. Before committing any assistant highlight or single-category color call, including in a batch, compare the effects on other marks in both themes. If other marks change or preservation cannot be established, pause the proposed change and show the effect with Apply and Cancel. Revalidate on Apply. A direct highlight is allowed for an explicit Highlight action or an unambiguous author instruction such as “Highlight South and mute the others.” An exclusion like “do not change the other colors” takes precedence. Never let a model-supplied flag establish consent. With ambiguous wording, require review. Check both prompts in A2 with a scripted first call to Highlight.

#### A3 · status beside the original answer

Keep reply text and changes as a historical record. Derive status separately from history.

| Status | Meaning and action |
| --- | --- |
| Applied | Reply's final project is current. Show Undo only on its exact current step |
| Undone | Its step is in future history. Show Redo only when it is next |
| Redone | Same step was restored. Show “Redone” and Undo |
| Partially applied | Reply ended early with changes. Show Undo when safe |
| Stopped | Stop ended it. Say whether any changes were applied |
| Superseded | A later edit follows it. No Undo in the reply |
| Not verifiable | Reopened without history. Show only the saved answer and ending |

Associate reply ids with history groups and before/after identities while those steps exist. Use weak references or metadata on the existing history entries. Never keep extra project snapshots alive. After history eviction or a discarded redo branch, retire the action and keep the last known reversal marker. Match exact project identities and adjacent history positions. A repeated label proves nothing. Attached map copies use the existing equality rule. For a split group after an external edit, report “A later or concurrent edit prevents a safe whole-reply Undo” rather than undoing only part of it.

Both editor Undo and response Undo dispatch the same `undone` or `redone` action. Update status from resulting history. Preserve early termination independently of reversal, for example “Stopped after 2 edits · Undone.” Give the next request the current status of referenced edits without resending old row values. Do not persist an “undoable” flag. Preserve the existing early-ending note behavior sent to the model.

The stopped sentence comes from final outcome. With changes it says “Stopped. 2 changes were applied.” With none it says “Stopped. Nothing changed.” Action text is added only while its undo target is valid. Existing change links stay. Check their target on press and explain when it was removed or replaced.

The possible race during a streamed manual edit is unconfirmed. Add a held-stream browser test before changing its concurrency code. If it exposes a product bug, fix the owner and update this RFC.

#### A4 · a draft for this tab

Add `assistant-draft.ts` with a version, library, session owner, chart id and separate `ordinary`, `suggestion` and `sizeReview` text. Use `sessionStorage` and the ownership rules in [pending-request.ts:59-63](../../../../apps/web/src/opendata/pending-request.ts#L59-L63). This keeps other tabs and signed-in members separate.

Write changes after a short delay and flush on navigation. A read never sends. Remove text after its corresponding Send starts, on Discard, sign-out, member change or chart deletion. Closing the panel or leaving the chart retains it. A failed Send keeps the submitted text in the transcript but does not place it back in the draft without an explicit Edit request.

Restore a current draft first on open. The continuation from 39.3 and a shortcut do not overwrite it. They appear as “Use saved request” or “Use suggestion.” Candidate briefs, size-review questions and data-review drafts use their own keys. Bind each review draft to its review id. Discarding a review removes its draft. Save only author text. Never serialize a proposal, query result, credential or automatic retry into a draft. If storage is refused, the open tab still retains its current text and warns when an in-app chart exit would lose it.

Leaving during a reply already ends its session through `dispose` ([assistant-session.ts:394-410](../../../../apps/web/src/assistant/assistant-session.ts#L394-L410)). Keep any separately typed next draft. The interrupted reply is shown as stopped on return.

Rename the meter “Usage this session.” Reopening starts a new meter without implying that the retained conversation cost nothing. Do not persist it as billing data.

#### A5 · preserve rounds and explain outcomes

When a new model round starts, record a pending boundary if the reply already has visible text. Insert two newlines before that round's first non-empty text delta. Never edit within or between deltas from the same round. A round with only tools adds nothing. Apply the same rule to the host's OpenData text and use the stored plain-text transcript, so old clients read it.

Move the model's exact refused message into Details. Show product labels for host-owned activity and failures. Do not replace tool names inside model prose by regular expression, since code and ordinary words may look similar. Update prompts to use editor language and keep that as a behavior improvement.

When the reply settles, show the answer followed by changes, unapplied edits and one status or recovery line. Avoid another host summary that repeats the list. If the answer is empty and changes exist, say “Changed 2 settings.” The host can guarantee this order and exact change labels. It cannot guarantee that the model's summary is concise or complete.

Keep the existing log as the live region, but announce a new activity stage and the settled outcome once. Do not announce every text delta. Settling must not steal focus from the composer or inspector.

#### A6 · reproduce, then update one source

Start A6 by reproducing the exact U extension in Chrome.

1. Empty alt text and open Annotate.
2. Change the title through the assistant.
3. Read the placeholder, mounted chart name and generated embed alt after each commit.
4. Repeat with a manual edit, Undo and Redo.

Compare the current project title, `generateAltText` for its spec, the DOM placeholder attribute, the visible field while focused and blurred, and the accessible name on the same update. Repeat after reload. If generated text is current but the attribute lags, inspect TextSection subscriptions and render dependencies. If only the mounted name lags, trace the mount update. If generated strings disagree for identical specs, unify the divergent fallback logic. Fix only the demonstrated cause. Do not cache a second value or force a remount.

An authored alt text still wins. The help below an empty field uses the same current fallback. If changing either consumer requires OpenChart work, file it separately with a reproduction.

### Project format and operations

Drafts, target chips and reply statuses do not enter the project. The conditional color is already a valid chart spec, so it needs no format version. Extend `colors.setSeriesColor`'s input parser and tool schema with optional `preserveOthers`. Its undo label stays `Set the South bar color to #ff8800`.

A refused exact recolor adds no undo step. A whole successful assistant reply remains one step, except for the existing external-edit split. All color edits go through `applyOperationResult`.

### Engine work

The compile check suggests one-color bars can be handled in OpenChart 10.0.2. Confirm this in all three render paths before enabling exact recoloring. True exact recoloring for an existing category palette in both themes would need upstream support. Defer that until it is requested independently.

### Interface

The target chip, reply status and unapplied-edit rows use text as well as color. Their buttons have full accessible names. Redo and Undo keep focus on that reply when their controls change.

### Errors

Stale targets, unsupported exact colors and lost edit access are expected refusals shown at the action. Malformed draft storage is removed without logging its contents. A transcript save failure uses the existing save notice.

### Privacy

Selection sends only field metadata. Drafts remain in tab storage for one owner and are not added to charts or copies. Sign-out removes them. Reply status is local and is not analytics.

## Testing

- Browser, `change-target.browser.test.tsx` · Year selected by pointer, keyboard and change link. Remove it, rename only the display heading, then make it disappear.
- Core, `refine-color*.test.ts` · I2 and R conditions. Repeated exact edits, reset, highlight, palette and chart-type changes. Compile light and dark colors and assert the exact undo label. Cover the omitted flag and invalid input in the operation parser and tool schemas.
- Browser and export coverage exercises the same spec through preview, image export and embed. Compare actual fills, legends and dollar labels in both themes. Force Highlight for both A2 prompts and check the untouched chart before approval and after Cancel.
- Browser, a Refine color test · condition is shown correctly by its control and its canceled alternative adds no history.
- Browser, `conversation-changes.browser.test.tsx` · response and editor Undo/Redo, later edits, partial and stopped replies, split groups, stale links and reopening.
- Browser, `assistant-panel-composer.browser.test.tsx` · navigation, two charts, owner change, blocked storage, separate briefs and no request on restore. Playwright covers a true reload.
- Browser, `conversation-transcript.browser.test.tsx` · tool-only rounds, Unicode split between deltas, round breaks, empty answers and settled announcements.
- Browser, `TextSection.browser.test.tsx` · the A6 sequence, authored text, Undo and Redo. Check the same fallback in the core embed test.
- Manual provider pass · “this column,” “only this bar,” concise replies and jargon.

## Phases

1. A1 and A3 · a visible target and accurate status. Touches editor state, assistant panel and reply session.
2. A2 · exact one-bar recolor. Touches core color operations and Refine.
3. A4 and A5 · private tab drafts and clearer replies.
4. A6 · reproduce first. Ship a fix only for the demonstrated owner.

## Alternatives considered

Treating highlight as recolor breaks the author's explicit constraint. Persisting undo targets without their history could offer an unsafe action after reopening. Rewriting streamed punctuation would alter code, decimals and words split across deltas.

## Risks

Conditional colors are not represented in all current color controls. Audit every reader before enabling this operation. Tab storage can be cleared at any time, so do not describe a local draft as saved to the chart.

## Open decisions

1. For existing category palettes in dark mode, recommended default is Highlight or an explicit light-color override. Do not claim exact preservation.
2. Keep drafts in one tab. Synchronizing across tabs or devices would require a separate retention decision.
