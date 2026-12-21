/** Writes the Columns fold after authored transforms when Values need their outputs. */
import type { ChartSpec, FoldTransform } from '@opendata-ai/openchart-core';
import { columnsFold } from '../chart-types/columns-fold';
import { transformReads } from '../recipe/transforms';
import { chartOf, type SupportedSpec } from '../spec-kind';

/**
 * Fold after authored transforms when they produce a Value or still need its wide input.
 * @throws Never.
 */
export function needsColumnsFold(spec: SupportedSpec, columns: readonly string[]): boolean {
  const available = new Set(spec.data.flatMap(Object.keys));
  return (
    columns.some((column) => !available.has(column)) ||
    !!chartOf(spec)?.transform?.some((step) =>
      transformReads(step, 'transform').some(({ field, used }) => used && columns.includes(field)),
    )
  );
}

/**
 * Removes only the recognized Columns fold, retaining the authored transforms.
 * @throws Never.
 */
export function withoutColumnsFold(spec: SupportedSpec): SupportedSpec {
  const chart = chartOf(spec);
  if (!chart || !columnsFold(chart)) return spec;
  return { ...chart, transform: chart.transform?.slice(0, -1) };
}

/**
 * Appends or replaces the final Columns fold with its chosen columns and headings.
 * @throws Never.
 */
export function withColumnsFold(spec: SupportedSpec, fold: FoldTransform): SupportedSpec {
  const chart = chartOf(withoutColumnsFold(spec));
  if (!chart) return spec;
  const next: ChartSpec = { ...chart, transform: [...(chart.transform ?? []), fold] };
  // The repeats check guarantees unique category and series pairs, which identify folded
  // observations without the source key that repeats once per Value.
  // The reader still pins one point per category across series: tryopendata/openchart#152.
  const { key: _key, ...encoding } = chart.encoding;
  next.encoding = encoding;
  return next;
}
