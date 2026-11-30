/**
 * The Data step's view of the recipe: the filter and summary it manages,
 * read as a `Preparation` and written back in place. Unlike the version 1
 * adapters in `legacy.ts`, these keep step ids, step order and every step
 * managed in Columns. Also where the "Filter rows" control's step sits and
 * which columns it can read there.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '../errors';
import type { FilterRecipeStep } from './filter';
import type { Preparation } from './legacy';
import { runRecipe } from './run';
import type { RecipeStep } from './types';

/** Whether `step` is the Data step's equality filter: Data-owned, with one `equals` condition. */
function isDataFilter(step: RecipeStep): step is FilterRecipeStep {
  return (
    step.owner === 'data' &&
    step.kind === 'filter' &&
    step.conditions.length === 1 &&
    step.conditions[0]?.op === 'equals'
  );
}

/** The index just after the last step `isAnchor` accepts, or 0 when none does. */
function indexAfterLast(recipe: readonly RecipeStep[], isAnchor: (step: RecipeStep) => boolean) {
  for (let index = recipe.length - 1; index >= 0; index--) {
    const step = recipe[index];
    if (step && isAnchor(step)) return index + 1;
  }
  return 0;
}

/**
 * Where a new summary goes: after the last non-summary step that the Data step owns or that
 * stacks, since a Columns-owned stack sits before the summary.
 */
function summaryInsertIndex(recipe: readonly RecipeStep[]): number {
  return indexAfterLast(
    recipe,
    (step) => step.kind !== 'summarize' && (step.owner === 'data' || step.kind === 'stack'),
  );
}

/**
 * Where a new filter from the "Filter rows" control goes: after the last non-summary step the
 * Data step owns, so it reads what an earlier stack or filter left, and before the summary and
 * any step managed in Columns after it.
 * @throws Never.
 */
export function filterInsertIndex(recipe: readonly RecipeStep[]): number {
  return indexAfterLast(recipe, (step) => step.kind !== 'summarize' && step.owner === 'data');
}

/**
 * The filter the "Filter rows" control edits: the last Data-owned filter step, whatever its
 * conditions, unless a stack sits between it and {@link filterInsertIndex}. A stack there changes
 * the columns, so a filter before it cannot read what the stack makes; then there is none and the
 * control adds one at {@link filterInsertIndex}, after the stack. A Columns-owned stack after the
 * insert index does not block, since a new filter would land before it too. Undefined also when
 * there is no Data filter.
 * @throws Never.
 */
export function editableFilter(recipe: readonly RecipeStep[]): FilterRecipeStep | undefined {
  const index = recipe.findLastIndex((step) => step.owner === 'data' && step.kind === 'filter');
  const step = recipe[index];
  if (step?.kind !== 'filter') return undefined;
  const stackedAfter = recipe
    .slice(index + 1, filterInsertIndex(recipe))
    .some((later) => later.kind === 'stack');
  return stackedAfter ? undefined : step;
}

/** The identity fields summaries and stacks write: `_studioGroup` and `_studioStack`, prefixed. */
const STEP_IDENTITY = /^_+studio(?:Group|Stack)$/;

/**
 * The columns a filter at `index` in `recipe` can read, in first-seen order: what the steps
 * before it leave, without the identity fields. With no rows left there, the source's columns.
 * @param identity - The source's identity field, such as `_rowId`, left out too.
 * @throws TypeError when an earlier step cannot convert or serialize a cell.
 */
export function filterColumnsAt(
  source: DataRow[],
  recipe: readonly RecipeStep[],
  index: number,
  identity: string | undefined,
): string[] {
  const rows = runRecipe(source, recipe.slice(0, index), identity);
  const sourceColumns = new Set(source.flatMap(Object.keys));
  const columns = new Set((rows.length ? rows : source).flatMap(Object.keys));
  return [...columns].filter(
    (column) => column !== identity && (sourceColumns.has(column) || !STEP_IDENTITY.test(column)),
  );
}

/** The one equality condition of a Data filter, as `{ column, value }`, or undefined for any other filter. */
function equalityOf(step: RecipeStep | undefined): { column: string; value: string } | undefined {
  const condition = step?.kind === 'filter' ? step.conditions[0] : undefined;
  return condition?.op === 'equals' ? condition : undefined;
}

/**
 * Supplies choices for the Data filter from the source or from the drafted recipe through the preceding summary.
 * @throws Error when the preceding steps contain more than one summary.
 * @throws TypeError when a cell cannot be converted to text or serialized.
 */
export function dataFilterRows(
  source: DataRow[],
  recipe: readonly RecipeStep[],
  { summary }: Preparation,
): DataRow[] {
  const filterIndex = recipe.findIndex(isDataFilter);
  if (filterIndex < 0) return source;
  const earlierSteps = recipe.slice(0, filterIndex);
  const summaryIndex = earlierSteps.findIndex((step) => step.kind === 'summarize');
  const earlierSummary = earlierSteps[summaryIndex];
  if (earlierSummary?.kind !== 'summarize') return source;
  if (earlierSummary.owner === 'data') {
    if (!summary) return source;
    earlierSteps[summaryIndex] = { ...earlierSummary, ...summary };
  }
  return runRecipe(source, earlierSteps);
}

/**
 * The filter and summary the Data step manages in `recipe`: its first `data`
 * filter with one equality condition, and its `data` summarize step. Steps
 * managed in Columns are ignored.
 */
export function dataStepsView(recipe: readonly RecipeStep[]): Preparation {
  const preparation: Preparation = {};
  const filter = equalityOf(recipe.find(isDataFilter));
  if (filter) preparation.filter = { field: filter.column, value: filter.value };
  const summary = recipe.find((step) => step.kind === 'summarize' && step.owner === 'data');
  if (summary?.kind === 'summarize') {
    const { groupby, field, op } = summary;
    preparation.summary = { groupby: [...groupby], field, op };
  }
  return preparation;
}

/**
 * `recipe` with the Data step's filter and summary set to `preparation`:
 * an existing `data` step is replaced in place and keeps its id; a new
 * equality filter goes first and a new summary after the last non-summary step
 * the Data step owns or that stacks (or first), each with an id from `newId`.
 * Filters other than one equality are not the Data filter and stay as they
 * are. Applying edits updates only the displayed steps. Restoring clears every
 * Data-owned step. Other steps retain their order.
 * @throws Error when `preparation` has a summary and a step managed in Columns
 *   already summarizes: "A recipe holds one summary step."
 * @throws Error propagated from `newId` when it cannot allocate an id.
 */
export function withDataSteps(
  recipe: readonly RecipeStep[],
  { filter, summary }: Preparation,
  newId: () => string,
  mode: 'apply' | 'restore' = 'apply',
): RecipeStep[] {
  if (mode === 'restore') return recipe.filter((step) => step.owner !== 'data');

  const existingSummary = recipe.find((step) => step.kind === 'summarize');
  if (summary && existingSummary?.owner === 'columns')
    throw new ProjectFormatError('A recipe holds one summary step.');

  const filterIndex = recipe.findIndex(isDataFilter);
  const next = [...recipe];
  if (filter) {
    const existingFilter = recipe[filterIndex];
    const condition = equalityOf(existingFilter);
    if (condition?.column !== filter.field || condition.value !== filter.value) {
      next.splice(Math.max(0, filterIndex), Number(filterIndex >= 0), {
        id: existingFilter?.id ?? newId(),
        owner: 'data',
        kind: 'filter',
        match: 'all',
        conditions: [{ column: filter.field, op: 'equals', value: filter.value }],
      });
    }
  } else if (filterIndex >= 0) next.splice(filterIndex, 1);

  const dataSummaryIndex = next.findIndex(
    (step) => step.kind === 'summarize' && step.owner === 'data',
  );
  if (summary) {
    const unchanged =
      existingSummary?.field === summary.field &&
      existingSummary.op === summary.op &&
      existingSummary.groupby.length === summary.groupby.length &&
      existingSummary.groupby.every((field, index) => field === summary.groupby[index]);
    if (unchanged) return next;
    const insertAt = dataSummaryIndex >= 0 ? dataSummaryIndex : summaryInsertIndex(next);
    next.splice(insertAt, Number(dataSummaryIndex >= 0), {
      ...summary,
      groupby: [...summary.groupby],
      id: existingSummary?.id ?? newId(),
      owner: 'data',
      kind: 'summarize',
    });
  } else if (dataSummaryIndex >= 0) next.splice(dataSummaryIndex, 1);
  return next;
}
