# Plan: Assistant tray repairs

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.4.0/shared/scripts/plan_graph.py
Started: 2026-12-29 10:20. Timebox: none. Landing branch: deliver/assistant-tray.
Progress: phase 1 scaffolded; no lane merged.
Gate: `rr gate`, then `rr vitest-ci` before the merge to main. Filtered tests: `rr test <path>`, `rr test-server <path>`, `rr e2e <path>`. Typecheck: `rr check` (lint and typecheck).
Runner: `rr` for every test, lint and typecheck run, by the orchestrator and by lanes.
Worktree setup: `bun install --frozen-lockfile`.
Suppressions: test.fixme, waitForTimeout

## Spec

Repairs the 21 findings in [the product plans](README.md) as designed in [the RFCs](../technical/39-assistant-tray/). The product plan and RFC section named in a brief are that lane's specification. This file adds order, ownership and the contracts between lanes.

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
Test cases: the "Testing" lists in RFCs 39.1 (C1, C2), 39.4 (import-plan), 39.5 (E1, E2) and 39.6 (A2 core), one case per rule.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/accounts/guard.ts, apps/api/tests/accounts/mode/accounts-mode-guard.test.ts, apps/web/opendata-callback.html, apps/web/openrouter-callback.html, apps/web/src/opendata/opendata-callback.ts, apps/web/src/opendata/connect.ts, apps/web/src/opendata/connect-keys.ts, apps/web/src/opendata/connect-names.ts, apps/web/src/opendata/useConnectOpenData.ts, apps/web/src/opendata/connect-attempt.ts, apps/web/src/opendata/connect.browser.test.tsx, apps/web/src/opendata/use-connect-opendata.browser.test.tsx, apps/web/src/assistant/keys/, apps/web/src/assistant/FindDataPanel.tsx, apps/web/src/assistant/assistant-copy.ts, apps/web/src/assistant/find-data-panel-connect.browser.test.tsx, apps/web/src/assistant/find-data-setup-steps.browser.test.tsx, apps/web/src/library/FindDataScreen.tsx, apps/web/src/opendata/find-data-search-connection.browser.test.tsx, e2e/opendata-connect.spec.ts, e2e/support/accounts.ts, docs/test-map.md | RFC 39.1 | | astra | pending | | connection tests pass |
| b | M | packages/core/src/opendata/source-facts.ts, packages/core/src/opendata/source-facts.test.ts, packages/core/src/opendata/source-coverage.ts, packages/core/src/opendata/source-filter.ts, packages/core/src/opendata/source-filter.test.ts, packages/core/src/opendata/accepted-source.ts, packages/core/src/opendata/accepted-source.test.ts, packages/core/src/opendata/query-outline.ts, packages/core/src/opendata/sql-tokens.ts, packages/core/src/assistant/context.ts, packages/core/src/assistant/context-source.test.ts, packages/core/src/assistant/figures.ts, packages/core/src/assistant/period-claims.ts, packages/core/src/assistant/figures.test.ts, packages/core/src/assistant/figures-periods.test.ts, packages/core/src/assistant/suggest.ts, packages/assistant/src/tool-execution.ts, packages/assistant/src/loop-figures.test.ts, packages/assistant/eval/operation-runner.ts | RFC 39.5 | | astra | pending | | source and figure tests pass |
| c | M | packages/core/src/opendata/import-plan.ts, packages/core/src/opendata/import-plan.test.ts, packages/core/src/opendata/import-consequences.ts, packages/core/src/opendata/import-consequences.test.ts, packages/core/src/opendata/import-line.ts | RFC 39.4 | | astra | pending | | import-plan tests pass |
| d | M | packages/core/src/operations/refine-color-spec.ts, packages/core/src/operations/refine-colors.ts, packages/core/src/operations/refine-colors.test.ts, packages/core/src/operations/refine-colors-exact.test.ts, packages/core/src/series-style.ts, packages/core/src/exact-color.ts, packages/core/src/refine/color-controls.ts, packages/core/src/refine/controls.ts, packages/core/src/refine/round-trip.test.ts, packages/core/test/fixtures/refine-inputs.ts, packages/core/src/assistant/tool-specs/colors.ts, packages/core/src/assistant/tool-specs/refine-group.test.ts, packages/core/src/render-report/chart-diagnostics.ts, packages/core/src/operations/refine-legend-labels.ts, packages/core/src/chart-types/carry-over.ts, packages/core/src/chart-types/carry-over.test.ts, apps/web/src/steps/visualize/refine/, apps/web/src/editor/commands/exact-color-output.browser.test.tsx, apps/api/src/file-store/agent-edits.ts | RFC 39.6 A2 | | astra | pending | | color tests pass |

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
Depends on: phase 1

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/assistant/session-find-data.ts, apps/web/src/assistant/AssistantPanel.tsx, apps/web/src/assistant/assistant-session.ts, apps/web/src/assistant/FindDataPanel.tsx, apps/web/src/assistant/DataPlanCard.tsx, apps/web/src/assistant/assistant-preview.ts | RFC 39.3 D3, 39.4 G2 | | astra | pending | | |
| b | M | packages/core/src/assistant/compute.ts, packages/assistant/src/tool-execution.ts, packages/assistant/src/loop.ts, apps/web/src/assistant/session-reply.ts, apps/web/src/assistant/Conversation.tsx, apps/web/src/assistant/assistant-copy.ts | RFC 39.2 S2 | | astra | pending | | |
| c | M | apps/web/src/app/routes.ts, apps/web/src/library/FindDataScreen.tsx, apps/web/src/opendata/, apps/web/src/steps/data/DataStep.tsx | RFC 39.1 C3 | | astra | pending | | |
| d | M | apps/web/src/editor/state/, apps/web/src/assistant/Composer.tsx | RFC 39.6 A1 | | astra | pending | | |

### Phase 3: keep the request and check the answer

Demo: extend U to 48 months and finish the requested title from an editable draft. Ask R who tied.
Depends on: phase 2

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/assistant/import-handoff.ts, apps/web/src/assistant/session-find-data.ts, apps/web/src/assistant/assistant-session.ts, apps/web/src/assistant/AssistantPanel.tsx, apps/web/src/assistant/FindDataPanel.tsx | RFC 39.3 D1, D2 | | astra | pending | | |
| b | M | packages/core/src/assistant/compare.ts, packages/assistant/src/loop.ts, packages/assistant/src/tool-execution.ts, apps/web/src/assistant/session-reply.ts, apps/web/src/assistant/Conversation.tsx | RFC 39.5 E3 | | astra | pending | | |
| c | M | apps/web/src/assistant/request-disclosure.ts, apps/web/src/assistant/SentPopover.tsx, apps/web/src/assistant/SentDialog.tsx, apps/web/src/assistant/assistant-preview.ts, apps/web/src/assistant/find-data-run.ts | RFC 39.2 S1 | | astra | pending | | |
| d | S | apps/web/src/assistant/next-step-examples.ts, apps/web/src/assistant/NextStep.tsx, apps/web/src/assistant/example-requests.ts | RFC 39.4 G1 | | astra | pending | | |

### Phase 4: remembered choices, drafts and status

Demo: turn on the public-data default, switch charts without losing a draft, undo from the editor and see the reply marked Undone.
Depends on: phase 3

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/assistant/row-permission.ts, apps/web/src/assistant/assistant-session.ts, packages/library/src/assistant-record.ts | RFC 39.2 S3 | | astra | pending | | |
| b | M | apps/web/src/assistant/session-reply.ts, apps/web/src/assistant/Conversation.tsx, packages/assistant/src/loop.ts, packages/core/src/assistant/transcript.ts, apps/web/src/editor/commands/run-operation.ts | RFC 39.6 A2 guard, A3, A5 | | astra | pending | | |
| c | M | apps/web/src/assistant/assistant-draft.ts, apps/web/src/assistant/AssistantPanel.tsx, apps/web/src/assistant/Composer.tsx, apps/web/src/assistant/session-candidates.ts, apps/web/src/assistant/NewChartSuggest.tsx | RFC 39.6 A4, 39.4 G3 | | astra | pending | | |

### Phase 5: evidence in view and crossed journeys

Demo: the five acceptance journeys in the product README, on the Docker build.
Depends on: phase 4

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/steps/data/DataStep.tsx, apps/web/src/assistant/DataPlanCard.tsx, apps/web/src/steps/visualize/annotate/TextSection.tsx | RFC 39.5 E1 display, 39.6 A6 | | astra | pending | | |
| b | S | packages/assistant/eval/, docs/, apps/web/src/assistant/author-journey.browser.test.tsx | product README journeys | | astra | pending | | |

## Log

- 2026-12-29: The plan critique was skipped, as the profile allows: the RFCs were reviewed against the code and all 21 cases on this thread the same day.
- Lanes write their own tests from the RFC test lists, because the user asked for the execution work to go to Astra. The orchestrator checks them against `.claude/rules/testing.md` and repeats a sample of mutations.

## Follow-ups
