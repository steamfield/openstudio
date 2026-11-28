/** Routes Refine to the current chart, table, map or custom chart notice. */

import type { JSX } from 'react';
import { chartOf, mapOf, tableOf } from '../../../core/spec-kind';
import { useEditor } from '../../../editor/EditorProvider';
import { CustomChartNotice } from '../chart-type/CustomChartNotice';
import { ChartRefine } from './ChartRefine';
import { MapRefine } from './MapRefine';
import { TableRefine } from './TableRefine';

/** Shows the notice alone when the current project records a custom chart. */
export function RefineTab(): JSX.Element | null {
  const { spec, change, state } = useEditor();
  if (state.history.present.chartType === 'custom') return <CustomChartNotice />;
  const chart = chartOf(spec);
  if (chart) return <ChartRefine chart={chart} />;
  const table = tableOf(spec);
  if (table) return <TableRefine spec={table} onChange={change} />;
  const map = mapOf(spec);
  if (map) return <MapRefine spec={map} onChange={change} />;
  return null;
}
