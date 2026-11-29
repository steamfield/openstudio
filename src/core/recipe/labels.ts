/**
 * What the recipe list, refusals and undo labels call a step: "Filtered: Region = West",
 * "Summarized: sum of value by Region". Equality filters and summaries for now; the phase 4
 * scaffold adds the other filter operators, sort and stack.
 */

import type { FilterCondition, RecipeStep, SummarizeStep } from './types';

/** One condition as the label writes it: "Region = West", or "Region is empty" for empty text. */
function conditionText({ column, value }: FilterCondition): string {
  return value === '' ? `${column} is empty` : `${column} = ${value}`;
}

/** "sum of value by Region, year", or "count of rows by Region" for a count. */
function summaryText({ op, field, groupby }: SummarizeStep): string {
  const measure = op === 'count' ? 'count of rows' : `${op} of ${field}`;
  return `${measure} by ${groupby.join(', ')}`;
}

/**
 * The step's name in sentence case with no final period: "Filtered: Region = West and year =
 * 2024" for a filter (its conditions joined by "and", since every condition must match), and
 * "Summarized: count of rows by Region" for a summary.
 * @throws Never.
 */
export function stepLabel(step: RecipeStep): string {
  if (step.kind === 'filter')
    return `Filtered: ${step.conditions.map(conditionText).join(' and ')}`;
  return `Summarized: ${summaryText(step)}`;
}
