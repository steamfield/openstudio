/**
 * The placement rule for the one stack step owned by Columns (RFC 05's multi-column Values): it
 * sits after every other non-summary step and before the summary. `recipe.stack` and RFC 05's
 * `columns.set` both place it through this module, so neither calls another operation.
 */

import type { RecipeStep } from './types';

/**
 * `recipe` with its Columns-owned stack set to `step`, without mutating `recipe`. With no
 * Columns-owned stack yet, `step` goes after every other non-summary step and before the
 * summary (or last when there is none). With one, `step` replaces it in its position and keeps
 * its id. With `step` null, the Columns-owned stack is removed. Every other step, including a
 * stack owned by the Data step, keeps its place.
 * @param step - A stack step owned by `columns`, or null to remove the current one.
 * @throws Error "not implemented" until lane 4/b.
 */
export function withColumnsStack(recipe: RecipeStep[], step: RecipeStep | null): RecipeStep[] {
  void recipe;
  void step;
  throw new Error('not implemented');
}
