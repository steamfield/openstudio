/** Adds or edits a derive step, checks hidden reads and reports prepared row count changes. */

import { prepareProject, type StudioProject } from '../project';
import { stepLabel } from '../recipe/labels';
import { deriveInsertIndex } from '../recipe/order';
import { parseTransform, ROW_PRESERVING_KEYS } from '../recipe/transform-parse';
import { transformReads } from '../recipe/transforms';
import type { DeriveTransform, RecipeStep } from '../recipe/types';
import { callInput, defineOperation, readObject, readOptional, readString } from './define';
import {
  type AnyOperationDef,
  type NoticedProject,
  type OperationContext,
  OperationInputError,
  OperationRefusedError,
} from './types';

/** A `recipe.derive` input: the transform to save, and the id of the derive step to edit. */
export interface DeriveInput {
  id?: string;
  transform: DeriveTransform;
}

const COUNT = new Intl.NumberFormat('en-US');

/**
 * Reads the optional id and one supported transform, refusing other input keys.
 * @throws OperationInputError when a field does not parse or an input key is unsupported.
 */
function parseDerive(input: unknown): DeriveInput {
  const fields = readObject(input, []);
  for (const key of Object.keys(fields)) {
    if (key !== 'id' && key !== 'transform')
      throw new OperationInputError(
        `“${key}” is not supported; received ${JSON.stringify(fields[key])}.`,
      );
  }
  const id = readOptional(fields, 'id', readString);
  const transform = parseTransform(fields.transform, 'transform', ROW_PRESERVING_KEYS);
  if (
    'filter' in transform ||
    'aggregate' in transform ||
    'timeUnit' in transform ||
    'fold' in transform
  )
    throw new OperationInputError('“transform” must be a derived transform.');
  return { ...(id === undefined ? {} : { id }), transform };
}

/**
 * Replaces the named derive step in place or appends a new step at the tail's end.
 * @throws OperationRefusedError when the id does not name a derive step.
 * @throws Error when id allocation fails.
 */
function derivedRecipe(
  recipe: RecipeStep[],
  { id, transform }: DeriveInput,
  context: OperationContext,
): RecipeStep[] {
  if (id !== undefined) {
    const current = recipe.find((step) => step.id === id);
    if (!current || current.kind !== 'derive')
      throw new OperationRefusedError('That derived step is no longer in the recipe.');
    return recipe.map((step) => (step === current ? { ...current, transform } : step));
  }
  const step: RecipeStep = { id: context.newId(), owner: 'data', kind: 'derive', transform };
  return recipe.toSpliced(deriveInsertIndex(recipe), 0, step);
}

/**
 * Prepares derived rows after refusing reads of hidden columns.
 * @throws OperationRefusedError when a read column is hidden or the id names no derive step.
 * @throws ProjectFormatError when preparation refuses the recipe's fields or order.
 * @throws Error when id allocation or the transform engine fails.
 * @throws TypeError when preparation cannot convert or serialize a cell.
 */
function runDerive(
  project: StudioProject,
  input: DeriveInput,
  context: OperationContext,
): StudioProject | NoticedProject {
  for (const { field } of transformReads(input.transform, 'transform')) {
    if (project.columns?.[field]?.hidden === true)
      throw new OperationRefusedError(`${field} is hidden. Show it before deriving from it.`);
  }
  const next = prepareProject(project, derivedRecipe(project.recipe, input, context));
  const before = project.spec.data.length;
  const after = next.spec.data.length;
  if (before === after) return next;
  return {
    project: next,
    notice: `${COUNT.format(before)} → ${COUNT.format(after)} prepared rows`,
  };
}

/** The derive operation, in the registry through `AREA_OPERATIONS`.
 * @throws OperationInputError from parse when input is malformed.
 * @throws OperationRefusedError from run when an id or hidden read is refused.
 * @throws ProjectFormatError from run when preparation refuses the recipe.
 * @throws Error from run when id allocation or the transform engine fails.
 * @throws TypeError from run when preparation cannot convert or serialize a cell.
 */
export const recipeDeriveOperations = [
  defineOperation({
    name: 'recipe.derive',
    callInput: callInput<DeriveInput>(),
    parse: parseDerive,
    label: ({ id, transform }) =>
      `${id === undefined ? 'Add' : 'Edit'} the step “${stepLabel({ id: id ?? '', owner: 'data', kind: 'derive', transform })}”`,
    run: runDerive,
  }),
] as const satisfies readonly AnyOperationDef[];
