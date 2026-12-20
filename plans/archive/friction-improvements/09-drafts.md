# RFC 09 · Keep copies separate and review agent edits

[Execution order and status](README.md) · QA 20 · QA 23 · Product 4 · Product 3

Make a copy safe to hand to another editor. Preserve the public headline, identify the new document by its own link and give an agent a way to create it without reconstructing private source rows.

## QA 20

Rename the [library action](../../../apps/web/src/library/RenameDialog.tsx) to "Edit chart title" and label the field "Readers see this title". Keep `document.rename` explicit about its public effect. Warn in Publish and agent checks when the effective title still equals "What does your data show?" Link to the text editor. Permit intentional blank titles and a deliberate use of the question.

Stop [Duplicate](../../../apps/web/src/charts/library-actions.ts) from calling `withTitle` to insert "Copy of". Show the new ID, link and a temporary "Just duplicated" indicator in the library. When titles collide, show a short unambiguous ID with a way to copy the full link. Use this for existing duplicates too. Include the distinguishing ID in each row link's accessible name and in actions that target it. Theme copies keep their existing naming convention because a theme name does not set a public chart headline. Avoid adding a private-name field that would have to survive derived folder metadata, backup and every writer.

## QA 23

Use the IDs in [ImportProjectsResult.created](../../../apps/web/src/charts/import-projects.ts) to offer "Just imported" with direct links. Preserve the archive's titles and all existing copies. If some entries fail, list failures separately and link only successful items. End the temporary filter on dismissal or the next import. Keep later edits intact. Skip-identical would require new equality rules and is outside this change.

## Product 4

After the title correction, use the `duplicate_chart` MCP tool. Require an explicit live source ID and revision. Accept optional allowlisted operations for the alternate, including a public headline change. Return the source snapshot's ID, revision and link plus the new ID, revision and link. Keep the active editor on its original chart by default.

1. Resolve a readable record in the caller's authorized store. Reject missing, deleted, damaged, newer or stale input. Use the full parsed project. A sampled `read_chart` cannot reproduce it.
2. Reuse the editor's copy rules and the [checked batch path](../../../apps/api/src/mcp/change-tools.ts) on a detached project. Keep source, recipe, styles, annotations, publication choices, geography and sequence. Never copy assistant records or grant access across stores. A saved project can include approved source provenance. Keep it inside the same access boundary. Never echo private rows or query text.
3. Save only the candidate under a fresh ID with [saveChart](../../../apps/api/src/mcp/chart-target.ts) and `expectedRevision: null`. Use caller attribution, normal geometry stripping and library events. Refusals create no item. A post-save picture failure returns the created ID so the caller can recover without duplicating again.

Snapshot semantics apply at the source read. A later source edit cannot affect the captured copy. The existing store cannot atomically compare one ID while inserting another. Identify the source revision in the receipt and describe this limit in discovery. A retry after an ambiguous network failure should list existing copies before creating another.

## Product 3

Test a one-batch review before building durable history. [Agent writes](../../../apps/api/src/mcp/change-tools.ts) already send operation labels and references through `origin`. The [file store](../../../apps/api/src/file-store/file-store.ts) emits them to live listeners. The [live reveal](../../../apps/web/src/editor/Shell.tsx) selects only the last routable change. A newly opened tab can miss the entire event.

Provide a reopenable "Last agent edit" for a reviewer with chart access. Show the committed revision and safe operation descriptions, separate from later personal edits. Label a client name as reported by the client. Retain one bounded summary per chart in the running server, outside the project and assistant transcript. Show "No recent edit available" on restart or eviction. Clear on deletion, replacement of the chart identity or lost access. Avoid raw arguments, private prompts, data and labels containing sensitive values. Keep Undo as one batch.

If a second reviewer cannot explain the changes after reopening, record the missing information before proposing durable storage or a previous-image viewer. Treat this as validation work until the reopen case succeeds.

## Acceptance

- Duplicate a Census chart, then restore the backup over a later draft. Navigate directly to both imported charts, including same-title entries. Locate each link by role and accessible name and check its destination ID. Check PNG name, embed title and path for unwanted prefixes. Edit only one public title and verify the other is intact.
- For the [branch assignment](../friction-report.md#the-assignment), add a hidden column, preparation and Broadsheet. Request a headline-only alternate. Reopen both links. Verify original revision, hidden data in the authorized editor only, identical styling and distinct editable projects. Test a stale request, rejected operation, store failure and absence of copied assistant state.
- Commit sort, subtitle and callout in one agent batch, then apply the theme manually. A colleague opening a fresh tab on the running server should identify the three changes and revision without a model, Undo or a new write. Confirm a different chart shows none of those details.

## Verification

The [drafts delivery](../deliver-friction-drafts.md) covers all four findings. The reviewer exercise used an independent agent, without the interaction transcript. It did not include a study with human authors.

- **Public titles and copies (QA 20).** Duplicated the Maryland and Utah household income chart. The PNG and ZIP used `median-household-income-in-maryland-and-utah` as the base name. The embed folder and HTML title matched. Editing the copy changed its link text and left the original title and destination intact. Checked the starter warning, repeated keyboard focus on Title, intentional blanks, inline editing and downloads.
- **Restores (QA 23).** Backed up two charts, duplicated one, changed the duplicate's title and restored the archive. All five documents remained available. At 1024 and 1280 px the links and row actions showed distinguishing IDs. Enter opened each restored ID. Tests also cover a partial failure, a long list, deleting one or all filtered copies, dismissing the notice and starting another import.
- **Agent alternate (Product 4).** Created a Broadsheet bar chart with hidden Manager data, a sort, a highlight, a callout and OpenData provenance. Applied a headline change through `duplicate_chart`. The saved files compared equal after normalizing only the title. The receipt omitted hidden data and the query. The editor stayed on its earlier target. The source and copy each remained at revision 1. A mismatched revision created nothing.
- **Review after reopening (Product 3).** A fresh browser saw the sort, subtitle and annotation from revision 2 after a person applied Broadsheet at revision 3. An independent reviewer identified the three changes and their revision from the dialog. The original of a different duplicate showed no recent edit. Restart, eviction and deletion clear the record.

The review answers which parts changed and at which revision. It does not establish a person's identity, a timestamp, the current revision or the exact before-and-after text. Keep that boundary for this release. Validate the need for more detail with authors before adding history.
