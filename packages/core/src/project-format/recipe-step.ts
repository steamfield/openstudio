/**
 * The shape check for one saved recipe step: the shared envelope (id and owner) and each step
 * kind's own fields. Whole-recipe rules (one summary) stay with the envelope check in `parse.ts`.
 */

import type { RecipeStep } from '../recipe/types';
import { isPlainObject, isPlainObjectList, isStringList } from './fields';

const SINGLE_VALUE_OPS: readonly unknown[] = ['equals', 'notEquals', 'gt', 'gte', 'lt', 'lte'];
const EMPTINESS_OPS: readonly unknown[] = ['isEmpty', 'isNotEmpty'];
const SUMMARY_OPS: readonly unknown[] = ['sum', 'mean', 'min', 'max', 'count'];
const SORT_DIRECTIONS: readonly unknown[] = ['ascending', 'descending'];

/** Whether `condition` is a filter condition: a column and an operator with the value it needs. */
function isFilterCondition(condition: Record<string, unknown>): boolean {
  if (typeof condition.column !== 'string') return false;
  if (SINGLE_VALUE_OPS.includes(condition.op)) return typeof condition.value === 'string';
  if (condition.op === 'oneOf') return isStringList(condition.values);
  return EMPTINESS_OPS.includes(condition.op);
}

function isFilterFields(step: Record<string, unknown>): boolean {
  return (
    (step.match === 'all' || step.match === 'any') &&
    isPlainObjectList(step.conditions) &&
    step.conditions.every(isFilterCondition)
  );
}

function isSummarizeFields(step: Record<string, unknown>): boolean {
  return (
    isStringList(step.groupby) &&
    step.groupby.length > 0 &&
    typeof step.field === 'string' &&
    SUMMARY_OPS.includes(step.op)
  );
}

function isSortFields(step: Record<string, unknown>): boolean {
  return (
    isPlainObjectList(step.by) &&
    step.by.length > 0 &&
    step.by.every(
      (key) => typeof key.column === 'string' && SORT_DIRECTIONS.includes(key.direction),
    )
  );
}

function isStackFields(step: Record<string, unknown>): boolean {
  return (
    isStringList(step.columns) &&
    step.columns.length >= 2 &&
    typeof step.key === 'string' &&
    step.key !== '' &&
    typeof step.value === 'string' &&
    step.value !== ''
  );
}

/**
 * Whether `value` is one recipe step as a saved file holds it: an id, an owner (`data` or
 * `columns`) and the fields of its kind (filter, summarize, sort or stack). Version 2 files
 * from before RFC 04, whose filters are all `match: 'all'` with `equals` conditions, still pass.
 * @throws Never.
 */
export function isRecipeStep(value: unknown): value is RecipeStep {
  if (
    !isPlainObject(value) ||
    typeof value.id !== 'string' ||
    (value.owner !== 'data' && value.owner !== 'columns')
  )
    return false;
  if (value.kind === 'filter') return isFilterFields(value);
  if (value.kind === 'summarize') return isSummarizeFields(value);
  if (value.kind === 'sort') return isSortFields(value);
  if (value.kind === 'stack') return isStackFields(value);
  return false;
}
