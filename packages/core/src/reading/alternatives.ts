/**
 * The readings an ambiguous date column could take, each with sample values written out so
 * the author can tell them apart: "3 April 2020" for day first, "March 4, 2020" for month first.
 */

import { isEmptyValue } from './cells';
import { readDate } from './dates';
import { readColumn } from './detect';
import type { DatePattern } from './types';

/** How many of the column's values each reading writes out. */
const SAMPLE_COUNT = 3;

/** The English long date each day order is written as; the locale only sets the order of day and month. */
const SAMPLE_LOCALES: Partial<Record<DatePattern, string>> = {
  'DD/MM/YYYY': 'en-GB',
  'MM/DD/YYYY': 'en-US',
};

/** One way to read an ambiguous date column, with its first three values written out under it. */
export interface DateReading {
  pattern: DatePattern;
  samples: string[];
}

/** The ISO day `iso` written out in full for `pattern`, such as "3 April 2020". */
function sampleText(iso: string, pattern: DatePattern): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(SAMPLE_LOCALES[pattern], {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Both readings of a date column whose values fit two patterns, day first listed first, each
 * with the column's first three non-empty values written out as dates ("3 April 2020" under
 * DD/MM/YYYY, "March 4, 2020" under MM/DD/YYYY). An empty list when the column is not ambiguous.
 * @throws Never.
 */
export function dateReadings(heading: string, values: readonly string[]): DateReading[] {
  const { ambiguous } = readColumn(heading, values);
  if (!ambiguous) return [];
  const written = values.map((value) => value.trim()).filter((value) => !isEmptyValue(value));
  return ambiguous.map((pattern) => ({
    pattern,
    samples: written.slice(0, SAMPLE_COUNT).flatMap((text) => {
      const iso = readDate(text, pattern);
      return iso ? [sampleText(iso, pattern)] : [];
    }),
  }));
}
