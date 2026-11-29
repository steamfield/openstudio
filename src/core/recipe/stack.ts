/** Folds a stack step's columns into rows, with one identity per source row and folded column. */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { RecipeStep } from './types';

/** A recipe step of kind `stack`. */
export type StackRecipeStep = Extract<RecipeStep, { kind: 'stack' }>;

/**
 * The rows with `step.columns` folded, without mutating them: for each row in order, one row per
 * listed column in the step's order, with `step.key` holding the column's name, `step.value` its
 * value and every other column carried over. Each row gets the identity field `_studioStack`
 * (prefixed with "_" until it names no source column), holding the JSON of the row's `key` value
 * and the column name.
 * @param key - The source identity field, such as `_rowId`, whose value each identity carries;
 *   undefined when the source has none, and then the row's position in `rows` is used.
 * @throws Error "not implemented" until lane 4/b.
 */
export function stackRows(
  rows: readonly DataRow[],
  step: StackRecipeStep,
  key: string | undefined,
): DataRow[] {
  void rows;
  void step;
  void key;
  throw new Error('not implemented');
}
