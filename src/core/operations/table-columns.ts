/** Column layout operations: a column's alignment and width. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { readObject, readOneOf } from './define';
import {
  type ColumnTarget,
  columnHeading,
  findColumnIndex,
  readColumnTarget,
  type TableColumn,
  tableOperation,
} from './table-target';
import { type AnyOperationDef, OperationInputError } from './types';

const ALIGNMENTS = ['auto', 'left', 'center', 'right'] as const;
type Alignment = (typeof ALIGNMENTS)[number];

const MIN_WIDTH = 60;
const MAX_WIDTH = 800;
const WIDTH_ERROR = `“width” must be a whole number from ${MIN_WIDTH} to ${MAX_WIDTH}, or empty for automatic.`;

/** A column target with the value to set on it. */
interface ColumnChange<Value> {
  target: ColumnTarget;
  value: Value;
}

/**
 * The width in pixels, or null for automatic.
 * @throws {OperationInputError} When the width is neither null nor a whole number from 60 to 800.
 */
function readWidth(input: unknown): number | null {
  const { width } = readObject(input, []);
  if (width === null) return null;
  if (
    typeof width === 'number' &&
    Number.isInteger(width) &&
    width >= MIN_WIDTH &&
    width <= MAX_WIDTH
  )
    return width;
  throw new OperationInputError(WIDTH_ERROR);
}

/** `column` with its alignment set, or without the key for automatic. */
function withAlignment(column: TableColumn, align: Alignment): TableColumn {
  const { align: _previous, ...rest } = column;
  return align === 'auto' ? rest : { ...rest, align };
}

/** `column` with its width in pixels, or without the key for automatic. */
function withWidth(column: TableColumn, width: number | null): TableColumn {
  const { width: _previous, ...rest } = column;
  return width === null ? rest : { ...rest, width: `${width}px` };
}

/** `spec` with the targeted column replaced by `change`, or `spec` itself when the column keeps its value. */
function editColumn(
  spec: TableSpec,
  target: ColumnTarget,
  change: (column: TableColumn) => TableColumn,
  isUnchanged: (column: TableColumn) => boolean,
): TableSpec {
  const index = findColumnIndex(spec, target);
  if (isUnchanged(spec.columns[index])) return spec;
  const columns = [...spec.columns];
  columns[index] = change(columns[index]);
  return { ...spec, columns };
}

/** `tableColumn.setAlign` and `tableColumn.setWidth`, in registry order. */
export const tableColumnLayoutOperations: readonly AnyOperationDef[] = [
  tableOperation<ColumnChange<Alignment>>({
    name: 'tableColumn.setAlign',
    parse: (input) => ({
      target: readColumnTarget(input),
      value: readOneOf(input, 'align', ALIGNMENTS),
    }),
    label: ({ target, value }, spec) =>
      value === 'auto'
        ? `Use the automatic alignment for the ${columnHeading(spec, target)} column`
        : `Align the ${columnHeading(spec, target)} column ${value}`,
    edit: (spec, { target, value }) =>
      editColumn(
        spec,
        target,
        (column) => withAlignment(column, value),
        (column) => (column.align ?? 'auto') === value,
      ),
  }),
  tableOperation<ColumnChange<number | null>>({
    name: 'tableColumn.setWidth',
    parse: (input) => ({ target: readColumnTarget(input), value: readWidth(input) }),
    label: ({ target, value }, spec) =>
      value === null
        ? `Use the automatic width for the ${columnHeading(spec, target)} column`
        : `Set the ${columnHeading(spec, target)} column width to ${value} px`,
    edit: (spec, { target, value }) =>
      editColumn(
        spec,
        target,
        (column) => withWidth(column, value),
        (column) => column.width === (value === null ? undefined : `${value}px`),
      ),
  }),
];
