/** Reads the structural facts used to identify a chart type. */

import type { ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import { chartOf, type SupportedSpec } from '../spec-kind';
import type { ChartShape } from './types';

const POINT_MARKS = new Set(['point', 'circle', 'beeswarm']);
const CATEGORY_TYPES = new Set(['nominal', 'ordinal']);

/** A chart's mark name, whether written as a string or as an object. */
export function markOf(chart: ChartSpec): string {
  return typeof chart.mark === 'string' ? chart.mark : chart.mark.type;
}

function orientationOf({ x, y }: ChartSpec['encoding']): ChartShape['orientation'] {
  if (x?.type === 'quantitative' && y?.type !== 'quantitative') return 'horizontal';
  if (y?.type === 'quantitative' && ['nominal', 'ordinal', 'temporal'].includes(x?.type ?? ''))
    return 'vertical';
  return 'other';
}

/** The series color field, excluding continuous color and the category itself. @throws Never. */
export function seriesField(chart: ChartSpec): string | undefined {
  const { color, x, y } = chart.encoding;
  if (!color || !('field' in color) || color.type === 'quantitative') return undefined;
  const category =
    markOf(chart) === 'arc'
      ? color.field
      : orientationOf(chart.encoding) === 'horizontal'
        ? y?.field
        : x?.field;
  return color.field === category ? undefined : color.field;
}

/** The measure a chart's only line or area draws. The engine gives it no series name. @throws Never. */
export function onlyLineField(chart: ChartSpec): string | undefined {
  return ['line', 'area'].includes(markOf(chart)) && !seriesField(chart)
    ? chart.encoding.y?.field
    : undefined;
}

/** Whether a value channel's `stack` setting keeps series off each other: side by side or overlaid. @throws Never. */
export function isUnstacked(stack: EncodingChannel['stack']): boolean {
  return stack === null || stack === false || stack === 'group' || stack === 'overlay';
}

function arcShape(chart: ChartSpec): Pick<ChartShape, 'fullSweep' | 'halfSweep' | 'hole'> {
  if (markOf(chart) !== 'arc') return { fullSweep: false, halfSweep: false, hole: false };
  if (typeof chart.mark === 'string') return { fullSweep: true, halfSweep: false, hole: false };
  const mark = chart.mark;
  if (mark.type !== 'arc') return { fullSweep: false, halfSweep: false, hole: false };
  const span = (mark.endAngle ?? Math.PI * 2) - (mark.startAngle ?? 0);
  return {
    fullSweep: Math.abs(Math.abs(span) - Math.PI * 2) < 1e-10,
    halfSweep: Math.abs(Math.abs(span) - Math.PI) < 1e-10,
    hole: (mark.innerRadius ?? 0) > 0,
  };
}

/** Reads chart facts without validating data or changing the spec; table and map have neutral facts. */
export function chartShape(spec: SupportedSpec): ChartShape {
  const chart = chartOf(spec);
  if (!chart)
    return {
      kind: 'type' in spec && spec.type === 'table' ? 'table' : 'map',
      mark: null,
      orientation: 'other',
      series: false,
      stacked: false,
      overlaid: false,
      facet: null,
      fullSweep: false,
      halfSweep: false,
      hole: false,
      categoryAxis: false,
    };
  const { x, y, column, facet, row } = chart.encoding;
  const mark = markOf(chart);
  const orientation = orientationOf(chart.encoding);
  const stack = (orientation === 'horizontal' ? x : y)?.stack;
  return {
    kind: 'chart',
    mark,
    orientation,
    series: seriesField(chart) !== undefined,
    stacked: !isUnstacked(stack),
    overlaid: stack === 'overlay',
    facet: column ? 'column' : facet ? 'facet' : row ? 'row' : null,
    ...arcShape(chart),
    categoryAxis:
      POINT_MARKS.has(mark) &&
      (CATEGORY_TYPES.has(x?.type ?? '') || CATEGORY_TYPES.has(y?.type ?? '')),
  };
}
