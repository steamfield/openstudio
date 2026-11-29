/** Orders rows by a sort step's keys: numbers numerically, dates by ISO text, text with `localeCompare`. */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { RecipeStep } from './types';

/** A recipe step of kind `sort`. */
export type SortRecipeStep = Extract<RecipeStep, { kind: 'sort' }>;

/**
 * The rows in `step`'s order, without mutating them: by each key in turn, numbers numerically,
 * dates by their ISO text, text with `localeCompare`, and empty values (null, undefined or '')
 * last in both directions. Rows that tie on every key keep their order.
 * @throws Error "not implemented" until lane 4/c.
 */
export function sortRows(rows: readonly DataRow[], step: SortRecipeStep): DataRow[] {
  void rows;
  void step;
  throw new Error('not implemented');
}
