/**
 * The Data step's second bar, under the toolbar: the controls that change the table's shape.
 * Phase 3 adds "Add column"; phase 4 adds the reading controls, the row filter and stacking
 * before it.
 */

import type { JSX } from 'react';
import { AddColumn } from './AddColumn';

/**
 * The table controls in one row, hidden while none of them renders anything.
 * @throws Never.
 */
export function TableBar(): JSX.Element {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2 empty:hidden">
      <AddColumn />
    </div>
  );
}
