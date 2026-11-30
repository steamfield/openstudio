/**
 * The short phrase a column header shows for how its column is read, such as
 * "Number, as 1,234.5", "Date, as YYYY" or "Text, 9 of 10 look like numbers".
 */

import { isPercentFormat, numberText, PLAIN_NUMBER } from './numbers';
import type { ColumnFormat, DatePattern, NumberFormat } from './types';

/** What a text column's values nearly read as: the format, how many read under it, and how many values there are. */
export interface FormatNearMiss {
  format: ColumnFormat;
  matched: number;
  total: number;
}

const TYPE_NAMES: Record<ColumnFormat['type'], string> = {
  text: 'Text',
  number: 'Number',
  date: 'Date',
};

/** The plural noun a near miss names, as in "9 of 10 look like numbers". */
const TYPE_PLURALS: Record<ColumnFormat['type'], string> = {
  text: 'text',
  number: 'numbers',
  date: 'dates',
};

/**
 * How each date pattern is shown. Patterns made only of digits show their tokens; patterns with
 * month names or quarters show an example, since "MMM YYYY" reads worse than "Mar 2020". ISO,
 * today's strict reading, shows nothing.
 */
const DATE_EXAMPLES: Record<DatePattern, string | null> = {
  YYYY: 'YYYY',
  'YYYY-MM': 'YYYY-MM',
  'MM/YYYY': 'MM/YYYY',
  'MMM YYYY': 'Mar 2020',
  'MMMM YYYY': 'March 2020',
  'YYYY Qq': '2021 Q1',
  'Qq YYYY': 'Q1 2021',
  'YYYY-Qq': '2021-Q1',
  ISO: null,
  'DD/MM/YYYY': 'DD/MM/YYYY',
  'MM/DD/YYYY': 'MM/DD/YYYY',
  'DD.MM.YYYY': 'DD.MM.YYYY',
  'D MMM YYYY': '4 Mar 2020',
  'MMM D, YYYY': 'Mar 4, 2020',
};

/** Whether `format` is today's strict plain number. */
function isPlainNumber(format: NumberFormat): boolean {
  const keys = Object.keys(PLAIN_NUMBER) as (keyof NumberFormat)[];
  return keys.every((key) => format[key] === PLAIN_NUMBER[key]);
}

/**
 * The value a number format is shown writing: a small whole number for a percent ("12%"), a
 * whole amount for currency ("$1,234"), else one with a fraction so the decimal mark shows.
 */
function sampleNumber(format: NumberFormat): number {
  if (isPercentFormat({ type: 'number', number: format })) return 12;
  if (format.prefix || format.suffix) return 1234;
  return 1234.5;
}

/**
 * How `format` writes values, such as "1.234,5", "$1,234", "12%", "Mar 2020" or "DD/MM/YYYY";
 * null for text and for today's strict formats (plain numbers and ISO dates).
 * @throws Never.
 */
export function formatExample(format: ColumnFormat): string | null {
  if (format.type === 'text') return null;
  if (format.type === 'date') return DATE_EXAMPLES[format.date];
  if (isPlainNumber(format.number)) return null;
  return numberText(sampleNumber(format.number), format.number);
}

/**
 * The label for a column of `type` read with `format` (absent: today's strict reading), such as
 * "Text", "Number", "Number, as 1.234,5", "Number, as $1,234", "Number, as 12%", "Date, as YYYY",
 * "Date, as Mar 2020", "Date, as Q1 2021" or "Date, as DD/MM/YYYY". A text column with a near
 * miss reads "Text, 9 of 10 look like numbers".
 * @throws Never.
 */
export function formatLabel(
  format: ColumnFormat | undefined,
  type: ColumnFormat['type'],
  nearMiss?: FormatNearMiss,
): string {
  const name = TYPE_NAMES[type];
  if (type === 'text') {
    if (!nearMiss || nearMiss.format.type === 'text') return name;
    const { matched, total } = nearMiss;
    return `${name}, ${matched} of ${total} look like ${TYPE_PLURALS[nearMiss.format.type]}`;
  }
  const example = format?.type === type ? formatExample(format) : null;
  return example ? `${name}, as ${example}` : name;
}
