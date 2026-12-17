/**
 * Matches the places in a map's rows to feature ids. Pure, apart from a memo of results already
 * worked out. A place is the cell text as written; with two match columns it is the first cell,
 * then a comma and the second (the parent, such as a county's state) when that is not empty.
 * Which columns hold places is suggested by `match-columns.ts`, re-exported here.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import { cellText } from './place-cell';
import type { FeatureIndex, GeographyMatch, MatchReport } from './types';

export { suggestMatchColumns } from './match-columns';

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

/** What `matchRegions` returns: each row's feature id or null, and the report. */
interface Matched {
  keys: (string | null)[];
  report: MatchReport;
}

/** How many distinct places a report counts, and how many of them found exactly one region. */
export interface PlaceCount {
  matched: number;
  places: number;
}

/** Matching groups all blank place cells into one unnamed entry. Count those rows separately. */
export function rowsWithoutPlace(report: MatchReport): number {
  return report.unmatched.find(({ place }) => place === '')?.rows ?? 0;
}

/**
 * The one count every surface shows for a match: distinct places, not rows, so a second Texas row
 * is one place. Omit blanks and places left off the map. Count places matching two regions.
 */
export function placeCount(report: MatchReport): PlaceCount {
  const matched = report.matched.length;
  const unmatched = report.unmatched.length - (rowsWithoutPlace(report) ? 1 : 0);
  return { matched, places: matched + unmatched + report.ambiguous.length };
}

/** Regions a summary by the written place would still leave with several rows. */
export function duplicateAliases(report: MatchReport): Map<string, string[]> {
  const names = new Map<string, string[]>();
  for (const { featureId } of report.duplicates) names.set(featureId, []);
  for (const { featureId, place } of report.matched) names.get(featureId)?.push(place);
  for (const [id, places] of names) if (places.length < 2) names.delete(id);
  return names;
}

/** Between a place's name and its parent in the place's label ("Washington County, Oregon"). */
export const PARENT_SEPARATOR = ', ';

/** A row's place as the report, `assign` and `ignore` write it. */
export function placeLabel(row: DataRow, columns: readonly string[]): string {
  return placeOf(row, columns).label;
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

/** A static region can only draw a value when exactly one row matched its key. */
export function regionRowCounts(keys: readonly (string | null)[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const key of keys) if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1);
  return counts;
}

/** Features more than one row is keyed to, in the order their first row appears. */
function duplicatesOf(
  keys: readonly (string | null)[],
  index: FeatureIndex,
): MatchReport['duplicates'] {
  const counts = regionRowCounts(keys);
  const names = new Map(index.features.map(({ id, name }) => [id, name]));
  return [...counts]
    .filter(([, rows]) => rows > 1)
    .map(([featureId, rows]) => ({ featureId, name: names.get(featureId) ?? featureId, rows }));
}

/** Matches every row and builds the report, with no memo. */
function matchEveryRow(
  rows: readonly DataRow[],
  match: GeographyMatch,
  index: FeatureIndex,
): Matched {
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

/**
 * Results already worked out, per rows array, then per index, then per match settings. The editor
 * matches the same prepared rows from several places for one change (the data checks, the match
 * report, the warnings), and each call after the first finds the result here.
 */
const matchedBefore = new WeakMap<
  readonly DataRow[],
  WeakMap<FeatureIndex, Map<string, Matched>>
>();

/** `match` as one string, so two equal settings objects find the same result. */
function settingsKey({ columns, assign, ignore }: GeographyMatch): string {
  return JSON.stringify([columns, assign ?? null, ignore ?? null]);
}

/**
 * Each row's feature id, or null when its place is unmatched, ambiguous or ignored, parallel to
 * `rows`, with the report of what matched. Never guesses and never refuses: a match column the
 * rows lack makes every place the empty place `""`, unmatched. The report holds no near matches;
 * `withNearMatches` adds them for the view that shows them. A second call with the same rows
 * array, the same index and equal settings returns the same result object, so callers must treat
 * it as read-only.
 */
export function matchRegions(
  rows: readonly DataRow[],
  match: GeographyMatch,
  index: FeatureIndex,
): Matched {
  const byIndex = matchedBefore.get(rows) ?? new WeakMap<FeatureIndex, Map<string, Matched>>();
  matchedBefore.set(rows, byIndex);
  const bySettings = byIndex.get(index) ?? new Map<string, Matched>();
  byIndex.set(index, bySettings);
  const settings = settingsKey(match);
  const known = bySettings.get(settings);
  if (known) return known;
  const matched = matchEveryRow(rows, match, index);
  bySettings.set(settings, matched);
  return matched;
}
