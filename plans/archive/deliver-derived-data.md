# Plan: Derived data (RFC 25)

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.1.4/shared/scripts/plan_graph.py
Started: 2026-12-04. Timebox: none. Landing branch: deliver/derived-data (worktree /Users/riley/Projects/openstudio-derived-data).
Gate: `bun run lint && bun run typecheck && bun run test && bun run test:server && bun run test:e2e && bun test scripts/assemble-deploy.test.ts && WORKERS_CI_BRANCH=main PUBLIC_POSTHOG_KEY=phc_ci_probe bun run build:deploy && bunx playwright test -c apps/site/playwright.routes.config.ts`. Filtered tests: `bun run test -- --project core <files>` (or `--project web-browser <files> --maxWorkers=4`). Typecheck: `bun run typecheck`.
Runner: plain commands.
Worktree setup: `bun install --frozen-lockfile`.
Lanes run through foreman on Codex (gpt-6.1-sol for judgment lanes, gpt-6.1-terra for settled ones), never gpt-6.2. Delegates leave work uncommitted; the orchestrator reviews, commits on the lane's `foreman/<name>` branch, runs `check-lane`, and gets an opus `ce:code-reviewer` lane review before merging.
Progress: done 2026-12-05; phases 1 to 4 tagged, final and fix reviews fixed, merged to main.

Product plan: `plans/archive/25-derived-data.md`. Technical RFC: `plans/archive/technical/25-derived-data.md` (both reviewed 2026-12-03). This plan keeps the RFC's decisions and adds lanes.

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
- Operations: `recipe.derive` throws `OperationInputError` for parse errors (naming the field path and value), `OperationRefusedError` for a hidden column, an `id` naming no derive step, or renaming an output the chart encodes, and passes the step kind's `ProjectFormatError` through as is for an unknown column, a taken, blank or reserved output name (as `recipe.stack` does; `apply.ts` shows it). Messages are shown as is.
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
| oc-time | E1, E2 | gpt-6.1-sol | merged, released in 9.11.0 |
| oc-window | E3, E4 | gpt-6.1-terra | merged, released in 9.11.0 |

## Phases

### Phase 1: step-kind registry, order rules, shared transform model (behavior-neutral)

Scaffold: 0dd1ce3
Tag: derived-data-phase-1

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
| b | M | packages/core/src/recipe/order.ts, packages/core/src/project-format/version.test.ts, packages/core/src/recipe/data-steps.ts, packages/core/src/recipe/columns-stack.ts, packages/core/src/project.ts, packages/core/src/operations/recipe-steps.ts, packages/core/src/operations/recipe-stack.ts, packages/core/src/operations/source-columns.ts, packages/core/src/project-format/parse.ts, packages/core/src/project-format/version.ts, apps/web/src/steps/data/RecipeList.tsx, apps/web/src/steps/data/preparation.ts, apps/web/src/steps/data/Recipe.tsx, apps/web/src/steps/data/FilterRows.tsx, packages/core/src/operations/recipe-filter.ts, packages/core/src/recipe/order.test.ts, packages/core/src/recipe/columns-stack.test.ts, packages/core/src/recipe/data-steps.test.ts, packages/core/src/operations/recipe-steps.test.ts, packages/core/src/operations/recipe-steps-regressions.test.ts, packages/core/src/project-format/parse-v2-refusals.test.ts | contracts, packages/core/src/project-format/version.ts | packages/core/src/project-format/unknown-step-kind.test.ts | gpt-6.1-sol | merged | foreman/ds-1b | unknown-kind tests and the existing order, operation, format and web recipe tests pass |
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

Scaffold: b93f706
Tag: derived-data-phase-2

Depends on: phase 1
Demo: `bun run test -- --project core packages/core/src/recipe packages/core/src/prepare-derive.test.ts packages/core/src/operations/data-recipe.test.ts`: a 945-row monthly project whose recipe ends in a derive step thinning to 250 points prepares 250 rows with the derived fields in `spec.fields`; "Summarized: mean of Rate by Date (quarter)" groups by UTC quarter starts. The `recipe.derive` operation lands in phase 3 (it needs the kind, the order rules and prepared fields together).

Scaffold (orchestrator, after the phase 1 tag and the 9.11.0 publish):
- Bump `@opendata-ai/openchart-*` to 9.11.0 in the root catalog and `bun install`.
- `recipe/types.ts`: `SummaryPeriodUnit = 'year' | 'quarter' | 'month' | 'week' | 'day'`; `SummarizeStep.period?: { field: string; unit: SummaryPeriodUnit }`; `DeriveTransform = CalculateTransform | WindowTransform | JoinAggregateTransform | BinTransform | DownsampleTransform`; `DeriveStep { kind: 'derive'; transform: DeriveTransform }` in the `RecipeStep` union. `Preparation.summary` (`recipe/legacy.ts`) gains `period?`.
- `kinds/types.ts`: `STEP_KIND_NAMES` gains `'derive'`. `StepKind` gains `columns(step, before: ColumnSet, context): ColumnSet`, the never-throwing column walk (what `after().columns` would be, without its checks), and `fieldNames: readonly string[]`, the kind's saved field names. The scaffold implements both for the four existing kinds (`after` builds its columns on `columns`), and `brokenSteps` walks `columns` instead of a grow-only set, which removes its `kind === 'stack'` check and the false `taken` after a summary (boundary review item 3). `kinds/derive.ts` is a stub registered in `STEP_KINDS`; `KIND_NAMES.derive = 'Derived'`.
- Saved fields from a newer writer (boundary review item 4): `checkRecipe` refuses a known-kind step carrying a key outside the envelope and its `fieldNames` with `NewerProjectError(writtenBy)` when the writer is newer; from an equal, older or unreadable writer the extra key is ignored as today. Tests in `version.test.ts`.
- `transform-parse.ts`: `TransformKey` gains `'downsample'`; `ROW_PRESERVING_KEYS` gains it; `TRANSFORMS` object gains the key; the parser's downsample branch is a stub. `compute_rows` gains `downsample` too (so the model can preview a thinning with the same transform it then saves); the scaffold adds a placeholder `TRANSFORM_SHAPES` entry for it that lane b completes.
- `broken.ts`: `BrokenStep` gains `taken: string[]` (output names the source now holds); `missing` and `taken` are never both empty. Existing producers set `taken: []`. Its core consumers (`operations/source-reading.ts` `checkSteps`, `replace-notice.ts`) are lane b's to make read `taken` (boundary review item 11); the web `brokenText` is phase 3's.
- `order.ts` stubs: `isDerive(step)` (implemented), `tailStart(recipe): number` (index of the first derive step, or `recipe.length`), `deriveInsertIndex(recipe): number`, and `DERIVE_TAIL = 'Derived steps come last in the recipe.'`.
- `prepare-spec.ts`: `summaryOf` keeps `period` (one line), so a period change is not `unchanged`.
- Compile fixes for the new union member anywhere a `Record<RecipeStep['kind'], …>` or exhaustive switch needs one; behavior for derive there is a stub that throws `notImplemented`.

Test cases (scaffold, read-only to lanes):
- `describeStepKind(deriveKind, …)` for a calculate, a window running sum, a joinaggregate share, a bin and a downsample (`kinds/kinds.test.ts`).
- `describeStepKind(summarizeKind, …)` gains a mean with `period: { field: 'Date', unit: 'quarter' }` and `optional: ['period']`.
- Unknown-kind tests stay; `'derive'` is now a known kind, so the "unknown kind “derive”" example in `version.test.ts` switches to `'pivot'` in the scaffold.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/recipe/summarize.ts, packages/core/src/recipe/run.test.ts, packages/core/src/recipe/kinds/summarize.ts, packages/core/src/recipe/data-steps.ts, packages/core/src/operations/data-recipe.ts, packages/core/src/operations/data.ts, packages/core/src/recipe/summarize-period.test.ts, packages/core/src/operations/data-recipe.test.ts, packages/core/src/recipe/data-steps.test.ts | contracts, packages/core/src/recipe/legacy.ts | packages/core/src/recipe/kinds/kinds.test.ts | gpt-6.1-sol | merged | foreman/ds-2a | period tests, the summarize kind cases and the existing data-step tests pass |
| b | L | packages/core/src/recipe/kinds/derive.ts, packages/core/src/recipe/broken.ts, packages/core/src/recipe/kinds/stack.ts, packages/core/src/prepare-spec.ts, packages/core/src/project.ts, packages/core/src/last-good-rows.ts, packages/core/src/recipe/step-fields.ts, packages/core/src/operations/source-reading.ts, packages/core/src/replace-notice.ts, packages/core/src/recipe/kinds/derive.test.ts, packages/core/src/prepare-derive.test.ts | contracts, packages/core/src/recipe/order.ts, packages/core/src/recipe/transforms.ts | packages/core/src/recipe/kinds/kinds.test.ts | gpt-6.1-sol | merged | foreman/ds-2b | derive kind cases (downsample ones after lane d), prepare-derive tests and the existing prepare, broken and shipped-data tests pass |
| c | M | packages/core/src/recipe/order.ts, packages/core/src/operations/recipe-steps.ts, packages/core/src/operations/recipe-stack.ts, packages/core/src/operations/source-columns.ts, packages/core/src/recipe/columns-stack.ts, packages/core/src/project-format/parse.ts, packages/core/src/recipe/order.test.ts, packages/core/src/operations/source-columns.test.ts, packages/core/src/project-format/parse-v2-refusals.test.ts | contracts | | gpt-6.1-terra | merged | foreman/ds-2c | order tests and the existing order, operation, source-column and format tests pass |
| d | M | packages/core/src/recipe/transforms.ts, packages/core/src/recipe/transform-parse.ts, packages/core/src/assistant/compute.ts, packages/core/src/assistant/compute-parse.ts, packages/core/src/assistant/compute-schema.ts, packages/core/src/assistant/compute.test.ts, packages/core/src/recipe/transforms.test.ts, packages/core/src/shipped-data.test.ts, packages/core/src/assistant/compute-regressions.test.ts | contracts | | gpt-6.1-terra | merged | foreman/ds-2d | transforms and compute tests and the existing shipped-data tests pass |

#### Lane a brief (phase 2)

- Goal: a summarize step can group a date column by a calendar period, read as UTC, labelled "(quarter)", through the summarize kind and `data.setSummary`.
- Interface: `summarizeTransform(step, source)` returns `{ transforms: Transform[]; outputField }` (an array: the period's `timeUnit` first, then the aggregate). Callers in your files update.
- Behavior:
  - With `period`, `summarizeTransform` puts `{ timeUnit: UNIT[period.unit], field: period.field, as: period.field, utc: true, output: 'start' }` before the aggregate, where `UNIT = { year: 'year', quarter: 'yearquarter', month: 'yearmonth', week: 'yearweek', day: 'yearmonthdate' }`. Check OpenChart 9.11.0's `TimeUnitTransform` for which units honor `output: 'start'` and say in the hand-off if any of these does not.
  - Summarize kind: `isFields` accepts `period` absent, or an object whose `field` is a string in `groupby` and `unit` is one of the five; refuses anything else (including extra keys). `reads` unchanged (period.field is already in groupby). `after` additionally refuses a period field that is not a date column: `ProjectFormatError('Group by a period only on a date column.')`, using `before.fields?.[field]?.type` when present and `inferField` over the source column otherwise; the period field's metadata becomes `{ ...before, type: 'date' }`. `run` runs both transforms; the identity JSON includes the transforms array. `label`: "Summarized: mean of Rate by Date (quarter) and Region": the period's field gets " (<unit>)" and groupby joins with ", " except a summary with a period joins its last two with " and " — check the existing label tests and keep today's text for summaries without a period exactly. `renamed` renames `period.field` too.
  - `data-steps.ts`: `dataStepsView` carries `period`; `withDataSteps`'s `unchanged` check compares `period`; the new step keeps it.
  - `data.setSummary` input (`operations/data.ts`) accepts `period: { field, unit }` with the same validation as `isFields`, refusing with `OperationInputError` naming the path and value. `summaryLabel` adds " (quarter)" after the period field; `preparationLabel` treats a period change as a summary change.
- Entry points: `summarizeTransform` callers (grep packages and apps), `data.setSummary`, `data.applyPreparation` if it carries summaries, the saved-file check through `isFields`.
- Invalid inputs: a period on a column not in `groupby`, an unknown unit, a non-date period column (prepare refuses with the sentence above; `data.setSummary` surfaces it as the operation refusal it is today for prepare errors).
- Mutations the tests must catch: dropping `utc: true` (a `TZ`-sensitive case must fail: a row `2024-04-01` in a negative-offset zone lands in Q1 without it; run that test under `TZ=America/Los_Angeles` via `process.env.TZ` set before the engine reads dates, or construct the case so local reading crosses a quarter); dropping `output: 'start'`; `unchanged` ignoring `period`; `renamed` skipping `period.field`.
- Tests: `recipe/summarize-period.test.ts` with whole grouped rows per unit (year, quarter, month, week, day) on one fixture, exact labels, and the refusals; `data-recipe.test.ts` cases with and without `period`, asserting the exact undo label.
- Out of scope: order rules, the derive kind, any UI.
- Done when: `bun run test -- --project core packages/core/src/recipe packages/core/src/operations/data-recipe.test.ts packages/core/src/operations/data.test.ts packages/core/src/project-format` (list the exact files) passes apart from the scaffold's derive kind cases, and `bun run typecheck` and `bun run lint` pass.

#### Lane b brief (phase 2)

- Goal: the derive step kind, and derived columns reaching prepared rows, `spec.fields`, table columns and the broken-step check.
- Interface: implement `deriveKind` (`kinds/derive.ts`, including `columns` and `fieldNames: ['transform']`). The transform model and parser changes (downsample, E3, E1, exhaustiveness) are lane d's; read `transforms.ts` and call it.
- Behavior:
  - `deriveKind.isFields`: `transform` parses with `parseTransform(step.transform, 'transform', ROW_PRESERVING_KEYS)` without throwing, the parsed transform deep-equals the stored one (so stray keys inside the transform are refused: boundary review item 7), and the step has no keys besides `transform`. Never throws (catch the parser's `OperationInputError` only).
  - `reads`: `transformReads(transform, 'transform')`, every read with `used` true or false, deduplicated in order. `writes`: `transformWrites(transform)` names (downsample writes none).
  - `after`: a read missing from `before.columns` throws `ProjectFormatError('<Column> is missing. Derived steps read only columns that exist at their place in the recipe.')`; a write already in `before.columns` throws `ProjectFormatError('<Name> is already a column. Choose another name.')`. Columns: `columnsAfterTransform(before.columns, transform)` (downsample: unchanged). Fields: `before.fields` plus, for each write, `{ type: write.type }` when `transformWrites` gives a type, else `{ type: 'number' }` (every row-preserving output here is numeric: calculate arithmetic, window and joinaggregate ops, bin bounds); if the parser allows a calculate op that yields text, use `'text'` for it and say so. Identity: `before.identity` unchanged (no derive step writes one; downsample keeps identity fields on the rows it keeps).
  - `run`: `runTransforms(rows, [transform])` from the engine.
  - `label` (exact): calculate "Derived: Margin = Revenue − Cost" (operator symbols from `OPERATOR_SYMBOLS`-style mapping: + − × ÷; other ops "Derived: <as> = <op>(<field>[, <field2 or value>])"); window cumulative sum "Derived: running total of Sales by Region" (no " by" without groupby); frame mean "Derived: 12-row rolling mean of Rate"; joinaggregate "Derived: sum of Sales by Region" ("<op> of <field> by <groupby>", no " by" without groupby); bin "Derived: Age in 10 bins" (maxbins, or "in bins of <step>"); downsample "Derived: thinned to 250 points per Company" ("per" part only with groupby). Several window or joinaggregate parts join with "; ". Put the label cases you choose in `derive.test.ts` and list them in the hand-off; the RFC's examples above are fixed.
  - `renamed`: every read field in the transform renamed with `renamedName`; writes keep names.
  - `brokenSteps` (the scaffold already walks `columns`): a derive step whose write is already in the walked columns at its position is broken with `taken: [names]` (`missing` may be empty). `source-reading.ts` `checkSteps` and `replace-notice.ts` read `taken` with sentences in their existing style ("Margin is now a source column" is the RFC's recipe-list wording; match it); a taken-only step must never produce "undefined" or an empty list in a sentence.
  - One walk (boundary review item 8): `checkRecipeFields` becomes, or delegates to, `recipeShape(source, recipe, fields, sourceKey): { shapes: StepShape[]; final: StepShape }` in `step-fields.ts`; `prepareSpec` uses its result for fields, identity, `available` and written columns instead of `stackedShape` and the non-`unchanged` branch of `preparedFields` (keep only the `unchanged` rule). `prepareSpec` calls `checkStepOrder(recipe)` before the `keepsBrokenSteps` early return (item 9).
  - `prepare-spec.ts`: derive steps sit after the summary. Walk the steps after the summary (or all steps when there is none, continuing the stacked walk) through `after`, starting from the summary's shape when there is one (build it with the summarize kind's `after` from the stacked shape, keeping the `unchanged` rule for `spec.fields`: when the summary is unchanged, start from `project.spec.fields` minus fields of derive outputs no longer written). `available` comes from the final shape minus hidden columns. `stacked.written` becomes every step's writes (stack, summary measure and derive outputs) for table columns, in recipe order. `preparedIdentity` uses the final shape's identity.
  - `project.ts` `updateSpec`: `reshapesRows` (lane c makes it count derive) already gates `sourceFields`; check nothing else in `project.ts` writes derived fields into `sourceFields`.
  - `last-good-rows.ts`: `writtenColumns` includes derive writes through `writes` already; confirm a broken derive step keeps the last good rows (`keepsBrokenSteps`) and test it.
- Entry points: `kindOf` callers, `prepareSpec`/`prepareProject`, `brokenSteps` and its UI callers (they read `missing`; leave UI to phase 3), `shippedData` (follows `spec.data`, no change expected: confirm with a test that CSV rows of a thinned project are the thinned rows).
- Mutations the tests must catch: `after` not refusing a taken name; `brokenSteps` ignoring `taken`; `brokenSteps` flagging a name a summary dropped as taken; prepare leaving derived fields out of `spec.fields`; `isFields` accepting a transform with a stray key.
- Tests: `kinds/derive.test.ts` (labels, refusals, rename, isFields with each bad field), `prepare-derive.test.ts`: the demo (945 monthly rows → 250 prepared rows, whole `spec.fields`), a table chart whose columns gain a derived column, a summary then a derive step (fields and identity), a broken derive step after Replace data adds its output name (last good rows kept), CSV of a thinned project.
- Out of scope: placement rules (`order.ts`), the transform model and parser (lane d), the `recipe.derive` operation, UI.
- Done when: `bun run test -- --project core packages/core/src/recipe packages/core/src/prepare-derive.test.ts packages/core/src/prepare-spec.test.ts packages/core/src/shipped-data.test.ts packages/core/src/last-good-rows.test.ts` (list the exact files that exist) passes apart from lane a's period cases, and `bun run typecheck` and `bun run lint` pass.

#### Lane d brief (phase 2)

- Goal: the shared transform model and parser know OpenChart 9.11.0's additions (downsample, window frames and frame ops, UTC period starts and the new units), and a new transform key or op can no longer fall through silently.
- Interface: add `downsample`, E3's window `frame` and ops (`mean`, `sum`, `min`, `max`, `count`) and E1's `utc`, `output` and units (`yearquarter`, `yearweek`) to `transformReads`/`transformWrites`/`columnsAfterTransform`, `parseTransform` and `TRANSFORM_SHAPES`.
- Model hardening (boundary review item 5): both `transformReads` and `transformWrites` end with an explicit check per key and a `never` exhaustiveness check instead of falling through; unknown keys keep returning `[]` (pinned by `shipped-data.test.ts`). The per-op lists become `Record<WindowOp | AggregateOp, { numeric: boolean; used: boolean; type?: FieldType }>` tables so a new OpenChart op fails to compile. `analytic()` keeps `frame`. `parseTransform` ends with a `never` check, so a key without a branch cannot parse as a window. A timeUnit with `output: 'start'` writes `type: 'date'`.
- Downsample in the model: reads `x`, each `y`, and `groupby`; writes nothing; columns unchanged. Parser: `points` an integer ≥ 2 (check OpenChart's validation and match it), `x` a string, `y` a string or non-empty string list, `groupby` an optional string list; sentences in the parser's existing style.
- Entry points: `shippedData`, `computeRows`, `parseComputeInput`, `COMPUTE_TOOL` (its schema is model-facing: keep descriptions short and say frames count rows, "a 12-row mean over monthly data with gaps is not a 12-month mean"), and the derive kind (lane b), which calls `parseTransform(value, 'transform', ROW_PRESERVING_KEYS)` and `transformReads`/`transformWrites`.
- Mutations the tests must catch: a window `mean` marked non-numeric (a text column passes); `analytic()` dropping `frame`; `parseTransform` parsing a downsample as a window; `transformWrites` giving a timeUnit with `output: 'start'` type number; downsample `columnsAfterTransform` dropping columns.
- Tests: `transforms.test.ts` rows for downsample, a framed window mean, the new time units; `compute.test.ts` cases for a downsample preview and a rolling mean (whole result rows and columns) and their refusals with exact sentences.
- Out of scope: the derive kind, prepare, order rules.
- Done when: `bun run test -- --project core packages/core/src/recipe/transforms.test.ts packages/core/src/shipped-data.test.ts packages/core/src/assistant` (list the exact files) passes, and `bun run typecheck` and `bun run lint` pass.

#### Lane c brief (phase 2)

- Goal: derive steps form the recipe's tail, in every insert, move and saved file, and hidden columns stay out of them.
- Interface: implement `tailStart`, `deriveInsertIndex` (`recipe.length`) in `order.ts`; extend the existing rules.
- Behavior:
  - `reshapesRows` counts derive steps. `groupsRows` unchanged.
  - `checkStepOrder` also refuses a non-derive step after a derive step with `ProjectFormatError(DERIVE_TAIL)`, so saved files and `runRecipe` refuse it.
  - Every insert index stays at or before `tailStart`: `summaryInsertIndex`, `filterInsertIndex`, `columnsStackInsertIndex`, `dataStackInsertIndex` clamp to `tailStart(recipe)`; `sortInsertIndex` returns `tailStart` where it returned `recipe.length`, except a sort whose keys include a derive output goes at `recipe.length` (after the derive step that writes it). A sort placed in the tail is then a non-derive step after a derive step: make `checkStepOrder` allow a sort in the tail only when it reads a derive output written earlier in the tail, and say how in the hand-off.
  - `moveRefusal`: a derive step moves only within the tail and a non-derive step never into it (the tail sort above excepted), refusing with `DERIVE_TAIL`. The Columns-stack rule treats a derive step (and a tail sort) like the summary: it must sit after the stack. Today it refuses every move once a tail follows a Columns stack (boundary review item 1): `[columnsStack, summarize, d1, d2]` moving `d2` to 2 or `d1` to 3, and `[columnsStack, d1, d2]` moving `d2` to 1, must all be allowed.
  - `dropsHiddenColumnLate` (`operations/source-columns.ts`) counts derive steps, so hiding a column a derive step reads is refused with the existing sentence for steps that read it; check whether that sentence fits ("Salary is hidden. Show it before deriving from it." is the RFC's sentence for the operation, phase 3) and keep the existing one here.
  - Callers that insert (`recipe-steps.ts`, `recipe-stack.ts`, `columns-stack.ts`) keep using `order.ts` and need no change beyond what the clamp gives; check each with a recipe that has a tail.
- Entry points: every `order.ts` export's callers (grep packages and apps).
- Invalid inputs: a saved recipe `[derive, filter]` refused with `DERIVE_TAIL`; `[filter, derive, sort-on-derive-output]` accepted; `[derive, sort-on-source-column]` refused.
- Use `groupsRows` and `isDerive` for every kind test in `order.ts` (no raw `step.kind ===` checks for summary or derive).
- Mutations the tests must catch: the Columns-stack rule refusing moves within a tail after it; an insert index ignoring the tail; `moveRefusal` allowing a filter into the tail; `checkStepOrder` accepting `[derive, filter]`; `reshapesRows` ignoring derive.
- Tests: `order.test.ts` with whole recipes (step id order) for every insert index with and without a tail, every move case, the saved-file cases through `parseEnvelope` in `parse-v2-refusals.test.ts`, and a hide refusal in `source-columns.test.ts`. Build derive steps as plain typed objects (the kind module is lane b's; your tests must not run or prepare them, except the hide refusal, which reads `reads` — use `stepColumns` only if it does not reach the stub, else assert through `dropsHiddenColumnLate`'s public caller with a recipe whose derive step is validated by `isFields`, and report).
- Out of scope: the derive kind, prepare, labels, UI.
- Done when: `bun run test -- --project core packages/core/src/recipe/order.test.ts packages/core/src/recipe/columns-stack.test.ts packages/core/src/recipe/data-steps.test.ts packages/core/src/operations/recipe-steps.test.ts packages/core/src/operations/recipe-stack.test.ts packages/core/src/operations/source-columns.test.ts packages/core/src/project-format` (list the exact files) passes, and `bun run typecheck` and `bun run lint` pass.

### Phase 3: the derive operation, recipe list, assistant and MCP

Depends on: phase 2
Carry-in from the phase 1 boundary review: the Data step runs `runRecipe` during render with no catch (`apps/web/src/steps/data/Recipe.tsx:72-77`); once `runRecipe` can throw `DERIVE_TAIL` or a derive read error, the preview must check the recipe first and fall back to `project.spec.data` on a typed refusal (item 12). The web `brokenText` must read `taken`.
Carry-in from the lane 2/a review: in `apps/web/src/steps/data/preparation.ts`, `withSummaryOp` must keep `summary.period`, and `withGroupBy`/`withSummaryField` drop `period` when its field leaves `groupby`; `data.setSummary`'s assistant spec (`assistant/tool-specs/data.ts`) gains `period`. Stack keys stay typed text, so a period over a stacked date-header key keeps the "date column" refusal (decided, not in this RFC).

Demo: `bun run test -- --project core packages/core/src/operations/recipe-derive.test.ts`: `recipe.derive` thins a 945-row monthly project to 250 prepared rows with the notice "945 → 250 prepared rows"; the Data step's recipe list shows "Derived: thinned to 250 points" with Move and Remove (`recipe-list.browser.test.tsx`).

Scaffold: b69718d
Tag: derived-data-phase-3

Scaffold (orchestrator, after the phase 2 tag):
- `operations/recipe-derive.ts`: `DeriveInput { id?: string; transform: DeriveTransform }` and `recipeDeriveOperations` with one `recipe.derive` definition whose `parse`, `label` and `run` throw `notImplemented`; registered in `operations/registry.ts`.

Test cases (scaffold): none; each lane writes its own.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/operations/recipe-derive.ts, packages/core/src/operations/recipe-derive.test.ts, packages/core/src/operations/data-recipe.ts, packages/core/src/operations/data-recipe.test.ts, apps/web/src/styles/design-rules.test.ts, packages/core/src/recipe/kinds/derive.ts, packages/core/src/recipe/kinds/derive.test.ts | contracts, packages/core/src/recipe/kinds/derive.ts, packages/core/src/recipe/order.ts, packages/core/src/recipe/transform-parse.ts | | gpt-6.1-sol | merged | foreman/ds-3a | recipe-derive tests and the existing data-recipe, one-path and operation tests pass |
| b | M | apps/web/src/steps/data/RecipeList.tsx, apps/web/src/steps/data/Recipe.tsx, apps/web/src/steps/data/preparation.ts, apps/web/src/steps/data/preparation.test.ts, apps/web/src/steps/data/recipe-list.browser.test.tsx, apps/web/src/steps/data/broken-steps.browser.test.tsx, apps/web/src/steps/data/recipe.browser.test.tsx | contracts, packages/core/src/recipe/broken.ts, packages/core/src/recipe/labels.ts | | gpt-6.1-terra | merged | foreman/ds-3b | the named browser tests and preparation.test.ts pass |
| c | M | packages/core/src/assistant/tool-specs/recipe.ts, packages/core/src/assistant/tool-specs/data.ts, packages/core/src/assistant/tool-specs/structure-group.test.ts, packages/assistant/src/loop.ts, docs/agents.md, packages/core/src/evaluation/model-cases/quarterly-mean.json, packages/core/src/evaluation/model-cases/thin-points.json, packages/core/src/evaluation/model-cases/rolling-mean.json, packages/core/src/evaluation/model-cases/ratio-column.json, packages/core/src/evaluation/model-cases/reduce-resolution.json, packages/core/src/evaluation/model-cases/bend-line.json, packages/core/src/evaluation/fixtures/monthly-rate.studio.json, packages/core/src/evaluation/model-case.test.ts, packages/core/src/assistant/call-ref.test.ts | contracts, packages/core/src/operations/recipe-derive.ts | | gpt-6.1-terra | merged | foreman/ds-3c | assistant tool-spec tests, the evaluation case-file tests and the assistant package tests pass |

#### Lane a brief (phase 3)

- Goal: `recipe.derive` adds a derive step at the end of the tail, or edits one in place by id, and reports the prepared row count change.
- Interface: implement the scaffold's `recipeDeriveOperations` in `operations/recipe-derive.ts`; keep `DeriveInput`.
- Behavior:
  - `parse`: `id` an optional string; `transform` parsed with `parseTransform(value, 'transform', ROW_PRESERVING_KEYS)`, so parse errors are `OperationInputError` naming the path and value. No other keys.
  - `run`: without `id`, append `{ id: context.newId(), owner: 'data', kind: 'derive', transform }` at `deriveInsertIndex(recipe)` (the recipe's end; a tail sort that reads an earlier derive output stays after it). With `id`, replace that step's transform in place keeping its id; an `id` naming no step or a non-derive step is `OperationRefusedError` with a sentence in the style of `recipe-steps.ts`'s unknown-id refusal. A read of a hidden column is refused before preparing: `OperationRefusedError('Salary is hidden. Show it before deriving from it.')`. Unknown columns and taken output names come from the kind's `after` through `prepareProject` as `ProjectFormatError`; convert them to `OperationRefusedError` with the same sentence only if `apply.ts` would otherwise show the fixed sentence (check how `recipe.stack` surfaces its `ProjectFormatError`s and match it).
  - Notice: the arrow is text, so add `packages/core/src/operations/recipe-derive.ts` to the glyph rule's `allow` list in `apps/web/src/styles/design-rules.test.ts` (you may edit that one line). Return `{ project, notice: '945 → 250 prepared rows' }` (before → after `spec.data.length`, with the app's number formatting for thousands if one exists) whenever the count changes; no notice when it doesn't.
  - Label: "Add the step “Derived: …”" or, with `id`, "Edit the step “Derived: …”", using `stepLabel` on the new step.
  - "Restore all source rows" (`data.setPreparation` with `restore` in `data-recipe.ts`): confirm it clears derive steps with the other Data-owned steps, and test it.
- Entry points: the registry (`one-path.test.ts` requires a test per operation), `apply.ts`, MCP `change_chart` (relays `notice` already: `apps/api/src/mcp/change-tools.ts`), the assistant (lane c's spec).
- Mutations the tests must catch: appending before a tail sort; editing by id that creates a new id; the hidden-column check skipped; the notice missing or reversed; a taken name accepted.
- Tests (`recipe-derive.test.ts`), whole recipe and prepared rows for each transform kind (calculate, running total, framed rolling mean, joinaggregate share, bin, downsample on the 945-row monthly fixture → 250 rows), exact labels and undo labels, every refusal with its exact sentence, edit in place, a chart whose encoding uses a derived column, and Restore clearing derive steps.
- Out of scope: UI, assistant specs, docs.
- Done when: `bun run test -- --project core packages/core/src/operations/recipe-derive.test.ts packages/core/src/operations/data-recipe.test.ts packages/core/src/operations/one-path.test.ts` (and any operation tests you touch; list the exact files) passes, and `bun run typecheck` and `bun run lint` pass.

#### Lane b brief (phase 3)

- Goal: derive steps read correctly in the Data step's recipe list, and the Data step survives recipes the preview cannot run.
- Behavior:
  - `RecipeList.tsx`: a derive row shows its label ("Derived: thinned to 250 points"), Move up and Move down enabled only within the tail (already through `moveRefusal`; test it), and Remove. `EMPTY_HELP` gains "deriving": "Nothing has been changed. Stacking, filtering, sorting or deriving adds a step here that you can remove. The source rows are never changed." The broken line reads `missing` and `taken`: "Broken: Apple is missing", "Broken: Margin is now a source column", and both joined with "; " when a step has both; use `namesText` for lists ("Margin and Cost are now source columns").
  - `Recipe.tsx` preview (boundary item 12): when `runRecipe` (or `withDataSteps`) throws a typed refusal (`ProjectFormatError`), fall back to `project.spec.data` instead of crashing the step; anything else still throws.
  - `preparation.ts` (lane 2/a review): `withSummaryOp` keeps `draft.summary.period`; `withGroupBy` and `withSummaryField` drop `period` when its field leaves `groupby`.
- Seeding: derive steps have no control until RFC phase 4, so seed a project with derive steps through `renderStudio` (testing.md allows it when replaying steps is impractical); make the seeded recipe what `recipe.derive` would produce (owner `data`, at the tail). A period summary can be seeded the same way.
- Mutations the tests must catch: the broken line ignoring `taken`; Move down allowed out of the tail; the preview crashing on a recipe that `runRecipe` refuses; `withSummaryOp` dropping the period.
- Tests: `recipe-list.browser.test.tsx` (derive labels, moves, Remove restoring the source row count in Prepared rows, the empty sentence), `broken-steps.browser.test.tsx` (taken and missing lines), `recipe.browser.test.tsx` (preview fallback), `preparation.test.ts` (period kept and dropped).
- Out of scope: new controls, the operation, assistant.
- Done when: `bun run test -- --project web-browser apps/web/src/steps/data/recipe-list.browser.test.tsx apps/web/src/steps/data/broken-steps.browser.test.tsx apps/web/src/steps/data/recipe.browser.test.tsx --maxWorkers=4` and `bun run test -- --project web-node apps/web/src/steps/data/preparation.test.ts` pass, and `bun run typecheck` and `bun run lint` pass.

#### Lane c brief (phase 3)

- Goal: the in-app assistant and MCP agents can save a derive step and a period summary, and the evaluation set covers the four RFC cases and the two 2026-12-03 requests.
- Behavior:
  - `tool-specs/recipe.ts`: a `recipe.derive` spec. Model-facing and short: one row-preserving transform (calculate, window with optional frame, joinaggregate, bin, downsample), appended to the recipe's end or edited by `id`; frames count rows ("a 12-row mean over monthly data with gaps is not a 12-month mean"); `downsample.points` counts per series; outputs need new names. Reuse the `compute_rows` transform schema pieces (`assistant/compute-schema.ts`) for the transform so the two never drift; if they can't be shared without editing compute-schema.ts, say so.
  - `tool-specs/data.ts`: `data.setSummary` gains `period: { field, unit }` with the five units, field one of groupby.
  - `structure-group.test.ts`: the allowlist gains `recipe.derive`.
  - `packages/assistant/src/loop.ts` `SYSTEM_PROMPT` gains: "To keep a computed result, preview it with compute_rows, then save the same transform with recipe.derive, or data.setSummary with a period for grouping by time."
  - `docs/agents.md`: the MCP `change_chart` section documents `recipe.derive` and the summary period with one example each, and that thinning and grouping also shrink CSV downloads, "Get the data" and embeds.
  - Evaluation: a fixture project `monthly-rate.studio.json` (945 monthly rows from 1948-01 of a "Rate" series on a line chart, built with the app's own operations by a one-off script you run and do not commit; paste the script in the hand-off) and six cases: quarterly mean, thin to 250 points, 12-row rolling mean, a ratio column, and the two 2026-12-03 requests verbatim ("Reduce the data resolution. We only need about 250 points"; "Make the line bend between points"). Expectations use JSON pointers on the resulting project in the style of the existing cases.
- Mutations the tests must catch: the spec missing from the allowlist; `period` absent from the summary spec; a case file that doesn't parse.
- Out of scope: the operation itself (lane a; the spec references its name and input), UI.
- Done when: `bun run test -- --project core packages/core/src/assistant packages/core/src/evaluation` and the assistant package's tests (`bun run test -- --project` for it; list the exact files) pass, and `bun run typecheck` and `bun run lint` pass. Running the model cases against a real model is the orchestrator's, after merge.

### Phase 4: demo test, performance and the data principle

Depends on: phase 3
Scaffold: 9e65341 (no scaffold: the phase adds a test, a script and a doc edit)
Tag: derived-data-phase-4

Demo: in the editor with a stubbed model, the assistant thins a 945-row monthly series; the recipe list shows "Derived: thinned to 250 points", Prepared rows shows 250, the chart redraws, and Remove restores 945.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | S | apps/web/src/assistant/derived-data.browser.test.tsx, scripts/perf-derived-data.ts, plans/README.md | contracts, apps/web/src/test/assistant.ts | | gpt-6.1-terra | merged | foreman/ds-4a | the browser test passes and the perf script prints its timings |

#### Lane a brief (phase 4)

- Browser test (`apps/web/src/assistant/derived-data.browser.test.tsx`): import a 945-row monthly CSV the way a user would, then with the stubbed model from `apps/web/src/test/assistant.ts` answering "Reduce the data resolution. We only need about 250 points" with a `recipe.derive` downsample call, assert the recipe list row "Derived: thinned to 250 points", Prepared rows 250, the chart's mark count follows, and Remove restores 945.
- Perf script (`scripts/perf-derived-data.ts`, run with `bun`): a 20,000-row project with a quarter-period summary and four derive steps (calculate, running total, 12-row rolling mean, downsample); time `prepareProject`, `parseProject` and `serializeProject` over several runs and print median and max. Not a CI assertion.
- `plans/README.md` "What OpenStudio does with data": allow grouping by period, thinning, rolling windows and calculated columns as light non-destructive shaping (assumption 1); keep the rest of the row.
- Done when: the browser test passes (`--project web-browser`), the script runs, typecheck and lint pass.

## Log

- Phase 3 (2026-12-04): lanes a to c merged after one opus review and one fix turn each. Integration fixes on the landing branch: the derive schema maps `ROW_PRESERVING_KEYS` (the core boundary check read `TRANSFORM_SHAPES.window` and the word as the browser global); `recipe.derive` added to the web app's assistant destination and hand-editable tables (missing from lane c's brief); the Data step's draft blocker uses core `recipeShape` rather than its own walk. Gate green; tagged derived-data-phase-3.

- Phase 3 lane b review: a derive output becomes taken when the source gains a column of that name through Add column or a saved/outside-changed file. Replace data maps only onto existing headings and drops new ones (`replace-source.ts`), so the RFC's "a later Replace data adds a column" route does not occur today; the `taken` handling stays for the routes that do. The Data step blocks Apply when its draft would break a derive step, with the kind's sentence.

- Phase 3 lane a review: `recipe.derive` surfaces the derive kind's `ProjectFormatError` for unknown columns and taken names instead of converting to `OperationRefusedError` (the brief allowed it; matches `recipe.stack`). Error model updated. Blank and reserved output names are refused in the kind's `after`, so saved files refuse them too. Lane b removed the Data step preview fallback (boundary item 12): no user path makes the preview's `runRecipe` throw.

- Phase 2 (2026-12-04): lanes a to d merged after one opus review and one fix turn each. Integration fixes on the landing branch: an unchanged summary keeps the authored identity (the shape walk had dropped `preparedIdentity`), the derive hide-column test expects imported years as text, and the glyph design rule allows arithmetic signs in derive labels. Decisions: unknown step-level keys on a derive step follow the newer-writer rule like other kinds; frame labels say which rows they use (engine default frame is `[null, 0]`); stack keys stay text. Gate green; tagged derived-data-phase-2.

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
- Phase 1 boundary review: 14 findings. Fixed before the tag (164b365): groupsRows in order.ts, the quoted kind cut to 40 characters, describeStepKind optional fields, a stale doc. Folded into the phase 2 scaffold and briefs: the Columns-stack move rule with a tail (1), a never-throwing `columns` walk for brokenSteps (3), newer-writer extra fields refused (4), transform model exhaustiveness, E3 ops and frame, E1 units (5), compute_rows gains downsample (6), derive isFields refuses stray keys (7), one recipe walk in prepare (8), checkStepOrder before the broken-step return (9), core `taken` consumers (11). Into phase 3: the Data step preview's uncaught runRecipe (12).
- 2/a q1: a summary without a period keeps today's identity (the single aggregate), so saved row identities don't change; the transforms array is the identity only with a period. run.test.ts joins lane a's Owns for the return-shape assertion.
- 2/c lane review: withSortStep left an existing sort on the wrong side of the tail (both ways); moveRefusal let a tail sort leave the tail and a test pinned it; the tail clamp and the summary-sort branch had no failing tests; test placement and fixtures. Fixes running.
- 2/d lane review: quoted 'window' failed core-boundary; parser left undefined-valued keys (would break derive isFields' deep-equal); downsample x took text columns (decided: TransformRead gains `numericOrDate`); frame accepted with non-frame ops; schema descriptions; refusal rows. Fixes running. For lane b: an untyped write (lag, lead, first_value) takes the read column's type from `before.fields`, not number.
- Phase 4 lane review: test compared dates only, downloaded before the step landed, README row missed running windows and group totals, perf script didn't check its output. Fixed in 4ed5c5d.
- Final review: 9 findings, all fixed (ds-final, merged 2231ff3): colliding renames, held broken chains dropping outputs from checks, removal refusals naming the reader, hidden reads refused for saved files, newer derive fields as NewerProjectError, recipe parser returns Result, three browser tests tightened. The gate then caught the newer-writer check refusing every known kind; narrowed to derive steps (d4f0102), since a damaged sort is not a newer feature.
- Fix review: a no-op rename of a summarized column was refused, and a held step that the proposed recipe no longer breaks skipped its type checks (and saved a file that wouldn't reopen). Held now means broken in both recipes; the writer check skips names already in the source. Dead `keepsBrokenSteps` and `checkRecipeFields` removed. Each new test seen failing with its fix reverted.
