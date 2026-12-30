# 39.2 · Tell the author what the assistant can see

[Cases and setup](README.md) · [Technical RFC](../technical/39-assistant-tray/02-sharing.md) · High priority

## S1 · Two answers to the same privacy question

**Replay.** Start U with both providers ready. Before the first Send, compare the request card, What is sent and See exactly what is sent. Repeat after import, during a request for more years and with chart rows disabled. Compare ordinary edits, Suggest charts, query previews and image requests. Use controlled public or synthetic values for payload checks.

**Observed.** The setup card described sending dataset columns and up to 50 preview rows to OpenRouter. The popover said “No rows are sent.” The detailed dialog listed Columns as None, Rows as Not sent and described editing tools for an empty chart. After import, the popover distinguished current rows from public previews more clearly. The initial contradiction is confirmed. No leak of private rows was demonstrated.

**Expected.** Before Send, the same operation and provider appear in all three places. Distinguish what goes to OpenData, the model and any workspace proxy. Show the initial request separately from later tool results that cannot be known yet. State that a public query preview can include up to 50 rows. Say whether current chart rows, field names, statistics, images, saved filters and prior messages can be included. Do not label a hypothetical edit payload as the exact data request. Keep secrets out of previews, copied text and logs.

**Investigate.** Compare [AssistantPanel](../../../apps/web/src/assistant/AssistantPanel.tsx), [SentPopover](../../../apps/web/src/assistant/SentPopover.tsx), [session preview](../../../apps/web/src/assistant/session-reply.ts), [find-data run](../../../apps/web/src/assistant/find-data-run.ts), [the chart summary](../../../apps/web/src/assistant/assistant-preview.ts#L130) and [OpenData tools](../../../apps/web/src/opendata/tools.ts). Trace real outbound requests through direct and workspace connections. Include withheld fields, images containing labels, conversation history, row caps and organization policy in the comparison.

## S2 · A permission problem looks like repeated query failure

**Replay.** With chart rows off on U, ask “Label the April 2020 peak with its actual rate and add a % suffix to the vertical axis. Keep the source and dates.” Expand Details. Enable rows and choose Try again. On R ask which region had the largest percentage gain, without edits.

**Observed.** The first request ended with “It couldn’t finish: its data query kept failing.” Details revealed a minimum group size of two. Enabling rows and retrying added the correct 14.8% note and suffix. On R the assistant retried and suggested pasting the four values already present. That would put the data into the conversation.

**Expected.** Finish an allowed calculation locally when possible. Otherwise explain the precise limitation and offer a direct action such as **Share rows once and retry**, with destination and scope visible, or keep rows off. Do not repeatedly retry an unchanged privacy refusal. Never steer authors around workspace policy by asking them to paste restricted rows. If a reply partly succeeded, identify what remains before retrying. Cancel must leave the chart and preference alone.

**Investigate.** Start with the [minimum group size check](../../../packages/core/src/assistant/compute.ts#L191). Trace its refusal through [tool execution](../../../packages/assistant/src/tool-execution.ts), [reply state](../../../apps/web/src/assistant/session-reply.ts), [conversation](../../../apps/web/src/assistant/Conversation.tsx) and [organization policy](../../../apps/web/src/assistant/organization.ts). Test singletons, allowed aggregate groups, a member without permission, retry after a manual edit and provider changes mid-request.

## S3 · Remember the right decision

**Replay.** Turn rows on for I2, reload, reopen chat and compare another chart. On U enable rows and then accept a compatible OpenData extension. Inspect the toggle and transcript before and after.

**Observed.** Ordinary reload retained the choice. Accepting the extension reset it with no explanation. A small icon carried most of the burden of discovery. With rows off, summaries and category names were still useful to the assistant.

**Proposed UX for decision.** Give the individual a persistent, initially off default for future public charts in this workspace on this device, with a visible per-chart override. Show the effective choice near Send. Leave existing explicit choices intact when a default changes. For public OpenData, explain the destination at first use and let authors remember sharing for unchanged public sources. For pasted, uploaded, enriched or mixed data, begin with rows off and ask separately before sending them. Offer once, this chart and a deliberate future default. Explain what “once” spans, including tool rounds, and what previous replies may still contain.

A compatible public refresh should keep an applicable choice. If the source becomes private, the provider changes or permission tightens, re-evaluate before sending, even on Retry. Policy wins. Never transfer consent with a chart copy, portable backup, public link or another member’s session. A full workspace restore must preserve member isolation. Users should be able to revoke and inspect the choice. Test private browsing, local mode and accounts mode. A decision about remembering public rows must not quietly authorize images or private imports.

**Investigate.** Map [session initialization, setSendRows and proposalImported](../../../apps/web/src/assistant/assistant-session.ts), [the composer](../../../apps/web/src/assistant/Composer.tsx) and the per-member assistant record. Separate personal preferences from chart files. Coordinate with [continuity](03-continuity.md) and [source evidence](05-evidence.md). Full row access did not recover a missing filter or editor selection.
