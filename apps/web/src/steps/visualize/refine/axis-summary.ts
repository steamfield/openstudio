/** Inspector summaries of axis ranges and field kinds. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { DrawnAxisTicks } from '@openstudio/core/axis-ticks';
import { categoryOrderOf } from '@openstudio/core/refine/category-order';
import { authoredDomainOf } from '@openstudio/core/refine/readers';
import { axisText, shareAxis } from '../axis-units';

/** Summarizes the authored range using drawn bounds for automatic ends. @throws Error When chart transforms cannot prepare categories. */
export function axisSummary(
  chart: ChartSpec,
  axis: 'x' | 'y',
  ticks: DrawnAxisTicks | undefined,
  invalid: boolean,
): string | undefined {
  const channel = chart.encoding[axis];
  if (!channel) return undefined;
  if (invalid) return 'Not applied';
  if (channel.type === 'temporal') return 'Time axis';
  if (channel.type !== 'quantitative') {
    const categories = categoryOrderOf(chart, axis);
    return categories.length
      ? `${categories[0]} to ${categories[categories.length - 1]}`
      : undefined;
  }
  const { min, max } = authoredDomainOf(channel) ?? {};
  const first = min ?? ticks?.first;
  const last = max ?? ticks?.last;
  if (first === undefined || last === undefined) return 'Automatic';
  const share = shareAxis(chart, axis);
  return `${axisText(first, share)} to ${axisText(last, share)}${min === undefined && max === undefined ? ', automatic' : ''}`;
}
