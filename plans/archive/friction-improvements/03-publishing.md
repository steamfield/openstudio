# RFC 03 · Choose a file and see what it contains

[Execution order and status](README.md) · QA 9 · QA 18 · Product 8

**Done.** Ranks 4–6 are complete on local main. See [verification](#verification) and the [next item](04-map-repair.md#qa-5).

Put Image, Interactive embed and Reader data within sight when Publish opens. Keep the disclosure and applicable checks visible for each choice. A reporter should know which file to send before downloading anything.

## QA 9

In the [Data menu](../../../apps/web/src/steps/data/DataToolbar.tsx), label the working CSV "Includes hidden columns" when applicable. Name the hidden fields in the author-only detail and disclose generated row IDs. Keep the current source round trip intact. A field called `_rowId` alone does not prove that OpenStudio generated it. Use identity metadata. Link to Publish for reader data so the two menus cannot develop different sharing rules.

## QA 18

Add a read-only publication section to [read_chart](../../../apps/api/src/mcp/chart-tools.ts). Use [shippedData](../../../packages/core/src/shipped-data.ts) on the inspected project. Keep `inChart` compatible and explain that it describes prepared membership. Give each artifact its own field list and row count.

| Question | Answer from the project |
| --- | --- |
| What does Publish download as CSV? | Ordered shipped columns and projected row count. |
| What goes into the embed? | List the embedded spec fields separately from the optional CSV in the bundle. Describe map matching without printing internal keys. |
| Can a reader use Get the data? | Read the [author setting](../../../packages/core/src/operations/publish.ts) from `published.getTheData`. If absent, say off. If selected but the projection is null, say configured with no current columns and no reader button. Otherwise list the offered columns and row count. |
| What stays behind? | List eligible unused names, such as 2024. Respect existing withholding for private fields and identities. Never include cell samples in this summary. |

For maps, reuse [embed projection](../../../packages/core/src/embed-document.ts) to account for separate point rows, unmatched points and explicit-policy refusals. Distinguish a pending geometry load from an empty result. Exclude fields offered only in the optional CSV from the list of fields that stay private. Use the same projection in [Publish](../../../apps/web/src/steps/data/PublishedData.tsx). Distinguish the policy from a currently blocked export. Recalculate after an edit or Undo. Respect response limits and identify any shortened list as incomplete. Leave all disclosure settings under author control.

## Product 8

Start with links that move focus to the existing [Publish sections](../../../apps/web/src/steps/publish/PublishStep.tsx). Keep the active warnings visible and give a blocked action a route to its cause. A PNG needs no site address. Keep the embed path direct and keep project backup in the author menu. This avoids moving every control before testing the two most common destinations.

## Acceptance

1. Hide Staff note in the [monthly sheet](../friction-report.md#monthly-spreadsheet). Keep Branch out of the plot and reader policy. Verify the working CSV includes the notes and the disclosed identity. Inspect the downloaded CSV and embedded payload for Month and Sales only.
2. In the [starter Bar](../friction-report.md#two-state-comparison), check State and 2023 ship. Offer 2024 only through Get the data. The MCP answer and actual reader download must change together while the main CSV stays unchanged. Remove the only offered column through a refresh and confirm the configured-but-unavailable state. Turn it off and repeat. No operation grants an agent publication rights.
3. At 1280 by 800 with Phone selected, reach Image and Embed separately before scrolling. Select Social card at 2x. The actual PNG must match the shown filename and 2400 by 1260 pixels. Verify keyboard focus, stale-data refusal and the existing embed setup.

## Verification

Tested on 2026-12-17 against the editor and local MCP server. This delivery started at `b3fb69af`.

| Change | Result |
| --- | --- |
| QA 9 · `e96d9c5a` | In Chromium, the monthly sheet's source CSV retained three staff notes and generated IDs. The menu named both before the download. Reader CSV and embedded JSON contained only Month and Sales. Browser tests also distinguish an ordinary `_rowId` field from identity metadata and a sparse JSON field from the CSV headings. |
| QA 18 · `2c8b2ad3` | Created the two-state Bar through MCP. The main CSV and embedded JSON contained 2023 and State throughout. Offering 2024 added a separate CSV with 101652 and 93421. Refreshing without 2024 removed that file. The reopened editor and `read_chart` agreed on the missing selection and on turning it off. |
| Product 8 · `b09e223c` | At 1280 × 800 with Phone selected, all three shortcuts were visible above Checks. Enter focused the requested section. Social card at 2× downloaded a 2400 × 1260 PNG with the displayed name and no site address. Browser tests also cover collapsed sections, Reader data focus, Undo and stale output refusals. |

The shared projection uses the saved chart at the inspected revision. For bundled maps, MCP can report the CSV policy without loading geometry. It marks the embed pending. Open Publish to see the resolved result. The embedded-boundary fixture has five CSV rows and four matched symbols. The independent point-layer test checks the distinct fields carried on each layer.

### Replaying the handoff

The [local-mode regression](../../../e2e/local-mode.spec.ts) uses the built editor and calls MCP over HTTP against the same temporary folder. Run it with `bunx playwright test e2e/local-mode.spec.ts --project=local-desktop -g 'read_chart follows'`. It compares the publication summary to the main CSV and the unzipped reader download. The manual replay also inspected the rows embedded in each HTML file.

| Saved revision in the replay | What `read_chart` reported for Get the data | ZIP contents |
| --- | --- | --- |
| 1 · New Bar | Off. 2024 stays in the project. | No data.csv |
| 2 · Offer only 2024 | Two rows, 2024 | data.csv with heading 2024 and values 101652 and 93421 |
| 3 · Refresh without 2024 | Configured with no current columns. No reader link. | No data.csv |
| 4 · Turn off the switch | Off | No data.csv |

Across all four revisions, the Publish CSV and the embedded rows paired Maryland with 98461 and Utah with 91750. Separately, a missing Region input kept all four reader actions disabled. The warning stayed visible after using the Image button and Review filter focused the broken step.

### Review and regression coverage

The review fixes (`7a53e7c9`) separate [publication policy](../../../packages/core/src/publication.ts) from file assembly. Tests cover blocked embeds, protected map keys, the 20-name limit and the three focus destinations individually. Protected names are excluded before calculating the number omitted for length. The follow-up (`be3f5c36`) checks the full handoff above. Making MCP say an active download was off failed that test while the ZIP still contained the correct data. All new cases passed in isolation after restoring the behavior.

### Delivery checks

All local gate stages passed, including 12,446 Vitest tests, 1,844 server tests, five embed build checks, 171 editor Playwright cases, 125 site cases and 23 deployment routes. The same 12,446 tests passed across six Linux CI shards. The browser projects kept their existing per-project skips. The nested-path security policy suite passed. MCP conformance matched its existing baseline. Lint reported the two existing site CSS warnings.

The first server run timed out before the shutdown test reached the scan. The fixture saves its seed before starting the watcher, so there was no earlier edit to drain. The test now closes the watcher immediately (`03ecaa0f`). Removing the store's shutdown guard still caused an unexpected event and index write. Both versions passed five isolated runs on each of macOS and Linux. The full server suite passed after the test change. The site suite used alternate ports because the default preview port was occupied.
