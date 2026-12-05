/**
 * Rules that span recipe steps, kept apart from the per-kind modules in `recipe/kinds/`: which
 * steps group rows, which reshape them, where a new step of each kind goes, and which moves the
 * recipe refuses. Every placement decision the operations and the Data step make comes from here.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '../errors';
import { summaryField } from './summarize';
import type { RecipeStep, SortKey } from './types';

/** The refusal for a step placed before a derive step, or a derive step moved out of the tail. */
export const DERIVE_TAIL = 'Derived steps come last in the recipe.';

/** Phase 2 lane c implements the stubs below. */
function notImplemented(..._inputs: unknown[]): never {
  throw new Error('The derive tail rules are not implemented yet.');
}

/** The refusal for a step managed in Columns or a move across its stack. */
export const MANAGED_IN_COLUMNS = 'This step is managed in Columns.';

/** The index just after the last step `isAnchor` accepts, or 0 when none does. */
function indexAfterLast(recipe: readonly RecipeStep[], isAnchor: (step: RecipeStep) => boolean) {
  for (let index = recipe.length - 1; index >= 0; index--) {
    const step = recipe[index];
    if (step && isAnchor(step)) return index + 1;
  }
  return 0;
}

/** Whether `step` collapses rows into groups: only a summary does. Never throws. */
export function groupsRows(step: RecipeStep): boolean {
  return step.kind === 'summarize';
}

/** Whether `step` is a derive step, part of the recipe's tail. Never throws. */
export function isDerive(step: RecipeStep): boolean {
  return step.kind === 'derive';
}

/** The index of the first derive step, where the tail starts, or the recipe's length. Never throws. */
export function tailStart(recipe: readonly RecipeStep[]): number {
  return notImplemented(recipe);
}

/** Where a new derive step goes: the end of the recipe. Never throws. */
export function deriveInsertIndex(recipe: readonly RecipeStep[]): number {
  return notImplemented(recipe);
}

/**
 * Whether `recipe` gives the prepared rows another shape than the source's, so their fields and
 * key are not the source's (a summary or a stack). Never throws.
 */
export function reshapesRows(recipe: readonly RecipeStep[]): boolean {
  return recipe.some((step) => groupsRows(step) || step.kind === 'stack');
}

/** Whether `step` is the stack Columns owns (RFC 05's multi-column Values). Never throws. */
export function isColumnsStack(step: RecipeStep): boolean {
  return step.kind === 'stack' && step.owner === 'columns';
}

/**
 * Checks the rules a saved or prepared recipe must keep across its steps.
 * @throws ProjectFormatError "A recipe can have only one summarize step." when there is more than one.
 */
export function checkStepOrder(recipe: readonly RecipeStep[]): void {
  if (recipe.filter(groupsRows).length > 1)
    throw new ProjectFormatError('A recipe can have only one summarize step.');
}

/**
 * Where a new summary goes: after the last non-summary step that the Data step owns or that
 * stacks, since a Columns-owned stack sits before the summary. Never throws.
 */
export function summaryInsertIndex(recipe: readonly RecipeStep[]): number {
  return indexAfterLast(
    recipe,
    (step) => !groupsRows(step) && (step.owner === 'data' || step.kind === 'stack'),
  );
}

/**
 * Where a new filter from the "Filter rows" control goes: after the last non-summary step the
 * Data step owns, so it reads what an earlier stack or filter left, and before the summary and
 * any step managed in Columns after it.
 * @throws Never.
 */
export function filterInsertIndex(recipe: readonly RecipeStep[]): number {
  return indexAfterLast(recipe, (step) => !groupsRows(step) && step.owner === 'data');
}

/** Where a new Columns stack goes: at the summary, or at the end when there is none. Never throws. */
export function columnsStackInsertIndex(recipe: readonly RecipeStep[]): number {
  const summary = recipe.findIndex(groupsRows);
  return summary === -1 ? recipe.length : summary;
}

/** Where a new Data-owned stack goes: before the summary and the Columns stack, or last. Never throws. */
export function dataStackInsertIndex(recipe: readonly RecipeStep[]): number {
  const later = recipe.findIndex((candidate) => groupsRows(candidate) || isColumnsStack(candidate));
  return later === -1 ? recipe.length : later;
}

/**
 * Whether a new sort belongs after the first summary: there is one, no Columns-owned stack pins
 * the order (RFC 05 keeps every non-summary step before it), and every key is a column the
 * summary writes, so a key the summary drops still sorts the rows it reads.
 */
function sortsSummaryOutput(
  recipe: readonly RecipeStep[],
  by: readonly SortKey[],
  source: DataRow[],
): boolean {
  const summary = recipe.find((step) => step.kind === 'summarize');
  if (summary?.kind !== 'summarize' || recipe.some(isColumnsStack)) return false;
  const written = [...summary.groupby, summaryField(source, summary)];
  return by.every(({ column }) => written.includes(column));
}

/**
 * Where a new sort goes: after the summary when every key is a column it writes and no Columns
 * stack pins the order, else before the first summary or Columns stack, else at the end.
 * @param source - The source rows, which name a count summary's measure.
 */
export function sortInsertIndex(
  recipe: readonly RecipeStep[],
  by: readonly SortKey[],
  source: DataRow[],
): number {
  if (sortsSummaryOutput(recipe, by, source)) return recipe.length;
  const later = recipe.findIndex((step) => groupsRows(step) || isColumnsStack(step));
  return later < 0 ? recipe.length : later;
}

/**
 * The sentence refusing to move step `id` to index `to`, or undefined when the move is fine (or
 * `id` or `to` is not in the recipe, which the operation refuses itself). Never throws.
 */
export function moveRefusal(
  recipe: readonly RecipeStep[],
  id: string,
  to: number,
): string | undefined {
  const from = recipe.findIndex((step) => step.id === id);
  if (from < 0 || to < 0 || to >= recipe.length) return undefined;
  const moved = recipe.toSpliced(from, 1).toSpliced(to, 0, recipe[from]);
  const stackAt = moved.findIndex(isColumnsStack);
  if (stackAt < 0) return undefined;
  const misplaced = moved.some(
    (step, index) => groupsRows(step) !== index > stackAt && index !== stackAt,
  );
  return misplaced ? MANAGED_IN_COLUMNS : undefined;
}
