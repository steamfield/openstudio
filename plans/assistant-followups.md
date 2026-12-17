# Plan: Assistant follow-ups

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-17. Completed: 2026-12-17. Timebox: none. Landing branch: deliver/assistant-followups.
Gate: `rr gate` plus embed build. Filtered tests: `bun run test -- <path> -t <name>`. Typecheck: `bun run typecheck`.
Runner: plain commands locally and rr across hosts.
Worktree setup: `bun install --frozen-lockfile`.

## Spec

The assistant should quickly suggest a chart for a small table, let an author dismiss a failure while keeping finished charts, and render reply tables within the panel. A follow-up such as “is there more data than one year here? I want to show the trend” on a chart imported from OpenData should query its source and offer a replacement for review. A regular edit still edits the chart. No changes to file formats, the editor's empty-chart request invariant or automatic publishing.

## Contracts (scaffold commit)

The session exposes dismissCandidateError() and the coordinator wires it to the candidates controller. The scaffold installs micromark-extension-gfm-table and mdast-util-gfm-table with unified types for react-markdown. The shared reply loop, candidate budget and OpenData handoff are integrated inline in the landing worktree since both capabilities use the same loop and session. Ordinary typed suggestions keep the full editing toolkit. For the default button, offer only start_candidate, chartType_choose and text_set, ask for a batch and finish on a usable selection without a prose round trip. Limit to four turns, use validated candidate title and caption for chart text and avoid inventing rows from column ranges. Keep applied edits behind picking a chart.

Offer an edit-mode tool only on charts with OpenData provenance. It hands a request for additional data to the existing isolated find-data tools. Keep saved SQL and parameters out of normal chat, send them as untrusted context for the data request only. Preview the tool in What is sent. Use the current key, preserve setup and retry, and require a Send after reconnect. This revision belongs to the session, separate from the empty-chart request. Show Back to chat. Invalidate on project change, record replacement or disposal, guard ownership and abort. On acceptance use data.importOpenData with keepExtra for new columns, retaining chart mappings and recording one undo step. Keep the old chart on refusal. Clear stale candidates and follow existing import resets. Keep original search and chart edits independent. Test the full network flow, saved origin, missing key, cancel, stale result, replacement, undo, and no new capability for ordinary charts.

### Integration ownership

The landing branch owns packages/assistant/src/{loop,tool-execution}.ts and the web assistant controllers. The compact suggestion path uses session-candidates.ts after lane a lands. next-step.browser.test.tsx and the candidate limits tests cover single-batch selection and exhaustion. The web assistant's session-reply.ts starts the handoff on completion. assistant-preview.ts includes its tool in the disclosed request. session-find-data.ts owns the session request and find-data-run.ts supplies the query to the isolated model. AssistantPanel and FindDataPanel expose cancellation. find-data-import-handoff.browser.test.tsx covers acceptance, the exact Use OpenData data undo label, missing charted columns, edits while reviewing and connection loss. The revision exclusively owns the composer until exit. An edit invalidates a pending result. Keep existing findDataEndingCopy and key recovery, and show replacement refusals as given with a chance to revise the query.

## Phases

### Phase 1: Follow up on an imported chart
Scaffold: a2d6d2473265b3257014f5b14600e32fccf3b89d
Tag: assistant-followups-phase-1

Demo: Accept public data, suggest charts, dismiss a limit, ask for more years, review and undo.
Test cases: empty and partial failure dismissal with draft intact, Markdown headers and cells and overflow, default suggestions stop after successful batch, chat to revised data and undo, stale import and reconnect.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | S | apps/web/src/assistant/NewChartSuggest.tsx, apps/web/src/assistant/session-candidates.ts | contracts, apps/web/src/ui/Notice.tsx | apps/web/src/assistant/new-chart-suggest-failures.browser.test.tsx | opus | merged | deliver/assistant-followups-1a | warning can be dismissed |
| b | S | apps/web/src/assistant/ReplyText.tsx | contracts, DESIGN.md | apps/web/src/assistant/reply-text.browser.test.tsx | sonnet | merged | deliver/assistant-followups-1b | table fits the panel |

#### Lane a brief

Use Notice.onDismiss and implement the controller's dismissCandidateError(). Clear only the error and associated detail, retry, tone and body if finished choices remain. Otherwise close the entire suggestions section. Restore composer focus via onClear without losing the draft. Allow dismissal during chat, never stop an active reply. No effect for a disposed session or absent error. Leave Clear suggestions, pick, retry, copy and run logic alone. Check mutations removing onDismiss and clearing all finished candidates. Run the named browser test file. The coordinator already took the before screenshot and handles visual checks.

#### Lane b brief

Enable Markdown tables in ReplyText via micromark-extension-gfm-table and mdast-util-gfm-table with unified types. Use semantic table elements with column headers and a locally scrollable frame named Reply table (group). Respect explicit alignment and style for narrow panel and dark mode with existing tokens. Keep raw HTML inert, images disabled and code blocks unchanged on streaming and settled replies. Check mutations disabling the plugin and removing local overflow handling. Run the named browser test file. The coordinator already took the before screenshot and handles visual checks.

## Log

Plan review clarified the two lifecycles, refusal and label checks, the shared loop ownership and the need for a table-only Markdown plugin. Pick failures and limit warnings use the same dismissal control. The inline changes share a loop and session, so the integration stays on the landing branch.

The author requested merge, cleanup and push after verification. Base 536cd61e.


The default action also offers a locally generated gallery choice if the model hits its limit or finishes without a usable suggestion. It shows the reason and leaves the original chart untouched. Typed requests keep their existing tools for more involved transformations. The browser suite now prebundles the two Markdown table dependencies to prevent a reload on first use.

Acceptance uses the existing replacement operation. If a mapped field went missing the author gets its refusal and can revise the proposal. A change to the project drops a pending replacement. Only an attachment of the same project's map boundaries is exempt.

The final review requested coverage for returning to a populated chart after sign-in. The browser case verifies that the editor restores the request without a model call, leaves the original rows visible and waits for Send. The same review found that a metadata lookup could replace the author’s source credit. A plan for the same dataset now retains the existing credit text. When the chart has no credit, accepting OpenData still adds the required provider credit. A mixed request explains that the assistant left the other chart edits unapplied. New conversation drops a pending review. The sharing controls distinguish public previews from current chart rows.

The follow-up review confirmed the fixes. Its concern about missing viewer coverage is covered by the existing “shows the editor import refusal” case in find-data-session-endings.browser.test.tsx. That test caught a silent early exit. The editor now returns its own viewer refusal again. The fallback for a text-only answer, dismissal while a reply runs and the same-source credit behavior all have regression cases.

Manual check at 1280 by 900 used a saved EIA chart with four source rows from one year. The browser replayed a model handoff and fresh OpenData results from a real public query for three years in Alabama. The 12-row replacement was visible for review before acceptance. Accepting added a Year column, the default suggestion chose a grouped line chart in one response and two Undo actions recovered the four-row chart. The 319-pixel assistant panel kept wide Markdown tables within their own scrolling frame. The live model used in the report was not available for a latency comparison.

Only chart operations in a mixed batch trigger the note about deferred edits. With no numeric column, the gallery can have no suggestion. A browser test checks the explanation, retry action and unchanged chart in that case.

Verification covered the full gate in separate commands after the shared runners hit queue limits. Lint reported two existing site warnings. Type checking, the site check and embed build passed. The full Vitest halves passed 5,595 and 7,187 tests. All 1,964 server tests passed. The editor and nested deployment checks passed 174 and 9 tests respectively, with the usual duplicate policy check skipped in WebKit. Site build, desktop and mobile, and route checks passed 101, 125 and 23 tests respectively.

The extra six-shard Linux run timed out on ten map and account cases in eight files. All 44 tests in those files passed in a single-worker run and in five consecutive runs on Linux at two workers. No timeout or assertion was relaxed. Under load the local run also timed out on mount and embed tests. Both files passed on one worker and in the full halves. The server watcher test passed five times separately and in the full server suite.

## Follow-ups

Model latency still depends on the chosen provider. The default suggestion limit bounds the number of requests, not provider response time.
