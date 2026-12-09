/**
 * Small text helpers the map refusals, data checks and undo labels share, so their sentences
 * count, list and quote the same way. Pure.
 */

const COUNT = new Intl.NumberFormat('en-US');
const VALUE = new Intl.NumberFormat('en-US', { maximumFractionDigits: 20 });

/** `text` cut to `max` characters with an ellipsis, so a long value from a file stays readable. */
export function cut(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** `items` as a sentence lists them: "a", "a or b", "a, b or c". */
export function orList(items: readonly string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`;
}

/** `items` joined with "and": "a", "a and b", "a, b and c". */
export function andList(items: readonly string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** A whole count with its digits grouped: "3,000". */
export function groupedCount(total: number): string {
  return COUNT.format(total);
}

/** A number a sentence quotes, grouped and with every decimal kept: "13,572,649.25". */
export function groupedValue(value: number): string {
  return VALUE.format(value);
}

/** A count with its digits grouped and its noun agreeing: "1 row", "3,000 rows". */
export function counted(total: number, singular: string, plural = `${singular}s`): string {
  return `${groupedCount(total)} ${total === 1 ? singular : plural}`;
}
