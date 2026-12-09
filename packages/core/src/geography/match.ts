/**
 * Matches the places in a map's rows to feature ids, and suggests which columns hold places. Pure.
 * A place is the cell text as written; with two match columns it is the first cell, then a comma
 * and the second (the parent, such as a county's state) when that is not empty.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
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
  const keys = rows.map((row) => {
    const place = placeOf(row, match.columns);
    const outcome = outcomeOf(place, match, index, featureIds);
    tallyPlace(tally, place.label, outcome);
    return outcome.kind === 'matched' ? outcome.featureId : null;
  });
  const report: MatchReport = {
    regions: index.features.length,
    matched: [...tally.matched.values()],
    unmatched: [...tally.unmatched.values()],
    ambiguous: [...tally.ambiguous.values()],
    duplicates: duplicatesOf(keys, index),
    ignored: [...tally.ignored],
  };
  return { keys, report };
}

/** How one column fits a set: rows that find exactly one feature, and how its cells are written. */
interface ColumnFit {
  column: string;
  matches: number;
  /** Every cell is text or empty. */
  text: boolean;
  /** Every cell with a value is a number, and at least one has a value. */
  numeric: boolean;
}

function columnFit(rows: readonly DataRow[], column: string, index: FeatureIndex): ColumnFit {
  const values = rows.map((row) => row[column]);
  const matches = values.filter((value) => {
    const text = cellText(value);
    return text !== '' && index.lookup(text).length === 1;
  }).length;
  const text = values.every(
    (value) => value === null || value === undefined || typeof value === 'string',
  );
  const filled = values.filter((value) => value !== null && value !== undefined && value !== '');
  const numeric = filled.length > 0 && filled.every((value) => typeof value === 'number');
  return { column, matches, text, numeric };
}

/**
 * True when `fit` is the map's measure once another column takes the place role: a column that
 * matches at all and is text, or numeric codes matching at least as many rows, leaves `fit` as the
 * first numeric column. Whole-number rates can read as state codes and are still the values.
 */
function isMeasureBeside(fit: ColumnFit, fits: readonly ColumnFit[]): boolean {
  const numeric = fits.filter((candidate) => candidate.numeric);
  return fits.some(
    (place) =>
      place !== fit &&
      place.matches > 0 &&
      (place.text || place.matches >= fit.matches) &&
      numeric.find((candidate) => candidate !== place) === fit,
  );
}

/**
 * The columns to match on, best first: the one with the most matches, a text column on a tie, or
 * `[]` when no column matches more than half its rows. A numeric column that would be the map's
 * measure beside another matching column is never suggested, so a FIPS column written as numbers
 * still wins and a rate column does not.
 */
export function suggestMatchColumns(
  rows: readonly DataRow[],
  columns: readonly string[],
  index: FeatureIndex,
): string[] {
  const fits = columns.map((column) => columnFit(rows, column, index));
  const [best] = fits
    .filter((fit) => fit.matches * 2 > rows.length && !isMeasureBeside(fit, fits))
    .sort((a, b) => b.matches - a.matches || Number(b.text) - Number(a.text));
  return best ? [best.column] : [];
}
