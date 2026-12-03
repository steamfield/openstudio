# Plan: `#/new`, find data and the assistant panel

Skill: sprint. Profile: sprint. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.12/shared/scripts/plan_graph.py
Started: 2026-12-02 23:20 (epoch 1796276068). Timebox: none. Landing branch: sprint/new-chart-find-data.
Gate: `bun run lint && bun run typecheck && bun run test && bun run test:server && bun run test:e2e` (not timed). Filtered tests: `bun run test -- --project web-browser <files> --maxWorkers=4`. Typecheck: `bun run typecheck`.
Runner: plain commands.
Worktree setup: `bun install --frozen-lockfile`.
Progress: phase 1 merged (6cf9587), full gate running; phase 2 lane a next on Codex. Boards for phases 2 to 4 are on the mock canvas.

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
| a | M | `apps/web/src/assistant/AssistantPanel.tsx`, `apps/web/src/assistant/Composer.tsx`, `apps/web/src/assistant/NewChartSuggest.tsx`, `apps/web/src/assistant/FindDataPanel.tsx`, `apps/web/src/assistant/DataPlanCard.tsx`, `apps/web/src/assistant/assistant-copy.ts`, `apps/web/src/assistant/one-composer.browser.test.tsx`, `apps/web/src/assistant/new-chart-suggest.browser.test.tsx`, `apps/web/src/assistant/assistant-panel.browser.test.tsx`, `apps/web/src/assistant/find-data-panel.browser.test.tsx`, `apps/web/src/assistant/find-data-final-review.browser.test.tsx`, `apps/web/src/assistant/find-data-regressions.browser.test.tsx`, `apps/web/src/test/`, `DESIGN.md` | `DESIGN.md`, `.claude/rules/testing.md` | | gpt-6.1-sol | pending | | one-composer and the edited panel tests pass |

Test cases:
- In each panel state (setup, connected and idle on Visualize, on the Data step with data, suggestions shown, find data waiting for setup, find data running, a data plan shown, a find-data reply with no plan, a find-data error, read-only viewer tab), the Assistant region holds at most one multi-line request textbox, and it is the last form control group before the model footer.
- On the Data step with data and a connected model, the composer shows "Suggest charts" beside Send. It is absent on Visualize and Publish, with no data, in a viewer tab, and during find data.
- "Suggest charts" sends the composer's text to `session.suggestCharts`, clears the field, and the three candidates appear above the composer in a group named "Suggested charts"; the transcript gains no entry. Send with the same text adds a transcript entry and no candidates.
- "Clear suggestions" removes the candidates and returns focus to the composer.
- A suggestion's limit and auth errors show beside the candidates, as before.
- While suggestions run, Stop in the composer stops them.
- With a find-data reply and no plan, the composer's placeholder reads "Ask differently" and Send calls `reviseProposal` with the text; Retry stays in the panel body. With a plan shown, Send revises the plan with the text ("Change something" has no field of its own).
- While find data waits for OpenData or a model, the composer is disabled; Enter does nothing.
- The model picker and key line show in the footer during find data once a model is connected.
- The "Send rows for this chart" switch and "See what is sent" stay with the composer and keep working for both Send and "Suggest charts" (the caption under the field names what a suggestion sends).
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
| a | M | `apps/web/src/assistant/assistant-session.ts`, `apps/web/src/assistant/model-choice.ts`, `apps/web/src/assistant/useAssistant.ts`, `apps/web/src/assistant/useSignIn.ts`, `apps/web/src/assistant/AssistantPanel.tsx`, `apps/web/src/assistant/FindDataPanel.tsx`, `apps/web/src/assistant/ModelPicker.tsx`, `apps/web/src/assistant/Composer.tsx`, `apps/web/src/assistant/assistant-copy.ts`, `apps/web/src/steps/data/DataStep.tsx`, `apps/web/src/assistant/no-auto-run.browser.test.tsx`, `apps/web/src/assistant/find-data-session.browser.test.tsx`, `apps/web/src/assistant/find-data-panel.browser.test.tsx`, `apps/web/src/assistant/find-data-final-review.browser.test.tsx`, `apps/web/src/assistant/find-data-regressions.browser.test.tsx`, `apps/web/src/assistant/model-picker.browser.test.tsx`, `apps/web/src/assistant/assistant-session.browser.test.tsx`, `apps/web/src/opendata/find-data-section.browser.test.tsx`, `apps/web/src/test/`, `e2e/opendata-connect.spec.ts` | | | gpt-6.1-sol | pending | | |

This lane touches session state and gets a lane review.

Test cases:
- From a dataset card with nothing connected: the panel asks for OpenData, then a model. After both connect, no request has gone to the model (the stub's request list is empty), the composer holds the original question, has focus and is enabled, a caption above it names the dataset, and the steps list shows both steps done.
- With both already connected when the card is pressed: the same waiting state, with no model request.
- Pressing Send with a model chosen starts the find-data run; the model's first request carries `FIND_DATA_PROMPT`, the text as sent, the dataset ref and name. Editing the question first sends the edited text.
- Each path that used to resume the run now lands in the waiting state with zero model requests: model connect, restore of a kept key, a pasted OpenData key, the OpenData popup connect, the same-tab OpenData return, the same-tab OpenRouter return, taking chart ownership back in a viewer tab, and reconnecting after Disconnect.
- A run the author sent that ends on an auth error returns to its setup step; after reconnecting, the panel waits again with the question back in the composer.
- Retry after an error or a no-plan reply is a press and runs at once.
- "Use this data" imports as one undo step labelled as before, navigates to Data, sends nothing to the model, shows no candidates, and puts the original question in the composer with focus; "Suggest charts" then runs with that text and rows off.
- A first connection (OpenRouter sign-in, pasted key for OpenRouter, Anthropic, Gemini) selects no model: the picker reads "Choose a model", Send and "Suggest charts" are disabled, and a caption says to choose a model. Enter sends nothing.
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
  - `ModelPicker` shows "Choose a model" when its value is `''`. `Composer` takes a `blocked?: string` caption that disables both actions.
  - `AssistantPanel`: when the find-data view enters `needs === 'send'` for a request it has not filled yet, set the draft to `request.question` and focus the composer; Send calls `sendFindData(draft)`. Above the composer in that state, one caption: "Dataset: <name>. Edit the request, choose a model, then send."
  - `DataStep.tsx` `FindingData`: heading "This chart is waiting for its data"; body unchanged apart from "the assistant's data plan" in place of "its data plan".
- Behavior: the test cases above.
- Entry points (each must end in a waiting state, never a run): `editorChanged` and `startRequestedFindData` (a new request, and after any run ends); `findData`; `resumeFindData` and its callers `restore`, `connect`, `connectOpenData`, `editorChanged` (owner handback); `AssistantPanel.tsx` `useConnectOpenData` `onReturn` and `onConnected`; `useSignIn.ts` same-tab return; `FindDataPanel.tsx` after Disconnect and both Retry buttons; `useProposal`; `chooseModel`, `connect`, `restore`, `resolveRestoreModels`, `forget` for the model. `useAssistant.ts` if it forwards any of these.
- Invalid inputs: blank or whitespace question to `sendFindData` (ignored); `sendFindData` when `needs` is not `'send'` or the tab is a viewer (ignored); a stored map that is not JSON, not an object, or holds a non-string (treated as no choice); a stored model id that is not in the list (no selection).
- Mutations: start the run from `resumeFindData` when both are connected; leave `suggestCharts` in `useProposal`; fall back to `models[0]` when there is no stored choice; let Send work with `model === ''`; apply provider A's stored model to provider B.
- Decisions already made: no default model, ever, for listed providers; the choice is remembered per provider in `localStorage` and is not cleared by "Forget key"; the waiting state uses the single composer from phase 2; Retry is a press and may run; a viewer tab never sends.
- Out of scope: the setup card's layout, the OpenData search page, the model list's grouping or order, evaluation-based defaults, any change to `packages/assistant`.
- Done when: `bun run test -- --project web-browser apps/web/src/assistant/no-auto-run.browser.test.tsx apps/web/src/assistant/find-data-session.browser.test.tsx apps/web/src/assistant/find-data-panel.browser.test.tsx apps/web/src/assistant/find-data-final-review.browser.test.tsx apps/web/src/assistant/find-data-regressions.browser.test.tsx apps/web/src/assistant/model-picker.browser.test.tsx apps/web/src/assistant/assistant-session.browser.test.tsx apps/web/src/opendata/find-data-section.browser.test.tsx --maxWorkers=4`, `bun run lint` and `bun run typecheck` pass. `e2e/opendata-connect.spec.ts` is updated to the waiting state but not run by the lane.

### Phase 4: `#/new` import box and the find-data route

Demo: `#/new` shows one import box and a "Search public data" link; `#/new/find` searches, lists rows, opens a dataset's detail and builds a chart from it.
Depends on: phase 3

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | `apps/web/src/library/NewChartScreen.tsx`, `apps/web/src/library/ImportBox.tsx`, `apps/web/src/ui/Dropzone.tsx`, `apps/web/src/library/NewChartScreen.browser.test.tsx`, `apps/web/src/library/import-box.browser.test.tsx` | | | gpt-6.1-sol | pending | | |
| b | M | `apps/web/src/opendata/FindDataScreen.tsx`, `apps/web/src/opendata/DatasetRow.tsx`, `apps/web/src/opendata/DatasetDetail.tsx`, `apps/web/src/opendata/FindDataSection.tsx`, `apps/web/src/opendata/DatasetCard.tsx`, `apps/web/src/opendata/use-dataset-search.ts`, `apps/web/src/opendata/copy.ts`, `apps/web/src/opendata/find-data-section.browser.test.tsx`, `apps/web/src/opendata/find-data-section-regressions.browser.test.tsx`, `apps/web/src/opendata/find-data-screen.browser.test.tsx` | | | gpt-6.1-sol | pending | | |

(Routes, the `App.tsx` case and module stubs go in this phase's scaffold. Test cases and briefs written once the boards are approved.)

## Log

- 2026-12-02: scaffold. The connect fix was a few lines and done inline: `exchange` no longer requires an email, and the success line drops "as …" when there is none. Tests: four no-email response shapes connect (`connect.browser.test.tsx`), and the panel names no account (`find-data-panel.browser.test.tsx`). Watched failing against the old check.
- Plan critique (sonnet, five findings). Applied: six more phase 1 cases (empty text, `data:` links, uppercase hex, fenced `#fff`, CRLF, tables), sent to the running lane; `assistant-session.ts` added to phase 3's files. Moved: the new-tab check for every OpenData link is a phase 4 item, with `DataPlanCard.tsx` and `SetupForms.tsx` to be assigned when that phase is briefed. Rejected: phase 3 needing `DataStep.tsx` (the panel is mounted by `Shell.tsx`, and the composer calls the session directly); splitting the row-wrap fix out of lane 1/a (a few lines in a file the lane already owns).
