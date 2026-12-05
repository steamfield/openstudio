/**
 * Rules that span recipe steps, kept apart from the per-kind modules in `recipe/kinds/`: which
 * steps group rows, which reshape them, where a new step of each kind goes, and which moves the
 * recipe refuses. Every placement decision the operations and the Data step make comes from here.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '../errors';
import type { RecipeStep, SortKey } from './types';

function notImplemented(..._inputs: unknown[]): never {
  throw new Error('not implemented');
}

/** Whether `step` collapses rows into groups: only a summary does. Never throws. */
export function groupsRows(step: RecipeStep): boolean {
  return step.kind === 'summarize';
}

/**
 * Whether `recipe` gives the prepared rows another shape than the source's, so their fields and
 * key are not the source's (a summary or a stack). Never throws.
 */
export function reshapesRows(recipe: readonly RecipeStep[]): boolean {
  return recipe.some((step) => step.kind === 'summarize' || step.kind === 'stack');
}

/** Whether `step` is the stack Columns owns (RFC 05's multi-column Values). Never throws. */
export function isColumnsStack(step: RecipeStep): boolean {
  return step.kind === 'stack' && step.owner === 'columns';
}

/**
 * Checks the rules a saved or prepared recipe must keep across its steps.
 * @throws {ProjectFormatError} "A recipe can have only one summarize step." when there is more than one.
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
  return notImplemented(recipe);
}

/**
 * Where a new filter from the "Filter rows" control goes: after the last non-summary step the
 * Data step owns, and before the summary and any step managed in Columns after it. Never throws.
 */
export function filterInsertIndex(recipe: readonly RecipeStep[]): number {
  return notImplemented(recipe);
}

/** Where a new Columns stack goes: at the summary, or at the end when there is none. Never throws. */
export function columnsStackInsertIndex(recipe: readonly RecipeStep[]): number {
  return notImplemented(recipe);
}

/** Where a new Data-owned stack goes: before the summary and the Columns stack, or last. Never throws. */
export function dataStackInsertIndex(recipe: readonly RecipeStep[]): number {
  return notImplemented(recipe);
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
  return notImplemented(recipe, by, source);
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
  return notImplemented(recipe, id, to);
}
