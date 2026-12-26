/**
 * `data.addColumn`, `data.renameColumn`, `data.deleteColumn` and `data.setColumnHidden`: the
 * column changes the Data grid's column menu and table bar make, each one undo step that
 * prepares the chart again from the recipe.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { regionKeyMatch } from '../geography/predicates';
import { RESERVED_HEADINGS } from '../import/table';
import { lockedIdentityField, prepareProject, type StudioProject } from '../project';
import type { ColumnMeta, PublishedDataPolicy } from '../project-format/types';
import { stepColumns } from '../recipe/broken';
import { kindOf } from '../recipe/kinds';
import { stepLabel } from '../recipe/labels';
import { isDerive } from '../recipe/order';
import type { RecipeStep } from '../recipe/types';
import { renameColumn } from '../rename-column';
import { chartColumns } from '../shipped-data';
import {
  callInput,
  defineOperation,
  readBoolean,
  readNumber,
  readObject,
  readOptional,
  readString,
} from './define';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

/** A `data.addColumn` input. Label: "Add the column “Column 4”". */
export interface AddColumnInput {
  /** The column position the new column takes; absent appends it. */
  at?: number;
  /** The heading; absent means "Column N" with the next free N. */
  name?: string;
}

/** A `data.renameColumn` input. Label: "Rename Rate to Unemployment rate". */
export interface RenameColumnInput {
  column: string;
  name: string;
}

/** A `data.deleteColumn` input. Label: "Delete the column Note". */
export interface DeleteColumnInput {
  column: string;
}

/** A `data.setColumnHidden` input. Label: "Hide Note from the chart and from readers"; "Show Note". */
export interface SetColumnHiddenInput {
  column: string;
  hidden: boolean;
}

/** Every key in the source rows, identity included, in first-seen order. */
function sourceKeys(source: readonly DataRow[]): string[] {
  return [...new Set(source.flatMap(Object.keys))];
}

/** The source columns the grid shows: every key except the row identity. */
function dataColumns(project: StudioProject): string[] {
  const identity = lockedIdentityField(project);
  return sourceKeys(project.source).filter(
    (key) => key !== identity && project.sourceFields?.[key]?.role !== 'identity',
  );
}

/**
 * `column`, when it is a data column of the source.
 * @throws {OperationRefusedError} When it is missing or is the row identity.
 */
function checkedColumn(project: StudioProject, column: string): string {
  if (dataColumns(project).includes(column)) return column;
  if (
    column === lockedIdentityField(project) ||
    project.sourceFields?.[column]?.role === 'identity'
  )
    throw new OperationRefusedError(
      'This column is set by the import and can’t be edited. Edit another column instead.',
    );
  throw new OperationRefusedError(
    `“${column}” is not in the table. Choose a column in the table to edit.`,
  );
}

/**
 * `name` trimmed, when no source key or recipe output has it and it is not reserved.
 * @throws OperationRefusedError With the heading, reserved-heading or recipe-writer sentence.
 */
function checkedHeading(project: StudioProject, name: string, renaming?: string): string {
  const heading = name.trim();
  const taken = sourceKeys(project.source).filter((key) => key !== renaming);
  if (!heading) throw new OperationRefusedError('The heading is empty. Enter a column name.');
  if (taken.includes(heading))
    throw new OperationRefusedError(
      `Another column is already called “${heading}”. Choose a different heading.`,
    );
  if (RESERVED_HEADINGS.has(heading))
    throw new OperationRefusedError(`“${heading}” is reserved. Choose another heading.`);
  const writer = sourceKeys(project.source).includes(heading)
    ? undefined
    : project.recipe.find((step) =>
        kindOf(step)
          .writes(step, { source: project.source, stackKeys: new Set<string>() })
          .includes(heading),
      );
  if (writer)
    throw new OperationRefusedError(
      `${heading} is created by “${stepLabel(writer)}”. Choose another heading.`,
    );
  return heading;
}

/**
 * Refuses when the chart reads `column`.
 * @throws {OperationRefusedError} "Rate is in the chart. Take it out in Visualize before deleting or hiding it."
 */
function refuseIfChartReads(project: StudioProject, column: string): void {
  if (chartColumns(project.spec).includes(column))
    throw new OperationRefusedError(
      `${column} is in the chart. Take it out in Visualize before deleting or hiding it.`,
    );
}

/**
 * Refuses when the map matches its places on `column`, since removing it would leave every
 * place unmatched.
 * @throws {OperationRefusedError} With the place column and where to choose another.
 */
function refuseIfMapMatches(project: StudioProject, column: string): void {
  if (regionKeyMatch(project)?.columns.includes(column))
    throw new OperationRefusedError(
      `The map uses ${column} to match places. Choose another place column in Visualize first.`,
    );
}

/**
 * Refuses when one of `steps` reads `column`, naming the first such step.
 * @throws {OperationRefusedError} The Columns sentence for a step RFC 05's Columns owns, else
 * "Rate is used by “Filtered: Rate = 5”. Remove that step in Data first."
 */
export function refuseIfStepReads(steps: readonly RecipeStep[], column: string): void {
  const step = steps.find((candidate) => stepColumns(candidate).includes(column));
  if (!step) return;
  if (step.owner === 'columns')
    throw new OperationRefusedError(
      `${column} is a value in Columns. Remove it in Visualize before deleting or hiding it.`,
    );
  throw new OperationRefusedError(
    `${column} is used by “${stepLabel(step)}”. Remove that step in Data first.`,
  );
}

/**
 * Whether hiding a column `step` reads would not keep its values out of the prepared rows. A
 * Columns-owned step reads the column for the chart, and a stack moves the folded values into its
 * value column, where hidden columns are no longer looked for. A derive can copy values into a
 * new column.
 */
function dropsHiddenColumnLate(step: RecipeStep): boolean {
  return step.owner === 'columns' || step.kind === 'stack' || isDerive(step);
}

/** "Column N" with the lowest N past the data column count that no source key has. */
function nextColumnName(project: StudioProject): string {
  const taken = new Set(sourceKeys(project.source));
  let number = dataColumns(project).length + 1;
  while (taken.has(`Column ${number}`)) number += 1;
  return `Column ${number}`;
}

/** The heading `data.addColumn` gives the new column. */
function addedColumnName(project: StudioProject, input: AddColumnInput): string {
  return input.name === undefined ? nextColumnName(project) : input.name.trim();
}

/** `row` with `name` set to null just before `before`, or at the end when `before` is absent. */
function rowWithColumn(row: DataRow, name: string, before: string | undefined): DataRow {
  if (before === undefined || !Object.hasOwn(row, before)) return { ...row, [name]: null };
  return Object.fromEntries(
    Object.entries(row).flatMap((entry) => (entry[0] === before ? [[name, null], entry] : [entry])),
  );
}

/**
 * Parses a `data.addColumn` input.
 * @throws {OperationInputError} Naming “at” when it is not a whole number of 0 or more, or
 * “name” when it is not text.
 */
function readAddColumn(input: unknown): AddColumnInput {
  readObject(input, []);
  const at = readOptional(input, 'at', readNumber);
  if (at !== undefined && (!Number.isInteger(at) || at < 0))
    throw new OperationInputError('“at” must be a column position of 0 or more.');
  const name = readOptional(input, 'name', readString);
  return { ...(at !== undefined && { at }), ...(name !== undefined && { name }) };
}

/**
 * The project with an empty text column added before the data column at `at`, or at the end.
 * Every row gets null for it.
 * @throws OperationRefusedError With the heading sentences for an empty, duplicate, reserved or recipe-written name.
 * @throws {ProjectFormatError} When the recipe or chart no longer prepares.
 */
export function addColumn(project: StudioProject, input: AddColumnInput): StudioProject {
  const name = checkedHeading(project, addedColumnName(project, input));
  const before = input.at === undefined ? undefined : dataColumns(project)[input.at];
  const { dataOrigin: _origin, ...edited } = project;
  const next: StudioProject = {
    ...edited,
    source: project.source.map((row) => rowWithColumn(row, name, before)),
    sourceFields: { ...project.sourceFields, [name]: { type: 'text' } },
    columns: { ...project.columns, [name]: {} },
  };
  return prepareProject(next, project.recipe);
}

/**
 * The project with `column` renamed everywhere it is named, through `renameColumn` in
 * `src/core/rename-column.ts`, keeping `columns[name].importedAs`.
 * @throws {OperationRefusedError} With the heading and next step for an empty, duplicate,
 * reserved or recipe-created name, or a column that cannot be edited.
 * @throws {ProjectFormatError} When the renamed recipe or chart does not prepare.
 */
export function renameSourceColumn(
  project: StudioProject,
  { column, name }: RenameColumnInput,
): StudioProject {
  checkedColumn(project, column);
  return renameColumn(project, column, checkedHeading(project, name, column));
}

/** `record` without `key`. */
function withoutKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _removed, ...rest } = record;
  return rest;
}

/** The published policy without `column` in its explicit lists. */
function policyWithout(policy: PublishedDataPolicy, column: string): PublishedDataPolicy {
  const keep = (name: string) => name !== column;
  const columns = policy.columns === 'chart' ? policy.columns : policy.columns.filter(keep);
  const getTheData = policy.getTheData?.filter(keep);
  const { getTheData: _offered, ...rest } = policy;
  return { ...rest, columns, ...(getTheData?.length ? { getTheData } : {}) };
}

/**
 * The project without `column` in the source, its field and column metadata, a table's source
 * columns or the published policy's lists.
 * @throws {OperationRefusedError} Naming where the column is used and how to remove it,
 * or offering an alternative when deleting would leave no columns.
 * @throws {ProjectFormatError} When the recipe or chart no longer prepares.
 */
export function deleteSourceColumn(
  project: StudioProject,
  { column }: DeleteColumnInput,
): StudioProject {
  checkedColumn(project, column);
  if (dataColumns(project).length === 1)
    throw new OperationRefusedError('A table needs at least one column. Clear its cells instead.');
  refuseIfChartReads(project, column);
  refuseIfMapMatches(project, column);
  refuseIfStepReads(project.recipe, column);
  const { sourceFields, columns, sourceColumns, published } = project;
  const { dataOrigin: _origin, ...edited } = project;
  const next: StudioProject = {
    ...edited,
    source: project.source.map((row) => withoutKey(row, column)),
    ...(sourceFields && { sourceFields: withoutKey(sourceFields, column) }),
    ...(columns && { columns: withoutKey(columns, column) }),
    ...(sourceColumns && { sourceColumns: sourceColumns.filter(({ key }) => key !== column) }),
    ...(published && { published: policyWithout(published, column) }),
  };
  return prepareProject(next, project.recipe);
}

/**
 * The project with `columns[column].hidden` set, so the column stays in the source and the grid
 * but leaves the prepared rows. Showing removes the flag. A Data step's filter may still read a
 * hidden column, since hidden columns leave after the recipe runs.
 * @throws {OperationRefusedError} When hiding a column the chart, a Columns-owned step, a derive or a stack
 * step reads (the stack moves its values into the value column, past where hidden columns are
 * dropped), or a map's place column, with the sentences of `data.deleteColumn`.
 * @throws {ProjectFormatError} When the recipe or chart no longer prepares.
 */
export function setColumnHidden(
  project: StudioProject,
  { column, hidden }: SetColumnHiddenInput,
): StudioProject {
  checkedColumn(project, column);
  if (hidden) {
    refuseIfChartReads(project, column);
    refuseIfMapMatches(project, column);
    refuseIfStepReads(project.recipe.filter(dropsHiddenColumnLate), column);
  }
  const { hidden: _previous, ...meta }: ColumnMeta = project.columns?.[column] ?? {};
  const entry: ColumnMeta = hidden ? { ...meta, hidden: true } : meta;
  return prepareProject(
    { ...project, columns: { ...project.columns, [column]: entry } },
    project.recipe,
  );
}

/** Every operation in this module, registered by `registry.ts`. */
export const sourceColumnOperations = [
  defineOperation({
    name: 'data.addColumn',
    callInput: callInput<AddColumnInput>(),
    parse: readAddColumn,
    label: (input, project) => `Add the column “${addedColumnName(project, input)}”`,
    run: addColumn,
  }),
  defineOperation({
    name: 'data.renameColumn',
    callInput: callInput<RenameColumnInput>(),
    parse: (input) => ({ column: readString(input, 'column'), name: readString(input, 'name') }),
    label: ({ column, name }) => `Rename ${column} to ${name.trim()}`,
    run: renameSourceColumn,
  }),
  defineOperation({
    name: 'data.deleteColumn',
    callInput: callInput<DeleteColumnInput>(),
    parse: (input) => ({ column: readString(input, 'column') }),
    label: ({ column }) => `Delete the column ${column}`,
    run: deleteSourceColumn,
  }),
  defineOperation({
    name: 'data.setColumnHidden',
    callInput: callInput<SetColumnHiddenInput>(),
    parse: (input) => ({
      column: readString(input, 'column'),
      hidden: readBoolean(input, 'hidden'),
    }),
    label: ({ column, hidden }) =>
      hidden ? `Hide ${column} from the chart and from readers` : `Show ${column}`,
    run: setColumnHidden,
  }),
] as const satisfies readonly AnyOperationDef[];
