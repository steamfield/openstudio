/**
 * The Data step's view of the recipe: the filter and summary it manages,
 * read as a `Preparation` and written back in place. Unlike the version 1
 * adapters in `legacy.ts`, these keep step ids, step order and every step
 * managed in Columns.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '../errors';
import type { FilterRecipeStep } from './filter';
import type { Preparation } from './legacy';
import { runRecipe } from './run';
import type { RecipeStep } from './types';

function isDataFilter(step: RecipeStep): step is FilterRecipeStep {
  return step.owner === 'data' && step.kind === 'filter' && step.conditions.length === 1;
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
 * an existing `data` step is replaced in place and keeps its id; a new filter
 * goes first and a new summary right after the Data filter (or first), each
 * with an id from `newId`. Applying edits updates only the displayed steps.
 * Restoring clears every Data-owned step. Other steps retain their order.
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
    const insertAt = dataSummaryIndex >= 0 ? dataSummaryIndex : next.findIndex(isDataFilter) + 1;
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
