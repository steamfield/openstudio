/** Finds an explicit editor destination for each assistant operation area. */

import type { RefineSection } from '@openstudio/core/chart-types/types';
import type { OperationName } from '@openstudio/core/operations/types';
import { refineOf } from '@openstudio/core/refine/controls';
import { chartOf, type SupportedSpec } from '@openstudio/core/spec-kind';
import type { EditorRoute } from '../../app/routes';

interface ChangePlace {
  route: EditorRoute | null;
  section?: RefineSection;
}
const AREA_PLACE: Readonly<Record<string, ChangePlace>> = {
  annotation: { route: { name: 'visualize', tab: 'annotate' } },
  axis: { route: { name: 'visualize', tab: 'refine' }, section: 'axes' },
  bars: { route: { name: 'visualize', tab: 'refine' }, section: 'bars' },
  chartType: { route: { name: 'visualize', tab: 'chart-type' } },
  colors: { route: { name: 'visualize', tab: 'refine' }, section: 'colors' },
  columns: { route: { name: 'visualize', tab: 'chart-type' } },
  data: { route: { name: 'data' } },
  document: { route: null },
  labels: { route: { name: 'visualize', tab: 'refine' }, section: 'labels' },
  layout: { route: { name: 'visualize', tab: 'layout' } },
  legend: { route: { name: 'visualize', tab: 'refine' }, section: 'legend' },
  lines: { route: { name: 'visualize', tab: 'refine' }, section: 'lines' },
  map: { route: { name: 'visualize', tab: 'refine' } },
  mark: { route: { name: 'visualize', tab: 'refine' } },
  recipe: { route: { name: 'data' } },
  sorting: { route: { name: 'visualize', tab: 'refine' }, section: 'sorting' },
  table: { route: { name: 'visualize', tab: 'refine' } },
  tableColumn: { route: { name: 'visualize', tab: 'refine' } },
  text: { route: { name: 'visualize', tab: 'annotate' } },
  theme: { route: { name: 'visualize', tab: 'layout' } },
  tooltip: { route: { name: 'visualize', tab: 'annotate' } },
};

/** Operations whose control is a field picker on the Chart type tab, whatever their area. */
const CHART_TYPE_FIELDS: ReadonlySet<OperationName> = new Set([
  'axis.setField',
  'axis.setIntervalEndpoint',
  'colors.setField',
  'mark.setSmallMultiples',
]);

/** Returns the full route and optional Refine section, or undefined for an unknown area. */
export function changeSection(
  operation: OperationName,
  spec: SupportedSpec,
): ChangePlace | undefined {
  const area = operation.split('.')[0];
  if (!Object.hasOwn(AREA_PLACE, area)) return undefined;
  if (CHART_TYPE_FIELDS.has(operation)) return AREA_PLACE.columns;
  const chart = chartOf(spec);
  const control = chart && refineOf(chart).find(({ operations }) => operations.includes(operation));
  return control
    ? { route: { name: 'visualize', tab: 'refine' }, section: control.section }
    : AREA_PLACE[area];
}
