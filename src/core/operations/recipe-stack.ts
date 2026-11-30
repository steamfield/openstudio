/**
 * `recipe.stack`: folding columns into series as a recipe step, added or edited in place. A step
 * owned by Columns is placed with `withColumnsStack` (`src/core/recipe/columns-stack.ts`); a Data
 * step goes before the summary and before the Columns stack, so that one stays last.
 */

import { fieldType } from '../document';
import { RESERVED_HEADINGS } from '../import/table';
import type { FieldType } from '../import/types';
import { prepareProject, type StudioProject } from '../project';
import { withColumnsStack } from '../recipe/columns-stack';
import type { RecipeStep, StepOwner } from '../recipe/types';
import {
  callInput,
  defineOperation,
  readColumnNames,
  readOneOf,
  readOptional,
  readString,
} from './define';
import { type AnyOperationDef, type OperationContext, OperationRefusedError } from './types';

/**
 * A `recipe.stack` input. Label: "Stack 5 columns into company / revenue". Refusals: under two
 * columns ("Choose at least two columns to stack."); mixed types ("Stack columns of one type.
 * Rate is a number and Note is text."); a key or value name that is empty or taken (the heading
 * sentence).
 */
export interface StackInput {
  /** The stack step to edit in place, keeping its id; absent adds a new step. */
  id?: string;
  columns: string[];
  key: string;
  value: string;
  /** `columns` when RFC 05's Columns creates the step; absent means `data`. */
  owner?: StepOwner;
}

const OWNERS: readonly StepOwner[] = ['data', 'columns'];
const RESERVED_SENTENCE = 'Rename the reserved column heading before importing.';
const TYPE_NAMES: Record<FieldType, string> = { number: 'a number', date: 'a date', text: 'text' };

/** A stack step as a recipe holds it, without its id and owner. */
type StackFields = Pick<StackInput, 'columns' | 'key' | 'value'>;

/**
 * Refuses columns of more than one type, naming the first column and the first that differs.
 * Columns the source lacks are left to the recipe's own field check.
 * @throws {OperationRefusedError} "Stack columns of one type. Rate is a number and Note is text."
 */
function refuseMixedTypes(project: StudioProject, columns: readonly string[]): void {
  const present = new Set(project.source.flatMap(Object.keys));
  const typed = columns
    .filter((column) => present.has(column))
    .map((column) => ({ column, type: fieldType(project.source, column, project.sourceFields) }));
  const [first] = typed;
  const other = typed.find(({ type }) => type !== first?.type);
  if (!first || !other) return;
  throw new OperationRefusedError(
    `Stack columns of one type. ${first.column} is ${TYPE_NAMES[first.type]} and ${other.column} is ${TYPE_NAMES[other.type]}.`,
  );
}

/**
 * The Data-owned stack with `id` replaced by `fields`, keeping its place and id.
 * @throws {OperationRefusedError} When no stack has that id, or Columns owns it.
 */
function editedDataStack(recipe: RecipeStep[], id: string, fields: StackFields): RecipeStep[] {
  const current = recipe.find((step) => step.id === id);
  if (!current || current.kind !== 'stack')
    throw new OperationRefusedError(`The recipe has no stack step “${id}”.`);
  if (current.owner === 'columns')
    throw new OperationRefusedError('This step is managed in Columns.');
  return recipe.map((step) => (step === current ? { ...current, ...fields } : step));
}

/** The recipe with a new Data-owned stack before the summary and the Columns stack, or last. */
function withNewDataStack(recipe: RecipeStep[], step: RecipeStep): RecipeStep[] {
  const later = recipe.findIndex(
    (candidate) =>
      candidate.kind === 'summarize' ||
      (candidate.kind === 'stack' && candidate.owner === 'columns'),
  );
  const at = later === -1 ? recipe.length : later;
  return [...recipe.slice(0, at), step, ...recipe.slice(at)];
}

/**
 * The recipe with the stack `input` describes, added or edited where its owner places it.
 * @throws {OperationRefusedError} When `input.id` names no Data-owned stack.
 */
function stackedRecipe(
  project: StudioProject,
  { id, owner = 'data', ...fields }: StackInput,
  context: OperationContext,
): RecipeStep[] {
  if (owner === 'columns') {
    const current = project.recipe.find((step) => step.kind === 'stack' && step.owner === owner);
    const step: RecipeStep = {
      id: current?.id ?? context.newId(),
      owner,
      kind: 'stack',
      ...fields,
    };
    return withColumnsStack(project.recipe, step);
  }
  if (id !== undefined) return editedDataStack(project.recipe, id, fields);
  const step: RecipeStep = { id: context.newId(), owner, kind: 'stack', ...fields };
  return withNewDataStack(project.recipe, step);
}

/**
 * Folds the input's columns into its key and value, then prepares the chart from the recipe.
 * @throws {OperationRefusedError} Under two columns, mixed types, a reserved name or an unknown id.
 * @throws {ProjectFormatError} With the heading sentence when the key or value is empty, the same
 *   as the other, or a column the stack keeps; or when a stacked column is missing.
 */
function runStack(
  project: StudioProject,
  input: StackInput,
  context: OperationContext,
): StudioProject {
  if (input.columns.length < 2)
    throw new OperationRefusedError('Choose at least two columns to stack.');
  refuseMixedTypes(project, input.columns);
  if (RESERVED_HEADINGS.has(input.key) || RESERVED_HEADINGS.has(input.value))
    throw new OperationRefusedError(RESERVED_SENTENCE);
  return prepareProject(project, stackedRecipe(project, input, context));
}

/**
 * The input with each column listed once, in the order given, and the names trimmed.
 * @throws {OperationInputError} Naming the field that does not parse.
 */
function parseStack(input: unknown): StackInput {
  const id = readOptional(input, 'id', readString);
  const owner = readOptional(input, 'owner', (value, field) => readOneOf(value, field, OWNERS));
  return {
    ...(id !== undefined && { id }),
    columns: [...new Set(readColumnNames(input, 'columns'))],
    key: readString(input, 'key').trim(),
    value: readString(input, 'value').trim(),
    ...(owner !== undefined && { owner }),
  };
}

/** The recipe stack operations, in the registry through `AREA_OPERATIONS`. */
export const recipeStackOperations = [
  defineOperation({
    name: 'recipe.stack',
    callInput: callInput<StackInput>(),
    parse: parseStack,
    label: ({ columns, key, value }) => `Stack ${columns.length} columns into ${key} / ${value}`,
    run: runStack,
  }),
] as const satisfies readonly AnyOperationDef[];
