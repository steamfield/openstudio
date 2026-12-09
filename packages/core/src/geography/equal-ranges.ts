/**
 * Equal-range class breaks for a map's color measure, computed in core so a map split into N
 * equal ranges draws exactly N classes. OpenChart's `quantize` rounds its breaks to nice numbers
 * and can draw fewer classes than asked (4 asked over 1.8 to 5.4 draws 3), so an equal-range
 * scale is written as a `threshold` scale over these breaks instead. Pure.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';

/** A break within this share of the values' span of the computed one counts as the same break. */
const BREAK_TOLERANCE = 1e-6;

/** `value` without floating point noise, so 3.2400000000000002 reads 3.24. */
function tidy(value: number): number {
  return Number(value.toPrecision(12));
}

/** The finite values of `map`'s color measure over the rows the map draws (`map.data`). */
export function measureValues(map: GeoMapSpec): number[] {
  const field = map.encoding.color?.field;
  if (field === undefined || !Array.isArray(map.data)) return [];
  return map.data.flatMap((row) => {
    const value = row[field];
    return typeof value === 'number' && Number.isFinite(value) ? [value] : [];
  });
}

/**
 * The `classes - 1` breaks that cut `values` from their minimum to their maximum into `classes`
 * ranges of the same width, ascending. Empty when there are no values or they are all the same,
 * since a span of zero has no ranges to cut.
 */
export function equalRangeBreaks(values: readonly number[], classes: number): number[] {
  if (values.length === 0) return [];
  const lowest = Math.min(...values);
  const span = Math.max(...values) - lowest;
  if (!(span > 0)) return [];
  return Array.from({ length: classes - 1 }, (_, index) =>
    tidy(lowest + (span * (index + 1)) / classes),
  );
}

/**
 * Whether `breaks` are the equal-range breaks of `values` for their class count, each within a
 * millionth of the values' span. False once the values change, so a map whose rows changed after
 * its ranges were set reads as the custom breaks it now draws.
 */
export function areEqualRangeBreaks(values: readonly number[], breaks: readonly number[]): boolean {
  const expected = equalRangeBreaks(values, breaks.length + 1);
  if (expected.length === 0 || expected.length !== breaks.length) return false;
  const span = Math.max(...values) - Math.min(...values);
  return breaks.every(
    (value, index) => Math.abs(value - (expected[index] as number)) <= span * BREAK_TOLERANCE,
  );
}
