/** Reading a column target from operation input and wrapping table and column edits as operations. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { ChartRef } from '../chart-ref';
import { type StudioProject, updateSpec } from '../project';
import { tableOf } from '../spec-kind';
import { defineOperation, type RefInput, readNumber, readOptional, readRef } from './define';
import {
  type OperationDef,
  OperationInputError,
  type OperationName,
  OperationRefusedError,
} from './types';

/** One column of a table spec. */
export type TableColumn = TableSpec['columns'][number];

/**
 * The project's table spec.
 * @throws {OperationRefusedError} When the project is not a table.
 */
export function requireTable(project: StudioProject): TableSpec {
  const spec = tableOf(project.spec);
  if (spec) return spec;
  throw new OperationRefusedError('This setting applies to tables.');
}

/** An operation that edits the project's table spec, refused for any other chart kind. */
export function tableOperation<const N extends OperationName, Input, Call>(
  definition: Pick<OperationDef<Input, N, Call>, 'name' | 'parse'> & {
    callInput: Call | undefined;
    label(input: Input, spec: TableSpec): string;
    edit(spec: TableSpec, input: Input): TableSpec;
  },
): OperationDef<Input, N, Call> {
  return defineOperation({
    name: definition.name,
    callInput: definition.callInput,
    parse: definition.parse,
    label: (input, project) => definition.label(input, requireTable(project)),
    run(project, input) {
      const spec = requireTable(project);
      const next = definition.edit(spec, input);
      return next === spec ? project : updateSpec(project, next);
    },
  });
}

/** A ref that names a table column by its field, `column:<field>`. */
export type ColumnRef = Extract<ChartRef, { kind: 'column' }>;

/** A column target as a control passes it in `call.input`: the ref and, for repeated fields, the index. */
export interface ColumnTargetInput {
  ref: RefInput;
  columnIndex?: number;
}

/** The column an operation targets: its field, and its index when two columns show that field. */
export interface ColumnTarget {
  ref: ColumnRef;
  columnIndex?: number;
}

/**
 * Reads `ref` and the optional `columnIndex` from operation input.
 * @throws {OperationInputError} When `ref` is not a column ref or `columnIndex` is not a whole number from 0.
 */
export function readColumnTarget(input: unknown): ColumnTarget {
  const ref = readRef(input, 'ref');
  if (ref.kind !== 'column' || ref.field === '')
    throw new OperationInputError('“ref” must name a table column, such as “column:Rate”.');
  const columnIndex = readOptional(input, 'columnIndex', readNumber);
  if (columnIndex === undefined) return { ref };
  if (!Number.isSafeInteger(columnIndex) || columnIndex < 0)
    throw new OperationInputError('“columnIndex” must be a whole number starting at 0.');
  return { ref, columnIndex };
}

/** The indexes in `spec.columns` of every column that shows `field`, in order. */
export function shownColumnIndexes(spec: TableSpec, field: string): number[] {
  return spec.columns.flatMap((column, index) => (column.key === field ? [index] : []));
}

function noSuchColumn(field: string): OperationRefusedError {
  return new OperationRefusedError(`There is no ${field} column in this table.`);
}

/**
 * The first column that shows `field`, for settings that name a field rather than one column.
 * @throws {OperationRefusedError} When no column shows the field.
 */
export function requireShownField(spec: TableSpec, field: string): TableColumn {
  const [index] = shownColumnIndexes(spec, field);
  if (index === undefined) throw noSuchColumn(field);
  return spec.columns[index];
}

/**
 * The index in `spec.columns` of the targeted column.
 * @throws {OperationRefusedError} When no column, or more than one with no index given, shows the field.
 */
export function findColumnIndex(
  spec: TableSpec,
  { ref: { field }, columnIndex }: ColumnTarget,
): number {
  if (columnIndex !== undefined) {
    if (spec.columns[columnIndex]?.key === field) return columnIndex;
    throw new OperationRefusedError(
      `Column ${columnIndex + 1} does not show ${field}. Choose a column for ${field}.`,
    );
  }
  const matches = shownColumnIndexes(spec, field);
  if (matches.length === 1) return matches[0];
  if (matches.length === 0) throw noSuchColumn(field);
  throw new OperationRefusedError(
    `The ${field} field is shown in ${matches.length} columns. Choose which one.`,
  );
}

/**
 * The targeted column's heading, or its key when it has none.
 * @throws {OperationRefusedError} When the target does not resolve to one column.
 */
export function columnHeading(spec: TableSpec, target: ColumnTarget): string {
  const column = spec.columns[findColumnIndex(spec, target)];
  return column.label || column.key;
}

/**
 * A table operation that reads a column target and edits that one column. When `edit` returns
 * the column it was given, the spec is returned unchanged, so no undo step is recorded.
 */
export function columnOperation<const N extends OperationName, Input, Call>(definition: {
  name: N;
  callInput: Call | undefined;
  parse(input: unknown): Input;
  label(heading: string, input: Input): string;
  /** `index` is the column's resolved position in `spec.columns`. */
  edit(column: TableColumn, input: Input, spec: TableSpec, index: number): TableColumn;
}) {
  return tableOperation({
    name: definition.name,
    callInput: definition.callInput,
    parse: (input) => ({ target: readColumnTarget(input), value: definition.parse(input) }),
    label: ({ target, value }, spec) => definition.label(columnHeading(spec, target), value),
    edit(spec, { target, value }) {
      const index = findColumnIndex(spec, target);
      const next = definition.edit(spec.columns[index], value, spec, index);
      if (next === spec.columns[index]) return spec;
      const columns = [...spec.columns];
      columns[index] = next;
      return { ...spec, columns };
    },
  });
}
