/**
 * `recipe.stack`: folding columns into series as a recipe step. A step owned by Columns is placed
 * with `withColumnsStack` (`src/core/recipe/columns-stack.ts`). Lane 4/b defines it; the list is
 * registered already.
 */

import type { StepOwner } from '../recipe/types';
import type { AnyOperationDef } from './types';

/**
 * A `recipe.stack` input. Label: "Stack 5 columns into company / revenue". Refusals: under two
 * columns ("Choose at least two columns to stack."); mixed types ("Stack columns of one type.
 * Rate is a number and Note is text."); a key or value name that is empty or taken (the heading
 * sentence).
 */
export interface StackInput {
  /** The stack step to edit in place, keeping its id; absent adds a new step. */
  id?: string;
  columns: string[];
  key: string;
  value: string;
  /** `columns` when RFC 05's Columns creates the step; absent means `data`. */
  owner?: StepOwner;
}

/** The recipe stack operations, in the registry through `AREA_OPERATIONS`. */
export const recipeStackOperations: readonly AnyOperationDef[] = [];
