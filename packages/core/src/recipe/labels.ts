/**
 * What the recipe list, refusals and undo labels call a step: "Filtered: year ≥ 2019 and company
 * is one of 2 values", "Summarized: sum of value by Region", "Sorted: revenue, largest first",
 * "Stacked 5 columns into company / revenue".
 */

import { AS_STORED } from './condition-text';
import { kindOf } from './kinds';
import type { ValueText } from './kinds/types';
import type { RecipeStep } from './types';

/** The formatter used to display a stored filter value. */
export type { ValueText } from './kinds/types';

/** What the Data step calls each step kind in the recipe list and the Recipe section's meta. */
export const KIND_NAMES: Record<RecipeStep['kind'], string> = {
  filter: 'Filter',
  summarize: 'Summary',
  sort: 'Sort',
  stack: 'Stack',
  derive: 'Derived',
};

/**
 * The step's name in sentence case with no final period. A filter joins its conditions with
 * "and" when every condition must match and "or" when any may: "Filtered: Region = West and year
 * = 2024". A summary: "Summarized: count of rows by Region". A sort joins its keys with "then":
 * "Sorted: revenue, largest first, then company, smallest first". A stack: "Stacked 5 columns
 * into company / revenue". Filter values go through `valueText`, as stored by default.
 * @throws Never, unless `valueText` throws.
 */
export function stepLabel(step: RecipeStep, valueText: ValueText = AS_STORED): string {
  return kindOf(step).label(step, valueText);
}
