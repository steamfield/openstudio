/**
 * Version 1's `Preparation` (one equality filter, one summary) as recipe
 * steps, and back. Migrated steps get the fixed ids `v1-filter` and
 * `v1-summary` and belong to the Data step.
 */

import { ProjectFormatError } from '../errors';
import type { FilterRecipeStep } from './filter';
import type { SummarizeRecipeStep } from './summarize';
import type { RecipeStep, SummaryOp, SummaryPeriodUnit } from './types';

/** The filter and summary used by version 1 files and the Data step draft. */
export interface Preparation {
  filter?: { field: string; value: string };
  summary?: {
    groupby: string[];
    field: string;
    op: SummaryOp;
    period?: { field: string; unit: SummaryPeriodUnit };
  };
}

/** The id a migrated filter step gets. */
export const V1_FILTER_ID = 'v1-filter';
/** The id a migrated summary step gets. */
export const V1_SUMMARY_ID = 'v1-summary';

/** The steps `preparation` describes: its filter, then its summary; `[]` for an empty preparation. */
export function stepsFromPreparation(preparation: Preparation): RecipeStep[] {
  const steps: RecipeStep[] = [];
  if (preparation.filter) {
    const { field, value } = preparation.filter;
    steps.push({
      id: V1_FILTER_ID,
      owner: 'data',
      kind: 'filter',
      match: 'all',
      conditions: [{ column: field, op: 'equals', value }],
    });
  }
  if (preparation.summary) {
    const { groupby, field, op } = preparation.summary;
    steps.push({
      id: V1_SUMMARY_ID,
      owner: 'data',
      kind: 'summarize',
      groupby: [...groupby],
      field,
      op,
    });
  }
  return steps;
}

/**
 * The version 1 preparation `steps` describe, the inverse of {@link stepsFromPreparation}.
 * @throws Error when the steps hold something version 1 cannot express: a step
 *   managed in Columns, a sort or stack step, more than one filter or summary, a
 *   summary before a filter, or a filter that is not one equality condition.
 */
export function preparationFromSteps(steps: readonly RecipeStep[]): Preparation {
  const preparation: Preparation = {};
  for (const step of steps) {
    if (step.owner !== 'data')
      throw new ProjectFormatError('A version 1 project has no steps managed in Columns.');
    if (step.kind === 'filter') preparation.filter = filterOf(step, preparation);
    else if (step.kind === 'summarize') preparation.summary = summaryOf(step, preparation);
    else throw new ProjectFormatError('A version 1 project has no sort or stack steps.');
  }
  return preparation;
}

/**
 * Version 1's filter for `step`, given what `preparation` already holds.
 * @throws Error when there is already a filter or a summary, or the step is not one equality condition.
 */
function filterOf(step: FilterRecipeStep, preparation: Preparation): Preparation['filter'] {
  if (preparation.filter)
    throw new ProjectFormatError('A version 1 project holds one filter step.');
  if (preparation.summary)
    throw new ProjectFormatError('A version 1 project filters its rows before it summarizes them.');
  const [condition, ...others] = step.conditions;
  if (!condition || others.length || step.match !== 'all' || condition.op !== 'equals')
    throw new ProjectFormatError('A version 1 filter has exactly one equality condition.');
  return { field: condition.column, value: condition.value };
}

/**
 * Version 1's summary for `step`, given what `preparation` already holds.
 * @throws Error when there is already a summary.
 */
function summaryOf(step: SummarizeRecipeStep, preparation: Preparation): Preparation['summary'] {
  if (preparation.summary)
    throw new ProjectFormatError('A version 1 project holds one summary step.');
  return { groupby: [...step.groupby], field: step.field, op: step.op };
}
