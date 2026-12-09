/**
 * Suggests which of a table's columns hold the places a geography names. Pure. A column is judged
 * by what the index finds in its cells, never by its field type alone.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import { placeParentPair } from './county-pair';
import { cellText } from './place-cell';
import type { FeatureIndex } from './types';

/** How one column fits a set, read from its cells. */
interface ColumnFit {
  column: string;
  /** Rows whose cell finds exactly one feature. */
  matches: number;
  /** Distinct features those rows find: a column of one repeated year finds one. */
  regions: number;
  /** Every cell is text or empty. */
  text: boolean;
  /** Every cell with a value is a number, and at least one has a value. */
  numeric: boolean;
  /** The header names a code (FIPS, GEOID, ISO), so whole numbers in it can be region codes. */
  codeHeader: boolean;
  /** The distinct numbers form one run of consecutive integers, as ranks, ages or row counts do. */
  consecutive: boolean;
}

/**
 * Header words that say a column holds codes: the generic ones, then the bundled sets' own code
 * names (US Census FIPS, GEOID and ANSI codes and their state and county forms; ISO 3166 and UN
 * M49 numeric country codes).
 */
const CODE_HEADER_WORDS: ReadonlySet<string> = new Set([
  'code',
  'codes',
  'id',
  'ids',
  'fips',
  'geoid',
  'ansi',
  'statefp',
  'countyfp',
  'iso',
  'm49',
  'ccn3',
]);

/** The share of rows a number column with no code header must match to be read as codes. */
const CODE_COLUMN_SHARE = 0.9;

/** True when one of `header`'s words, split at spaces, punctuation and case changes, names a code. */
function namesCode(header: string): boolean {
  return header
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .some((word) => CODE_HEADER_WORDS.has(word.toLowerCase()));
}

/** True when the distinct numbers in `values` are whole and form one unbroken run. */
function isConsecutiveRun(values: readonly unknown[]): boolean {
  const numbers = [...new Set(values.filter((value) => typeof value === 'number'))];
  if (numbers.length === 0 || !numbers.every(Number.isInteger)) return false;
  return Math.max(...numbers) - Math.min(...numbers) + 1 === numbers.length;
}

function columnFit(rows: readonly DataRow[], column: string, index: FeatureIndex): ColumnFit {
  const values = rows.map((row) => row[column]);
  const found = values.flatMap((value) => {
    const text = cellText(value);
    const ids = text === '' ? [] : index.lookup(text);
    return ids.length === 1 ? ids : [];
  });
  const text = values.every(
    (value) => value === null || value === undefined || typeof value === 'string',
  );
  const filled = values.filter((value) => value !== null && value !== undefined && value !== '');
  const numeric = filled.length > 0 && filled.every((value) => typeof value === 'number');
  return {
    column,
    matches: found.length,
    regions: new Set(found).size,
    text,
    numeric,
    codeHeader: namesCode(column),
    consecutive: isConsecutiveRun(filled),
  };
}

/**
 * True when a number column may hold region codes at all: its header names a code, or the table
 * has no text column, its numbers are not a run like ranks or ages, and nearly every row matches.
 * Whole numbers such as ranks, ages and counts read as state codes, so without one of these they
 * are values, not places. A text column of zero-padded codes is text, and always may.
 */
function mayHoldCodes(fit: ColumnFit, fits: readonly ColumnFit[], rows: number): boolean {
  if (!fit.numeric || fit.codeHeader) return true;
  const noText = !fits.some((candidate) => candidate.text);
  return noText && !fit.consecutive && fit.matches >= rows * CODE_COLUMN_SHARE;
}

/** True when `fit` matches more than half of `rows`, so it could be suggested at all. */
const qualifies = (fit: ColumnFit, rows: number) => fit.matches * 2 > rows;

/** True when `a` is the better place column than `b` by matches alone, then distinct regions. */
const outmatches = (a: ColumnFit, b: ColumnFit) =>
  a.matches > b.matches || (a.matches === b.matches && a.regions > b.regions);

/**
 * True when `fit` is a numeric column that is the map's measure beside another column that could
 * itself be suggested: text finding at least as many regions, or numeric codes that outmatch
 * `fit`, with `fit` the first numeric column besides it. Whole-number rates can read as state
 * codes and are still the values; a year repeated on every row finds one region and is no place.
 */
function isMeasureBeside(fit: ColumnFit, fits: readonly ColumnFit[], rows: number): boolean {
  const numeric = fits.filter((candidate) => candidate.numeric);
  return fits.some(
    (place) =>
      place !== fit &&
      qualifies(place, rows) &&
      (place.text ? place.regions >= fit.regions : outmatches(place, fit)) &&
      numeric.find((candidate) => candidate !== place) === fit,
  );
}

/** How far apart two columns' matches can be, as a share of the rows, and still count as a tie. */
const NEAR_TIE_SHARE = 0.05;

/**
 * The one column to match on: the column matching the most rows (then the most distinct regions),
 * or a text column within a near-tie of it on both; undefined when no column matches more than
 * half the rows. A number column is a candidate only when `mayHoldCodes` allows it. A numeric
 * column that would be the map's measure beside another column that could be suggested is left
 * out, so State beats whole-number rates while a FIPS column written as numbers still beats a name
 * column that matches only a few rows.
 */
function bestColumn(
  rows: readonly DataRow[],
  columns: readonly string[],
  index: FeatureIndex,
): ColumnFit | undefined {
  const fits = columns.map((column) => columnFit(rows, column, index));
  const candidates = fits
    .filter(
      (fit) =>
        qualifies(fit, rows.length) &&
        mayHoldCodes(fit, fits, rows.length) &&
        !isMeasureBeside(fit, fits, rows.length),
    )
    .sort((a, b) => (outmatches(a, b) ? -1 : outmatches(b, a) ? 1 : 0));
  const [best] = candidates;
  if (!best) return undefined;
  const nearTie = Math.floor(rows.length * NEAR_TIE_SHARE);
  const text = candidates.find(
    (fit) =>
      fit.text && best.matches - fit.matches <= nearTie && best.regions - fit.regions <= nearTie,
  );
  return text ?? best;
}

/**
 * The columns to match on: `bestColumn`, or for a set whose regions sit inside parents (counties
 * in states) a place and parent pair (`placeParentPair`) when it matches more than half the rows
 * and more rows than that column. A FIPS column alone, matching at least as many, stays the match.
 * `[]` when neither qualifies.
 */
export function suggestMatchColumns(
  rows: readonly DataRow[],
  columns: readonly string[],
  index: FeatureIndex,
): string[] {
  const single = bestColumn(rows, columns, index);
  const pair = placeParentPair(rows, columns, index);
  const pairWins = pair && pair.matches * 2 > rows.length && pair.matches > (single?.matches ?? 0);
  if (pairWins) return [...pair.columns];
  return single ? [single.column] : [];
}
