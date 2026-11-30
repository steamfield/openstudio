/** Inspector summaries of axis ranges and field kinds. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { DrawnAxisTicks } from '../../../core/axis-ticks';
import { categoryOrderOf } from '../../../core/refine/category-order';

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
  const scale = channel.scale;
  const domain = scale?.domain;
  const numericDomain =
    domain?.length === 2 && domain.every((end) => typeof end === 'number') ? domain : undefined;
  const min = scale?.domainMin ?? numericDomain?.[0];
  const max = scale?.domainMax ?? numericDomain?.[1];
  const first = min ?? ticks?.first;
  const last = max ?? ticks?.last;
  if (first === undefined || last === undefined) return 'Automatic';
  return `${first} to ${last}${min === undefined && max === undefined ? ', automatic' : ''}`;
}
