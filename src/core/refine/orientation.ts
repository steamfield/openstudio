/** Shared value-axis and item names for Refine controls and history. */
import type { ChartSpec } from '@opendata-ai/openchart-core';

/** Reads the horizontal value axis, or the vertical default. @throws Never. */
export function valueAxisOf(chart: ChartSpec): 'x' | 'y' {
  return chart.encoding.x?.type === 'quantitative' && chart.encoding.y?.type !== 'quantitative'
    ? 'x'
    : 'y';
}

/** Names a bar or column using the value axis, optionally in plural. @throws Never. */
export function itemNoun(chart: ChartSpec | null, plural = false): string {
  const noun = chart && valueAxisOf(chart) === 'x' ? 'bar' : 'column';
  return plural ? `${noun}s` : noun;
}
