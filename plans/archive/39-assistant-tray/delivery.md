# Plan: Assistant tray repairs

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.4.0/shared/scripts/plan_graph.py
Started: 2026-12-29 10:20. Timebox: none. Landing branch: deliver/assistant-tray.
Progress: done. All five phases are on main. Astra agents tested four builds by hand on staging, the last being `920f421e`, and the release blockers they found are fixed.
Gate: `rr gate`, then `rr vitest-ci` before the merge to main. Filtered tests: `rr test <path>`, `rr test-server <path>`, `rr e2e <path>`. Typecheck: `rr check` (lint and typecheck).
Runner: `rr` for every test, lint and typecheck run, by the orchestrator and by lanes.
Worktree setup: `bun install --frozen-lockfile`.
Suppressions: test.fixme, waitForTimeout

## Spec

Repairs the 21 findings in [the product plans](README.md) as designed in [the RFCs](../technical/39-assistant-tray). The product plan and RFC section named in a brief are that lane's specification. This file adds order, ownership and the contracts between lanes.

In scope: C1–C3, S1–S3, D1–D3, G1–G3, E1–E3, A1–A6.
Out of scope: server enforcement of row policy, engine color overrides for category palettes in dark mode, cross-device drafts, server-side sharing defaults, portable project format changes.
Error model: core refusals are typed (`OperationInputError`, `OperationRefusedError`) and shown as written. Compatibility failures of a proposed import are results, not errors. Provider and network failures keep Retry. Unexpected failures show the existing fixed sentence and log only the error class. Permission refusals carry a `rowsWithheld` code, never matched by text.

Execution: Codex Astra delegates write the code and tests. The orchestrator writes contracts and briefs, checks and merges, and exercises the result. The user authorized the merge to main, the push that deploys, and cleanup on 2026-12-29.

Assumptions, which the user can override:

- S3 ships the RFC's proposal: a personal "Share rows for public OpenData charts" default, on this device, initially off and set once. Existing charts never change with it. Private and mixed data ask per chart.
- Open decisions in the RFCs take their proposed defaults.
- A single original consent return with a real account needs the author's OpenData login. The simulated two-site exchange stands in until then.

## Contracts (scaffold commit)

    packages/core/src/opendata/
      source-facts.ts      derives period and source facts from a project's origin and rows; pure
      accepted-source.ts   fingerprints the exact query and rows a member accepted; pure
      import-plan.ts       dry-runs direct, line and table imports and lists what each changes; pure

`sourceFacts` takes `accepted`, true only when the member's record matches `acceptedSource(project)`. Without it a saved filter is reported as unverified and supports no claim. Observed coverage comes from rows and needs no acceptance.
`planImport` returns calls and consequences. It never commits. The web session recomputes it at acceptance and commits the calls through the one writer.

## Phases

### Phase 1: connection return and the core rules (MVP)

Demo: an accounts deployment returns from a cross-site consent to the same waiting draft. Core tests show the I2, R and U cases.
Scaffold: fcba110938d999bbc3c6bfd24270eccd2c306a13
Tag: assistant-tray-phase-1
Test cases: the "Testing" lists in RFCs 39.1 (C1, C2), 39.4 (import-plan), 39.5 (E1, E2) and 39.6 (A2 core), one case per rule.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/accounts/guard.ts, apps/api/tests/accounts/mode/accounts-mode-guard.test.ts, apps/web/opendata-callback.html, apps/web/openrouter-callback.html, apps/web/src/opendata/opendata-callback.ts, apps/web/src/opendata/connect.ts, apps/web/src/opendata/connect-keys.ts, apps/web/src/opendata/connect-names.ts, apps/web/src/opendata/useConnectOpenData.ts, apps/web/src/opendata/connect-attempt.ts, apps/web/src/opendata/connect.browser.test.tsx, apps/web/src/opendata/use-connect-opendata.browser.test.tsx, apps/web/src/assistant/keys/, apps/web/src/assistant/FindDataPanel.tsx, apps/web/src/assistant/assistant-copy.ts, apps/web/src/assistant/find-data-panel-connect.browser.test.tsx, apps/web/src/assistant/find-data-setup-steps.browser.test.tsx, apps/web/src/library/FindDataScreen.tsx, apps/web/src/opendata/find-data-search-connection.browser.test.tsx, e2e/opendata-connect.spec.ts, e2e/support/accounts.ts, docs/test-map.md, apps/web/src/assistant/AssistantPanel.tsx, apps/web/src/assistant/session-find-data.ts, apps/web/src/assistant/assistant-session.ts, apps/web/src/assistant/find-data-session-endings.browser.test.tsx, apps/web/src/assistant/find-data-session-plan.browser.test.tsx, apps/web/src/assistant/find-data-session-ownership.browser.test.tsx, apps/web/src/assistant/find-data-import-handoff.browser.test.tsx, apps/web/src/assistant/find-data-setup-details.browser.test.tsx, apps/web/src/opendata/find-data-search-signup.browser.test.tsx, apps/web/src/opendata/useConnectStatus.ts, apps/web/src/opendata/useConnectReturn.ts, apps/web/src/test/opendata-connect.ts | RFC 39.1 | | astra | merged | deliver/assistant-tray-1a | connection tests pass |
| b | M | packages/core/src/opendata/source-facts.ts, packages/core/src/opendata/source-facts.test.ts, packages/core/src/opendata/source-coverage.ts, packages/core/src/opendata/source-filter.ts, packages/core/src/opendata/source-filter.test.ts, packages/core/src/opendata/accepted-source.ts, packages/core/src/opendata/accepted-source.test.ts, packages/core/src/opendata/query-outline.ts, packages/core/src/opendata/sql-tokens.ts, packages/core/src/assistant/context.ts, packages/core/src/assistant/context-source.test.ts, packages/core/src/assistant/figures.ts, packages/core/src/assistant/period-claims.ts, packages/core/src/assistant/figures.test.ts, packages/core/src/assistant/figures-periods.test.ts, packages/core/src/assistant/suggest.ts, packages/assistant/src/tool-execution.ts, packages/assistant/src/loop-figures.test.ts, packages/assistant/eval/operation-runner.ts | RFC 39.5 | | astra | merged | deliver/assistant-tray-1b | source and figure tests pass |
| c | M | packages/core/src/opendata/import-plan.ts, packages/core/src/opendata/import-plan.test.ts, packages/core/src/opendata/import-consequences.ts, packages/core/src/opendata/import-consequences.test.ts, packages/core/src/opendata/import-line.ts | RFC 39.4 | | astra | merged | deliver/assistant-tray-1c | import-plan tests pass |
| d | M | packages/core/src/operations/refine-color-spec.ts, packages/core/src/operations/refine-colors.ts, packages/core/src/operations/refine-colors.test.ts, packages/core/src/operations/refine-colors-exact.test.ts, packages/core/src/series-style.ts, packages/core/src/exact-color.ts, packages/core/src/refine/color-controls.ts, packages/core/src/refine/controls.ts, packages/core/src/refine/round-trip.test.ts, packages/core/test/fixtures/refine-inputs.ts, packages/core/src/assistant/tool-specs/colors.ts, packages/core/src/assistant/tool-specs/refine-group.test.ts, packages/core/src/render-report/chart-diagnostics.ts, packages/core/src/operations/refine-legend-labels.ts, packages/core/src/chart-types/carry-over.ts, packages/core/src/chart-types/carry-over.test.ts, apps/web/src/steps/visualize/refine/, apps/web/src/editor/commands/exact-color-output.browser.test.tsx, apps/api/src/file-store/agent-edits.ts | RFC 39.6 A2 | | astra | merged | deliver/assistant-tray-1d | color tests pass |

#### Lane a brief

- Goal: C1 and C2. A cross-site return finishes in the originating draft, and the wait explains itself.
- Interface: RFC 39.1 "C1 · a public callback page", "C1 and C2 · one owner per attempt", "C2 · guidance without guessing", plus open decision 1 for `/openrouter-callback.html`. Keep `useConnectOpenData`'s returned names so its callers compile; put attempt identity in `connect-attempt.ts`.
- Behavior: only exact GET paths `/opendata-callback.html` (and `/openrouter-callback.html` if the same test shows it failing) are public in accounts mode. Waiting shows “Finish connecting in the OpenData window. If you closed it, open it again or paste a key.” with Open again, Paste a key instead and Cancel. An attempt is bound to library, member and draft, checked before exchange and again inside the vault write. An older attempt never replaces a newer key and reports “OpenData is already connected.” Never poll `popup.closed`.
- Entry points: popup start, same-tab start and return, Cancel, Open again, pasted key, Disconnect, sign-out, chart exit and unmount, in the assistant panel and in `FindDataScreen.tsx`; both the remembered and the tab-only vault branches, including the tab-only branch's delete of the remembered record.
- Invalid inputs: missing, foreign and replayed state, denial, a missing code, a corrupt saved resume, a vault record with no `connectedAt`, expired workspace login.
- Mutations: publicPage matches by suffix or allows POST; the attempt check runs only before the dynamic import; the comparison runs outside the write transaction; pasting a key does not end the waiting attempt.
- Decisions already made: keep `SameSite=Strict`, PKCE, state checks and hashed assets behind the guard. No timer.
- Out of scope: C3, any change to what Send does.
- Done when: guard test, the browser tests above and `rr e2e e2e/opendata-connect.spec.ts` pass, with the two-site test using genuinely different sites (not ports). If the module script cannot load on that return, make the callback page self-contained under the existing script policy.
- Review: lane, because it is authentication.

#### Lane b brief

- Goal: E1 and E2 in core. A verified period reaches chat and candidates, and a mapped year heading is valid in chart text.
- Interface: `sourceFacts`, `periodYears` and `acceptedSource` exactly as stubbed. `buildContext` gains an option saying whether the source is accepted; default is not. `checkFigures` gains the operation name, text field and proposed mapping it needs; `tool-execution.ts` passes them for every operation in `DRAFTING_OPERATIONS`, for candidates and for suggestions.
- Behavior: RFC 39.5 sections E1 and E2 in full, including both tables. Context carries facts, never SQL or parameters. When a period is unavailable the context says the assistant cannot determine it and must not say the dataset has none.
- Entry points: ordinary reply, candidates, suggestions, batches, and every drafting operation; wide data, long data and maps' `points`.
- Invalid inputs: comments, strings, aliases, OR, NOT, joins, subqueries, set operations, WITH, conflicting and noncontiguous filters, exclusive bounds, invalid dates, unbound parameters, origins whose rows were substituted.
- Mutations: an OR condition verifies a period; an unaccepted filter supports a claim; removing every occurrence of a year instead of the accepted one; a year cell of 2024 supports “sold 2024 units”; the check uses the current mapping when a batch changes it.
- Decisions already made: “2024 sales” is refused with the suggestion “sales in 2024”. Display “Year: 2024”, never “survey year”.
- Out of scope: showing facts in the UI, `compare_values`, saving acceptance to the record.
- Done when: core and assistant tests above pass, and existing figure and context tests still pass unchanged apart from cases the RFC reverses.

#### Lane c brief

- Goal: G2's core. One pure plan says what each way of importing a result would do.
- Interface: `planImport` as stubbed.
- Behavior: RFC 39.4 "G2 · one plan for review and commit", options 1 to 3 and the consequence diff. Direct, then table → import → line, then table → import, through `applyOperation` one call at a time, collecting every notice. The I2 bar with a “Highest” note and 15 rows must report `Removes the note “Highest”`.
- Entry points: a chart, a table and a map as the current project; saved social layouts, whose `SocialLossError` lists sizes and the exact resets.
- Invalid inputs: no usable time field, one period, duplicate group/time pairs, a numeric year as the only number, several equal measures or groupings (no guess; the line option is absent), blank years, unattached map boundaries, an unexpected failure.
- Mutations: only the last notice kept; the line option offered with one period per group; the original project mutated; a lost size layout omitted from consequences.
- Decisions already made: never suggest summing or averaging. No new operation.
- Out of scope: the web session and card.
- Done when: import-plan and consequence tests pass with whole-result assertions, and the tests commit the returned calls through `applyOperations` and get the planned project.

#### Lane d brief

- Goal: A2's operation. “Make just South orange” changes one bar in both themes.
- Interface: `colors.setSeriesColor` input gains optional `preserveOthers: true`. Export from `exact-color.ts` a pure `otherMarksChange(before, after, names)` that compares compiled light and dark fills of marks not named; a later phase uses it to guard assistant color calls.
- Behavior: RFC 39.6 "A2" in full. With the flag on a one-color bar or column, write or update a condition for that category. Keep sort, marks, labels and the absent legend. The label stays `Set the South bar color to #ff8800`. A chart already colored by category refuses the flag with a sentence offering Highlight.
- Entry points: set again, reset, single color, palette, color field, by value, highlight, chart type change, legend labels, the Refine reader and its reset, `agent-edits.ts`, assistant and MCP schemas.
- Invalid inputs: `preserveOthers` not a boolean, an absent category, a line or arc chart, a duplicate category name.
- Mutations: the flag's default is true; a repeated edit drops an earlier category's condition; Highlight silently drops conditions; Refine reads a conditional color as one color.
- Decisions already made: omitted flag behaves as today everywhere.
- Out of scope: the assistant's review prompt, engine changes. If preview, image export or embed does not draw the condition, stop and report with a reproduction.
- Done when: core tests pass, and one browser test compares real fills in preview, exported image and embed in light and dark.

### Phase 2: recover, review and retarget

Demo: a refused import offers a line or table instead of Retry. Back to chat keeps the review. A withheld-rows failure offers Share once and retry. An empty draft can choose a dataset again. “Rename this column” works.
Scaffold: d495ff382132175f5d30d9535b342b3754fc110d
Tag: assistant-tray-phase-2
Depends on: phase 1
Test cases: the "Testing" lists in RFCs 39.3 (D3), 39.4 (G2 web), 39.2 (S2), 39.1 (C3) and 39.6 (A1), one case per rule.
Seams the scaffold adds, so lanes don't share `AssistantPanel.tsx` or `session-reply.ts`: `useRequestTarget`, `targetRefusal` and `targetProblem` in `assistant/request-target.ts` (lane d); `useDatasetChoice` in `opendata/DatasetChoice.tsx` (lane c); the retry option `shareRows`, `keepRowsOff` and the `needs: 'rows'` transcript field (lane b); `host.sourceAccepted()` and the record's `acceptedPublicSource` (lane a saves it at acceptance). `reply.rowsRevoked()` runs from the session's sharing check when rows stop being allowed (lane b fills it in). A `targetProblem` ends the request as a failed reply without calling the model. `keepRowsOff` throws until lane b writes it.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/assistant/session-find-data.ts, apps/web/src/assistant/session-host.ts, apps/web/src/assistant/data-review.ts, apps/web/src/assistant/data-review-copy.ts, apps/web/src/assistant/ImportOptions.tsx, apps/web/src/assistant/ReviewResult.tsx, apps/web/src/assistant/AssistantPanel.tsx, apps/web/src/assistant/assistant-session.ts, apps/web/src/assistant/FindDataPanel.tsx, apps/web/src/assistant/DataPlanCard.tsx, apps/web/src/assistant/open-data-revision.ts, apps/web/src/assistant/open-data-revision.test.ts, apps/web/src/assistant/find-data-session-plan.browser.test.tsx, apps/web/src/assistant/find-data-session-ownership.browser.test.tsx, apps/web/src/assistant/find-data-session.test-support.tsx, apps/web/src/assistant/find-data-panel-plan.browser.test.tsx, apps/web/src/assistant/find-data-final-review-plan.browser.test.tsx, apps/web/src/assistant/find-data-import-handoff.browser.test.tsx, apps/web/src/assistant/find-data-review-hidden.browser.test.tsx, apps/web/src/assistant/find-data-import-options.browser.test.tsx, apps/web/src/editor/commands/run-operation.ts | RFC 39.3 D3, 39.4 G2 | | astra | merged | deliver/assistant-tray-2a | review tests pass |
| b | M | packages/core/src/assistant/compute.ts, packages/core/src/assistant/line-query.ts, packages/core/src/assistant/compute-refusals.test.ts, packages/core/src/assistant/compute-private-rows.test.ts, packages/core/src/operations/types.ts, packages/core/src/assistant/withheld.ts, packages/assistant/src/tool-execution.ts, packages/assistant/src/loop.ts, packages/assistant/src/loop-compute-rows.test.ts, packages/assistant/src/loop-rows-withheld.test.ts, apps/web/src/assistant/session-reply.ts, apps/web/src/assistant/row-grant.ts, apps/web/src/assistant/row-grant.test.ts, apps/web/src/assistant/Conversation.tsx, apps/web/src/assistant/RowsNeeded.tsx, apps/web/src/assistant/assistant-copy.ts, apps/web/src/assistant/assistant-panel-retry.browser.test.tsx, apps/web/src/assistant/assistant-rows-once.browser.test.tsx, apps/web/src/assistant/assistant-endings.browser.test.tsx | RFC 39.2 S2 | | astra | merged | deliver/assistant-tray-2b | refusal tests pass |
| c | M | apps/web/src/app/routes.ts, apps/web/src/app/routes.test.ts, apps/web/src/library/FindDataScreen.tsx, apps/web/src/library/FindDataScreen.browser.test.tsx, apps/web/src/library/NewChartScreen.tsx, apps/web/src/library/use-start-chart.ts, apps/web/src/opendata/, apps/web/src/steps/data/DataStep.tsx, apps/web/src/editor/open-chart.ts | RFC 39.1 C3 | | astra | merged | deliver/assistant-tray-2c | same-draft tests pass |
| d | S | apps/web/src/editor/state/, apps/web/src/assistant/request-target.ts, apps/web/src/assistant/request-target.test.ts, apps/web/src/assistant/Composer.tsx, apps/web/src/assistant/change-target.browser.test.tsx, apps/web/src/assistant/request-target.browser.test.tsx, apps/web/src/assistant/assistant-panel-composer.browser.test.tsx | RFC 39.6 A1 | | astra | merged | deliver/assistant-tray-2d | target tests pass |

#### Lane a brief

- Goal: D3 and G2 in the editor. A finished review survives Back to chat, and its action only promises what the import plan showed will work.
- Interface: `planImport` from core with `geographyContext` as `run-operation.ts` builds it. The find-data session owns the proposal, plan and visibility; put the pure review-state rules in `data-review.ts` (current, refused, stale, readOnly, accepted, with reasons), the option UI in `ImportOptions.tsx`, the chat row in `ReviewResult.tsx`. At acceptance save `acceptedSource(project)` through the seam.
- Behavior: RFC 39.3 "D3" with its state table, and RFC 39.4 "G2" from “The web session runs the plan” through the end of the section. Direct says Use this data. Line says Review as line chart, then Use data and change chart. Table says Review as table, then Use data as table. None disables the action and offers Edit request. A compatibility refusal has no Retry, and its message sits beside the action. “Check again” is local. `truncated` false, true and absent read “All query rows received”, “Partial result” and “Completeness unknown”, separately from fit. A removal needs explicit approval. A size-layout loss lists sizes and prepends exactly the approved resets. One commit, one undo step labelled “Use OpenData data.” (no period; use the operation's existing label).
- Entry points: first data request and revision; Back, close, reopen, Discard, Stop, Escape; `replyTarget` and panel routing together; editor change, attached map copy, lost lock, viewer, model or provider change, workspace policy change, new conversation, replaceRecord, dispose; the in-app exit guard and `beforeunload`; a second data request while one is hidden.
- Invalid inputs: a double press on Use, a stale approval, a proposal whose plan changed between review and press, an unexpected plan failure, missing boundaries.
- Mutations: Back aborts the run; acceptance reuses the reviewed plan without recomputing; a hidden review still blocks chat; a refused import leaves Use this data enabled; Check again calls OpenData.
- Decisions already made: rows stay in memory only. Chat runs while a finished review is hidden, and an edit there makes it stale. The receipt and kept conversation are phase 3: acceptance keeps clearing the conversation here.
- Out of scope: the author's brief, continuation, cohort checks, copy in `assistant-copy.ts` (use `data-review-copy.ts`).
- Done when: the find-data tests above pass, including request counts that stay flat across Back, reopen, refusal, Check again, Cancel and accept.

#### Lane b brief

- Goal: S2. A request that needs withheld rows says so and offers one deliberate share.
- Interface: `RowsWithheldError extends OperationInputError` thrown by both compute checks and `line-query.ts` where it refuses for the same reason; `rowsWithheld` code on `ToolExecution` and on the `failed` ending; `sequenceRowsRefusal` returns the same code. `retry(replyId, { shareRows: true })` grants once. `keepRowsOff(replyId)` dismisses the offer. `rowsRevoked()` in `session-reply.ts` is an empty stub the session already calls when the preference or policy turns rows off: put the history cleanup and the mid-run handling there.
- Behavior: RFC 39.2 "S2" in full. Copy: “This needs individual chart rows. They are off.” with Share once and retry and Keep rows off; “Your workspace does not send rows.” with no action. The share action names the provider and the cap (all rows up to 5,000, otherwise the first 200). `row-grant.ts` holds the pure rule for when a grant is valid (session, provider, model, source, policy). Every exit path discards row-bearing native history and rebuilds from author text and the final answer. The system prompt tells the model not to ask for withheld rows to be pasted.
- Entry points: done, stopped, failed, limit, provider error, refused, unexpected failure, dispose, provider or model switch, source change, turning rows off, policy tightening mid-run, Continue, Retry, Undo and try again, Suggest charts (rows refusal there shows the same reason).
- Invalid inputs: Share pressed after policy forbids rows, after access is lost, after a manual edit; a second press; an old record with `needs` absent or malformed.
- Mutations: the grant outlives the reply; the next request's messages still hold a tool result with rows; the code is inferred from message text; Keep rows off changes the saved preference.
- Decisions already made: one unchanged repeat of the refusal ends the reply with the code. No generic Try again on that ending.
- Out of scope: the personal default, disclosure redesign, `compare_values`.
- Done when: loop and browser tests pass, asserting the exact next request body through the request log.

#### Lane c brief

- Goal: C3. An empty waiting draft can choose a dataset in place.
- Interface: `#/new/find?chart=<id>` parsed and formatted in `routes.ts`. `useDatasetChoice` returns the action the assistant panel shows in place of ordinary chat for such a draft, or undefined.
- Behavior: RFC 39.1 "C3 · fill the same draft" and the matching rows in its error table. Copy: “This browser does not have your original question. Choose a dataset and ask again.” with the title offered as editable text and nothing sent until the author searches; “This chart already has data.” for a filled draft. Dataset detail names OpenData as needed only without a key, and says “The assistant shows any connection it still needs.”
- Entry points: Data step, assistant panel, find screen search and dataset detail, Back from the find screen, connection return on that route (`returnHash` keeps `chart`), browser reload of the find route, same-tab Resume and Discard, paste and import.
- Invalid inputs: an unknown chart id, another member's chart, a viewer, a chart open in another tab, a chart filled meanwhile, a chart in Trash, a changed session, an id that needs encoding.
- Mutations: choosing a dataset calls `createChart`; the populated check is skipped; the title is sent to OpenData on arrival; the chart title is rewritten.
- Out of scope: attempt ownership from phase 1, anything in `AssistantPanel.tsx`.
- Done when: the browser tests pass and prove the store holds one chart throughout.

#### Lane d brief

- Goal: A1. “This column” has one visible, removable target.
- Interface: `useRequestTarget`, `targetProblem` and `targetRefusal` as the scaffold stubs them. The panel and reply session already call them.
- Behavior: RFC 39.6 "A1" in full. Composer shows “Selected: Year” with a named remove button. Selecting a part or a table column clears the other as the chat target without closing its inspector. Removing affects the draft only; a new explicit selection brings it back, including selecting the same column again. A missing target stops before the request with “That column is no longer in the table. Select it again.” With a table column target, a heading edit accepts only `tableColumn.setHeading` for that field.
- Entry points: pointer, keyboard, change-link reveal, undo and redo, outside chart change, import, chart type change to and from a table, social scope change, Retry (which resends a saved context).
- Invalid inputs: a withheld column, a column whose field was removed or replaced, a saved context that no longer parses.
- Mutations: the target read from DOM focus; both selections sent; removal clears the inspector selection; a rename of the source field passes the refusal.
- Decisions already made: a new `EditorState` key goes through `perChartReset` and is re-checked by `outsideChartChanged`.
- Out of scope: reply status, drafts.
- Done when: the target tests pass by pointer, keyboard and change link.

### Phase 3: keep the request and check the answer

Demo: extend U to 48 months and finish the requested title from an editable draft. Ask R who tied.
Scaffold: 050c4fb17a79d87a20240f197b5903a1f2fdff0d
Tag: assistant-tray-phase-3
Depends on: phase 2
Test cases: the "Testing" lists in RFCs 39.3 (D1, D2), 39.5 (E3), 39.2 (S1) and 39.4 (G1), one case per rule.
Seams the scaffold added, already wired, so a lane fills in its own files:
- `FindDataRequest.brief` and `cohort` (`opendata/request.ts`). `replyFinished` hands `DataRevision` (question, brief, cohort) to `finding.startRevision`; `brief` starts as the author's message.
- `SendContext.continuation` makes a reply run in `edit` mode (`replyMode`) and tells the model the data change is complete. The record keeps `continuation` (`packages/library/src/assistant-record.ts`, limits 20 messages and 20,000 characters, malformed ones dropped), held in `state.continuation`. Nothing sets it yet (lane a).
- `reviewProposal` calls `cohortProblem` and `scopeNotes` (`cohort.ts`) for every new result, check and acceptance, and puts `scope` and `changedCohort` on the review. `ScopeReview` is mounted in `ImportOptions`, `CohortChoice` in `NextStep`; the panel keeps the chosen cohort with the draft and sends it as `SendContext.cohort` (lane d).
- `pendingOperation` and `requestDisclosure` (`request-disclosure.ts`), called by the panel, which passes `operation` to the composer and popover and `disclosure` and `suggestion` to `SentDialog`. `session.preview(request, context, operation)` routes to `createFindDataRun().preview` and `candidatesController.preview`, both empty stubs (lane c).
- `compareValues` (`packages/core/src/assistant/compare.ts`), `session.compare`, `view.comparisons`, the transcript's `comparison: 'local'` marker, `CompareValues` above the composer and `ComparisonResult` in the conversation (lane b).
A stub's types are a starting point; its lane may change them when only its own files use them.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/assistant/import-handoff.ts, apps/web/src/assistant/import-handoff.test.ts, apps/web/src/assistant/ImportReceipt.tsx, apps/web/src/assistant/session-find-data.ts, apps/web/src/assistant/assistant-session.ts, apps/web/src/assistant/session-host.ts, apps/web/src/assistant/AssistantPanel.tsx, apps/web/src/assistant/FindDataPanel.tsx, apps/web/src/assistant/ReviewResult.tsx, apps/web/src/assistant/ImportOptions.tsx, apps/web/src/assistant/data-review.ts, apps/web/src/assistant/open-data-revision.ts, apps/web/src/assistant/data-review-copy.ts, apps/web/src/assistant/find-data-import-handoff.browser.test.tsx, apps/web/src/assistant/find-data-continuation.browser.test.tsx, apps/web/src/assistant/find-data-session-plan.browser.test.tsx, apps/web/src/assistant/find-data-session-ownership.browser.test.tsx, apps/web/src/editor/state/, apps/web/src/opendata/request.ts, apps/web/src/opendata/pending-request.ts, packages/library/src/assistant-record.ts, packages/library/src/assistant-record.test.ts, apps/api/src/schemas/charts.ts, apps/api/tests/routes/assistant-routes.test.ts, e2e/assistant-continuation.spec.ts | RFC 39.3 D1, D2 | | astra | merged | deliver/assistant-tray-3a | handoff tests pass |
| b | M | packages/core/src/assistant/compare.ts, packages/core/src/assistant/compare.test.ts, packages/core/src/assistant/tool-specs/, packages/assistant/src/loop.ts, packages/assistant/src/tool-execution.ts, packages/assistant/src/compare-tool.ts, packages/assistant/src/loop-compare.test.ts, apps/web/src/assistant/session-reply.ts, apps/web/src/assistant/reply-history.ts, apps/web/src/assistant/Conversation.tsx, apps/web/src/assistant/CompareValues.tsx, apps/web/src/assistant/ComparisonResult.tsx, apps/web/src/assistant/assistant-compare.browser.test.tsx | RFC 39.5 E3 | | astra | merged | deliver/assistant-tray-3b | comparison tests pass |
| c | M | apps/web/src/assistant/request-disclosure.ts, apps/web/src/assistant/request-disclosure.test.ts, apps/web/src/assistant/SentPopover.tsx, apps/web/src/assistant/SentDialog.tsx, apps/web/src/assistant/SetupCard.tsx, apps/web/src/assistant/assistant-preview.ts, apps/web/src/assistant/assistant-preview.test.ts, apps/web/src/assistant/find-data-run.ts, apps/web/src/assistant/session-candidates.ts, apps/web/src/assistant/assistant-copy.ts, apps/web/src/assistant/Composer.tsx, apps/web/src/assistant/assistant-session-requests.browser.test.tsx, apps/web/src/assistant/request-disclosure.browser.test.tsx | RFC 39.2 S1 | | astra | merged | deliver/assistant-tray-3c | disclosure tests pass |
| d | S | apps/web/src/assistant/next-step-examples.ts, apps/web/src/assistant/next-step-examples.test.ts, apps/web/src/assistant/NextStep.tsx, apps/web/src/assistant/next-step.browser.test.tsx, apps/web/src/assistant/example-requests.ts, apps/web/src/assistant/example-requests.test.ts, apps/web/src/assistant/cohort.ts, apps/web/src/assistant/cohort.test.ts, apps/web/src/assistant/CohortChoice.tsx, apps/web/src/assistant/ScopeReview.tsx, apps/web/src/assistant/find-data-cohort.browser.test.tsx | RFC 39.4 G1 | | astra | merged | deliver/assistant-tray-3d | suggestion tests pass |

#### Lane a brief

- Goal: D1 and D2. The author's own words survive a data change, the conversation stays, and the unfinished part becomes an editable draft.
- Interface: `import-handoff.ts` holds the pure rules: build and bound the brief, derive the receipt, decide the continuation on each event in the RFC table. A new `proposalAccepted` editor action applies the per-chart reset and clears the find request but keeps the assistant record. File and manual imports keep `imported`.
- Behavior: RFC 39.3 "D1" and "D2" in full, with both tables. Review groups Rows, Chart edits, Check these labels, Still to do. The receipt has Send, Edit, Clear and Choose a chart type, plus Change data to leave edit mode. The boundary line reads “Data changed: 36 rows to 48 rows.” The announcement is “Data replaced. Your remaining request is ready to edit.” Use `sourceFacts` for old and new periods and `figures.ts` period matching for stale labels.
- Entry points: first request and revision; a follow-up sent in review; the edit message behind `revise_opendata`; “yes” after a proposed title; accept by direct and batch path; Undo, Redo, another import, chart edit, attached map copy; reload, reopen, second tab, New conversation, replaceRecord, provider or policy change; a request that was only about rows.
- Invalid inputs: more than 20 messages or 20,000 characters, a malformed saved continuation (drop that field, keep the transcript), a digest that does not match, acceptance that fails, a record that fails to save.
- Mutations: the model's rewritten question enters the brief; acceptance sends the draft; `nativeMessages` survives acceptance; Undo leaves the continuation; the continuation reply offers `revise_opendata`; a headline is truncated silently.
- Decisions already made: when the composer already has text, offer “Use previous request” and never overwrite. Rows permission after acceptance stays off until phase 4. The Playwright case is only the reload boundary.
- Out of scope: cohort rules, disclosure wording, reply status, drafts across charts.
- Done when: the U and I2 journeys pass in the browser with exact transcripts, undo labels and request bodies.

#### Lane b brief

- Goal: E3. Change and ranking questions get one calculated answer the model cannot contradict.
- Interface: pure `compareValues(project, input, { withheld })` in `compare.ts` and a read-only `compare_values` tool. The host formats the table and conclusion from the same result.
- Behavior: RFC 39.5 "E3" in full. In a read-only reply a successful comparison ends the reply with the host's answer, with no further model round and with that round's model text discarded. In a mixed edit with rows allowed, the result goes back as evidence. With rows off nothing calculated is sent: “Calculated in this browser. The comparison was not sent to the model.” Local values stay in tab memory and the transcript keeps only the `comparison: 'local'` marker. `CompareValues.tsx` is the visible action with editable fields.
- Entry points: wide and long data; follow-up comparison; the visible action; rows on, off, once and blocked; Stop, Retry, Continue, reload, New conversation; suggestion runs, where the tool is not offered.
- Invalid inputs: unknown, withheld or non-numeric fields, duplicate label and time pairs, zero, negative and missing baselines, one period, a broken recipe.
- Mutations: ranking on rounded values; the first of a tie wins; a zero baseline gives infinity; the local result appears in the next request; streamed text before the call survives.
- Decisions already made: a year used by a successful comparison supports “from 2023 to 2024” in the same reply through the upcoming-calls path phase 1 added.
- Out of scope: evaluation cases (phase 5), refused-edit display (phase 4).
- Done when: the R table in the RFC passes in core, loop and browser tests.

#### Lane c brief

- Goal: S1. The card, popover and dialog all describe the request Send will make.
- Interface: pure `requestDisclosure(state)` returning `findData`, `reviseData`, `edit` or `suggest` with provider, route and content list. Extract the find-data request assembly that `find-data-run.ts` sends so the preview shares it.
- Behavior: RFC 39.2 "S1" in full with its table. Name the source and verified period, including observed years, because they are sent with rows off. When Send and Suggest are both available, label which one is shown and allow comparing. If a body can't be built exactly, show the content list and no Request body.
- Entry points: setup card, popover, dialog; empty draft, first request, revision, follow-up, hidden review, one-time share, continuation, Suggest from the composer and from Next step; own key, custom endpoint, workspace proxy.
- Invalid inputs: no model chosen, no OpenData key, policy unavailable, viewer.
- Mutations: a find-data Send shows the edit body; credentials or headers appear in a copied body; a hidden review is disclosed as a data request; the period is missing with rows off.
- Out of scope: the row permission wording beside Send (phase 4), starting requests.
- Done when: for every operation and adapter the disclosed body equals the first request in the log.

#### Lane d brief

- Goal: G1. Suggestions match the periods in the data, and “see this over time” keeps the author's chosen states.
- Interface: `cohort.ts` has the fixed-cohort type and `cohortProblem(project, proposed, cohort)`, called on each new result and at acceptance. `CohortChoice.tsx` shows the three choices. `ScopeReview.tsx` shows the scope comparison and the block.
- Behavior: RFC 39.4 "G1" in full with its table. Choices make no request and only fill an editable question. A mismatch disables acceptance with “Request the same states again” and “Edit request”. The scope line, such as “5 states now, 50 in this result”, sits above the preview. Missing unit metadata says “Units not reported.”
- Entry points: Next step on every row shape in the table; typed and generated requests; text revisions of a fixed cohort; Check again; acceptance.
- Invalid inputs: 1 group, more than 20, blank and duplicate names, names that differ only in case, a result without the group column.
- Mutations: rows are counted instead of distinct times; the cohort is dropped by a text revision; acceptance skips the cohort check; a label edits the saved field.
- Decisions already made: offer it only for an accepted public source. Compare names after trimming, and keep case.
- Out of scope: G3 names, disclosure, proving inflation adjustment.
- Done when: the example tests cover each table row and a drifted cohort cannot be accepted.

### Phase 4: remembered choices, drafts and status

Demo: turn on the public-data default, switch charts without losing a draft, undo from the editor and see the reply marked Undone.
Scaffold: dbd82d678cc3e544a9ee143997f903eb2350dcaf
Tag: assistant-tray-phase-4
Depends on: phase 3
Test cases: the "Testing" lists in RFCs 39.2 (S3), 39.6 (A2 guard, A3, A4, A5) and 39.4 (G3), one case per rule.
Seams the scaffold added, already wired, so a lane fills in its own files:
- `resolveRows` (`row-permission.ts`) decides what a chart may share. The session calls it wherever it used the record's boolean, and puts the result on `view.rowSharing`. It returns today's behavior (lane a). `SentPopover` receives `rowSharing`, `onRowDefault` and `onConfirmRows`; `session.setRowDefault` and `session.confirmRows` are empty.
- `ReplyStatus` and `replyStatus` (`reply-status.ts`), `view.replyStatus` and `session.redo`, passed to `Conversation` (lane b).
- `ProposedEdit` (`proposed-edit.ts`), `view.proposedEdit` and `session.resolveProposedEdit`, passed to `Conversation` (lane b).
- `useAssistantDraft` (`assistant-draft.ts`) holds the panel's ordinary draft as `{ text, cohort?, checks? }` and its size-review text, in memory only (lane c adds the rest).
A stub's types are a starting point; its lane may change them when only its own files use them.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/assistant/row-permission.ts, apps/web/src/assistant/row-permission.test.ts, apps/web/src/assistant/row-default.ts, apps/web/src/assistant/row-default.browser.test.tsx, apps/web/src/assistant/row-grant.ts, apps/web/src/assistant/row-grant.test.ts, apps/web/src/assistant/assistant-session.ts, apps/web/src/assistant/session-host.ts, apps/web/src/assistant/session-connection.ts, apps/web/src/assistant/SentPopover.tsx, apps/web/src/assistant/RowSharing.tsx, apps/web/src/assistant/useAssistant.ts, apps/web/src/assistant/assistant-boundaries.browser.test.tsx, apps/web/src/assistant/assistant-rows-default.browser.test.tsx, apps/web/src/assistant/organization-workspace-key.browser.test.tsx, apps/web/src/opendata/pending-owner.ts, apps/web/src/store/open-store.ts, apps/web/src/app/StoreProvider.tsx, packages/library/src/assistant-record.ts, packages/library/src/assistant-record.test.ts, packages/library/test/, apps/api/src/schemas/charts.ts, apps/api/tests/routes/assistant-routes.test.ts | RFC 39.2 S3 | | astra | merged | deliver/assistant-tray-4a | permission tests pass |
| b | M | apps/web/src/assistant/session-reply.ts, apps/web/src/assistant/reply-status.ts, apps/web/src/assistant/reply-status.test.ts, apps/web/src/assistant/proposed-edit.ts, apps/web/src/assistant/proposed-edit.test.ts, apps/web/src/assistant/ProposedEdit.tsx, apps/web/src/assistant/Conversation.tsx, apps/web/src/assistant/ReplyChanges.tsx, apps/web/src/assistant/ReplyText.tsx, apps/web/src/assistant/ReplyActivity.tsx, apps/web/src/assistant/RowsNeeded.tsx, apps/web/src/assistant/reply-activity.ts, apps/web/src/assistant/reply-history.ts, apps/web/src/assistant/assistant-copy.ts, apps/web/src/assistant/conversation-changes.browser.test.tsx, apps/web/src/assistant/conversation-transcript.browser.test.tsx, apps/web/src/assistant/conversation-status.browser.test.tsx, apps/web/src/assistant/assistant-proposed-edit.browser.test.tsx, apps/web/src/assistant/assistant-endings.browser.test.tsx, apps/web/src/editor/commands/run-operation.ts, packages/assistant/src/, packages/core/src/assistant/transcript.ts, packages/core/src/assistant/transcript.test.ts, packages/core/src/exact-color.ts | RFC 39.6 A2 guard, A3, A5 | | astra | merged | deliver/assistant-tray-4b | status and guard tests pass |
| c | M | apps/web/src/assistant/assistant-draft.ts, apps/web/src/assistant/assistant-draft.test.ts, apps/web/src/assistant/AssistantPanel.tsx, apps/web/src/assistant/Composer.tsx, apps/web/src/assistant/ImportReceipt.tsx, apps/web/src/assistant/session-candidates.ts, apps/web/src/assistant/NewChartSuggest.tsx, apps/web/src/assistant/NextStep.tsx, apps/web/src/assistant/ProviderMenu.tsx, apps/web/src/assistant/chart-request.ts, apps/web/src/assistant/session-usage.ts, apps/web/src/assistant/request-disclosure.ts, apps/web/src/assistant/SentDialog.tsx, apps/web/src/assistant/assistant-draft.browser.test.tsx, apps/web/src/assistant/assistant-panel-composer.browser.test.tsx, apps/web/src/assistant/assistant-panel-usage.browser.test.tsx, apps/web/src/assistant/new-chart-suggest-candidates.browser.test.tsx, apps/web/src/assistant/new-chart-suggest-failures.browser.test.tsx, apps/web/src/assistant/next-step.browser.test.tsx, apps/web/src/assistant/one-composer.browser.test.tsx, apps/web/src/test/one-composer.ts, e2e/assistant-continuation.spec.ts | RFC 39.6 A4, 39.4 G3 | | astra | merged | deliver/assistant-tray-4c | draft tests pass |

#### Lane a brief

- Goal: S3. An author can say once, on this device, that rows of public OpenData charts may be sent, without that choice ever reaching private rows or an existing chart.
- Interface: pure `resolveRows({ policy, grant, record, source, destination, default })` in `row-permission.ts`, returning the state shown beside Send and whether rows are sent. `row-default.ts` reads and writes the personal default in local storage under library and stable member id (the accounts page tag's `memberId`, read by `readServerTag`). The record gains optional `rowChoice` as RFC S3 describes, versioned apart from the legacy `sendRows`.
- Behavior: RFC 39.2 "S3", its "Interface" and "Privacy" sections in full. Precedence is workspace policy, one-reply grant, the chart's saved choice, then off. The default initializes a newly created chart's choice once, at its first eligible acceptance, and is never read as a live fallback. Beside Send show “Rows off”, “Rows on for this chart”, “Rows on for public data” or “Rows blocked by workspace”. Turning the default on asks for confirmation that names the destination. When storage is refused, say the choice lasts until the page closes.
- Entry points: first acceptance on a new chart; acceptance on an existing chart; a compatible refresh of the same public source; a source edit, paste, upload or enrichment; Undo and Redo across those; Send, Suggest, Continue, Retry and each later round; provider, endpoint and workspace changes; sign-out, member change, a second tab, reload, chart copy, project export, replaceRecord.
- Invalid inputs: a legacy record with true and no source or destination (keep the preference, ask before sending), a forged `dataOrigin`, same origin with replaced rows, a malformed `rowChoice` (drop it, treat as off, keep the transcript), malformed or refused local storage.
- Mutations: the default applies to a chart that existed before it; a saved `on` survives a provider change; replaced rows with the same origin still share; the default turns on images; a one-time or inherited grant is written to `sendRows`; a chart copy carries the choice.
- Decisions already made: the default is personal, on this device, initially off. If the editor can't tell the chart is new for this author, ask at acceptance. Images stay a separate per-chart choice. Never claim the server enforces row policy.
- Out of scope: server enforcement, defaults for private or mixed data, drafts, reply status.
- Done when: for every row of precedence the logged request has or lacks row values as the visible state says.

#### Lane b brief

- Goal: A2 guard, A3 and A5. Nothing recolors other bars without the author agreeing, each reply says what is true of its edits now, and reply text reads as separate steps.
- Interface: pure `replyStatus(...)` in `reply-status.ts` derives the RFC's table from history and the recorded step identities. `proposed-edit.ts` decides whether an assistant color call needs review and holds the paused call; it uses `otherMarksChange`. `applyAssistantCall` stays the only writer.
- Behavior: RFC 39.6 "A2" from “Guard the alternative” to its end, "A3" in full with its table, "A5" in full. A paused edit shows its effect with Apply and Cancel, applies nothing first, adds no undo step when canceled, and is rechecked on Apply against the chart as it is then. A direct request such as “Highlight South and mute the others” applies at once; an exclusion such as “do not change the other colors” always needs review; anything ambiguous needs review. Decide from the author's words, never from a model-supplied flag. Status is text beside the original answer. Redo shows only when that step is next.
- Entry points: the reply's Undo and Redo and the editor's; an edit before, during and after a reply; early endings with and without edits; split groups; history eviction and a discarded redo branch; an attached map copy; reload and reopen; highlight and single-category color calls alone and in a batch, `document.replaceSpec` when it changes only colors, a candidate pick (exempt, the author sees it first); a tool-only round, a round with text, the host's OpenData text.
- Invalid inputs: a paused edit whose chart, target or connection changed, a viewer tab, a reply with no text and changes, a delta that splits a character.
- Mutations: a repeated label counts as the same step; Undo in the editor leaves “Applied”; a superseded reply keeps Undo; the guard trusts `preserveOthers`; Cancel adds an undo step; a separator is added inside a round.
- Decisions already made: while an edit waits for Apply or Cancel the reply has ended, so nothing holds a provider connection open. After Apply the reply's status counts that edit. First write the held-stream manual-edit test; change concurrency code only if it fails, and say which. Status is never saved.
- Out of scope: exact colors on a category palette in dark mode, evaluation cases (phase 5), drafts, row permission wording.
- Done when: both A2 prompts with a scripted first call to Highlight leave the chart untouched until Apply, and every row of the A3 table has a browser case.

#### Lane c brief

- Goal: A4 and G3. Unsent text survives leaving a chart in this tab, and the two suggest actions say what they do and keep their brief.
- Interface: `assistant-draft.ts` holds the stored shape, its parser and `useAssistantDraft`. Ownership follows `opendata/pending-request.ts`: a draft of another owner or library is removed unread.
- Behavior: RFC 39.6 "A4" and RFC 39.4 "G3" in full. Drafts are `ordinary`, `suggestion`, `sizeReview` and one per open data review. A restore never sends. The saved request from an accepted import and a shortcut never overwrite a draft; they appear as “Use saved request” or “Use suggestion”. Next step says “Explore chart ideas”, the composer says “Suggest from this request”, and Send always asks about or edits the open chart. “Suggestions for” shows the brief above the cards with Edit request. The meter is “Usage this session”.
- Entry points: typing, Send, Suggest, Discard, Clear; leaving through the library, another chart, a new chart, the browser's Back; closing and moving the panel; leaving during a reply or a suggestion run; reload in the same tab; sign-out, member change, chart deletion; a Publish check, Annotate shortcuts and example requests filling the composer; Stop, failure and picking a card.
- Invalid inputs: malformed, oversized or newer-version storage, refused storage (keep the text while the tab is open and warn before an in-app exit loses it), a draft whose review no longer exists.
- Mutations: opening a chart sends its draft; another member's draft is shown; a shortcut replaces typed text; Enter in the composer runs Suggest; a cohort outlives its text; a query result or key reaches storage.
- Decisions already made: tab storage only. A failed Send keeps its text in the transcript with an explicit Edit request. Exploring ideas leaves a typed draft alone.
- Out of scope: syncing drafts between tabs or devices, saved usage, row permission.
- Done when: the A4 replay keeps its text, the other chart never sees it, and a reload in Playwright restores it without a request.

### Phase 5: evidence in view and crossed journeys

Demo: the five acceptance journeys in the product README, on the Docker build.
Scaffold: cfe2021b1c3920663077655c6c109618174d651a
Tag: assistant-tray-phase-5
Depends on: phase 4
Lane a shares no file with lane 4/a, so it starts before the phase 4 gate. Lane b waits for that gate, because it documents 4/a's copy.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/steps/data/DataStep.tsx, apps/web/src/steps/data/DataOrigin.tsx, apps/web/src/steps/data/DataOrigin.browser.test.tsx, apps/web/src/opendata/SourceFacts.tsx, apps/web/src/opendata/source-facts-copy.ts, apps/web/src/opendata/source-facts-copy.test.ts, apps/web/src/assistant/DataPlanCard.tsx, apps/web/src/assistant/ReviewResult.tsx, apps/web/src/assistant/find-data-panel-plan.browser.test.tsx, apps/web/src/steps/DraftTextField.tsx, apps/web/src/steps/visualize/annotate/TextSection.tsx, apps/web/src/steps/visualize/annotate/TextSection.browser.test.tsx | RFC 39.5 E1 display, 39.6 A6 | | astra | merged | deliver/assistant-tray-5a | |
| b | S | packages/assistant/eval/, docs/, apps/site/src/content/docs/assistant/, apps/web/src/assistant/author-journey.browser.test.tsx, apps/web/src/assistant/income-journey.browser.test.tsx, apps/web/src/assistant/regional-journey.browser.test.tsx, apps/web/src/assistant/journey.test-support.tsx | product README journeys | | astra | merged | deliver/assistant-tray-5b | |

#### Lane a brief

- Goal: E1's display and A6. An author can read which period, measure and source stand behind public data before accepting it and afterwards, and the alt text preview always matches the chart.
- Interface: `SourceFacts` in `opendata/SourceFacts.tsx` renders the `SourceFacts` core already derives (`packages/core/src/opendata/source-facts.ts`). The sentences are pure functions in `source-facts-copy.ts`. The plan card and Data source both use it. Don't change core.
- Behavior: RFC 39.5 "E1" from “A query alone is evidence” to the end of the section. Above the query disclosure show Period, Retrieved, Source and Measure. A verified equality reads “Year: 2024”, a verified range “Filtered to 2019–2021”, an unlinked filter is labelled unverified, and a missing fact reads “Not available from this query”. A conflict shows both facts. Measure is the current chart's value field label with its unit where the project states one. Keep the rows both surfaces show today, without repeating a fact twice on the same card. For A6 follow RFC 39.6 "A6" in order: reproduce first, record what you measured, and fix only the demonstrated cause.
- Entry points: plan card for a first request, a revision and a reopened review; Data source for an accepted chart, a copied or imported project, a chart with the filter in SQL but no year column (I2), a chart with one (I3); after a chart filter, source edit (origin removed), Undo and Redo. Alt text: assistant title edit, manual title edit, Undo, Redo, reload, authored alt text, data edit, chart type change, with the field focused and blurred.
- Invalid inputs: an unparseable retrieval time, an ambiguous or conflicting filter, a project with an origin and no dates, an `IN` list with a gap (never shown as a range).
- Mutations: an unverified filter is shown as verified; an `IN` list is shown as a range; the plan card reads the open chart's facts instead of the proposal's; the alt placeholder reads the previous spec.
- Decisions already made: use the project the import plan would produce for the plan card's facts. If A6 no longer reproduces with this code, don't invent a fix: add the regression test for the sequence and say so in the report. Never show raw SQL outside the existing disclosure.
- Out of scope: what is sent to the model, figure checks, the comparison tool.
- Done when: I2 shows “Year: 2024” on the plan card and in Data source although no column holds a year, and the A6 sequence passes for assistant and manual edits.

#### Lane b brief

- Goal: the crossed journeys stay covered and the docs describe what ships.
- Interface: browser journeys through the real app with scripted model and OpenData replies, one file per dataset. Eval cases for behavior a scripted reply can't establish.
- Behavior: "Acceptance journeys across plans" in `plans/39-assistant-tray/README.md`. Cover the steps no existing test crosses: search `docs/test-map.md` first and list what is covered where. Update `what-is-sent-where.mdx` and `ask-the-assistant.mdx` for the row sharing states and the default for public data, sharing once, drafts kept in the tab, reply statuses, reviewing a data request, compare values and source facts. Update `docs/` where it describes the assistant record or these flows.
- Entry points: U with sharing off, I2 without a year column, I3, R with rows off.
- Invalid inputs: none beyond the journeys.
- Mutations: for each journey, break the boundary it crosses and see it fail.
- Decisions already made: never describe the workspace row rule as a server guarantee. The default is personal, on one device, for new charts from public OpenData only.
- Out of scope: product code. Report a product bug instead of fixing it.
- Done when: each journey row in the README is covered by a named test or listed as needing a real provider.

## Log

- 2026-12-29: The plan critique was skipped, as the profile allows: the RFCs were reviewed against the code and all 21 cases on this thread the same day.
- Lanes write their own tests from the RFC test lists, because the user asked for the execution work to go to Astra. The orchestrator checks them against `.claude/rules/testing.md` and repeats a sample of mutations.

- 1/c: accepted reporting repeat counts without the operation's “Sum them” advice, no line option when the chart is already that line, and gap notices only at observed dates.
- Phase 1 gate: one failure, an arrow in the period guidance (`design-rules.test.ts`), reworded. Everything else passed.
- Phase 1 review: four blockers (a numeric Time column can't support a figure; a supported figure is refused after “in” or a comma; imports don't list a lost table sort, total row or small multiples; an individual color can't be reset once its bar leaves the data) and two follow-ups (changing Labels drops individual colors without a notice; the social-size retry in `import-plan.ts` has no stop). All six accepted. An unaccepted year goes through the ordinary column check, so a measure that happens to hold 2023 supports “in 2023”, as it did before this work.
- Phase 1 fixes merged. `import-plan.ts` stops a repeated size reset, with no test because no real input reaches it. A bar that left the data keeps its name and Reset in Refine, and `columns.set` reports only lost individual colors, as before for notes, highlights and sorts.
- 1/d broke `hand-editable-refine.browser.test.tsx`, outside its filtered run: `hand-editable.ts` sends each tool's first accepted example, and 1/d had put `preserveOthers` first. The plain example is first again, and the exact and reset forms are both listed.
- 1/a lane review: two blockers (a finished consent restarts a revision the author left, and pasting a key drops a finished plan) and three follow-ups (a damaged return empties the search box, `session.connectOpenData` has no production caller, the hook is one 205-line function). All five accepted and sent back on `deliver/assistant-tray-1a-fix`, with the lane's ownership widened to the files they touch.
- 1/b: accepted rejecting any SQL the reader can't settle, and observed coverage as distinct years. The orchestrator replaced its hand-written SHA-256 with `@noble/hashes` (already in the lockfile), passed the turn's remaining calls and `acceptedPublicSource` through `loop.ts`, and moved the candidate case onto `runReply`. The accepted source reaches `assistant-preview.ts`, `session-reply.ts` and `session-candidates.ts` in the phase 2 scaffold. Observed years go to the model with rows off, so 3/c's disclosure has to name the period.
- 1/d: accepted `color: null` with `preserveOthers: true` as the reset, Highlight refused while individual colors exist, and custom color rules refused. The orchestrator added the chart type change notice (`switch-notice.ts`) and a case for a category with no drawn bar, because removing the both-themes check had failed no test.
- `social-layout.test.ts` “refuses a note past the 256-note limit” timed out once at 5 s on a host at load 22. It takes 0.55 s alone with and without 1/d.
- 2/d: it refused every recipe edit while a column was selected. The orchestrator narrowed that to `data.renameColumn`, so “sort by this column” works. A target that disappears stays visible as unavailable until it is removed or comes back. `tableColumn.setHeading` itself refuses a column that vanished mid-reply, so `targetRefusal` does not take the project.
- 2/b: any change to the source rows, including the assistant's own cell edit or column rename, stopped a reply with rows on and cleared the chat's memory even with rows off. The orchestrator fixed both, with two cases that failed first: the reply's own edits carry its permission along, and an author's source edit clears only the history of a one-time share. Keep rows off is now saved. Suggest charts shows the same reason without Try again (`session-candidates.ts`). `line-query.ts` never refuses for withheld rows, so it did not change.
- 2/d also broke `find-data-session-ownership`, which sent `selected: 'title'`, not a valid chart reference. The test now sends `chrome:title`.
- 2/c: it let only a draft's creator choose a dataset. Workspace members can already edit each other's drafts, so the orchestrator removed that rule; only the saved question stays private. The draft link moved from a module-level store to `editor/draft-link.ts`.
- 2/a: merged by hand after a conflict in `AssistantPanel.tsx`, because `land` counted the merged-in files against the lane. Unsent text in a review now blocks Use this data until it is sent or dropped (RFC 39.3), and an empty draft shows the dataset choice instead of chat. Nine older tests described the previous behavior and were updated. A truncated result is still refused in `opendata/tools.ts`, so “Partial result” only shows if that changes.
- Phase 2 gate: one failure, `open-failure.browser.test.tsx`. 2/c had reduced the failed-open log to an error class; the original line is back.
- Phase 2 review: four blockers (Suggest charts sends rows when the workspace policy can't be read; discarding a new draft's first data request leaves the draft waiting; turning rows off restores an outdated reply to the model's history; a request sent from a review with a changed source does nothing) and one follow-up (Share once is offered when the policy is unavailable). All five accepted and sent back on `deliver/assistant-tray-2fix`.
- Phase 2 fixes merged. A source-cell edit removes the chart's OpenData query, so sending from that review states the reason instead of offering a replacement; the replacement applies when an Undo brings an earlier query back. Losing workspace access or leaving the chart keeps a resumable search; Discard, New conversation, sign-out and a changed account clear it. `reply-history.ts` now owns both model histories.
- Phase 2 gate after the fixes: 18,372 passed, 0 failed.
- Phase 3 scaffold: `050c4fb1`. The record parser drops a malformed continuation and keeps the transcript.
- 3/d: the choice preselects the same groups and needs Fill request, so nothing is sent or replaced by opening it. When the groups can't be listed, it asks the author to describe the scope. For lane 3/a's merge: keep `scope` and `changedCohort` when acceptance finds drift, and drop the chosen cohort when the draft is emptied.
- 3/b: the tool takes `forEdit` for a request that also asks for a change, ties are listed alphabetically, and shared answers are saved as a Markdown table. The orchestrator made Compare values start from a time column when the table has one, instead of comparing the year with the measure.
- 3/a: the accepted request stays in the composer until it is sent, cleared or its data changes. A reply that finishes with a change resolves it; a partial, stopped or unrelated reply leaves it. Asking for other data goes through Change data, because the kept request can only edit the chart, and Suggest charts and the examples appear once it is cleared. At the merge, the scope notes survive a refusal at acceptance, and emptying the draft drops the groups an example chose.
- 3/c: one description of the pending request feeds the setup card, popover and dialog, and the dialog compares Send, Suggest charts and the Next step suggestion. With an empty draft it lists the content and shows no body, because no request would be sent. The orchestrator passed the panel's own state to the composer and the data card, so both name the workspace route.
- Phase 3 gate on the merged lanes: 18,463 passed, 0 failed.
- Phase 3 review: four blockers (comparison evidence sent without a row cap; a rotated session token wiped the same member's conversation; Continue and Retry after a reload dropped the edit-only limit; a chosen group list outlived its draft) and one follow-up (a resent follow-up entered the brief twice). All five accepted and fixed on `deliver/assistant-tray-3fix`. The accounts page tag now carries the member id, which lane 4/a uses to key the row-sharing default. An unverified member can't send or save, and only a confirmed change clears the conversation.
- At the merge the orchestrator kept the assistant usable when the library's owner was never known (a server without a token, an insecure origin), and limited the Next step comparison to when its Suggest charts button is shown.
- Phase 3 gate after the fixes: 18,479 passed, 0 failed.
- 4/c: unsent text lives in tab storage under the chart, library and member, and never sends on restore. A shortcut waits as “Use suggestion” only beside text the author wrote; at the merge the orchestrator let it replace an unedited fill. Also at the merge: a renewed session for the same member keeps the draft, a search still waiting for setup keeps its edited question, and opening the library or signing out clears other drafts before the assistant loads.
- 4/b: each reply keeps its answer and shows its own status, and Undo or Redo appears only on the reply whose step is next in history. A color change that would repaint other marks in either theme waits for Apply; a series recolor on a chart colored by category always does, because it fixes the other series' dark colors. At the merge the orchestrator accepted “highlight South and dim the other bars” as consent, and kept the change link to an individually colored bar working.
- 4/a lane review: three blockers (the assistant's own type change suspended sharing; no test that a reopened pending chart isn't new; an inherited choice opened the popover on the next cell edit) and two follow-ups (retry with undo dropped the one-time grant; a failed permission read looked like Stop). All five sent back as `deliver/assistant-tray-4a-fix`.
- 4/a fixes: a reply's own type change or rename keeps the chart's sharing choice, and Undo returns to the approved source with the choice intact. A failed read of the choice ends the reply with its own message. A row or image choice saved before this work has no destination, so rows ask once and images start off. The orchestrator stopped a failed workspace connection from showing the same message twice.
- The orchestrator looked at the panel rendered: Discard draft is now a small button inside the request field, because its own row moved the panel on the first keystroke. A new chart's first plan shows the request once and leaves out row and edit changes, which puts Use this data on screen. The comparison table's columns no longer touch.
- 5/a: the alt text problem (A6) did not reproduce for assistant or manual edits, Undo, Redo or reopening, so it adds regression tests only.
- Phase 4 review: three blockers and one follow-up, all fixed on `deliver/assistant-tray-4fix`. Edit request now restores a failed request's size, data, state, check and selection limits, and a failed local comparison no longer offers it. A failed read of the workspace's sharing settings ends the reply as failed with Try again instead of as stopped. A color review survives closing and reopening the panel. Sign-out clears drafts held only in memory. The orchestrator undid three of the fixes and five of the new tests failed.
- 5/b: four crossed journeys, six provider evaluation cases and updated guides. The journeys found that “April 2020: 14.8%” was refused as an unsupported figure. The orchestrator now accepts a year after a month, and “2019 to 2022” or “2019-2022”, when the data supports the years. The guides' troubleshooting table and spend-limit advice are back, and the public data guide no longer says a waiting draft's new search makes a separate chart.
- The user asked for a manual QA pass by an Astra agent on the staging server before the merge, without signing out of OpenData or OpenStudio.
- Final review, four reviewers by area: 12 blockers and 15 follow-ups. No path sent rows or images without permission. Three Astra lanes fixed every blocker and most follow-ups. Compare values no longer shows rounding noise, finds ties between rows of any size and compares a single series. School years and fiscal years count as names. Filtering a symbol map keeps sharing on. Applying a paused color change completes the saved request. Retry and Edit request keep their limits after a reload. A renewed session can type and connect again. A damaged optional field no longer costs the conversation.
- The phase 5 gate failed once on `e2e/social-sizes.spec.ts`. The page was still drawing the size's preview on a loaded `m1-mini`, so Download PNG was rightly disabled. That wait covers an image render and now uses `RENDERED_DOWNLOAD`.
- Fix review: every fix confirmed, one regression found and fixed. While the server couldn't confirm a session, a draft lost its Publish checks.
- Manual QA on staging, build `8e68c4cd`, in Chrome with DeepSeek: 9 of the 21 findings fixed, 10 partly fixed, 2 untested (C1 and C2 need fresh OpenData consent). No unauthorized sharing seen. Fixed since:
  - A highlight on a chart colored by value repainted the chart before approval, kept the bar blue and split its undo. The highlight now takes a color and replaces the value colors itself, removing value colors always waits for Apply, and Apply extends the reply's own undo step.
  - With rows off, a question about one row ended with the model suggesting the author type the value. An unresolved row refusal now ends the reply with the one-time sharing offer and hides that advice.
  - One-letter searches, SQL and suggestion titles trace to the unanchored `\S` pattern in the tool schemas, which constrained decoding reads as the whole string. Every tool pattern is now anchored and a test keeps it so.
  - The figure check reads “QA2”, “CO2” and “G20” as names. Listing every change also states the largest gain and decline. A reworded follow-up after an import carries the saved request. A stopped reply offers Edit request and Try again.
  - Left as they are: undoing an import returns to the earlier source, whose sharing choice was off, and Chrome's accessibility snapshot can hold an old placeholder until reload.
- 2026-12-29: second staging test, build `835e6388`. The first round's fixes held. It found one more release blocker and five problems worth fixing, all fixed:
  - With rows off, the model subtracted a total that left out one row from the whole-table total and answered with that row's value. A calculation now refuses filters that leave out exactly one row, a group with one usable number, and window, joinaggregate, fold or downsample steps before the first aggregate. A request that only rows can answer ends with the sharing offer, whatever calculation follows. Several overlapping totals can still reveal a value, and the privacy guide says so.
  - Undone and Redone are saved with the reply. Undoing an import marks its divider and retires a comparison of the replaced rows.
  - Tool markup written as text is kept out of the panel and history, and a stream of nothing else ends the turn. Stop clears unfinished prose, such as a claim that a plan is ready.
  - A failed comparison or calculation is no longer called a chart change. A stale color proposal loses Apply. Saved comparison tables fit the 320 px panel.
  - The baseline tool tells the model to start bars and areas at zero.
- 2026-12-29: third staging test, build `9098cc57`. No private value reached the model. Fixed from it:
  - A comparison made after a blocked lookup is still shown, now with the sharing offer beside it. The tool descriptions keep the model from answering a description with a comparison, or a plain total with a grouped calculation.
  - A color change applied after Undo and Redo joins the reply's earlier edit, so one Undo reverses both.
  - Explore ended when the model sent several calls before opening a candidate. It now hears the correction once first.
  - Left as they are: with rows off, a calculation the model didn't need can add a sharing offer to a finished edit, or to a total asked right after a grouped question.
- 2026-12-29: fourth staging test, build `920f421e`, after a full gate. All six checks passed: 5 of 5 single-value questions were refused with the sharing offer, plain totals answered, and one Undo reversed a reply with an approved color.

## Follow-ups

- DeepSeek Flash wrote false statements in 2 of 2 full chart descriptions with rows on, such as an axis starting at 12. Prose answers have no figure check.
- Explore chart ideas failed once in two tries on a monthly table because the model repeated a call before opening a candidate. Try again worked.
- Fresh OpenData consent on a Docker install is covered by simulated tests only. Try it once with a real account.
- `createAssistantSession` still holds the sharing rules and the receipt lifecycle. Split them into `session-sharing.ts` and a receipt controller.
- `AssistantPanel.tsx` picks the active draft in several places. Extract a `useActiveDraft` hook.
- `FindDataPanel.tsx` mixes connection setup with progress and review. Move the setup into its own component.
- `assistant-draft.ts` keeps its module-level registry beside its hooks.
- `import-plan.ts` logs only a class name on an unexpected failure; match the sentence plus `errorClass` used elsewhere.
