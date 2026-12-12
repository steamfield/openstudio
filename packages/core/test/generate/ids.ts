/** A source of ids that count up from one, for importing a table with stable row ids. */
export function sequentialIds(prefix = 'row'): () => string {
  let next = 0;
  return () => `${prefix}-${++next}`;
}
