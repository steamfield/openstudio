/** The table Refine inspector: table settings, the selected column's settings, then the column list. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { selectedColumnIndex } from '../../../editor/state/table-column-selection';
import { SectionMarkContext } from '../../../ui';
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
  const { state, dispatch } = useEditor();
  const index = selectedColumnIndex(spec, state.tableColumn);
  const change = state.markedChange;
  const mark = change?.operation.startsWith('tableColumn.')
    ? {
        clearLabel: 'Clear the mark',
        onClear: () => dispatch({ type: 'changeMarked', change: null }),
        revealKey: change.key,
      }
    : null;
  return (
    <div>
      <TableSettings spec={spec} />
      <SectionMarkContext.Provider value={mark}>
        {index !== null && <TableColumnSection spec={spec} index={index} />}
      </SectionMarkContext.Provider>
      <TableColumnList spec={spec} />
    </div>
  );
}
