/** Builds the predicate that selects which rows a filter keeps. */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { RecipeStep } from './types';

/** A recipe step of kind `filter`. */
export type FilterRecipeStep = Extract<RecipeStep, { kind: 'filter' }>;

/**
 * Whether a row passes `step`. Today's rule only: every condition is an equality and the row's
 * column, as `String(value ?? '')`, equals the condition's text, so the number 2024 matches
 * "2024". Lane 4/a adds the other operators, `match: 'any'` and comparisons in the column's
 * format.
 * @throws Error "not implemented" for a condition other than `equals` or for `match: 'any'`.
 * @throws TypeError from the returned predicate when a cell cannot be converted to text.
 */
export function filterPredicate(step: FilterRecipeStep): (row: DataRow) => boolean {
  if (step.match !== 'all') throw new Error('not implemented');
  const equalities = step.conditions.map((condition) => {
    if (condition.op !== 'equals') throw new Error('not implemented');
    return condition;
  });
  return (row) => equalities.every(({ column, value }) => String(row[column] ?? '') === value);
}
