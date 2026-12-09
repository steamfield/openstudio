/**
 * Matches the places in a map's rows to feature ids, and suggests which columns hold places. Pure.
 * A place is the cell text as written; with two match columns it is the first cell, then a comma
 * and the second (the parent, such as a county's state) when that is not empty.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import { nearMatches } from './near-matches';
import type { FeatureIndex, GeographyMatch, MatchReport } from './types';

/** One row's place: the text the report and `assign` use, and the parts the index looks up. */
interface Place {
  label: string;
  name: string;
  parent?: string;
}

/** What one row's place came to. */
type Outcome =
  | { kind: 'matched'; featureId: string }
  | { kind: 'unmatched' }
  | { kind: 'ambiguous'; candidates: readonly string[] }
  | { kind: 'ignored' };

const PARENT_SEPARATOR = ', ';

/**
 * A cell's place text. An object or array cell, such as a nested value from a JSON import, names no
 * place and is the empty place: `String()` throws on one whose `toString` is not a function.
 */
function cellText(value: unknown): string {
  if (value === null || value === undefined || typeof value === 'object') return '';
  const text = String(value);
  return text.trim() === '' ? '' : text;
}

function placeOf(row: DataRow, columns: readonly string[]): Place {
  const [nameColumn, parentColumn] = columns;
  const name = nameColumn === undefined ? '' : cellText(row[nameColumn]);
  if (parentColumn === undefined) return { label: name, name };
  const parent = cellText(row[parentColumn]);
  const label = name !== '' && parent !== '' ? `${name}${PARENT_SEPARATOR}${parent}` : name;
  return { label, name, parent };
}

/** Looks a place up, never guessing: a county with no state is unmatched, not the first county. */
function lookedUp({ name, parent }: Place, index: FeatureIndex): Outcome {
  if (name === '' || parent === '') return { kind: 'unmatched' };
  const candidates = index.lookup(name, parent);
  const [only] = candidates;
  if (only === undefined) return { kind: 'unmatched' };
  return candidates.length === 1
    ? { kind: 'matched', featureId: only }
    : { kind: 'ambiguous', candidates };
}

/** Ignore first, then the author's assignment, then the index. */
function outcomeOf(
  place: Place,
  match: GeographyMatch,
  index: FeatureIndex,
  featureIds: ReadonlySet<string>,
): Outcome {
  if (match.ignore?.includes(place.label)) return { kind: 'ignored' };
  const assigned =
    match.assign && Object.hasOwn(match.assign, place.label)
      ? match.assign[place.label]
      : undefined;
  if (assigned !== undefined)
    return featureIds.has(assigned)
      ? { kind: 'matched', featureId: assigned }
      : { kind: 'unmatched' };
  return lookedUp(place, index);
}

/** The report's place lists, each keyed by place in first-seen row order. */
interface Tally {
  matched: Map<string, { place: string; featureId: string; rows: number }>;
  unmatched: Map<string, { place: string; rows: number }>;
  ambiguous: Map<string, { place: string; candidates: string[] }>;
  ignored: Set<string>;
}

function tallyPlace(tally: Tally, place: string, outcome: Outcome): void {
  if (outcome.kind === 'ignored') tally.ignored.add(place);
  else if (outcome.kind === 'ambiguous') {
    if (!tally.ambiguous.has(place))
      tally.ambiguous.set(place, { place, candidates: [...outcome.candidates] });
  } else if (outcome.kind === 'unmatched') {
    const entry = tally.unmatched.get(place) ?? { place, rows: 0 };
    tally.unmatched.set(place, { ...entry, rows: entry.rows + 1 });
  } else {
    const entry = tally.matched.get(place) ?? { place, featureId: outcome.featureId, rows: 0 };
    tally.matched.set(place, { ...entry, rows: entry.rows + 1 });
  }
}

/** Features more than one row is keyed to, in the order their first row appears. */
function duplicatesOf(
  keys: readonly (string | null)[],
  index: FeatureIndex,
): MatchReport['duplicates'] {
  const counts = new Map<string, number>();
  for (const key of keys) if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1);
  const names = new Map(index.features.map(({ id, name }) => [id, name]));
  return [...counts]
    .filter(([, rows]) => rows > 1)
    .map(([featureId, rows]) => ({ featureId, name: names.get(featureId) ?? featureId, rows }));
}

/**
 * The unmatched places, each with the regions it most likely meant (`near`) when there are any.
 * A region another row already matched is offered only as the one candidate.
 */
function withNearMatches(
  unmatched: Tally['unmatched'],
  parts: ReadonlyMap<string, Place>,
  keys: readonly (string | null)[],
  index: FeatureIndex,
): MatchReport['unmatched'] {
  const taken = new Set(keys.filter((key): key is string => key !== null));
  return [...unmatched.values()].map((entry) => {
    const place = parts.get(entry.place);
    const near = place === undefined ? [] : nearMatches(place, index, taken);
    return near.length === 0 ? entry : { ...entry, near };
  });
}

/**
 * Each row's feature id, or null when its place is unmatched, ambiguous or ignored, parallel to
 * `rows`, with the report of what matched. Never guesses and never refuses: a match column the
 * rows lack makes every place the empty place `""`, unmatched.
 */
export function matchRegions(
  rows: readonly DataRow[],
  match: GeographyMatch,
  index: FeatureIndex,
): { keys: (string | null)[]; report: MatchReport } {
  const featureIds = new Set(index.features.map(({ id }) => id));
  const tally: Tally = {
    matched: new Map(),
    unmatched: new Map(),
    ambiguous: new Map(),
    ignored: new Set(),
  };
  const parts = new Map<string, Place>();
  const keys = rows.map((row) => {
    const place = placeOf(row, match.columns);
    const outcome = outcomeOf(place, match, index, featureIds);
    tallyPlace(tally, place.label, outcome);
    if (outcome.kind === 'unmatched' && !parts.has(place.label)) parts.set(place.label, place);
    return outcome.kind === 'matched' ? outcome.featureId : null;
  });
  const report: MatchReport = {
    regions: index.features.length,
    matched: [...tally.matched.values()],
    unmatched: withNearMatches(tally.unmatched, parts, keys, index),
    ambiguous: [...tally.ambiguous.values()],
    duplicates: duplicatesOf(keys, index),
    ignored: [...tally.ignored],
  };
  return { keys, report };
}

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
 * The columns to match on, best first: the column matching the most rows (then the most distinct
 * regions), or a text column within a near-tie of it on both; `[]` when no column matches more
 * than half the rows. A number column is a candidate only when `mayHoldCodes` allows it. A
 * numeric column that would be the map's measure beside another column that could be suggested
 * is left out, so State beats whole-number rates while a FIPS column written as numbers still
 * beats a name column that matches only a few rows.
 */
export function suggestMatchColumns(
  rows: readonly DataRow[],
  columns: readonly string[],
  index: FeatureIndex,
): string[] {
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
  if (!best) return [];
  const nearTie = Math.floor(rows.length * NEAR_TIE_SHARE);
  const text = candidates.find(
    (fit) =>
      fit.text && best.matches - fit.matches <= nearTie && best.regions - fit.regions <= nearTie,
  );
  return [(text ?? best).column];
}
