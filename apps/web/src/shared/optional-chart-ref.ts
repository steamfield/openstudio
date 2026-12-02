/** Reads stored assistant references that may use an unsupported or invalid format. */
import { type ChartRef, parseRef } from '@openstudio/core/chart-ref';

/** Returns null when a stored reference is missing or cannot identify a chart part. */
export function optionalChartRef(text?: string): ChartRef | null {
  if (text === undefined) return null;
  try {
    return parseRef(text);
  } catch (cause) {
    if (!(cause instanceof Error)) throw cause;
    return null;
  }
}
