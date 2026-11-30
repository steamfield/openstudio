/** The table Refine inspector: table settings, the selected column's settings, then the column list. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { selectedColumnIndex } from '../../../editor/state/table-column-selection';
import { TableColumnList } from './TableColumnList';
import { TableColumnSection } from './TableColumnSection';
import { TableSettings } from './TableSettings';

/** Props for {@link TableRefine}. */
export interface TableRefineProps {
  /** The table being refined. */
  spec: TableSpec;
}

/** Table settings, then the selected column's settings when one is selected, then the column list. */
export function TableRefine({ spec }: TableRefineProps): JSX.Element {
  const { state } = useEditor();
  const index = selectedColumnIndex(spec, state.tableColumn);
  return (
    <div>
      <TableSettings spec={spec} />
      {index !== null && <TableColumnSection spec={spec} index={index} />}
      <TableColumnList spec={spec} />
    </div>
  );
}
