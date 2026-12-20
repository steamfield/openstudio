# Sprint: bug sweep (seven editor bug reports)

Skill: sprint. On resume, re-read `/Users/riley/.claude/plugins/cache/claude-essentials/ce/6.2.1/skills/sprint/SKILL.md` and this file first.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.2.1/shared/scripts/plan_graph.py
Started: 1796886979. Timebox: none. Landing branch: sprint/bug-sweep (worktree `.claude/worktrees/bug-sweep`).
Progress: all three phases landed 2026-12-10 (bug-sweep-phase-1, -phase-2, bug-sweep-final); lane 3/d cut; final review fixed.
Executor: Codex lanes through the foreman CLI (gpt-6.1-sol, never 6.2), one foreman contract per lane built from the brief in the phase file. No in-run `codex exec` review; one opus `ce:code-reviewer` phase review after phases 1 and 2, and one final review after phase 3.
Gate: the full gate in `AGENTS.md`, plus `rr vitest-ci` on the Linux host before the merge to main.
Filtered tests: `bun run test -- --project web-browser <files> --maxWorkers=4` (core files: `--project core`). Each changed test file runs once per change; rerunning after a correction is expected. No full-suite runs from a lane. Typecheck: `bun run typecheck`. Lint: `bun run lint`.
Worktree setup: `bun install --frozen-lockfile`.
Demo: `bun run dev`, then the per-phase steps below in the editor at the dev URL.

## Spec

Seven user bug reports, each reproduced and root-caused before planning (findings in `## Log`). Each lane fixes one or two of them in the product and adds regression tests that follow `ce:writing-tests` and `.claude/rules/testing.md`, each seen failing once with the fix reverted.

- In scope: bugs 1, 3, 4, 5, 6, 7 in this repo, and the error-state audit in [error-audit.md](error-audit.md) (user request, 2026-12-10): every error a user can hit on these surfaces says what happened, why and what to do, in the right tone, beside the control that caused it, with a button where a fix exists.
- Out of scope (user decision): bug 2, the 30-day sliding OpenData key lifetime. It has to land in the opendata repo (`APP_KEY_TTL` and `validate_key`), and its likely real cause is that each new OpenStudio connect on the same origin revokes the previous key (`rotate_app_key`). Listed under Deferred.
- Error model: refusals keep their typed classes (`AGENTS.md` invariant) and get new words per [error-audit.md](error-audit.md). Operation refusals show as warnings, unexpected failures as danger, and an error caused by one control shows beside that control.

### Decisions (user, 2026-12-10)

1. Bug 5 focus rule: a mouse click on a canvas part that was not already selected focuses and selects its Inspector input. A click on the part that is already selected leaves focus on the chart, so arrow-nudge, Delete, Tab cycling and Enter keep working. Keyboard selection (Tab on the chart) and note-list row presses never move focus.
2. Bug 5 routing: chrome (title, subtitle, notes, source, byline) clicks open Annotate > Text (reverses RFC 07's "a chrome ref opens nothing"). An axis click on the Annotate tab opens Refine (reverses RFC 06), except while a note placement tool is armed, which keeps today's behavior.
3. Bug 3: picking a suggested chart while the run is still going applies it, stops the run (no further candidates), and goes to Visualize as today.
4. Bug 2 deferred.
5. Error states: all of the audit goes in (phases 1 to 3). A rejected grid value keeps the cell editor open with the typed text, a danger edge, a reason under the cell and a fix action; DESIGN.md gains that Data grid error row.

### Assumptions (defaults chosen without grilling; override any)

- Bug 4: the "Choose a chart type in Visualize." step no longer shows once the author has chosen a chart (a chart-type choice or a candidate pick). "Or ask for something specific" offers read the current spec: an offer the chart already satisfies is dropped (same chart type and assignment; title and description both written), columns are named by their field label, and offers that need row values (for example "Point out the highest ...") appear only while "Send rows for this chart" is on. Offers never switch the rows toggle on, since that is a consent control.
- Bug 6: only a successful export's notice (`source: 'export'`, tone `info`) closes itself after 3 s; the timer pauses while the notice is hovered or has focus. Failures, refusals, save failures and operation notices stay until dismissed. The close button moves into the title row for every editor notice. No switch to React Aria toasts (that would change DESIGN.md's inline notice).
- Bug 7: row identity is only a hidden `role: 'identity'` field. A visible key column (`sourceKey` that is a data column, as in the ranking, change and distribution samples) is ordinary data for every source operation and the grid: editable, and never filled with a generated id when a row is added. `data.setCells` refuses only an edit that leaves that key empty or duplicated, with its own sentence.
- Bug 1: the find page's expired state becomes its own status kind with a Reconnect button; the copy stops saying "expired" because a revoked key and an expired key look the same to us.
- Phase 1 review (opus): 5 follow-ups, 3 upgraded to block since an author hits them in normal use. (1) split titles break at dotted values (St. Louis, U.S. GDP): fixed in 2/c (splitter) and 2/d (quoted key sentences). (2) Filter rows and Stack columns hid a sample's visible key until a row was added: fixed inline, they exclude lockedIdentityField. (5) a refusal cleared on a Visualize tab switch: fixed inline, state records routeStep and clears on a step change only. (3) a key edit may remount the row and drop focus: unverified, given to 2/d with a focus assertion. (4) a mid-run pick skipped the usage refresh: fixed inline.
- Phase 1 Linux run: 13 browser tests asserted a refusal's whole sentence; fixed by lane 1/fix. Lane 1/b's visible info live region duplicated the hidden announcer; reverted inline. EmbedSection "local CSP" and site publish "Replay" failed once under shard load and pass alone on main and on the branch; watching.
- Phase 2 review (opus): 4 follow-ups, all upgraded to block and sent to lane 2/fix: a rejected cell draft lost silently on navigation; a grouped line chart still offered its own line chart; source-reading's chart-use refusal kept the old wording; the plotted-column paste branch had no test.
- Lane 3/d (note ids, audit row 22) cut: every path into the editor repairs missing or duplicate note ids through withAnnotationIds (newProject, v1 migration, parseEnvelope, updateSpec, annotation.add), and import, View JSON, operations, assistant candidates, outside changes and MCP all pass through one of them. No reachable state to guard.
- Final review (opus): 4 follow-ups, all sent to lane 3/fix: Try again on refusals that can't succeed (and the 3x image refusal outliving a scale change); an early unexpected failure claiming changes were kept; ending notices live inside the already-live log (double announcement); dead exportFailed action.

## Contracts and layout

Green scaffold, committed by the orchestrator before phase 1 dispatch (behavior-neutral, so every existing test stays green):

- `EditorNotice` and the `noticeShown` action (`apps/web/src/editor/state/state.ts`) take a required `tone: EditorNoticeTone` (`'info' | 'warning' | 'danger'`), an optional `body` (the next step, rendered under the title), `refusal?: true` (marks a refused operation, the only kind of notice a later good edit may clear) and `actions?: readonly EditorNoticeAction[]` (`'downloadProject' | 'openJson'`, rendered by `EditorNotice.tsx` as Download project / View JSON buttons before the close button). Every current dispatcher passes the tone it renders today (`info` where it relied on the old default), so lanes change values in files they own. A lane that needs another recovery button adds an id to `EditorNoticeAction` and its button in `EditorNotice.tsx` only if it owns that file; otherwise it reports the need.

Title and body convention for operation refusals: core refusal messages stay one string, written as "What happened. What to do next." The editor shows the first sentence as the notice title and the rest as the body (lane 1/b adds the split in `applyWithNotice`; a quoted value such as “8.1*” or a number such as 1,234.5 never splits). MCP and HTTP callers keep getting the whole sentence, so no refusal class or refusal list changes.

Cross-lane touch points:

- Lane 1/b owns the notice plumbing (tone mapping, the title/body split, stale clearing of `refusal` notices only, layout). Danger notices keep `role="alert"` and warning notices `role="status"`; other lanes' tests query those roles.
- Tone mapping for operation results, used by every lane: `refused`, `input`, `invalid` → `warning`; `unexpected` → `danger`; a user's own action → `info`.
- Lane 2/b adds per-chart editor state (`focusRequest`) in `state.ts`; the per-chart reset invariant in `AGENTS.md` applies. 1/b also edits `state.ts` in phase 1; phase 2 starts from the merged result.
- Copy changes: the "Expected refusals are typed" invariant in `AGENTS.md` (refusal lists in `apply.ts`, `importing.ts`, `chart-session.ts`, `library-failure.ts`, `wire.ts`, `thrownFailure`) must still agree. A lane that changes a sentence greps `apps/site` and `e2e/` for it and updates docs or demo scripts that quote it (`e2e/docs-demo-labels.spec.ts`).
- Existing tests that assert a sentence a lane rewrote may be updated by that lane to the new exact sentence; the lane lists them in its report, and the orchestrator accepts them at `check-lane`.

## Phase dictionary and cut line

| Phase | Band | Focus | Brief file |
| --- | --- | --- | --- |
| Phase 1 | Committed | Bugs 7, 6, 1, 3, and the notice plumbing that makes every error visible | [phase-1-mvp.md](phase-1-mvp.md) |
| Phase 2 | Committed | Bugs 4 and 5, Data grid errors at the cell, plain data refusals | [phase-2.md](phase-2.md) |
| Phase 3 | Committed | Error states on exports, inspector fields, assistant endings, notes | [phase-3.md](phase-3.md) |

Error-state rows are numbered in [error-audit.md](error-audit.md).

### Cut line: Deferred (ask before starting)

- **Bug 2: 30-day sliding OpenData key** - Deferred by the user. Lands in the opendata repo: `APP_KEY_TTL` to 30 days, extend `expires_at` in the throttled `last_used_at` update in `validate_key` (both paths), a migration capping current app keys, and a product call on whether a connect from a second device should stop revoking the first key.
- **403 is read as "expired"** - `client.ts:244` maps 403 to `auth`, so a read-only refusal forgets a working key. Found during bug 1; not reported by the user.
- **Selection source in OpenChart** - lane 2/b detects pointer selection in the editor's preview host; a `source: 'pointer' | 'keyboard' | 'api'` on OpenChart's `onSelect` would be the general fix. Fits OpenChart on its own: any editor built on its selection needs to know whether a person clicked.
- **Action buttons on operation refusals** - audit rows 6 and 25 want **Open Chart type** / **Show step** buttons on core refusals, which needs a way for an `OperationRefusedError` to carry a recovery action. Phase 2 rewrites the words only.
- **Repair operation for duplicate note ids** - audit row 22's **Fix notes** needs a new operation (and its one-path test). Phase 3 points to View JSON instead.

## Phases

### Phase 1: data edits, notices, reconnect, streaming picks

Scaffold: 2b0453093cb24c3ab635e787445abe88490acd62
Tag: bug-sweep-phase-1

Demo: edit `country` row 1 in the "A clear comparison" sample's Data tab and blur, it stays; delete a column the chart uses, a warning notice with a short title and next step appears, and clears after the next good edit; export a PNG, the notice's X is on the title line and it closes after 3 s; on `/new/find?q=texas%20school%20enrollment` with a revoked key, Reconnect OpenData reruns the search; on Data, Suggest charts shows "Building ..." and the first suggestion is pickable while the next builds.
Checkpoint: none (no timebox)

| Lane | Size | Owns files | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| a | L | packages/core/src/operations/source-cells.ts, packages/core/src/operations/source-cells.test.ts, packages/core/src/operations/source-rows.ts, packages/core/src/operations/source-rows.test.ts, packages/core/src/operations/source-columns.ts, packages/core/src/operations/source-columns.test.ts, packages/core/src/operations/row-identity.ts, packages/core/src/operations/row-identity.test.ts, packages/core/src/project.ts, apps/web/src/editor/state/source-data.ts, apps/web/src/steps/data/grid.ts, apps/web/src/steps/data/key-column-edits.browser.test.tsx | gpt-6.1-sol | merged | foreman/bs-1a | key column is data: edit saves, added rows get no id, duplicate/empty refused, paste aligned |
| b | M | apps/web/src/ui/Notice.tsx, apps/web/src/editor/EditorNotice.tsx, apps/web/src/editor/editor-notice.browser.test.tsx, apps/web/src/editor/commands/run-operation.ts, apps/web/src/editor/commands/commands.ts, apps/web/src/editor/state/overlayReducers.ts, apps/web/src/editor/state/state.ts, packages/core/src/operations/apply.ts, apps/web/src/editor/notice-tone.browser.test.tsx, apps/web/src/editor/commands/commands.test.ts, apps/web/src/editor/commands/repeat-fixes-notice.test.ts, apps/web/src/editor/commands/run-operation.test.ts, apps/web/src/editor/editor-notice-local.browser.test.tsx, apps/web/src/editor/repeat-fixes-regressions.browser.test.tsx, apps/web/src/editor/storage-full.browser.test.tsx, apps/web/src/steps/data/columns.browser.test.tsx, e2e/local-mode.spec.ts, packages/core/src/operations/apply.test.ts | gpt-6.1-sol | merged | foreman/bs-1b | refusals warn, bugs are danger, stale refusals clear, X on the title line, export notice closes at 3 s |
| c | M | apps/web/src/opendata/use-dataset-search.ts, apps/web/src/opendata/copy.ts, apps/web/src/opendata/client.ts, apps/web/src/opendata/connect.ts, apps/web/src/library/FindDataScreen.tsx, apps/web/src/opendata/find-data-search.browser.test.tsx | gpt-6.1-sol | merged | foreman/bs-1c | Reconnect reruns the search; search and connect errors say what to do and offer the button |
| d | M | apps/web/src/assistant/NewChartSuggest.tsx, apps/web/src/assistant/assistant-session.ts, apps/web/src/assistant/candidate-builder.ts, apps/web/src/assistant/new-chart-suggest.browser.test.tsx, apps/web/src/assistant/assistant-candidates.browser.test.tsx | gpt-6.1-sol | merged | foreman/bs-1d | finished candidates pickable mid-run, pick stops the run, suggestion errors offer Try again |

### Phase 2: next step after a pick, canvas focus, Data grid errors

Demo: pick a suggested line chart, the assistant panel offers no "Choose a chart type" step and no offers the chart already satisfies; click the chart title, the Title field is focused with its text selected; click the y axis on Layout, Refine opens with Vertical axis expanded and its title selected; type `8.1*` into a number cell, the editor stays open with the text, a danger edge and a reason under it, and Read Rate as text fixes it; delete a column with one data row left, the refusal says why in plain words.
Depends on: phase 1
Scaffold: 8bc1d66223d50021d6654a28ddfb1ed47d729dfa
Tag: bug-sweep-phase-2
Checkpoint: none (no timebox)

| Lane | Size | Owns files | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/assistant/next-step-examples.ts, apps/web/src/assistant/next-step-examples.test.ts, apps/web/src/assistant/NextStep.tsx, apps/web/src/assistant/AssistantPanel.tsx, apps/web/src/assistant/next-step.browser.test.tsx, apps/web/src/assistant/author-journey.browser.test.tsx, apps/web/src/assistant/ReplyChanges.tsx, apps/web/src/assistant/Conversation.tsx | gpt-6.1-sol | merged | foreman/bs-2a | offers read the spec and rows toggle; no choose step after a pick; stale change row explained inline |
| b | L | apps/web/src/editor/canvas/selection-route.ts, apps/web/src/editor/canvas/selection-route.test.ts, apps/web/src/editor/canvas/useCanvasParts.ts, apps/web/src/editor/canvas/Preview.tsx, apps/web/src/editor/state/state.ts, apps/web/src/editor/state/selection.ts, apps/web/src/ui/Section.tsx, apps/web/src/steps/visualize/annotate/AnnotateTab.tsx, apps/web/src/steps/visualize/annotate/AnnotationsSection.tsx, apps/web/src/steps/visualize/annotate/AnnotationSettings.tsx, apps/web/src/steps/visualize/annotate/TextSection.tsx, apps/web/src/steps/visualize/refine/RefineSections.tsx, apps/web/src/steps/visualize/refine/AxisSection.tsx, apps/web/src/steps/visualize/refine/ColorsSection.tsx, apps/web/src/steps/visualize/refine/select-regressions.browser.test.tsx, apps/web/src/editor/canvas/canvas-focus.browser.test.tsx, plans/archive/technical/06-refine-controls.md, plans/archive/technical/07-annotations-and-text.md, apps/web/src/editor/Canvas.tsx, apps/web/src/editor/canvas/preview-contract.browser.test.tsx, apps/web/src/editor/canvas/preview-contract.ts, apps/web/src/editor/canvas/preview-regressions.browser.test.tsx, apps/web/src/editor/canvas/useControlledSelection.ts, apps/web/src/editor/state/state.test.ts, apps/web/src/editor/table-header-select.browser.test.tsx, apps/web/src/steps/visualize/refine/TableColumnSection.tsx | gpt-6.1-sol | merged | foreman/bs-2b | every routed part focuses its field on first click; canvas keyboard intact |
| c | L | apps/web/src/steps/data/DataGrid.tsx, apps/web/src/steps/data/grid/GridCell.tsx, apps/web/src/steps/data/grid/useGridClipboard.ts, apps/web/src/steps/data/usePasteData.ts, apps/web/src/steps/data/ColumnMenu.tsx, packages/core/src/reading/cells.ts, packages/core/src/reading/cells.test.ts, DESIGN.md, apps/web/src/steps/data/cell-errors.browser.test.tsx, apps/web/src/steps/data/DataStep.tsx, apps/web/src/steps/data/ColumnHeader.tsx, apps/web/src/steps/data/ColumnNotices.tsx, apps/web/src/editor/commands/run-operation.ts, apps/web/src/editor/commands/run-operation.test.ts, apps/web/src/editor/storage-full.browser.test.tsx, apps/web/src/steps/data/column-header.browser.test.tsx, apps/web/src/steps/data/data-edits.browser.test.tsx, apps/web/src/steps/data/grid.browser.test.tsx, apps/web/src/steps/data/grid.ts, apps/web/src/steps/data/grid/types.ts, packages/core/src/import/table.test.ts, packages/core/src/operations/column-type.test.ts, packages/core/src/operations/data.test.ts, packages/core/src/operations/source-cells.test.ts, packages/core/src/reading/column-usage.test.ts, packages/core/src/reading/column-usage.ts, packages/core/src/reading/columns.test.ts, packages/core/src/recipe/filter.test.ts | gpt-6.1-sol | merged | foreman/bs-2c | rejected value keeps the editor open with a reason and fix; paste and Read as Number refusals name the cell and offer the fix |
| d | M | packages/core/src/operations/source-cells.ts, packages/core/src/operations/source-rows.ts, packages/core/src/operations/source-columns.ts, packages/core/src/operations/source-cells.test.ts, packages/core/src/operations/source-rows.test.ts, packages/core/src/operations/source-columns.test.ts, apps/web/src/steps/data/RenameColumnDialog.tsx, apps/web/src/steps/data/data-refusals.browser.test.tsx, apps/site/src/content/docs/add-data/fix-cells-and-columns.mdx, apps/web/src/assistant/assistant-candidates.browser.test.tsx, apps/web/src/assistant/new-chart-suggest.browser.test.tsx, apps/web/src/editor/notice-tone.browser.test.tsx, apps/web/src/steps/data/columns.browser.test.tsx, apps/web/src/steps/data/grid.browser.test.tsx, apps/web/src/steps/data/hidden-columns.browser.test.tsx, apps/web/src/steps/data/key-column-edits.browser.test.tsx, apps/web/src/steps/data/rows.browser.test.tsx, packages/core/src/chart-types/symbol-map-regressions.test.ts, packages/core/src/geography/match-columns-regressions.test.ts, packages/core/src/operations/recipe-derived-review.test.ts | gpt-6.1-sol | merged | foreman/bs-2d | every data refusal says what, why and the next step in plain words |

### Phase 3: error states on exports, inspector fields, assistant endings, notes

Demo: make a PNG export fail, the reason and Try again appear under Export image; type 1 into an axis tick count, "Use 2 ticks or more." shows under the field; press Stop during a reply, the notice is a plain info "Stopped"; click a note with a duplicate id, one plain sentence points to View JSON.
Depends on: phase 2
Scaffold: 06a467d4016303f475bd247a275b0eb4a527f828
Tag: bug-sweep-final
Checkpoint: none (no timebox)

| Lane | Size | Owns files | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/editor/commands/downloads.ts, apps/web/src/editor/commands/image-export.ts, apps/web/src/steps/publish/ImageSection.tsx, apps/web/src/steps/publish/EmbedSection.tsx, apps/web/src/steps/publish/GetTheData.tsx, packages/core/src/embed-document.ts, apps/web/src/steps/publish/export-errors.browser.test.tsx, apps/web/src/editor/state/overlayReducers.ts, apps/web/src/editor/commands/commands.ts, apps/site/src/content/docs/make-the-chart/maps.mdx, apps/site/src/content/docs/share/embed-on-your-site.mdx, apps/site/src/content/docs/share/export-an-image.mdx, apps/web/src/charts/geography-regressions.browser.test.tsx, apps/web/src/charts/geography.browser.test.tsx, apps/web/src/editor/commands/commands.test.ts, apps/web/src/editor/editor-notice.browser.test.tsx, apps/web/src/editor/export-failure.browser.test.tsx, apps/web/src/steps/publish/EmbedSection.browser.test.tsx, apps/web/src/steps/publish/ImageSection.browser.test.tsx, apps/web/src/steps/publish/PublishedData.tsx, apps/web/src/steps/publish/useImageMeasurement.ts, packages/core/src/embed-document.test.ts | gpt-6.1-sol | merged | foreman/bs-3a | export failures show beside their button with Try again, once |
| b | M | packages/core/src/operations/refine-marks.ts, packages/core/src/operations/refine-axis-scale.ts, packages/core/src/operations/columns.ts, apps/web/src/steps/visualize/refine/AxisSection.tsx, apps/web/src/steps/visualize/refine/AxisScaleRows.tsx, apps/web/src/steps/visualize/refine/LinesSection.tsx, apps/web/src/steps/visualize/refine/BarsSection.tsx, apps/web/src/steps/visualize/chart-type/ColumnsSection.tsx, apps/web/src/steps/visualize/refine/field-errors.browser.test.tsx, apps/site/src/content/docs/make-the-chart/axes-labels-sorting.mdx, apps/web/src/steps/visualize/refine/should-regressions.browser.test.tsx, apps/web/src/ui/Slider.tsx, apps/web/src/ui/Switch.tsx, packages/core/src/operations/axis-scale-regressions.test.ts, packages/core/src/operations/refine-axis-scale.test.ts, packages/core/src/operations/refine-marks.test.ts, packages/core/src/operations/should-inputs.test.ts | gpt-6.1-sol | merged | foreman/bs-3b | inspector input refusals show under their control in plain words |
| c | M | apps/web/src/assistant/assistant-copy.ts, apps/web/src/assistant/Conversation.tsx, apps/web/src/assistant/assistant-session.ts, apps/web/src/assistant/AssistantPanel.tsx, apps/web/src/assistant/assistant-endings.browser.test.tsx, apps/web/src/assistant/assistant-panel.browser.test.tsx, apps/web/src/assistant/assistant-session.browser.test.tsx, apps/web/src/assistant/author-journey.browser.test.tsx, apps/web/src/assistant/conversation.browser.test.tsx, apps/web/src/assistant/organization.browser.test.tsx, apps/web/src/assistant/setup-card.browser.test.tsx | gpt-6.1-sol | merged | foreman/bs-3c | Stop is info, limits warn briefly, errors offer Try again, org errors show in the panel |
| d | S | apps/web/src/steps/visualize/annotate/AnnotationList.tsx, apps/web/src/editor/canvas/useCanvasParts.ts, apps/web/src/steps/visualize/annotate/note-id-errors.browser.test.tsx | gpt-6.1-sol | cut | foreman/bs-3d | one plain wording and tone for an unselectable note |

## Log

- 2026-12-10 investigation (four read-only agents, bug 7 reproduced in a throwaway browser test):
  - Bug 1: `FindDataScreen.tsx:276` renders the expired state as a bare paragraph after `use-dataset-search.ts:154-162` forgets the key; the connect machinery is already on that screen (`useConnectOpenData`, `:70`; Sign up free notice at `:263-275`). The failed status is cached per question (`:160`), so revisiting restores it.
  - Bug 2: OpenData app keys are a fixed 90 days (`app_connect.py:38,189`) and never slide; each new connect on the same origin revokes the last key (`api_key.py:230-268`). Deferred.
  - Bug 3: candidates stream in already; `NewChartSuggest.tsx:143` disables buttons while `view.running`, and `pickCandidate` (`assistant-session.ts:1534`) refuses while running. Loading is a bare `<output>` (`:149`), not the Working indicator DESIGN.md asks for.
  - Bug 4: `showingNextStep` (`AssistantPanel.tsx:158-165`) ignores chart state; off the Data route `NextStep.tsx:37` always says "Choose a chart type". `nextStepExamples` (`next-step-examples.ts:10-28`) reads only the source, names raw columns, and ignores the rows toggle.
  - Bug 5: `routeSelection` switches tabs and `Section` reveals and scrolls (`Section.tsx:107-115`), but nothing focuses an input; chrome routes nowhere (`selection-route.ts:21`); Annotate keeps the tab on an axis click (`:22`). OpenChart's keyboard editing lives on the SVG, hence decision 1.
  - Bug 6: the X is the inline `Notice`'s `actions` row (`Notice.tsx:52-62`, `flex-col`), passed from `EditorNotice.tsx:29-39`; no timer exists.
  - Bug 7: the grid hides only `role: 'identity'` fields (`source-data.ts:10-12`) but `setCells` also refuses `project.sourceKey` (`source-cells.ts:83-86`), which samples set to a visible data column (`ranking` keys on `country`). Refusals dispatch `noticeShown` with no tone (`run-operation.ts:205-214`), so they render as info, hence "blends in".

- 2026-12-10 DA plan critique (sonnet), all applied except one:
  - Fixed: 1/a's `emptyRows` already writes `newId()` into a visible key (`source-rows.ts:63-65`), and `source-columns.ts`/`row-identity.ts` branch on the same field. The lane now splits row identity from the visible key across every caller and owns those files.
  - Fixed: 2/a's "chosen" signal would need per-chart state in `state.ts` (owned by 2/b). It now derives it from the project alone.
  - Fixed: 1/d's mid-run pick leaves `running` true until the aborted run settles (`assistant-session.ts:628,1522`). The brief now requires an idle session at once and ignores late events.
  - Fixed: 1/a adds a case for a note anchored to an edited row.
  - Rejected: moving 1/b's hover/focus pause to phase 2. It is a few lines in the same timer, and WCAG 2.2.1 wants a self-closing message to be pausable.

- 2026-12-10 second DA critique (sonnet, on the error-state lanes), all applied:
  - The scaffold now adds `warning`, `refusal` and `actions` to the notice (only `refusal` notices clear on a good edit, so assistant, save, read-only and operation notices never do).
  - Title/body for core refusals is a split of the existing sentence in the editor, so no refusal class, list or MCP path changes.
  - 2/c owns `DataStep.tsx`, `ColumnHeader.tsx`, `ColumnNotices.tsx` and `run-operation.ts` to get the refusal back without the notice row, and its brief now covers `CellEditor`'s `settled` flag, refocus and a popover caption over fixed-height rows.
  - 3/a owns `overlayReducers.ts` and `commands.ts` to retire the old export-failure path; row 33 names the map's Try again rather than adding a button; 3/b owns `ColumnsSection.tsx` for row 35.

## Follow-ups
- Main's CI is red before this sprint: site e2e walkthrough "moves nothing below it" (desktop). Site Vitest under six-shard load: annotate demo (17 cases), publish Replay, EmbedSection local CSP fail intermittently; all pass alone on Linux.
- `ValuesPicker.browser.test.tsx` "tick five companies..." timed out at 30 s once in the final `rr vitest-ci` shard 5 (its file took 107 s under load). Alone on Linux it takes 4.1 s on both this branch and main, and 12 s in a Dec 9 shard run: load-sensitive before this sprint, not slower after it.
- Site e2e walkthrough "moves nothing below it" (desktop) flaked on main's last CI run (d98ca960, a Docker-only change); 1 failure in the last 40 failed CI runs.
