/** Orders rows by a sort step's keys: numbers numerically, dates by ISO text, text with `localeCompare`. */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { RecipeStep, SortKey } from './types';

/** A recipe step of kind `sort`. */
export type SortRecipeStep = Extract<RecipeStep, { kind: 'sort' }>;

function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

/** Numbers by size, anything else as text: dates are stored as ISO text, which orders by locale compare too. */
function compareValues(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
}

/** How `a` and `b` order on one key; empty values come after every other value in either direction. */
function compareOnKey(a: DataRow, b: DataRow, { column, direction }: SortKey): number {
  const left = a[column];
  const right = b[column];
  if (isEmpty(left) || isEmpty(right)) return Number(isEmpty(left)) - Number(isEmpty(right));
  const order = compareValues(left, right);
  return direction === 'descending' ? -order : order;
}

/**
 * The rows in `step`'s order, without mutating them: by each key in turn, numbers numerically,
 * dates by their ISO text, text with `localeCompare`, and empty values (null, undefined or '')
 * last in both directions. Rows that tie on every key keep their order.
 * @throws Never.
 */
export function sortRows(rows: readonly DataRow[], step: SortRecipeStep): DataRow[] {
  return [...rows].sort((a, b) => {
    for (const key of step.by) {
      const order = compareOnKey(a, b, key);
      if (order !== 0) return order;
    }
    return 0;
  });
}
