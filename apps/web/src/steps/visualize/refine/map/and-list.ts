/** How the map sections list things in a sentence. Pure. */

/** `items` as a sentence lists them: "a", "a and b", "a, b and c". */
export function andList(items: readonly string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}
