# Plan: Derived data (RFC 25)

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.1.4/shared/scripts/plan_graph.py
Started: 2026-12-04. Timebox: none. Landing branch: deliver/derived-data (worktree /Users/riley/Projects/openstudio-derived-data).
Gate: `bun run lint && bun run typecheck && bun run test && bun run test:server && bun run test:e2e && bun test scripts/assemble-deploy.test.ts && WORKERS_CI_BRANCH=main PUBLIC_POSTHOG_KEY=phc_ci_probe bun run build:deploy && bunx playwright test -c apps/site/playwright.routes.config.ts`. Filtered tests: `bun run test -- --project core <files>` (or `--project web-browser <files> --maxWorkers=4`). Typecheck: `bun run typecheck`.
Runner: plain commands.
Worktree setup: `bun install --frozen-lockfile`.
Lanes run through foreman on Codex (gpt-6.1-sol for judgment lanes, gpt-6.1-terra for settled ones), never gpt-6.2. Delegates leave work uncommitted; the orchestrator reviews, commits on the lane's `foreman/<name>` branch, runs `check-lane`, and gets an opus `ce:code-reviewer` lane review before merging.
Progress: phase 1 lanes a, b, c running; engine E3+E4 committed on foreman/oc-window, E1+E2 review fixes running.

Product plan: `plans/25-derived-data.md`. Technical RFC: `plans/technical/25-derived-data.md` (both reviewed 2026-12-03). This plan keeps the RFC's decisions and adds lanes.

## Spec

Authors, the in-app assistant and MCP agents turn imported rows into the rows a chart draws without touching the source: a summary grouped by a time period, and "derive" steps at the end of the recipe, each one row-preserving OpenChart transform (calculated column, running total or share, rolling mean, bins, LTTB thinning). Both show in the Data step's recipe list and can be removed or undone.

In scope (RFC phases 1 to 3):
- Phase 1: a step-kind registry (`recipe/kinds/`) behind which the four existing kinds move, `recipe/order.ts` for cross-step rules, one transform column model (`recipe/transforms.ts`) and parser (`recipe/transform-parse.ts`) shared by shipped data and `compute_rows`, and the `writtenBy`-aware refusal of unknown step kinds. Behavior-neutral.
- Engine track (tryopendata/openchart): E1 to E4 in one release, then an OpenStudio dependency bump.
- Phase 2: `SummarizeStep.period`, the `derive` step kind, its format check, the tail placement rules, `recipe.derive`, and prepared fields, identity and table columns for derived columns.
- Phase 3: recipe-list rows for derive steps, the assistant tool spec and prompt line, MCP docs, the evaluation cases, the browser test and the performance script.

Out of scope: RFC phase 4 (Data step dialogs and the summary period select): it needs a `DataDerive` design board that does not exist yet. RFC 04's formula language. Joins, cleaning, free-form expressions, DuckDB. Raising the 20,000-row ceiling.

Assumptions (the RFC's recommendations for its open decisions, adopted because the user asked to deliver the RFC; any can be overridden):
1. `plans/README.md` "What OpenStudio does with data" is amended to allow grouping by period, thinning, rolling windows and calculated columns (phase 3 makes the edit).
2. One transform per derive step.
3. `downsample.points` counts per series.
4. LTTB only.
5. RFC 04's formula language stays deferred.
6. Derived columns carry no stored format in phases 1 to 3.

Error model:
- Saved files: an unknown step kind throws `NewerProjectError(writtenBy)` when `writtenBy` is a semver newer than `APP_VERSION`, else `ProjectFormatError('The recipe has a step of unknown kind “<kind>”.')`; a known kind with bad fields keeps today's sentence. A derive step whose fields are wrong is the bad-fields sentence.
- Recipe checks: each kind's `after` throws `ProjectFormatError` with its own sentence (today's `checkRecipeFields` sentences, plus phase 2's derive sentences). `checkStepOrder` throws for a second summary.
- Operations: `recipe.derive` throws `OperationInputError` for parse errors (naming the field path and value) and `OperationRefusedError` for an unknown or hidden column, a taken output name, or an `id` naming a non-derive step. Messages are shown as is.
- Broken steps (a read column gone, an output name now taken by the source) are a standing condition in the recipe list; the chart keeps its last good rows.
- An engine throw inside `runRecipe` is unexpected and reaches the fixed sentence and log through `applyOperationResult`. No new error types; the refusal lists named in AGENTS.md need no change.

## Contracts (scaffold commit)

Layout (new modules; existing modules are not stubbed):

    packages/core/src/recipe/
      kinds/types.ts        StepKind, StepContext, StepShape, StepKinds, STEP_KIND_NAMES, isStepKind, Rename, renamedName, ValueText (implemented)
      kinds/index.ts        STEP_KINDS registry and kindOf (implemented wiring)
      kinds/filter.ts       the filter kind
      kinds/summarize.ts    the summarize kind
      kinds/sort.ts         the sort kind
      kinds/stack.ts        the stack kind
      order.ts              cross-step rules: groupsRows, reshapesRows, isColumnsStack, checkStepOrder (implemented); insert indexes and moveRefusal (stubs)
      transforms.ts         transformReads, transformWrites, columnsAfterTransform
      transform-parse.ts    TRANSFORM_KEYS, ROW_PRESERVING_KEYS (implemented), ParsedTransform, parseTransform
      labels.ts             + KIND_NAMES (implemented in scaffold; replaces the two web records)
      condition-text.ts     conditionText and AS_STORED, moved out of labels.ts (implemented in scaffold)
    packages/core/test/describe-step-kind.ts   the shared step-kind contract test

Shared signatures (exact; see the files for doc comments):

```ts
// recipe/kinds/types.ts
export type ColumnSet = ReadonlySet<string>;
export type FieldMeta = Readonly<Record<string, FieldMetadata>> | undefined;
export interface Rename { from: string; to: string }
export type ValueText = (column: string, value: string) => string;
export interface StepContext { source: DataRow[]; sourceKey?: string; stackKeys: ReadonlySet<string> }
export interface StepShape { columns: ColumnSet; fields: FieldMeta; identity?: string }
export type StepOf<K extends RecipeStep['kind']> = Extract<RecipeStep, { kind: K }>;
export interface StepKind<S extends RecipeStep> {
  kind: S['kind'];
  isFields(step: Record<string, unknown>): boolean;
  reads(step: S): string[];
  writes(step: S, context: StepContext): string[];
  after(step: S, before: StepShape, context: StepContext): StepShape;   // @throws ProjectFormatError
  run(rows: DataRow[], step: S, context: StepContext): DataRow[];
  label(step: S, valueText: ValueText): string;
  renamed(step: S, rename: Rename, context: StepContext): S;
}
export type StepKinds = { readonly [K in RecipeStep['kind']]: StepKind<StepOf<K>> };
export const STEP_KIND_NAMES: readonly ['filter', 'summarize', 'sort', 'stack'];
export function isStepKind(kind: unknown): kind is RecipeStep['kind'];
export function renamedName(name: string, rename: Rename): string;
// recipe/kinds/index.ts
export const STEP_KINDS: StepKinds;
export function kindOf<S extends RecipeStep>(step: S): StepKind<StepOf<S['kind']>>;
// recipe/kinds/<kind>.ts
export const filterKind / summarizeKind / sortKind / stackKind: StepKind<StepOf<'<kind>'>>;

// recipe/order.ts
export function groupsRows(step: RecipeStep): boolean;                 // implemented
export function reshapesRows(recipe: readonly RecipeStep[]): boolean;  // implemented
export function isColumnsStack(step: RecipeStep): boolean;            // implemented
export function checkStepOrder(recipe: readonly RecipeStep[]): void;  // implemented, @throws ProjectFormatError
export function summaryInsertIndex(recipe: readonly RecipeStep[]): number;
export function filterInsertIndex(recipe: readonly RecipeStep[]): number;
export function columnsStackInsertIndex(recipe: readonly RecipeStep[]): number;
export function dataStackInsertIndex(recipe: readonly RecipeStep[]): number;
export function sortInsertIndex(recipe: readonly RecipeStep[], by: readonly SortKey[], source: DataRow[]): number;
export function moveRefusal(recipe: readonly RecipeStep[], id: string, to: number): string | undefined;

// recipe/transforms.ts
export interface TransformRead { field: string; path: string; numeric: boolean; used: boolean }
export interface TransformWrite { name: string; field?: string; type?: FieldType }
export function transformReads(transform: Transform, path: string): TransformRead[];
export function transformWrites(transform: Transform): TransformWrite[];
export function columnsAfterTransform(columns: ReadonlySet<string>, transform: Transform): Set<string>;

// recipe/transform-parse.ts
export type TransformKey = 'filter' | 'calculate' | 'aggregate' | 'joinaggregate' | 'window' | 'timeUnit' | 'bin' | 'fold';
export const TRANSFORM_KEYS: TransformKey[];               // implemented
export const ROW_PRESERVING_KEYS: readonly TransformKey[]; // implemented: calculate, window, joinaggregate, bin
export type ParsedTransform = FilterTransform | CalculateTransform | AggregateTransform | JoinAggregateTransform | WindowTransform | TimeUnitTransform | BinTransform | FoldTransform;
export function parseTransform(value: unknown, path: string, keys: readonly TransformKey[]): ParsedTransform; // @throws OperationInputError
```

## Engine track (tryopendata/openchart, not a plan_graph phase)

Runs through foreman in `~/Projects/openchart` alongside phase 1; phase 2 waits for the release. Contracts: `/private/tmp/claude-501/s/683544905449/scratchpad/contracts/engine-time.md` (E1 UTC time units with `output: 'start'`, `yearquarter`, `yearweek`; E2 LTTB `downsample`) and `engine-window.md` (E3 window `frame` and `mean`/`sum`/`min`/`max`/`count`; E4 sort keys parsed once, rank ties by Map). Each lane gets an opus lane review, then merges to openchart main; one release (`node scripts/release.mjs minor`, standing permission) carries both; OpenStudio bumps `@opendata-ai/openchart-*` in the catalog at the start of phase 2.

| Run | Items | Model | Status |
| --- | --- | --- | --- |
| oc-time | E1, E2 | gpt-6.1-sol | review fixes running |
| oc-window | E3, E4 | gpt-6.1-terra | reviewed, fixed, gate green, committed 641530a2 |

## Phases

### Phase 1: step-kind registry, order rules, shared transform model (behavior-neutral)

Scaffold: 0dd1ce3

Demo: `bun run test -- --project core packages/core/src/recipe packages/core/src/project-format` and the full gate are green with no behavior change; `packages/core/src/recipe/kinds/` holds one module per kind and no file outside it switches over step kinds.

Test cases (scaffold, read-only to lanes):
- `describeStepKind` for each of the four kinds (`recipe/kinds/kinds.test.ts`): `after().columns` equals the columns `run` returns; the output depends on no column outside `reads`; every written column is in the output; `isFields` accepts the step's fields and refuses each with one field removed.
- Exact shapes: filter and sort leave columns and fields unchanged; a stack's shape (kept columns, key as text, value in the folded type, identity with `role: 'identity'`); a sum's and a count's shape (grouping fields, measure, `_studioGroup`).
- Each kind's refusal sentence when it reads an unavailable column; a stack key naming a kept column.
- `writes` per kind.
- Unknown step kind (`project-format/unknown-step-kind.test.ts`): newer `writtenBy` gives `NewerProjectError`; equal or older gives the unknown-kind sentence; non-semver writer gives the sentence; versions compare numerically (0.10 > 0.9); a known kind with bad fields keeps the invalid-recipe sentence.
- Everything else is the existing suite, unchanged: run, labels, broken, step-fields via prepare, rename, recipe-step, data-steps, columns-stack, recipe-steps, recipe-stack, source-columns, shipped-data, compute and the web recipe tests.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/recipe/kinds/filter.ts, packages/core/src/recipe/kinds/summarize.ts, packages/core/src/recipe/kinds/sort.ts, packages/core/src/recipe/kinds/stack.ts, packages/core/src/recipe/kinds/index.ts, packages/core/src/recipe/run.ts, packages/core/src/recipe/labels.ts, packages/core/src/recipe/broken.ts, packages/core/src/recipe/step-fields.ts, packages/core/src/operations/recipe-filter-check.ts, packages/core/src/last-good-rows.ts, packages/core/src/rename-column.ts, packages/core/src/project-format/recipe-step.ts, packages/core/src/prepare-spec.ts, packages/core/src/recipe/kinds/kinds-regressions.test.ts | contracts, packages/core/src/recipe/stack.ts | packages/core/src/recipe/kinds/kinds.test.ts | gpt-6.1-sol | merged | foreman/ds-1a | kinds tests and the existing recipe, prepare, rename and format tests pass |
| b | M | packages/core/src/recipe/order.ts, packages/core/src/project-format/version.test.ts, packages/core/src/recipe/data-steps.ts, packages/core/src/recipe/columns-stack.ts, packages/core/src/project.ts, packages/core/src/operations/recipe-steps.ts, packages/core/src/operations/recipe-stack.ts, packages/core/src/operations/source-columns.ts, packages/core/src/project-format/parse.ts, packages/core/src/project-format/version.ts, apps/web/src/steps/data/RecipeList.tsx, apps/web/src/steps/data/preparation.ts, apps/web/src/steps/data/Recipe.tsx, apps/web/src/steps/data/FilterRows.tsx, packages/core/src/operations/recipe-filter.ts, packages/core/src/recipe/order.test.ts, packages/core/src/recipe/columns-stack.test.ts, packages/core/src/recipe/data-steps.test.ts, packages/core/src/operations/recipe-steps.test.ts, packages/core/src/operations/recipe-steps-regressions.test.ts, packages/core/src/project-format/parse-v2-refusals.test.ts | contracts, packages/core/src/project-format/version.ts | packages/core/src/project-format/unknown-step-kind.test.ts | gpt-6.1-sol | running | foreman/ds-1b | unknown-kind tests and the existing order, operation, format and web recipe tests pass |
| c | M | packages/core/src/recipe/transforms.ts, packages/core/src/recipe/transform-parse.ts, packages/core/src/recipe/predicate-parse.ts, packages/core/src/recipe/transform-readers.ts, packages/core/src/shipped-data.ts, packages/core/src/assistant/compute.ts, packages/core/src/assistant/compute-parse.ts, packages/core/src/assistant/compute-schema.ts, packages/core/src/recipe/transforms.test.ts, packages/core/src/assistant/compute.test.ts, packages/core/src/shipped-data.test.ts | contracts, packages/core/src/assistant/compute.ts | | gpt-6.1-terra | merged | foreman/ds-1c | the existing shipped-data and compute tests pass unchanged, plus transforms.test.ts |

#### Lane a brief

- Goal: move everything kind-specific about filter, summarize, sort and stack into `recipe/kinds/<kind>.ts`, and make every per-kind switch call through `STEP_KINDS` / `kindOf`, with no behavior change.
- Interface: implement the four `StepKind` objects in the scaffold's stubs (contracts above). Each kind module adapts the existing helpers rather than copying them: `filterPredicate` (`recipe/filter.ts`), `sortRows` (`recipe/sort.ts`), `stackRows`, `stackedColumns`, `stackedFields` (`recipe/stack.ts`), `summarizeTransform`, `summaryField`, `groupIdentityField` (`recipe/summarize.ts`), and moves in the per-kind bodies of: `stepLabel` (`labels.ts:70-84`, plus `summaryText`, `sortKeyText`), `namedColumns` (`broken.ts:20-31`), `stepOutputs` (`broken.ts:44-47`), the four column checks (`step-fields.ts:17-63`), `renamedStep` and `renamedCondition` (`rename-column.ts:88-131`), the four `is*Fields` (`project-format/recipe-step.ts:14-58`), and `summarizeRows` (`run.ts:47-58`).
- Behavior, per caller (each becomes a loop over steps calling the kind):
  - `runRecipe` (`run.ts`): `kindOf(step).run(rows, step, { source, sourceKey, stackKeys: new Set() })`; call `checkStepOrder(steps)` from `recipe/order.ts` first for the one-summary rule (same sentence, now thrown before any step runs).
  - `stepLabel`: `kindOf(step).label(step, valueText)`; `ValueText` is the type from `kinds/types.ts` (the scaffold re-exports it from `labels.ts`). The scaffold already moved `conditionText` and `AS_STORED` to `recipe/condition-text.ts` (read-only to you), so `kinds/filter.ts` imports it there and `labels.ts` never cycles with the registry. Keep `KIND_NAMES` in `labels.ts` as the scaffold wrote it.
  - `stepColumns` (`broken.ts`): `kindOf(step).reads(step)`. `brokenSteps` adds `kindOf(step).writes(step, context)` after each step. `writes` for a non-count summary is `[field]` (the measure keeps the field's name), which `brokenSteps` did not add before: the only observable difference would be a later step reading a broken summary's measure no longer also listed broken; if any existing test asserts the old listing, keep the old behavior and report it.
  - `checkRecipeFields` (`step-fields.ts`): walk `kindOf(step).after(...)` from the source's columns; `after` throws today's sentences. A stack's `after().columns` includes its identity field (as `run`'s rows do), where the old check did not: a later step may now read `_studioStack`; report it.
  - `writtenColumns` (`last-good-rows.ts:38-43`): `kindOf(step).writes(step, context)`.
  - `renamedRecipe` (`rename-column.ts:137-144`): `kindOf(step).renamed(step, rename, { source, stackKeys: keys })`, carrying stack keys between steps as today; use `renamedName` from `kinds/types.ts` in both the kinds and `rename-column.ts`'s spec renames (delete the local `renamed` and the local `Rename` type).
  - `isRecipeStep` (`recipe-step.ts`): envelope check as today, then `isStepKind(value.kind) && STEP_KINDS[value.kind].isFields(value)`.
  - `stackedShape` (`prepare-spec.ts:47-62`): walk the steps before the summary through `kindOf(step).after(...)`, collecting `writes` of each step into `written` and taking `identity` from the shape; `summaryOf`, `preparedFields`, `preparedIdentity` and the `unchanged` rule stay as they are (phase 2 extends them to derive steps).
- `after` per kind: filter and sort return `before` unchanged after checking reads; stack returns `stackedColumns(before.columns, step).columns`, `stackedFields(before.fields ?? {}, step, identity, valueType)` with `valueType = fieldType(context.source, step.columns[0], before.fields)` (as `prepare-spec.ts:57` does today) and `identity`; summarize returns columns `[...groupby, summaryField(source, step), groupIdentityField(source)]`, fields as `preparedFields` builds them on its non-`unchanged` path (`prepare-spec.ts:72-81`, with `before.fields` in place of `stacked.fields`), identity `groupIdentityField(source)`.
- Entry points: every caller listed above. Search for any other `switch (step.kind)` or `case 'filter'`-style switch over recipe kinds in `packages/core/src` and `apps/web/src` and cover it if it is in your owned files; report any outside them. The `kind === ...` checks that are cross-step rules (`project.ts`, `data-steps.ts`, `columns-stack.ts`, `operations/recipe-steps.ts`, `operations/recipe-stack.ts`, `operations/source-columns.ts`, `parse.ts`, `Recipe.tsx`) are lane b's; `legacy.ts` and `chart-types/assign.ts` and `operations/columns.ts` and `StackColumns.tsx` stay as they are (they read one kind's fields, not dispatch).
- Invalid inputs: a saved step with an unknown kind reaches `isRecipeStep` and gets `false` (never a throw); a step whose kind fields are wrong gets `false`. A stack whose folded columns are of different types keeps today's behavior.
- Mutations the tests must catch: `stack.after` leaving out the identity column; `summarize.reads` leaving out `field` for a non-count summary; `filter.isFields` accepting a step without `match`; `renamed` on a filter not renaming inside values when the condition column is in `stackKeys` (existing `rename-column` tests).
- Decisions already made: the registry adapts existing helper modules (`filter.ts`, `sort.ts`, `stack.ts`, `summarize.ts`) instead of moving their code. No behavior change is intended; the existing suite is the spec.
- Out of scope: the derive kind, `period`, cross-step placement rules, `prepare-spec.ts` beyond `stackedShape`, web files.
- Done when: `bun run test -- --project core packages/core/src/recipe packages/core/src/project-format packages/core/src/prepare-spec.test.ts packages/core/src/rename-column.test.ts packages/core/src/last-good-rows.test.ts packages/core/src/operations` passes (list the exact files that exist), and `bun run typecheck` and `bun run lint` pass.

#### Lane b brief

- Goal: move every cross-step rule into `recipe/order.ts` and have its callers use it; replace the two web `KIND_NAMES` records with `labels.ts`'s; refuse unknown step kinds in saved files by who wrote them.
- Interface: implement the stubs in `recipe/order.ts` (contracts above); the implemented predicates there stay as written. Add `isNewerVersion(writtenBy: string, current: string): boolean` to `project-format/version.ts`.
- Behavior:
  - `summaryInsertIndex` and `filterInsertIndex` move from `recipe/data-steps.ts:36-54` unchanged; `data-steps.ts` imports them. `columnsStackInsertIndex` is `columns-stack.ts:15-18`'s `insertionIndex`; `withColumnsStack` uses it and `isColumnsStack` from `order.ts`. `dataStackInsertIndex` is `operations/recipe-stack.ts:78-86`'s `withNewDataStack` index. `sortInsertIndex` is the index `withSortStep` computes for a new sort (`operations/recipe-steps.ts:84-121`, with `sortsSummaryOutput`); `withSortStep` keeps its signature and calls it. `moveRefusal` moves from `operations/recipe-steps.ts:167-181` unchanged; `recipe-steps.ts` and `RecipeList.tsx` import it from `order.ts`.
  - `updateSpec` (`project.ts:94-96`) uses `reshapesRows(project.recipe)`. `dropsHiddenColumnLate` (`operations/source-columns.ts:118-120`) uses `isColumnsStack`-style ownership plus `step.kind === 'stack'` through a named rule in `order.ts` only if you add one there; otherwise leave it and report (phase 2 adds derive to it). `checkRecipe` (`project-format/parse.ts:20-25`) uses `checkStepOrder`. `summaryConflict` (`apps/web/src/steps/data/Recipe.tsx:39`) uses `groupsRows`.
  - `RecipeList.tsx:21-26` and `preparation.ts:114-119` drop their `KIND_NAMES` and import `KIND_NAMES` from `@openstudio/core/recipe/labels`. `FilterRows.tsx` and `operations/recipe-filter.ts` import `filterInsertIndex` from `order.ts`.
  - Unknown kinds: `checkV2Fields` passes `writtenBy` to `checkRecipe`. Before the shape check, `checkRecipe` finds the first step that is a plain object whose `kind` fails `isStepKind`: when `isNewerVersion(writtenBy, APP_VERSION)` it throws `new NewerProjectError(writtenBy)`, else `ProjectFormatError('The recipe has a step of unknown kind “<kind>”.')` with the kind as given (`String(kind)` for non-strings). Then today's shape check and one-summary check run.
  - `isNewerVersion`: both read as `<major>.<minor>.<patch>` (a `-prerelease` or `+build` suffix ignored); compare numerically; false when either does not read.
- Entry points: every caller named above; search for other uses of the moved functions (`grep -rn "filterInsertIndex\|moveRefusal\|withSortStep\|withColumnsStack"` across `packages` and `apps`) and update each import in your owned files. Version 1 files go through `migrate-v1.ts`, which never produces an unknown kind; leave it.
- Invalid inputs: `writtenBy` missing is already refused before `checkRecipe`; a non-semver `writtenBy` ("dev") gives the unknown-kind sentence; a step that is not an object keeps today's invalid-recipe sentence; `kind` missing (undefined) gives "unknown kind “undefined”".
- Mutations the tests must catch: comparing versions as text ("0.10.0" < "0.9.0"); throwing `NewerProjectError` for an equal `writtenBy`; running the unknown-kind check after the shape check (the newer-file case then gets the invalid-recipe sentence).
- Tests you may edit: move the tests of moved functions to `recipe/order.test.ts` only by updating imports in the existing test files you own (`columns-stack.test.ts`, `data-steps.test.ts`, `operations/recipe-steps.test.ts`); add `recipe/order.test.ts` only for cases no existing test covers.
- Decisions already made: behavior-neutral except the new unknown-kind refusal. Exported names in `order.ts` are fixed by the contracts.
- Out of scope: derive tail rules (phase 2), kind modules, labels other than the `KIND_NAMES` import.
- Done when: `bun run test -- --project core packages/core/src/project-format packages/core/src/recipe packages/core/src/operations packages/core/src/project.test.ts` (list the exact files) and `bun run test -- --project web-browser apps/web/src/steps/data/recipe-list.browser.test.tsx apps/web/src/steps/data/filter-rows.browser.test.tsx --maxWorkers=4` (find the files that exercise RecipeList, FilterRows and Recipe and list them) pass, and `bun run typecheck` and `bun run lint` pass.

#### Lane c brief

- Goal: one column model and one per-transform parser for OpenChart transforms, used by shipped data and `compute_rows`, so phase 2's derive step reads transforms the same way. No behavior change.
- Interface: implement `recipe/transforms.ts` and `recipe/transform-parse.ts` (contracts above).
- Behavior:
  - `transformReads` merges `shipped-data.ts:75-95` (`transformInputs`, `summaryInputs`, `predicateColumns`) and `compute.ts:82-122` (`predicateReferences`, `references`), keeping `compute.ts`'s paths and numeric flags exactly. A window `rank`'s field is read with `used: false` (shipped data skipped it; `compute_rows` still checks it exists, as today). Density, which only shipped data sees, reads its field and groupby.
  - `transformWrites` merges `transformOutputs` (`shipped-data.ts:97-106`) and `outputs` (`compute.ts:124-160`), with `compute.ts`'s field and type rules; density writes `as ?? ['value', 'density']`.
  - `columnsAfterTransform` is the name-level part of `columnsAfter` (`compute.ts:162-186`): aggregate keeps its groupby, fold drops folded columns, writes are added. `compute.ts` keeps its typed `Column` map, built from `transformWrites` and `columnsAfterTransform`.
  - `shipped-data.ts` uses `transformReads(...).filter(({ used }) => used).map(({ field }) => field)` and `transformWrites(...).map(({ name }) => name)`; delete the old local functions.
  - `transform-parse.ts` takes the per-transform parser out of `compute-parse.ts` (`transform`, `predicate`, `calculate`, `sort`, `summaries`, `binParameters`, `analytic` and their readers, `ARITHMETIC`, `AGGREGATES`, `ANALYTICS`, `TIME_UNITS`, `RELATIVE_TIME_UNITS`), with `parseTransform(value, path, keys)` refusing a value without exactly one key from `keys` with today's sentence (“<path>” must contain exactly one supported transform key.). `compute-parse.ts` keeps `parseComputeInput`, calling `parseTransform(step, \`transforms[${i}]\`, TRANSFORM_KEYS)`. `ComputeTransform` in `compute.ts` becomes an alias of `ParsedTransform`. `compute-schema.ts` imports the constants from `transform-parse.ts` and keeps exporting `TRANSFORM_SHAPES`.
  - Keep the boundary rule noted at `compute-parse.ts:79`: core's boundary check reads the quoted key 'window' as the browser global, so key lists are object keys (the scaffold already does this) and no string literal 'window' appears.
- Entry points: `shippedData` and its callers (CSV, embed, publish); `computeRows`; `parseComputeInput`; `COMPUTE_TOOL`. Search for other importers of the moved constants (`grep -rn "compute-parse" packages apps`) and update each.
- Invalid inputs: everything `parseComputeInput` refuses today keeps its exact sentence and path (the compute tests pin them).
- Mutations the tests must catch: dropping `used: false` handling so shipped data ships a rank's dummy field; a calculate's `field2` missing from reads; an aggregate's `columnsAfterTransform` keeping non-groupby columns. Write `recipe/transforms.test.ts` with one case per transform key for reads, writes and columns-after (whole arrays), and confirm the mutations fail there or in the existing tests.
- Decisions already made: phase 2 adds `downsample` to the model and the parser after the engine release; leave it out now.
- Out of scope: the derive operation, schemas for a derive subset, any behavior change to `compute_rows`.
- Done when: `bun run test -- --project core packages/core/src/recipe/transforms.test.ts packages/core/src/shipped-data.test.ts packages/core/src/assistant` (list the exact files) passes with the existing tests unchanged, and `bun run typecheck` and `bun run lint` pass.

### Phase 2: summary period and the derive step in core

Depends on: phase 1
Demo: `bun run test -- --project core packages/core/src/operations/recipe-derive.test.ts packages/core/src/recipe`: a 945-row monthly project with `recipe.derive` thinning to 250 points prepares 250 rows; "mean of Rate by Date (quarter)" groups by UTC quarter starts.

Waits for the engine release carrying E1 to E3. Lanes and briefs are written while phase 1 runs.

### Phase 3: recipe list, assistant, MCP, evaluation and performance

Depends on: phase 2
Demo: in the editor with a stubbed model, the assistant thins a 945-row monthly series; the recipe list shows "Derived: thinned to 250 points", Prepared rows shows 250, and Remove restores 945.

## Log

- 2026-12-04: plan critique skipped (RFC reviewed by devil's-advocate 2026-12-03 and folded in).
- oc-window turn 1: rank changed to an adjacent-row rule broke today's results for mixed null/0 columns; sent back to keep the first-earlier-String-equal rule via a Map. Date-precedence mutation was uncaught; test added.
- oc-window lane review: five findings accepted (non-finite sum/mean, split `frameAggregate`, `Spec error:` wording with the bad value, doc blocks, tie keys only with a rank op); fixes running.
- oc-time lane review: five findings accepted (negative numeric text read as dates by downsample, a contract wording error; `transform[i]` validation wording; quarter-start test gap shown by a surviving mutation; `extractTimeUnit` split; doc blocks); fixes running.
- 1/c: `chartColumns` now lists an aggregate's or window's measure reads before its groupby (compute's order). Accepted: only the first-named missing column in the embed and source-reading refusals changes, and only for authored `spec.transform` with several columns missing at once.
- 1/c: `transform-parse.ts` at 419 lines sent back to split into `predicate-parse.ts` and `transform-readers.ts` (added to lane c's Owns).
- 1/b: `parse-v2-refusals.test.ts` pinned the old invalid-recipe sentence for an unknown kind ('pivot'); the plan changes it on purpose, so the file joins lane b's Owns to update that one case.
- OpenChart 9.11.0 released 2026-12-04 with E1 to E4 (oc-window and oc-time merged on OpenChart main, gate green).
- 1/c lane review: five accepted (compute_rows order for rewritten names, unknown transform key crashed shipped data, duplicated readers, `units` parameter, subset parse dropped out-of-subset keys); fixed in 8c40dc7, merged.
- 1/a lane review: identity column read made `brokenSteps` disagree with `checkRecipeFields` and froze the recipe; `checkRecipeFields` dropped source field metadata and could throw TypeError; prepare-spec walk now uses `groupsRows`. Fixed, merged.
- Contract gaps for phase 2: two per-kind checks remain outside `recipe/kinds/`: the stack's rename-key rule in `rename-column.ts` and the stack identity in `brokenSteps` (`broken.ts`). The StepKind contract has no hook for either; phase 2's scaffold adds one (an identity member and a stack-keys-after-rename member) or accepts them.
- 1/b lane review: parse accepted a recipe with holes (`Array.isArray` in place of `isPlainObjectList`); duplicated `MANAGED_IN_COLUMNS`; version tests in `order.test.ts`; unguarded `dataStackInsertIndex`; stale `NewerProjectError` doc. Fixes running.
