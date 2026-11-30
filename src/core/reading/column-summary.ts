/** A short description of a source column's values for its header card: range, count and gaps. */

import type { FieldType } from '../document';

/**
 * Up to two lines about a column's values. A number column first gets its range, written as its
 * smallest and largest values appear in the column ("From 135000000 to 1463000000"). Every column
 * then gets its count and gaps ("9 values, 1 missing"), with distinct values for text
 * ("10 values, 10 distinct, none missing"). `values` are the source cells and `texts` the same
 * cells as written, index for index.
 * @throws Never.
 */
export function columnSummary(
  type: FieldType,
  values: readonly unknown[],
  texts: readonly string[],
): string[] {
  const written = texts.filter((text) => text !== '');
  const missing = texts.length - written.length;
  const count = `${written.length} ${written.length === 1 ? 'value' : 'values'}`;
  const range = type === 'number' ? numberRange(values, texts) : null;
  const parts = [count];
  if (type === 'text') parts.push(`${new Set(written).size} distinct`);
  parts.push(missing === 0 ? 'none missing' : `${missing} missing`);
  const counts = parts.join(', ');
  return range ? [range, counts] : [counts];
}

/** "From <smallest> to <largest>" as written, or null with fewer than two different numbers. */
function numberRange(values: readonly unknown[], texts: readonly string[]): string | null {
  let low: { value: number; index: number } | null = null;
  let high: { value: number; index: number } | null = null;
  for (const [index, value] of values.entries()) {
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    if (!low || value < low.value) low = { value, index };
    if (!high || value > high.value) high = { value, index };
  }
  if (!low || !high || low.value === high.value) return null;
  return `From ${texts[low.index]} to ${texts[high.index]}`;
}
