# RFC 39.2 · Tell the author what the assistant can see

> **Status** · DRAFT. The S3 defaults are proposals awaiting a product decision
>
> **Product plan** · [39.2 Tell the author what the assistant can see](../../39-assistant-tray/02-sharing.md), cases S1, S2, S3
>
> **Design boards** · No board yet. The interface is proposed.
>
> **Depends on** · nothing for S1 and S2. S3's refresh rule lands with the import handoff in [39.3](03-continuity.md)
>
> **Written against** · main at 01d3d9c1, OpenChart 10.0.2

## Summary

Describe the request that Send will actually make, give a withheld-rows refusal its own recovery, and separate a personal default from a chart's choice. One function resolves permission for every request. The existing organization policy always wins.

## Current state

The following behavior is visible in the current code.

- The setup card uses `findDataPrivacyCopy` ([assistant-copy.ts:185-187](../../../../apps/web/src/assistant/assistant-copy.ts#L185-L187)). The popover says “No rows are sent” unless `openData` is true ([SentPopover.tsx:52-59](../../../../apps/web/src/assistant/SentPopover.tsx#L52-L59)), and `chatMode` returns `edit` for an empty draft ([open-data-revision.ts:19-21](../../../../apps/web/src/assistant/open-data-revision.ts#L19-L21)). The dialog always calls its body “the next chart request” ([SentDialog.tsx:23-26](../../../../apps/web/src/assistant/SentDialog.tsx#L23-L26)), built by the chart-edit preview ([assistant-preview.ts:149-197](../../../../apps/web/src/assistant/assistant-preview.ts#L149-L197)). That is the S1 contradiction.
- The real data request runs in `find-data` mode with its own prompt and tools ([find-data-run.ts:34-66](../../../../apps/web/src/assistant/find-data-run.ts#L34-L66)). It sends dataset facts and column names, or the saved SQL and parameters for a revision ([open-data-revision.ts:51-75](../../../../apps/web/src/assistant/open-data-revision.ts#L51-L75)).
- Search results give the model up to 5 sample values per column ([tools.ts:46](../../../../apps/web/src/opendata/tools.ts#L46)). A preview gives it up to 50 rows ([query-preview.ts:7](../../../../apps/web/src/opendata/query-preview.ts#L7)).
- With rows off, chart context still includes column names, types, numeric ranges, date ranges and up to 50 category values ([context.ts:176-199](../../../../packages/core/src/assistant/context.ts#L176-L199)), as well as chart text in the settings.
- `compute_rows` refuses a detail query, or a group of one, as a plain `OperationInputError` ([compute.ts:158-161](../../../../packages/core/src/assistant/compute.ts#L158-L161), [compute.ts:187-192](../../../../packages/core/src/assistant/compute.ts#L187-L192)). Repeating the message ends the reply as `failed` ([tool-execution.ts:366-371](../../../../packages/assistant/src/tool-execution.ts#L366-L371)), which becomes “its data query kept failing” ([assistant-copy.ts:23](../../../../apps/web/src/assistant/assistant-copy.ts#L23)) with a retry.
- A chart saves one boolean per member record ([assistant-record.ts:15](../../../../packages/library/src/assistant-record.ts#L15)). Accepting a proposal sets rows and images off without explanation ([assistant-session.ts:581-582](../../../../apps/web/src/assistant/assistant-session.ts#L581-L582)).
- Organization row policy is applied in the browser ([assistant-session.ts:496-498](../../../../apps/web/src/assistant/assistant-session.ts#L496-L498)). The editor calls it advisory ([organization.ts:1](../../../../apps/web/src/assistant/organization.ts#L1)), and no row check was found in `apps/api/src/assistant-proxy`. The workspace proxy checks model access and usage, but this RFC cannot claim it blocks rows from a modified client.

## Design

### Modules and boundaries

#### S1 · disclose the pending operation

Add `apps/web/src/assistant/request-disclosure.ts`, a pure function over the same state Send reads. It returns one of `findData`, `reviseData`, `edit` or `suggest`, with the provider, route and content list. The card, popover and dialog all render that result. When Send and Suggest are both available, label the action being previewed and allow comparing both. Drive it from the same action selection as [the composer](../../../../apps/web/src/assistant/AssistantPanel.tsx#L238-L247). Distinguish [quick and full candidate tools](../../../../apps/web/src/assistant/session-candidates.ts#L153-L170), row overrides, a retained review, a one-time retry and the edit-only continuation in 39.3. A hidden review does not make Send a data request.

| Operation | First model request | May follow |
| --- | --- | --- |
| Find data | Question, chosen dataset facts, column names and types | OpenData search text and SQL, metadata, sample values and up to 50 preview rows to the model |
| Review a data change | Data question, saved SQL and parameters, earlier turns of this review | The same data tools |
| Edit | Request, conversation, chart settings, field summaries, allowed rows | Calculation results, permitted images and a data revision if the chart came from OpenData |
| Suggest | Brief, chart settings, field summaries, allowed rows | Calculation results |

“Rows off” copy becomes “Current chart rows: off,” followed by a line that names summaries and category values. Destination text distinguishes OpenData, a direct provider, and a provider reached through this workspace's server.

For find data, build the body from `dataQuestion`, `FIND_DATA_PROMPT` and the real host-tool definitions, using the adapter builders the edit preview already uses. Extract that shared request assembly so preview and send cannot drift. A follow-up includes the run's message history. If a body cannot be built exactly, show the content list and do not show “Request body.” Tool traffic is listed as possible later traffic because its content does not exist yet.

The body excludes headers and credentials. Copied previews follow the same rule. A chart saved from OpenData discloses that its query can be sent on a data change.

#### S2 · a refusal with a recovery

Throw `RowsWithheldError extends OperationInputError` from the two compute checks and carry a `rowsWithheld` code through `ToolExecution`. Give `sequenceRowsRefusal` the same code. The model can still try a permitted aggregate. If it repeats an unchanged refusal, end with that code instead of offering a generic retry.

The transcript keeps its current status values and gains optional `needs: 'rows'`. The record parser validates it. An older build ignores unknown reply fields and shows the normal failed ending.

| Situation | Notice and actions |
| --- | --- |
| Rows allowed by policy | “This needs individual chart rows. They are off.” Offer Share once and retry or Keep rows off |
| Workspace forbids rows | “Your workspace does not send rows.” No sharing action or suggestion to paste |
| Some edits landed | List applied edits first, then say the rest was not completed |
| Calculation available locally | Show the result from [39.5](05-evidence.md) without sending its values |

Keep rows off dismisses the action without a request, edit or preference change. “Share once and retry” names the provider and explains the row cap of all rows up to 5,000, otherwise the first 200 ([context.ts:108-111](../../../../packages/core/src/assistant/context.ts#L108-L111)).

Once covers a single reply, including all its tool rounds. It is held in memory and bound to the chart session, provider and model, source identity and current policy. Stop, any ending, provider change, source change or leaving the chart consumes it. A retry after a manual edit rebuilds context from the current chart. If the earlier reply changed the chart, the retry keeps those edits and asks only for unfinished work. Undo and try again remains available when safe.

After a one-time reply, discard row-bearing native messages, including tool results and images, on every exit path. Rebuild provider history from the author’s text and eligible final answer only. Do the same when sharing is revoked. Never rebuild from a local-only comparison or an earlier source. `recordEarlyEnding` already rebuilds history this way ([session-reply.ts:206-221](../../../../apps/web/src/assistant/session-reply.ts#L206-L221)). Explain that the answer or any edited chart text may still contain values it used, and those can be part of later requests.

The system prompt should also tell the model not to ask for withheld rows to be pasted. That improves behavior but cannot guarantee wording. The guaranteed part is that the host offers its own action and that withheld rows are absent from host-built context and tool results.

#### S3 · proposed defaults and choices

Resolve workspace policy first, then a one-reply grant, then the saved chart choice. Otherwise keep rows off. The proposed personal default initializes a choice once for a newly created chart on its first eligible acceptance. It is never a live fallback for a chart with no record. A later change to the default cannot enable sharing on an existing chart. If the editor cannot establish that this is a new chart for this author, ask at acceptance. Check the effective choice on Send, Suggest, Continue, Retry and before sending any later round.

- Policy denial blocks current chart rows and images regardless of preferences. As in [the policy description](../../../../apps/web/src/admin/assistant/settings/Policy.tsx#L63-L76), distinguish member data from the separately disclosed public search preview. Never treat pasted rows as a public preview.
- An explicit chart on or off survives a changed default.
- “Share rows for public OpenData charts” is a personal default, initially off. It applies only when the source is unchanged since this member accepted it.
- Pasted, uploaded, enriched, mixed or unknown sources need a chart choice or one-reply grant.

Do not trust `dataOrigin` alone as proof of public rows. An imported project can contain that field. On acceptance, save an optional `acceptedPublicSource` in the member's assistant record containing the dataset, retrieval time and a fingerprint of the accepted query, parameters, source columns and actual imported values. Match all of these at use time. A project with the same origin but replaced rows, added private fields, unknown ownership or a mixed source cannot inherit public access. Keep the fingerprint in the member record and out of provider requests. Use this same accepted-source identity for 39.3. A query fingerprint alone cannot attest to the rows. Source edits already remove `dataOrigin`, for example [source-cells.ts:188](../../../../packages/core/src/operations/source-cells.ts#L188) and [data.ts:246](../../../../packages/core/src/operations/data.ts#L246).

Add optional `rowChoice: 'on' | 'off'` to the record. Record how the choice arose and bind an enablement to the author, library, chart, provider destination and accepted source. A legacy false remains off. For a legacy true with no verifiable source and destination, preserve the preference but ask for confirmation before sending to an unverified destination. Once migrated, distinguish a versioned choice from the legacy boolean. Never encode a one-time or inherited grant in `sendRows` for older builds. Keep that compatibility field false when the old client could not check the grant's scope.

Store the personal default in local storage under library and member id. It stays on this device. Use the stable member id in accounts mode. The pending-search owner is a digest of a session token ([pending-owner.ts:28-32](../../../../apps/web/src/opendata/pending-owner.ts#L28-L32)) and changes at sign-in. If storage is refused, keep the default for this page and say so.

A compatible refresh is an approved query revision against the same verified public datasets in the same member's chart, without intervening private edits or enrichment. Rebind its eligible choice to the newly accepted snapshot. A provider or custom endpoint change suspends positive grants until the author explicitly confirms the new destination. Disable image grants on source replacement and recheck them separately on destination changes. If the accepted source becomes private or unknown, a choice made for its public rows is suspended until confirmed. Images remain a separate, explicit chart permission. A row default never enables them. Chart copies, project files, public links and other members' records never include the choice. Restoring a full server backup returns a member's record only to that member.

### Project format and operations

No project fields or operations change. The optional record fields need checks in [assistant-record.ts:117-131](../../../../packages/library/src/assistant-record.ts#L117-L131) and round trips through browser, file and accounts stores. Permission changes add no undo entry. Undoing a source replacement restores the project, then permission is resolved against that source again.

### Engine work

None.

### Interface

Beside Send, show “Rows off,” “Rows on for this chart,” “Rows on for public data,” or “Rows blocked by workspace.” Its popover offers the chart choice and personal default with separate labels. Keep image permission separate.

### Privacy

A newly enabled personal default requires a visible confirmation naming the destination. Do not inherit it for an unfamiliar endpoint, a different account or an old draft. Local mode must isolate preferences by library and browser profile and explain that people sharing a profile share local settings. In private browsing or when storage fails, describe the actual lifetime. Test sign-out, revoke, reload and a second tab. A second tab must recheck the latest permissions before sending.

### Errors

Lost edit access, failed policy reads and expired connections stop the request before row context is built. A workspace policy that is unavailable does not grant new row access. A policy tightened during a run aborts it before another host-built round. Data already sent cannot be recalled.

## Testing

- Node · disclosure rows for every operation. Permission precedence, including legacy records, forged origins, changed sources and policy denial.
- Core and loop tests · singleton refusal, allowed groups, corrected input, repeated typed refusal and ordinary failures.
- Browser, `assistant-session-requests` and `assistant-boundaries` · compare the disclosed body with the first MSW request for each operation and adapter. Inspect later tool rounds separately. Assert withheld fields and credentials are absent.
- Browser, `assistant-panel-retry` · grant once, partial success, Keep rows off, manual edit, provider change and policy change. The next request must lack row blocks.
- Store tests · old records, separate members, local mode and refused storage. A copied chart must not carry consent. Change the default with an old chart open and another unopened. Neither should gain access. Check a forged project with matching SQL but different rows, a same-dataset extension, a provider switch, revoked sharing, and a one-time reply interrupted after a tool result.

## Phases

1. S1 and typed S2 · authors see the correct operation and can recover from withheld rows. Touches disclosure, compute, loop, record and conversation UI.
2. Confirm the S3 policy, then add record choices and the personal default.
3. Ship the refresh rule with 39.3 and 39.4, after their shared journey review.

## Alternatives considered

Always sharing public rows treats a saved origin as proof and removes a useful choice. Matching refusal text ties behavior to copy. Persisting one-time grants makes “once” misleading.

## Risks

The disclosure can become inaccurate when a request gains a field. Request comparison tests cover this. Row policy enforced only by the web client remains advisory. The UI must not call it a server guarantee.

## Open decisions

1. Personal default for accepted public data · Proposed default is available, initially off, on this device.
2. Broader default for private and mixed sources · Proposed default is to leave it out until there is demonstrated demand.
3. Server enforcement of row policy · Proposed default is a separate security decision, because an opaque prompt cannot reliably be classified by the proxy.
