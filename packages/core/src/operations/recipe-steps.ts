/**
 * `recipe.setSort`, `recipe.removeStep` and `recipe.moveStep`: the sort step, and removing and
 * reordering any step from the recipe list. Steps managed in Columns are never removed or moved.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { prepareProject, type StudioProject } from '../project';
import { isPlainObjectList } from '../project-format/fields';
import { kindOf } from '../recipe/kinds';
import { stepLabel } from '../recipe/labels';
import { MANAGED_IN_COLUMNS, moveRefusal, sortInsertIndex, tailStart } from '../recipe/order';
import type { RecipeStep, SortKey } from '../recipe/types';
import {
  callInput,
  defineOperation,
  readNumber,
  readObject,
  readOneOf,
  readString,
} from './define';
import { filterValueText } from './recipe-filter';
import { refuseIfStepReads } from './source-columns';
import {
  type AnyOperationDef,
  type OperationContext,
  OperationInputError,
  OperationRefusedError,
} from './types';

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

/** @throws {OperationInputError} When `by` is not a list of `{ column, direction }` keys. */
function readSetSort(input: unknown): SetSortInput {
  const { by } = readObject(input, []);
  if (!isPlainObjectList(by)) throw new OperationInputError('“by” must be a list of sort keys.');
  return {
    by: by.map((key) => ({
      column: readString(key, 'column'),
      direction: readOneOf(key, 'direction', ['ascending', 'descending']),
    })),
  };
}

/** "Sort by value, largest first", joining several keys with "then"; "Remove the sort" for none. */
function sortLabel({ by }: SetSortInput): string {
  if (!by.length) return 'Remove the sort';
  const keys = by.map(
    ({ column, direction }) =>
      `${column}, ${direction === 'descending' ? 'largest first' : 'smallest first'}`,
  );
  return `Sort by ${keys.join(', then ')}`;
}

/**
 * Replaces or inserts the sort according to `sortInsertIndex`, keeping an existing sort in place
 * unless its new keys move it across the derive tail boundary. Empty keys remove it.
 * @param source - The source rows, which name a count summary's measure.
 */
export function withSortStep(
  recipe: readonly RecipeStep[],
  by: SortKey[],
  newId: () => string,
  source: DataRow[] = [],
): RecipeStep[] {
  const at = recipe.findIndex((step) => step.kind === 'sort');
  if (!by.length) return recipe.filter((_step, index) => index !== at);
  const step: RecipeStep = {
    id: at < 0 ? newId() : recipe[at].id,
    owner: 'data',
    kind: 'sort',
    by,
  };
  if (at < 0) return recipe.toSpliced(sortInsertIndex(recipe, by, source), 0, step);
  const rest = recipe.toSpliced(at, 1);
  const boundary = tailStart(rest);
  const insertAt = sortInsertIndex(rest, by, source);
  const wasInTail = at >= tailStart(recipe);
  const belongsInTail = boundary < rest.length && insertAt > boundary;
  if (wasInTail !== belongsInTail) return rest.toSpliced(insertAt, 0, step);
  return recipe.map((old, index) => (index === at ? step : old));
}

/**
 * The project with its one sort step set, or removed when `by` is empty.
 * @throws {ProjectFormatError} With the sort sentence when a key's column is not in the data there.
 */
function setSort(
  project: StudioProject,
  { by }: SetSortInput,
  context: OperationContext,
): StudioProject {
  if (!by.length && !project.recipe.some((step) => step.kind === 'sort')) return project;
  return prepareProject(
    project,
    withSortStep(project.recipe, by, () => context.newId(), project.source),
  );
}

/**
 * The step called `id` with its place in the recipe.
 * @throws {OperationRefusedError} When no step has the id, or it is managed in Columns.
 */
function findStep(project: StudioProject, id: string): { step: RecipeStep; index: number } {
  const index = project.recipe.findIndex((step) => step.id === id);
  if (index < 0) throw new OperationRefusedError('That step is no longer in the recipe.');
  const step = project.recipe[index];
  if (step.owner === 'columns') throw new OperationRefusedError(MANAGED_IN_COLUMNS);
  return { step, index };
}

/**
 * Removes a step after refusing outputs a later step reads.
 * @throws OperationRefusedError when the step is missing, managed in Columns or has a later reader.
 * @throws ProjectFormatError when preparation refuses the remaining recipe.
 * @throws Error when the recipe engine cannot run.
 * @throws TypeError when a recipe cell cannot be converted or serialized.
 */
function removeStep(project: StudioProject, { id }: RemoveStepInput): StudioProject {
  const { step, index } = findStep(project, id);
  if (step.kind === 'derive') {
    const outputs = kindOf(step).writes(step, {
      source: project.source,
      stackKeys: new Set<string>(),
    });
    for (const name of outputs) refuseIfStepReads(project.recipe.slice(index + 1), name);
  }
  return prepareProject(
    project,
    project.recipe.filter((_step, at) => at !== index),
  );
}

/**
 * @throws {OperationRefusedError} As `findStep`, or when `to` is not a place in the recipe.
 * @throws {ProjectFormatError} With the missing-column sentence of a step the new order breaks.
 */
function moveStep(project: StudioProject, { id, to }: MoveStepInput): StudioProject {
  const { step, index } = findStep(project, id);
  if (!Number.isInteger(to) || to < 0 || to >= project.recipe.length)
    throw new OperationRefusedError(
      `There is no place ${to + 1} in a recipe of ${project.recipe.length} steps.`,
    );
  const refusal = moveRefusal(project.recipe, id, to);
  if (refusal) throw new OperationRefusedError(refusal);
  const rest = project.recipe.filter((_step, at) => at !== index);
  return prepareProject(project, rest.toSpliced(to, 0, step));
}

/** The label of the step `id` as the recipe has it now. */
function stepName(project: StudioProject, id: string): string {
  const step = project.recipe.find((candidate) => candidate.id === id);
  return step
    ? stepLabel(step, (column, value) => filterValueText(project, column, value))
    : 'step';
}

/** The recipe list operations, in the registry through `AREA_OPERATIONS`. */
export const recipeStepOperations = [
  defineOperation({
    name: 'recipe.setSort',
    callInput: callInput<SetSortInput>(),
    parse: readSetSort,
    label: sortLabel,
    run: setSort,
  }),
  defineOperation({
    name: 'recipe.removeStep',
    callInput: callInput<RemoveStepInput>(),
    parse: (input): RemoveStepInput => ({ id: readString(input, 'id') }),
    label: ({ id }, project) => `Remove the step “${stepName(project, id)}”`,
    run: removeStep,
  }),
  defineOperation({
    name: 'recipe.moveStep',
    callInput: callInput<MoveStepInput>(),
    parse: (input): MoveStepInput => ({
      id: readString(input, 'id'),
      to: readNumber(input, 'to'),
    }),
    label: ({ id, to }, project) => {
      const index = project.recipe.findIndex((step) => step.id === id);
      return `Move “${stepName(project, id)}” ${to < index ? 'up' : 'down'}`;
    },
    run: moveStep,
  }),
] as const satisfies readonly AnyOperationDef[];
