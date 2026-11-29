/**
 * The Data step's second bar, under the toolbar: the controls that change the table's shape. The
 * reading controls (first row as header, swap), the row filter and stacking come before "Add
 * column".
 */

import type { JSX } from 'react';
import { AddColumn } from './AddColumn';
import { FilterRows } from './FilterRows';
import { ReadingControls } from './ReadingControls';
import { StackColumns } from './StackColumns';

/**
 * The table controls in one row, hidden while none of them renders anything.
 * @throws Never.
 */
export function TableBar(): JSX.Element {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2 empty:hidden">
      <ReadingControls />
      <FilterRows />
      <StackColumns />
      <AddColumn />
    </div>
  );
}
