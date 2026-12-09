/**
 * How many single-letter edits apart two names are, bounded so a long list of names can be
 * checked against a place quickly. Pure, apart from scratch buffers it reuses between calls.
 */

/** Letter tallies by UTF-16 code unit, left all zero between calls. */
const tally = new Int32Array(65536);
let rows = [new Int32Array(0), new Int32Array(0), new Int32Array(0)];

/**
 * A lower bound on the edits between `a` and `b`: letters one has more of than the other. Cheap,
 * so most far names are ruled out before the full count.
 */
function letterGap(a: string, b: string): number {
  for (let i = 0; i < a.length; i++) tally[a.charCodeAt(i)] = (tally[a.charCodeAt(i)] ?? 0) + 1;
  let missing = 0;
  for (let i = 0; i < b.length; i++) {
    const code = b.charCodeAt(i);
    const left = (tally[code] ?? 0) - 1;
    tally[code] = left;
    if (left < 0) missing++;
  }
  let extra = 0;
  for (let i = 0; i < a.length; i++) {
    const code = a.charCodeAt(i);
    if ((tally[code] ?? 0) > 0) extra += tally[code] ?? 0;
    tally[code] = 0;
  }
  for (let i = 0; i < b.length; i++) tally[b.charCodeAt(i)] = 0;
  return Math.max(missing, extra);
}

/** Three distance rows at least `length` long, reused across calls. */
function rowsFor(length: number): Int32Array[] {
  if ((rows[0]?.length ?? 0) < length)
    rows = [new Int32Array(length), new Int32Array(length), new Int32Array(length)];
  return rows;
}

/**
 * The optimal string alignment distance between `a` and `b` (insert, delete, substitute, or swap
 * two neighbours), or `limit + 1` as soon as it must be over `limit`.
 */
export function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit || letterGap(a, b) > limit) return limit + 1;
  let [before, previous, current] = rowsFor(b.length + 1) as [Int32Array, Int32Array, Int32Array];
  for (let j = 0; j <= b.length; j++) previous[j] = j;
  for (let i = 1; i <= a.length; i++) {
    current[0] = i;
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        value = Math.min(value, (before[j - 2] ?? 0) + 1);
      current[j] = value;
      if (value < best) best = value;
    }
    if (best > limit) return limit + 1;
    [before, previous, current] = [previous, current, before];
  }
  return previous[b.length] ?? limit + 1;
}
