/** Runs ordered recipe steps over the source rows. */

import type { DataRow } from '@opendata-ai/openchart-core';
import { kindOf } from './kinds';
import { checkStepOrder } from './order';
import type { RecipeStep } from './types';

/**
 * Filters, sorts, stacks and summarizes the source rows in step order without mutating them.
 * @param sourceKey - The source identity field a stack's row identities carry, if the source has one.
 * @throws {ProjectFormatError} When there is more than one summarize step.
 * @throws TypeError when a cell cannot be converted to text or a grouping value cannot be
 * serialized as JSON.
 */
export function runRecipe(
  source: DataRow[],
  steps: readonly RecipeStep[],
  sourceKey?: string,
): DataRow[] {
  return recipeResult(source, steps, sourceKey).rows;
}

/**
 * Runs the recipe, remembering which filter first excluded every remaining row.
 * @throws ProjectFormatError for multiple summaries.
 * @throws TypeError for a cell that cannot be converted to text or a grouping value that cannot be serialized.
 */
export function recipeResult(source: DataRow[], steps: readonly RecipeStep[], sourceKey?: string) {
  checkStepOrder(steps);
  const context = { source, sourceKey, stackKeys: new Set<string>() };
  let rows = source;
  let emptyFilter: RecipeStep | undefined;
  for (const step of steps) {
    const previous = rows;
    rows = kindOf(step).run(rows, step, context);
    if (step.kind === 'filter' && previous.length && !rows.length) emptyFilter = step;
  }
  return { rows, emptyFilter };
}
