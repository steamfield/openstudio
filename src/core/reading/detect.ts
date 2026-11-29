/** Reads one column of imported text and says which format it reads under. */

import type { ColumnReading } from './types';

/**
 * How the column `heading` reads: dates first, then numbers, else text. Placeholders such as
 * `n/a` and `-` count as empty. A text column names the rows that did not read and, when at
 * least half its values read under one format, that near miss; a column that fits two date
 * readings stays text and lists both in `ambiguous`.
 * @throws Never: a value that does not read is reported in the reading, not refused.
 */
export function readColumn(_heading: string, _values: readonly string[]): ColumnReading {
  throw new Error('not implemented: readColumn');
}
