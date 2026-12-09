/** Refine membership, operation names and read-back contracts. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { CHART_TYPE_LABELS, deriveChartType } from '../chart-type';
import { chartTypeMetadata } from '../chart-types/metadata';
import type { RefineSection } from '../chart-types/types';
import { type OperationName, OperationRefusedError } from '../operations/types';
import type { StudioProject } from '../project';
import { chartOf, type SupportedSpec } from '../spec-kind';
import { AXIS_SCALE_CONTROLS } from './axis-scale-controls';
import { CHART_CONTROLS } from './chart-controls';
import { COLOR_CONTROLS } from './color-controls';
import { LEGEND_LABEL_CONTROLS } from './legend-label-controls';
import { MARK_CONTROLS } from './mark-controls';
/** How a control reads an operation back and bounds its changes. @throws Never. */
export interface RefineControl<I = unknown> {
  /** Reads the operation input shape. @throws From the control's reader. */
  read(chart: ChartSpec, input: I): I;
  /** RFC 6901 pointers the operation may change. @throws Never. */
  touches(chart: ChartSpec, input: I): readonly string[];
}
/** Section render order. @throws Never. */
export const SECTION_ORDER: readonly RefineSection[] = [
  'axes',
  'colors',
  'labels',
  'bars',
  'lines',
  'areas',
  'slices',
  'points',
  'sorting',
  'legend',
  'geography',
  'match',
  'color',
  'symbols',
  'readers',
];
/** Refusal sentence subjects for every Refine operation. @throws Never. */
export const SETTING_NAMES: Readonly<Record<string, string>> = {
  'axis.setTitle': 'Axis title',
  'axis.setShown': 'Axis visibility',
  'axis.setFormat': 'Axis format',
  'axis.setZeroBaseline': 'Zero baseline',
  'labels.setEndpointLabels': 'Endpoint labeling',
  'labels.setDataLabels': 'Value labeling',
  'labels.setFormat': 'Label format',
  'labels.setPlacement': 'Label placement',
  'colors.setSeriesColor': 'Color per series',
  'colors.setPalette': 'Palette choice',
  'colors.setSingleColor': 'One color',
  'colors.setHighlight': 'Highlight',
  'legend.setPosition': 'Legend position',
  'legend.setShown': 'Legend visibility',
  'labels.setEndpointAffixes': 'Endpoint label prefix and suffix',
  'mark.setStack': 'Stack mode',
  'bars.setSpacing': 'Bar spacing',
  'lines.setWidth': 'Line width',
  'lines.setSeriesStyle': 'Line style',
  'sorting.setOrder': 'Sorting',
  'axis.setRange': 'Axis range',
  'axis.setTickCount': 'Tick count',
  'axis.setGrid': 'Grid',
  'axis.setAffixes': 'Axis prefix and suffix',
  'axis.swap': 'Swapping axes',
  'axis.setScaleType': 'Log scale',
  'axis.setTickStep': 'Tick interval',
  'colors.setByValue': 'Color by value',
  'lines.setInterpolation': 'Line interpolation',
  'lines.setPoints': 'Point symbols',
  'labels.setHighlightedOnly': 'Labels on highlighted only',
  'colors.setHighlightColor': 'Highlight color',
  'map.setGeography': 'Map geography',
  'map.setMatchColumns': 'Place columns',
  'map.assignRegion': 'Matching a place to a region',
  'map.ignorePlace': 'Leaving places off the map',
  'map.setMeasure': 'Map measure',
  'map.setPalette': 'Map palette',
  'map.setColorScale': 'Color scale',
  'map.setSymbols': 'Symbols',
  'map.setTooltip': 'Map tooltip',
  'map.setKeys': 'Map keys',
  'map.setZoom': 'Reader zoom',
};
/** Every listed operation's read-back control. @throws Never. */
export const REFINE_CONTROLS: Readonly<Record<string, RefineControl<unknown>>> = {
  ...CHART_CONTROLS,
  ...COLOR_CONTROLS,
  ...LEGEND_LABEL_CONTROLS,
  ...MARK_CONTROLS,
  ...AXIS_SCALE_CONTROLS,
};
/** Lists the derived type's Refine sections in render order. @throws Never. */
export function refineOf(
  spec: SupportedSpec,
): readonly { section: RefineSection; operations: readonly OperationName[] }[] {
  const refine = chartTypeMetadata(deriveChartType(spec))?.refine ?? [];
  return SECTION_ORDER.flatMap((section) => refine.filter((entry) => entry.section === section));
}
/**
 * Refuses a setting absent from the derived type's Refine declaration.
 * @throws OperationRefusedError When the chart type does not list the operation.
 * @throws Error When a Refine operation has no setting name.
 */
export function requireRefineOperation(project: StudioProject, name: OperationName): void {
  if (!chartOf(project.spec) || deriveChartType(project.spec) === 'custom') return;
  const setting = SETTING_NAMES[name];
  if (!setting) throw new Error(`There is no Refine setting name for “${name}”.`);
  if (refineOf(project.spec).some(({ operations }) => operations.includes(name))) return;
  const label = CHART_TYPE_LABELS[deriveChartType(project.spec)].toLowerCase();
  const article = /^[aeiou]/.test(label) ? 'an' : 'a';
  throw new OperationRefusedError(`${setting} does not apply to ${article} ${label}.`);
}
