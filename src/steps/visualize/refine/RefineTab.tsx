import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { chartOf, mapOf, tableOf } from '../../../spec-kind';
import { ChartRefine } from './ChartRefine';
import { MapRefine } from './MapRefine';
import { TableRefine } from './TableRefine';

/** The Refine tab: the chart, table or map body for the current document. */

/** Routes Refine to the body for the document's kind; edits go to the editor's `change`. */
export function RefineTab(): JSX.Element | null {
  const { spec, change } = useEditor();
  const chart = chartOf(spec);
  if (chart) return <ChartRefine chart={chart} onChange={change} />;
  const table = tableOf(spec);
  if (table) return <TableRefine spec={table} onChange={change} />;
  const map = mapOf(spec);
  if (map) return <MapRefine spec={map} onChange={change} />;
  return null;
}
