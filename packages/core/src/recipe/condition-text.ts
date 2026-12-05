/**
 * How a label writes one filter condition: "year ≥ 2019", "Region = West", "company is one of 2
 * values". Shared by step labels and the Data step's filter controls.
 */

import type { ValueText } from './kinds/types';
import type { FilterCondition, SingleValueOp } from './types';

/** Writes a stored filter value as stored ("1234.5"). */
export const AS_STORED: ValueText = (_column, value) => value;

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
