/**
 * What the recipe list, refusals and undo labels call a step: "Filtered: year ≥ 2019 and company
 * is one of 2 values", "Summarized: sum of value by Region", "Sorted: revenue, largest first",
 * "Stacked 5 columns into company / revenue".
 */

import { AS_STORED, conditionText } from './condition-text';
import type { ValueText } from './kinds/types';
import type { RecipeStep, SortKey, SummarizeStep } from './types';

export type { ValueText } from './kinds/types';

/** What the Data step calls each step kind in the recipe list and the Recipe section's meta. */
export const KIND_NAMES: Record<RecipeStep['kind'], string> = {
  filter: 'Filter',
  summarize: 'Summary',
  sort: 'Sort',
  stack: 'Stack',
};

/** "sum of value by Region, year", or "count of rows by Region" for a count. */
function summaryText({ op, field, groupby }: SummarizeStep): string {
  const measure = op === 'count' ? 'count of rows' : `${op} of ${field}`;
  return `${measure} by ${groupby.join(', ')}`;
}

/** "revenue, largest first"; ascending reads "smallest first". */
function sortKeyText({ column, direction }: SortKey): string {
  return `${column}, ${direction === 'descending' ? 'largest first' : 'smallest first'}`;
}

/**
 * The step's name in sentence case with no final period. A filter joins its conditions with
 * "and" when every condition must match and "or" when any may: "Filtered: Region = West and year
 * = 2024". A summary: "Summarized: count of rows by Region". A sort joins its keys with "then":
 * "Sorted: revenue, largest first, then company, smallest first". A stack: "Stacked 5 columns
 * into company / revenue". Filter values go through `valueText`, as stored by default.
 * @throws Never, unless `valueText` throws.
 */
export function stepLabel(step: RecipeStep, valueText: ValueText = AS_STORED): string {
  switch (step.kind) {
    case 'filter': {
      const joiner = step.match === 'any' ? ' or ' : ' and ';
      const conditions = step.conditions.map((condition) => conditionText(condition, valueText));
      return `Filtered: ${conditions.join(joiner)}`;
    }
    case 'summarize':
      return `Summarized: ${summaryText(step)}`;
    case 'sort':
      return `Sorted: ${step.by.map(sortKeyText).join(', then ')}`;
    case 'stack':
      return `Stacked ${step.columns.length} columns into ${step.key} / ${step.value}`;
  }
}
