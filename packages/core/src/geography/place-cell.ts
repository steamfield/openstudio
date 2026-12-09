/**
 * How a table cell reads as a place. Pure. Shared by the matcher and the column suggester so a
 * cell that names no place reads the same way in both.
 */

/**
 * A cell's place text. An object or array cell, such as a nested value from a JSON import, names no
 * place and is the empty place: `String()` throws on one whose `toString` is not a function.
 */
export function cellText(value: unknown): string {
  if (value === null || value === undefined || typeof value === 'object') return '';
  const text = String(value);
  return text.trim() === '' ? '' : text;
}
