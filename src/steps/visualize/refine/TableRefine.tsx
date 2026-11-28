import type { TableSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { TableControls } from '../../../TableMapControls';

/**
 * Lane d. Refine for tables. Ports TableMapControls.tsx:8-62.
 *
 * Contract:
 * - Section "Table columns & reading": Checkbox "Let readers search", Select
 *   "Rows per page" (`rowsPerPage` / `withRowsPerPage`), Select "Phone layout".
 * - Then one sibling {@link TableColumnSection} per column, not nested.
 *
 * Interim: the legacy TableControls inside `data-legacy`.
 */

/** Props for {@link TableRefine}. */
export interface TableRefineProps {
  /** The table being refined. */
  spec: TableSpec;
  /** Commits the edited table as one undoable change. */
  onChange(spec: TableSpec): void;
}

/** The table Refine body. */
export function TableRefine({ spec, onChange }: TableRefineProps): JSX.Element {
  return (
    <div data-legacy>
      <div className="studio-inspector-content">
        <TableControls spec={spec} onChange={onChange} />
      </div>
    </div>
  );
}
