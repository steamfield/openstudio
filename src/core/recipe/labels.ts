/**
 * What the recipe list, refusals and undo labels call a step: "Filtered: year ≥ 2019 and company
 * is one of 2 values", "Summarized: sum of value by Region", "Sorted: revenue, largest first",
 * "Stacked 5 columns into company / revenue".
 */

import type { FilterCondition, RecipeStep, SingleValueOp, SortKey, SummarizeStep } from './types';

/**
 * How a label writes a stored filter value for its column. The default writes the canonical
 * text as stored ("1234.5"); the Data step passes one that writes it in the column's format.
 */
export type ValueText = (column: string, value: string) => string;

const AS_STORED: ValueText = (_column, value) => value;

const OPERATOR_SYMBOLS: Record<SingleValueOp, string> = {
  equals: '=',
  notEquals: '≠',
  gt: '>',
  gte: '≥',
  lt: '<',
  lte: '≤',
};

/**
 * One condition as a label writes it: "year ≥ 2019", "Region = West", "company is one of 2
 * values" ("company is one of Apple" for one value), "Note is empty", "Note is not empty". An
 * equality with empty text reads "is empty", as version 1's labels did, and an inequality with
 * empty text "is not empty".
 * @throws Never, unless `valueText` throws.
 */
export function conditionText(
  condition: FilterCondition,
  valueText: ValueText = AS_STORED,
): string {
  const { column } = condition;
  if (condition.op === 'oneOf') {
    const [only, ...others] = condition.values;
    if (only !== undefined && !others.length)
      return `${column} is one of ${valueText(column, only)}`;
    return `${column} is one of ${condition.values.length} values`;
  }
  if (!('value' in condition))
    return condition.op === 'isEmpty' ? `${column} is empty` : `${column} is not empty`;
  if (condition.value === '' && condition.op === 'equals') return `${column} is empty`;
  if (condition.value === '' && condition.op === 'notEquals') return `${column} is not empty`;
  return `${column} ${OPERATOR_SYMBOLS[condition.op]} ${valueText(column, condition.value)}`;
}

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
