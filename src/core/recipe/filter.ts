import type { DataRow } from '@opendata-ai/openchart-core';
import type { RecipeStep } from './types';

/** The filter step: which rows a filter keeps. Pure. */

/** A recipe step of kind `filter`. */
export type FilterRecipeStep = Extract<RecipeStep, { kind: 'filter' }>;

/**
 * Whether a row passes `step`: every condition's column, as `String(value ?? '')`,
 * equals the condition's text, so the number 2024 matches "2024".
 */
export function filterPredicate(_step: FilterRecipeStep): (row: DataRow) => boolean {
  throw new Error('not implemented');
}
