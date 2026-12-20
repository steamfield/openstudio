# Plan: RFC 19 AI assistant, v1 with a browser-held key

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.11/shared/scripts/plan_graph.py
Status: done, merged to main 2026-12-01. Polish pass (searchable model picker with a Suggested section, dockable and resizable panels with a hideable inspector, chat progress and turn styling, recoverable failures with retry, revealing each change in the visible inspector, Change provider) landed on main 2026-12-02 after a final review and a fix review; the design-system artifact still needs Splitter, Disclosure, Model picker and Chat turn drawn. Started: 2026-12-01. Timebox: none. Landing branch: deliver/assistant, cut from main at efc1054 (OpenChart 9.7.1), in the landing worktree `/Users/riley/Projects/openstudio/.claude/worktrees/assistant`.
Gate: `rr gate` (lint, typecheck, vitest, server tests and Playwright across hosts), or locally `bun run lint && bun run typecheck && bun run test && bun run test:server && bun run test:e2e`. Before the merge to main also `STUDIO_TEST_BASE_PATH=/openstudio/ bun run test:e2e`. Filtered tests: `bunx vitest run <path or pattern>`; one Playwright spec: `STUDIO_TEST_PORT=<port> bunx playwright test e2e/<name>.spec.ts`. Typecheck: `bun run typecheck`.
Runner: `rr gate` for the full gate; plain filtered commands inside lanes, never the full suite.
Worktree setup: `bun install --frozen-lockfile && bunx playwright install chromium`.
Suppressions: biome-ignore, @ts-expect-error, test.fixme
Manifests: bun.lock

Delegation (user, 2026-12-01): lanes run through foreman. `agy:gemini-4-neon` takes the foundations later lanes build on (scaffolds, the loop, the undo command, the editor hook); `codex:gpt-6.1-sol` is the workhorse; `codex:gpt-6.1-terra` takes well-specified work (test-writing lanes, evaluation cases, utilities). Never gpt-6.2. Every lane and the final diff are reviewed by an opus `ce:code-reviewer`, not by an in-run Codex review. Delegates move files only with `git mv`. Every contract tells the delegate to read `AGENTS.md`, `.claude/rules/testing.md` and, for UI, `DESIGN.md`, and to say so in its hand-off.

Running alongside: RFC 10 (`deliver/themes`, phases 3 to 7) is still landing in `apps/web` and `packages/core/src/operations/`. This run edits no file under `packages/core/src/operations/` except where a lane row says so, and merges main into the landing branch at each phase start.

## Spec

The assistant is a chat panel in the editor that calls the author's chosen provider (OpenRouter by PKCE sign-in or pasted key; OpenAI, Anthropic and Gemini by pasted key; any OpenAI-compatible endpoint) straight from the browser, and changes the chart only through the editor's operations, one undo step per reply. The design is `plans/archive/technical/19-ai-assistant.md` (signed off 2026-11-30); the boards are `plans/design/mocks/Assistant.dc.html` and `AssistantNewChart.dc.html`. This plan keeps every decision there and adds the lanes.

In scope: everything in the RFC's phases 0 to 5. Phase 6 (server mode) is out.

Out of scope: RFC 12's server adapter, allowlist and admin policy; any project format change; OpenChart changes (none needed).

Assumptions (defaults taken without asking; the user can override):
- Tool metadata lives in `packages/core/src/assistant/tool-specs/<area>.ts`, keyed by operation name, instead of a `tool?` field on `OperationDef`. Same contract (description, JSON Schema, accepted and rejected examples), same agreement tests. Reasons: RFC 10's lanes are editing `packages/core/src/operations/` now, and most operation files are already near the 250-line limit. An area's new operations still become tools by adding its own spec file.
- Exposure is opt-in, as the RFC says: an operation is a tool only when a spec file names it. The two group tests pin an explicit allowlist of 87 operations (42 refine, 45 structure); a later operation, such as RFC 10's `theme.setLocale`, is not exposed until someone adds its spec. `WONT_EXPOSE` documents the 17 excluded on purpose (`publish.applyFix`, `published.*` (3), `data.editSource`, `data.replaceData`, `data.setCells`, `data.insertRows`, `data.deleteRows`, `data.addColumn`, `data.deleteColumn`, `data.transpose`, `data.setHeaderRow`, `data.setPreparation`, `document.replaceSpec`, `canvas.edit` (needs drag geometry) and `theme.apply` (needs a library theme object)), and a test asserts none of them has a spec. The registry holds 104 operations on main.
- Rows switch limits (open decision 7): when the prepared rows number 5,000 or fewer, all are sent; above that, the first 200, marked as a sample with the total.
- `compute_rows` departs from the RFC's `{ steps: RecipeStep[] }`, because the recipe has no derive step: it takes OpenChart transforms (`filter`, `calculate`, `aggregate`, `joinaggregate`, `window`, `timeUnit`, `bin`, `fold`), then an optional `sort` and `columns`, and returns at most 50 rows and 20 columns. `runTransforms` picks a transform by which key is present and never throws on a bad field (a missing field gives `NaN` or drops every row), so `compute.ts` checks every field name itself, tracking each step's `as` outputs, and refuses an object with no known key. `calculate` is a structured expression with no eval, so it stays. Write the window transform only as an object key (`{ window: ... }`); a bare `'window'` string fails `core-boundary.test.ts`.
- `suggest_text` and the figure check: `packages/core/src/assistant/suggest.ts` defines the `suggest_text` tool (schema, `parseSuggestInput`, at most three options, each through `checkFigures`); `figures.ts` exports `DRAFTING_OPERATIONS` and `checkDraftingCall(call, source)`, which the loop (phase 2) runs before passing a drafting call to `apply`.
- `ProviderId` lives in phase 1's scaffold (`packages/assistant/src/provider-id.ts`) so phase 3's vault does not wait on phase 2.
- Phase 0 is built here and run by the user with their own keys. The spike is closed after two live OpenRouter runs (user's call, 2026-12-01): they confirmed browser CORS, the OpenAI SDK keeping every wire field, split tool-call arguments, the repeated finish chunk carrying `usage`, and per-turn upstream switching. Anthropic direct, Gemini direct, OpenRouter `reasoning_details` and the localhost endpoint were not run live; their adapter tests rest on SSE fixtures written from each provider's documented stream format, and phase 4's check as a user is the first live contact for them. The two OpenRouter recordings are 2/b fixtures alongside the documented-format ones. Nothing in this run reads a key from the environment.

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
export interface ColumnSummary { name: string; type: FieldType; inSource: boolean; inChart: boolean; hidden?: true; points?: true; roles?: RoleId[]; min?: number; max?: number; earliest?: string; latest?: string; values?: string[]; valueCount?: number }
// identity columns (role 'identity', spec.rowKey, encoding.key) are never listed or sent; a hidden column carries name, type, inSource, inChart and hidden only;
// date columns carry earliest and latest instead of values; ranges and values of source columns are over the source, before the recipe (the rendered header says so);
// a map's points.data columns are listed with points: true, and their rows go out under the same limits when sendRows is on.
export interface RecipeSummary { id: string; kind: RecipeStep['kind']; label: string; owner?: string }   // label from stepLabel in recipe/labels.ts
export interface AssistantContext { settings: unknown; columns: ColumnSummary[]; recipe: RecipeSummary[]; selected?: string; checks?: string[]; rows?: { rows: DataRow[]; total: number; sample: boolean }; pointRows?: { rows: DataRow[]; total: number; sample: boolean } }   // pointRows: a map's points.data under the same limits
// columns: every source column (hidden ones too, marked), then prepared-row columns the source lacks
// (a summary's or fold's outputs). Tools that take column names (data.*, recipe.*) need the source names.
// settings: the spec without data values: no spec.data, no map points.data, and a map's geo.features
// replaced by { featureCount } so geometry never goes out.
export const ROW_LIMITS: { full: 5000; sample: 200 };
export function buildAssistantContext(project: StudioProject, options: AssistantContextOptions): AssistantContext;
export function renderContext(context: AssistantContext): string;

// compute.ts
export interface ComputeInput { table?: 'rows' | 'points'; transforms: ComputeTransform[]; sort?: { field: string; order: 'ascending' | 'descending' }[]; columns?: string[]; limit?: number }
export interface ComputeResult { columns: string[]; rows: DataRow[]; totalRows: number; truncated: boolean; sources?: Record<string, string> }   // sources: computed column -> the source column it was computed from, for figure precision; present only when some column was computed
export const COMPUTE_TOOL: { name: 'compute_rows'; description: string; input: JsonSchema };
export function parseComputeInput(input: unknown): ComputeInput;     // @throws OperationInputError
export function computeRows(project: StudioProject, input: ComputeInput, options: { sendRows: boolean }): ComputeResult;   // @throws OperationInputError; withheld columns are unavailable; with sendRows off the input must contain an aggregate step and every group of the first one must combine at least two source rows; a step may not write a withheld column's name
// withheld.ts: the one rule for what may leave the browser (identity and hidden columns, plus the point key for point rows)
export function withheldColumns(project: StudioProject): { rows: Set<string>; points: Set<string> };

// figures.ts
export interface FigureSource { project: StudioProject; computed: readonly ComputeResult[] }
export type FigureCheck = { ok: true } | { ok: false; figure: string; message: string };
export function checkFigures(text: string, source: FigureSource): FigureCheck;
export const DRAFTING_OPERATIONS: readonly OperationName[];       // the operations whose input carries prose
export function checkDraftingCall(call: OperationCall, source: FigureSource): FigureCheck;  // ok for non-drafting calls and for input `parse` refuses (apply reports that); never throws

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
Tag: assistant-phase-1
Demo: `bunx vitest run packages/core/src/assistant packages/core/src/evaluation` passes, and `bun run --cwd packages/assistant spike` opens the spike page, which streams a two-turn tool-calling conversation once the user pastes a key.

Scaffold steps: (1) `agy:gemini-4-neon` writes the contracts above, the package skeleton with the three SDKs (`openai`, `@anthropic-ai/sdk`, `@google/genai`) and Ajv (dev, core), the tool-agreement harness, `tools.ts` implemented in full with its test, the two group tests (below) and the boundary updates (`core-boundary.test.ts` allows `ajv` in tests; `docs/architecture.md` gains the package; root `vitest.config.ts`, `tsconfig.json` and `biome.json` include it); (2) `codex:gpt-6.1-terra` writes the tests for 1/a and 1/b from the case lists below. The SHA after both is phase 1's scaffold. Known red at the scaffold: the 1/a, 1/b, 1/c, 1/d and 1/e tests.

Group tests (scaffold, read-only to lanes): `tool-specs/refine-group.test.ts` asserts the exact set of names in the refine group's files and runs `describeToolAgreement` on them; `tool-specs/structure-group.test.ts` the same for the structure group; `tools.test.ts` asserts the full exposed set equals the registry minus the Won't list.

Test cases:
- context: settings carry no data values (`spec.data` absent, every other spec key kept); a map's settings have no `points.data` rows and `geo.features` is `{ featureCount }`; one ColumnSummary per source column in source order (a hidden column present with `hidden: true` and `inChart: false`), then the prepared columns the source lacks (a summary's output, a Columns fold's key and value columns) with `inSource: false`; roles from `readAssignment` on the columns they name, including a folded chart's original value columns; numeric min and max; category values capped at 50 with `valueCount` the true count; `selected` is `formatRef` of the ref; checks passed through; rows absent when `sendRows` is false; 5,000 rows sends all with `sample: false`; 5,001 sends the first 200 with `sample: true, total: 5001`; `renderContext` wraps rows and category values in one delimited block named as untrusted data, and a cell containing the delimiter cannot close it; a table spec and a map spec both build.
- compute: each accepted transform kind on the revenue fixture with whole-result expectations; sort ascending and descending with ties stable; `columns` projection in the given order; an unknown column in any transform field, `columns` or `sort` is an `OperationInputError` naming it, while a column a previous step created with `as` is accepted; an object with no known transform key is refused, never skipped; more than 50 rows returns 50 with `truncated: true` and the true `totalRows`; more than 20 columns keeps the first 20; `limit` above 50 is capped; an unsupported transform kind is refused by `parseComputeInput`; source rows are not mutated; `COMPUTE_TOOL.input` accepts every accepted example in the test.
- figures: text with no numbers passes; a number equal to a data value passes; equal at the column's display precision passes ("16.3" for 16.25 at one decimal) and the near miss fails ("16.2" for 16.25); a number from a computed result passes; percentages, thousands separators ("1,234"), negatives and currency prefixes are read; years in a date column pass; an invented number fails with the figure quoted; a number inside a column name used in the text passes; `checkDraftingCall` passes a non-drafting call untouched, refuses `text.set` with an invented number and checks a note's text in `annotation.add` and `annotation.update`.
- suggest: one to three options accepted; zero or four refused; an unknown field refused; an option with an invented number is refused by the check the loop runs (`checkFigures`).
- transcript: a reply's text deltas append in order; changes keep order with operation name and ref; `endReply` with each status; a divider records provider and model; updaters never mutate their input.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/assistant/context.ts, packages/core/src/assistant/transcript.ts, packages/core/src/assistant/context-regressions.test.ts | contracts, packages/core/src/chart-types/assign.ts, packages/core/src/chart-ref.ts | packages/core/src/assistant/context.test.ts, packages/core/src/assistant/transcript.test.ts | codex:gpt-6.1-sol | merged | foreman/assistant-1a | context and transcript tests pass |
| b | M | packages/core/src/assistant/compute.ts, packages/core/src/assistant/compute-schema.ts, packages/core/src/assistant/compute-parse.ts, packages/core/src/assistant/figures.ts, packages/core/src/assistant/suggest.ts, packages/core/src/assistant/compute-regressions.test.ts | contracts, packages/core/src/recipe/run.ts, packages/core/src/number-format.ts | packages/core/src/assistant/compute.test.ts, packages/core/src/assistant/figures.test.ts, packages/core/src/assistant/suggest.test.ts | codex:gpt-6.1-sol | merged | foreman/assistant-1b | compute, figures and suggest tests pass |
| c | M | packages/core/src/assistant/tool-specs/axis.ts, packages/core/src/assistant/tool-specs/bars.ts, packages/core/src/assistant/tool-specs/colors.ts, packages/core/src/assistant/tool-specs/labels.ts, packages/core/src/assistant/tool-specs/legend.ts, packages/core/src/assistant/tool-specs/lines.ts, packages/core/src/assistant/tool-specs/mark.ts, packages/core/src/assistant/tool-specs/sorting.ts, packages/core/src/assistant/tool-specs/map.ts, packages/core/src/assistant/tool-specs/refine-regressions.test.ts | contracts, packages/core/test/tool-agreement.ts | packages/core/src/assistant/tool-specs/refine-group.test.ts | codex:gpt-6.1-sol | merged | foreman/assistant-1c | refine group test passes |
| d | M | packages/core/src/assistant/tool-specs/chart-type.ts, packages/core/src/assistant/tool-specs/columns.ts, packages/core/src/assistant/tool-specs/data.ts, packages/core/src/assistant/tool-specs/recipe.ts, packages/core/src/assistant/tool-specs/table.ts, packages/core/src/assistant/tool-specs/table-column.ts, packages/core/src/assistant/tool-specs/annotation.ts, packages/core/src/assistant/tool-specs/text.ts, packages/core/src/assistant/tool-specs/tooltip.ts, packages/core/src/assistant/tool-specs/layout.ts, packages/core/src/assistant/tool-specs/theme.ts, packages/core/src/assistant/tool-specs/document.ts, packages/core/src/assistant/tool-specs/structure-regressions.test.ts | contracts, packages/core/test/tool-agreement.ts | packages/core/src/assistant/tool-specs/structure-group.test.ts | codex:gpt-6.1-sol | merged | foreman/assistant-1d | structure group test passes |
| e | M | packages/core/src/evaluation/model-cases/, packages/core/src/evaluation/model-case.ts, packages/core/src/evaluation/model-case.test.ts, packages/core/src/evaluation/run.ts | contracts, packages/core/src/evaluation/run.ts, packages/core/src/evaluation/cases/range-note.json | | codex:gpt-6.1-terra | merged | foreman/assistant-1e | model-case tests pass and all 30 cases parse |
| s | M | packages/assistant/spike/ | contracts, plans/archive/technical/19-ai-assistant.md | | codex:gpt-6.1-sol | merged | foreman/assistant-1s | spike page builds and its scripts typecheck; `bun run --cwd packages/assistant spike:sizes` prints three gzipped sizes |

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
Scaffold: e3bb9d9
Tag: assistant-phase-2

Scaffold (`agy:gemini-4-neon`): `src/model-client.ts` (ModelClient, TurnRequest, TurnEvent, NativeTurn, ModelInfo, ProviderId, ProviderError and its kinds), `src/providers.ts` profiles (hosts, adapter, key check path, limited-key page, tested model lists), stubs for the loop, the three adapters and `schema-lowering.ts`, `test/scripted-client.ts` and `test/sse.ts` (fixture replay over a stubbed `fetch`), and the documented-format SSE fixtures in `test/recordings/`. Tests for 2/a to 2/e come from `codex:gpt-6.1-terra` test lanes before dispatch.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/assistant/src/loop.ts, packages/assistant/src/loop-regressions.test.ts | | packages/assistant/src/loop.test.ts | agy:gemini-4-neon | merged | foreman/assistant-2a | |
| b | M | packages/assistant/src/adapters/openai-chat.ts, packages/assistant/src/adapters/openai-chat-message.ts, packages/assistant/src/adapters/openai-chat-regressions.test.ts | | packages/assistant/src/adapters/openai-chat.test.ts | codex:gpt-6.1-sol | merged | foreman/assistant-2b | |
| c | M | packages/assistant/src/adapters/anthropic-messages.ts, packages/assistant/src/adapters/anthropic-regressions.test.ts | | packages/assistant/src/adapters/anthropic-messages.test.ts | codex:gpt-6.1-sol | merged | foreman/assistant-2c | |
| d | M | packages/assistant/src/adapters/gemini.ts, packages/assistant/src/adapters/gemini-regressions.test.ts | | packages/assistant/src/adapters/gemini.test.ts | codex:gpt-6.1-sol | merged | foreman/assistant-2d | |
| e | S | packages/assistant/src/schema-lowering.ts, packages/assistant/src/schema-lowering-regressions.test.ts | | packages/assistant/src/schema-lowering.test.ts | codex:gpt-6.1-terra | merged | foreman/assistant-2e | |
| f | M | packages/assistant/eval/, package.json, packages/assistant/package.json, bun.lock | | | codex:gpt-6.1-sol | merged | foreman/assistant-2f | |

Phase 2 contracts (scaffold writes these; lanes implement, never change them without asking):

```ts
// packages/assistant/src/model-client.ts
export type { ProviderId } from './provider-id';
/** A provider's own message, kept verbatim and whole; the loop never looks inside. */
export interface NativeMessage { readonly provider: ProviderId; readonly message: unknown }
export interface ToolDefinition { name: string; description: string; input: JsonSchema }  // JsonSchema from core, unlowered
export interface ToolResult { id: string; name: string; content: string; isError: boolean }
export interface TurnRequest { model: string; system: string; messages: readonly NativeMessage[]; tools: readonly ToolDefinition[]; maxTokens: number }
export type TurnEvent =
  | { type: 'text'; delta: string }
  | { type: 'toolCall'; id: string; name: string; input: unknown }   // input parsed from the streamed JSON; a call whose JSON does not parse has input as the raw string
  | { type: 'usage'; inputTokens: number; outputTokens: number; costUsd?: number }
  | { type: 'done'; stop: 'end' | 'toolCalls' | 'maxTokens' | 'refusal'; native: NativeMessage };
export interface ModelInfo { id: string; label: string; tested: boolean }
export interface ModelClient {
  readonly provider: ProviderId;
  checkKey(signal: AbortSignal): Promise<void>;                 // @throws ProviderError
  listModels(signal: AbortSignal): Promise<ModelInfo[]>;        // tool-capable only; tested list first
  streamTurn(request: TurnRequest, signal: AbortSignal): AsyncIterable<TurnEvent>;  // @throws ProviderError; an abort rethrows the AbortError
  userMessage(text: string): NativeMessage;
  toolResults(results: readonly ToolResult[]): NativeMessage;   // one message answering every call of the previous turn, in call order
}
export type ProviderErrorKind = 'auth' | 'credit' | 'rateLimit' | 'overloaded' | 'contextLength' | 'network' | 'badRequest';
export class ProviderError extends Error { readonly kind: ProviderErrorKind; readonly provider: ProviderId; readonly status?: number }  // message is the provider's own
export interface ClientOptions { key: string; baseUrl?: string }   // baseUrl required for 'custom', optional override otherwise

// packages/assistant/src/providers.ts
export interface ProviderProfile { id: ProviderId; label: string; adapter: 'openai-chat' | 'anthropic-messages' | 'gemini'; baseUrl: string; limitedKeyUrl?: string; testedModels: readonly string[] }
export const PROVIDERS: Readonly<Record<ProviderId, ProviderProfile>>;
export function createModelClient(provider: ProviderId, options: ClientOptions): Promise<ModelClient>;  // dynamic import() of the adapter

// each adapter file exports exactly one factory
export function createOpenAIChatClient(profile: ProviderProfile, options: ClientOptions): ModelClient;      // adapters/openai-chat.ts
export function createAnthropicClient(profile: ProviderProfile, options: ClientOptions): ModelClient;       // adapters/anthropic-messages.ts
export function createGeminiClient(profile: ProviderProfile, options: ClientOptions): ModelClient;          // adapters/gemini.ts

// packages/assistant/src/schema-lowering.ts
export type LoweringTarget = 'openai' | 'anthropic' | 'gemini';
export type Lowered = { ok: true; schema: Record<string, unknown> } | { ok: false; reason: string };
export function lowerSchema(schema: JsonSchema, target: LoweringTarget): Lowered;
export function lowerTools(tools: readonly ToolDefinition[], target: LoweringTarget): { tools: ToolDefinition[]; left: { name: string; reason: string }[] };

// packages/assistant/src/loop.ts
export type ApplyOutcome = { ok: true; label: string; notice?: string; ref?: string } | { ok: false; message: string };
export type ReplyEvent =
  | { type: 'text'; delta: string }
  | { type: 'change'; change: ReplyChange }                         // ReplyChange from core transcript.ts
  | { type: 'suggestions'; field: SuggestInput['field']; options: string[] }
  | { type: 'usage'; inputTokens: number; outputTokens: number; costUsd?: number };
export type ReplyEnding =
  // kind is core transcript.ts's ReplyEndingKind; endReply(transcript, id, ending.kind)
  | { kind: 'done' } | { kind: 'stopped' } | { kind: 'refused' }
  | { kind: 'failed'; operation: string; message: string }
  | { kind: 'limit'; which: 'toolCalls' | 'turns' | 'maxTokens' }
  | { kind: 'providerError'; error: ProviderError };
export interface ReplyResult { ending: ReplyEnding; messages: NativeMessage[]; changes: ReplyChange[] }
export interface ReplyOptions {
  client: ModelClient; model: string; system: string;
  messages: readonly NativeMessage[];     // the conversation so far
  request: string;                        // the author's text with the rendered context, as one user message
  tools: readonly AssistantTool[];        // from core assistantTools(); compute_rows and suggest_text are added by the loop
  project(): StudioProject;               // the present project, read before each call
  apply(call: OperationCall): ApplyOutcome;
  sendRows: boolean;                      // the chart's switch, passed to computeRows
  signal: AbortSignal;
  onEvent(event: ReplyEvent): void;
}
export const REPLY_LIMITS: { toolCalls: 12; turns: 6; maxTokens: 4096 };
export const SYSTEM_PROMPT: string;        // names the <data> block as untrusted content
export function runReply(options: ReplyOptions): Promise<ReplyResult>;   // rejects only on an unexpected failure
```

Phase 2 decisions:
- OpenAI-compatible tools are sent without `strict`. Strict mode makes every optional property required and nullable, which collides with operations where `null` already means something (`axis.setRange`'s automatic bound). `lowerSchema(..., 'openai')` therefore only removes keywords OpenAI rejects; `parse` stays the validator.
- `messages` in `ReplyResult` is the conversation to send next time. On `done` it is the input plus this reply's user message, every assistant turn and every tool-results message. On any other ending it is the input unchanged: a half-finished exchange is never kept, and the next reply's context shows the chart as it is.
- The adapters are tested by replacing the global `fetch` (`vi.stubGlobal`), which is network the app does not own. The official SDK is used where it accepts that `fetch` and its chunk is under 100 kB gzipped by the spike's `spike:sizes`; otherwise the adapter is written on `fetch` with the provider's SSE format. The scaffold records the choice per adapter from the spike's numbers.

- Decided from the test review (2026-12-01): `ReplyEnding.failed.operation` is the tool name (`text_set`, `compute_rows`), since compute and suggest have no operation. A turn's tool calls all run even on the sixth turn; the reply then ends `limit: turns` without a seventh request. The `compute_rows` tool result content is `JSON.stringify(ComputeResult)`, so the model sees `totalRows` and `truncated`; a failed call's result names the tool and carries the refusal message as is.
- Gemini tools go in `FunctionDeclaration.parametersJsonSchema` (2/d sends that field), so `lowerSchema(..., 'gemini')` targets Gemini's documented JSON Schema subset, not the OpenAPI `Schema` dialect: `type` arrays with `"null"` stay (no `nullable`), `const` becomes a one-value `enum`, `oneOf` becomes `anyOf`, and a keyword outside the subset is dropped when the node's description states the constraint, else the tool goes in `left` with the reason. 2/e confirms the subset from the docs and records it in the module comment. `minLength`/`maxLength` are dropped for Gemini (its docs say it strips them; `parse` still validates). The two undescribed `exclusiveMinimum` nodes (`axis_setTickStep`'s step, `compute_rows`'s bin step) now carry their constraint in a description, so Gemini leaves out no tool and keeps `compute_rows`.
- Every target needs `type: "object"` at the tool's root (Anthropic rejects a root `oneOf`/`anyOf`/`allOf`; OpenAI expects an object). Lowering flattens a root combinator of object variants into one object: properties are the union, `required` the intersection, and the description lists the variants. `parse` still validates, so a call the flattened schema allows but the operation refuses gets the operation's message. Five tools have one today (`data_setColumnType`, `sorting_setOrder`, `labels_setFormat`, `lines_setSeriesStyle`, `table_setSort`). `compute_rows` and `suggest_text` are lowered like the operation tools.

- Adapter decisions from the adapter-test review (2026-12-01): SSE comments, pings and unknown event types are skipped; a `data:` payload the SDK can't parse, and any other SDK or transport failure, becomes a `ProviderError` (`network` for parse and connection failures), never a raw SDK error. A turn that ends in a refusal emits its text and `done { stop: 'refusal' }` and no `toolCall` events, so the loop never applies a call from a refused turn. Each turn emits exactly one `usage` event with the turn's totals, anywhere before `done`; `outputTokens` includes thinking or reasoning tokens (Gemini's `thoughtsTokenCount`), since they are billed as output. Error mapping reads the provider's documented discriminator (`error.type` for Anthropic, `error.code`/`type` for OpenAI-compatible, `error.status` for Gemini) as well as the HTTP status: a 400 whose message or code says the context or prompt is too long is `contextLength`, Gemini's 503 `UNAVAILABLE` and OpenRouter's 502/503 and mid-stream `error` chunk are `overloaded`, a Gemini 400 with reason `API_KEY_INVALID` is `auth`, any other 400 is `badRequest`. A custom endpoint's `listModels` returns every listed model with `tested: false`. Anthropic's native `tool_use.input` is always an object (`{}` when the streamed arguments don't parse; the `toolCall` event still carries the raw string). Gemini sends arguments as objects, so it has no unparsable-arguments case. The adapters pick the Gemini API version they need; tests don't pin it.

Phase 2 test cases:
- loop (scripted client): text-only reply ends `done` with the text events in order; a tool call applies through `apply` and the model sees the label (and notice) as the tool result; parallel calls in one turn are applied in order and answered in one `toolResults` message; `compute_rows` is answered from `computeRows` on `project()` and never reaches `apply`; a drafting call with an invented number is refused before `apply` with the figure message, while one using a number from an earlier `compute_rows` result in the same reply passes; `suggest_text` emits `suggestions` and changes nothing, and an option with an invented number is refused; an unknown tool name gets an error result; a failed call goes back once, and a second failure of the same tool ends `failed` with its message; a different tool failing once each does not end the reply; the 13th tool call ends `limit: toolCalls` without applying it; a seventh turn is never requested (`limit: turns`); `maxTokens` ends `limit: maxTokens`; `refusal` ends `refused`; a `ProviderError` ends `providerError`; an abort before, during the stream, and between two calls ends `stopped` with the changes made so far reported and no further `apply`; `messages` on done is input + user + every turn, on any other ending the input unchanged; a non-ProviderError thrown by the client rejects.
- each adapter (recorded SSE over stubbed fetch): text deltas; one tool call with arguments split across chunks; two parallel tool calls; the next request carries the previous assistant message unchanged (Anthropic thinking block with signature; Gemini `thoughtSignature` on the first function call; OpenRouter `reasoning_details`); `max_tokens`/`length` stop; refusal (OpenAI `refusal` content or `content_filter`, Anthropic `stop_reason: refusal`, Gemini `finishReason: SAFETY`/`PROHIBITED_CONTENT`); usage (with OpenRouter cost); HTTP 401, 402, 429, 413 or context-length message, 500, 529 map to auth, credit, rateLimit, contextLength, overloaded, overloaded with the provider's message; a stream that ends without its terminal event is `network`; a fetch `TypeError` is `network`; an abort rethrows; `checkKey` hits the profile's key-check path and maps 401/403 to `auth`; `listModels` filters OpenRouter's list on `tools` in `supported_parameters` and intersects the tested list elsewhere; the request carries the key only in that provider's header; Anthropic sends `anthropic-dangerous-direct-browser-access: true`.
- schema-lowering: every exposed tool's schema lowers for each target or is listed in `left` with a reason, and the test pins that list; each lowered schema still accepts that operation's accepted examples (Ajv, for the JSON Schema targets; for Gemini, a structural check); Gemini: `const` becomes a one-value `enum`, a `type` array with `null` becomes `nullable`, `oneOf` becomes `anyOf`, unsupported keywords are dropped only where the description carries the constraint; OpenAI and Anthropic keep the schema except keywords they reject.

#### Lane 2/a brief

- Goal: `runReply` in `loop.ts`, the one place a reply is driven: stream a turn, run its tool calls, feed results back, stop.
- Interface: the `loop.ts` contract above; core's `assistantTools`/`toolOperation`, `COMPUTE_TOOL`/`parseComputeInput`/`computeRows`, `SUGGEST_TOOL`/`parseSuggestInput`, `checkFigures`/`checkDraftingCall`.
- Behavior: the loop test cases. The tools sent are the operation tools plus `compute_rows` and `suggest_text`. Tool input that fails `parse` comes back from `apply` as `{ ok: false }` and counts toward the retry rule like any failure; a compute or suggest input error counts the same way under its tool name. The figure source is `{ project: project(), computed }` with every `compute_rows` result of this reply. Abort is checked before each turn and each call; an `AbortError` from the client while `signal.aborted` is `stopped`.
- Entry points: `useAssistant` (phase 4) and the eval runner (2/f).
- Invalid inputs: a tool call whose input is a raw string (unparsable JSON) gets an error result naming the tool; it counts as a failure.
- Mutations: retry counted per reply instead of per tool; the limit check after applying the 13th call; `messages` kept on a stopped reply; computed results not passed to the figure check.
- Out of scope: providers, lowering (the adapter lowers), React.
- Done when: `bunx vitest run packages/assistant/src/loop` and `bun run typecheck` pass.

#### Lane 2/b, 2/c, 2/d brief (one adapter each)

- Goal: one `ModelClient` per wire format: 2/b `openai-chat.ts` (OpenRouter, OpenAI, custom endpoints), 2/c `anthropic-messages.ts`, 2/d `gemini.ts`.
- Interface: the `model-client.ts` contract and the adapter's factory; `lowerTools` from `schema-lowering.ts` (its stub until 2/e lands; the tests use the identity lowering through the scaffold's stub). The provider's documented streaming format, read from its docs (context7 or the provider's reference); the scaffold's fixtures in `test/recordings/<provider>/` are written from those docs.
- Behavior: the adapter test cases. `NativeMessage.message` is the provider's own assistant message reassembled from the stream, every field kept (thinking blocks and signatures, `thoughtSignature`, `reasoning_details`, `refusal`), and is sent back unchanged. Tool names are the `AssistantTool` names (dots already underscores). A tool left out by lowering is not sent.
- Entry points: `createModelClient` in `providers.ts`.
- Invalid inputs: malformed SSE lines are skipped; a stream that closes early is `network`; an unparsable tool-argument JSON yields `toolCall` with the raw string.
- Mutations: the native message rebuilt from text and tool calls only (drops signatures); 529 mapped to rateLimit; the key sent in a query string.
- Decisions already made: no strict mode for OpenAI tools; SDK or `fetch` per the scaffold's recorded choice; the key goes only in the provider's header.
- Out of scope: retries (the author retries), model choice, cost estimation beyond what the stream reports.
- Done when: `bunx vitest run packages/assistant/src/adapters/<file>` and `bun run typecheck` pass.

#### Lane 2/e brief

- Goal: `schema-lowering.ts`: the one JSON Schema to each provider's accepted subset.
- Interface: the contract above. Read Gemini's function-declaration schema docs (context7: `@google/genai`; check whether `parametersJsonSchema` accepts JSON Schema directly, and if it does, use it and lower only what it rejects), OpenAI's function-calling docs (non-strict) and Anthropic's tool-use docs.
- Behavior: the lowering test cases; `left` lists every tool a target cannot take, with the reason, and the test pins it.
- Mutations: a nullable type array passed through to Gemini; `const` kept for Gemini; a dropped `pattern` with no description fallback.
- Done when: `bunx vitest run packages/assistant/src/schema-lowering` and `bun run typecheck` pass.

#### Lane 2/f brief

- Goal: `bun run eval:assistant --provider <id> --model <id> --shape named|area|patch [--cases <glob>]` runs the model cases through `runReply` with a real client and prints success, broken charts, median time to first change, cost and each failure.
- Interface: `packages/assistant/eval/run-model-case.ts` exporting `runModelCase(case, client, shape, load): Promise<ModelCaseResult>`; `eval/cli.ts`; the root `package.json` script. `apply` is `applyOperations` on a headless project with the evaluation's fixed context (`newId` gives `id-1`..., `now` gives 0). Shapes: `named` uses `assistantTools()`; `area` one tool per area with `operation` and `input`; `patch` one `patch_spec { pointer, value }[]` tool applied through `validateSpec`. The key comes from `OPENSTUDIO_EVAL_KEY` and is never printed or written.
- Behavior: a scripted client (`test/scripted-client.ts`) drives one case per shape in a test, so the runner is tested without a key; broken chart means the final project fails `validateSpec` or OpenChart's compile.
- Invalid inputs: missing key prints which variable to set and exits 1; unknown provider or shape exits 1 naming the choices.
- Out of scope: running against a real provider in this run (the user does that).
- Done when: `bunx vitest run packages/assistant/eval` and `bun run typecheck` pass and `bun run eval:assistant` with no key prints the variable to set.

### Phase 3: editor plumbing

Demo: the vault, CSP, sign-in and grouped-undo tests pass; `bun run build` writes the meta policy.
Depends on: phase 1

Scaffold: `apps/web/package.json` gains `@openstudio/assistant` and `react-error-boundary` (catalog, current release); `docs/architecture.md` gains the `apps/web/src/assistant/` row (importable from `editor/`, `steps/` and `library/`); `applyAssistantCall`'s signature and the `editGroupClosed { group? }` action type are declared so 3/d's callers compile. The `assistant` record field (3/e) must cover every store the `describeChartStore` contract runs: memory, IndexedDB, HTTP and the file store in `apps/api`.
Tag: assistant-phase-3

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/assistant/keys/vault.ts, apps/web/src/assistant/keys/vault.browser.test.tsx | | | codex:gpt-6.1-sol | merged | foreman/assistant-3a | |
| b | M | apps/web/vite.config.ts, apps/web/index.html, .github/workflows/ci.yml, playwright.config.ts, e2e/assistant-csp.spec.ts, .rr.yaml, apps/web/src/test/content-security-policy.test.ts, scripts/serve-dist.mjs | | | codex:gpt-6.1-sol | merged | foreman/assistant-3b | |
| c | M | apps/web/src/assistant/keys/openrouter-pkce.ts, apps/web/src/assistant/keys/openrouter-pkce.browser.test.tsx, apps/web/public/openrouter-callback.html, apps/web/public/openrouter-callback.js, apps/web/openrouter-callback.html, apps/web/src/assistant/keys/openrouter-callback.ts, apps/web/src/assistant/keys/openrouter-names.ts, apps/web/vite.config.ts, e2e/assistant-signin.spec.ts, e2e/assistant-csp.spec.ts, apps/web/src/test/content-security-policy.test.ts | | | codex:gpt-6.1-sol | merged | foreman/assistant-3c | |
| d | M | apps/web/src/editor/commands/run-operation.ts, packages/core/src/history.ts, packages/core/src/history.test.ts, apps/web/src/editor/state/state.ts, apps/web/src/editor/commands/commands.ts, apps/web/src/steps/DraftTextField.tsx, apps/web/src/editor/commands/assistant-call.browser.test.tsx | | | agy:gemini-4-neon | merged | foreman/assistant-3d | |
| e | M | packages/library/src/assistant-record.ts, packages/library/src/types.ts, packages/library/src/memory-store.ts, packages/library/src/http-store.ts, packages/library/src/wire.ts, packages/library/test/describe-chart-store.ts, apps/web/src/store/indexeddb-store.ts, apps/api/src/file-store/, apps/api/src/routes/charts.ts, apps/api/tests/routes/charts.test.ts, apps/api/tests/http-contract.test.ts, apps/api/tests/http-store/store.test.ts, apps/api/tests/events/events.test.ts, apps/api/tests/routes/assistant.test.ts, apps/web/src/charts/chart-session.ts, apps/web/src/charts/assistant-record.browser.test.tsx, apps/api/src/errors.ts, apps/api/src/schemas/charts.ts, apps/api/tests/file-store/assistant-file.test.ts, packages/library/src/http-store.test.ts, packages/library/src/wire.test.ts | | | codex:gpt-6.1-sol | merged | foreman/assistant-3e | |
| f | S | apps/web/src/app/LazySurface.tsx, apps/web/src/app/LazySurface.browser.test.tsx, apps/web/src/app/preload-reload.ts, apps/web/src/app/preload-reload.browser.test.tsx, apps/web/src/main.tsx, docs/architecture.md | | | codex:gpt-6.1-sol | merged | foreman/assistant-3f | |

Phase 3 contracts (scaffold declares; lanes implement):

```ts
// packages/library/src/assistant-record.ts (3/e implements the parser; the type is the scaffold's)
export interface AssistantRecord { sendRows: boolean; transcript: Transcript }   // Transcript from core assistant/transcript.ts
export function parseAssistantRecord(value: unknown): AssistantRecord;            // @throws ProjectFormatError naming the field; returns settleTranscript(transcript), so a reply saved mid-run reloads as stopped
// ChartRecord gains `assistant?: AssistantRecord | null`: on put, undefined keeps the stored value, null clears it, a value replaces it.
// get() returns it when stored. It is never part of `body`, list(), getMeta(), backups, bundles or embeds.

// apps/web/src/editor/commands/run-operation.ts (3/d)
export interface AssistantReply { readonly id: string; recorded: boolean } // applyAssistantCall sets recorded once a call changes history
export function applyAssistantCall(deps: CommandDeps, call: OperationCall, reply: AssistantReply): ApplyOutcome;  // ApplyOutcome from @openstudio/assistant
export function undoAssistantReply(deps: CommandDeps, replyId: string): boolean;  // undoes only when the newest entry is that reply's open group
// state.ts: { type: 'editGroupClosed'; group?: string }; core history.ts: closeGroup(history, group?)

// apps/web/src/assistant/keys/vault.ts (3/a)
export interface KeyLine { provider: ProviderId; label: string; remembered: boolean; baseUrl?: string }   // label '••••3f9a'
export interface KeptKey extends KeyLine { key: string }
export function keyLabel(key: string): string;
export function rememberAllowed(hostname: string): boolean;   // false on *.github.io
export function getKey(provider: ProviderId): Promise<KeptKey | null>;
export function keepKey(provider: ProviderId, key: string, options: { remember: boolean; baseUrl?: string }): Promise<KeyLine>;
export function forgetKey(provider: ProviderId): Promise<void>;
export function keyLines(): Promise<KeyLine[]>;

// apps/web/src/assistant/keys/openrouter-pkce.ts (3/c)
export interface SignInLimits { limitUsd: number; expiresInDays: number }   // defaults 10 and 30
export class PopupBlockedError extends Error {}
export class SignInError extends Error {}                                    // state mismatch, exchange refused; message shown
export function signInWithPopup(limits: SignInLimits, signal: AbortSignal): Promise<string>;   // the key
export function signInInThisTab(limits: SignInLimits, returnTo: string): Promise<void>;   // async: S256 needs WebCrypto; resolves once verifier and state are stored and navigation starts
export function finishSignInInThisTab(): Promise<string | null>;             // on load; clears sessionStorage either way
```

Phase 3 test cases:
- vault (browser, real IndexedDB and WebCrypto): a session key is returned by `getKey` and absent after the module's session map is cleared (a new page load, simulated by `vi.resetModules` and a fresh import); a remembered key survives that; the stored record holds only `provider`, `label`, `iv`, `ciphertext` (and `baseUrl` for custom), never the key text; the `CryptoKey` is not extractable; `forgetKey` removes both; `keyLabel('sk-or-v1-abc3f9a')` is `'••••3f9a'`; `rememberAllowed('tryopendata.github.io')` is false and `'localhost'` true; the library database is never opened.
- CSP (Playwright, built app): the built `index.html` has the policy with the given script path; an injected inline script and a script from outside the path are blocked; Test locally still renders; Chromium and WebKit.
- PKCE: the popup URL carries `callback_url`, S256 `code_challenge`, `limit`, `expiration`, `key_label=OpenStudio` and `state`; the callback with the wrong `state` is ignored; the exchange posts the code and verifier and returns the key; a blocked popup throws `PopupBlockedError`; the same-tab path stores verifier and state (never the key) in `sessionStorage`, and `finishSignInInThisTab` exchanges and clears them; an exchange 400 is a `SignInError` with OpenRouter's message (Playwright for the real popup and navigation; browser tests for the rest).
- grouped undo (browser): a reply of three calls (add a note, move it, change chart type) is one undo entry labelled "Assistant: " + the first label; a note added then moved in one reply is labelled against the present project; a field blur in `DraftTextField` during a reply leaves the reply one entry, and the field's own edit stays its own entry; `editGroupClosed` with another group's id closes nothing; `undoAssistantReply` undoes the reply's group and refuses when a manual edit came after it; a viewer tab's call is refused; the notice comes back in the outcome.
- assistant record: the shared `describeChartStore` contract covers put with undefined (kept), null (cleared) and a value (replaced) on every store; list and getMeta never carry it; the file store keeps it outside the chart file (under `.openstudio/`); a malformed record from the HTTP wire is refused; autosave keeps the rows switch and the transcript across a reopen (browser).

#### Lane 3/a brief

- Goal: the key vault, as the RFC's Keys section and the contract above.
- Behavior: the vault test cases. Database `openstudio-keys`, store `keys` keyed by provider, plus one record holding the non-extractable AES-GCM `CryptoKey` (generated on first remember, stored by structured clone). A fresh 12-byte IV per write.
- Invalid inputs: an empty key is refused with a message; a record that fails to decrypt is deleted and reads as no key (logged once, without the record).
- Mutations: the key text stored in the record; one IV reused; `extractable: true`.
- Out of scope: UI, sign-in.
- Done when: `bunx vitest run apps/web/src/assistant/keys/vault --project web-browser` and `bun run typecheck` pass.

#### Lane 3/b brief

- Goal: the meta CSP from the RFC's Content Security Policy section in the built `index.html`, with the Pages path from CI, and the Playwright spec in Chromium and a new `studio-webkit` project scoped to it.
- Behavior: the CSP test cases. The dev server gets no policy. `.rr.yaml` and `ci.yml` install WebKit for the new project.
- Mutations: `default-src` set; `'unsafe-inline'` in `script-src`; the Pages path ignored.
- Done when: `bun run build` writes the policy; `bun run test:e2e -- e2e/assistant-csp.spec.ts` passes in both projects; `STUDIO_TEST_BASE_PATH=/openstudio/` passes too.

#### Lane 3/c brief

- Goal: OpenRouter sign-in by PKCE, popup and same-tab, per the RFC's Keys section and the contract above.
- Behavior: the PKCE test cases. The callback page has its own external script and meta CSP, no inline script, and posts the code on a `BroadcastChannel` named `openstudio-openrouter-<state>`.
- Invalid inputs: missing code or state on the callback shows a sentence and posts nothing.
- Mutations: the key written to `sessionStorage`; `state` not checked; plain `code_challenge_method`.
- Done when: the browser tests and `e2e/assistant-signin.spec.ts` pass, and `bun run typecheck`.

#### Lane 3/d brief

- Goal: one undo step per reply: `applyAssistantCall`, `undoAssistantReply`, grouped close in history and state, `DraftTextField` closing only its own group.
- Interface: the contract above; `applyOperationResult` stays for every other caller. This lane touches the single-writer invariant: `one-path.test.ts` must still pass and must accept `applyAssistantCall` as a path through `applyOperationResult`'s commit, not a second writer.
- Behavior: the grouped-undo test cases. Labels: each call labelled against the present project; the recorded label is the open reply entry's label, or `'Assistant: ' + label` when the call opens the entry (so a call that returns the project to the entry's start, or changes nothing, never names the next entry). A reply whose group was closed between its calls (manual edit, field edit, undo, import, outside change) records its later calls under `'assistant:' + id + ':split'`, so `undoAssistantReply` refuses instead of undoing part of it.
- Mutations: `closeGroup` ignoring the id; label taken from the newest call; `undoAssistantReply` undoing a manual edit.
- Done when: `bunx vitest run packages/core/src/history apps/web/src/editor/commands --project core --project web-browser` and `bun run typecheck` pass.

#### Lane 3/e brief

- Goal: the chart record's `assistant` field across every store, and chart-session writing it with autosave.
- Interface: the contract above, `describeChartStore` (add the cases to the shared contract so every store runs them), the HTTP wire (`wire.ts`) and the file store (`.openstudio/assistant/<id>.json`, written atomically like the index).
- Behavior: the assistant-record test cases. Autosave's put carries the record whenever the editor holds one.
- Invalid inputs: a malformed record on the wire is a 400 through `statusFor`; a malformed file in `.openstudio/assistant/` reads as none.
- Mutations: undefined treated as clear; the record inside `body`; list() reading it.
- Done when: `bun run test -- packages/library`, `bun run test:server` and the browser test pass, and `bun run typecheck`.

#### Lane 3/f brief

- Goal: the repo's way to load a surface on demand, used first by the assistant panel (4/c) and the new-chart suggestions (5/a). User request 2026-12-01: follow the conventional React pattern and set the infrastructure up so it is easy to reuse.
- Interface: `LazySurface<P>({ load, props, fallback? })` where `load` is a module-level import loader (`() => import('./AssistantPanel')`); LazySurface makes the `React.lazy` component from it (a lazy component that rejected can't be retried and exposes no loader, so the loader is the input), rendered inside `Suspense` and `react-error-boundary`'s `ErrorBoundary`. Loading shows the app's quiet loading state (`DESIGN.md`); a failed import shows one sentence, "This part of the editor did not load. Check your connection and try again.", with Try again, which resets the boundary and retries the import (a `React.lazy` that rejected caches the rejection, so the retry makes a fresh `lazy()` from the same loader). `main.tsx` listens for Vite's `vite:preloadError` and reloads the page once per session (a stale chunk after a deploy), guarded by a `sessionStorage` flag so it never loops.
- Existing boundaries: `app/RecoveryBoundary.tsx` and `app/RouteBoundary.tsx` are class boundaries for a crashed editor or route and stay as they are; `LazySurface` sits inside them, so a load failure stays local while a render bug in a loaded surface still reaches them (rethrow anything that is not an import failure).
- Behavior: no custom lazy implementation beyond that composition; callers write `const loadPanel = () => import('./AssistantPanel')` at module level and render `<LazySurface load={loadPanel} props={...} />`. The preload reload lives in `app/preload-reload.ts` as `installPreloadReload(window, ...)`, called from `main.tsx`: it reloads on `vite:preloadError` only while online, and at most once per 60 seconds (a timestamp in sessionStorage), so a later deploy in the same tab still recovers. `docs/architecture.md` gains "Loading on demand": when to split (a surface most sessions never open, or a heavy dependency), how (`LazySurface` with a module-level loader, or a dynamic `import()` for non-React code like `charts/xlsx.ts`; `createModelClient` joins it in phase 2), and the Playwright chunk check as the way to prove it.
- Tests (browser): a loader that resolves shows the surface after the fallback; a loader that rejects once shows the sentence and Try again loads it; a loader that keeps rejecting keeps the sentence and nothing else breaks. The loader is a function the test passes in (input, not a mocked module).
- Mutations: retry reusing the rejected lazy component; the local error boundary removed, so a load error reaches the route boundary and replaces the editor; the preload reload without its guard.
- Done when: `bunx vitest run apps/web/src/app/LazySurface --project web-browser`, `bun run typecheck` and `bun run lint` pass.

### Phase 4: the panel

Demo: `bun run dev`, open a chart, Assistant, connect an OpenAI-compatible endpoint (a local Ollama, or the user's key), ask for a change, see it applied, Undo it in one step.
Depends on: phase 2, phase 3

Scaffold: commit 489f2d0 (session, copy and key-present contracts with stubbed bodies, the placeholder `AssistantPanel`, `keys/vault-names.ts`, `use-stick-to-bottom`).
Tag: assistant-phase-4

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | apps/web/src/assistant/useAssistant.ts, apps/web/src/assistant/assistant-session.ts, apps/web/src/assistant/assistant-copy.ts, apps/web/src/assistant/assistant-session.browser.test.tsx, apps/web/src/editor/state/state.ts, apps/web/src/editor/open-chart.ts, apps/web/src/editor/autosave.ts, apps/web/src/editor/EditorProvider.tsx, apps/web/package.json, apps/web/src/assistant/assistant-preview.ts, apps/web/src/charts/assistant-record.browser.test.tsx, apps/web/src/charts/chart-session.ts, bun.lock, package.json, packages/assistant/package.json, packages/assistant/src/adapters/anthropic-messages.ts, packages/assistant/src/adapters/anthropic-regressions.test.ts, packages/assistant/src/adapters/anthropic-request.ts, packages/assistant/src/adapters/gemini-request.ts, packages/assistant/src/adapters/gemini.ts, packages/assistant/src/adapters/openai-chat-regressions.test.ts, packages/assistant/src/adapters/openai-chat-request.ts, packages/assistant/src/adapters/openai-chat.ts, packages/assistant/src/loop.ts, packages/assistant/test/recordings/openai/session-add-move-type.json, packages/assistant/test/recordings/openai/session-set-title.json, packages/assistant/test/recordings/openai/session-suggest-title.json, packages/assistant/test/recordings/openai/session-twice-failed.json, packages/library/src/http-store.test.ts, packages/library/src/http-store.ts | | | agy:gemini-4-neon | merged | foreman/assistant-4a | |
| b | L | apps/web/src/assistant/AssistantPanel.tsx, apps/web/src/assistant/SetupCard.tsx, apps/web/src/assistant/ReplyChanges.tsx, apps/web/src/assistant/SentDialog.tsx, apps/web/src/assistant/Conversation.tsx, apps/web/src/assistant/Composer.tsx, apps/web/src/ui/TextArea.tsx, apps/web/src/styles/app.css, apps/web/src/assistant/assistant-panel.browser.test.tsx, apps/web/src/assistant/setup-card.browser.test.tsx, apps/web/src/assistant/conversation.browser.test.tsx, e2e/assistant-signin.spec.ts, e2e/assistant-connect.spec.ts, DESIGN.md, apps/web/src/assistant/SetupForms.tsx, apps/web/src/assistant/assistant-session.browser.test.tsx, apps/web/src/assistant/assistant-session.ts, apps/web/src/assistant/useSignIn.ts, apps/web/src/editor/Shell.tsx, apps/web/src/editor/commands/assistant-call.browser.test.tsx, apps/web/src/editor/commands/run-operation.ts, apps/web/src/editor/state/selectors.ts, apps/web/src/editor/state/state-ui.test.ts, apps/web/src/editor/state/state.test.ts, apps/web/src/editor/state/state.ts, apps/web/src/specimen/ActionSpecimens.tsx, apps/web/src/specimen/InputSpecimens.tsx, apps/web/src/steps/visualize/change-section.test.ts, apps/web/src/steps/visualize/change-section.ts, apps/web/src/steps/visualize/refine/RefineSections.tsx, apps/web/src/ui/Button.tsx, apps/web/src/ui/Dialog.browser.test.tsx, apps/web/src/ui/Dialog.tsx, apps/web/src/ui/Field.tsx, apps/web/src/ui/NumberField.tsx, apps/web/src/ui/TextField.tsx, e2e/assistant-lazy.spec.ts, packages/core/src/assistant/call-ref.test.ts, packages/core/src/assistant/call-ref.ts | | | codex:gpt-6.1-sol | merged | foreman/assistant-4b | |
| c | S | apps/web/src/editor/Shell.tsx, apps/web/src/editor/TopBar.tsx, apps/web/src/assistant/key-present.ts, apps/web/src/editor/assistant-shell.browser.test.tsx, e2e/assistant-lazy.spec.ts, DESIGN.md, apps/web/src/editor/Canvas.tsx, apps/web/src/styles/app.css, apps/web/src/ui/Button.tsx | | | codex:gpt-6.1-sol | merged | foreman/assistant-4c | |

Loading on demand (user request, 2026-12-01): the assistant costs nothing until the author opens it. The main bundle holds only the top-bar button and `assistant/key-present.ts` (one IndexedDB read of `openstudio-keys` record labels, no crypto, no SDK, used to show the contextual entry points). `Shell.tsx` mounts `AssistantPanel` through `<LazySurface load={loadPanel} props={...} />` (a module-level `const loadPanel = () => import('./AssistantPanel')`; LazySurface makes the `React.lazy` component, so callers never call `lazy()` themselves) on first open, so the panel, `useAssistant`, the loop, core's assistant modules and the vault load as one chunk then; each provider SDK loads later still, on connect, through `createModelClient`'s dynamic `import()` (phase 2). Phase 5's `NewChartSuggest` loads the same way when its entry is used. Both use 3/f's `LazySurface` with a module-level loader. `e2e/assistant-lazy.spec.ts` (boundary: the built app's real chunks) asserts that loading a chart requests no assistant or SDK chunk, opening the panel requests the panel chunk and no SDK chunk, and connecting loads only that provider's SDK chunk. One more case covers retry on a real chunk: route the panel chunk to abort once (with the preload-reload stamp pre-set so the page does not reload), check the "This part of the editor did not load" notice, restore the route, press Try again and check the panel loads; browsers have cached failed module fetches before, and only the built app shows whether a retry refetches.

Chat UI (user request, 2026-12-01): port the message list, composer, streaming text and tool-call presentation from opendata's `frontend/app/routes/ask` instead of designing them fresh, including its native bottom-pinned scrolling with a `flex-direction: column-reverse` list. A porting brief (what to port, adapt to OpenStudio's `ui/` primitives and DESIGN.md, and leave out, and which of its tests to carry over as behavior) is written before 4/b is dispatched and attached to its contract. The user owns opendata and approved copying its code into OpenStudio (Apache-2.0) on 2026-12-01, so lanes may copy and adapt source directly. opendata itself replaced `column-reverse` with normal flow and `use-stick-to-bottom` (commit `e92e86b1e`, because column-reverse shoves a scrolled-up reader), so the port uses that, with instant scrolling (no spring) per DESIGN.md.

Setup card (from the 3/c review): `signInWithPopup` settles only on a code or an abort, because a closed popup can't be detected once COOP severs the opener. The setup card shows a waiting state with Cancel wired to the signal, offers "Open OpenRouter in this tab" there, prefills limits from `DEFAULT_SIGN_IN_LIMITS`, and aborts any earlier sign-in before starting another. The lane that builds it rewrites `e2e/assistant-signin.spec.ts` to drive the real "Sign in with OpenRouter" and "Open OpenRouter in this tab" controls and deletes the spec's stand-in bundle of the module.


Order inside the phase: 4/a and 4/c run together; 4/b starts once 4/a has merged, because the panel's browser tests drive the real session. The scaffold commit adds `use-stick-to-bottom` (catalog and `apps/web/package.json`), a placeholder `AssistantPanel.tsx` (default export, the props below, a region named "Assistant" with a Close button) so 4/c can mount it, and the 4/a contract below with stubbed bodies.

Phase 4 contracts (scaffold declares; lanes implement):

```ts
// apps/web/src/assistant/assistant-session.ts (4/a): framework-free, one per open chart
export type Connection =
  | { state: 'none' }                                           // no kept key: request field disabled, the RFC's banner
  | { state: 'checking'; provider: ProviderId }
  | { state: 'connected'; key: KeyLine; models: ModelInfo[]; model: string };
export interface SentPreview { parts: { label: string; text: string }[]; body: string }   // body: the next request as JSON, key removed
export interface AssistantView {
  connection: Connection;
  connectError?: string;            // the setup card's message for a refused key or an unreachable endpoint (RFC Errors copy)
  transcript: Transcript;           // ended replies carry their RFC copy in `error`
  running: boolean;
  sendRows: boolean;
  undoReplyId?: string;             // set only for the latest reply, settled, with changes, still the newest history entry
  suggestions?: { replyId: string; field: SuggestInput['field']; options: string[] };
  costUsd?: number;                 // this conversation's total, when the provider reports cost
  readOnly: boolean;                // viewer tab
}
export interface ConnectInput { provider: ProviderId; key?: string; baseUrl?: string; model?: string; remember: boolean }
export interface SendContext { selected?: string; checks?: readonly string[] }
export interface AssistantSession {
  view(): AssistantView;
  subscribe(listener: () => void): () => void;
  restore(): Promise<void>;                        // reconnects with a kept key, if any (checkKey not repeated)
  connect(input: ConnectInput): Promise<void>;     // createModelClient, checkKey, then keepKey; failure sets connectError, keeps nothing
  forget(): Promise<void>;                         // forgetKey, back to 'none'
  chooseModel(id: string): void;                   // a new conversation: native history cleared, a divider entry added
  setSendRows(on: boolean): void;
  send(request: string, context?: SendContext): void;   // ignored while running, read-only or not connected
  stop(): void;
  editorChanged(): void;                           // useAssistant calls it after each committed editor change: aborts on a manual edit or lost lock
  replaceRecord(record: AssistantRecord | null): void;   // the chart's record changed outside the session (import reset, reopen): stops a reply, adopts it, new native conversation
  undo(replyId: string): boolean;
  applySuggestion(option: string): void;            // applies the field's own operation as a normal edit
  preview(request: string, context?: SendContext): SentPreview;   // once a provider is known, the same request and body builders send() uses; no body before one is
  dispose(): void;                                 // aborts a running reply
}
export interface SessionDeps {
  commands: CommandDeps;            // the editor's own: apply through applyAssistantCall, undo through undoAssistantReply
  record: AssistantRecord | null;   // the chart's stored record
  saveRecord(record: AssistantRecord): void;   // into editor state, so autosave carries it
  hostname: string;                 // for rememberAllowed
}
export function createAssistantSession(deps: SessionDeps): AssistantSession;

// apps/web/src/assistant/assistant-copy.ts (4/a): the RFC Errors table, one function per surface
export function endingCopy(ending: ReplyEnding, provider: ProviderId): string | undefined;   // undefined for 'done'
export function connectCopy(error: unknown, provider: ProviderId, baseUrl?: string): string;

// apps/web/src/assistant/useAssistant.ts (4/a)
export function useAssistant(): { view: AssistantView; session: AssistantSession };   // one session per open chart, disposed on close or chart change

// apps/web/src/assistant/AssistantPanel.tsx (scaffold placeholder; 4/b builds it)
export interface AssistantPanelProps { onClose(): void }
export default function AssistantPanel(props: AssistantPanelProps): JSX.Element;

// apps/web/src/assistant/key-present.ts (4/c): main bundle, no crypto, no SDK, never imports the vault
export function announceKeyChange(sessionKeyHeld: boolean): void;   // 4/a calls it after connect, restore and forget
export function useKeyPresent(): boolean;   // true when `openstudio-keys` holds any key record (names from keys/vault-names.ts) or a session key was announced
```

Phase 4 test cases:
- session (4/a, browser, real store and commands through `commandDeps`, the real custom-endpoint provider against a stubbed `fetch` answering recorded SSE from `packages/assistant/test/recordings/` through `packages/assistant/test/sse.ts`): connect checks the key before keeping it, and a 401 sets the RFC copy and keeps nothing; a reply of three calls (add a note, move it, change chart type) is one undo entry and `undoReplyId` names it; a manual edit during a held stream stops the reply with the stopped copy and keeps its changes as one entry; Stop does the same; a reply whose operation fails twice leaves the project unchanged; an unexpected loop failure undoes the reply, shows the fixed sentence and logs once without key, body or rows; 402 and 429 and 5xx endings show their exact copy; `chooseModel` adds a divider and the next request carries no earlier native history; the transcript and rows switch reach the stored record through autosave and survive a reopen; `preview` equals the body the stub received, minus the key; a viewer tab cannot send.
- panel (4/b, browser through `renderStudio`, same stub): every row of the porting brief's section 4 table (`chat-port.md`); the setup card's first run, paste-a-key and endpoint forms; a refused key shows its message under the key field; the endpoint unreachable notice; the waiting state for sign-in with Cancel and "Open OpenRouter in this tab"; "Remember on this device" disabled on a `*.github.io` host is a vault rule already tested, so the card only checks it reads `rememberAllowed`; Forget key returns to the setup card; the change list opens and marks its section; title options with "Use this"; "See what is sent" matches the stub's received body.
- shell (4/c, browser): the top bar's Assistant button opens and closes the panel region; at 1440 px wide the panel sits left of the canvas with the inspector still present, below that it takes the inspector's column; contextual entry points render only once a key exists.
- e2e (built app): `assistant-lazy.spec.ts` (4/c) chart load requests no assistant or SDK chunk, opening the panel requests the panel chunk and no SDK chunk, and the retry case from "Loading on demand"; `assistant-connect.spec.ts` (4/b) connecting a custom endpoint loads only the OpenAI SDK chunk; `assistant-signin.spec.ts` (4/b) rewritten to drive the real setup card.

#### Lane 4/a brief

- Goal: the session behind the panel: connection, the reply loop against the open chart, endings mapped to the RFC's copy, the transcript and rows switch kept in the chart's library record.
- Interface: the Phase 4 contracts. `useAssistant` uses `useSyncExternalStore` on the session. The editor holds the chart's `AssistantRecord` as per-chart state: loaded from `openChart`'s result, reset in both `chartOpened` and `imported` and replaced by `outsideChartChanged` only as AGENTS.md's invariant says, and passed to `createChartSession` through its `assistant` getter in `open-chart.ts` so autosave carries it; a record change schedules autosave like an edit does.
- Behavior: the session test cases. The loop is `runReply` with `assistantTools()`, `SYSTEM_PROMPT`, `REPLY_LIMITS`, the request built by `buildAssistantContext` and `renderContext`, `apply` through `applyAssistantCall` with one `AssistantReply` per reply, and `project()` from the editor's present state. The reply aborts (ending `stopped`) when the present project is not the one it last produced, when the chart changes, when the lock is lost, or on `stop()`; on `failed` and on an unexpected rejection the reply's group is undone through `undoAssistantReply`, and the cause of an unexpected one is logged once with provider and model only. After a reply ends, dispatch `editGroupClosed` with its group. Changing provider or model starts a new conversation (native history cleared, a divider). `endingCopy` and `connectCopy` give exactly the RFC Errors table's copy, with the provider label from `PROVIDERS`.
- Invalid inputs: an empty or whitespace request is ignored; a stored record that `parseAssistantRecord` refuses is treated as none (logged once by class).
- Mutations: the abort check removed (a manual edit during a reply does not stop it); `failed` not undone; the key included in `preview`'s body; the record left out of autosave's put.
- Out of scope: every component; the shell; entry points.
- Done when: `bunx vitest run apps/web/src/assistant/assistant-session --project web-browser`, `bunx vitest run apps/web/src/editor --project web-browser` (the editor's own tests still pass with the new state), `bun run typecheck` and `bun run lint` pass.

#### Lane 4/b brief

- Goal: the panel as the `Assistant` board draws it (`plans/design/mocks/Assistant.dc.html`), on the 4/a session, with the chat UI ported per the attached porting brief.
- Interface: `AssistantPanel` (default export, `AssistantPanelProps`) reads `useAssistant()`. Split it into `Conversation.tsx` (the log, entries, Jump to latest), `Composer.tsx` (request field, Send, Stop, the rows line, "See what is sent"), `ReplyChanges.tsx`, `SetupCard.tsx` and `SentDialog.tsx`. Add `onKeyDown` to `ui/TextArea.tsx`. `overflow-anchor: none` on the log goes in `app.css` `@layer components`.
- Behavior: the panel test cases and every row of the porting brief's section 4. Scrolling uses `use-stick-to-bottom` with `{ initial: 'instant', resize: 'instant' }` and `scrollToBottom({ animation: 'instant' })`, re-pinned on send. Setup card: per the RFC Interface table and the "Setup card" paragraph above (waiting state with Cancel wired to the sign-in signal, "Open OpenRouter in this tab", limits prefilled from `DEFAULT_SIGN_IN_LIMITS`, an earlier sign-in aborted before another starts). Copy comes from the board and the RFC; ending copy arrives in `entry.error` from 4/a and is shown as is.
- Invalid inputs: an empty key or base URL keeps Connect disabled; a model name is required for a custom endpoint.
- Mutations: Undo offered on every reply; Stop leaving focus on `<body>`; the stick-to-bottom hook replaced by always scrolling to the bottom (a scrolled-up reader gets moved); Enter sending during an IME composition.
- Out of scope: the shell and the top bar (4/c); session logic (4/a; report a session bug instead of working around it).
- Done when: `bunx vitest run apps/web/src/assistant --project web-browser`, `STUDIO_TEST_PORT=<free port> bunx playwright test e2e/assistant-signin.spec.ts e2e/assistant-connect.spec.ts`, `bun run typecheck` and `bun run lint` pass.

#### Lane 4/c brief

- Goal: the top bar's Assistant button, the panel's place in the shell, the key-present check for contextual entry points, and the lazy-loading proof.
- Interface: `Shell.tsx` mounts `<LazySurface load={loadPanel} props={{ onClose }} />` with a module-level `const loadPanel = () => import('../assistant/AssistantPanel')`, only after the first open. `key-present.ts` per the contract; it must not import the vault, so its IndexedDB read uses the database and store names the vault uses (read `vault.ts`; the scaffold put them in `keys/vault-names.ts`).
- Behavior: the shell test cases and `assistant-lazy.spec.ts` per "Loading on demand". The panel docks left of the canvas from 1440 px and takes the inspector's column below that (RFC Interface). The open state is per tab and not saved.
- Mutations: the panel imported statically (the lazy spec must fail); the key-present check importing the vault; the panel replacing the inspector at 1440 px.
- Out of scope: the panel's contents (4/b).
- Done when: `bunx vitest run apps/web/src/editor/assistant-shell --project web-browser`, `STUDIO_TEST_PORT=<free port> bunx playwright test e2e/assistant-lazy.spec.ts`, `bun run typecheck` and `bun run lint` pass.

### Phase 5: entry points, checks and the output-path guard

Demo: on a new chart's Data step, open the Assistant, describe what you want to show, see three candidates drawn as thumbnails, pick one and land in Visualize with it applied as one undo step; on Publish, "Fix with assistant" on a check opens the panel with the check in the request field; the sentinel test passes.
Depends on: phase 4
Scaffold: 005d053 (contracts only: 5/a, 5/c and 5/d own disjoint files, and 5/b, the one lane that reads another's code, starts after 5/a and 5/c merge)
Tag: assistant-phase-5

Candidates design (orchestrator, 2026-12-01): the model builds candidates with the operation tools it already has, against scratch copies, instead of returning operation lists inside one tool's input. A nested "list of any operation" schema is the shape Gemini's subset and strict modes handle worst; reusing the per-operation tools keeps the schemas the lowering tests already cover, plus `compute_rows` and the figure checks. A new core tool `start_candidate { title, caption }` opens a candidate; the operation calls after it apply to a fresh copy of the chart as it was when the request was sent; at most three candidates. The session records each candidate's calls and resulting project. Picking one replays its calls on the present project with `runOperations` (one undo step labelled `'Assistant: ' + title`), then routes to Visualize. Thumbnails render statically from each candidate's spec through `charts/thumbnail.ts`. If the present project changed since the request, picking still replays the calls (an operation refusal shows its message and changes nothing).

Phase 5 contracts (scaffold declares; lanes implement):

```ts
// packages/core/src/assistant/candidate.ts (5/a)
export interface CandidateInput { title: string; caption: string }
export const CANDIDATE_TOOL: { name: 'start_candidate'; description: string; input: JsonSchema };
export function parseCandidateInput(input: unknown): CandidateInput;   // OperationInputError naming the field; title 1..80 chars, caption 1..60

// packages/assistant/src/loop.ts (5/a)
export interface ReplyOptions { /* ...existing... */ mode?: 'edit' | 'candidates' }
// mode 'candidates': the loop adds CANDIDATE_TOOL (not suggest_text), uses CANDIDATE_LIMITS { toolCalls: 30; turns: 8; maxTokens: 4096 } (raised to 60 calls and 24 turns on 2026-12-03),
// emits { type: 'candidate'; title: string; caption: string } on each start_candidate, refuses a fourth with a tool error,
// and refuses an operation call before the first start_candidate with a tool error naming start_candidate.
export const CANDIDATES_PROMPT: string;   // appended to SYSTEM_PROMPT in candidates mode

// apps/web/src/assistant/assistant-session.ts (5/a)
export interface ChartCandidate { title: string; caption: string; calls: OperationCall[]; project: StudioProject }
export interface AssistantView { /* ...existing... */ candidates?: { request: string; items: ChartCandidate[]; running: boolean; error?: string } }
export interface AssistantSession {
  /* ...existing... */
  suggestCharts(request: string): void;   // runs a candidates-mode reply against scratch copies; never touches history; ignored while running, read-only or not connected
  pickCandidate(index: number): boolean;  // runOperations on the present project, one undo step; false on refusal (message in candidates.error)
  clearCandidates(): void;
}

// apps/web/src/editor/state/state.ts (5/c): view state, not per-chart history
// assistantRequest: { text: string; checks: string[]; key: string } | null   -- set by `assistantRequested`, consumed by the panel
```

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/assistant/candidate.ts, packages/core/src/assistant/candidate.test.ts, packages/assistant/src/loop.ts, packages/assistant/src/loop-candidates.test.ts, packages/assistant/test/recordings/openai/, apps/web/src/assistant/assistant-session.ts, apps/web/src/assistant/assistant-candidates.browser.test.tsx, apps/web/src/assistant/candidate-builder.ts, apps/web/src/editor/commands/run-operation.ts, packages/assistant/src/schema-lowering.test.ts | | | claude:opus (ce:builder) | merged | lane/assistant-5a | |
| b | M | apps/web/src/assistant/NewChartSuggest.tsx, apps/web/src/assistant/new-chart-suggest.browser.test.tsx, apps/web/src/assistant/AssistantPanel.tsx, apps/web/src/library/ChartThumb.tsx | | | codex:gpt-6.1-sol | merged | foreman/assistant-5b | |
| c | S | apps/web/src/steps/publish/ChecksSection.tsx, apps/web/src/steps/publish/fix-with-assistant.browser.test.tsx, apps/web/src/editor/state/state.ts, apps/web/src/editor/state/state.test.ts, apps/web/src/editor/Shell.tsx, apps/web/src/assistant/AssistantPanel.tsx, apps/web/src/assistant/Composer.tsx | | | codex:gpt-6.1-sol | merged | foreman/assistant-5c | |
| d | M | apps/web/src/assistant/output-path.browser.test.tsx, apps/web/src/assistant/hand-editable.browser.test.tsx | | | codex:gpt-6.1-terra | merged | foreman/assistant-5e | |
| e | M | apps/web/src/steps/visualize/annotate/, apps/web/src/steps/visualize/refine/RefineSections.tsx, apps/web/src/steps/visualize/refine/TableRefine.tsx, apps/web/src/steps/visualize/refine/TableColumnList.tsx, apps/web/src/steps/visualize/refine/TableColumnSection.tsx, apps/web/src/steps/visualize/chart-type/, apps/web/src/editor/state/state.ts, apps/web/src/assistant/change-target.browser.test.tsx, apps/web/src/assistant/hand-editable-data.browser.test.tsx, apps/web/src/assistant/hand-editable-refine.browser.test.tsx, apps/web/src/assistant/hand-editable-table.browser.test.tsx, apps/web/src/assistant/layout-change-target.browser.test.tsx, apps/web/src/editor/state/state.test.ts, apps/web/src/steps/visualize/change-section.test.ts, apps/web/src/steps/visualize/change-section.ts, apps/web/src/steps/visualize/layout/LayoutTab.tsx, apps/web/src/steps/visualize/refine/MapRefine.tsx, apps/web/src/steps/visualize/useChangeMark.ts, apps/web/src/test/assistant-output.ts, apps/web/src/test/assistant.ts, apps/web/src/test/hand-editable-after.ts, apps/web/src/test/hand-editable-before.ts, apps/web/src/test/hand-editable-checks.ts, apps/web/src/test/hand-editable-refine-checks.ts, apps/web/src/test/hand-editable-seeds.ts, apps/web/src/test/hand-editable.ts | | apps/web/src/assistant/hand-editable.browser.test.tsx | codex:gpt-6.1-sol | merged | foreman/assistant-5e | |

Order inside the phase: 5/a, 5/c and 5/d run together; 5/b starts once 5/a and 5/c have merged (it mounts in `AssistantPanel`, which 5/c changes, and drives 5/a's session). Neon is used only for code review this run (its quota is small), so 5/a, the foundation lane, goes to an opus `ce:builder`. Lane reviews are opus `ce:code-reviewer`.

Phase 5 test cases:
- candidate (5/a, node): `parseCandidateInput` accepts a title and caption and refuses each missing or over-long field with a message naming it.
- loop (5/a, node, scripted `ModelClient`): candidates mode exposes `start_candidate` and not `suggest_text`; three candidates each followed by operation calls emit three `candidate` events and route every call to `apply` in order; an operation call before any candidate gets the tool error and is not applied; a fourth `start_candidate` gets the tool error; the candidates limits end the reply with `limit`.
- session (5/a, browser, recorded SSE): `suggestCharts` yields three candidates whose `project` equals applying their calls to the request-time project, and editor history is unchanged (same `past` length, same `present` object); `pickCandidate` applies one undo step labelled `Assistant: <title>` and Undo returns the chart; a candidate whose calls the present project refuses shows the refusal and changes nothing; a viewer tab cannot suggest or pick; an aborted suggestion (Stop) keeps the candidates finished so far.
- new chart (5/b, browser through `renderStudio`): the entry shows on the Data step only when a key is present and the chart has rows; "Suggest charts" with a request shows up to three candidates with their titles, captions and a thumbnail each; picking one opens Visualize with the chart changed and one Undo restores it; the panel copy matches the `AssistantNewChart` board ("Describe what you want to show", "No rows are sent. Pick a chart to open it in the editor.").
- fix with assistant (5/c, browser): each publish check shows "Fix with assistant" only when a key is present; pressing it opens the panel (both widths) with the request field holding the check's sentence, and the next request sent carries the check in its context (`SendContext.checks`), asserted on the stub's received body; a viewer tab gets no button.
- output path (5/d, browser): per the RFC Testing section, the sentinel key `sk-or-SENTINEL-…` is absent from the serialized project, the JSON dialog, a library backup zip, an embed folder, PNG and SVG exports, every library IndexedDB record, the `openstudio-keys` record (ciphertext only), localStorage, sessionStorage and captured console output; every request carrying it goes to the provider's host.
- hand-editable (5/d, browser): for each exposed operation's first accepted example, applied through the assistant path, the change row opens a section that shows a control holding the new value; operations whose place is not a section (per `change-section.ts`) are listed in the test with the reason.

#### Lane 5/a brief

- Goal: chart candidates from a description, built by the model with the existing operation tools on scratch copies, per "Candidates design".
- Interface: the Phase 5 contracts for `candidate.ts`, `loop.ts` and the session. The session's candidates-mode `apply` runs `applyOperation` (core, pure) against the current candidate's scratch project and returns its label; `project()` returns that scratch project. Nothing in candidates mode dispatches to the editor. `pickCandidate` uses `runOperations` from `editor/commands/run-operation.ts`.
- Behavior: the 5/a test cases. Candidates mode keeps the figure checks: a candidate title stating a figure the data does not support gets the same tool error suggestions get. Usage and cost events count toward the conversation like replies do. The candidates do not enter the transcript or native history (a suggestion run is not a conversation turn).
- Invalid inputs: an empty request is ignored; a start_candidate with bad input returns the parse message as the tool result.
- Mutations: candidates mode applying to the editor's history; the fourth candidate accepted; pick applying calls one undo step each.
- Out of scope: the UI (5/b).
- Done when: `bunx vitest run packages/core/src/assistant/candidate`, `bunx vitest run packages/assistant`, `bunx vitest run apps/web/src/assistant --project web-browser`, `bun run typecheck` and `bun run lint` pass.

#### Lane 5/b brief

- Goal: "Describe what you want to show" in the assistant panel on a new chart's Data step, as the `AssistantNewChart` board draws it.
- Interface: `NewChartSuggest.tsx` (default export) reads `useAssistant()` and calls `suggestCharts`, `pickCandidate`, `clearCandidates`. `AssistantPanel` mounts it through `LazySurface` with a module-level loader when the route is the Data step and the chart has rows; the conversation stays below it. Thumbnails come from `thumbnailFor(spec)` in `@openstudio/library/thumbnail` (the SVG string the library rows use) on each candidate's spec.
- Behavior: the 5/b test cases. Picking routes to Visualize. While a suggestion runs, Stop works like a reply's.
- Mutations: the entry shown with no key; a pick that applies without one undo step; thumbnails drawn from the present chart instead of the candidate.
- Out of scope: candidate generation (5/a).
- Done when: `bunx vitest run apps/web/src/assistant --project web-browser`, `bun run typecheck` and `bun run lint` pass.

#### Lane 5/c brief

- Goal: "Fix with assistant" on publish checks puts the check into the panel's request field for the author to send (RFC Interface table).
- Interface: `assistantRequested { text, checks }` sets `assistantRequest` (view state with a fresh `key`; reset per chart in `chartOpened` and `imported`). Shell opens the panel when it changes; `AssistantPanel` and `Composer` put `text` in the draft once per key and pass `checks` as `SendContext.checks` on the next send only. The button shows only when `useKeyPresent()` is true and the tab is not a viewer.
- Behavior: the 5/c test cases. The check's sentence is the same `checkMessage` the Checks section shows.
- Mutations: checks sent on every later request; the button shown in a viewer tab; the draft overwritten on every render.
- Out of scope: what the model does with the check.
- Done when: `bunx vitest run apps/web/src/steps/publish apps/web/src/assistant apps/web/src/editor --project web-browser`, the web-node state tests, `bun run typecheck` and `bun run lint` pass.

#### Lane 5/d brief

- Goal: the RFC's output-path and hand-editable guards (Testing section).
- Interface: tests only. They drive the real app through `renderStudio`, fake only `fetch` with recordings through `@openstudio/assistant/test/sse`, and read stores, downloads and exports the way the existing export and backup tests do (find and follow them).
- Behavior: the 5/d test cases. A product bug these tests expose is reported in the hand-back with the failing assertion, not worked around.
- Mutations: write the key into `localStorage`; log the request body with the key; render the key into the JSON dialog; route a sentinel request to another host. Each must fail its test.
- Out of scope: product code.
- Done when: `bunx vitest run apps/web/src/assistant/output-path apps/web/src/assistant/hand-editable --project web-browser`, `bun run typecheck` and `bun run lint` pass.


#### Lane 5/e brief

- Goal: a change row opens the item it changed, not only its tab, so the 11 failing rows of 5/d's hand-editable check pass (added 2026-12-01 after 5/d found them).
- Interface: `state.markedChange` already carries `ref` from `callRef` (annotation id, table column field, axis, series, chrome key). Today only `RefineSections` reads it. Annotate (notes, tooltips), the table column settings and the Chart type small-multiples picker must read it the same way: select the marked note, expand the tooltip section, open the marked column's settings, show the small-multiples field.
- Behavior: the failing rows: `mark.setSmallMultiples`; `tableColumn.setHeading`, `setPriority`, `setSortable`, `setFormat`, `setCellVisualization`, `setAlign`, `setWidth`; `annotation.add`, `annotation.update`; `tooltip.set`. A product bug in how the change applies is out of scope; report it.
- Mutations: ignore the ref for one destination; open the wrong column; leave the tooltip section collapsed.
- Done when: `bunx vitest run apps/web/src/assistant/hand-editable --project web-browser` passes in full, plus `bunx vitest run apps/web/src/steps apps/web/src/assistant --project web-browser`, `bun run typecheck` and `bun run lint`.

## Log

- 2026-12-01: Plan critique (opus devil's advocate), all eight findings verified and applied: exposure made opt-in with an explicit 87-name allowlist (the registry has 104, not 102); context lists source columns with hidden ones marked, plus derived columns; map settings strip `points.data` and geometry; `compute_rows` recorded as a departure from the RFC, with field checks since `runTransforms` skips unknown steps and never throws on a bad field; abort and refusal given their own endings outside `ProviderError`; lane 3/e moved to the real store files (`packages/library`, the file store) under the `describeChartStore` contract; `suggest_text`, `checkDraftingCall`, `ProviderId`, the web dependency and the architecture row given owners; `checkModelCase` takes `load`, and transcript changes carry operation and ref.

- 2026-12-01: Landing worktree created from main at efc1054. RFC 10 phases 1 and 2 are on main (theme operations `theme.apply` and `theme.setDarkMode` registered); its phases 3 to 7 still run in `deliver/themes`.
- 2026-12-01: Phase 1 scaffold fe03650 (neon). Lane 1/c asked how to write rejected examples for `axis.swap`, whose `parse` takes no input; scaffold fix 4b8bde1 adds `examples.parseAccepts` (schema refuses, parse tolerates). Lanes 1/c and 1/d merge 4b8bde1 and are checked against it. A stale `node_modules/.vitest-cache` after the dependency change made every new suite fail with "reading 'config'"; moving it aside fixed it.
- 2026-12-01: Acceptance tests for 1/a and 1/b (terra, 93 tests after one follow-up for gaps it reported) landed at dbe3b99; lanes 1/a and 1/b start from dbe3b99 and are checked against it.
- 2026-12-01: Lane 1/e merged. Review (opus) found five holes in the case set (pinned title wording, notes checked without position, filters checked by one field, case names missing from errors, four settings cases all `layout.setMotion`); all fixed, each case now run with a correct and a plausible wrong operation sequence. Accepted choice: `axis.swap` is refused for bar charts by the current operation, so the settings cases use legend, data labels and zero baseline instead.
- 2026-12-01: Lane 1/b asked whether `DRAFTING_OPERATIONS` should cover every exposed operation that carries reader-visible prose. Kept the locked four (`annotation.add`, `annotation.update`, `text.set`, `text.setAltText`); `document.rename`, `axis.setTitle` and `tooltip.set` are not figure-checked yet. Revisit after phase 1 if the boundary review thinks titles need it.
- 2026-12-01: Lane 1/c finished (sol, 42 refine specs, one turn). Label and map number formats use a `pattern` that refuses literal suffixes ("use suffix for unit text"), recorded as `parseAccepts`.
- 2026-12-01: Lane 1/s finished (sol). `spike:sizes` gzipped chunks: OpenAI 82.63 KiB, Anthropic 84.25 KiB, Gemini 78.56 KiB, all under the RFC's 100 kB line, so all three adapters use the official SDK. Live CORS, the localhost endpoint from https and the real recordings wait on the user's own keys. Phase 2 contracts, test cases and briefs written.
- 2026-12-01: User asked for lazy loading so the assistant's cost is paid only on open. Added to phase 4 lane c (React.lazy panel, `key-present.ts`, architecture note, `e2e/assistant-lazy.spec.ts`) and phase 5's NewChartSuggest; adapters were already dynamic imports.
- 2026-12-01: User approved copying code from opendata's `ask` route into OpenStudio (they own opendata).
- 2026-12-01: Opus review of the 71 locked adapter tests: six could not pass for a correct SDK-based adapter (the OpenAI and Gemini SDKs throw on a malformed `data:` line; Anthropic's SDK binds `fetch` at construction), several error fixtures used undocumented bodies, and refusal, usage order and model labels were over-pinned. Adapter decisions recorded under Phase 2 decisions.
- 2026-12-01: Opus review of the locked loop and lowering tests: the Gemini expectations assumed the `Schema` dialect and refused 15 tools for `pattern`, which both Gemini routes support. Decided `parametersJsonSchema`, root-combinator flattening for every target, tool names in `failed`, sixth-turn calls run, and JSON compute results (Phase 2 decisions).
- 2026-12-01: Lane 3/e asked how the record crosses HTTP (the chart PUT is text/plain with only meta and body). Decided: a sub-resource, `GET`/`PUT /charts/{id}/assistant` (JSON; `null` clears; malformed is 400 through `statusFor`), leaving the chart PUT and its revision untouched, and an assistant write does not bump the chart revision. Autosave: chart-session save and overwrite take an optional `AssistantRecord`, read through a deps getter that phase 4's `useAssistant` (4/a) provides; no editor state in 3/e.
- 2026-12-01: The phase 3 scaffold's second part (declaring `applyAssistantCall` and `editGroupClosed { group? }` ahead of 3/d) was dropped: 3/d owns those files and their only callers are in phase 4, so 3/d declares and implements them together. `ApplyOutcome` comes from `@openstudio/assistant/loop`.
- 2026-12-01: Lane 3/b merged: build-time script policy with a validated `STUDIO_CSP_SCRIPT_SRC`; Playwright builds into a run-owned `STUDIO_TEST_DIST` so `apps/web/dist` keeps `'self'`; CI refuses an empty Pages URL and diffs the Pages rebuild against the tested build (checked locally: only the policy line differs); an rr shard runs the CSP spec at `/openstudio/`. The `.skip` at `e2e/assistant-csp.spec.ts:57` is the allowed per-project filter.
- 2026-12-01: User asked to port the chat UI from opendata's `ask` route (message list, column-reverse auto-scroll, composer); recorded under phase 4, with a porting brief to be attached to 4/b.
- 2026-12-01: Lane 3/f merged: `LazySurface` (loader plus props, local Try again, render bugs rethrown) and `installPreloadReload` (online only, once per 60 s).
- 2026-12-01: Phase 2 scaffold merged (neon): all three adapters use their official SDKs (each under 100 kB gzipped), 12 documented-format fixtures checked against the SDKs.
- 2026-12-01: Lane 3/a merged: encrypted key vault with tab-only fallback when IndexedDB is unavailable, typed `KeyStorageError` refusals, conditional delete of undecryptable records, and the shared-origin refusal inside `keepKey`.
- 2026-12-01: 3/f review: LazySurface takes a loader and props (callers never call `lazy()`), so 4/c and 5/a text now says so; the preload reload skips when offline and re-arms after 60 s; 4/c gains a real-chunk retry case.
- 2026-12-01: User asked for the conventional React pattern with reusable infrastructure. `React.lazy` and `Suspense` are built in; the missing piece is load-failure handling, so phase 3 gains lane 3/f: `react-error-boundary` (scaffold dependency), `LazySurface`, a guarded `vite:preloadError` reload, the architecture section and its browser test. 4/c and 5/a use it.
- 2026-12-01: Lane 1/c merged after one review round (13 fixes: preconditions in descriptions, a destructive `axis.setShown` warning, string-only series refs, d3-only format types for labels, unit suffixes allowed for maps, manual sort requiring an order). Open: `isNumberFormat` accepts strings that are not formats ("xyz", ".1k"); the schemas are the guard.
- 2026-12-01: Lane 1/a review (opus) changed the context contract: identity columns are never sent; hidden columns go out as name and type only (no values or ranges), since hiding is the clearest sign an author does not want a column to travel; dates carry earliest and latest; source ranges stay over the source, labelled; map point columns and rows are included; `youDrawIt.comparisonLine` is stripped; every rendered section escapes `<`; and the context lists the recipe steps so the recipe tools (1/d) can name step ids. 1/a may edit the locked context tests for exactly these.
- 2026-12-01: Lane 1/b review (opus), decisions: computed values take the display precision of the source column they were computed from (else that column's own decimals), so means and ratios can be quoted; `DRAFTING_OPERATIONS` grows to every reader-visible prose input (adds `axis.setTitle`, `tableColumn.setHeading`, `tooltip.set` field titles, and `document.rename`), while `text.set` with `source` or `byline` is not checked (citations, not claims); 1/b may edit the locked list. v1 limits accepted: any number in any column supports a figure; years in date columns count; spoken magnitudes ("1.2 million") without an SI format are refused; ordinals, "Top 5", quarters and day-of-month numbers are refused unless in the data; locale formats ("1.234,5") are not read. `timeUnit` reading stored UTC dates in local time was verified (9.7.1, TZ=America/Los_Angeles gives year 2019, month 11 for 2020-01-01) and filed as tryopendata/openchart#164.
- 2026-12-01: Lane 1/d merged after one review round (23 fixes: roles per chart type from CHART_TYPES, conditional rules written into descriptions for lowering, false setSummary claim corrected, regression suite checks schema-never-looser instead of equality). Two root compositions remain where a sibling-field rule cannot move into one property; both rules are in the descriptions.
- 2026-12-01: Lane 1/a merged after one review round; the context contract gained `pointRows`. Locked context expectations changed only for the decisions logged above (identity, hidden, points, recipe).
- 2026-12-01: Lane 1/s merged after one review round (16 fixes): SDK mode now uses each SDK's typed method and reports any wire field the SDK drops; `spike:build` plus LAN https steps for the localhost run; raw CRLF frames, usage chunks and masked-key, org and project redaction in recordings. Waiting on the user's own keys for live results.
- 2026-12-01: Lane 1/b merged after one review round (23 fixes; compute split into compute-schema.ts and compute-parse.ts). Fold lineage uses the first folded field; count, distinct and rank keep integer precision.
- 2026-12-01: First live spike run (user's key): OpenRouter, OpenAI SDK, `deepseek/deepseek-v4.1-flash-1017`, two turns with one tool call, both 200, `sdkMissing` empty (the SDK kept every wire field). Committed as `packages/assistant/test/recordings/openrouter/sdk-deepseek-v4.1-flash-tool-call.json`. Observations for 2/b: tool-call arguments arrive split across chunks; OpenRouter repeats the finish chunk, the second carrying `usage`, so the adapter emits one `done` and takes usage from the later chunk; OpenRouter may route each turn to a different upstream (Pareto Inference, then Novita), which matters for `reasoning_details`. A free `nvidia/nemotron` route never returned a tool call; the tested model list (`providers.ts`) should exclude routes that cannot call tools reliably. Still to run: a reasoning model through OpenRouter (Claude or Gemini 3) for `reasoning_details`, Anthropic direct, Gemini direct, and an http://localhost endpoint from https.
- 2026-12-01: Second live spike run: same DeepSeek route with `reasoning: {enabled: true}`. Both turns 200, `sdkMissing` empty, but `reasoning_tokens` is 0 and no `reasoning_details` came back (upstreams Alibaba, then Novita), so this does not test the round trip. Committed as `sdk-deepseek-v4.1-flash-reasoning-unused.json`: the 2/b adapter must accept a reasoning request that returns no reasoning. Still needs a model that actually reasons (`anthropic/claude-*` or `google/gemini-3*`).
- 2026-12-01: Spike closed at the user's direction; the runs not made live are covered by documented-format fixtures (see Decisions). Main (e29a3dc, RFC 10 phase 3) merged into the landing branch: the base's older code failed the embed runtime and live-changes browser tests, which pass on main and after the merge.
- 2026-12-01: Third live spike run: OpenRouter, `moonshotai/kimi-k3.1-pro` with reasoning, both turns 200, `sdkMissing` empty, committed as `sdk-kimi-k3.1-pro-reasoning.json`. `reasoning_details` round trip works: the first turn streamed five `reasoning.text` fragments (all `index` 0, `format` "unknown", no `signature`) alongside a plain `reasoning` string; the reassembled assistant message carried one merged entry (fragments concatenated by `index`) plus `reasoning`, and the second turn was accepted even though OpenRouter routed it to a different upstream (Doubleword, then Reka). For 2/b: merge `reasoning_details` fragments by `index`, keep `reasoning` too, and treat `signature` as optional. Anthropic's signed thinking and Gemini's `thoughtSignature` remain fixture-only.
- 2026-12-01: Phase 1 boundary review (opus), five findings, all held against the code: `compute_rows` ignored the rows switch and returned identity and hidden columns (fixed by `withheld.ts` shared with the context, `computeRows(..., { sendRows })` refusing non-aggregate results with rows off, and `table: 'points'`); `checkDraftingCall` threw on malformed input and re-read raw input (now runs `parse`, never throws); the transcript could not record refused, limit or provider-error endings and a mid-reply save reloaded as running (`ReplyEndingKind`, `settleTranscript`); no import boundary test for `packages/assistant`; `eval/` tests not collected and Ajv undeclared. Contracts above updated; fixes in run assistant-1fix (sol). Merged-branch gate: 7 of 8 tasks green, lint on the recordings fixed in 31a8d35.
- 2026-12-01: Fix review of the boundary fixes (opus) found the rows-off rule could be met while returning every row (group by every column, or by any unique one). Rows off now also requires every group of the first aggregate to combine at least two source rows. Known limit, accepted: this does not stop differencing across several calls (two overlapping groups whose difference is one row); the RFC's promise is that no rows are sent, and a determined model can still infer a value by arithmetic. Also fixed: steps writing a withheld column name are refused, `sources` lists only returned columns, an empty point table no longer reports chart columns, the point-key rule lives only in `withheld.ts`, and the assistant boundary test scans `.tsx` and `test/`. Gate before the tag: mbp's browser failures (embed runtime, ThemeSection) pass twice locally on this branch and on main, so they are the host.
- 2026-12-01: Phase 1 tagged assistant-phase-1 at the commit below. Gate (rr): 7 of 8 tasks green; mbp's vitest shard failed one dark-mode tooltip test that passes 3 of 3 locally (mbp host flake, its third browser flake today).
- 2026-12-01: Phase 3 scaffold part 1 (5d4a826); lanes 3/a, 3/b, 3/c, 3/f started on sol; phase 2 scaffold running on neon (assistant-s2). 3/d and 3/e wait for the phase 2 scaffold, which declares ApplyOutcome.
- 2026-12-01: Lane 3/c merged. The callback is a second Vite entry (`openrouter-callback.html` plus `keys/openrouter-callback.ts`) under the same strict policy; the handback's modulePreload filter was dropped as unneeded. Signin and CSP e2e pass at the default path and `/openstudio/`.
- 2026-12-01: Locked adapter tests merged (101 tests across the three adapters and the SSE harness, 73 documented fixtures). All 95 adapter tests fail on the stubs with `not implemented`; lint and typecheck clean.
- 2026-12-01: 3/d review decision: `AssistantReply.firstLabel` dropped; the label comes from the open entry, and `reply.recorded` (set by applyAssistantCall) marks a reply that has changed history so a split reply records under `assistant:<id>:split` and whole-reply undo refuses. Followup with nine review fixes sent to 3/d.
- 2026-12-01: Lane 3/e merged after one review round: a dedicated `invalid_assistant` wire code, the sidecar written before the chart, an unreadable or malformed record reads as none (logged by class) in every store, a new `getAssistant` store method (contract-covered) so the GET route doesn't read the chart, and a save that differs only in the record saves it instead of reporting a conflict. Library/web 331 and server 367 tests pass.
- 2026-12-01: Lane 3/d merged after one review round (label from the open entry, `reply.recorded`, split replies under `:split` refuse whole-reply undo, tests use real edits and real lock loss). 403 tests across history, editor and DraftTextField pass.
- 2026-12-01: User: when all RFC work is done, dispatch a neon (agy) review through foreman with the ce:code-reviewer guidance, fix its findings, merge to main and clean up. This replaces the opus final review and the merge-approval stop.
- 2026-12-01: Phase 3 gate found two regressions, fixed on the landing branch: the CSP (3/b) blocked fflate's blob: worker so the embed download hung (now `worker-src <script-src> blob:`), and the live-changes trace helper didn't wait for the assistant read 3/e added to every chart read.
- 2026-12-01: Daemon restarted; lanes 2/a (neon), 2/b, 2/c, 2/d (sol) started. 2/e (terra) and 2/f wait for a slot.
- 2026-12-01: 2/e asked about the locked Gemini lowering test: its example check threw on compute_rows because it looked tools up in the operation tools only. Fixed the test to use the same auxiliary-tool examples as the other targets; merged into 2/e.
- 2026-12-01: Phase 3 tagged assistant-phase-3. Gate: lint and typecheck clean; Vitest 6050 pass with only the 131 locked phase 2 tests failing (expected until phase 2 lands); server 367 pass; e2e 65 passed, 1 skipped at the default path and at /openstudio/.
- 2026-12-01: Adapter decisions from the 2/c review (apply to 2/b, 2/c, 2/d): a turn that stops on max tokens (or Anthropic `model_context_window_exceeded`) emits no toolCall events, like a refusal; the native message still keeps them. An unknown stop/finish reason is a `network` ProviderError, never a silent `end`. Adapters wrap only SDK/transport errors and stream-JSON SyntaxErrors in ProviderError (fixed message, no payload echo); a bug in our own code rethrows unchanged. An error body without the provider's message gets a fixed sentence with the status, never the raw body. Anthropic only: empty text blocks are dropped from the native message, and a turn with no content keeps `[{ type: 'text', text: '(no reply)' }]` so the next request isn't refused.
- 2026-12-01: From the 2/b review, refining the previous entry for the OpenAI chat adapter only: a missing finish_reason is `network` (truncation); `length` is maxTokens (no toolCall events); OpenRouter's `error` is `overloaded`; `stop` or any other present value is `toolCalls` when calls were assembled, else `end`. A keyless custom endpoint sends no Authorization header. 2/b splits the pure stream reassembly into `adapters/openai-chat-message.ts` (added to its Owns).
- 2026-12-01: From the 2/d review (Gemini): SDK automatic continuation is off. Finish reasons: STOP -> end (toolCalls when calls exist); MAX_TOKENS and CONTINUATION -> maxTokens with no toolCall events; SAFETY, RECITATION, BLOCKLIST, PROHIBITED_CONTENT, SPII, LANGUAGE, IMAGE_*, PUP_LIMITED_DISABLED, ESCALATION, OTHER and any promptFeedback.blockReason -> refusal; MALFORMED_FUNCTION_CALL, UNEXPECTED_TOOL_CALL, TOO_MANY_TOOL_CALLS, MALFORMED_RESPONSE -> `overloaded` ProviderError naming the reason (a model fault the author can retry); MISSING_THOUGHT_SIGNATURE -> `badRequest` (our replay bug, so it must be visible); unknown -> `network`. Phase 4's live Gemini check includes an idless parallel-call turn, since the adapter answers with a made-up functionResponse id.
- 2026-12-01: Lane 2/e merged after one review round (14 lowering tests; no real tool lands in `left` for any target). Core now checks that every exclusive bound is stated in its node's description, since Gemini lowering drops it there. Open for 2/f or phase 4's live Gemini check: whether Gemini accepts `compute_rows`' typed boolean enum.
- 2026-12-01: Lane 2/a merged after one review round (40 loop tests: 29 locked, 11 regressions). Tool error content is always `<tool> failed: <message>`.
- 2026-12-01: Lane 2/c merged after one review round (67 Anthropic tests: 28 locked, 39 regressions).
- 2026-12-01: Lane 2/b merged after one review round (70 OpenAI chat tests: 37 locked, 33 regressions). Message conversion lives in `openai-chat-message.ts`; a `ChatSDK` subclass keeps custom endpoints' `detail` messages.
- 2026-12-01: Lane 2/d merged after one review round (64 Gemini tests: 30 locked, 34 regressions). The installed SDK drops `finishMessage`, so the adapter reads it from the stream through its own fetch.
- 2026-12-01: Lane 2/f merged after one review round (65 eval tests). The patch shape writes through `document.replaceSpec` with figure checks, so it faces the same guards as the named shape; `--base-url` serves custom endpoints. The 30-case tool-shape run needs the user's key and is theirs to run (`OPENSTUDIO_EVAL_KEY=… bun run eval:assistant --provider <id> --model <id> --shape named|area|patch`).
- 2026-12-01: Phase 2 tagged assistant-phase-2. Gate: lint, typecheck, Vitest 6457 pass, server 367, e2e 65 pass and 1 skipped. The scaffold's stub-routing test now asserts the real adapters; the boundary scan skips quoted operation names.
- 2026-12-01: First live eval (user's OpenRouter key, deepseek-v4.1-flash, named shape): 28/30, 0 broken, median 1.6 s to first change, $0.055. Misses: a 'cannot' request (publish) got alt text instead of no change; 'grouped bars' got grouped-column. Fixes: the system prompt says to change nothing when no tool fits; chartType.choose says bar types are horizontal and column types vertical. Area and patch runs pending.
- 2026-12-01: Named rerun after the wording fixes: 29/30, 0 broken, median 1.7 s, $0.058. The publish case now passes; 'grouped bars' still gets grouped-column on this model. Left as is: the description and labels are explicit, and more prompt tuning for one phrase on one model would be fitting to the test.
- 2026-12-01: Tool shape decided: named (29/30) over area (27/30) and patch (11/30), recorded in the RFC's Evaluation section. Area missed both reference-line cases; patch's count is lowered by the runner checking figures in non-prose strings (dates, '0'), which does not change the order. The assistant keeps named tools; nothing in phases 4 and 5 changes.
- 2026-12-01: 4/c landed (69311c9): Assistant toggle through a new isSelected Button form, lazy panel via LazySurface, dock token at 1440 px, key-present read that never creates the key database. Opus review: 12 fixes applied (dangling aria-controls, focus on Close, structural canvas selector, arbitrary breakpoint, ad hoc toggle, DESIGN.md layout rows, a bun-build Playwright case with no boundary, a vault-string check proven with a live keyLines() import since Vite tree-shakes a bare import, networkidle before the negative chunk check, duplicate 1440 case, Data/panel overlap bounds, stale presence after unsubscribe).
- 2026-12-01: 4/a landed (c84e208). Neon built it (97086db), then hit its agy quota mid-fix; sol continued briefly and an opus builder in this session finished (user: opus replaces neon for the rest of the run). Opus review: 24 fixes (native-history race on model switch, record reset never reaching session or store, raw cause in logs, auth expiry back to setup, preview sharing the adapters' request builders, interval poll replaced by editorChanged, replaceRecord, dispose writes, stream drops as network). Fix review: 10 more (no-change failures shown as stopped, Anthropic stream drop, expiry then provider switch carrying history, preview without a provider, overwrite and folder null-clear, viewer refusal of the saved record, test strength). A failed assistant read in a folder now refuses the open (StoreUnavailableError) instead of reading as no record. Added @opentelemetry/api so the Anthropic SDK resolves in Vitest browser mode. SentPreview.body is optional; AssistantSession gains editorChanged and replaceRecord.
- 2026-12-01: 4/b landed (780819b): panel, setup card (PKCE popup and same-tab, paste a key, endpoint), conversation, composer, change list, sent dialog. Opus review: 31 fixes (same-tab return finished by the Shell without a click, never dropping an exchanged key; setup card alone when nothing is connected; one primary per screen via assistantSetupVisible in selectPrimaryAction; change rows carry a ChartRef from the new core callRef so a vertical-axis change marks only that axis; change-section total and checked over assistantTools(); ui/Dialog caps to the viewport and scrolls its body; password TextField, aria-current Button). Fix review: 10 more (Line style marked Colors, primaries on Publish, remember failure blocking connect, finishing state, arbitrary selectors into ui markup, specimens). The board's support.js and bundle.css are missing from plans/design/mocks, so visual checks compared against board markup.
- 2026-12-01: Lane 5/c merged (sol, one review round, opus). Review fixes: a pending request resetting to null on a reload or outside change no longer wipes the typed draft; the request field takes focus when a request opens the panel (the Publish aside hides under 1440 px); buttons are described by their check sentence; eligibility computed once per section. Decided: native history replays earlier turns verbatim, so an earlier message keeps its Checks section; only the newest turn omits checks.
- 2026-12-01: Lane 5/a merged (opus builder, one review round, opus). Review fixes: only finished candidates are kept (the next start_candidate or a done ending finishes one; zero-call candidates are dropped), a successful pick clears the list, candidates mode has its own limit and failure copy, the failure budget resets per candidate, whitespace-only titles and captions are refused. Added outside the table: candidate-builder.ts and the OPERATION_CONTEXT export from run-operation.ts. Generated ids are never shown to the model mid-reply, so replay needs no id hand-back. Open: parseSuggestInput accepts whitespace-only options (fixed at landing).
- 2026-12-01: Lane 5/b merged (sol, one review round, opus). NewChartSuggest takes the panel's view and session as props (useAssistant makes a session per call). Review fixes: picks work offline, a connect-first line replaces a dead button, focus after pick and Clear, Enter suggests, candidates named by title and described by caption, in-panel heading size. A points-only map is the only rowless editor state a user can reach (new charts open the editor only after import; the grid keeps one row), so the rows gate is tested by importing one.
- 2026-12-01: Lanes 5/d and 5/e merged together (terra wrote the guards; 11 hand-editable rows failed on product gaps, which sol fixed in 5/e; one review round, opus). Review fixes: the facet picker is a permanent "Panels by" control (it existed only while marked and borrowed "Group by"); text, table, map, layout and theme changes mark and reopen their sections through useChangeMark; a missing marked column leaves the open column alone; hand-editable split into four files by destination and checks the mark's section; output-path expands Error causes, drives refused and failed replies, scans every IndexedDB database with binary values, and captures beacons and XHR.
- 2026-12-01: Exercise fixes on deliver/assistant: candidate thumbnails render at 280x160 (the 128x80 legend crowded out the plot), the request field keeps focus after a suggestion run, Enter in the key and endpoint forms connects.
- 2026-12-01: Final review (neon via foreman, read-only, against ce code-reviewer.md): 13 findings, all held, fixed by sol (2c53bf0): the Pages build check in ci.yml was stale against the CSP (worker-src, the callback entry) and would have failed the first deploy, now `scripts/verify-pages-build.sh` with a test; percentage figures clamped at zero places; fold before aggregate refused without rows; auth failures forget the key; Forget key always disconnects; idless and blank-id stream calls; Gemini final frames; corrupt keys, refs and blocked sessionStorage. Opus fix review: 5 confirmed (two regressions: Gemini in-stream error bodies dropped, repeated-name continuations split; a sign-in alert under blocked sessionStorage; two settle races), fixed by sol (8c04a64). Stopped there per the profile.
- 2026-12-01: Done. Merged to main. Open on the user's key: live Gemini checks and the default-model 100-case eval.
- Follow-ups, none blocking: (1) on the user's own key, run the live Gemini checks (an idless parallel-call turn, the `compute_rows` boolean enum) and the default-model 100-case eval; (2) the suggested-charts list (`NewChartSuggest.tsx`, `max-h-1/2`) shows about one and a half 280x160 candidates at laptop height, a layout call between it and the conversation; (3) duplicate displayed table columns share a field-only ref, so a marked change targets the first match (lane 5/e handback); (4) the Remember checkbox stays disabled on `*.github.io` until the demo has its own origin (RFC decision).
