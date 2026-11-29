/**
 * How a column's text is read: the number formats and date patterns detection
 * can choose, and what reading one column found. Types only.
 */

/** How a column's numbers are written. Detection picks one per column. */
export interface NumberFormat {
  /** The decimal mark. */
  decimal: '.' | ',';
  /** Thousands separator; '' for none. ' ' covers U+0020, U+00A0 and U+202F. */
  group: '' | ',' | '.' | ' ' | "'";
  /** Text before the number as written, such as "$", "€", "USD ". */
  prefix: string;
  /** Text after it, such as "%", " €", " kr". A suffix of "%" means a percent, stored 0 to 100. */
  suffix: string;
  /** "(1,234)" reads as -1234. */
  parensNegative: boolean;
}

/** The fixed list of date formats. ISO covers today's YYYY-MM-DD and timestamps with a zone. */
export type DatePattern =
  | 'YYYY'
  | 'YYYY-MM'
  | 'MM/YYYY'
  | 'MMM YYYY'
  | 'MMMM YYYY'
  | 'YYYY Qq'
  | 'Qq YYYY'
  | 'YYYY-Qq'
  | 'ISO'
  | 'DD/MM/YYYY'
  | 'MM/DD/YYYY'
  | 'DD.MM.YYYY'
  | 'D MMM YYYY'
  | 'MMM D, YYYY';

/** How one column's text is read and shown: as text, as numbers in a format, or as dates in a pattern. */
export type ColumnFormat =
  | { type: 'text' }
  | { type: 'number'; number: NumberFormat }
  | { type: 'date'; date: DatePattern };

/** What reading one column found. Rows are 0-based indexes into the data rows. */
export interface ColumnReading {
  /** The format every non-empty value reads under, or text. */
  format: ColumnFormat;
  /** Non-empty values that read under `format`. */
  matched: number;
  /** All non-empty values. */
  total: number;
  /** Rows whose value did not read, at most 20, in row order. Empty unless the column is text. */
  unread: number[];
  /** For a text column: the format at least half its values read under, with its count. */
  nearMiss?: { format: ColumnFormat; matched: number };
  /** Two date readings that fit every value; the column stays text until one is chosen. */
  ambiguous?: [DatePattern, DatePattern];
}
