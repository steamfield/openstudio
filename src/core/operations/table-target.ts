/** Reading a column target from operation input and wrapping table and column edits as operations. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { ChartRef } from '../chart-ref';
import { type StudioProject, updateSpec } from '../project';
import { tableOf } from '../spec-kind';
import { defineOperation, readNumber, readOptional, readRef } from './define';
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
export function tableOperation<Input>(
  definition: Pick<OperationDef<Input>, 'name' | 'parse'> & {
    label(input: Input, spec: TableSpec): string;
    edit(spec: TableSpec, input: Input): TableSpec;
  },
): OperationDef<Input> {
  return defineOperation({
    name: definition.name,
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
  const matches = spec.columns.flatMap((column, index) => (column.key === field ? [index] : []));
  if (matches.length === 1) return matches[0];
  if (matches.length === 0)
    throw new OperationRefusedError(`There is no ${field} column in this table.`);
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

/** A table operation that reads a column target and edits that one column. */
export function columnOperation<Input>(definition: {
  name: OperationName;
  parse(input: unknown): Input;
  label(heading: string, input: Input): string;
  /** `index` is the column's resolved position in `spec.columns`. */
  edit(column: TableColumn, input: Input, spec: TableSpec, index: number): TableColumn;
}) {
  return tableOperation({
    name: definition.name,
    parse: (input) => ({ target: readColumnTarget(input), value: definition.parse(input) }),
    label: ({ target, value }, spec) => definition.label(columnHeading(spec, target), value),
    edit(spec, { target, value }) {
      const index = findColumnIndex(spec, target);
      const columns = [...spec.columns];
      columns[index] = definition.edit(columns[index], value, spec, index);
      return { ...spec, columns };
    },
  });
}
