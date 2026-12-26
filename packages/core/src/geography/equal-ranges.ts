/**
 * Class breaks core computes for a map's color measure: equal ranges, and equal counts when some
 * row the map does not color holds a value (see `scale-rows.ts`). An equal-range scale is written
 * as a `threshold` scale over these breaks, so the spec carries the breaks the map draws. OpenChart
 * 9.14's `quantize` rounded its breaks and could draw fewer classes than asked (4 asked over 1.8
 * to 5.4 drew 3); 9.15 draws one class per listed color and offers `nice: false`, but saved maps
 * already hold these breaks and Refine reads equal ranges from them. Pure.
 */

/** A break within this share of the values' span of the computed one counts as the same break. */
const BREAK_TOLERANCE = 1e-6;

/** `value` without floating point noise, so 3.2400000000000002 reads 3.24. */
export function tidyNumber(value: number): number {
  return Number(value.toPrecision(12));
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
    tidyNumber(lowest + (span * (index + 1)) / classes),
  );
}

/**
 * The `classes - 1` breaks that put the same number of `values` in each class, ascending, as
 * OpenChart's `quantile` scale cuts them (d3's quantiles, linear between ranks). Empty when there
 * are fewer than two values or they are all the same.
 */
export function equalCountBreaks(values: readonly number[], classes: number): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const first = sorted[0];
  const last = sorted.at(-1);
  if (first === undefined || last === undefined || !(last > first)) return [];
  return Array.from({ length: classes - 1 }, (_, index) => {
    const rank = ((sorted.length - 1) * (index + 1)) / classes;
    const below = Math.floor(rank);
    const lower = sorted[below] as number;
    const upper = sorted[Math.min(below + 1, sorted.length - 1)] as number;
    return tidyNumber(lower + (upper - lower) * (rank - below));
  });
}

/** True when `breaks` equal `expected` one for one, each within a millionth of the values' span. */
function sameBreaks(values: readonly number[], breaks: readonly number[], expected: number[]) {
  if (expected.length === 0 || expected.length !== breaks.length) return false;
  const span = Math.max(...values) - Math.min(...values);
  return breaks.every(
    (value, index) => Math.abs(value - (expected[index] as number)) <= span * BREAK_TOLERANCE,
  );
}

/**
 * Whether `breaks` are the equal-range breaks of `values` for their class count. False once the
 * values change, so a map whose rows changed after its ranges were set reads as the custom breaks
 * it now draws.
 */
export function areEqualRangeBreaks(values: readonly number[], breaks: readonly number[]): boolean {
  return sameBreaks(values, breaks, equalRangeBreaks(values, breaks.length + 1));
}

/**
 * Whether `breaks` are the equal-range breaks of some of `values`: evenly spaced, with the ends
 * they imply both among them. For a map whose boundaries aren't loaded, where nobody can say which
 * rows it colors. One break has no spacing to read, so it is never told apart from a custom one.
 */
export function cutsEqualRangesOfSome(
  values: readonly number[],
  breaks: readonly number[],
): boolean {
  const [first, second] = breaks;
  const last = breaks.at(-1);
  if (first === undefined || second === undefined || last === undefined) return false;
  const width = second - first;
  const near = (value: number, end: number) => Math.abs(value - end) <= width * BREAK_TOLERANCE;
  const lowest = values.find((value) => near(value, first - width));
  const highest = values.find((value) => near(value, last + width));
  if (lowest === undefined || highest === undefined) return false;
  return areEqualRangeBreaks([lowest, highest], breaks);
}

/** Whether `breaks` are the equal-count breaks of `values` for their class count. */
export function areEqualCountBreaks(values: readonly number[], breaks: readonly number[]): boolean {
  return sameBreaks(values, breaks, equalCountBreaks(values, breaks.length + 1));
}
