/** Refine operations for table reading settings and individual columns. */

import { resolveNumberFormatter, type TableSpec } from '@opendata-ai/openchart-core';
import type { ChartRef } from '../chart-ref';
import { fieldType } from '../document';
import { type StudioProject, updateSpec } from '../project';
import { tableOf } from '../spec-kind';
import { defineOperation, readBoolean, readNumber, readOneOf, readRef, readString } from './define';
import {
  type AnyOperationDef,
  type OperationDef,
  OperationInputError,
  type OperationName,
  OperationRefusedError,
} from './types';

/** One column of a table spec. */
export type TableColumn = TableSpec['columns'][number];

const CELL_VISUALIZATIONS = ['plain', 'bar', 'heatmap', 'delta'] as const;

/** How a numeric column's cells are drawn. */
export type CellVisualization = (typeof CELL_VISUALIZATIONS)[number];

const CELL_LABELS = {
  plain: 'text',
  bar: 'inline bars',
  heatmap: 'a heatmap',
  delta: 'change chips',
};
const PHONE_LAYOUTS = ['priority', 'cards', 'scroll'] as const;
const PHONE_LAYOUT_LABELS = {
  priority: 'Show priority columns on phones',
  cards: 'Show table rows as cards on phones',
  scroll: 'Let table readers scroll horizontally on phones',
};
const PRIORITY_LABELS = { 1: 'essential', 2: 'supporting', 3: 'secondary' };

/** Paginates by page size, where zero shows all rows. */
export function withRowsPerPage(spec: TableSpec, pageSize: number): TableSpec {
  return { ...spec, pagination: pageSize ? { pageSize } : false };
}

/** Sets a cell visualization and clears all other kinds of cell visualization. */
export function withCellVisualization(column: TableColumn, value: CellVisualization): TableColumn {
  return {
    ...column,
    bar: undefined,
    heatmap: undefined,
    delta: undefined,
    sparkline: undefined,
    image: undefined,
    flag: undefined,
    categoryColors: undefined,
    ...(value === 'plain' ? {} : { [value]: {} }),
  };
}

/** Swaps the column at `index` with its predecessor when both exist. */
export function moveColumnEarlier(spec: TableSpec, index: number): TableSpec {
  if (!spec.columns[index] || !spec.columns[index - 1]) return spec;
  const columns = [...spec.columns];
  [columns[index - 1], columns[index]] = [columns[index], columns[index - 1]];
  return { ...spec, columns };
}

function requireTable(project: StudioProject): TableSpec {
  const spec = tableOf(project.spec);
  if (spec) return spec;
  throw new OperationRefusedError('This setting applies to tables.');
}

function tableOperation<Input>(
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

type ColumnRef = Extract<ChartRef, { kind: 'column' }>;

interface ColumnTarget {
  ref: ColumnRef;
  columnIndex?: number;
}

function isInputRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function readColumnTarget(input: unknown): ColumnTarget {
  const ref = readRef(input, 'ref');
  if (ref.kind !== 'column' || ref.field === '')
    throw new OperationInputError('“ref” must name a table column, such as “column:Rate”.');
  if (
    !isInputRecord(input) ||
    !Object.hasOwn(input, 'columnIndex') ||
    input.columnIndex === undefined
  )
    return { ref };
  const columnIndex = readNumber(input, 'columnIndex');
  if (!Number.isSafeInteger(columnIndex) || columnIndex < 0)
    throw new OperationInputError('“columnIndex” must be a whole number starting at 0.');
  return { ref, columnIndex };
}

function findColumnIndex(spec: TableSpec, { ref: { field }, columnIndex }: ColumnTarget): number {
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

function columnHeading(spec: TableSpec, target: ColumnTarget): string {
  const column = spec.columns[findColumnIndex(spec, target)];
  return column.label || column.key;
}

function columnOperation<Input>(definition: {
  name: OperationName;
  parse(input: unknown): Input;
  label(heading: string, input: Input): string;
  edit(column: TableColumn, input: Input, spec: TableSpec): TableColumn;
}) {
  return tableOperation({
    name: definition.name,
    parse: (input) => ({ target: readColumnTarget(input), value: definition.parse(input) }),
    label: ({ target, value }, spec) => definition.label(columnHeading(spec, target), value),
    edit(spec, { target, value }) {
      const index = findColumnIndex(spec, target);
      const columns = [...spec.columns];
      columns[index] = definition.edit(columns[index], value, spec);
      return { ...spec, columns };
    },
  });
}

function readColumnFormat(input: unknown): string | undefined {
  if (isInputRecord(input) && (!Object.hasOwn(input, 'format') || input.format === undefined))
    return undefined;
  const format = readString(input, 'format');
  if (resolveNumberFormatter(format)) return format;
  throw new OperationInputError(
    `“format” cannot use “${format}”. Choose a number format or use Automatic.`,
  );
}

function readPageSize(input: unknown): number {
  const size = readNumber(input, 'rowsPerPage');
  if (Number.isSafeInteger(size) && size >= 0) return size;
  throw new OperationInputError(
    '“rowsPerPage” must be a positive whole number, or 0 for all rows.',
  );
}

function readPriority(input: unknown): 1 | 2 | 3 {
  const priority = readNumber(input, 'priority');
  if (priority === 1 || priority === 2 || priority === 3) return priority;
  throw new OperationInputError(
    '“priority” must be 1 (essential), 2 (supporting), or 3 (secondary).',
  );
}

function requireNumericColumn(spec: TableSpec, { key }: TableColumn): void {
  if (fieldType(spec.data, key, spec.fields) !== 'number')
    throw new OperationRefusedError(`The ${key} column must contain numbers to use this setting.`);
}

/** Table reading and column operations, in registry order. */
export const tableRefineOperations: readonly AnyOperationDef[] = [
  tableOperation({
    name: 'table.setSearch',
    parse: (input) => readBoolean(input, 'search'),
    label: (search) => `${search ? 'Show' : 'Hide'} table search`,
    edit: (spec, search) => ({ ...spec, search }),
  }),
  tableOperation({
    name: 'table.setRowsPerPage',
    parse: readPageSize,
    label: (size) => (size === 0 ? 'Show all table rows' : `Show ${size} rows per page`),
    edit: withRowsPerPage,
  }),
  tableOperation({
    name: 'table.setPhoneLayout',
    parse: (input) => readOneOf(input, 'layout', PHONE_LAYOUTS),
    label: (layout) => PHONE_LAYOUT_LABELS[layout],
    edit: (spec, mobileLayout) => ({ ...spec, mobileLayout }),
  }),
  columnOperation({
    name: 'tableColumn.setHeading',
    parse: (input) => readString(input, 'heading'),
    label: (previous, heading) => `Set the ${previous} column heading to “${heading}”`,
    edit: (column, label) => ({ ...column, label }),
  }),
  columnOperation({
    name: 'tableColumn.setPriority',
    parse: readPriority,
    label: (heading, priority) =>
      `Set the ${heading} column priority to ${PRIORITY_LABELS[priority]}`,
    edit: (column, priority) => ({ ...column, priority }),
  }),
  columnOperation({
    name: 'tableColumn.setSortable',
    parse: (input) => readBoolean(input, 'sortable'),
    label: (heading, sortable) => `${sortable ? 'Allow' : 'Disable'} sorting by ${heading}`,
    edit: (column, sortable) => ({ ...column, sortable }),
  }),
  columnOperation({
    name: 'tableColumn.setFormat',
    parse: readColumnFormat,
    label: (heading, format) =>
      format === undefined
        ? `Use the automatic format for the ${heading} column`
        : `Set the ${heading} column format to “${format}”`,
    edit(column, format, spec) {
      requireNumericColumn(spec, column);
      return { ...column, format };
    },
  }),
  columnOperation({
    name: 'tableColumn.setCellVisualization',
    parse: (input) => readOneOf(input, 'visualization', CELL_VISUALIZATIONS),
    label: (heading, value) => `Show the ${heading} column as ${CELL_LABELS[value]}`,
    edit(column, value, spec) {
      requireNumericColumn(spec, column);
      return withCellVisualization(column, value);
    },
  }),
  tableOperation({
    name: 'tableColumn.moveEarlier',
    parse: readColumnTarget,
    label: (target, spec) => `Move the ${columnHeading(spec, target)} column earlier`,
    edit: (spec, target) => moveColumnEarlier(spec, findColumnIndex(spec, target)),
  }),
];
