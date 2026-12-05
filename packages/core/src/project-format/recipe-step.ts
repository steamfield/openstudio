/**
 * The shape check for one saved recipe step: the shared envelope (id and owner) and each step
 * kind's own fields. Whole-recipe rules (one summary) are `checkStepOrder` in `recipe/order.ts`, which `parse.ts` calls.
 */

import { STEP_KINDS } from '../recipe/kinds';
import { isStepKind } from '../recipe/kinds/types';
import type { RecipeStep } from '../recipe/types';
import { isPlainObject } from './fields';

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
  return isStepKind(value.kind) && STEP_KINDS[value.kind].isFields(value);
}
