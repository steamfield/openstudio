/**
 * Small text helpers the map refusals and data checks share, so their sentences count, list and
 * quote the same way. Pure.
 */

/** `text` cut to `max` characters with an ellipsis, so a long value from a file stays readable. */
export function cut(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** `items` as a sentence lists them: "a", "a or b", "a, b or c". */
export function orList(items: readonly string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`;
}

/** A count with its noun agreeing: "1 row", "6 rows". */
export function counted(total: number, singular: string, plural = `${singular}s`): string {
  return `${total} ${total === 1 ? singular : plural}`;
}
