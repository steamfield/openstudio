/**
 * The row header cell's contents in the Data grid: the row number as the trigger of the row's
 * menu, with "Insert row above", "Insert row below" and "Delete row", or "Delete N rows" when
 * the selected range spans this row and others. Each item applies one operation.
 */

import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { type JSX, useContext, useMemo } from 'react';
import { Button, Menu, type MenuItem } from '../../../ui';
import { GridSelectionContext } from './GridCell';
import { bounds } from './selection';

/** Several selected rows this row is one of, so the menu can delete them together. */
export interface SelectedRows {
  /** How many rows the selected range spans. */
  count: number;
  /** Their identity values, read when the menu deletes them. */
  ids(): string[];
}

/** Props for {@link RowMenu}. */
export interface RowMenuProps {
  /** The row's identity value, which `data.deleteRows` takes; undefined when the source has none. */
  rowId: string | undefined;
  /** The row's number as the grid shows it, from 1. Its source index is `row - 1`. */
  row: number;
  /** The selected rows when the selected range spans this row and at least one other. */
  selectedRows?: SelectedRows;
  /** Applies one operation, such as `data.insertRows`, as one undo step; false when refused. */
  onApply(call: TypedOperationCall): boolean;
}

/** The delete item for this row alone or for every selected row; none when rows have no identity. */
function deleteItems({ rowId, selectedRows, onApply }: RowMenuProps): MenuItem[] {
  if (rowId === undefined) return [];
  const deleteRows = (rows: string[]) => onApply({ name: 'data.deleteRows', input: { rows } });
  if (selectedRows)
    return [
      {
        id: 'delete',
        label: `Delete ${selectedRows.count} rows`,
        isDanger: true,
        onAction: () => deleteRows(selectedRows.ids()),
      },
    ];
  return [
    { id: 'delete', label: 'Delete row', isDanger: true, onAction: () => deleteRows([rowId]) },
  ];
}

/**
 * The row number, which opens the row's menu.
 * @throws Never.
 */
export function RowMenu(props: RowMenuProps): JSX.Element {
  const { row, onApply } = props;
  const insertAt = (at: number) => onApply({ name: 'data.insertRows', input: { at, count: 1 } });
  const inserts: MenuItem[] = [
    { id: 'above', label: 'Insert row above', onAction: () => insertAt(row - 1) },
    { id: 'below', label: 'Insert row below', onAction: () => insertAt(row) },
  ];
  const deletes = deleteItems(props);
  return (
    <Menu
      label={`Row ${row}`}
      trigger={
        <Button variant="ghost" aria-label={`Row ${row}. Open row menu`}>
          <span className="type-data text-muted">{row}</span>
        </Button>
      }
      sections={[
        { id: 'inserts', items: inserts },
        ...(deletes.length ? [{ id: 'deletes', items: deletes }] : []),
      ]}
    />
  );
}

/** Props for {@link RowHeader}. */
export interface RowHeaderProps {
  /** The row's identity value; undefined when the source has none. */
  rowId: string | undefined;
  /** The row's view index, from 0. */
  index: number;
  /** The identity values of the view rows from `top` to `bottom`, inclusive. */
  rowIds(top: number, bottom: number): string[];
  onApply(call: TypedOperationCall): boolean;
}

/**
 * The row's menu, told about the selected rows when the selected range spans this row and others.
 * Reads the range from {@link GridSelectionContext}, so the grid's cached rows never rebuild.
 * @throws Never.
 */
export function RowHeader({ rowId, index, rowIds, onApply }: RowHeaderProps): JSX.Element {
  const range = useContext(GridSelectionContext);
  const span = range && bounds(range);
  const top = span?.top ?? 0;
  const bottom = span?.bottom ?? 0;
  const inSpan = span !== null && bottom > top && index >= top && index <= bottom;
  const selectedRows = useMemo(
    () => (inSpan ? { count: bottom - top + 1, ids: () => rowIds(top, bottom) } : undefined),
    [inSpan, top, bottom, rowIds],
  );
  return <RowMenu rowId={rowId} row={index + 1} selectedRows={selectedRows} onApply={onApply} />;
}
