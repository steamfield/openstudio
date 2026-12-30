/**
 * `recipe.setFilter` and `recipe.clearFilter`: the multi-condition row filter as a recipe step,
 * with values typed in the column's format and stored canonical (a number as `String(n)`, a date
 * as its ISO text, text as written).
 */

import { fieldType } from '../document';
import { prepareProject, type StudioProject } from '../project';
import { isPlainObject, isPlainObjectList } from '../project-format/fields';
import { cellText, columnFormat, readCell } from '../reading/cells';
import type { ColumnFormat } from '../reading/types';
import { conditionText } from '../recipe/condition-text';
import type { FilterRecipeStep } from '../recipe/filter';
import { stepLabel } from '../recipe/labels';
import { filterInsertIndex } from '../recipe/order';
import { recipeResult } from '../recipe/run';
import type { FilterCondition, FilterOp, RecipeStep } from '../recipe/types';
import {
  callInput,
  defineOperation,
  readColumnNames,
  readOneOf,
  readOptional,
  readString,
} from './define';
import { checkNewFilter } from './recipe-filter-check';
import {
  type AnyOperationDef,
  type OperationContext,
  OperationInputError,
  OperationRefusedError,
} from './types';

/**
 * A `recipe.setFilter` input. Label: "Filter rows: year ≥ 2019" for one condition, "Filter rows:
 * 3 conditions" for more. Refusals: a missing column ("The filter field is missing from the
 * source."), a value that does not read in the column's format (the cell sentence).
 */
export interface SetFilterInput {
  /** The filter step to edit in place, keeping its id and position; absent adds a new step. */
  id?: string;
  match: 'all' | 'any';
  /** 1 to 10 conditions, with values as the author typed them in the column's format. */
  conditions: FilterCondition[];
}

/** A `recipe.clearFilter` input. Label: "Remove the filter". Refusal: an unknown id. */
export interface ClearFilterInput {
  id: string;
}

/** The most conditions one filter holds. */
export const MAX_CONDITIONS = 10;

const FILTER_OPS: readonly FilterOp[] = [
  'equals',
  'notEquals',
  'gt',
  'gte',
  'lt',
  'lte',
  'oneOf',
  'isEmpty',
  'isNotEmpty',
];

/** The refusal for a step that RFC 05's Columns control manages. */
const COLUMNS_SENTENCE = 'This step is managed in Columns.';

/**
 * One condition as the input gives it, before its values are read.
 * @throws {OperationInputError} Naming the condition and its field that does not parse.
 */
function readCondition(raw: Record<string, unknown>, index: number): FilterCondition {
  try {
    const column = readString(raw, 'column');
    const op = readOneOf(raw, 'op', FILTER_OPS);
    if (op === 'oneOf') return { column, op, values: readColumnNames(raw, 'values') };
    if (op === 'isEmpty' || op === 'isNotEmpty') return { column, op };
    return { column, op, value: readString(raw, 'value') };
  } catch (cause) {
    if (!(cause instanceof OperationInputError)) throw cause;
    throw new OperationInputError(`Condition ${index + 1}: ${cause.message}`, { cause });
  }
}

/**
 * Parses a `recipe.setFilter` input.
 * @throws {OperationInputError} Naming the field that does not parse, or “conditions” when it is
 *   not a list of 1 to 10 conditions.
 */
function readSetFilter(input: unknown): SetFilterInput {
  const match = readOneOf(input, 'match', ['all', 'any'] as const);
  const raw = isPlainObject(input) ? input.conditions : undefined;
  if (!isPlainObjectList(raw) || raw.length < 1 || raw.length > MAX_CONDITIONS)
    throw new OperationInputError(
      `“conditions” must be a list of 1 to ${MAX_CONDITIONS} conditions.`,
    );
  const id = readOptional(input, 'id', readString);
  const conditions = raw.map(readCondition);
  return id === undefined ? { match, conditions } : { id, match, conditions };
}

/**
 * The format a filter reads `column`'s values in: the source column's stored format, else
 * today's strict one for its type. A stack's value column takes the format of the columns it
 * folds (the stack requires one type); any other column a step wrote reads as text, which is
 * undefined.
 * @throws Never.
 */
export function filterColumnFormat(
  project: StudioProject,
  column: string,
): ColumnFormat | undefined {
  const { source, sourceFields, columns, recipe } = project;
  if (source.some((row) => Object.hasOwn(row, column)))
    return columnFormat(fieldType(source, column, sourceFields), columns?.[column]?.format);
  const stack = recipe.find((step) => step.kind === 'stack' && step.value === column);
  const [folded] = stack?.kind === 'stack' ? stack.columns : [];
  return folded === undefined ? undefined : filterColumnFormat(project, folded);
}

/**
 * A stored filter value written in its column's format, as the author typed it: "1.234,5" for
 * `1234.5` in a decimal-comma column, "15/01/2020" for `2020-01-15` in a DD/MM/YYYY one. Text,
 * and a value its column's format cannot hold, come back as stored.
 * @throws Never.
 */
export function filterValueText(project: StudioProject, column: string, value: string): string {
  const format = filterColumnFormat(project, column);
  if (value === '' || !format) return value;
  if (format.type !== 'number') return cellText(value, format);
  const number = Number(value);
  return Number.isFinite(number) ? cellText(number, format) : value;
}

/**
 * `text` as a filter stores it: the number it reads as (`String(n)`), its ISO date text, the
 * text as written, or empty text for an empty value.
 * @throws {CellReadError} With the cell sentence when the text does not read in the format.
 */
function canonicalValue(text: string, format: ColumnFormat | undefined, column: string): string {
  const value = readCell(text, format, column);
  return value === null ? '' : String(value);
}

/**
 * `condition` with its values stored canonical.
 * @throws {CellReadError} With the cell sentence for a value that does not read.
 * @throws {OperationRefusedError} When a greater or less comparison has no value, or "is one
 *   of" lists none.
 */
function canonicalCondition(project: StudioProject, condition: FilterCondition): FilterCondition {
  const { column } = condition;
  const format = filterColumnFormat(project, column);
  if (condition.op === 'oneOf') {
    const values = condition.values.map((text) => canonicalValue(text, format, column));
    if (!values.length) throw new OperationRefusedError(`List at least one value for ${column}.`);
    return { column, op: 'oneOf', values };
  }
  if (!('value' in condition)) return condition;
  const value = canonicalValue(condition.value, format, column);
  if (!value && condition.op !== 'equals' && condition.op !== 'notEquals')
    throw new OperationRefusedError(`Give the comparison on ${column} a value.`);
  return { column, op: condition.op, value };
}

/**
 * The undo label: "Filter rows: Rate ≥ 1.234,5" for one condition, with its value written in the
 * column's format as the recipe list writes it, and "Filter rows: 3 conditions" for more.
 * @throws {CellReadError} When a value does not read, which `run` has refused first.
 */
function setFilterLabel({ conditions }: SetFilterInput, project: StudioProject): string {
  const [only] = conditions;
  if (conditions.length > 1 || !only) return `Filter rows: ${conditions.length} conditions`;
  const written = conditionText(canonicalCondition(project, only), (column, value) =>
    filterValueText(project, column, value),
  );
  return `Filter rows: ${written}`;
}

/**
 * The Data filter step with the given id, for an edit or removal.
 * @throws {OperationRefusedError} When no filter has that id, or Columns manages it.
 */
function filterStepById(recipe: readonly RecipeStep[], id: string): FilterRecipeStep {
  const step = recipe.find((candidate) => candidate.id === id);
  if (step?.kind !== 'filter')
    throw new OperationRefusedError(`There is no filter step “${id}” in the recipe.`);
  if (step.owner === 'columns') throw new OperationRefusedError(COLUMNS_SENTENCE);
  return step;
}

/**
 * The project with the filter set: the step with `input.id` replaced in place, or a new Data
 * step at `filterInsertIndex`, then prepared.
 * @throws {OperationRefusedError} For an unknown or Columns-managed id, a missing value, or
 *   conditions that keep no row.
 * @throws {CellReadError} With the cell sentence for a value that does not read.
 * @throws {ProjectFormatError} When a condition's column is missing: "The filter field is
 *   missing from the source."
 */
function runSetFilter(
  project: StudioProject,
  input: SetFilterInput,
  context: OperationContext,
): StudioProject {
  const conditions = input.conditions.map((condition) => canonicalCondition(project, condition));
  const { recipe } = project;
  const existing = input.id === undefined ? undefined : filterStepById(recipe, input.id);
  const step: RecipeStep = {
    id: existing?.id ?? context.newId(),
    owner: 'data',
    kind: 'filter',
    match: input.match,
    conditions,
  };
  const next = [...recipe];
  if (existing) next.splice(recipe.indexOf(existing), 1, step);
  else next.splice(filterInsertIndex(recipe), 0, step);
  checkNewFilter(project, next, step);
  return prepareProject(project, next);
}

/** The recipe filter operations, in the registry through `AREA_OPERATIONS`. */
export const recipeFilterOperations = [
  defineOperation({
    name: 'recipe.setFilter',
    callInput: callInput<SetFilterInput>(),
    parse: readSetFilter,
    label: setFilterLabel,
    run: runSetFilter,
  }),
  defineOperation({
    name: 'recipe.clearFilter',
    callInput: callInput<ClearFilterInput>(),
    parse: (input): ClearFilterInput => ({ id: readString(input, 'id') }),
    label: () => 'Remove the filter',
    run: (project, { id }) => {
      const step = filterStepById(project.recipe, id);
      return prepareProject(
        project,
        project.recipe.filter((candidate) => candidate !== step),
      );
    },
  }),
] as const satisfies readonly AnyOperationDef[];

/** Checks the saved filters after a source edit.
 * @throws OperationRefusedError when replaying a saved filter leaves the chart empty. */
export function checkSavedFilters(project: StudioProject): void {
  if (project.spec.data.length || !project.recipe.some((step) => step.kind === 'filter')) return;
  const { emptyFilter } = recipeResult(project.source, project.recipe, project.sourceKey);
  if (!emptyFilter) return;
  const label = stepLabel(emptyFilter, (column, value) => filterValueText(project, column, value));
  const remedy =
    emptyFilter.owner === 'data'
      ? 'Remove this step in Data and try again.'
      : 'Use rows that match this filter.';
  throw new OperationRefusedError(`No rows match “${label}”. ${remedy}`);
}
