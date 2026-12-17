/** Finds an explicit editor destination for each assistant operation area. */

import type { RefineSection } from '@openstudio/core/chart-types/types';
import type { OperationName } from '@openstudio/core/operations/types';
import { refineOf } from '@openstudio/core/refine/controls';
import { chartOf, mapOf, type SupportedSpec } from '@openstudio/core/spec-kind';
import type { EditorRoute } from '../app/routes';

/** An inspector section that can reveal an assistant change. */
export type ChangeSection =
  | RefineSection
  | 'text'
  | 'annotations'
  | 'tooltips'
  | 'table'
  | 'table-column'
  | 'table-columns'
  | 'map'
  | 'theme'
  | 'appearance'
  | 'output'
  | 'footer'
  | 'small-multiples';

interface ChangePlace {
  route: EditorRoute | null;
  section?: ChangeSection;
}
const AREA_PLACE: Readonly<Record<string, ChangePlace>> = {
  annotation: { route: { name: 'visualize', tab: 'annotate' }, section: 'annotations' },
  axis: { route: { name: 'visualize', tab: 'refine' }, section: 'axes' },
  bars: { route: { name: 'visualize', tab: 'refine' }, section: 'bars' },
  chartType: { route: { name: 'visualize', tab: 'chart-type' } },
  colors: { route: { name: 'visualize', tab: 'refine' }, section: 'colors' },
  columns: { route: { name: 'visualize', tab: 'chart-type' } },
  data: { route: { name: 'data' } },
  document: { route: null },
  labels: { route: { name: 'visualize', tab: 'refine' }, section: 'labels' },
  social: { route: { name: 'visualize', tab: 'annotate' } },
  sequence: { route: { name: 'visualize', tab: 'layout' }, section: 'appearance' },
  layout: { route: { name: 'visualize', tab: 'layout' }, section: 'appearance' },
  legend: { route: { name: 'visualize', tab: 'refine' }, section: 'legend' },
  lines: { route: { name: 'visualize', tab: 'refine' }, section: 'lines' },
  map: { route: { name: 'visualize', tab: 'refine' }, section: 'map' },
  mark: { route: { name: 'visualize', tab: 'refine' } },
  recipe: { route: { name: 'data' } },
  sorting: { route: { name: 'visualize', tab: 'refine' }, section: 'sorting' },
  table: { route: { name: 'visualize', tab: 'refine' }, section: 'table' },
  tableColumn: { route: { name: 'visualize', tab: 'refine' }, section: 'table-column' },
  text: { route: { name: 'visualize', tab: 'annotate' }, section: 'text' },
  theme: { route: { name: 'visualize', tab: 'layout' }, section: 'theme' },
  tooltip: { route: { name: 'visualize', tab: 'annotate' }, section: 'tooltips' },
};

/** Operations whose control is a field picker on the Chart type tab, whatever their area. */
const CHART_TYPE_FIELDS: ReadonlySet<OperationName> = new Set([
  'axis.setField',
  'axis.setIntervalEndpoint',
  'colors.setField',
  'mark.setSmallMultiples',
]);

/**
 * Returns the full route and optional inspector section, or undefined for an unknown area. An
 * operation a chart or map type lists in its Refine sections lands on that section.
 */
export function changeSection(
  operation: OperationName,
  spec: SupportedSpec,
): ChangePlace | undefined {
  const area = operation.split('.')[0];
  if (!Object.hasOwn(AREA_PLACE, area)) return undefined;
  if (operation === 'mark.setSmallMultiples' || operation === 'columns.setSmallMultiples')
    return { ...AREA_PLACE.columns, section: 'small-multiples' };
  if (CHART_TYPE_FIELDS.has(operation)) return AREA_PLACE.columns;
  if (
    [
      'table.showColumn',
      'tableColumn.hide',
      'tableColumn.move',
      'tableColumn.moveEarlier',
    ].includes(operation)
  )
    return { ...AREA_PLACE.table, section: 'table-columns' };
  if (operation === 'theme.setDarkMode') return { ...AREA_PLACE.theme, section: 'appearance' };
  if (operation === 'theme.setLocale') return { ...AREA_PLACE.theme, section: 'output' };
  // The Height field sits in the canvas toolbar on every Visualize tab, so no tab or section moves.
  if (operation === 'layout.setHeight') return { route: null };
  if (operation === 'layout.setLogo' || operation === 'layout.setWatermark')
    return { ...AREA_PLACE.layout, section: 'footer' };
  // Charts and map types declare their Refine sections in core; a legacy map declares none.
  const refined = chartOf(spec) ?? mapOf(spec);
  const control =
    refined && refineOf(refined).find(({ operations }) => operations.includes(operation));
  return control
    ? { route: { name: 'visualize', tab: 'refine' }, section: control.section }
    : AREA_PLACE[area];
}
