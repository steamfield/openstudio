/** Refine operations for table reading settings and individual columns. */

import { resolveNumberFormatter, type TableSpec } from '@opendata-ai/openchart-core';
import { fieldType } from '../document';
import {
  CELL_VISUALIZATIONS,
  type CellVisualization,
  cellVisualizationFit,
} from '../table/cell-fit';
import { readBoolean, readNumber, readOneOf, readOptional, readString } from './define';
import {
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
  const format = readOptional(input, 'format', readString);
  if (format === undefined || resolveNumberFormatter(format)) return format;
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

/**
 * Refuses a "Show as" option the column's values cannot support.
 * @throws {OperationRefusedError} With the fit's reason when `value` does not fit.
 */
function requireFit(spec: TableSpec, column: TableColumn, value: CellVisualization): void {
  // The fit reads only the column's field, so any index holding this column gives the same answer.
  const fit = cellVisualizationFit(spec, spec.columns.indexOf(column))[value];
  if (!fit.fits) throw new OperationRefusedError(fit.reason);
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
      requireFit(spec, column, value);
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
