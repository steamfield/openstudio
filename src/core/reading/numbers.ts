/**
 * Reads numbers as a column writes them, and writes them back the same way.
 * This version reads only plain numbers (`12`, `-3.5`, `1e6`), the ones today's
 * import accepts; thousands separators, decimal commas, currency, percent and
 * other negatives come with the full reader.
 */

import type { NumberFormat } from './types';

/** The format of plain numbers: a decimal point, no grouping, nothing around the digits. */
export const PLAIN_NUMBER: NumberFormat = {
  decimal: '.',
  group: '',
  prefix: '',
  suffix: '',
  parensNegative: false,
};

/** Plain numbers: an optional minus, no leading zeros, an optional fraction and exponent. */
const PLAIN_PATTERN = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?$/i;

function isPlain(format: NumberFormat): boolean {
  return (
    format.decimal === '.' &&
    format.group === '' &&
    format.prefix === '' &&
    format.suffix === '' &&
    !format.parensNegative
  );
}

/**
 * The number format most of `values` read under, with how many read; null when none read.
 * Values are trimmed and non-empty; placeholders never reach this function.
 * @throws Never: a value that does not read is counted out, not refused.
 */
export function detectNumberFormat(
  values: readonly string[],
): { format: NumberFormat; matched: number } | null {
  const matched = values.filter((value) => readNumber(value, PLAIN_NUMBER) !== null).length;
  return matched ? { format: PLAIN_NUMBER, matched } : null;
}

/**
 * The number `text` writes in `format`, or null when it does not read. Percent values stay
 * 0 to 100. Empty text and placeholders are the caller's to handle.
 * @throws Never: text that does not read gives null.
 */
export function readNumber(text: string, format: NumberFormat): number | null {
  if (!isPlain(format) || !PLAIN_PATTERN.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

/**
 * The text the grid shows and edits for `value` in `format`.
 * @throws Never.
 */
export function numberText(value: number, _format: NumberFormat): string {
  return String(value);
}
