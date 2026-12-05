/**
 * Rules that span recipe steps, kept apart from the per-kind modules in `recipe/kinds/`: which
 * steps group rows, which reshape them, where a new step of each kind goes, and which moves the
 * recipe refuses. Every placement decision the operations and the Data step make comes from here.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '../errors';
import { summaryField } from './summarize';
import { transformWrites } from './transforms';
import type { RecipeStep, SortKey } from './types';

/** The refusal for a step placed before a derive step, or a derive step moved out of the tail. */
export const DERIVE_TAIL = 'Derived steps come last in the recipe.';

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

/** Narrows a summary for access to its fields. */
function summaryStep(step: RecipeStep): step is Extract<RecipeStep, { kind: 'summarize' }> {
  return groupsRows(step);
}

/** Narrows a derive step for access to its transform. */
function deriveStep(step: RecipeStep): step is Extract<RecipeStep, { kind: 'derive' }> {
  return isDerive(step);
}

/** The index of the first derive step, where the tail starts, or the recipe's length. Never throws. */
export function tailStart(recipe: readonly RecipeStep[]): number {
  const index = recipe.findIndex(isDerive);
  return index < 0 ? recipe.length : index;
}

/** Where a new derive step goes: the end of the recipe. Never throws. */
export function deriveInsertIndex(recipe: readonly RecipeStep[]): number {
  return recipe.length;
}

/**
 * Whether `recipe` gives the prepared rows another shape than the source's, so their fields and
 * key are not the source's (a summary, stack or derive). Never throws.
 */
export function reshapesRows(recipe: readonly RecipeStep[]): boolean {
  return recipe.some((step) => groupsRows(step) || isDerive(step) || step.kind === 'stack');
}

/** Whether `step` is the stack Columns owns (RFC 05's multi-column Values). Never throws. */
export function isColumnsStack(step: RecipeStep): boolean {
  return step.kind === 'stack' && step.owner === 'columns';
}

/** Whether every step after the first derive is a derive or a sort reading an earlier output. */
function validTail(recipe: readonly RecipeStep[]): boolean {
  const outputs = new Set<string>();
  let inTail = false;
  for (const step of recipe) {
    if (deriveStep(step)) {
      inTail = true;
      for (const { name } of transformWrites(step.transform)) outputs.add(name);
    } else if (
      inTail &&
      (step.kind !== 'sort' || !step.by.some(({ column }) => outputs.has(column)))
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Checks the rules a saved or prepared recipe must keep across its steps.
 * @throws ProjectFormatError When there is more than one summary or the derive tail is invalid.
 */
export function checkStepOrder(recipe: readonly RecipeStep[]): void {
  if (recipe.filter(groupsRows).length > 1)
    throw new ProjectFormatError('A recipe can have only one summarize step.');
  if (!validTail(recipe)) throw new ProjectFormatError(DERIVE_TAIL);
}

/**
 * Where a new summary goes: after the last non-summary step that the Data step owns or that
 * stacks, since a Columns-owned stack sits before the summary. Never throws.
 */
export function summaryInsertIndex(recipe: readonly RecipeStep[]): number {
  return Math.min(
    tailStart(recipe),
    indexAfterLast(
      recipe,
      (step) =>
        !groupsRows(step) && !isDerive(step) && (step.owner === 'data' || step.kind === 'stack'),
    ),
  );
}

/**
 * Where a new filter from the "Filter rows" control goes: after the last non-summary step the
 * Data step owns, so it reads what an earlier stack or filter left, and before the summary and
 * any step managed in Columns after it.
 * @throws Never.
 */
export function filterInsertIndex(recipe: readonly RecipeStep[]): number {
  return Math.min(
    tailStart(recipe),
    indexAfterLast(recipe, (step) => !groupsRows(step) && !isDerive(step) && step.owner === 'data'),
  );
}

/** Where a new Columns stack goes: at the summary, or at the end when there is none. Never throws. */
export function columnsStackInsertIndex(recipe: readonly RecipeStep[]): number {
  const summary = recipe.findIndex(groupsRows);
  return Math.min(tailStart(recipe), summary === -1 ? recipe.length : summary);
}

/** Where a new Data-owned stack goes: before the summary and the Columns stack, or last. Never throws. */
export function dataStackInsertIndex(recipe: readonly RecipeStep[]): number {
  const later = recipe.findIndex((candidate) => groupsRows(candidate) || isColumnsStack(candidate));
  return Math.min(tailStart(recipe), later === -1 ? recipe.length : later);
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
  const summary = recipe.find(summaryStep);
  if (!summary || recipe.some(isColumnsStack)) return false;
  const written = [...summary.groupby, summaryField(source, summary)];
  return by.every(({ column }) => written.includes(column));
}

/**
 * Where a new sort goes: after the summary when every key is a column it writes and no Columns
 * stack pins the order, else before the first summary or Columns stack. A sort reading a derive
 * output goes at the end; every other sort stays before the derive tail.
 * @param source - The source rows, which name a count summary's measure.
 */
export function sortInsertIndex(
  recipe: readonly RecipeStep[],
  by: readonly SortKey[],
  source: DataRow[],
): number {
  const outputs = recipe.filter(deriveStep).flatMap((step) => transformWrites(step.transform));
  if (by.some(({ column }) => outputs.some(({ name }) => name === column))) return recipe.length;
  if (sortsSummaryOutput(recipe, by, source)) return tailStart(recipe);
  const later = recipe.findIndex((step) => groupsRows(step) || isColumnsStack(step));
  return Math.min(tailStart(recipe), later < 0 ? recipe.length : later);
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
  if (isDerive(recipe[from]) && to < tailStart(recipe)) return DERIVE_TAIL;
  const moved = recipe.toSpliced(from, 1).toSpliced(to, 0, recipe[from]);
  const previousTail = recipe.slice(tailStart(recipe));
  if (
    !validTail(moved) ||
    (isDerive(recipe[from]) &&
      previousTail.some(
        (step) =>
          step.kind === 'sort' &&
          moved.findIndex((candidate) => candidate.id === step.id) < tailStart(moved),
      ))
  )
    return DERIVE_TAIL;
  const stackAt = moved.findIndex(isColumnsStack);
  if (stackAt < 0) return undefined;
  const misplaced = moved.some(
    (step, index) =>
      index !== stackAt &&
      (groupsRows(step) ||
        isDerive(step) ||
        (step.kind === 'sort' && index >= tailStart(moved))) !==
        index > stackAt,
  );
  return misplaced ? MANAGED_IN_COLUMNS : undefined;
}
