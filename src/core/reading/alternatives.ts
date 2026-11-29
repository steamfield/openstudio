/**
 * The readings an ambiguous date column could take, each with sample values written out so
 * the author can tell them apart: "3 April 2020" for day first, "March 4, 2020" for month first.
 */

import type { DatePattern } from './types';

/** One way to read an ambiguous date column, with its first three values written out under it. */
export interface DateReading {
  pattern: DatePattern;
  samples: string[];
}

/**
 * Both readings of a date column whose values fit two patterns, day first listed first, each
 * with the column's first three non-empty values written out as dates ("3 April 2020" under
 * DD/MM/YYYY, "March 4, 2020" under MM/DD/YYYY). An empty list when the column is not ambiguous.
 * @throws {Error} Not implemented until lane 2/b.
 */
export function dateReadings(_heading: string, _values: readonly string[]): DateReading[] {
  throw new Error('not implemented');
}
