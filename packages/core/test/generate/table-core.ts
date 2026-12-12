/**
 * What every data builder returns and the steps they share: the table's rows as the import reads
 * them, the same table as CSV text, the words a newsroom would put on a chart of it, and the
 * columns each chart role would use.
 */

import type { Faker } from '@faker-js/faker';
import type { DataRow } from '@opendata-ai/openchart-core';
import { csvFormat } from 'd3-dsv';
import type { ColumnAssignment } from '../../src/chart-types/types';
import { importDelimited } from '../../src/document';

/** How a value column is written in the CSV a person would paste or upload. */
export type ValueStyle = 'number' | 'count' | 'percent' | 'currency';

/** The chart text that goes with a table: what a reporter would type into the chart. */
export interface TableText {
  title: string;
  subtitle: string;
  /** The agency or body credited, with no "Source:" prefix. */
  source: string;
  /** A sentence for the chart's notes. */
  note: string;
  /** A reporter's name for the byline. */
  byline: string;
}

/** The kind of table, which the chart layer maps to chart types. */
export type TableKind =
  | 'timeSeries'
  | 'ranking'
  | 'breakdown'
  | 'range'
  | 'scatter'
  | 'poll'
  | 'budget'
  | 'distribution'
  | 'places'
  | 'cities'
  | 'custom';

/** The place set a table of places is keyed to, and the columns that name the place. */
export interface PlaceKeys {
  geography: 'us-states' | 'us-counties' | 'world-countries' | 'europe-countries';
  /** The columns that name one place: one, or county then state for counties. */
  columns: string[];
}

/** A generated table in every shape a test needs it. */
export interface GeneratedTable {
  kind: TableKind;
  /** The column headings, in order. */
  columns: string[];
  /**
   * The rows `importDelimited` reads from {@link GeneratedTable.csv}, without its row ids: years and
   * dates as text, values as numbers, a blank cell as `null`. A column of codes with no leading
   * zero (state FIPS for 10 and up) is read as numbers, as it is when a person pastes it.
   */
  rows: DataRow[];
  /** The table as a person's CSV: formatted currency and percent, blanks for missing cells. */
  csv: string;
  text: TableText;
  /** The columns each role of the table's natural chart would use. */
  roles: ColumnAssignment;
  /** For a table of places: which set it is keyed to and by which columns. */
  place?: PlaceKeys;
}

/** The ways a builder's output can be bent, shared by every value table. */
export interface TableOptions {
  /** The seed for this table's data; the same seed gives the same table. */
  seed?: number;
  /** How many value cells to leave blank, as a person's spreadsheet often has. Defaults to none. */
  missing?: number;
}

const NUMBER_FORMAT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });

/** One value as it is written in a CSV: `$1,200.50`, `12.5%`, `1,234,567` or plain. */
export function writtenValue(value: number, style: ValueStyle, decimals: number): string {
  const fixed = Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  if (style === 'currency') return `$${fixed.format(value)}`;
  if (style === 'percent') return `${value}%`;
  if (style === 'count') return NUMBER_FORMAT.format(value);
  return String(value);
}

/** Rounds to `decimals` places, so a value reads back from its CSV exactly. */
export function rounded(value: number, decimals: number): number {
  return Number(value.toFixed(decimals));
}

/** What `finishTable` needs to write one value column's cells. */
export interface ValueColumn {
  heading: string;
  style: ValueStyle;
  decimals: number;
}

/**
 * Blanks `missing` value cells at positions the faker picks, never all of one column and never in
 * a column that names the place. Mutates `rows`.
 * @throws {RangeError} When `missing` is more than the cells a table can spare.
 */
function blankCells(faker: Faker, rows: DataRow[], values: ValueColumn[], missing: number): void {
  const spare = Math.max(0, rows.length - 1) * values.length;
  if (missing > spare)
    throw new RangeError(
      `A table of ${rows.length} rows can leave at most ${spare} value cells blank, not ${missing}.`,
    );
  const cells = rows.flatMap((_, row) => values.map(({ heading }) => [row, heading] as const));
  for (const [row, heading] of faker.helpers.arrayElements(cells, missing)) {
    rows[row][heading] = null;
  }
}

/** The rows the import reads from `csv`, with the row ids it adds taken off. */
function rowsReadFrom(csv: string): DataRow[] {
  const { rows, key } = importDelimited(csv);
  return rows.map(({ [key]: _id, ...row }) => row);
}

/**
 * Turns finished rows into a table: blanks the asked-for number of cells, writes the CSV with each
 * value column in its style, and takes the rows from what the import reads back, so they are
 * what a test gets by pasting the CSV.
 * @throws {RangeError} When `missing` is more than the table can spare.
 */
export function finishTable(
  faker: Faker,
  table: Omit<GeneratedTable, 'csv'> & { values: ValueColumn[] },
  missing = 0,
): GeneratedTable {
  const { values, ...rest } = table;
  const drawn = rest.rows.map((row) => ({ ...row }));
  if (missing > 0) blankCells(faker, drawn, values, missing);
  const styles = new Map(values.map((column) => [column.heading, column]));
  const written = drawn.map((row) =>
    Object.fromEntries(
      rest.columns.map((heading) => {
        const cell = row[heading];
        const column = styles.get(heading);
        if (cell === null || cell === undefined) return [heading, ''];
        if (column && typeof cell === 'number')
          return [heading, writtenValue(cell, column.style, column.decimals)];
        return [heading, String(cell)];
      }),
    ),
  );
  const csv = csvFormat(written, rest.columns);
  return { ...rest, rows: rowsReadFrom(csv), csv };
}
