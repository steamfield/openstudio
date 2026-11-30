/**
 * The placement rule for the one stack step owned by Columns (RFC 05's multi-column Values): it
 * sits after every other non-summary step and before the summary. `recipe.stack` and RFC 05's
 * `columns.set` both place it through this module, so neither calls another operation.
 */

import type { RecipeStep } from './types';

/** Whether `step` is the stack Columns owns. */
function isColumnsStack(step: RecipeStep): boolean {
  return step.kind === 'stack' && step.owner === 'columns';
}

/** Where a new Columns stack goes: at the summary, or at the end when there is none. */
function insertionIndex(recipe: readonly RecipeStep[]): number {
  const summary = recipe.findIndex((step) => step.kind === 'summarize');
  return summary === -1 ? recipe.length : summary;
}

/**
 * `recipe` with its Columns-owned stack set to `step`, without mutating `recipe`. With no
 * Columns-owned stack yet, `step` goes after every other non-summary step and before the
 * summary (or last when there is none). With one, `step` replaces it in its position and keeps
 * its id. With `step` null, the Columns-owned stack is removed. Every other step, including a
 * stack owned by the Data step, keeps its place.
 * @param step - A stack step owned by `columns`, or null to remove the current one.
 * @throws {TypeError} When `step` is not a stack owned by `columns`.
 */
export function withColumnsStack(recipe: RecipeStep[], step: RecipeStep | null): RecipeStep[] {
  if (step === null) return recipe.filter((candidate) => !isColumnsStack(candidate));
  if (!isColumnsStack(step))
    throw new TypeError(`withColumnsStack takes a stack owned by columns, not “${step.id}”.`);
  const current = recipe.findIndex(isColumnsStack);
  if (current !== -1)
    return recipe.map((existing, index) =>
      index === current ? { ...step, id: existing.id } : existing,
    );
  const at = insertionIndex(recipe);
  return [...recipe.slice(0, at), step, ...recipe.slice(at)];
}
