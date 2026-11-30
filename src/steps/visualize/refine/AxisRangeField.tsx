/** Optional range bounds and inline refusal for a numeric axis. */
import type { ChartSpec } from '@opendata-ai/openchart-core';

/** Edits the range and reports whether its draft was refused. @throws Never. */
export function AxisRangeField(_props: {
  chart: ChartSpec;
  axis: 'x' | 'y';
  onInvalid(invalid: boolean): void;
}) {
  return null;
}
