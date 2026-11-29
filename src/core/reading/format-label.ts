/**
 * The short phrase a column header shows for how its column is read, such as
 * "Number, as 1,234.5", "Date, as YYYY" or "Text, 9 of 10 look like numbers".
 */

import type { ColumnFormat } from './types';

/** What a text column's values nearly read as: the format, how many read under it, and how many values there are. */
export interface FormatNearMiss {
  format: ColumnFormat;
  matched: number;
  total: number;
}

/**
 * The label for a column of `type` read with `format` (absent: today's strict reading), such as
 * "Text", "Number", "Number, as 1.234,5", "Number, as $1,234", "Number, as 12%", "Date, as YYYY",
 * "Date, as Mar 2020", "Date, as Q1 2021" or "Date, as DD/MM/YYYY". A text column with a near
 * miss reads "Text, 9 of 10 look like numbers".
 * @throws {Error} Not implemented until lane 2/a.
 */
export function formatLabel(
  _format: ColumnFormat | undefined,
  _type: ColumnFormat['type'],
  _nearMiss?: FormatNearMiss,
): string {
  throw new Error('not implemented');
}
