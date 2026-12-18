# RFC 10 · Resume a public-data task and verify its source

[Execution order and status](README.md) · QA 13 · QA 16 · QA 15

Keep public-data setup resumable and preserve the distinction between an editable project and a reader credit. The [audit](../friction-report.md#coverage-and-limits) reached account setup in the editor and ran the query through a separate OpenData connector. It did not establish what happens after a signed-in model completes a request.

## QA 13

**Complete** · Phase 1 is tagged `friction-opendata-phase-1` at `24a88156`. The [delivery log](../deliver-friction-opendata.md) records the setup disclosure, library and agent status, output checks and recovery by import. The browser and MCP server agreed before and after filling the draft. Verified resume after reload, Discard followed by Back, isolation from a second window, deletion with Undo and switching between two OpenStudio members. The [final delivery](../deliver-friction-close.md) verified cancellation on a local model, a real OpenData authorization refusal, reconnection and reload. The first import now starts saving immediately.

Explain the OpenData and model connections before "Use this dataset". Keep anonymous search and manual paste available. Maintain the [pending document](../../apps/web/src/opendata/pending-chart.ts), but treat its identity-only placeholder as waiting for data. Display "Waiting for data" in Charts and MCP and explain how to continue. Avoid counting the placeholder as an observation.

Derive the pending state from a table with no authored source fields, using the same criterion as [first import](../../packages/core/src/operations/import-open-data.ts). A table filtered to zero results still has fields. Project that state into [library metadata](../../packages/library/src/types.ts) for both caller and server writers and through the wire to `list_charts`. Populate this field through `recordFor` and `deriveMeta` and pin both variants in `describeChartStore`. For legacy rows with no flag, keep the normal title and type with no readiness assertion. Derive status on opening and persist on the next normal save. Never call an unverified listing ready. Never load every chart body just to list a folder. Block reader output and empty calculations at the same command boundaries as [RFC 02](02-refresh.md). Enable them when a usable import succeeds.

Keep the validated [request](../../apps/web/src/opendata/request.ts) in the originating tab for a same-tab return, scoped to user, store and chart. Reconcile with existing sign-in resume handling. Offer Resume or Discard, and clear the pending request on successful import, manual paste, discard, deletion, sign-out or account change. If tab storage is unavailable or ownership cannot be verified, reopen the draft with a fresh search action. Never save a private question or credentials to shared metadata. The original audit observed no leak. During implementation, QA reproduced a discarded request returning through Back. The opening request now passes through memory once. Only the scoped copy can be resumed. The original search page still includes the query in its URL.

## QA 16

**Done** · Tagged `friction-opendata-phase-2` at `3fe219f5`. The [delivery log](../deliver-friction-opendata.md#qa-16-integration-and-evidence) records the Census handoff and file checks. The OpenData connector returned six observations each for Maryland and Utah. In both MCP protocols, sending unconverted arrays produced one correction and no write. With [keyed rows and source text followed by the link](../../docs/agents.md#bring-an-opendata-result-into-studio), the reader CSV matched every heading and value. The pasted chart kept its ordinal year axis and public credit after reopening.

A pasted result is an editable snapshot. Its query can explain the filters in the review dialog, but does not establish who ran the query or when. Only an approved Studio data plan saves a query for later reuse. Open **Data → Data source → Show query** to read its SQL and parameters. Anyone who can open the project, a copy or a backup can read them. Requesting a data revision shares them with the connected model. The project and backup retained them in the download test. The reader CSV, embed and MCP inspection did not. Ordinary replacement removed the saved origin.

Support two explicit handoffs.

| Input | Behavior |
| --- | --- |
| Query columns and array rows | Document conversion to keyed rows for `create_chart`. Check unique names, matching row widths and import limits. Accept text, finite numbers, booleans or null. Give one bounded example on shape failure. |
| OpenData chart result with `spec` and `data` | Recognize the wrapper at paste after distinguishing ordinary projects and raw specs. Validate the combined spec and rows through [normal import](../../packages/core/src/new-chart.ts). Reject conflicting nested data, malformed inputs and declared truncation. Preserve title, axis choice and approved credit. |

For example, after checking the column names and widths, an agent can convert the rows without retyping them.

```js
const rows = result.rows.map(row =>
  Object.fromEntries(result.columns.map((name, i) => [name, row[i]]))
)
```

Show dataset, row count, sample and any known truncation before accepting a reviewed result. If completeness is unknown, say so. Keep raw CSV independent. Give the agent a working credit path with source text before the link. Use the approved source text to identify the dataset, states, years and units when the full query is unavailable. This lets the next editor understand the selection without implying that Studio can rerun it. Schema validation can reject malformed arrays before [rowsText](../../apps/api/src/mcp/rows-csv.ts) runs. Handle that error at the actual request boundary.

Only the reviewed import should store [dataOrigin](../../packages/core/src/project-format/data-origin.ts). Show an author the exact query and parameters being retained and who can read project files, copies and backups. Keep query details out of published payloads and agent receipts. Do not save credentials or execute pasted SQL. A pasted picture specification cannot recover missing SQL. Let the author reopen approved origin details in Data. If the external handoff lacks them, mark it as a snapshot and keep full external provenance open until an author can review and consent. Preserve ordinary replacement's clearing of stale origin.

## QA 15

**Complete** · In Refine, Lines explains the horizontal scale. **Check for missing years** runs the same check as `read_chart` with `annual: true`. The check never changes the observations. **Add to chart notes** appends a complete list to the footer. The author can edit or undo the note and should revisit it after a refresh.

The [two-state Census query](../friction-report.md#opendata-replay) returned six years per state, omitting 2020. The temporal line correctly spans twice the distance between 2019 and 2021. The imported OpenData spec deliberately uses equally spaced categories. Preserve both choices and label the scale in the editor and agent report.

Offer a per-series continuity check for a declared annual series. List the missing year for each affected state. Let the author keep a connecting line with a note or choose a break. Keep the check in OpenStudio where the author can supply the intended interval. OpenChart can already break a line at an explicit null value. Never invent a zero, edit source observations or silently change shipped rows. Verify whether a drawing-only transformation can express a break without modifying publication data before offering that choice. Otherwise retain the disclosure and leave the break option open. Do not infer missing observations for irregular events.

## Verification

- Stop at each setup step, return in the same tab, then try a different user and a new tab. Verify private resume, manual recovery, usable data after import and no one-byte CSV. Exercise model cancellation and connection expiry in a configured environment before closing the signed-in path.
- Replay both handoffs with a fixed copy of the 12 observations or equivalent invented values. Verify the exact fields, counts and credit after reopen. Inspect embed, CSV, project and backup for the correct visibility. Try repeated headings, bad widths, unsafe credit links, empty and truncated responses. No failed import writes a document.
- Verify missing 2020 for Maryland and Utah separately. Restore one state's 2020 row and confirm only the other remains flagged. Compare temporal and categorical spacing in the exported file and make sure observations remain unchanged.

### Release evidence

- [Live recovery](../deliver-friction-close.md#verification) used an invalid disposable credential to exercise OpenData’s 401 response without revoking a real key. Reconnecting preserved the question and waited for Send. A Census query filled the grid and survived immediate reload.
- The two-state replay produced identical 12-row CSVs after adding notes on both scales. The time-axis image showed double the horizontal distance from 2019 to 2021. The categorical image kept equal spacing. Filling Utah’s gap removed only its warning.
- OpenChart 9.18.1 produced separate SVG paths at explicit nulls. That experiment increased the reader data to 14 rows and added a 2020 category. The available transforms offer no drawing-only gap for absent years. The shipped control therefore offers a note. A drawing-only break remains outside this release.
