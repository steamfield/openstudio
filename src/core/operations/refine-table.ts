/** Refine operations for table reading settings and individual columns. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { fieldType } from '../document';
import { isNumberFormat } from '../number-format';
import {
  CELL_VISUALIZATIONS,
  type CellVisualization,
  cellVisualizationFit,
} from '../table/cell-fit';
import { callInput, readBoolean, readNumber, readOneOf, readOptional, readString } from './define';
import {
  type ColumnTargetInput,
  columnHeading,
  columnOperation,
  findColumnIndex,
  readColumnTarget,
  type TableColumn,
  tableOperation,
} from './table-target';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

/** One column of a table spec, and the ways its cells can be drawn. */
export { CELL_VISUALIZATIONS, type CellVisualization } from '../table/cell-fit';
export type { TableColumn } from './table-target';

const CELL_LABELS = {
  plain: 'text',
  bar: 'inline bars',
  heatmap: 'a heatmap',
  delta: 'change chips',
  sparkline: 'sparklines',
  image: 'images',
  flag: 'flags',
  category: 'colored categories',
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

/** The column properties that draw `value`, each a fresh object. */
function cellFeature(value: CellVisualization): Partial<TableColumn> {
  switch (value) {
    case 'plain':
      return {};
    case 'flag':
      return { flag: true };
    case 'category':
      // The engine assigns palette colors only with autoAssign, and `{}` stores no hex value.
      return { categoryColors: {}, autoAssign: true };
    default:
      return { [value]: {} };
  }
}

/** Writes exactly one cell feature and clears the rest, including `autoAssign`. */
export function withCellVisualization(column: TableColumn, value: CellVisualization): TableColumn {
  const {
    bar: _bar,
    heatmap: _heatmap,
    delta: _delta,
    sparkline: _sparkline,
    image: _image,
    flag: _flag,
    categoryColors: _categoryColors,
    autoAssign: _autoAssign,
    ...kept
  } = column;
  return { ...kept, ...cellFeature(value) };
}

/** Swaps the column at `index` with its predecessor when both exist. */
export function moveColumnEarlier(spec: TableSpec, index: number): TableSpec {
  if (!spec.columns[index] || !spec.columns[index - 1]) return spec;
  const columns = [...spec.columns];
  [columns[index - 1], columns[index]] = [columns[index], columns[index - 1]];
  return { ...spec, columns };
}

function readColumnFormat(input: unknown): string | undefined {
  return readOptional(input, 'format', readString);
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

/** The kinds of column that take a format. */
type FormattableKind = 'number' | 'date';

/** Complete d3-time-format directives and escaped percent signs. */
const DATE_DIRECTIVE = /%%|%[-_0]?[aAbBcdefgGHIjLmMpqQsSuUVwWxXyYZ]/g;

/** Whether all directives are known and at least one formats a date. @throws Never. */
export function isDateFormat(format: string): boolean {
  let hasDate = false;
  const literal = format.replace(DATE_DIRECTIVE, (directive) => {
    if (directive !== '%%') hasDate = true;
    return '';
  });
  return hasDate && !literal.includes('%');
}

/** The kind of values the column holds when a format applies to them, else null. */
function formattableKind(spec: TableSpec, { key }: TableColumn): FormattableKind | null {
  const type = fieldType(spec.data, key, spec.fields);
  return type === 'number' || type === 'date' ? type : null;
}

/**
 * The kind of values the column holds, when a format applies to them.
 * @throws {OperationRefusedError} When the column holds neither numbers nor dates.
 */
function requireFormattableColumn(spec: TableSpec, column: TableColumn): FormattableKind {
  const kind = formattableKind(spec, column);
  if (kind) return kind;
  const { key } = column;
  throw new OperationRefusedError(
    `The ${key} column must contain numbers or dates to use this setting.`,
  );
}

/**
 * Checks that `format` suits the column's kind.
 * @throws {OperationInputError} When a number column's format is not one the number renderer can use, or a date column's has no date directive.
 */
function requireFormatFor(kind: FormattableKind, format: string): void {
  if (kind === 'date') {
    if (isDateFormat(format)) return;
    throw new OperationInputError(
      `“format” cannot use “${format}” for dates. Choose a date format or use Automatic.`,
    );
  }
  if (isNumberFormat(format)) return;
  throw new OperationInputError(
    `“format” cannot use “${format}”. Choose a number format or use Automatic.`,
  );
}

/**
 * The column with a number format, or none when `format` is undefined. A `temporal` type left
 * from when the field held dates is dropped, since it would draw numbers as dates.
 */
function withNumberFormat(column: TableColumn, format: string | undefined): TableColumn {
  const { format: _format, ...rest } = column;
  const kept = rest.type === 'temporal' ? withoutType(rest) : rest;
  return format === undefined ? kept : { ...kept, format };
}

function withoutType({ type: _type, ...kept }: TableColumn): TableColumn {
  return kept;
}

/** The column with a date format and the temporal type that applies it, or neither when `format` is undefined. */
function withDateFormat(column: TableColumn, format: string | undefined): TableColumn {
  const { format: _format, type: _type, ...kept } = column;
  return format === undefined ? kept : { ...kept, format, type: 'temporal' };
}

/**
 * Refuses a "Show as" option the column's values cannot support.
 * @throws {OperationRefusedError} With the fit's reason when `value` does not fit.
 */
function requireFit(spec: TableSpec, index: number, value: CellVisualization): void {
  const fit = cellVisualizationFit(spec, index)[value];
  if (!fit.fits) throw new OperationRefusedError(fit.reason);
}

/** Table reading and column operations, in registry order. */
export const tableRefineOperations = [
  tableOperation({
    name: 'table.setSearch',
    callInput: callInput<{ search: boolean }>(),
    parse: (input) => readBoolean(input, 'search'),
    label: (search) => `${search ? 'Show' : 'Hide'} table search`,
    edit: (spec, search) => ({ ...spec, search }),
  }),
  tableOperation({
    name: 'table.setRowsPerPage',
    callInput: callInput<{ rowsPerPage: number }>(),
    parse: readPageSize,
    label: (size) => (size === 0 ? 'Show all table rows' : `Show ${size} rows per page`),
    edit: withRowsPerPage,
  }),
  tableOperation({
    name: 'table.setPhoneLayout',
    callInput: callInput<{ layout: (typeof PHONE_LAYOUTS)[number] }>(),
    parse: (input) => readOneOf(input, 'layout', PHONE_LAYOUTS),
    label: (layout) => PHONE_LAYOUT_LABELS[layout],
    edit: (spec, mobileLayout) => ({ ...spec, mobileLayout }),
  }),
  columnOperation({
    name: 'tableColumn.setHeading',
    callInput: callInput<ColumnTargetInput & { heading: string }>(),
    parse: (input) => readString(input, 'heading'),
    label: (previous, heading) => `Set the ${previous} column heading to “${heading}”`,
    edit: (column, label) => ({ ...column, label }),
  }),
  columnOperation({
    name: 'tableColumn.setPriority',
    callInput: callInput<ColumnTargetInput & { priority: number }>(),
    parse: readPriority,
    label: (heading, priority) =>
      `Set the ${heading} column priority to ${PRIORITY_LABELS[priority]}`,
    edit: (column, priority) => ({ ...column, priority }),
  }),
  columnOperation({
    name: 'tableColumn.setSortable',
    callInput: callInput<ColumnTargetInput & { sortable: boolean }>(),
    parse: (input) => readBoolean(input, 'sortable'),
    label: (heading, sortable) => `${sortable ? 'Allow' : 'Disable'} sorting by ${heading}`,
    edit: (column, sortable) => ({ ...column, sortable }),
  }),
  columnOperation({
    name: 'tableColumn.setFormat',
    callInput: callInput<ColumnTargetInput & { format?: string | undefined }>(),
    parse: readColumnFormat,
    label: (heading, format) =>
      format === undefined
        ? `Use the automatic format for the ${heading} column`
        : `Set the ${heading} column format to “${format}”`,
    edit(column, format, spec) {
      // Automatic always clears, so a column that no longer holds numbers or dates can shed a stale format.
      const kind =
        format === undefined
          ? (formattableKind(spec, column) ?? 'number')
          : requireFormattableColumn(spec, column);
      if (format !== undefined) requireFormatFor(kind, format);
      return kind === 'date' ? withDateFormat(column, format) : withNumberFormat(column, format);
    },
  }),
  columnOperation({
    name: 'tableColumn.setCellVisualization',
    callInput: callInput<ColumnTargetInput & { visualization: CellVisualization }>(),
    parse: (input) => readOneOf(input, 'visualization', CELL_VISUALIZATIONS),
    label: (heading, value) => `Show the ${heading} column as ${CELL_LABELS[value]}`,
    edit(column, value, spec, index) {
      requireFit(spec, index, value);
      return withCellVisualization(column, value);
    },
  }),
  tableOperation({
    name: 'tableColumn.moveEarlier',
    callInput: callInput<ColumnTargetInput>(),
    parse: readColumnTarget,
    label: (target, spec) => `Move the ${columnHeading(spec, target)} column earlier`,
    edit: (spec, target) => moveColumnEarlier(spec, findColumnIndex(spec, target)),
  }),
] as const satisfies readonly AnyOperationDef[];
