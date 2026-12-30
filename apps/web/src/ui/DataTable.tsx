/**
 * The read-only data table, and the frame and cell classes it shares with the editable Data grid:
 * a React Aria `Table` in a `Virtualizer`, so only the rows near the viewport are in the page. It
 * is as tall as its rows, up to the room its parent gives it, and scrolls its rows under a sticky
 * header. Cell hairlines in `line`, a `line-strong` rule under the header, numbers in mono and
 * right-aligned.
 */

import { type JSX, type ReactNode, useMemo } from 'react';
import {
  Cell,
  Column,
  Row,
  Table,
  TableBody,
  TableHeader,
  Virtualizer,
} from 'react-aria-components';
import { classes } from './classes';
import { WindowedTableLayout } from './WindowedTableLayout';

/** Every table row's height: a control's height plus the cell's padding. */
export const TABLE_ROW_HEIGHT = 32;
/**
 * The narrowest a data column gets. Columns share the table's width beyond that, and the table
 * scrolls sideways once they no longer fit.
 */
export const TABLE_COLUMN_MIN_WIDTH = 168;

/**
 * The scrolling frame. `isolate`: the Virtualizer gives the sticky header row a z-index, which
 * would otherwise paint it over a dialog's backdrop.
 */
export const TABLE_FRAME_CLASS =
  'isolate min-h-0 w-full overflow-auto border-t border-l border-line bg-canvas';
/** A header cell; `h-full` fills the row the layout sizes, so every rule under them lines up. */
export const TABLE_HEADER_CLASS =
  'h-full border-r border-b border-line border-b-line-strong bg-panel px-2 text-left';
/** A body cell, centered in its fixed-height row. */
export const TABLE_CELL_CLASS = 'flex h-full items-center border-r border-b border-line px-2';

/** One column of a {@link DataTable}. */
export interface DataTableColumn {
  id: string;
  /** The header text. */
  label: string;
  /** Numbers: mono, right-aligned header and cells. */
  numeric?: boolean;
}

/** Props for {@link DataTable}. */
export interface DataTableProps<T> {
  'aria-label': string;
  /** Let three short columns fit side by side in a docked preview. */
  compact?: boolean;
  columns: readonly DataTableColumn[];
  rows: readonly T[];
  /** A key unique among `rows`. */
  rowId(row: T, index: number): string;
  /** The text a cell shows. */
  cell(row: T, column: DataTableColumn): ReactNode;
}

const LAYOUT = { rowHeight: TABLE_ROW_HEIGHT, headingHeight: TABLE_ROW_HEIGHT, gap: 0 };

/**
 * A read-only, virtualized table whose first column names each row.
 * @throws Never.
 */
export function DataTable<T>({
  'aria-label': label,
  compact,
  columns,
  rows,
  rowId,
  cell,
}: DataTableProps<T>): JSX.Element {
  // Keep the collection's identity while the rows stay the same, so unrelated renders don't rebuild it.
  const items = useMemo(
    () => rows.map((row, index) => ({ id: rowId(row, index), row })),
    [rows, rowId],
  );
  return (
    <Virtualizer layout={WindowedTableLayout} layoutOptions={LAYOUT}>
      <Table aria-label={label} className={TABLE_FRAME_CLASS}>
        <TableHeader columns={columns}>
          {(column) => (
            <Column
              isRowHeader={column.id === columns[0]?.id}
              width="1fr"
              minWidth={compact ? 80 : TABLE_COLUMN_MIN_WIDTH}
              className={classes(
                TABLE_HEADER_CLASS,
                'type-label-strong flex items-center text-ink',
                column.numeric && 'justify-end',
              )}
            >
              {compact ? (
                <span className="truncate" title={column.label}>
                  {column.label}
                </span>
              ) : (
                column.label
              )}
            </Column>
          )}
        </TableHeader>
        <TableBody items={items} dependencies={[columns, cell]}>
          {(item) => (
            <Row id={item.id} columns={columns}>
              {(column) => (
                <Cell
                  className={classes(
                    TABLE_CELL_CLASS,
                    'text-ink',
                    column.numeric ? 'type-data justify-end' : 'type-body',
                  )}
                >
                  {compact ? (
                    <span className="truncate">{cell(item.row, column)}</span>
                  ) : (
                    cell(item.row, column)
                  )}
                </Cell>
              )}
            </Row>
          )}
        </TableBody>
      </Table>
    </Virtualizer>
  );
}
