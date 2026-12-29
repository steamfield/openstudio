# Plan: Safer OpenStudio editing and clearer chart handoffs

Completed 29 December 2026. The user approved merging, pushing and upgrading the Docker server after review.
Started: 2026-12-28. Timebox: none. Landing branch: deliver/qa-repairs.
Gate: `timeout 3600 rr gate`. Filtered tests: `timeout 1200 rr test <path>` or `timeout 1200 rr test-server <path>`. Typecheck: `timeout 1200 rr check`.
Runner: rr. Run the full gate once at completion per AGENTS.md.
Worktree setup: `bun install --frozen-lockfile`.

## Spec

Address the browser and MCP QA reports from December 28. Protect in-progress work when a person and agent share a chart. Explain what a first preview, import, export and agent read actually contain. Keep file formats, library storage, and operation ownership unchanged.

Assumptions: Use the browser's standard unsaved-changes dialog during a pending save. Preserve existing chart choices and publication policy. Keep imports additive and warn before committing a ZIP import into a populated library. No live deployment or configuration changes. The current code already guards human decisions and supports grouped assignments at creation. Verify those rather than duplicating older Docker fixes.
Error model: refuse ambiguous writes, keep the user's draft available, retain existing typed failures. Never disclose tokens or private rows. Use existing notices, dialogs and operation paths.

## Contracts (scaffold commit)

The editor passes the conflict revision it displayed through ChartSession.overwrite. No storage or wire changes. Independent browser regressions use renderStudio. Each lane owns its feature tests to extend alongside the current cases per .claude/rules/testing.md. Entry points and test cases below. For every changed case, run alone, show red before green and state the product mutation caught. Use rr, with timeouts. Read AGENTS.md, .claude/rules/testing.md, docs/test-map.md, DESIGN.md, ce:writing-tests and applicable references.

## Phases

### Phase 1: Protect edits and clarify what crosses chart boundaries

Scaffold: 51fda3ab850117536c4dd97323f3e2b9b97cee77
Tag: qa-repairs-phase-1

Demo: Run local mode with a chart, change source rows over MCP during typing, refresh during Saving, inspect a comparison, download a chart, and reimport a backup.

Inline work and test cases:
- apps/web/src/editor/autosave.ts, EditorNotice.tsx, state/overlayReducers.ts, charts/chart-session.ts and existing save/conflict tests. Owner beforeunload guards unsaved and in-flight work, clears after save, leaves viewer and clean loads alone. Preserve pagehide and route flushing. Explain both whole-version consequences, distinguish another conflict on retry by revision or clear message. Ensure the revision approved for overwrite is the one displayed. Leave the OpenData redirect covered like any external navigation. No merge algorithm.
- apps/api/src/mcp/publication-summary.ts and map-boundary-loading tests. Describe unattached geography as an unchecked embed, point to Publish, avoid claiming unavailable for configured downloads. Never load geography during read. Keep actual blocked states distinct.
- apps/api/src/accounts/guard.ts and account tests. Missing or revoked MCP agent credential gets a safe agent-token remedy with unchanged 401 and code, leaving browser sign-in errors and authentication decisions unchanged.
- Check current human edit approvals and wide grouped creation. Exercise both RFC examples through local MCP. No server deploy.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/steps/data/DataGrid.tsx, apps/web/src/steps/data/grid/, apps/web/src/steps/data/grid.browser.test.tsx, apps/web/src/steps/data/cell-errors.browser.test.tsx, apps/web/src/steps/data/DataStep.tsx, apps/web/src/editor/live-grid.browser.test.tsx | editor/autosave.ts | grid and live changes | opus | merged | deliver/qa-repairs-1a | An outside change cannot retarget a draft |
| b | M | apps/web/src/library/ImportProjects.tsx, apps/web/src/library/BackupStrip.tsx, apps/web/src/library/LibraryScreen.tsx, apps/web/src/library/useLibraryBackup.ts, apps/web/src/library/backup.test-support.tsx, apps/web/src/library/backup-projects.browser.test.tsx, apps/web/src/library/backup-themes.browser.test.tsx, e2e/backup.spec.ts, e2e/support/backup.ts, e2e/social-sizes.spec.ts, e2e/theme-files.spec.ts, apps/site/src/demo/editor-look/DatasetDetail.tsx, apps/site/src/demo/editor-look/DatasetDetail.browser.test.tsx, apps/web/src/opendata/, apps/web/src/library/FindDataScreen.browser.test.tsx, apps/web/src/library/NewChartScreen.browser.test.tsx | charts/import-projects.ts | library and public data | opus | merged | deliver/qa-repairs-1b | Copies and waiting drafts are explicit |
| c | M | apps/web/src/editor/DocumentMenu.tsx, apps/web/src/editor/document-menu.browser.test.tsx, apps/web/src/editor/commands/commands.ts, apps/web/src/editor/editor-notice.browser.test.tsx, apps/web/src/editor/notice-tone.browser.test.tsx, apps/web/src/test/data-step.ts, apps/web/src/library/library-download.ts, apps/web/src/library/LibraryScreen.browser.test.tsx, apps/web/src/charts/project-filename.ts, apps/web/src/charts/project-filename.test.ts, apps/web/src/steps/publish/ImageSection.tsx, apps/web/src/steps/publish/ImageSection.browser.test.tsx, apps/web/src/steps/publish/ImageSectionMeasurement.browser.test.tsx, apps/web/src/steps/data/DataToolbar.tsx, apps/web/src/steps/data/columns.browser.test.tsx | editor/commands/image-export.ts | downloads and rename | opus | merged | deliver/qa-repairs-1c | Names, CSV scope and SVG size are clear |
| d | M | apps/web/src/steps/visualize/, apps/web/src/editor/canvas/ | chart-type/ValuesPicker.tsx | first preview | opus | merged | deliver/qa-repairs-1d | Authors see the plotted value and comparison route |

#### Lane a brief

Goal and interface: Keep DataGrid's local draft bound to the original observation. Use its GridEditing context and the existing warning notice. Do not change operations.
Entry points: typed, Enter, double-click, commit, blur, invalid input, read as text, Escape, remount, re-render after an external project change.
Behavior and test cases: while editing Jan Bus, replace data in reverse order externally. Pressing Enter or blurring cannot commit to May. Renaming the active column or dropping the row must not silently lose the text. Require the same index, row ID, original row values and column identity to continue (IDs can change on replace). Keep typed text in a grid warning or existing command warning on invalidation, even for an empty grid. Avoid suggesting the old index. Conflict actions render independently via saveStatus. Cover concurrent notices. Guard a dirty, focused cell via beforeunload during editing in the grid itself. Preserve editing across unrelated note changes and ordinary valid edits. Never resubmit a stale rejected draft. Suppress no genuine validation errors.
Mutations: using only row index and key, losing the draft on unmount, or dropping every draft on unrelated updates must fail. Exercise real external writes per live-change tests.
Done when: filtered grid and live tests and rr check pass.

#### Lane b brief

Goal and interface: Explain additive restores and dataset drafts before committing. Preserve importFiles and DatasetDetail onUse behavior.
Entry points: ImportProjects file trigger through LibraryScreen, bulk ZIP selections, new chart, library and in-chart dataset details.
Behavior and test cases: for a ZIP into a populated library warn that charts and projects are added as copies even on repeat. Allow cancel before writes and explicit continuation. Use actual chart/project inventory independent of active filter, including examples, trash and archived projects. Treat unknown inventory conservatively. Confirm a mixed selection once. Describe charts and projects as copies and identical themes as skipped. Empty library and ordinary JSON imports keep working. Use "Import copies" to proceed. Update existing ZIP round trips to choose it where needed. Use existing dialog patterns. State plainly next to Use this dataset that it creates an empty draft, what setup retrieves rows and how to paste without connecting. Keep the label, update the site lookalike and its copy test too. Respect pending and error paths.
Invalid inputs: leave existing malformed file, refusal and disabled paths intact. Never bypass limits.
Mutations: writing before confirmation, silent repeated import, and implying immediate data must fail.
Done when: filtered backup and dataset tests plus rr check pass.

#### Lane c brief

Goal and interface: Improve document naming and download descriptions using existing rename, project serialization and filename conventions.
Entry points: DocumentMenu name Enter commits and closes once, preserving Escape, blur, IME and viewer semantics. Normal document and library project downloads use sanitized title.studio.json with safe fallback. Preserve emergency recovery and raw exports. DataToolbar explains Published data as CSV excludes internal row IDs without changing output. Publish size label rounds fractional SVG values sensibly without changing SVG bytes or raster math.
Behavior and test cases: Enter persists, Escape discards, title with punctuation yields a usable filename, both download entry points agree, working and clean CSV choices are distinct, fractional SVG labels are bounded. Update owned tests for intentional label or filename changes. Report other callers.
Invalid inputs: empty titles use existing fallback, unchanged failures stay visible.
Mutations: ignoring Enter, hardcoded normal filename, raw fractional display and missing CSV hint must fail.
Done when: relevant document, library, data and image tests plus rr check pass.

#### Lane d brief

Goal and interface: Explain a default single-measure preview and expose the existing comparison path from Refine. Use current assignment and ValuesPicker eligibility, without changing saved charts, defaults or exports.
Entry points: Visualize via header and existing inspector routes, Refine for bars and columns, changing fields, chart types and series. Reuse the comparison control for two measures with the label "Showing 2023" for the 2023 fixture. No overlays in the exported visualization.
Behavior and test cases: with Month, Bus, Rail identify Bus and surface a route to compare Rail. After comparison show both and remove stale hint. More than two numeric columns must not silently pick the wrong pair. Single-measure, hidden or ineligible columns do not show a misleading prompt. Keep viewer protection.
Mutations: always recommending comparison or omitting active value must fail.
Done when: filtered visualization tests plus rr check pass.

## Log

Base e7895251. Both reports are in the user's Downloads directory. Docker 0bffab50 predates local fixes for explicit title acceptance, assignment and the operation index.

Critique decisions:
1-2. Accept conservative identity, recoverable warning and dirty-input protection. saveStatus renders both conflict actions independently even if a command warning appears.
3-6. Expand ownership, pin revision, distinguish configured themes and clarify what the already-mentioned draft lacks. Include pending edits on external navigation.
7. Keep one phase. Each change shares only existing interfaces and smaller copy changes fit the capability that owns the surface. Demo also covers rename, CSV, SVG, public data setup, token refusal and reading a map.
8. Keep token copy inline. No change to auth policy, wire status or code. Require the final reviewer to check it specifically.
Repo rules put feature regressions alongside existing cases in their own files. Protect the new scaffold assertions. Add more cases before implementation in each lane, red first.

Inline results. The new tests failed on the original implementation for dropped reload protection, the browser-oriented token refusal, the map summary, missing revision and an overwrite at a later revision. 93 web cases and 61 API cases passed. Chrome confirmed the unsaved warning, MCP title protection, two successive conflicts and explicit overwrite. A local accounts token listed tools and returned the expected 401 once revoked.

Lane b. Confirm any eligible ZIP selection once, including a themes-only ZIP, since contents are read after confirmation. Oversized selections still go straight to refusal. Extended the server theme test and closed a second-import race found during review. An isolated held list request reproduced a missing confirmation until the library also considered the most recent addition. The merged tests passed (91). Chrome confirmed the dialog, cancel and repeat import, and that setup text fits above the public dataset button at 1200 by 917.

Lane c. Shared the chart title slug between normal downloads and kept recovery files unchanged. Enter respects IME confirmation. SVG labels alone round to whole pixels. Chrome verified rename, CSV scope and a 320 by 468 label for a 320 by 467.75 viewBox. The first title test mutation (hardcoded openchart) failed all three rows. A 196-character Japanese headline yielded a filename over 600 bytes. Limited the stem to 60 Unicode code points as in backups, tested the suffix and separator at the cap. The merged tests passed (104).

Lane a. Kept a draft only against a matching observation and moved focus outside the cells after a mismatch. Isolated recovery text in the editor so a conflict, loading the newer revision, or losing the lock cannot remove it. Each of those cases first failed without the extra protection. A 3,000-character input overflowed the window until the recovery notice wrapped and scrolled. Chrome reproduced the original reorder and continued typing without altering May or January, and an unrelated title change preserved a focused edit. 89 focused tests passed. The commit-time check uses current editor state as well as the rendered table. The brief interval between store dispatch and React render is not independently simulated.

Lane d. Refine now names the plotted measure and offers the same comparison as Chart type. Skip profiling other chart types and reuse results while the project is unchanged. The integrated tests passed (39), including both large-list cases that timed out under load during development. The keyboard case also timed out without this change.

Chrome confirmed Visualize opens Refine after creating a chart from the library. Grouping Bus and Rail produced ten plotted values, also read over MCP. With Ferry added, the picker offered Rail and Ferry, and choosing Ferry plotted Bus and Ferry.

Final review. Accepted all three findings. The Publish conflict test holds the events stream and verifies that keeping revision 2 leaves the whole stored revision 3 intact. Dropping the approved revision from autosave failed that test. Both rejected and interrupted cell text now travel to the library in memory, outside browser history. A projects-only ZIP bypassed confirmation until inventory counted as unknown during refresh. The new cases failed without the changes. All 61 affected tests and rr check passed. Review also confirmed the MCP response changes only its static text, preserving the authentication checks, status and error code.

Fix review. The publish test and the project refresh guard held. Both new draft issues reproduced in tests. The library’s single notice could mix names and values on two successive chart exits and show a dismissed draft again. Kept unfinished cells per library in memory, independent of history and other notices. Both tests passed alone, and 42 cases passed together. In Chrome, MCP opened District trips while First preview had rejected 18x. Rejecting 54z on the new chart produced two separate warnings on return to the library. Each dismissed independently and neither returned on the next visit.

Large-list checks. Linux reproduced an initial render stall even with one worker. A Chromium CPU profile spent 17.9 seconds in OpenChart's shapedWidth, measuring numeric SVG labels again after a restyle. Keep the 1,200 distinct bars and the full order, dialog, focus and Undo assertions. Use letter-coded districts and a rate with a bounded number of labels to separate sorting from numeric text shaping. Forcing the hidden panel to mount and ignoring the reordered list each failed its case. Both cases passed separately and five times together on Linux.

The full gate passed ten of twelve jobs on 4cf75659. Four assertions exposed an extra unsaved-cell warning alongside the existing repeat-category recovery. Let an operation that already holds the refused edit for retry keep it. The accounts process test for removed credentials also needed the MCP sentence. The 70 affected browser cases and the process test then passed, as did lint and both typechecks.

Verification at qa-repairs-phase-1 (1b3ef7ae). The two failed jobs passed in full after correction (8,352 Vitest and 3,147 server tests). The independent Linux CI split then passed all 14,678 tests across twelve shards. The release suite passed all 39 tests, and Docker passed 16 tests per architecture on arm64 and amd64. Both MCP protocol baselines matched, including their existing 70 and 26 failed checks. In Chrome against the tag, Average resolved a repeated year to 15 without a stale warning. One Undo restored the original three dates and values after reloading.

The final review used the ce:writing-tests references for TypeScript and React, TypeScript waits, reviewing tests, flaky tests and slow tests. All 18 targeted checks passed, including importing 1,200 numeric county codes, choosing Bar and undoing, as well as sorting 1,200 districts by keyboard.

## Follow-ups

Explicitly choosing Bar for a very large table of unique numeric labels can still be slow in OpenChart 10.0.0. The automatic suggestion already chooses Table above 50 categories. The sorting fixture change does not speed up the renderer.
