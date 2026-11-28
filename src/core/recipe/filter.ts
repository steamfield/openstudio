/** Builds the predicate that selects which rows a filter keeps. */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { RecipeStep } from './types';

/** A recipe step of kind `filter`. */
export type FilterRecipeStep = Extract<RecipeStep, { kind: 'filter' }>;

/**
 * Whether a row passes `step`: every condition's column, as `String(value ?? '')`,
 * equals the condition's text, so the number 2024 matches "2024".
 * @throws TypeError from the returned predicate when a cell cannot be converted to text.
 */
export function filterPredicate(step: FilterRecipeStep): (row: DataRow) => boolean {
  return (row) => step.conditions.every(({ column, value }) => String(row[column] ?? '') === value);
}
