# Plan: Keep chart copies separate and review agent edits

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Status: Done for ROI ranks 24, 25, 33 and 35 on 2026-12-17. Started: 2026-12-17. Timebox: none. Landing branch: deliver/friction-drafts.
Gate: `bun run gate`. Filtered tests: `bun run test -- <path>` and `bun test apps/api/tests/mcp`. Typecheck: `bun run typecheck`.
Runner: plain commands and rr vitest-ci. Worktree setup: `bun install --frozen-lockfile`.

## Spec

Deliver the reviewed [RFC 09](friction-improvements/09-drafts.md) at ranks 24, 25, 33 and 35. The reviewer needs to identify the saved batch after reopening without the transcript. Keep that experiment server-local. Exclude durable history, private working names, content deduplication and theme renames. The RFC received product and technical critiques before implementation.

## Contracts

Each T3 lane starts from local main 26662b02 and owns its feature tests. The landing branch covers the editor's second copy path, nonblocking starter-title advice in Publish and agent reports, documentation, title and copy integration and end-to-end tests. Copy the entire parsed project. Assistant records live separately. Preserve the existing atomic checks on destination IDs. Never navigate the active tab on behalf of an agent. The server and web lanes share the read-only response described below. New modules stay with the owning feature. Use the existing typed failures for operations, writes and HTTP responses. A failed summary read must never prevent opening or saving the chart.

## Phases

### Phase 1: Make and review an alternate
Scaffold: 46738f7b
Tag: friction-drafts-phase-1

Demo: Duplicate a chart, restore an archive with the same name and follow each distinct link. Ask an agent to produce a new headline, then edit the copy in one batch. Reopen after a manual edit and identify the batch. Check exports, keyboard access and both laptop widths.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/library/, apps/web/src/charts/library-actions.ts, apps/web/src/charts/library-actions.test.ts | RFC 09 | | opus | merged | t3/library-duplicate-title-links | Same-title library actions are distinct |
| b | M | apps/api/src/mcp/, apps/api/tests/mcp/, apps/api/tests/accounts/member-scope/, apps/api/tests/accounts/attribution/, apps/api/tests/helpers/mcp-client.ts | RFC 09 | | opus | merged | t3/mcp-duplicate-chart | Pinned copies preserve the full project |
| c | M | apps/api/src/file-store/, apps/api/src/routes/charts.ts, apps/api/src/routes/last-agent-edit.ts, apps/api/src/schemas/charts.ts, apps/api/src/app.ts, apps/api/tests/file-store/, apps/api/tests/routes/, apps/api/tests/http-store/, apps/api/tests/accounts/mode/ | RFC 09 | | opus | merged | t3/agent-edit-summary | Authorized readers get the latest safe batch |
| d | M | apps/web/src/editor/DocumentMenu.tsx, apps/web/src/editor/LastAgentEdit.tsx, apps/web/src/editor/last-agent-edit.ts, apps/web/src/editor/document-menu.browser.test.tsx, apps/web/src/editor/LastAgentEdit.browser.test.tsx, apps/web/src/editor/last-agent-edit.test.ts, apps/web/src/test/network/studio-server.ts | RFC 09 | | opus | merged | t3/last-agent-edit-dialog | Reopening shows the committed edit |

#### Lane a brief

QA 20 and QA 23. Own the library and its stored copy path. Keep duplicate opening the new chart but preserve the exact project title (including blank and rich titles), thumbnails and existing lock/notice behavior. Call reportLibraryDuplication(store: ChartStore, id: string) from duplicateChart after it saves, defined/exported in apps/web/src/charts/library-actions.ts alongside a small transient store-scoped way to read/dismiss it. The landing branch calls the same reporter for editor-initiated duplication. Identify the copy on return with a temporary Just duplicated marker and direct link. In ChartRow distinguish all title collisions, even before today, by short IDs extended to disambiguate shared prefixes, in visible links and accessible link/action names. Support copying the full safe chart URL. Rename the menu and dialog to Edit chart title, field Readers see this title, submit Save title. Permit deliberate blank. Keep themes unchanged. Use importProjectFiles created IDs for Just imported links/filter in the library, separate partial failures, reset on dismiss or subsequent import. Preserve later edits. Test storage and UI via library-actions.test.ts, LibraryScreen, locked-chart and backup-projects browser tests, including partial, collisions, new IDs, dismissal and same-name originals. Mutate prefix, ID resolution, stale import state, and labeling separately. Run bun run test -- apps/web/src/library apps/web/src/charts/library-actions.test.ts. I handle all e2e, editor, docs, integration tests and visual checks at 1024/1280.

#### Lane b brief

Product 4. Implement duplicate_chart in apps/api/src/mcp (duplicate-chart.ts plus tools.ts, share change-tools.ts parsing/checked applyCalls, use readInspection and saveChart) and related API tests. Require explicit id and positive revision, optional operations (nonempty when provided) and image. Independent of open tab. Use exact snapshot, preserving the full project by default, no rename, no new theme, no assistant or private content in receipt. Never echo private rows, query, sensitive labels or operation notices. Avoid leaking hidden data via errors. Use expectedRevision null with fresh ID, caller attribution, usual geometry handling and events. No open request. Return both links, IDs and revisions even if PNG fails. Explain snapshot timing and list_charts before retry in discovery. Exercise both protocol eras, untouched source, revised headline alternate, hidden data, recipe/style, map and sequence, no copied assistant, accounts attribution, stale and unreadable including deleted, invalid/forbidden or rejected batches, write failure/collision, after-save picture failure and edit after read. Mutate pin, new-only save, batch validation and post-save receipt. Run bun test apps/api/tests/mcp apps/api/tests/accounts/member-scope apps/api/tests/accounts/attribution. I handle docs, e2e, published API counts outside ownership and title warnings. Review: lane for public tool.

#### Lane c brief

Product 3 server. Implement a bounded volatile recent edit summary per file store on successful agent write only, outside saved metadata, projects, assistant records, backup and event wire. In file-store update at commit, clear on deletion, purge, external replacement/identity reuse and close. Keep across ordinary editor writes. Never retain raw labels, arguments, references or other data. Map known operation names to fixed safe descriptions, e.g. Changed the sort order, Edited the subtitle (use safe Chrome ref if available, otherwise Edited chart text), Added an annotation. Fallback for unknown. Sanitize and bound self-reported client. GET /_studio/v1/charts/{id}/last-agent-edit returns JSON {edit:null} or {edit:{revision:number,client:string,changes:string[]}} through authorized chart routes, no-store, validate active chart via caller's store first and use normal error envelope on denied/missing. FileStore extra method optional on RouteStore. No changes to SSE or chart format. Cover latest committed batch, replacement, safe text and unknown ops, personal saves, failed writes, delete/restore, restart/eviction, separate charts, authorization and route/schema. Mutate raw label leak, cleanup and personal overwrite. Run bun test apps/api/tests/file-store apps/api/tests/routes apps/api/tests/http-store. I own docs and integration across UI. Review: lane for authorized route.

#### Lane d brief

Product 3 editor. In DocumentMenu.tsx add a Last agent edit command for server-backed charts only, accessible even in viewer if safe. Open a dialog in LastAgentEdit.tsx that fetches GET /_studio/v1/charts/{id}/last-agent-edit via the standard authenticated server fetch path, when opened. Response JSON {edit:null} or {edit:{revision:number,client:string,changes:string[]}}. Identify the committed revision, label client as self-reported, show complete ordered descriptions. Empty reads show No recent edit available. Handle errors and malformed input, no stale detail after close, denied access, chart switch or re-open. Avoid document writes, assistant state or changes to Undo. Also visibly clarify the existing Name field in DocumentMenu with help Readers see this title while retaining its accessible name Name and existing behavior. Test real browser paths using existing server/MSW patterns (own editor and test/network/studio-server.ts), server only, safe empty, errors, transitions and no edits. Mutate client/changes rendering, wrong target, stale response and mode guard. Run bun run test -- apps/web/src/editor/document-menu apps/web/src/editor/LastAgentEdit plus your own files. The new server route is a sibling lane so isolate transport through repo network fixture. I verify real server and 1024/1280 layout. Do not edit editor/commands or navigation tests.

## Log

- Baseline at 26662b02. Both Duplicate actions changed the public headline. Publish showed the starter question with zero open checks. Captured library and Publish at 1024 and 1280 px.
- The four Opus lanes are merged. The editor and library copy the saved title unchanged. The Publish action focuses Title directly. The original canvas selection behavior keeps double-click editing intact. Verified with a real pasted Bar and a table.
- The server review found no blockers. Removed the redundant revision comparison and verified the whole summary after saving a newer revision by hand. Kept the contract limited to the batch revision. The dialog labels that revision explicitly and needs no second read or comparison to the latest chart.
- The MCP review found that a malformed project could echo a hidden field. The shared reader now withholds parser text for damaged files and only reports numeric writer versions. Discovery omits damage details. Verified the prior leak with invalid JSON, a hidden Manager column and an untrusted writer label.
- Previous deliveries through 26662b02 were pushed and verified on the live site. Standalone font tests still used the old caption. Pinned both measured file sizes at 8563035a and verified all 31 release tests. GitHub CI and Docker both passed on that push.
- The final review identified a filter that hid the original charts when the last imported chart was deleted. The active filter now depends on live IDs. After a partial deletion the count matches the remaining links. Large restores scroll above the controls. The chart count appears once even when a ZIP contains a default-theme entry.
- Fixed the copy log to start a fresh revision history, labeled the source link explicitly, documented the memory lifecycle and aligned the response schema and reader. Empty batches keep the last real edit. The second review confirmed the seven fixes and flagged the partial-deletion count corrected above.
- A real-server replay and independent screenshot review identified the sort, subtitle, annotation and revision without a transcript. See the [verification notes](friction-improvements/09-drafts.md#verification) for the user journeys and limitations.

## Verification

The distributed gate at `63f8146c` passed lint, typechecking, all 12,767 Vitest cases, 1,964 server tests, 174 editor Playwright cases and nine nested deployment cases. In each browser run the WebKit project skips the browser-independent policy assertion covered by Chromium. The five embed build tests and eight test layout checks passed separately.

The site job timed out waiting for the Linux host while the six CI shards were running. Ran the missing stage locally with `PORT_E2E=14322 PORT_ROUTES=18788`. The site check, deploy assembly, 125 site cases and 23 route checks passed.

The additional six-shard Linux run at `fa9886ee` had two timeouts during a View JSON click on a map. Both files passed on the same host at `63f8146c` with the library suite, using the React build from each affected shard. The development build passed 187 cases and the standard build passed 186. Neither the assertions nor the timeouts changed. The focused runs did not reproduce the full six-shard load.

All 31 release tests passed. MCP conformance matched both existing baselines, with 70 failed checks for 2026-07-28 and 26 for 2025-11-25. These counts describe pre-existing gaps.

The [tracker](friction-improvements/README.md) now counts 30 of 36 findings complete.

## Follow-ups

- No durable history is planned. If authors need the exact edits, current revision or time of an edit, validate those needs before expanding a record that is readable by everyone with chart access.
- Continue with [RFC 10, QA 13](friction-improvements/10-opendata.md#qa-13). Explain the required connections before a public-data request and make a pending chart resumable.
