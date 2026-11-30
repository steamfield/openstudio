/** Inspector summaries of axis ranges and field kinds. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { DrawnAxisTicks } from '../../../core/axis-ticks';

/** Summarizes the authored range using drawn bounds for automatic ends. @throws Never. */
export function axisSummary(
  _chart: ChartSpec,
  _axis: 'x' | 'y',
  _ticks: DrawnAxisTicks | undefined,
  _invalid: boolean,
): string | undefined {
  return undefined;
}
