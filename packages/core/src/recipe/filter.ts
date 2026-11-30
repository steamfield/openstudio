/**
 * Builds the predicate that selects which rows a filter keeps. Stored values are canonical (see
 * `FilterCondition`), so each comparison reads the cell as the source stores it: a number cell
 * numerically, ISO date text by its characters, other text with `localeCompare`.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { FilterCondition, RecipeStep } from './types';

/** A recipe step of kind `filter`. */
export type FilterRecipeStep = Extract<RecipeStep, { kind: 'filter' }>;

/** Stored dates: `2020`, `2020-03`, `2020-03-04` or a full timestamp, all starting with a year. */
const ISO_DATE = /^\d{4}(?:-|$)/;

/** A cell as equality and "is one of" read it: version 1's `String(value ?? '')`. */
function cellText(value: unknown): string {
  return String(value ?? '');
}

/** Whether the cell holds no value: missing, null or empty text. */
function isEmptyCell(value: unknown): boolean {
  return value == null || value === '';
}

/**
 * The cell's order against the stored `value`: negative before, zero equal, positive after, or
 * null when the two cannot be ordered (an empty cell, a number against text that is not one).
 */
function compareCell(cell: unknown, value: string): number | null {
  if (isEmptyCell(cell) || value === '') return null;
  if (typeof cell === 'number') {
    const target = Number(value);
    return Number.isFinite(target) ? cell - target : null;
  }
  const text = cellText(cell);
  // ISO text orders by its characters; a locale's collation could reorder its punctuation.
  if (ISO_DATE.test(text) && ISO_DATE.test(value)) return text < value ? -1 : Number(text > value);
  return text.localeCompare(value);
}

/** Whether `row` passes one condition. */
function matchesCondition(row: DataRow, condition: FilterCondition): boolean {
  const cell = row[condition.column];
  switch (condition.op) {
    case 'equals':
      return cellText(cell) === condition.value;
    case 'notEquals':
      return cellText(cell) !== condition.value;
    case 'oneOf':
      return condition.values.includes(cellText(cell));
    case 'isEmpty':
      return isEmptyCell(cell);
    case 'isNotEmpty':
      return !isEmptyCell(cell);
  }
  const order = compareCell(cell, condition.value);
  if (order === null) return false;
  if (condition.op === 'gt') return order > 0;
  if (condition.op === 'gte') return order >= 0;
  if (condition.op === 'lt') return order < 0;
  return order <= 0;
}

/**
 * Whether a row passes `step`: every condition with `match: 'all'`, at least one with `'any'`.
 * Equality and "is one of" compare `String(value ?? '')` with the stored text, so the number
 * 2024 matches "2024" and an equality with empty text matches an empty cell. Greater and less
 * never keep an empty cell.
 * @throws TypeError from the returned predicate when a cell cannot be converted to text.
 */
export function filterPredicate(step: FilterRecipeStep): (row: DataRow) => boolean {
  const { conditions } = step;
  if (step.match === 'any')
    return (row) => conditions.some((condition) => matchesCondition(row, condition));
  return (row) => conditions.every((condition) => matchesCondition(row, condition));
}
