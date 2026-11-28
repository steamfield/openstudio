/**
 * The Data step's view of the recipe: the filter and summary it manages,
 * read as a `Preparation` and written back in place. Unlike the version 1
 * adapters in `legacy.ts`, these keep step ids, step order and every step
 * managed in Columns.
 */

import type { Preparation } from '../project';
import type { RecipeStep } from './types';

/**
 * The filter and summary the Data step manages in `recipe`: its first `data`
 * filter with one equality condition, and its `data` summarize step. Steps
 * managed in Columns are ignored.
 */
export function dataStepsView(_recipe: readonly RecipeStep[]): Preparation {
  throw new Error('not implemented');
}

/**
 * `recipe` with the Data step's filter and summary set to `preparation`:
 * an existing `data` step is replaced in place and keeps its id; a new filter
 * goes first and a new summary right after the Data filter (or first), each
 * with an id from `newId`; a step `preparation` leaves out is removed. Steps
 * managed in Columns keep their place.
 * @throws Error when `preparation` has a summary and a step managed in Columns
 *   already summarizes: "A recipe holds one summary step."
 */
export function withDataSteps(
  _recipe: readonly RecipeStep[],
  _preparation: Preparation,
  _newId: () => string,
): RecipeStep[] {
  throw new Error('not implemented');
}
