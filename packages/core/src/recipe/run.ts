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
  checkStepOrder(steps);
  const context = { source, sourceKey, stackKeys: new Set<string>() };
  let rows = source;
  for (const step of steps) rows = kindOf(step).run(rows, step, context);
  return rows;
}
