# Plan: RFC 19 AI assistant, v1 with a browser-held key

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.11/shared/scripts/plan_graph.py
Started: 2026-12-01. Timebox: none. Landing branch: deliver/assistant, cut from main at efc1054 (OpenChart 9.7.1), in the landing worktree `/Users/riley/Projects/openstudio/.claude/worktrees/assistant`.
Gate: `rr gate` (lint, typecheck, vitest, server tests and Playwright across hosts), or locally `bun run lint && bun run typecheck && bun run test && bun run test:server && bun run test:e2e`. Before the merge to main also `STUDIO_TEST_BASE_PATH=/openstudio/ bun run test:e2e`. Filtered tests: `bunx vitest run <path or pattern>`; one Playwright spec: `STUDIO_TEST_PORT=<port> bunx playwright test e2e/<name>.spec.ts`. Typecheck: `bun run typecheck`.
Runner: `rr gate` for the full gate; plain filtered commands inside lanes, never the full suite.
Worktree setup: `bun install --frozen-lockfile && bunx playwright install chromium`.
Suppressions: biome-ignore, @ts-expect-error, test.fixme
Manifests: bun.lock

Delegation (user, 2026-12-01): lanes run through foreman. `agy:gemini-4-neon` takes the foundations later lanes build on (scaffolds, the loop, the undo command, the editor hook); `codex:gpt-6.1-sol` is the workhorse; `codex:gpt-6.1-terra` takes well-specified work (test-writing lanes, evaluation cases, utilities). Never gpt-6.2. Every lane and the final diff are reviewed by an opus `ce:code-reviewer`, not by an in-run Codex review. Delegates move files only with `git mv`. Every contract tells the delegate to read `AGENTS.md`, `.claude/rules/testing.md` and, for UI, `DESIGN.md`, and to say so in its hand-off.

Running alongside: RFC 10 (`deliver/themes`, phases 3 to 7) is still landing in `apps/web` and `packages/core/src/operations/`. This run edits no file under `packages/core/src/operations/` except where a lane row says so, and merges main into the landing branch at each phase start.

## Spec

The assistant is a chat panel in the editor that calls the author's chosen provider (OpenRouter by PKCE sign-in or pasted key; OpenAI, Anthropic and Gemini by pasted key; any OpenAI-compatible endpoint) straight from the browser, and changes the chart only through the editor's operations, one undo step per reply. The design is `plans/technical/19-ai-assistant.md` (signed off 2026-11-30); the boards are `plans/design/mocks/Assistant.dc.html` and `AssistantNewChart.dc.html`. This plan keeps every decision there and adds the lanes.

In scope: everything in the RFC's phases 0 to 5. Phase 6 (server mode) is out.

Out of scope: RFC 12's server adapter, allowlist and admin policy; any project format change; OpenChart changes (none needed).

Assumptions (defaults taken without asking; the user can override):
- Tool metadata lives in `packages/core/src/assistant/tool-specs/<area>.ts`, keyed by operation name, instead of a `tool?` field on `OperationDef`. Same contract (description, JSON Schema, accepted and rejected examples), same agreement tests. Reasons: RFC 10's lanes are editing `packages/core/src/operations/` now, and most operation files are already near the 250-line limit. An area's new operations still become tools by adding its own spec file.
- Exposure is opt-in, as the RFC says: an operation is a tool only when a spec file names it. The two group tests pin an explicit allowlist of 87 operations (42 refine, 45 structure); a later operation, such as RFC 10's `theme.setLocale`, is not exposed until someone adds its spec. `WONT_EXPOSE` documents the 17 excluded on purpose (`publish.applyFix`, `published.*` (3), `data.editSource`, `data.replaceData`, `data.setCells`, `data.insertRows`, `data.deleteRows`, `data.addColumn`, `data.deleteColumn`, `data.transpose`, `data.setHeaderRow`, `data.setPreparation`, `document.replaceSpec`, `canvas.edit` (needs drag geometry) and `theme.apply` (needs a library theme object)), and a test asserts none of them has a spec. The registry holds 104 operations on main.
- Rows switch limits (open decision 7): when the prepared rows number 5,000 or fewer, all are sent; above that, the first 200, marked as a sample with the total.
- `compute_rows` departs from the RFC's `{ steps: RecipeStep[] }`, because the recipe has no derive step: it takes OpenChart transforms (`filter`, `calculate`, `aggregate`, `joinaggregate`, `window`, `timeUnit`, `bin`, `fold`), then an optional `sort` and `columns`, and returns at most 50 rows and 20 columns. `runTransforms` picks a transform by which key is present and never throws on a bad field (a missing field gives `NaN` or drops every row), so `compute.ts` checks every field name itself, tracking each step's `as` outputs, and refuses an object with no known key. `calculate` is a structured expression with no eval, so it stays. Write the window transform only as an object key (`{ window: ... }`); a bare `'window'` string fails `core-boundary.test.ts`.
- `suggest_text` and the figure check: `packages/core/src/assistant/suggest.ts` defines the `suggest_text` tool (schema, `parseSuggestInput`, at most three options, each through `checkFigures`); `figures.ts` exports `DRAFTING_OPERATIONS` and `checkDraftingCall(call, source)`, which the loop (phase 2) runs before passing a drafting call to `apply`.
- `ProviderId` lives in phase 1's scaffold (`packages/assistant/src/provider-id.ts`) so phase 3's vault does not wait on phase 2.
- Phase 0 is built here and run by the user with their own keys. Phase 2's adapter tests start from SSE fixtures written from each provider's documented stream format; the spike's redacted recordings replace them when the user has run it. Nothing in this run reads a key from the environment.

Error model: the RFC's Errors table is the contract. Core assistant functions throw `OperationInputError` for model input that does not parse (the message names the field, and goes back to the model as the tool result) and never throw for a well-formed request on a valid project. Adapters turn every provider HTTP or stream failure into a `ProviderError` with a `kind` (`auth`, `credit`, `rateLimit`, `overloaded`, `contextLength`, `network`, `badRequest`) and the provider's own message. A model refusal is not an error: it is `done.stop: 'refusal'`, including a provider safety block the adapter recognises. An aborted signal (Stop, a manual edit, another chart, lost lock) is neither: adapters rethrow the abort, and `runReply` resolves with ending `stopped`, which keeps the reply's changes as one step. `runReply` resolves with one ending (`done`, `stopped`, `failed` with the operation failure, `limit`, `refused`, `providerError` with the `ProviderError`) and rejects only on an unexpected failure; `useAssistant` maps endings to the RFC's copy. On an unexpected failure the reply is undone, a fixed sentence shows, and the cause is logged once without key, body or rows.

## Contracts (scaffold commit)

Layout (new files only; existing files changed by a lane are in its Owns):

    packages/core/src/assistant/
      json-schema.ts       JsonSchema type (the 2020-12 subset tools use) and ToolSpec; types only
      tool-specs/index.ts  TOOL_SPECS: merges every area file; registration only
      tool-specs/<area>.ts one per operation area, `export const <area>ToolSpecs: ToolSpecs = {}`
      tools.ts             assistantTools(): the tool list from the registry and TOOL_SPECS; toolOperation()
      context.ts           buildAssistantContext(), renderContext(): what the model sees
      compute.ts           parseComputeInput(), computeRows(), COMPUTE_TOOL: the compute_rows tool
      figures.ts           checkFigures(), checkDraftingCall(): numbers in drafted text against data and computed results
      suggest.ts           SUGGEST_TOOL, parseSuggestInput(): the suggest_text tool
      transcript.ts        the neutral transcript types and pure updaters the panel renders
    packages/core/test/tool-agreement.ts   describeToolAgreement(): the schema and parser agreement suite
    packages/core/src/evaluation/model-cases/   30 model evaluation cases (JSON)
    packages/assistant/                    new workspace package @openstudio/assistant
      package.json, tsconfig.json, vitest.config.ts
      spike/                               phase 0 page and scripts; not imported by src/
      src/provider-id.ts                   ProviderId; the only src file before phase 2
      src/                                 phase 2

Shared contracts, written in the scaffold with full types and stubbed bodies:

```ts
// json-schema.ts
export type JsonSchema = { type?: ...; properties?; required?; items?; enum?; const?; oneOf?; anyOf?; minimum?; maximum?; minItems?; maxItems?; additionalProperties?; description? ... };
export interface ToolSpec { description: string; input: JsonSchema; examples: { accepted: readonly unknown[]; rejected: readonly unknown[] } }
export type ToolSpecs = Partial<Record<OperationName, ToolSpec>>;

// tools.ts
export interface AssistantTool { name: string; operation: OperationName; description: string; input: JsonSchema }
export function toolName(operation: OperationName): string;           // 'axis.setTitle' -> 'axis_setTitle'
export function assistantTools(registry?, specs?): AssistantTool[];    // registry order; throws when a spec names an unknown operation
export function toolOperation(name: string, tools: readonly AssistantTool[]): OperationName | undefined;

// context.ts
export interface AssistantContextOptions { sendRows: boolean; selected?: ChartRef; checks?: readonly string[] }
export interface ColumnSummary { name: string; type: FieldType; inSource: boolean; inChart: boolean; hidden?: true; roles?: RoleId[]; min?: number; max?: number; values?: string[]; valueCount?: number }
export interface AssistantContext { settings: unknown; columns: ColumnSummary[]; selected?: string; checks?: string[]; rows?: { rows: DataRow[]; total: number; sample: boolean } }
// columns: every source column (hidden ones too, marked), then prepared-row columns the source lacks
// (a summary's or fold's outputs). Tools that take column names (data.*, recipe.*) need the source names.
// settings: the spec without data values: no spec.data, no map points.data, and a map's geo.features
// replaced by { featureCount } so geometry never goes out.
export const ROW_LIMITS: { full: 5000; sample: 200 };
export function buildAssistantContext(project: StudioProject, options: AssistantContextOptions): AssistantContext;
export function renderContext(context: AssistantContext): string;

// compute.ts
export interface ComputeInput { transforms: ComputeTransform[]; sort?: { field: string; order: 'ascending' | 'descending' }[]; columns?: string[]; limit?: number }
export interface ComputeResult { columns: string[]; rows: DataRow[]; totalRows: number; truncated: boolean }
export const COMPUTE_TOOL: { name: 'compute_rows'; description: string; input: JsonSchema };
export function parseComputeInput(input: unknown): ComputeInput;     // @throws OperationInputError
export function computeRows(project: StudioProject, input: ComputeInput): ComputeResult;

// figures.ts
export interface FigureSource { project: StudioProject; computed: readonly ComputeResult[] }
export type FigureCheck = { ok: true } | { ok: false; figure: string; message: string };
export function checkFigures(text: string, source: FigureSource): FigureCheck;
export const DRAFTING_OPERATIONS: readonly OperationName[];       // the operations whose input carries prose
export function checkDraftingCall(call: OperationCall, source: FigureSource): FigureCheck;  // ok for non-drafting calls

// suggest.ts
export interface SuggestInput { field: 'title' | 'description' | 'note' | 'alt'; options: string[] }   // 1 to 3 options
export const SUGGEST_TOOL: { name: 'suggest_text'; description: string; input: JsonSchema };
export function parseSuggestInput(input: unknown): SuggestInput;   // @throws OperationInputError

// transcript.ts
export interface ReplyChange { label: string; operation: OperationName; ref?: string }   // ref: the ChartRef string the call targeted, if any
export type TranscriptEntry = { role: 'you'; id: string; text: string; context?: string } | { role: 'assistant'; id: string; text: string; changes: ReplyChange[]; status: 'running' | 'done' | 'stopped' | 'failed'; error?: string } | { role: 'divider'; id: string; text: string };
export interface Transcript { entries: TranscriptEntry[] }
export function startReply / appendText / addChange / endReply / addDivider ...   // pure; the lane fixes the exact set
```

## Phases

### Phase 1: what the model sees, and the spike (core only, MVP)

Scaffold: fe03650
Demo: `bunx vitest run packages/core/src/assistant packages/core/src/evaluation` passes, and `bun run --cwd packages/assistant spike` opens the spike page, which streams a two-turn tool-calling conversation once the user pastes a key.

Scaffold steps: (1) `agy:gemini-4-neon` writes the contracts above, the package skeleton with the three SDKs (`openai`, `@anthropic-ai/sdk`, `@google/genai`) and Ajv (dev, core), the tool-agreement harness, `tools.ts` implemented in full with its test, the two group tests (below) and the boundary updates (`core-boundary.test.ts` allows `ajv` in tests; `docs/architecture.md` gains the package; root `vitest.config.ts`, `tsconfig.json` and `biome.json` include it); (2) `codex:gpt-6.1-terra` writes the tests for 1/a and 1/b from the case lists below. The SHA after both is phase 1's scaffold. Known red at the scaffold: the 1/a, 1/b, 1/c, 1/d and 1/e tests.

Group tests (scaffold, read-only to lanes): `tool-specs/refine-group.test.ts` asserts the exact set of names in the refine group's files and runs `describeToolAgreement` on them; `tool-specs/structure-group.test.ts` the same for the structure group; `tools.test.ts` asserts the full exposed set equals the registry minus the Won't list.

Test cases:
- context: settings carry no data values (`spec.data` absent, every other spec key kept); a map's settings have no `points.data` rows and `geo.features` is `{ featureCount }`; one ColumnSummary per source column in source order (a hidden column present with `hidden: true` and `inChart: false`), then the prepared columns the source lacks (a summary's output, a Columns fold's key and value columns) with `inSource: false`; roles from `readAssignment` on the columns they name, including a folded chart's original value columns; numeric min and max; category values capped at 50 with `valueCount` the true count; hidden columns absent; `selected` is `formatRef` of the ref; checks passed through; rows absent when `sendRows` is false; 5,000 rows sends all with `sample: false`; 5,001 sends the first 200 with `sample: true, total: 5001`; `renderContext` wraps rows and category values in one delimited block named as untrusted data, and a cell containing the delimiter cannot close it; a table spec and a map spec both build.
- compute: each accepted transform kind on the revenue fixture with whole-result expectations; sort ascending and descending with ties stable; `columns` projection in the given order; an unknown column in any transform field, `columns` or `sort` is an `OperationInputError` naming it, while a column a previous step created with `as` is accepted; an object with no known transform key is refused, never skipped; more than 50 rows returns 50 with `truncated: true` and the true `totalRows`; more than 20 columns keeps the first 20; `limit` above 50 is capped; an unsupported transform kind is refused by `parseComputeInput`; source rows are not mutated; `COMPUTE_TOOL.input` accepts every accepted example in the test.
- figures: text with no numbers passes; a number equal to a data value passes; equal at the column's display precision passes ("16.3" for 16.25 at one decimal) and the near miss fails ("16.2" for 16.25); a number from a computed result passes; percentages, thousands separators ("1,234"), negatives and currency prefixes are read; years in a date column pass; an invented number fails with the figure quoted; a number inside a column name used in the text passes; `checkDraftingCall` passes a non-drafting call untouched, refuses `text.set` with an invented number and checks a note's text in `annotation.add` and `annotation.update`.
- suggest: one to three options accepted; zero or four refused; an unknown field refused; an option with an invented number is refused by the check the loop runs (`checkFigures`).
- transcript: a reply's text deltas append in order; changes keep order with operation name and ref; `endReply` with each status; a divider records provider and model; updaters never mutate their input.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/assistant/context.ts, packages/core/src/assistant/transcript.ts, packages/core/src/assistant/context-regressions.test.ts | contracts, packages/core/src/chart-types/assign.ts, packages/core/src/chart-ref.ts | packages/core/src/assistant/context.test.ts, packages/core/src/assistant/transcript.test.ts | codex:gpt-6.1-sol | running | foreman/assistant-1a | context and transcript tests pass |
| b | M | packages/core/src/assistant/compute.ts, packages/core/src/assistant/figures.ts, packages/core/src/assistant/suggest.ts, packages/core/src/assistant/compute-regressions.test.ts | contracts, packages/core/src/recipe/run.ts, packages/core/src/number-format.ts | packages/core/src/assistant/compute.test.ts, packages/core/src/assistant/figures.test.ts, packages/core/src/assistant/suggest.test.ts | codex:gpt-6.1-sol | running | foreman/assistant-1b | compute, figures and suggest tests pass |
| c | M | packages/core/src/assistant/tool-specs/axis.ts, packages/core/src/assistant/tool-specs/bars.ts, packages/core/src/assistant/tool-specs/colors.ts, packages/core/src/assistant/tool-specs/labels.ts, packages/core/src/assistant/tool-specs/legend.ts, packages/core/src/assistant/tool-specs/lines.ts, packages/core/src/assistant/tool-specs/mark.ts, packages/core/src/assistant/tool-specs/sorting.ts, packages/core/src/assistant/tool-specs/map.ts, packages/core/src/assistant/tool-specs/refine-regressions.test.ts | contracts, packages/core/test/tool-agreement.ts | packages/core/src/assistant/tool-specs/refine-group.test.ts | codex:gpt-6.1-sol | running | foreman/assistant-1c | refine group test passes |
| d | M | packages/core/src/assistant/tool-specs/chart-type.ts, packages/core/src/assistant/tool-specs/columns.ts, packages/core/src/assistant/tool-specs/data.ts, packages/core/src/assistant/tool-specs/recipe.ts, packages/core/src/assistant/tool-specs/table.ts, packages/core/src/assistant/tool-specs/table-column.ts, packages/core/src/assistant/tool-specs/annotation.ts, packages/core/src/assistant/tool-specs/text.ts, packages/core/src/assistant/tool-specs/tooltip.ts, packages/core/src/assistant/tool-specs/layout.ts, packages/core/src/assistant/tool-specs/theme.ts, packages/core/src/assistant/tool-specs/document.ts, packages/core/src/assistant/tool-specs/structure-regressions.test.ts | contracts, packages/core/test/tool-agreement.ts | packages/core/src/assistant/tool-specs/structure-group.test.ts | codex:gpt-6.1-sol | running | foreman/assistant-1d | structure group test passes |
| e | M | packages/core/src/evaluation/model-cases/, packages/core/src/evaluation/model-case.ts, packages/core/src/evaluation/model-case.test.ts, packages/core/src/evaluation/run.ts | contracts, packages/core/src/evaluation/run.ts, packages/core/src/evaluation/cases/range-note.json | | codex:gpt-6.1-terra | merged | foreman/assistant-1e | model-case tests pass and all 30 cases parse |
| s | M | packages/assistant/spike/ | contracts, plans/technical/19-ai-assistant.md | | codex:gpt-6.1-sol | running | foreman/assistant-1s | spike page builds and its scripts typecheck; `bun run --cwd packages/assistant spike:sizes` prints three gzipped sizes |

#### Lane 1/a brief

- Goal: `context.ts` builds what the model is told about the open chart, and `transcript.ts` holds the conversation the panel renders and the library stores.
- Interface: the `context.ts` and `transcript.ts` contracts above, exactly. Source columns come from `project.source` (with `project.columns[name].hidden`); prepared rows are `project.spec.data` (what `prepareProject` writes; check this for table and map specs and follow the code if a kind keeps them elsewhere); column types come from `fieldType` in `packages/core/src/document.ts`, roles from `readAssignment(project.spec, project.recipe)` in `chart-types/assign.ts`, the ref string from `formatRef` in `chart-ref.ts`.
- Behavior: the context and transcript test cases above. `settings` is a `structuredClone` of the spec with `data` removed, a map's `points.data` removed and its `geo.features` replaced by `{ featureCount }`; check the map spec type in `@opendata-ai/openchart-core` for any other row-carrying field and strip it too. Category values are distinct, in first-seen order. `renderContext` output is plain text: a short header, the settings as JSON, the columns, then rows and category values inside `<data>` ... `</data>` with any `</data>` inside a cell escaped.
- Entry points: none outside these files; nothing calls them until phase 2.
- Invalid inputs: a project with no rows gives columns from `spec` fields with no values and no rows block; a non-finite number is left out of min and max; a cell that is an object is shown as JSON.
- Mutations: rows sent when `sendRows` is false; the 5,000 boundary off by one; `data` left in `settings`; `valueCount` set to the capped count.
- Decisions already made: row limits above; transcripts hold no native provider history.
- Out of scope: token counting, truncating settings, any network or DOM code (the core boundary test forbids it).
- Done when: `bunx vitest run packages/core/src/assistant/context packages/core/src/assistant/transcript` and `bun run typecheck` pass.

#### Lane 1/b brief

- Goal: `compute.ts` answers `compute_rows` from the chart's prepared rows, `figures.ts` refuses drafted text whose numbers are not in the data or a computed result, and `suggest.ts` defines the `suggest_text` tool.
- Interface: the `compute.ts`, `figures.ts` and `suggest.ts` contracts above. Transforms run through `runTransforms` from `@opendata-ai/openchart-engine`, as `recipe/run.ts` does. Display precision comes from the column's number format where the project has one (`number-format.ts`), else the value's own decimals. `DRAFTING_OPERATIONS` is every exposed operation whose input carries prose the reader sees (titles, descriptions, notes, alt text, source text; read `text.ts`'s and `annotate.ts`'s operations for the fields).
- Behavior: the compute, figures and suggest test cases above. `runTransforms` selects a transform by which key is present and skips unknown objects silently, so `parseComputeInput` decides the kind by key, refuses an object with none or two, and checks every field name against the columns available at that step (prepared columns plus each earlier step's `as` outputs). Never write `'window'` as a string literal (the core boundary test reads it as the browser global); use object keys.
- Entry points: none outside these files.
- Invalid inputs: `transforms` not an array, an empty object, an object with no known transform key, a field that names no available column, `limit` zero, negative or not an integer, `columns` with a duplicate, all `OperationInputError` naming the field.
- Mutations: `truncated` true at exactly 50 rows; `totalRows` reported after truncation; precision taken from the text instead of the column; computed results ignored by `checkFigures`.
- Decisions already made: limits 50 rows and 20 columns; transform list above.
- Out of scope: writing anything to the project; caching.
- Done when: `bunx vitest run packages/core/src/assistant/compute packages/core/src/assistant/figures` and `bun run typecheck` pass.

#### Lane 1/c brief

- Goal: tool specs for the refine group: every operation named `axis.*`, `bars.*`, `colors.*`, `labels.*`, `legend.*`, `lines.*`, `mark.*`, `sorting.*` and `map.*` (42 operations), one area file each.
- Interface: `ToolSpecs` from `json-schema.ts`; the agreement suite in `packages/core/test/tool-agreement.ts`. Each spec's `input` describes what that operation's `parse` accepts, read from the operation's source in `packages/core/src/operations/` (read-only for this lane), including `RefInput` fields, which accept the `ChartRef` string form.
- Behavior: `description` is one or two sentences a model can act on, naming units and what an empty value means. At least two accepted and two rejected examples per operation; rejected examples include a wrong type and a missing required field. Every property listed in `input` is one `parse` reads.
- Entry points: none.
- Invalid inputs: covered by the agreement suite.
- Mutations: a schema property `parse` ignores (the wrong-type check catches it); an accepted example `parse` refuses; a missing `required` list.
- Decisions already made: tool metadata location (Assumptions); no change to any operation's `parse`. If an operation's `parse` cannot be described faithfully, report it instead of changing the operation.
- Out of scope: provider lowering (phase 2), operation changes.
- Done when: `bunx vitest run packages/core/src/assistant/tool-specs/refine-group` and `bun run typecheck` pass.

#### Lane 1/d brief

- Goal: tool specs for the structure group: `chartType.*`, `columns.*`, the exposed `data.*` (`setColumnType`, `setFilter`, `clearFilter`, `setSummary`, `clearSummary`, `renameColumn`, `setColumnHidden`), `recipe.*`, `table.*`, `tableColumn.*`, `annotation.*`, `text.*`, `tooltip.set`, `layout.*`, `theme.setDarkMode` and `document.rename` (45 operations).
- Interface, Behavior, Mutations, Decisions and Out of scope: as lane 1/c.
- Entry points: none.
- Invalid inputs: covered by the agreement suite.
- Done when: `bunx vitest run packages/core/src/assistant/tool-specs/structure-group` and `bun run typecheck` pass.

#### Lane 1/e brief

- Goal: the model evaluation case format and the first 30 cases.
- Interface: `ModelEvaluationCase` as the RFC's Evaluation section gives it, in `evaluation/model-case.ts` with `parseModelCase(input: unknown): ModelEvaluationCase` (throws `Error` naming the case and field) and `checkModelCase(after: StudioProject, before: StudioProject, expectation, load: (file: string) => string): EvaluationResult`, which reuses the comparison in `run.ts` and loads a `{ project }` expectation's fixture through `load`. Its doc block says pointer expectations into ids assume the runner's fixed context (`newId` giving `id-1`, `id-2`..., `now` giving 0), as `runEvaluationCase` uses. Export `firstDifference`, `checkPointers` and `jsonValue` from `run.ts` with doc blocks; nothing else in `run.ts` changes.
- Behavior: 30 cases over the three fixtures, at least three per tag (`type`, `settings`, `annotation`, `reshape`, `text`, `compute`, `cannot`), written as an author would type them ("make the bars horizontal", "label the peak"). `cannot` cases expect `{ unchanged: true }`. Each `pointers` expectation is checked by running the operations a correct reply would call through `applyOperations` in the test, so every expectation is reachable; the test lists those operation sequences next to the case names.
- Entry points: `runEvaluationCase` keeps its behavior; the existing `run.test.ts` must still pass.
- Invalid inputs: a case with two expectation kinds, an unknown tag, an empty request, a missing fixture: each refused with the case name.
- Mutations: `unchanged` treated as pass when the project changed; a pointer expectation compared by identity instead of JSON.
- Out of scope: calling a model; the runner (phase 2).
- Done when: `bunx vitest run packages/core/src/evaluation` and `bun run typecheck` pass.

#### Lane 1/s brief

- Goal: the phase 0 spike, built so the user can run it with their own keys.
- Interface: `packages/assistant/spike/index.html` and `spike/page.ts`, a plain Vite page (`bun run --cwd packages/assistant spike`), with a provider select (OpenRouter, OpenAI, Anthropic, Gemini, OpenAI-compatible endpoint with base URL), a password key field held in memory only, a model field, and Run. Run streams a two-turn conversation with one toy tool (`set_title { title: string }`): the model calls it, the page returns "Title set", the model answers. It uses the official SDK for each provider through dynamic `import()` (OpenAI and Anthropic with `dangerouslyAllowBrowser: true`; Gemini through `@google/genai`), and a raw-`fetch` path per provider that tees the SSE body so the page can offer "Download recording". Recordings are redacted on download: no key, no `Authorization`, `x-api-key` or `x-goog-api-key` header, ids replaced. `spike/sizes.ts` (`spike:sizes`) builds one entry per SDK with Vite and prints each chunk's gzipped size. `spike/README.md` says what to run and what to record in the RFC.
- Behavior: shows each SSE event as it arrives, the stop reason, and the second request body with the key removed, so the user can see thinking blocks, thought signatures and `reasoning_details` round-trip. Errors show the HTTP status and the provider's message.
- Entry points: none in the product.
- Invalid inputs: empty key or model shows a message and sends nothing.
- Mutations: n/a (no tests; this is a manual tool). Typecheck and lint must pass.
- Decisions already made: never read keys from the environment or write them anywhere; no product code imports `spike/`.
- Out of scope: tests, product adapters.
- Done when: `bun run typecheck`, `bun run lint` and `bun run --cwd packages/assistant spike:sizes` pass and print three sizes.

### Phase 2: the loop and the adapters

Demo: `bunx vitest run packages/assistant` passes; `bun run eval:assistant --provider openrouter --model <id> --shape named` runs the 30 cases when the user sets `OPENSTUDIO_EVAL_KEY`.
Depends on: phase 1

Scaffold (`agy:gemini-4-neon`): `src/model-client.ts` (ModelClient, TurnRequest, TurnEvent, NativeTurn, ModelInfo, ProviderId, ProviderError and its kinds), `src/providers.ts` profiles (hosts, adapter, key check path, limited-key page, tested model lists), stubs for the loop, the three adapters and `schema-lowering.ts`, `test/scripted-client.ts` and `test/sse.ts` (fixture replay over a stubbed `fetch`), and the documented-format SSE fixtures in `test/recordings/`. Tests for 2/a to 2/e come from `codex:gpt-6.1-terra` test lanes before dispatch.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/assistant/src/loop.ts, packages/assistant/src/loop-regressions.test.ts | | packages/assistant/src/loop.test.ts | agy:gemini-4-neon | pending | | |
| b | M | packages/assistant/src/adapters/openai-chat.ts, packages/assistant/src/adapters/openai-chat-regressions.test.ts | | packages/assistant/src/adapters/openai-chat.test.ts | codex:gpt-6.1-sol | pending | | |
| c | M | packages/assistant/src/adapters/anthropic-messages.ts, packages/assistant/src/adapters/anthropic-regressions.test.ts | | packages/assistant/src/adapters/anthropic-messages.test.ts | codex:gpt-6.1-sol | pending | | |
| d | M | packages/assistant/src/adapters/gemini.ts, packages/assistant/src/adapters/gemini-regressions.test.ts | | packages/assistant/src/adapters/gemini.test.ts | codex:gpt-6.1-sol | pending | | |
| e | S | packages/assistant/src/schema-lowering.ts, packages/assistant/src/schema-lowering-regressions.test.ts | | packages/assistant/src/schema-lowering.test.ts | codex:gpt-6.1-terra | pending | | |
| f | M | packages/assistant/eval/, package.json | | | codex:gpt-6.1-sol | pending | | |

### Phase 3: editor plumbing

Demo: the vault, CSP, sign-in and grouped-undo tests pass; `bun run build` writes the meta policy.
Depends on: phase 1

Scaffold: `apps/web/package.json` gains `@openstudio/assistant`; `docs/architecture.md` gains the `apps/web/src/assistant/` row (importable from `editor/`, `steps/` and `library/`); `applyAssistantCall`'s signature and the `editGroupClosed { group? }` action type are declared so 3/d's callers compile. The `assistant` record field (3/e) must cover every store the `describeChartStore` contract runs: memory, IndexedDB, HTTP and the file store in `apps/api`.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/assistant/keys/vault.ts, apps/web/src/assistant/keys/vault.test.ts | | | codex:gpt-6.1-sol | pending | | |
| b | M | apps/web/vite.config.ts, apps/web/index.html, .github/workflows/ci.yml, playwright.config.ts, e2e/assistant-csp.spec.ts, .rr.yaml | | | codex:gpt-6.1-sol | pending | | |
| c | M | apps/web/src/assistant/keys/openrouter-pkce.ts, apps/web/src/assistant/keys/openrouter-pkce.test.ts, apps/web/public/openrouter-callback.html, apps/web/public/openrouter-callback.js, e2e/assistant-signin.spec.ts | | | codex:gpt-6.1-sol | pending | | |
| d | M | apps/web/src/editor/commands/run-operation.ts, packages/core/src/history.ts, packages/core/src/history.test.ts, apps/web/src/editor/state/state.ts, apps/web/src/editor/commands/commands.ts, apps/web/src/steps/DraftTextField.tsx, apps/web/src/editor/commands/assistant-call.browser.test.tsx | | | agy:gemini-4-neon | pending | | |
| e | M | packages/library/src/types.ts, packages/library/src/memory-store.ts, packages/library/src/http-store.ts, packages/library/src/wire.ts, packages/library/test/describe-chart-store.ts, apps/web/src/store/indexeddb-store.ts, apps/api/src/file-store/, apps/web/src/charts/chart-session.ts, apps/web/src/charts/assistant-record.browser.test.tsx | | | codex:gpt-6.1-sol | pending | | |

### Phase 4: the panel

Demo: `bun run dev`, open a chart, Assistant, connect an OpenAI-compatible endpoint (a local Ollama, or the user's key), ask for a change, see it applied, Undo it in one step.
Depends on: phase 2, phase 3

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/assistant/useAssistant.ts, apps/web/src/assistant/assistant-session.ts | | | agy:gemini-4-neon | pending | | |
| b | M | apps/web/src/assistant/AssistantPanel.tsx, apps/web/src/assistant/SetupCard.tsx, apps/web/src/assistant/ReplyChanges.tsx, apps/web/src/assistant/SentDialog.tsx | | | codex:gpt-6.1-sol | pending | | |
| c | S | apps/web/src/editor/Shell.tsx, apps/web/src/editor/TopBar.tsx | | | codex:gpt-6.1-sol | pending | | |

### Phase 5: entry points, checks and the output-path guard

Demo: "Describe what you want to show" on the new-chart screen; "Fix with assistant" on a publish check; the sentinel test passes.
Depends on: phase 4

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/assistant/NewChartSuggest.tsx | | | codex:gpt-6.1-sol | pending | | |
| b | S | apps/web/src/steps/publish/ | | | codex:gpt-6.1-sol | pending | | |
| c | M | apps/web/src/assistant/output-path.browser.test.tsx, apps/web/src/assistant/hand-editable.browser.test.tsx | | | codex:gpt-6.1-terra | pending | | |

## Log

- 2026-12-01: Plan critique (opus devil's advocate), all eight findings verified and applied: exposure made opt-in with an explicit 87-name allowlist (the registry has 104, not 102); context lists source columns with hidden ones marked, plus derived columns; map settings strip `points.data` and geometry; `compute_rows` recorded as a departure from the RFC, with field checks since `runTransforms` skips unknown steps and never throws on a bad field; abort and refusal given their own endings outside `ProviderError`; lane 3/e moved to the real store files (`packages/library`, the file store) under the `describeChartStore` contract; `suggest_text`, `checkDraftingCall`, `ProviderId`, the web dependency and the architecture row given owners; `checkModelCase` takes `load`, and transcript changes carry operation and ref.

- 2026-12-01: Landing worktree created from main at efc1054. RFC 10 phases 1 and 2 are on main (theme operations `theme.apply` and `theme.setDarkMode` registered); its phases 3 to 7 still run in `deliver/themes`.
- 2026-12-01: Phase 1 scaffold fe03650 (neon). Lane 1/c asked how to write rejected examples for `axis.swap`, whose `parse` takes no input; scaffold fix 4b8bde1 adds `examples.parseAccepts` (schema refuses, parse tolerates). Lanes 1/c and 1/d merge 4b8bde1 and are checked against it. A stale `node_modules/.vitest-cache` after the dependency change made every new suite fail with "reading 'config'"; moving it aside fixed it.
- 2026-12-01: Acceptance tests for 1/a and 1/b (terra, 93 tests after one follow-up for gaps it reported) landed at dbe3b99; lanes 1/a and 1/b start from dbe3b99 and are checked against it.
- 2026-12-01: Lane 1/e merged. Review (opus) found five holes in the case set (pinned title wording, notes checked without position, filters checked by one field, case names missing from errors, four settings cases all `layout.setMotion`); all fixed, each case now run with a correct and a plausible wrong operation sequence. Accepted choice: `axis.swap` is refused for bar charts by the current operation, so the settings cases use legend, data labels and zero baseline instead.
- 2026-12-01: Lane 1/b asked whether `DRAFTING_OPERATIONS` should cover every exposed operation that carries reader-visible prose. Kept the locked four (`annotation.add`, `annotation.update`, `text.set`, `text.setAltText`); `document.rename`, `axis.setTitle` and `tooltip.set` are not figure-checked yet. Revisit after phase 1 if the boundary review thinks titles need it.
- 2026-12-01: Lane 1/c finished (sol, 42 refine specs, one turn). Label and map number formats use a `pattern` that refuses literal suffixes ("use suffix for unit text"), recorded as `parseAccepts`.
