/** Shared value-axis and item names for Refine controls and history. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { deriveChartType } from '../chart-type';

/** Reads the horizontal value axis, or the vertical default. @throws Never. */
export function valueAxisOf(chart: ChartSpec): 'x' | 'y' {
  return chart.encoding.x?.type === 'quantitative' && chart.encoding.y?.type !== 'quantitative'
    ? 'x'
    : 'y';
}

/** Names a bar or column using the value axis, optionally in plural. @throws Never. */
export function itemNoun(chart: ChartSpec | null, plural: true): 'bars' | 'columns';
/** Names a single bar or column using the value axis. @throws Never. */
export function itemNoun(chart: ChartSpec | null, plural?: false): 'bar' | 'column';
/** Names a bar or column using the value axis, optionally in plural. @throws Never. */
export function itemNoun(
  chart: ChartSpec | null,
  plural = false,
): 'bar' | 'column' | 'bars' | 'columns' {
  const noun = chart && valueAxisOf(chart) === 'x' ? 'bar' : 'column';
  return plural ? `${noun}s` : noun;
}

/** Names individually colored bars or columns, otherwise series. @throws Never. */
export function colorTargetNoun(chart: ChartSpec | null): 'bar' | 'column' | 'series' {
  return chart && ['bar', 'column', 'split-bars'].includes(deriveChartType(chart))
    ? itemNoun(chart)
    : 'series';
}
