/**
 * `recipe.setSort`, `recipe.removeStep` and `recipe.moveStep`: the sort step, and removing and
 * reordering any step from the recipe list. Steps managed in Columns are never removed or moved.
 */

import { fieldType } from '../document';
import { prepareProject, type StudioProject } from '../project';
import { isPlainObjectList } from '../project-format/fields';
import { cellText, columnFormat } from '../reading/cells';
import { stepLabel, type ValueText } from '../recipe/labels';
import type { RecipeStep, SortKey } from '../recipe/types';
import { defineOperation, readNumber, readObject, readOneOf, readString } from './define';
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

const MANAGED_IN_COLUMNS = 'This step is managed in Columns.';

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
 * `recipe` with its one sort step replaced in place, or a new one added at the end; removed when
 * `by` is empty.
 */
export function withSortStep(
  recipe: readonly RecipeStep[],
  by: SortKey[],
  newId: () => string,
): RecipeStep[] {
  const at = recipe.findIndex((step) => step.kind === 'sort');
  if (!by.length) return recipe.filter((_step, index) => index !== at);
  const step: RecipeStep = {
    id: at < 0 ? newId() : recipe[at].id,
    owner: 'data',
    kind: 'sort',
    by,
  };
  if (at < 0) {
    const stackAt = recipe.findIndex(isColumnsStack);
    return stackAt < 0 ? [...recipe, step] : recipe.toSpliced(stackAt, 0, step);
  }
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
    withSortStep(project.recipe, by, () => context.newId()),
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

/** @throws {OperationRefusedError} As `findStep`. */
function removeStep(project: StudioProject, { id }: RemoveStepInput): StudioProject {
  const { index } = findStep(project, id);
  return prepareProject(
    project,
    project.recipe.filter((_step, at) => at !== index),
  );
}

function isColumnsStack(step: RecipeStep): boolean {
  return step.kind === 'stack' && step.owner === 'columns';
}

/**
 * The sentence refusing to move step `id` to index `to`, or undefined when the move is fine.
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
    (step, index) => (step.kind === 'summarize') !== index > stackAt && index !== stackAt,
  );
  return misplaced ? MANAGED_IN_COLUMNS : undefined;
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

/**
 * How a step label writes a filter's stored value: in its column's reading format, so a number
 * stored as "1234.5" in a decimal-comma column reads "1.234,5". Text stays as stored. The recipe
 * list and the undo labels both use it.
 */
export function listedValueText(
  project: Pick<StudioProject, 'source' | 'sourceFields' | 'columns'>,
): ValueText {
  return (column, value) => {
    const type = fieldType(project.source, column, project.sourceFields);
    if (type === 'text') return value;
    const format = columnFormat(type, project.columns?.[column]?.format);
    return cellText(type === 'number' ? Number(value) : value, format);
  };
}

/** The label of the step `id` as the recipe has it now. */
function stepName(project: StudioProject, id: string): string {
  const step = project.recipe.find((candidate) => candidate.id === id);
  return step ? stepLabel(step, listedValueText(project)) : 'step';
}

/** The recipe list operations, in the registry through `AREA_OPERATIONS`. */
export const recipeStepOperations: readonly AnyOperationDef[] = [
  defineOperation({
    name: 'recipe.setSort',
    parse: readSetSort,
    label: sortLabel,
    run: setSort,
  }),
  defineOperation({
    name: 'recipe.removeStep',
    parse: (input): RemoveStepInput => ({ id: readString(input, 'id') }),
    label: ({ id }, project) => `Remove the step “${stepName(project, id)}”`,
    run: removeStep,
  }),
  defineOperation({
    name: 'recipe.moveStep',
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
];
