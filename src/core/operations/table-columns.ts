/** Column layout operations: a column's alignment and width. */

import { callInput, readObject, readOneOf } from './define';
import { type ColumnTargetInput, columnOperation, type TableColumn } from './table-target';
import { type AnyOperationDef, OperationInputError } from './types';

/** The alignments a column accepts; `auto` follows the engine's default for the column's type. */
export const ALIGNMENTS = ['auto', 'left', 'center', 'right'] as const;
/** One of {@link ALIGNMENTS}. */
export type Alignment = (typeof ALIGNMENTS)[number];

const MIN_WIDTH = 60;
const MAX_WIDTH = 800;
const WIDTH_ERROR = `“width” must be a whole number from ${MIN_WIDTH} to ${MAX_WIDTH}, or empty for automatic.`;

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

/** `tableColumn.setAlign` and `tableColumn.setWidth`, in registry order. */
export const tableColumnLayoutOperations = [
  columnOperation({
    name: 'tableColumn.setAlign',
    callInput: callInput<ColumnTargetInput & { align: Alignment }>(),
    parse: (input) => readOneOf(input, 'align', ALIGNMENTS),
    label: (heading, align) =>
      align === 'auto'
        ? `Use the automatic alignment for the ${heading} column`
        : `Align the ${heading} column ${align}`,
    edit: (column, align) =>
      (column.align ?? 'auto') === align ? column : withAlignment(column, align),
  }),
  columnOperation({
    name: 'tableColumn.setWidth',
    callInput: callInput<ColumnTargetInput & { width: number | null }>(),
    parse: readWidth,
    label: (heading, width) =>
      width === null
        ? `Use the automatic width for the ${heading} column`
        : `Set the ${heading} column width to ${width} px`,
    edit: (column, width) =>
      column.width === (width === null ? undefined : `${width}px`)
        ? column
        : withWidth(column, width),
  }),
] as const satisfies readonly AnyOperationDef[];
