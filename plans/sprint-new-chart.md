# Plan: `#/new`, find data and the assistant panel

Skill: sprint. Profile: sprint. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.12/shared/scripts/plan_graph.py
Started: 2026-12-02 23:20 (epoch 1796276068). Timebox: none. Landing branch: sprint/new-chart-find-data.
Gate: `bun run lint && bun run typecheck && bun run test && bun run test:server && bun run test:e2e` (not timed). Filtered tests: `bun run test -- --project web-browser <files> --maxWorkers=4`. Typecheck: `bun run typecheck`.
Runner: plain commands.
Worktree setup: `bun install --frozen-lockfile`.
Progress: done. All four phases and the final-review fixes landed and merged to main; full gate green on 8daf635 (7,938 Vitest, 695 server, 87 Playwright).

Lanes run on Codex through foreman (gpt-6.1-sol or gpt-6.1-terra, never 6.2), one contract per lane written from the brief here. Codex's in-run review is dropped; lanes touching state get an opus `ce:code-reviewer` lane review, and one final review covers the whole diff. Lanes run only their filtered tests, once. The orchestrator draws the mock boards.

## Spec

Feedback on `#/new` and the assistant flow it leads into, from the approved plan of 2026-12-02. Authors mostly arrive with their own file, so `#/new` leads with one import box and offers public data as a quiet link to its own route. In the editor, the assistant never starts a run or picks a model for the author, has one composer, and renders its replies as markdown.

In scope:
- OpenData connect accepts an account with no email address (done in the scaffold).
- Assistant replies render markdown, hex colors in code spans carry a swatch, and long "What changed" rows wrap.
- No run starts without a press: not the find-data run after setup, not chart suggestions after "Use this data".
- No model is preselected the first time; the author's choice is remembered per provider.
- One composer at the foot of the panel; "Suggest charts" is an action on it.
- `#/new`: one box that takes pasted text or a dropped file. Find data moves to `#/new/find`, with scannable result rows and a dataset detail view.
- Every OpenData link opens a new tab.

Out of scope:
- The OpenData-side fix that fills `users.email` from Clerk (its own change in the opendata repo).
- A manual OpenData browse or download path; phone layouts for the editor; choosing a default model by evaluation.

Assumptions:
- Phases land on a new branch, `sprint/new-chart-find-data`.
- Phases 2 and 3 (one composer, then no automatic runs; ordered that way so the waiting state has the single composer to fill) reuse existing panel components and go ahead on the approved plan text; phase 4 is new visual design and waits for the mock boards to be approved.
- The blank-email cause of the connect failure is inferred from both codebases and not yet seen on a live response.

Error model: unchanged. Expected refusals are typed and shown as written (`ConnectError`, `KeyStorageError`, `ImportRefusedError`, `ProjectFormatError`); anything else shows a fixed sentence and logs. Markdown rendering has no failure state: text that isn't valid markdown shows as its literal characters, and raw HTML in a reply is shown as text.

## Contracts (scaffold commit)

- `react-markdown` 10.1.0 in the workspace catalog and `apps/web`.
- `apps/web/src/opendata/connect.ts`: `exchange` requires a valid key and returns `email: ''` when OpenData sends none.

Layout of new modules:

    apps/web/src/assistant/
      ReplyText.tsx        renders one assistant reply's markdown as React elements in the design tokens (phase 1)
      model-choice.ts      reads and writes the author's chosen model per provider in localStorage (phase 2)
    apps/web/src/opendata/
      FindDataScreen.tsx   the `#/new/find` page: search field, result rows, connect states (phase 4)
      DatasetRow.tsx       one search result as a scannable row (phase 4)
      DatasetDetail.tsx    one dataset's description, limitations and columns, with "Use this dataset" (phase 4)
    apps/web/src/library/
      ImportBox.tsx        the one box on `#/new` that takes pasted text or a dropped file (phase 4)

## Phases

### Phase 1: replies render markdown (MVP)

Scaffold: 25992a5
Tag: new-chart-phase-1
Demo: `bun run dev`, open a chart, ask the assistant for a change; the reply shows bold, lists and code formatted, `#0f766e` with a swatch, and long change rows wrapped with no sideways scroll.
Test cases:
- A reply with a paragraph, bold text, a bulleted list, inline code and a fenced code block renders those as strong, list, code and code-block elements, with no literal `**`, backticks or list dashes left in the text.
- An inline code span whose whole text is a hex color (`#fff`, `#ffff`, `#0f766e`, `#0f766e80`) shows a swatch with that computed background before the value; the value text stays.
- `#123` in prose (outside a code span), `` `#12` ``, `` `#ggg` `` and `` `color: #fff` `` show no swatch.
- Raw HTML in a reply (`<script>`, `<img src=x onerror=...>`) is shown as text and creates no element.
- A markdown link opens in a new tab with `rel="noopener noreferrer"`; a `javascript:` link is not a working link. A markdown image renders no `img`.
- An unclosed `**` renders as literal characters and nothing throws.
- A heading in a reply renders as strong body text, not a heading role above the panel's own.
- The author's own request with `**stars**` shows them literally.
- The find-data reply (`FindDataPanel`) renders markdown the same way.
- A "What changed" row with a long label wraps, and the conversation log's `scrollWidth` equals its `clientWidth`; a reply with a long unbroken string also leaves them equal.
- A reply that grows while it streams keeps rendering (two different texts in sequence on the same entry).
- An empty reply renders nothing. A `data:` link is inert. Uppercase hex (`#FFF`) gets a swatch. A fenced block whose whole content is `#fff` gets none. A reply with CRLF line endings renders its list and fenced block. A markdown table stays literal text.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | `apps/web/src/assistant/ReplyText.tsx`, `apps/web/src/assistant/reply-text.browser.test.tsx`, `apps/web/src/assistant/Conversation.tsx`, `apps/web/src/assistant/ReplyChanges.tsx`, `apps/web/src/assistant/FindDataPanel.tsx`, `apps/web/src/assistant/conversation.browser.test.tsx`, `apps/web/src/styles/`, `DESIGN.md` | `DESIGN.md`, `.claude/rules/testing.md`, `apps/web/src/ui/CodeBlock.tsx`, `apps/web/src/ui/ColorChips.tsx` | | gpt-6.1-sol | merged | foreman/nc-1a | reply-text and conversation tests pass |

#### Lane a brief

- Goal: assistant replies are markdown, and today they print raw. Render them as formatted text in the panel's type, show a color swatch beside hex colors written as code, and stop long change rows from making the panel scroll sideways.
- Interface: new `ReplyText({ text }: { text: string })` in `apps/web/src/assistant/ReplyText.tsx`, built on `react-markdown` (already installed; no other dependency, no remark or rehype plugins). Used at `Conversation.tsx` (the assistant entry's `entry.text` paragraph) and `FindDataPanel.tsx` (`data.reply`).
- Behavior: the test cases above. Element mapping: paragraphs and list items `type-body text-ink`; `strong` as `type-body-strong`; `em` italic; inline code `type-code` on `bg-panel`; fenced code in a `line` frame in `type-code` that scrolls inside itself (reuse `CodeBlock` from `apps/web/src/ui` if its title bar fits, otherwise a plain framed `pre`; say which); headings of every level as one strong body line; block quotes with a `line` left rule; links `underline`, `target="_blank"`, `rel="noopener noreferrer"`; images dropped; tables, if react-markdown's default parser produces none without a plugin, stay literal text. The swatch is a small square (`size-3`) with a `line` edge and the color as its background, `aria-hidden`, inline before the value. Follow how `apps/web/src/ui/ColorChips.tsx` sets a dynamic background so `design-rules.test.ts` still passes.
- Entry points: `Entry` in `Conversation.tsx` for `role === 'assistant'` (also while `status === 'running'`, when text grows); `FindDataPanel.tsx` `data.reply`; `ReplyChanges.tsx` rows. The `role === 'you'` bubble and the divider stay plain text. `NewChartSuggest`, `DataPlanCard` and `FindDataSteps` print fixed or structured copy, not model prose, and are out of scope.
- Invalid inputs: empty string renders nothing; raw HTML shows as text; a `javascript:` or `data:` link is inert; a 20,000-character reply with no spaces wraps; a hex-looking code span with the wrong length or letters gets no swatch.
- Mutations: allow raw HTML through; show a swatch for any text starting with `#` in a code span; apply the change in `Conversation.tsx` but leave `FindDataPanel.tsx` printing raw text; leave `whitespace-nowrap` on the change rows.
- Decisions already made: markdown through `react-markdown`; swatches only in code spans; half-finished markdown in a streaming reply may show literally; the change rows wrap rather than truncate, left-aligned.
- Out of scope: syntax highlighting, a copy button per code block beyond what `CodeBlock` already has, markdown in the author's bubble, changing `Button`'s shared classes for other callers, any change to transcript data.
- Done when: `bun run test -- --project web-browser apps/web/src/assistant/reply-text.browser.test.tsx apps/web/src/assistant/conversation.browser.test.tsx --maxWorkers=4`, `bun run lint` and `bun run typecheck` pass, and `bun run test -- --project web-node apps/web/src/styles/design-rules.test.ts` passes.

### Phase 2: one composer

Demo: in any panel state there is one request field, at the foot. On the Data step "Suggest charts" sits beside Send and the suggested charts appear above it; during find data the same field takes "ask differently" and plan changes; the model picker is visible throughout.
Depends on: phase 1

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | `apps/web/src/assistant/AssistantPanel.tsx`, `apps/web/src/assistant/Composer.tsx`, `apps/web/src/assistant/NewChartSuggest.tsx`, `apps/web/src/assistant/FindDataPanel.tsx`, `apps/web/src/assistant/DataPlanCard.tsx`, `apps/web/src/assistant/assistant-copy.ts`, `apps/web/src/assistant/ModelPicker.tsx`, `apps/web/src/assistant/SentPopover.tsx`, `apps/web/src/assistant/ProviderMenu.tsx`, `apps/web/src/assistant/model-picker.browser.test.tsx`, `apps/web/src/assistant/one-composer.browser.test.tsx`, `apps/web/src/assistant/new-chart-suggest.browser.test.tsx`, `apps/web/src/assistant/assistant-panel.browser.test.tsx`, `apps/web/src/assistant/find-data-panel.browser.test.tsx`, `apps/web/src/assistant/find-data-final-review.browser.test.tsx`, `apps/web/src/assistant/find-data-regressions.browser.test.tsx`, `apps/web/src/test/`, `DESIGN.md`, `apps/web/src/assistant/conversation.browser.test.tsx`, `apps/web/src/assistant/setup-card.browser.test.tsx`, `apps/web/src/steps/publish/fix-with-assistant.browser.test.tsx` | `DESIGN.md`, `.claude/rules/testing.md` | | gpt-6.1-sol | merged | foreman/nc-2a | one-composer and the edited panel tests pass |

Test cases:
- In each panel state (setup, connected and idle on Visualize, on the Data step with data, suggestions shown, find data waiting for setup, find data running, a data plan shown, a find-data reply with no plan, a find-data error, read-only viewer tab), the Assistant region holds at most one multi-line request textbox, and its box is the last thing in the panel.
- On the Data step with data and a connected model, the composer shows "Suggest charts" beside Send. It is absent on Visualize and Publish, with no data, in a viewer tab, and during find data.
- "Suggest charts" sends the composer's text to `session.suggestCharts`, clears the field, and the three candidates appear above the composer in a group named "Suggested charts"; the transcript gains no entry. Send with the same text adds a transcript entry and no candidates.
- "Clear suggestions" removes the candidates and returns focus to the composer.
- A suggestion's limit and auth errors show beside the candidates, as before.
- While suggestions run, Stop in the composer stops them.
- With a find-data reply and no plan, the composer's placeholder reads "Ask differently" and Send calls `reviseProposal` with the text; Retry stays in the panel body. With a plan shown, Send revises the plan with the text ("Change something" has no field of its own).
- While find data waits for OpenData or a model, the composer is disabled; Enter does nothing.
- The model picker shows in the composer row, and the provider menu in the header, during find data once a model is connected.
- The "Send rows for this chart" switch and the sent preview, now in the "What is sent" popover, keep working for both Send and "Suggest charts" (the popover's line names what a suggestion sends).
- The composer is one framed box (boards `AssistantReady.png`, `AssistantComposer.png`): the request field with no border of its own, then one row holding the model picker, a "What is sent" icon button, "Suggest charts" (Data step with data only) and Send as icon buttons. Each icon button has that accessible name and a tooltip with the same words. There is no "Enter sends" help line, no rows caption and no separate footer under the composer.
- "What is sent" opens a popover holding the "Send rows for this chart" switch, one line saying what is sent in the switch's current state, and "See exactly what is sent", which opens the existing sent dialog. The button's accessible name carries the state ("What is sent: no rows" or "What is sent: rows"). Escape closes the popover and returns focus to the button.
- The model picker's trigger in the composer row shows the selected model's name, truncated with its full name in the accessible name, and opens the same picker list as before.
- A "Provider, key and cost" icon button in the panel's header row opens a popover with the provider's name, the key line, "Forget key", "Change provider" and the conversation's cost when there is one. Each action does what its footer control did.
- Enter, Shift+Enter and IME composition behave as before in every mode.
- "Fix with assistant" from Publish still fills and focuses the composer.

#### Lane a brief

- Goal: the panel shows two request forms at once on the Data step ("Describe what you want to show" on top, the conversation's composer at the foot), and find data adds a third and fourth ("Ask differently", the plan's "Change something"). Make the foot composer the only place the author writes to the assistant, in every state.
- Interface: no session changes. `Composer` gains an optional secondary action (`onSuggest?: () => void` and a label) and a `placeholder` prop; `AssistantPanel` decides the mode and what Send does: `session.send` in a conversation, `session.reviseProposal` during find data once a run has completed, nothing while setup is pending. `NewChartSuggest` keeps its heading-less candidates group, status line, error notice and "Clear suggestions", and loses `SuggestionRequest`, `SuggestionControls`' field and the "Describe what you want to show" heading. `FindDataPanel` loses the rephrase form's field and Send, keeps Retry. `DataPlanCard` loses its revise field if it has one and keeps "Use this data".
- Behavior: the test cases above. The composer renders whenever the panel is not connecting or changing provider and there is a connection, a transcript or a find-data view. The footer (model picker, cost, key line) renders whenever a model is connected, including during find data.
- Entry points: `AssistantPanel.tsx` render conditions (`showingChat`, the `NewChartSuggest` mount, the footer), `send()`, the `assistantRequest` prefill effect and `requestFocusKey`; `Composer.tsx` `send`, `keyDown`, the refocus effects (`refocusAfterRun` must still skip refocus after a suggestion or find-data run unless the composer started it); `NewChartSuggest.tsx` `pick`, `clear`; `FindDataPanel.tsx` the rephrase form, `focusSteps`, `DataPlanCard` `onRevise`; the candidates focus effect in `AssistantPanel` (`focusCandidates`).
- Invalid inputs: whitespace-only text disables Send and "Suggest charts"; Enter while disabled or running does nothing; a press on "Suggest charts" with no connection is impossible because the button is absent.
- Mutations: leave the old suggest form mounted beside the composer; route find-data Send to `session.send`; show "Suggest charts" on Visualize; hide the footer during find data; drop the refocus after "Clear suggestions".
- Decisions already made: one field, two actions on the Data step (Send and "Suggest charts"); candidates render above the composer, not in the transcript; this phase changes no automatic behavior (the find-data run and the suggestions after "Use this data" still start by themselves; phase 3 removes that).
- Out of scope: any change to `assistant-session.ts`, model selection, when runs start, the setup card, copy outside the panel.
- Done when: `bun run test -- --project web-browser apps/web/src/assistant/one-composer.browser.test.tsx apps/web/src/assistant/new-chart-suggest.browser.test.tsx apps/web/src/assistant/assistant-panel.browser.test.tsx apps/web/src/assistant/find-data-panel.browser.test.tsx apps/web/src/assistant/find-data-final-review.browser.test.tsx apps/web/src/assistant/find-data-regressions.browser.test.tsx --maxWorkers=4`, `bun run lint` and `bun run typecheck` pass.

### Phase 3: nothing runs without a press

Demo: from a dataset, connect OpenData and a model; the panel waits with the question in the composer, and no model request is made until a model is picked and Send is pressed. After "Use this data" the question is back in the composer and nothing is sent.
Depends on: phase 2

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | `apps/web/src/assistant/assistant-session.ts`, `apps/web/src/assistant/model-choice.ts`, `apps/web/src/assistant/useAssistant.ts`, `apps/web/src/assistant/useSignIn.ts`, `apps/web/src/assistant/AssistantPanel.tsx`, `apps/web/src/assistant/FindDataPanel.tsx`, `apps/web/src/assistant/ModelPicker.tsx`, `apps/web/src/assistant/Composer.tsx`, `apps/web/src/assistant/assistant-copy.ts`, `apps/web/src/steps/data/DataStep.tsx`, `apps/web/src/assistant/no-auto-run.browser.test.tsx`, `apps/web/src/assistant/find-data-session.browser.test.tsx`, `apps/web/src/assistant/find-data-panel.browser.test.tsx`, `apps/web/src/assistant/find-data-final-review.browser.test.tsx`, `apps/web/src/assistant/find-data-regressions.browser.test.tsx`, `apps/web/src/assistant/model-picker.browser.test.tsx`, `apps/web/src/assistant/assistant-session.browser.test.tsx`, `apps/web/src/opendata/find-data-section.browser.test.tsx`, `apps/web/src/test/`, `e2e/opendata-connect.spec.ts`, `apps/web/src/assistant/conversation.browser.test.tsx`, `apps/web/src/assistant/one-composer.browser.test.tsx` | | | gpt-6.1-sol | merged | foreman/nc-3a | |

This lane touches session state and gets a lane review.

Test cases:
- From a dataset card with nothing connected: the panel asks for OpenData, then a model. After both connect, no request has gone to the model (the stub's request list is empty), the composer holds the original question, has focus and is enabled, one muted line inside its box names the dataset ("Dataset: <name>"), and the steps list shows both steps done.
- With both already connected when the card is pressed: the same waiting state, with no model request.
- Pressing Send with a model chosen starts the find-data run; the model's first request carries `FIND_DATA_PROMPT`, the text as sent, the dataset ref and name. Editing the question first sends the edited text.
- Each path that used to resume the run now lands in the waiting state with zero model requests: model connect, restore of a kept key, a pasted OpenData key, the OpenData popup connect, the same-tab OpenData return, the same-tab OpenRouter return, taking chart ownership back in a viewer tab, and reconnecting after Disconnect.
- A run the author sent that ends on an auth error returns to its setup step; after reconnecting, the panel waits again with the question back in the composer.
- Retry after an error or a no-plan reply is a press and runs at once.
- "Use this data" imports as one undo step labelled as before, navigates to Data, sends nothing to the model, shows no candidates, and puts the original question in the composer with focus; "Suggest charts" then runs with that text and rows off.
- A first connection (OpenRouter sign-in, pasted key for OpenRouter, Anthropic, Gemini) selects no model: the picker in the composer row reads "Choose a model" in `accent`, and Send and "Suggest charts" are disabled with the tooltip "Choose a model to send". Enter sends nothing.
- Choosing a model enables Send, keeps the composer's text and the find-data waiting state, and is stored; a later connect to the same provider, and a restore after reload, select it again. A stored model the provider no longer lists is ignored (no selection). A choice for one provider is not applied to another.
- A custom endpoint keeps using the model the author typed in setup.
- `localStorage` that throws on read or write behaves as no stored choice, with nothing logged as an error and no crash.
- Changing model mid-conversation still starts a new conversation with its divider; choosing the first model on an empty conversation adds no divider.
- The Data step's placeholder for a dataset chart with no rows reads "This chart is waiting for its data" in every find-data state.

#### Lane a brief

- Goal: the assistant starts two runs the author never asked for (the find-data run the moment OpenData and a model are both connected, and chart suggestions right after "Use this data") and it does so on a model it picked itself, whichever tested model the provider listed first. Stop all three. The author always picks the model and always presses the button that spends their key.
- Interface:
  - `FindDataView.needs` becomes `'opendata' | 'model' | 'send'`. `'send'` means setup is complete and the author has not sent this request yet. `runFindData`'s setup checks set it instead of starting; nothing but an author's press starts a run.
  - New `session.sendFindData(question: string): void`: only when `needs === 'send'`, the text is non-blank, a model is selected and the tab owns the chart; it replaces the request's `question` with the text and starts the run.
  - `session.findData(request)` opens a request and lands on its `needs` state; it never starts a run. New `session.retryFindData(): void` reruns the current request (the Retry buttons).
  - `useProposal` no longer calls `suggestCharts`; it dispatches `{ type: 'assistantRequested', text: <the original question>, checks: [] }` after navigating, which fills and focuses the composer.
  - New `apps/web/src/assistant/model-choice.ts`: `readModelChoice(provider: ProviderId): string | undefined` and `writeModelChoice(provider: ProviderId, model: string): void`, one `localStorage` key holding a provider-to-model map, written like `connected-before.ts` (unreadable or refused storage counts as no choice).
  - `mergeModels` selects the preferred model when there is one and otherwise `''`. Preferred is, in order: the model the caller passed (custom endpoints), this page's `lastChoice` for the provider, the stored choice if the provider lists it. `chooseModel` stores the choice.
  - `send`, `suggestCharts`, `sendFindData`, `retry`, `retryFindData`, `applySuggestion` and `reviseProposal` do nothing while `connection.model === ''`.
  - `ModelPicker` shows "Choose a model" when its value is `''`. `Composer` takes `blocked?: string`, which disables both actions and is their tooltip, and `context?: string`, the one muted line inside the box.
  - `AssistantPanel`: when the find-data view enters `needs === 'send'` for a request it has not filled yet, set the draft to `request.question` and focus the composer; Send calls `sendFindData(draft)`. In that state the composer's `context` is "Dataset: <name>"; there is no other note and no tinted background.
  - `DataStep.tsx` `FindingData`: heading "This chart is waiting for its data"; body unchanged apart from "the assistant's data plan" in place of "its data plan".
- Behavior: the test cases above.
- Entry points (each must end in a waiting state, never a run): `editorChanged` and `startRequestedFindData` (a new request, and after any run ends); `findData`; `resumeFindData` and its callers `restore`, `connect`, `connectOpenData`, `editorChanged` (owner handback); `AssistantPanel.tsx` `useConnectOpenData` `onReturn` and `onConnected`; `useSignIn.ts` same-tab return; `FindDataPanel.tsx` after Disconnect and both Retry buttons; `useProposal`; `chooseModel`, `connect`, `restore`, `resolveRestoreModels`, `forget` for the model. `useAssistant.ts` if it forwards any of these.
- Invalid inputs: blank or whitespace question to `sendFindData` (ignored); `sendFindData` when `needs` is not `'send'` or the tab is a viewer (ignored); a stored map that is not JSON, not an object, or holds a non-string (treated as no choice); a stored model id that is not in the list (no selection).
- Mutations: start the run from `resumeFindData` when both are connected; leave `suggestCharts` in `useProposal`; fall back to `models[0]` when there is no stored choice; let Send work with `model === ''`; apply provider A's stored model to provider B.
- Decisions already made: no default model, ever, for listed providers; the choice is remembered per provider in `localStorage` and is not cleared by "Forget key"; the waiting state uses the single composer from phase 2; Retry is a press and may run; a viewer tab never sends.
- Out of scope: the setup card's layout, the OpenData search page, the model list's grouping or order, evaluation-based defaults, any change to `packages/assistant`.
- Done when: `bun run test -- --project web-browser apps/web/src/assistant/no-auto-run.browser.test.tsx apps/web/src/assistant/find-data-session.browser.test.tsx apps/web/src/assistant/find-data-panel.browser.test.tsx apps/web/src/assistant/find-data-final-review.browser.test.tsx apps/web/src/assistant/find-data-regressions.browser.test.tsx apps/web/src/assistant/model-picker.browser.test.tsx apps/web/src/assistant/assistant-session.browser.test.tsx apps/web/src/opendata/find-data-section.browser.test.tsx --maxWorkers=4`, `bun run lint` and `bun run typecheck` pass. `e2e/opendata-connect.spec.ts` is updated to the waiting state but not run by the lane.

### Phase 4: `#/new` import box and the find-data route

Demo: `#/new` shows one import box, a public-data card and sample tiles; a search from the card opens `#/new/find?q=…`, which lists datasets beside the selected one's detail and builds a chart from it. Back returns to `#/new`.
Depends on: phase 3
Boards: `plans/design/renders/NewChartEmpty.png`, `NewChartImport.png`, `NewChartDrop.png`, `FindData.png`.

Scaffold (orchestrator, one commit): `AppRoute` `{ name: 'new'; view?: 'find'; q?: string }` with `parseAppRoute` (`#/new/find`, `#/new/find?q=…`; anything else under `#/new/` is the library, as today) and `formatAppRoute`, cases in `routes.test.ts`; `App.tsx` renders `FindDataScreen` for `view === 'find'` under the same `RouteBoundary` key; `useStartChart` and `isRefusal` move from `NewChartScreen.tsx` to `apps/web/src/library/use-start-chart.ts`; `DatasetSummary.periodYears?: [number, number]` beside `period` in `opendata/client.ts`; stub modules `library/ImportBox.tsx`, `library/PublicDataCard.tsx`, `library/SampleTiles.tsx`, `opendata/FindDataScreen.tsx` (renders the existing `FindDataSection` so the route works), `opendata/DatasetRow.tsx`, `opendata/DatasetDetail.tsx`, `opendata/CoverageBar.tsx`.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | `apps/web/src/library/NewChartScreen.tsx`, `apps/web/src/library/ImportBox.tsx`, `apps/web/src/library/PublicDataCard.tsx`, `apps/web/src/library/SampleTiles.tsx`, `apps/web/src/library/NewChartScreen.browser.test.tsx`, `apps/web/src/library/import-box.browser.test.tsx`, `e2e/xlsx-upload.spec.ts`, `e2e/support/library.ts` | `DESIGN.md`, `.claude/rules/testing.md`, the three NewChart renders | | gpt-6.1-sol | merged | foreman/nc-4a | |
| b | M | `apps/web/src/opendata/FindDataScreen.tsx`, `apps/web/src/opendata/DatasetRow.tsx`, `apps/web/src/opendata/DatasetDetail.tsx`, `apps/web/src/opendata/CoverageBar.tsx`, `apps/web/src/opendata/use-dataset-search.ts`, `apps/web/src/opendata/copy.ts`, `apps/web/src/opendata/useConnectOpenData.ts`, `apps/web/src/opendata/opendata-callback.ts`, `apps/web/src/opendata/find-data-section.browser.test.tsx`, `apps/web/src/opendata/find-data-section-regressions.browser.test.tsx`, `apps/web/src/opendata/find-data-screen.browser.test.tsx`, `apps/web/src/test/opendata.ts`, `e2e/opendata-connect.spec.ts`, `apps/web/src/assistant/find-data-session.browser.test.tsx`, `apps/web/src/opendata/use-connect-opendata.browser.test.tsx` | `DESIGN.md`, `.claude/rules/testing.md`, `FindData.png` | | gpt-6.1-terra | merged | foreman/nc-4b | |

`ui/Dropzone.tsx` is not owned: the import box composes React Aria's `DropZone` itself. After both lanes merge the orchestrator removes `opendata/FindDataSection.tsx` and `opendata/DatasetCard.tsx` (lane a drops the last use of the first, lane b of the second) and checks every OpenData link in `apps/web/src` opens a new tab.

Test cases, lane a:
- `#/new` shows the heading "New chart", one group named "Paste a table or drop a file" holding one multi-line field, "Choose a file", the four format tags, the size limit and "Create chart", a complementary region named "Public data" and a "Try a sample" list. There is no second paste field and no search results on this page.
- "Create chart" is disabled while the field is empty or whitespace, enabled once it has text, and creates the chart from the field's text (the grid shows exactly the pasted rows and columns); JSON text opens as a project.
- A paste on the page outside any text field still creates the chart at once; a paste into the box's field or the card's search field only fills that field.
- Choosing a file through "Choose a file", and dropping a file on any part of the box including the field, each open the chart; a multi-sheet workbook asks which sheet; a refused file (over 5 MB, unreadable, wrong type) shows "Could not create the chart" with the refusal's message and leaves the field's text as it was.
- While a file is held over the box it reads "Drop to import" and names nothing sent; leaving or dropping restores the resting text. A dragged item that is not a file does not switch the state.
- While a chart is being created every control in the box, the card and the samples is disabled and the button reads "Creating chart".
- The public-data card: submitting its field with text goes to `#/new/find?q=<text>` (encoded; `&`, `#`, `?` and non-Latin text round-trip); each of the three example rows goes to the route with its text; an empty or whitespace field does not navigate. The card states "Your search is sent to OpenData." No request goes to OpenData from `#/new`.
- Each sample tile shows its drawing, title and description, opens that sample with the default theme applied, and is reachable and pressable from the keyboard in order.
- Storage unavailable still shows its notice above the box.

Test cases, lane b:
- `#/new/find?q=rent` runs that search once on load and shows the query in the field; `#/new/find` with no query shows the field, the examples and no results and sends nothing. Submitting a new search replaces the hash's `q` (one history entry per search), and Back returns to the previous search, then to `#/new`.
- Up to ten results show, each row with: name, agency (else the provider), row count with "too large to chart directly" past the import limit, granularity, geography, the two-line description, the first four column names as tags with "+N more", and a coverage bar with its years; a dataset with no coverage reads "No period". The whole visible text of a row is asserted for a full and a sparse dataset.
- The coverage bar's start and width follow the dataset's years on a shared 1980-to-this-year axis (asserted through its accessible name "Covers 2010 to 2024" and its drawn extent for three datasets, including one starting before 1980 and one ending this year).
- The first result is selected on load. The list is a listbox: arrow keys move the selection, Home and End work, and the detail beside it shows the selected dataset's name, agency, rows, period, granularity, geography, updated date, full description, every limitation, and a table of every column with its type and up to three sample values. A dataset with no limitations or no columns omits that section's heading.
- "Use this dataset" creates the chart for the assistant with the search text as the question (the same `FindDataRequest` and history state the card sent before) and opens it on Data; while it is creating, the button reads "Creating chart" and rows cannot be re-selected into a second build; a failed create shows "Could not create the chart" with the reason and keeps the selection.
- "View on OpenData" and "Request this dataset" have `target="_blank"` and `rel="noopener noreferrer"`.
- Every existing outcome keeps its copy and behavior on the new route: searching, no match with the request link, the last free search line, sign-up required with "Sign up free", a failed search's message, a newer search replacing an older one that is still loading, and a table pasted into the search field creating a chart.
- Connect from the sign-up notice: the popup path re-runs the search on this route; the same-tab path returns to `#/new/find?q=<the search>` and re-runs it; a blocked popup offers "Connect in this tab".
- The selected row is shown by `aria-selected`, a `panel` fill and a caret at its end; no element in the list has a left border or inset left shadow.

#### Lane a brief

- Goal: `#/new` stacks a search section, a dropzone and a separate "Or paste data" field, so the page offers three ways in at equal weight and two of them are the same thing. Rebuild it as the approved boards show: one import box for paste and files, a small public-data card that only hands a search to `#/new/find`, and sample tiles.
- Interface: `ImportBox({ pending, onText, onFile })` owns the field, the drop target (React Aria `DropZone` around the whole box, `FileTrigger` for "Choose a file", `CHART_IMPORT_TYPES`), and the foot row. `PublicDataCard({ disabled })` holds a search form and the `EXAMPLE_SEARCHES` rows and navigates with `formatAppRoute({ name: 'new', view: 'find', q })`; it imports copy from `opendata/copy.ts` and nothing else from `opendata/`. `SampleTiles({ pending, onChoose })` replaces `SampleChoices`, drawing each `referencePatterns` entry with the existing `ChartThumbnail` shapes, neutral marks with one series in a brand color token (`text-brand-bar` and its siblings), as the board shows. `NewChartScreen` keeps `usePagePaste`, `fileProject`, the sheet picker and the failure notice, and no longer imports `FindDataSection` or creates an OpenData client. Layout: a 1040px-wide page, serif `h1` "New chart" with one line under it, a two-column row (box, then a 328px card) and the samples in a four-column row beneath.
- Behavior: the lane a test cases.
- Entry points: `startFromPaste`, the box's "Create chart" press, the file trigger, the drop handler, `usePagePaste` (the box's field and the card's field are text entries and keep their pastes), `SampleTiles`' `onChoose`, the card's submit and example presses.
- Invalid inputs: whitespace-only text; a dropped folder or non-file drag; two files dropped at once (the first is used, as `Dropzone` does today); a file over the limits; a second press while a chart is being created.
- Mutations: let the page-paste handler fire for a paste inside the box's field; leave "Create chart" enabled on whitespace; navigate from the card with the query unencoded; drop the disabled state on the samples while pending; make the drop target only the field.
- Decisions already made: the card frame, the four-color strip and brand-colored thumbnail marks are allowed by `DESIGN.md` rules 1 and 2 as amended; nothing on this page talks to OpenData; no left borders for emphasis.
- Out of scope: `ui/Dropzone.tsx` and its other callers, the find screen, phone layouts, new sample content.
- Done when: `bun run test -- --project web-browser apps/web/src/library/NewChartScreen.browser.test.tsx apps/web/src/library/import-box.browser.test.tsx --maxWorkers=4`, `bun run lint` and `bun run typecheck` pass. The two e2e files are updated for the new controls but not run by the lane.

#### Lane b brief

- Goal: public-data search results are a column of same-weight text with three results and one long button each, squeezed above the import area. Give search its own screen at `#/new/find` as the approved board shows: a master list of result rows a reader can scan and compare, and the selected dataset's full detail beside it with the one action.
- Interface: `FindDataScreen({ query })` (the route's `q`) uses `useDatasetSearch`, `useCardBuild`, `useConnectOpenData` and `useStartChart` (from `library/use-start-chart.ts`; `pendingChartProject` and `FIND_DATA_STATE_KEY` as `NewChartScreen` used them). `DatasetRow({ dataset })` is a React Aria `ListBoxItem`; `DatasetDetail({ dataset, pending, disabled, onUse })`; `CoverageBar({ years, from, to })` draws an SVG with `role="img"` and the name "Covers A to B", bar in `brand-bar`. `RESULT_LIMIT` becomes 10. `useConnectOpenData`'s search resume and `opendata-callback.ts` return to `formatAppRoute({ name: 'new', view: 'find', q })`. Top bar and breadcrumb ("New chart / Public data", the first a link to `#/new`) as the board shows; serif `h1` "Public data".
- Behavior: the lane b test cases. Existing tests in `find-data-section*.browser.test.tsx` move to drive `#/new/find` and keep every assertion they make today (list each moved test and its assertions in the hand-off); `git mv` them only if renaming.
- Entry points: the route's `q` on load and on hash change; the search form submit; example presses; the listbox selection; "Use this dataset"; the connect paths (`start`, `sameTab`, `onConnected`, `onReturn`, `cancel`); the table-paste path in the search field.
- Invalid inputs: `q` that is empty, whitespace, 2,000 characters, or malformed percent-encoding (treated as no query, no crash); a dataset with no description, columns, limitations, rows, period, agency or update date; `periodYears` reversed or in the future (clamped to the axis); a result list that changes while a row is selected (selection falls to the first result); sample values that are objects or very long strings (shown as text, truncated with the full value in a `title`).
- Mutations: keep `RESULT_LIMIT` at 3; skip the search on load; show only the first limitation in the detail; return the same-tab connect to `#/new`; mark the selected row with a left rule instead of the fill and caret; open "View on OpenData" in the same tab.
- Decisions already made: selection is a `panel` fill with a caret at the row's end (`DESIGN.md` rule 2); one detail at a time, beside the list, no dialog; ten results, no paging; laptop widths only.
- Out of scope: `FindDataSection.tsx` and `DatasetCard.tsx` (left in place, removed by the orchestrator), `NewChartScreen.tsx`, `opendata/client.ts`, the assistant panel, filters or sorting of results.
- Done when: `bun run test -- --project web-browser apps/web/src/opendata/find-data-screen.browser.test.tsx apps/web/src/opendata/find-data-section.browser.test.tsx apps/web/src/opendata/find-data-section-regressions.browser.test.tsx apps/web/src/opendata/use-connect-opendata.browser.test.tsx --maxWorkers=4`, `bun run lint` and `bun run typecheck` pass. `e2e/opendata-connect.spec.ts` is updated but not run by the lane.

## Log

- 2026-12-02: scaffold. The connect fix was a few lines and done inline: `exchange` no longer requires an email, and the success line drops "as …" when there is none. Tests: four no-email response shapes connect (`connect.browser.test.tsx`), and the panel names no account (`find-data-panel.browser.test.tsx`). Watched failing against the old check.
- Plan critique (sonnet, five findings). Applied: six more phase 1 cases (empty text, `data:` links, uppercase hex, fenced `#fff`, CRLF, tables), sent to the running lane; `assistant-session.ts` added to phase 3's files. Moved: the new-tab check for every OpenData link is a phase 4 item, with `DataPlanCard.tsx` and `SetupForms.tsx` to be assigned when that phase is briefed. Rejected: phase 3 needing `DataStep.tsx` (the panel is mounted by `Shell.tsx`, and the composer calls the session directly); splitting the row-wrap fix out of lane 1/a (a few lines in a file the lane already owns).
- 2026-12-03: phase 2 landed (lane 2/a, sol; a follow-up migrated three tests outside its list that drove moved controls). Phase 4's scaffold and lane 4/a ran beside phase 2 because their files were disjoint. Phase 3 landed (lane 3/a, sol) with an opus lane review: eight findings, seven fixed in the lane (a resume after a plan no longer discards it, no empty-model divider, the blocked reason reaches assistive tech, endpoint with no model reads "Choose a model", waiting-state placeholder, dataset line described on the field, placeholder case); rejected "accent for Choose a model" because the approved AssistantReady board shows it. Lane 4/b (terra) landed after phase 3 since both owned the shared test helpers. The orchestrator pointed `buildFindDataChart` at `#/new/find`, removed `FindDataSection.tsx` and `DatasetCard.tsx` (`updatedDate` moved to `opendata/updated-date.ts`), made "Use this dataset" primary with reader-facing column types, and fixed a request-snapshot race in one panel test. Every OpenData link in `apps/web/src` opens a new tab with `noopener noreferrer`. Contract wording that forbade reruns stalled three lanes; the wording is fixed for later contracts.
- Final review (opus, whole diff): eighteen findings; no path sends a model request without a press, no XSS. Seventeen go to a last sol lane (nc-5): search length limit on the fields, `FindDataScreen` moved to `library/` for the folder rules, Phosphor icons in `IconName`, Back restores results without spending a search, route boundary keyed by view, coverage bar one-year width and clamped name, row label slots, DropZone `onDrop`, code-block landmark, unreachable copy, shared top bar and paste hooks, `useCardBuild` removed, caption constant, storage notice on the find page, plain-text paste fills the search, dead guards, first-`?` route split. Rejected: a visible caption for the blocked Send (the picker's "Choose a model" is visible and the reason is on the controls' descriptions).
- Final-review fixes landed (nc-5, sol). The orchestrator replaced the type lookup with an own-property check (a column type named `__proto__` rendered an inherited object) and dropped a remount test that passed without the boundary-key fix; the key change has no test because no input the app does not own makes the find page throw. Two out-of-lane test files moved to the shared drag helper. Full gate green on 8daf635. Not checked live: a find-data run after pressing Send with a hand-picked model (the preview browser holds a real key, and a run spends it); the walk confirmed the waiting state, "Choose a model", the dataset line and zero model requests. The OpenData-side email fix and a live connect against a real account are outside this sprint.
