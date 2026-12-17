# Plan: Return to an unfinished OpenData chart

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-17. Timebox: none. Landing branch: deliver/friction-opendata.
Gate: `rr gate`. Filtered tests: `bun run test -- <path>` and `bun test apps/api/tests/mcp`. Typecheck: `bun run typecheck`.
Runner: plain commands and rr vitest-ci. Worktree setup: `bun install --frozen-lockfile`.

## Spec

Deliver [RFC 10](friction-improvements/10-opendata.md) in slices. Start with QA 13 at rank 29, then QA 16 at rank 30. The RFC received product and technical review before implementation. An interrupted search should leave a recognizable draft, a private way back to the request and a way to use pasted data. A placeholder must never become a reported observation or a reader file. A reviewed handoff must keep reader credit separate from the exact query retained in an editable project. QA 15 (annual continuity) remains a later slice.

## Contracts

Base 0204c1d5. Use the same first-import rule in core, editor and library. A table with no source keys other than row identity is pending. A filter returning zero prepared rows leaves authored source fields intact. Do not put questions, credentials or a new flag in the project. An optional pendingData flag in ChartMeta carries only the waiting state. Treat absent as unknown. Project and full-library backups stay available. The shared preparation gate should explain how to continue without claiming a recipe is broken.

The landing branch owns packages/core/src/preparation.ts, first-import reuse, editor readiness and notices, setup disclosure, Publish, agent output checks, cross-boundary QA, docs and the tracker. The metadata lane owns the pure predicate in packages/core/src/pending-data.ts. The recovery lane uses the existing source-data predicate until integration. The browser owns request recovery. A bad or inaccessible saved request never starts a model call. Give a fresh search or import route even without tab storage.

## Phases

### Phase 1: Resume a draft and keep it out of reader output
Scaffold: e0f7ed66
Tag: friction-opendata-phase-1

Demo: Start a dataset without connecting a model. Leave, reopen, resume or discard. Try a second tab. Paste a real table and check the library, agent listing and publish controls.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/pending-data.ts, packages/core/src/pending-data.test.ts, packages/library/, apps/api/src/file-store/, apps/api/src/schemas/, apps/api/src/mcp/chart-tools.ts, apps/api/tests/, apps/web/src/library/ | QA 13 | | opus | merged | t3/pending-data-list-status | Waiting survives listing and clears on save |
| b | M | apps/web/src/opendata/, apps/web/src/assistant/, apps/web/src/editor/find-data-request.ts, apps/web/src/editor/state/state.ts, apps/web/src/editor/EditorProvider.tsx, apps/web/src/steps/data/DataStep.tsx, apps/web/src/charts/, apps/web/src/app/, apps/web/src/test/ | QA 13 | | opus | merged | t3/opendata-pending-request | Requests return only to their owner |

#### Lane a brief

Provide isPendingData(project: StudioProject): boolean in core/pending-data.ts by extracting the source key test in operations/import-open-data.ts and requiring a table. I will wire first import. Set ChartMeta.pendingData?: boolean only when pending. Preserve it in both metadata paths, the file index, wire and library rows. Show Waiting for data on the row and in list_charts. Keep ordinary and legacy outputs unchanged. Test against real stores including describeChartStore and HTTP, list_charts and the library. Cover pending to filled, unknown and filtered empty. Mutate identity exclusion, persistence and display.

#### Lane b brief

Keep a validated pending request in the originating tab scoped to chart, library and owner. Connect the opening handoff, same-tab OAuth return and the Data step. Offer Resume or Discard on reopening. Clear on import, manual paste, discard, deletion and account loss. When unavailable, invalid or unverifiable, offer fresh search and import. Never automatically send a stored question on ordinary reopen. Keep sign-in callback continuation. Test reload-equivalent, wrong chart, account change, unavailable storage, successful import and discarded request, and run the existing find-data tests. Mutate scope, clear and validation. I own dataset disclosure, action buttons outside Data, cross-page tests and integration with the core predicate.

### Phase 2: Review OpenData handoffs and reopen the approved source
Scaffold: dcca75bc
Tag: friction-opendata-phase-2
Depends on: 1

Demo: Replay the Census example through keyed rows and through a pasted chart. Compare the 12 observations and reader credit after reload. Inspect a reviewed data plan separately in Data and check the project, backup, CSV and embed.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/mcp/, apps/api/tests/mcp/ | QA 16 | | opus | merged | deliver/friction-opendata | One actionable error in both protocols, no partial save |
| b | M | apps/web/src/assistant/, apps/web/src/opendata/, apps/web/src/steps/data/DataStep.tsx, apps/web/src/steps/data/DataOrigin.tsx, apps/web/src/steps/data/DataOrigin.browser.test.tsx | QA 16 | | opus | merged | deliver/friction-opendata | Exact proposal and saved source are inspectable |
| c | M | packages/core/src/opendata/, packages/core/src/new-chart.ts, packages/core/src/new-chart.test.ts | QA 16 | | opus | merged | deliver/friction-opendata | Safe, validated chart snapshots preserve the drawing |

#### Lane a brief

Own MCP schema and keyed row validation for create and replace. Test malformed arrays at transport, a bounded example, bad cells, empty input, limits and valid keyed rows. Keep the public schema precise. Never echo the submitted rows in an error.

#### Lane b brief

Show the exact query and JSON parameters and project disclosure on reviewed data plans, including requery. Let an author reopen saved origins in Data. Check unknown versus explicit completeness, truncated results, no approval, save, reload and replacement. Keep SQL out of reader files.

#### Lane c brief

Validate the OpenData chart envelope in core before passing the combined drawing through normal import. Refuse malformed, ambiguous, unsafe and truncated results. Preserve ordinary projects, raw specs and CSV. Keep external SQL, credentials and unknown wrapper fields out of the document. Test the real result shape, snapshot, bad credit, limits and false positives.

#### Integration

Base cb02b2e4 includes current main. The RFC was already reviewed. The landing work covers review before saving on paste or file import, credit instructions and real-service checks. Each Opus lane owns its regression tests in the existing feature folders. The live tool returns sql and sql_params but no retrieval time or assurance of completeness. Treat pasted results as snapshots. Only accepted Studio plans have a verified dataset and retrieval context. Do not pass pasted SQL to the assistant's requery path.

## Log

- Pushed the reviewed RFC 09 merge at 0204c1d5 before starting this slice. Verified the deployed editor bundle on studio.steamfield.io includes Edit chart title, Just duplicated, Readers see this title and Last agent edit.

- The original MCP response for an unfilled table had no columns and one empty row. The CSV command also wrote a file. Reused the preparation check for both and kept the project download available.
- Import data from a waiting chart now defaults to filling it. Starting a separate chart is still available.

- Merged lane a at eb987e29. Existing index entries stay unchanged until saved. The store contract covers the first import and the API contract checks that the metadata field is optional. Removing the property from the OpenAPI schema failed its test.
- Live anonymous search returned the ACS median income dataset. At 1024 and 1280 px I checked the setup notice and blocked Publish actions. I pasted a table into the same chart and downloaded its two rows as CSV.

- I ran a real local server and opened an ACS dataset from anonymous search at 1024 px. At revision 1, both the open library and list_charts marked the draft as waiting. read_chart returned a pin and compute_rows refused. I filled it with two example rows via replace_data. At revision 2 the badge cleared without a reload, list_charts agreed and compute_rows returned both rows.
- All 490 MCP tests passed. One of 1,542 editor and related tests tried to rename an empty chart through Annotate. I switched that setup to the document menu. All 16 tests in that file then passed. Typechecking, lint and test layout passed with the two existing site CSS warnings.
- Both built redirect tests passed with simulated providers. The test now follows the accepted proposal through to the Data grid. Writing the simulated key to tab storage made it fail. The two-tab case failed on the old fresh-tab download and is pending integration with lane b.
- The deployed drafts group passed the manual duplicate check. CI on 0204c1d5 missed a 55 ms demo caption. Commit 536cd61e on main gives React time to paint between simulated keystrokes. Five single-CPU Linux runs passed and suppressing the first caption still failed. The [CI run](https://github.com/steamfield/openstudio/actions/runs/50067907679) and [Docker build](https://github.com/steamfield/openstudio/actions/runs/50067907654) both passed on main.

- Merged lane b at 66702b67. Commit 6a7ed12d uses the same pending table check for the reducer, Data screen and recovery. All library links for known waiting drafts open Data. Starting a fresh search makes a separate chart. Pasting fills the existing draft.
- Reproduced an inherited search in a window opened by the original tab, a question left in storage after sign-out and both deleted searches coming back after Undo. The built editor now passes the new window and real two-member account cases. Both delete paths pass in the browser suite. The two simulated sign-in redirects also passed. The focused suite passed 149 tests.
- Repeated anonymous search against live OpenData at 1024 px. The ACS income draft reopened with Resume search and Discard search. I resumed, returned through Charts, discarded the search and reloaded. At 1280 px the tab had no remaining search or Download control. Pasting two rows kept the chart URL and restored Download.

- The existing point-chart regression failed when I used the pending-table predicate for the active assistant request. A JSON edit can change the drawing to a point chart without adding source columns. Restored the source-column rule for the active proposal. Only a waiting table gets a saved search on reopen.

## Review and integration

The first full gate passed 8 of 10 jobs, including 1,981 server tests, the editor and site Playwright suites, deploy routes, typechecking and lint. The separate embed build passed all five checks. The two Vitest jobs reported four failures.

- A drawing-only change dismissed an active proposal. Fixed in e7130caf and verified with the point-chart case alone and all 30 related tests.
- The site demo still expected the old disclosure after the button. The context test expected settings on a table without any fields. Updated both complete expectations in 867002e3. Both pass individually.
- A quick navigation could unmount the editor before the tab kept the question. The session recovery work covers this case.

| Review item | Decision and progress |
| --- | --- |
| Recovery timing and account change | Fixed in 554a5002. The library resolves ownership before displaying any screen. A real second sign-in reproduced the old question still in tab storage on the library screen. The new test in 31706c44 checks cleanup before opening the draft, as well as the explicit Sign out path. |
| Filter with no matching rows | Verified in 867002e3. The replacement candidate has zero prepared rows and keeps the source fields. A real operation refuses to save the empty drawing. Reading prepared rows in the predicate made the new test fail. |
| Empty results and recipe warnings | Verified in ea2f2c8c. An empty result keeps the recipe warning and gets “No rows to draw”. Setup prompts apply only to pending tables. All 167 tests in nine selector, assistant, editor and Publish files passed on the shared branch. A waiting table blocks reader files, Replay and observation details. Validation prevents opening an empty prepared result, so that case is covered directly through the selectors. |
| Opening from MCP | Fixed in 2e2e1dae. A saved waiting project supplied as JSON to create_chart opens Data. A populated chart opens Refine. If metadata cannot be read, the editor logs the error and opens the standard route. All 44 MCP navigation and library tests passed together on the shared branch. |
| Assistant suggestions | Keep the source-column guard. The editor can draw an identity-only point chart without any fields to suggest. Only a table in that state qualifies for first import. |
| Recovery responsibilities | Fixed in 554a5002 and 7f82a851. The library establishes the owner, the editor opens the initial request once, and the Data step offers the validated saved copy on a later visit. |

The shared build passed both account cases individually. The test now waits for Connect OpenData before reloading because the library can save the search before the editor consumes the opening handoff. The inherited-window and simulated OpenData redirect cases also passed. Three general assistant sign-in tests found a new owner marker in browser storage even without an OpenData draft. Keep those assertions intact and verify that ordinary browser sessions need no marker.

### Verification after review

- The Opus recheck confirmed the five review fixes and flagged a possible flash of Resume on first open. I could reproduce that flash by delaying the request. The new browser test caught both Resume and Discard appearing. The editor now opens the request in the same update as the chart.
- Manual QA exposed another path. Choose a dataset, leave immediately, reopen it, discard the saved search and press Back twice. The old history entry reopened the question and stored it again. After 7f82a851 the same steps in Chromium left the assistant closed and tab storage empty. The original search page still has its own URL with the query. Discard applies to the saved draft request.
- The opening handoff stops if the session changes while the chart loads. A served library drops unowned sign-in returns from an older session. Both tests failed before the checks were added. A tab with refused storage still opens the initial request.
- The second gate passed nine jobs. The remaining test observed the landing demo before its chart mounted. Commit 22364aa3 waits for the entire expected paused state while the clock is held. All 335 focused tests passed together. Merged the current main into this branch at 37b88794 for the final gate.

### Final checks on the feature branch

All gate components passed after reruns. The combined command failed on a runner lock, a test that recreated the removed history entry and server timeouts. The reviewed code is tagged `friction-opendata-phase-1` at 24a88156 on the feature branch. RFC 09 remains the deployed group.

| Check | Result |
| --- | --- |
| Editor and setup | All four Playwright groups and the nested CSP test passed. All 11 focused account, OpenData and assistant sign-in cases also passed on the combined branch. They used real OpenStudio accounts and simulated third-party redirects. |
| Vitest | All 12,813 tests passed across the two gate groups. One model-choice test had recreated the old private history entry. It now presses Resume after a reload. That case passed alone and the full group passed in 24a88156. All six CI-style shards passed locally after separate reruns of shards 4 and 5. A 9.9 MB file import and a docs demo drag exceeded their timeouts under concurrent load. The limits are unchanged. |
| Site | The Linux worker was occupied. The local site check, assembly and 101 build tests passed. The default port was in use, so I ran the built site on ports 16673 and 16674. All 125 applicable browser tests and 23 deployment route tests passed. |
| Demo timing | The original stacked demo failed once on macOS with the sample data in place but no chart. On Linux the original passed five isolated runs, so the race did not reproduce there. The corrected test also passed five isolated Linux runs and the full Vitest group. |
| Server | Nine tests exceeded their deadlines on the busy local machine. A diagnostic run of the six files with a longer command timeout passed. The affected cases then passed at their original limits and the final checkout passed all 1,981 server tests together on m1-mini in 173 seconds with the normal command. |
| Static checks | Typecheck, lint, test layout, plan validation and whitespace checks passed. Two existing CSS warnings remain. |

## Follow-ups

- QA 13 remains in progress until live provider verification. Cancel a request after Send and confirm no rows import. Expire the connection, reconnect, and verify that the question returns and waits for Send. Live anonymous OpenData worked. The third-party sign-ins in the tests used simulated providers.
- External results remain snapshots. To retain their query in future, decide how to verify it, obtain approval for sharing it with a model and record its retrieval context.
- The next planned items by ROI are Product 7 and Product 10 in RFC 11. Within RFC 10 the next build is QA 15, annual gaps by series. Preserve the imported categorical axis.

## QA 16 integration and evidence

- Integrated main at cb02b2e4 so the work also covers revisions to an existing OpenData result. Keep the original chart’s source until the author approves a new plan.
- Replayed the audit’s Census query through OpenData. The chart result has a separate spec and 12 keyed rows. Its wrapper includes SQL, parameters and a result reference, but no reliable retrieval time or completeness flag. The initial paste failed with a missing mark. At 1024 and 1280 pixels the new review showed the two-state dataset, eight sample rows, the source credit and unknown completeness. All 12 rows survived reload. A pasted drawing never opts the author into sending SQL to a model later.
- OpenChart preserves unknown spec properties. A second probe found query metadata inside the drawing and a source with embedded credentials survived ordinary validation. Added typed refusals for those cases, a nested Studio project, malformed truncation and plain JSON exceeding the import budget. Verified the new tests failed before the checks. Removing the field-name exemption rejected a legitimate data column called token.
- Replayed query_sql against a real local MCP server. Passing all 12 array rows produced a single 281-character refusal in each protocol, with no write. Ran the conversion and source text and link example in docs/agents.md. The editor’s downloaded reader CSV matched every heading and value from the original query. The year is read as a date by the ordinary CSV importer.
- Verified the saved query and parameters at both laptop widths. In a local library, read_chart and check_chart showed the public credit without SQL. The built editor test exercised approval, a real reload, project download, library backup, reader CSV and embed with simulated model and service responses. Adding the origin to the embed made that test fail. All three OpenData Playwright cases passed after restoring the boundary.
- Opus implementation commits e2052964 and 34be8b7d passed the lane ownership checks. After the array fix, a column of nested values still generated one validation issue per cell, each naming its field. The transport and CSV conversion now share one scalar check. Both protocol tests failed on the original twelve errors. Loosening the JSON schema broke both tools/list checks. The direct CSV converter still accepts sparse rows.
- In the editor, tried a truncated result, misplaced SQL, a private source URL, empty data, an inconsistent row count and conflicting nested data in the same field. Each refusal kept the text available to correct. Cancelling the corrected result also kept the text. Both assistant panel widths fit the query, JSON parameters, disclosure and action without horizontal overflow.
- Added a transient summary of the query filters and limit. At both widths the actual OpenData result showed Maryland, Utah and 2018 through 2024 without writing the selection into the project. The conversion hint now calls out repeated headings and width mismatches before using Object.fromEntries. Replayed the final hint and CSV comparison with both protocols.
- Five unrelated browser clicks exceeded their deadlines during parallel development. Replayed them together with the corrected Data paste test on Linux five times. All 30 runs passed with the standard timeouts. The full MCP suite passed 520 tests, including the settled frame that timed out during development. The five embed build checks and eight test layout checks passed.
- The assistant work in 72354ba4 passed its ownership check. The later edits to the same files are integration changes on top of that commit. Kept the saved source panel and disclosure. Added a separate completeness line and recorded the actual query result time, so time spent reviewing does not change the reported retrieval time.
- A simulated response reproduced three more failures. A short row was padded, a non-row disappeared and a reported count of 999 could describe a nine-row plan. Refuse inconsistent shapes before they reach the model preview or author approval. The old test deliberately used 999 to make sure the plan counted the rows. Split it into a contradiction that blocks approval and an absent count that still displays the nine returned rows. A missing truncation flag now means unknown for both the author and model. The real browser replay offered approval only for the structurally valid response and showed unknown completeness. Restoring the old count, short-row, preview and timestamp behavior broke all four regression checks.
- Opus reviewed cb02b2e4 through 72354ba4. Accepted all three suggestions. Source links use the same URL constructor as other imports, a missing first observation no longer misaligns a numeric sample, and a project or drawing with a spec extension takes the ordinary import path. The new tests caught each original behavior or the equivalent missing guard. All 333 focused data and assistant tests passed and all three built redirect and reload cases passed again.

### QA 16 final checks

- The second Opus review confirmed all six fixes in the snapshot and query paths. It found no new regression.
- The built editor loaded key storage on first opening a chart. The Data source panel imported two labels from the assistant error module, which imports the key vault. The existing lazy-loading test caught this through the actual scripts downloaded by the browser. After moving the labels to OpenData in `3fe219f5`, all five loading and docking tests, the three OpenData connection cases and 43 focused tests passed. Typecheck and lint passed with the two existing site CSS warnings.
- Six browser tests exceeded their deadlines on the concurrent Linux CI run. Each passed five times on Linux with the usual timeouts in a smaller run. The full concurrent Linux run remains unverified.
- The full gate passed eight jobs on the first run. Both remaining jobs passed separately. The affected Playwright group passed all 116 cases after the loading fix. The second Vitest group passed all 7,004 cases on the other Mac. Its ten earlier failures included click and hover deadlines, animation state and demo timing. All ten ran in a 12-case selection on Linux five times with no failures. No retry or timeout settings changed.
- Across the gate components, 13,189 Vitest tests and 2,018 server tests passed. The site and deployment route checks passed. This verifies the build locally and on the test workers. No production deployment was requested for this phase.

**QA 16 complete** · `friction-opendata-phase-2` at `3fe219f5`. The [tracker](friction-improvements/README.md#progress-and-next-work) keeps QA 13 open for live cancellation and expiry. Product 7 is the next unblocked item.
