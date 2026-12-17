# RFC 03 · Choose a file and see what it contains

[Execution order and status](README.md) · QA 9 · QA 18 · Product 8

**Planned.** This is the next group after the [first delivery](../deliver-friction-first.md). Start with [QA 9](#qa-9) at rank 4, then [QA 18](#qa-18) at rank 5 and [Product 8](#product-8) at rank 6. Keep the existing stale-data protection in every output command.

Put Image, Interactive embed and Reader data within sight when Publish opens. Keep the disclosure and applicable checks visible for each choice. A reporter should know which file to send before downloading anything.

## QA 9

In the [Data menu](../../apps/web/src/steps/data/DataToolbar.tsx), label the working CSV "Includes hidden columns" when applicable. Name the hidden fields in the author-only detail and disclose generated row IDs. Keep the current source round trip intact. A field called `_rowId` alone does not prove that OpenStudio generated it. Use identity metadata. Link to Publish for reader data so the two menus cannot develop different sharing rules.

## QA 18

Add a read-only publication section to [read_chart](../../apps/api/src/mcp/chart-tools.ts). Use [shippedData](../../packages/core/src/shipped-data.ts) on the inspected project. Keep `inChart` compatible and explain that it describes prepared membership. Give each artifact its own field list and row count.

| Question | Answer from the project |
| --- | --- |
| What does Publish download as CSV? | Ordered shipped columns and projected row count. |
| What goes into the embed? | List the embedded spec fields separately from the optional CSV in the bundle. Describe map matching without printing internal keys. |
| Can a reader use Get the data? | Read the [author setting](../../packages/core/src/operations/publish.ts) from `published.getTheData`. If absent, say off. If selected but the projection is null, say configured with no current columns and no reader button. Otherwise list the offered columns and row count. |
| What stays behind? | List eligible unused names, such as 2024. Respect existing withholding for private fields and identities. Never include cell samples in this summary. |

For maps, reuse [embed projection](../../packages/core/src/embed-document.ts) to account for separate point rows, unmatched points and explicit-policy refusals. Distinguish a pending geometry load from an empty result. Exclude fields offered only in the optional CSV from the list of fields that stay private. Use the same projection in [Publish](../../apps/web/src/steps/publish/PublishedData.tsx). Distinguish the policy from a currently blocked export. Recalculate after an edit or Undo. Respect response limits and identify any shortened list as incomplete. Leave all disclosure settings under author control.

## Product 8

Start with links that move focus to the existing [Publish sections](../../apps/web/src/steps/publish/PublishStep.tsx). Keep the active warnings visible and give a blocked action a route to its cause. A PNG needs no site address. Keep the embed path direct and keep project backup in the author menu. This avoids moving every control before testing the two most common destinations.

## Acceptance

1. Hide Staff note in the [monthly sheet](../friction-report.md#monthly-spreadsheet). Keep Branch out of the plot and reader policy. Verify the working CSV includes the notes and the disclosed identity. Inspect the downloaded CSV and embedded payload for Month and Sales only.
2. In the [starter Bar](../friction-report.md#two-state-comparison), check State and 2023 ship. Offer 2024 only through Get the data. The MCP answer and actual reader download must change together while the main CSV stays unchanged. Remove the only offered column through a refresh and confirm the configured-but-unavailable state. Turn it off and repeat. No operation grants an agent publication rights.
3. At 1280 by 800 with Phone selected, reach Image and Embed separately before scrolling. Select Social card at 2x. The actual PNG must match the shown filename and 2400 by 1260 pixels. Verify keyboard focus, stale-data refusal and the existing embed setup.
