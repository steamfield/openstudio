/**
 * The row header cell's contents in the Data grid: the row number, and in lane 3/b a menu with
 * "Insert row above", "Insert row below" and "Delete row".
 */

import type { JSX } from 'react';
import type { OperationCall } from '../../../core/operations/types';

/** Props for {@link RowMenu}. */
export interface RowMenuProps {
  /** The row's identity value, which `data.deleteRows` takes; undefined when the source has none. */
  rowId: string | undefined;
  /** The row's number as the grid shows it, from 1. Its source index is `row - 1`. */
  row: number;
  /** Applies one operation, such as `data.insertRows`, as one undo step; false when refused. */
  onApply(call: OperationCall): boolean;
}

/**
 * The row number; lane 3/b turns it into the row's menu.
 * @throws Never.
 */
export function RowMenu({ row }: RowMenuProps): JSX.Element {
  return <span className="type-data px-2 text-muted">{row}</span>;
}
