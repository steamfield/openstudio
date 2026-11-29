/**
 * `recipe.setSort`, `recipe.removeStep` and `recipe.moveStep`: the sort step, and removing and
 * reordering any step from the recipe list. Lane 4/c defines them; the list is registered already.
 */

import type { SortKey } from '../recipe/types';
import type { AnyOperationDef } from './types';

/**
 * A `recipe.setSort` input; an empty `by` removes the sort. Labels: "Sort by Rate, largest
 * first", "Sort by Rate, smallest first", "Remove the sort". Refusal: a missing column.
 */
export interface SetSortInput {
  by: SortKey[];
}

/**
 * A `recipe.removeStep` input. Label: "Remove the step “Filtered: year ≥ 2019”". Refusal: a
 * step owned by Columns ("This step is managed in Columns.").
 */
export interface RemoveStepInput {
  id: string;
}

/**
 * A `recipe.moveStep` input. Label: "Move “Filtered: year ≥ 2019” up" or "down". Refusals: out
 * of range; a step owned by Columns ("This step is managed in Columns."); moving a summary
 * before a step that reads a column it removes (that step's missing-column sentence).
 */
export interface MoveStepInput {
  id: string;
  /** The index the step takes in the recipe. */
  to: number;
}

/** The recipe list operations, in the registry through `AREA_OPERATIONS`. */
export const recipeStepOperations: readonly AnyOperationDef[] = [];
