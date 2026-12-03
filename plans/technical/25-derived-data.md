# RFC 25 technical design: derived data

> **Status:** REVIEWED (2026-12-03, devil's-advocate; 5 critical issues and 13 concerns folded in, see "Review changes"). Awaiting sign-off on the open decisions
> **Product plan:** [25 Derived data](../25-derived-data.md)
> **Design boards:** none for phases 1 to 3 (no new controls; steps show in the existing `DataRecipe` list). Phase 4 needs a `DataDerive` board (the Data step dialogs and the summary period select) before it starts.
> **Depends on:** RFC 04 recipe (done), RFC 19 assistant and `compute_rows` (done), RFC 20 operations (done); RFC 21 engine items E1 to E4 below, in tryopendata/openchart (E1 filed as tryopendata/openchart#174)
> **Written against:** main at cf62c73, OpenChart 9.10.0

## Summary

Two additions to the recipe, both non-destructive. First, the summarize step gains an optional time period, so "mean of Rate by quarter" is one summary. Second, a new `derive` step kind holds one row-preserving OpenChart transform (calculate, window, joinaggregate, bin, and a new LTTB `downsample`). Derive steps always sit at the end of the recipe, after any summary, which is where `compute_rows` reads, so what the assistant previews is what it saves. Before either lands, the four existing kinds move behind a step-kind registry, since about fifteen places hand-code all four today. OpenChart gains opt-in UTC period units, LTTB downsampling, rolling-window frames and faster windows.

## Current state

The recipe (`packages/core/src/recipe/types.ts:84-89`) has four kinds: filter, summarize, sort and stack. `runRecipe` (`recipe/run.ts:19-45`) switches on the kind; only summarize uses OpenChart (`runTransforms` with an aggregate, `run.ts:47-58`) and writes a `_studioGroup` identity. Steps carry an owner (`data` or `columns`) and two rules: one summary, and the Columns stack after every other non-summary step and before the summary (`types.ts:79-83`).

Each of these switches over the kinds by hand: run (`run.ts:27-42`), labels (`recipe/labels.ts:70-84`), reads and writes (`recipe/broken.ts:20-63`), the static column check (`recipe/step-fields.ts:72-90`), written columns (`last-good-rows.ts:38-43`), rename (`rename-column.ts:109-143`), the saved-format check (`project-format/recipe-step.ts:66-78`) and two `KIND_NAMES` records (`apps/web/src/steps/data/RecipeList.tsx:21-26`, `steps/data/preparation.ts:114-133`). Others test `kind === 'summarize'` or `'stack'` directly, which TypeScript will not flag for a new kind: `summaryOf`, `preparedFields`, `preparedIdentity`, `available` and table columns (`prepare-spec.ts:26-119, 190-194`), `reshapesRows` (`project.ts:94-96`, which decides whether `spec.fields` is copied into `sourceFields`, `project.ts:110`), insert indexes (`recipe/data-steps.ts:39-54`), `insertionIndex` (`recipe/columns-stack.ts:16`), `withSortStep` and `moveRefusal` (`operations/recipe-steps.ts:84-121, 167-181`), `withNewDataStack` (`operations/recipe-stack.ts:78-86`), `dropsHiddenColumnLate` (`operations/source-columns.ts:118-120`), `checkRecipe` (`project-format/parse.ts:20-25`) and `summaryConflict` (`apps/web/src/steps/data/Recipe.tsx:39`).

Transforms have three partial column models: `transformInputs`/`transformOutputs` (`shipped-data.ts:75-106`), `references`/`outputs`/`columnsAfter` in `compute_rows` (`assistant/compute.ts:91-186`), and the parser and schema for its eight keys (`assistant/compute-parse.ts:80-91`, `compute-schema.ts`). `compute_rows` reads `spec.data`, the rows after the whole recipe with hidden columns removed (`compute.ts:262`), and never writes.

`spec.transform` runs at render time after the recipe; only JSON import, the JSON dialog and the Columns fold write it (`operations/columns-fold.ts:29-39`), and agents cannot (`document.replaceSpec` is in `WONT_EXPOSE`, `assistant/tools.ts:40-55`). Limits: 20,000 source rows (`import/limits.ts:12`), 20 MB per project (`project.ts:29`). The recipe re-runs on every data operation, on render of the Data step form (`Recipe.tsx:73-76`), and on every `parseProject` (`project.ts:83`), which the server's `deriveMeta` also calls.

OpenChart 9.10.0 (`@opendata-ai/openchart-engine`): `timeUnit` reads ISO text with local getters, so in New York `"2021-01-01"` groups into 2020 (`transforms/timeunit.ts:12-55`, #174); `quarter` drops the year and there is no `yearquarter`. No downsample transform. `window` has no frame and no mean (`transforms/window.ts:66-182`); its comparator parses dates on every comparison and `rank` ties scan backwards. Unknown transform keys are skipped and missing fields give `NaN`, so core checks fields itself (`plans/sprint-assistant.md:28`).

## Design

### Modules and boundaries

Everything is in `packages/core` (pure, `core-boundary.test.ts`) except the Data step's kind name and phase 4's dialogs in `apps/web`.

`packages/core/src/recipe/kinds/` holds one module per kind, each a `StepKind`:

```ts
interface StepContext { source: DataRow[]; stackKeys: ReadonlySet<string> }
interface StepKind<S extends RecipeStep> {
  kind: S['kind'];
  isFields(step: Record<string, unknown>): boolean;
  reads(step: S): string[];
  writes(step: S, context: StepContext): string[];
  after(step: S, before: ColumnSet, context: StepContext): ColumnSet;
  fieldsAfter(step: S, before: FieldMeta, context: StepContext): FieldMeta;
  run(rows: DataRow[], step: S, context: StepContext): DataRow[];
  label(step: S, valueText: ValueText): string;
  renamed(step: S, rename: Rename, context: StepContext): S;
}
```

`recipe/kinds/index.ts` exports `STEP_KINDS` as a mapped type over `RecipeStep['kind']`, so a kind without a module does not compile. The per-kind switches listed above call through it. Cross-step rules stay outside the registry, named, in `recipe/order.ts`: which steps group (summarize only), which reshape rows (summarize, stack, derive), the Columns-stack and derive-tail placement, and `moveRefusal`. `renamedRecipe` keeps carrying stack keys between steps and passes them in `StepContext`. The two web `KIND_NAMES` records become one in `recipe/labels.ts`.

`recipe/transforms.ts` becomes the one column model for OpenChart transforms (`transformReads`, `transformWrites`, `columnsAfterTransform`), replacing `shipped-data.ts:75-106` and `compute.ts:91-186`. `recipe/transform-parse.ts` takes the per-transform parser out of `compute-parse.ts`, and `compute-schema.ts` exports per-transform schemas. `compute_rows` keeps its full set (filter and fold included); `recipe.derive` accepts the row-preserving subset of the same parser and schemas.

### Project format and operations

Two changes inside format version 2.

The summarize step gains a period:

```ts
interface SummarizeStep {
  kind: 'summarize'; groupby: string[]; field: string; op: SummaryOp;
  period?: { field: string; unit: 'year' | 'quarter' | 'month' | 'week' | 'day' }; // field is in groupby
}
```

`summarizeTransform` (`recipe/summarize.ts:30-41`) puts an E1 `timeUnit` (`utc: true`, period start) on `period.field` before the aggregate, writing over the date column in place, so the grouped rows keep the column name and read as dates on a temporal axis. Label: "Summarized: mean of Rate by Date (quarter) and Region". `data.setSummary` gains `period`; the Data step form gains a period select in phase 4. Everything summary-specific (identity, fields, placement, the authored-transform refusal) keeps working because it is still a summarize step.

The new step:

```ts
interface DeriveStep {
  kind: 'derive';
  transform: CalculateTransform | WindowTransform | JoinAggregateTransform | BinTransform | DownsampleTransform;
}
```

Owner is always `data`. Rules, in `recipe/order.ts`, `checkRecipe`, `runRecipe` and the operation:

1. Derive steps form the tail of the recipe: after every other step, the summary included. `recipe.derive` appends; `moveRefusal` allows moves only within the tail, and a new Columns stack, sort or filter goes before the tail. A sort that reads a derive output goes into the tail after it. `compute_rows` reads the same rows a new derive step will.
2. A derive step reads only columns present at its position and never a hidden column ("Salary is hidden. Show it before deriving from it."), for every caller, since hidden means kept out of everything published. `dropsHiddenColumnLate` counts derive steps.
3. Outputs are new names. Writing a name taken at that position is refused ("Margin is already a column. Choose another name."). If a later Replace data adds a column with that name, the step becomes broken, a standing condition in the recipe list ("Margin is now a source column"), and the chart keeps its last good rows: `brokenSteps` checks writes as well as reads.
4. Derive outputs reach `available`, table columns and `spec.fields` through `fieldsAfter`; `reshapesRows` counts derive steps so derived fields never land in `sourceFields`. Derived columns take no stored format in phases 1 to 3 (open decision 6).
5. `downsample` keeps identity fields on the rows it keeps; no derive step writes an identity.
6. A step kind the build does not know is refused with `NewerProjectError` when the file's `writtenBy` is newer than `APP_VERSION`, and with a `ProjectFormatError` naming the kind otherwise ("The recipe has a step of unknown kind “derive”."). Lands in phase 1.

Operation (`packages/core/src/operations/recipe-derive.ts`):

| Operation | Input | Label | Refusals |
| --- | --- | --- | --- |
| `recipe.derive` | `{ id?: string; transform }` | "Add the step “Derived: …”", or "Edit the step “Derived: …”" with `id` | parse errors (`OperationInputError`, naming field and value); unknown or hidden column, taken output name, `id` naming a non-derive step (`OperationRefusedError`) |

The result carries a notice with the prepared row count before and after ("945 → 250 prepared rows"), which `change_chart` relays (`apps/api/src/mcp/change-tools.ts:125`) and the assistant reads. Recipe-list labels follow `labels.ts`'s style: "Derived: Margin = Revenue − Cost", "Derived: running total of Sales by Region", "Derived: share of Sales in its Region", "Derived: 12-row rolling mean of Rate", "Derived: Age in 10 bins", "Derived: thinned to 250 points per Company". A multi-output window or joinaggregate joins its parts with "; ". Remove and move use `recipe.removeStep` and `recipe.moveStep`. The Data step's "Restore all source rows" clears derive steps with the other Data-owned steps.

The assistant gets `recipe.derive` through a spec in `assistant/tool-specs/recipe.ts` and the allowlist in `tool-specs/structure-group.test.ts`; MCP `change_chart` follows from `assistantTools()`. The system prompt (`packages/assistant/src/loop.ts:162`) adds: "To keep a computed result, preview it with compute_rows, then save the same transform with recipe.derive, or data.setSummary with a period for grouping by time."

Shipped data follows `spec.data` (`shipped-data.ts:214-243`), so thinning and grouping also shrink CSV downloads, "Get the data" and embeds. The product plan states this.

### Engine work

RFC 21 items in tryopendata/openchart, all opt-in so existing `spec.transform` users and standalone consumers see no change. Phase 3 waits for one release carrying E1 to E3.

- E1 (#174): `TimeUnitTransform` gains `utc?: boolean` (read offset-less ISO text as UTC and use UTC getters) and `output?: 'value' | 'start'` (`'start'` returns the period's first day as ISO text for truncating units), plus units `yearquarter` and `yearweek`. Defaults keep today's results. Tests in OpenChart under several `TZ` values.
- E2: `downsample: { points: number; x: string; y: string | string[]; groupby?: string[] }`, Largest-Triangle-Three-Buckets per group ordered by x, first and last kept, kept rows in input order. With several `y`, it keeps the union of each series' picks, so wide data folded by Columns keeps every series' peaks. Rows whose x or y does not read as a number or date (x read as E1's UTC) pass through and are counted in the result. Deterministic for the same input; bucket edges move when rows are added.
- E3: `window` gains `frame: [number | null, number | null]` and ops `mean`, `sum`, `min`, `max`, `count` over the frame. Frames count rows, so a 12-row mean over monthly data with gaps is not a 12-month mean; the label says "12-row" and the tool description says so.
- E4: `window` parses sort keys once per row; `rank` ties in O(1).

### Interface

Phases 1 to 3 add no controls. A derive step shows in the recipe list (`RecipeList.tsx`) with its label, kind name "Derived", Move up and Move down within the tail, Remove, and the broken state; the empty-recipe sentence (`RecipeList.tsx:18-19`) gains "deriving". Prepared rows shows the derived rows.

Phase 4, from the `DataDerive` board: a period select in the Data step's summary form; "Thin points" and "Rolling average" dialogs in `TableBar` (`steps/data/TableBar.tsx:21-23`); and "Add calculated column", which in this RFC is one binary operation between two columns or a column and a number. RFC 04's formula language (`plans/04-data-input-and-grid.md:151`, with `IF` and `ROUND`) needs chains of steps with intermediate columns and an `IF` OpenChart lacks; it stays deferred (open decision 5). A derive row in the recipe list gains Edit, opening its dialog.

### Errors

Refusals are typed and shown as is: `OperationInputError` and `OperationRefusedError` from the operation, `NewerProjectError` or `ProjectFormatError` from a saved file. Broken derive steps (a read column gone, an output name taken) are a standing condition in the recipe list, with the chart on its last good rows (`last-good-rows.ts`). An engine throw inside `runRecipe` is unexpected and reaches the fixed sentence and log through `applyOperationResult`. The refusal lists in `operations/apply.ts`, `editor/commands/importing.ts`, `charts/chart-session.ts`, `charts/library-failure.ts`, `packages/library/src/wire.ts` and `apps/api/src/mcp/results.ts` need no new types.

## Testing

Per `.claude/rules/testing.md`. Node tests in `packages/core`:

- `describeStepKind(kind, cases)` for all five kinds: `after` equals the columns `run` returns; every column `run` reads is in `reads`; `isFields` accepts each case and refuses it with any one field removed. Rename is tested through `renamedRecipe` on whole recipes, since filters on stack keys rename across steps.
- `recipe/order.ts`: tail placement, sorts reading derive outputs, a new Columns stack landing before the tail, every `moveRefusal` case.
- `recipe.derive`: each transform's whole recipe and prepared rows, exact labels, every refusal, the row-count notice, edit in place keeping the id, hidden-column refusal, and a chart whose encoding uses a derived column (the `available` path).
- Summary period: grouped rows and labels per unit, with E1's UTC output; `data.setSummary` with and without `period`.
- Saved format: derive steps and periods round-trip; an unknown kind from a newer and from an equal `writtenBy` gives the two different errors.
- Consolidation: existing `shippedData` and `compute_rows` tests unchanged after the shared column model.
- Downsample: exact picks on a hand-checked fixture, a spike that survives, per-group and multi-`y` cases, same input twice gives the same output.

Browser test in `apps/web`: with a stubbed model, the assistant thins a 945-row monthly series; the recipe list shows "Derived: thinned to 250 points", Prepared rows shows 250 rows, the chart redraws, and Remove restores 945. Phase 4 adds one per dialog. No Playwright case.

Evaluation: cases in `packages/core/src/evaluation/model-cases/` (quarterly mean, thin to N points, rolling mean, ratio column, and the two 2026-12-03 requests verbatim), run by `packages/assistant/eval/`.

Performance: a script, not a CI assertion, that times `prepareProject`, `parseProject` and `serializeProject` on a 20,000-row project with a summary period and four derive steps. Target under 100 ms for `prepareProject` on an m4-class laptop; the execution plan records the numbers.

## Phases

1. Step-kind registry and `recipe/order.ts`, the shared transform model and parser, the unknown-kind errors. Behavior-neutral; the existing suite plus `describeStepKind` check it.
2. Engine (OpenChart, alongside 1): E1 to E4, one release, bump.
3. Summary period and the derive step: format, `recipe.derive`, recipe list, assistant spec and prompt, MCP docs (`docs/agents.md`), evaluation cases. Both 2026-12-03 requests work at the end of this phase.
4. Data step controls from the `DataDerive` board.

## Alternatives considered

Grouping as a derive `aggregate`. Rejected in review: about a dozen paths mean "the summary" by `kind === 'summarize'` (identity, shipped fields, placement, Columns stack, the Data step form), and a second grouping kind would have to be threaded through all of them. A period on the existing summary gets the job done through the paths that already work.

Derive steps placed among the Data steps (before the summary). The agent previews `spec.data`, after the summary; a step placed earlier would compute over different rows than the preview. The tail keeps preview and save on the same rows.

Dedicated step kinds per job (`downsample`, `timeGroup`). A second vocabulary next to `compute_rows`; started 2026-12-03 and stopped. The registry keeps a future dedicated kind cheap if a job needs one.

The assistant writing `spec.transform`. No format change, but render-time only: Prepared rows, the grid and downloads never show derived rows, embeds ship every source row, and a summary is refused next to it (`prepare-spec.ts:144-148`).

DuckDB-wasm, or SQL on the local server. Rejected by `plans/README.md` ("Not planned"); a stored SQL string also cannot be labelled, checked for broken columns or renamed through.

Arquero. A second transform language next to OpenChart's, which `compute_rows`, `spec.transform` and the embed already use.

A list of transforms per step. Coarser removal, labels and broken-column detection than the recipe list works with today.

## Risks

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| The Data step drifts toward a pipeline tool | Medium | Medium | Row-preserving derive steps only, no joins or cleaning, the product plan's Won't list, and the README amendment made explicitly |
| Registry refactor regresses an existing kind | Medium | High | Phase 1 lands alone and changes no behavior; `describeStepKind` and the existing suite |
| Cross-step rules drift from the kinds | Medium | Medium | All of them in `recipe/order.ts` with their own tests |
| E1 changes results for existing OpenChart users | Low | High | Opt-in `utc` and `output`; defaults unchanged |
| A 20k-row recipe is slow on every edit and load | Medium | Medium | E4, the performance script over prepare, parse and serialize, the 20,000-row ceiling |
| Older local-mode builds meet derive steps | Certain for old binaries | Low | Phase 1's `writtenBy`-aware refusal; the browser build is always current |

## Review changes

The 2026-12-03 devil's-advocate review led to: grouping moved from a derive `aggregate` to a summary period; derive steps fixed to the recipe tail so preview and save read the same rows, with a row-count notice; hidden-column reads refused and `reshapesRows`, `dropsHiddenColumnLate`, `available` and table columns extended to derive steps; E1 made opt-in; phase 3 gated on one engine release so the motivating requests work when it lands; output-name collisions after Replace data made a broken-step condition; multi-series `downsample`; the newer-project refusal conditioned on `writtenBy`; the false append-stability claim removed; registry signatures given the source and stack keys; label style matched to `labels.ts`; formula chains deferred; evaluation and allowlist paths corrected; and the performance script widened to parse and serialize.

## Open decisions

1. Amend `plans/README.md` "What OpenStudio does with data" to allow grouping by time period, thinning, rolling windows and calculated columns, keeping cleaning, joining and the query-engine rejection. Recommended: yes; this RFC depends on it.
2. One transform per derive step (recommended) or a list.
3. `downsample.points` per series (recommended, so each line in a multi-series chart keeps its shape) or in total.
4. LTTB only (recommended), or also "every Nth row".
5. RFC 04's formula language (chains, `IF`, `ROUND`): defer to its own RFC (recommended) or fold into phase 4.
6. Formats for derived columns: inherit from the column they read for `+`, `−`, window ops and downsample, none for ratios (recommended), or a stored per-step format.
