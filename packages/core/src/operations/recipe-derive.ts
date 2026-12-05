/** Adds or edits a derive step, checks hidden reads and reports prepared row count changes. */

import { prepareProject, type StudioProject } from '../project';
import { stepLabel } from '../recipe/labels';
import { deriveInsertIndex } from '../recipe/order';
import { proposedRecipeShape } from '../recipe/step-fields';
import {
  type ParsedTransform,
  parseTransform,
  ROW_PRESERVING_KEYS,
} from '../recipe/transform-parse';
import { transformReads, transformWrites } from '../recipe/transforms';
import type { DeriveTransform, RecipeStep } from '../recipe/types';
import { chartColumns } from '../shipped-data';
import { callInput, defineOperation, readObject, readOptional, readString } from './define';
import { refuseIfStepReads } from './source-columns';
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

/** Whether a parsed transform is one of the kinds a derive step holds. */
function isDeriveTransform(transform: ParsedTransform): transform is DeriveTransform {
  return !(
    'filter' in transform ||
    'aggregate' in transform ||
    'timeUnit' in transform ||
    'fold' in transform
  );
}

/**
 * Reads the optional id and one supported transform, refusing other input keys.
 * @throws OperationInputError when a field does not parse or an input key is unsupported.
 * @throws Error when the parser returns a non-derive transform despite the allowed keys.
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
  const parsed = parseTransform(fields.transform, 'transform', ROW_PRESERVING_KEYS);
  if (!parsed.ok) throw new OperationInputError(parsed.message, { cause: parsed.cause });
  const transform = parsed.value;
  if (!isDeriveTransform(transform))
    throw new Error('parseTransform returned a non-derive transform');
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
      throw new OperationRefusedError(`There is no derived step “${id}” in the recipe.`);
    return recipe.map((step) => (step === current ? { ...current, transform } : step));
  }
  const step: RecipeStep = { id: context.newId(), owner: 'data', kind: 'derive', transform };
  return recipe.toSpliced(deriveInsertIndex(recipe), 0, step);
}

/**
 * Refuses removing an edited output name that the chart still reads.
 * @throws OperationRefusedError when an encoded output is absent from the replacement transform.
 */
function refuseEncodedRename(project: StudioProject, { id, transform }: DeriveInput): void {
  if (id === undefined) return;
  const current = project.recipe.find((step) => step.id === id);
  if (current?.kind !== 'derive') return;
  const kept = new Set(transformWrites(transform).map(({ name }) => name));
  const encoded = new Set(chartColumns(project.spec));
  const removed = transformWrites(current.transform).find(
    ({ name }) => !kept.has(name) && encoded.has(name),
  );
  if (removed)
    throw new OperationRefusedError(
      `${removed.name} is used by the chart. Keep the name, or choose another field first.`,
    );
}

/**
 * Refuses dropping an edited output that a later recipe step reads.
 * @throws OperationRefusedError when a removed output has a later reader.
 */
function refuseReadRename(project: StudioProject, { id, transform }: DeriveInput): void {
  const index = project.recipe.findIndex((step) => step.id === id);
  const current = project.recipe[index];
  if (current?.kind !== 'derive') return;
  const kept = new Set(transformWrites(transform).map(({ name }) => name));
  for (const { name } of transformWrites(current.transform))
    if (!kept.has(name)) refuseIfStepReads(project.recipe.slice(index + 1), name);
}

/**
 * Prepares derived rows after refusing reads of hidden columns.
 * @throws OperationRefusedError when a read is hidden, a used output is removed or the id names no derive step.
 * @throws ProjectFormatError when preparation refuses the recipe's fields or order.
 * @throws Error when id allocation or the transform engine fails.
 * @throws TypeError when preparation cannot convert or serialize a cell.
 */
function runDerive(
  project: StudioProject,
  input: DeriveInput,
  context: OperationContext,
): StudioProject | NoticedProject {
  const recipe = derivedRecipe(project.recipe, input, context);
  refuseReadRename(project, input);
  refuseEncodedRename(project, input);
  for (const { field } of transformReads(input.transform, 'transform')) {
    if (project.columns?.[field]?.hidden === true)
      throw new OperationRefusedError(`${field} is hidden. Show it before deriving from it.`);
  }
  proposedRecipeShape(project, recipe);
  const next = prepareProject(project, recipe);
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
 * @throws OperationRefusedError from run when an id, hidden read or removal of a used output is refused.
 * @throws ProjectFormatError from run when preparation refuses the recipe.
 * @throws Error from parse when the parser violates its allowed kinds, or from run when id allocation or the transform engine fails.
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
