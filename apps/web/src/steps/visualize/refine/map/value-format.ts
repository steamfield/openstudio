/**
 * How the Color section writes a measure's values: on the histogram's axis as the map's legend
 * labels them, and in a sentence with thousands grouped. Pure.
 */
import {
  computeFieldFormatContext,
  defaultNumberFormatter,
  resolveNumberFormatter,
} from '@opendata-ai/openchart-core';
import { tidy } from './scale-reading';

/**
 * The formatter the map's legend labels `values` with: the color channel's own `format` when it
 * has one, else OpenChart's default for values like these, compact for large ones ("67.3M",
 * "580K") and with the decimals the values need ("4.60"). The histogram's labels use it so the
 * two read alike.
 */
export function legendFormatter(
  values: readonly number[],
  format: string | undefined,
): (value: number) => string {
  const context = computeFieldFormatContext(values);
  return resolveNumberFormatter(format, context) ?? defaultNumberFormatter(context);
}

/** `value` as a sentence writes it: thousands grouped, no floating point noise ("334,000,000"). */
export function groupedNumber(value: number): string {
  return tidy(value).toLocaleString('en-US', { maximumFractionDigits: 20 });
}
