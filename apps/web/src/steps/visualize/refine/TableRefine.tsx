/** The table Refine inspector: table settings, the selected column's settings, then the column list. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { formatRef } from '@openstudio/core/chart-ref';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { selectedColumnIndex } from '../../../editor/state/table-column-selection';
import { SectionMarkContext } from '../../../ui';
import { useChangeMark } from '../useChangeMark';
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
  const { section, mark } = useChangeMark();
  const markedColumn =
    index !== null &&
    state.markedChange?.ref === formatRef({ kind: 'column', field: spec.columns[index].key });
  return (
    <div>
      <SectionMarkContext.Provider value={section === 'table' ? mark : null}>
        <TableSettings spec={spec} />
      </SectionMarkContext.Provider>
      <SectionMarkContext.Provider value={section === 'table-column' && markedColumn ? mark : null}>
        {index !== null && <TableColumnSection spec={spec} index={index} />}
      </SectionMarkContext.Provider>
      <SectionMarkContext.Provider value={section === 'table-columns' ? mark : null}>
        <TableColumnList spec={spec} />
      </SectionMarkContext.Provider>
    </div>
  );
}
