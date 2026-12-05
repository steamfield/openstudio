/** The filter step kind: its saved shape, columns, run, label and rename. */

import { ProjectFormatError } from '../../errors';
import { isPlainObjectList, isStringList } from '../../project-format/fields';
import { conditionText } from '../condition-text';
import { filterPredicate } from '../filter';
import type { FilterCondition } from '../types';
import { type Rename, renamedName, type StepKind, type StepOf } from './types';

const SINGLE_VALUE_OPS: readonly unknown[] = ['equals', 'notEquals', 'gt', 'gte', 'lt', 'lte'];
const EMPTINESS_OPS: readonly unknown[] = ['isEmpty', 'isNotEmpty'];

/** Whether `condition` is a filter condition: a column and an operator with the value it needs. */
function isFilterCondition(condition: Record<string, unknown>): boolean {
  if (typeof condition.column !== 'string') return false;
  if (SINGLE_VALUE_OPS.includes(condition.op)) return typeof condition.value === 'string';
  if (condition.op === 'oneOf') return isStringList(condition.values);
  return EMPTINESS_OPS.includes(condition.op);
}

/**
 * The condition with its column renamed and, when it tests a stack key in `keys` (whose values
 * are the folded columns' names), the renamed column inside its `value` or `values`.
 */
function renamedCondition(
  condition: FilterCondition,
  rename: Rename,
  keys: ReadonlySet<string>,
): FilterCondition {
  const column = renamedName(condition.column, rename);
  if (!keys.has(condition.column)) return { ...condition, column };
  if (condition.op === 'oneOf')
    return {
      ...condition,
      column,
      values: condition.values.map((value) => renamedName(value, rename)),
    };
  if ('value' in condition)
    return { ...condition, column, value: renamedName(condition.value, rename) };
  return { ...condition, column };
}

/**
 * The `filter` step kind.
 * @throws ProjectFormatError from `after` when a condition reads a missing column.
 * @throws TypeError from `run` when a cell cannot be converted to text.
 * @throws Error from `label` when the supplied value formatter throws.
 */
export const filterKind: StepKind<StepOf<'filter'>> = {
  kind: 'filter',
  fieldNames: ['match', 'conditions'],
  isFields(step) {
    return (
      (step.match === 'all' || step.match === 'any') &&
      isPlainObjectList(step.conditions) &&
      step.conditions.every(isFilterCondition)
    );
  },
  reads: (step) => [...new Set(step.conditions.map(({ column }) => column))],
  writes: () => [],
  columns: (_step, before) => before,
  after(step, before) {
    if (step.conditions.some(({ column }) => !before.columns.has(column)))
      throw new ProjectFormatError('The filter field is missing from the source.');
    return before;
  },
  run: (rows, step) => rows.filter(filterPredicate(step)),
  label(step, valueText) {
    const joiner = step.match === 'any' ? ' or ' : ' and ';
    const conditions = step.conditions.map((condition) => conditionText(condition, valueText));
    return `Filtered: ${conditions.join(joiner)}`;
  },
  renamed: (step, rename, context) => ({
    ...step,
    conditions: step.conditions.map((condition) =>
      renamedCondition(condition, rename, context.stackKeys),
    ),
  }),
};
