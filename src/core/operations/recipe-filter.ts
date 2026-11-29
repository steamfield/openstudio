/**
 * `recipe.setFilter` and `recipe.clearFilter`: the multi-condition row filter as a recipe step,
 * with values typed in the column's format and stored canonical (a number as `String(n)`, a date
 * as its ISO text, text as written). Lane 4/a defines both; the list is registered already.
 */

import type { FilterCondition } from '../recipe/types';
import type { AnyOperationDef } from './types';

/**
 * A `recipe.setFilter` input. Label: "Filter rows: year ≥ 2019" for one condition, "Filter rows:
 * 3 conditions" for more. Refusals: a missing column ("The filter field is missing from the
 * source."), a value that does not read in the column's format (the cell sentence).
 */
export interface SetFilterInput {
  /** The filter step to edit in place, keeping its id and position; absent adds a new step. */
  id?: string;
  match: 'all' | 'any';
  /** 1 to 10 conditions, with values as the author typed them in the column's format. */
  conditions: FilterCondition[];
}

/** A `recipe.clearFilter` input. Label: "Remove the filter". Refusal: an unknown id. */
export interface ClearFilterInput {
  id: string;
}

/** The recipe filter operations, in the registry through `AREA_OPERATIONS`. */
export const recipeFilterOperations: readonly AnyOperationDef[] = [];
