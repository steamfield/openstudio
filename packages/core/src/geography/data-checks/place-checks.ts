/**
 * The data checks about a map's places: no place column, a better set, places in the headers,
 * several rows per place, counties without a state, and places that did not match. Places are found
 * through `matchRegions`, never by a column's field type.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import type { Check, CheckContext, MapDataIssue } from '../data-checks';
import { duplicateAliases, matchRegions, placeCount, rowsWithoutPlace } from '../match';
import { suggestMatchColumns } from '../match-columns';
import { projectionGaps } from '../projection-gaps';
import type { FeatureIndex, MatchReport } from '../types';
import { andList, counted, cut, groupedCount } from '../wording';
import { coordinateColumns } from './coordinate-checks';
import { isMost } from './value-checks';

const HEADER_PLACES_NEEDED = 3;

/** True when a cell is text, or empty, rather than a number or another value. */
const isTextCell = (value: unknown) =>
  value === null || value === undefined || typeof value === 'string';

/**
 * A cell as a comparable string. JSON rather than `String()`, which throws on an imported object
 * cell whose `toString` is not a function.
 */
const cellKey = (value: unknown) =>
  typeof value === 'string' ? value : (JSON.stringify(value) ?? 'undefined');

/** How much of a header or place a sentence quotes. */
const QUOTED_LENGTH = 30;

/** "match" or "matches", agreeing with a count of rows. */
const matchVerb = (total: number) => (total === 1 ? 'matches' : 'match');

/** How many rows of `columns` find exactly one feature, through the matcher itself. */
function matchedRows(rows: readonly DataRow[], columns: string[], index: FeatureIndex): number {
  return matchRegions(rows, { columns }, index).keys.filter((key) => key !== null).length;
}

/** `columns` with the place columns first and the rest in table order. */
function placeFirst(context: CheckContext, columns: string[]): string[] {
  const rest = context.columns.filter(
    (column) => columns.includes(column) && !context.placeColumns.includes(column),
  );
  return [...context.placeColumns.filter((column) => columns.includes(column)), ...rest];
}

/** The column nearest to holding places: text columns first, then the most matched rows. */
function closestColumn({ input, columns }: CheckContext, index: FeatureIndex) {
  const ranked = columns
    .map((column) => ({
      column,
      matched: matchedRows(input.rows, [column], index),
      text: input.rows.every((row) => isTextCell(row[column])),
    }))
    .sort((a, b) => Number(b.text) - Number(a.text) || b.matched - a.matched);
  return ranked[0];
}

/** The place columns, or the closest column when none was found. */
function columnsToCompare(context: CheckContext, index: FeatureIndex): string[] {
  if (context.placeColumns.length > 0) return context.placeColumns;
  const closest = closestColumn(context, index);
  return closest ? [closest.column] : [];
}

/** The matcher's keys and report for the input's own match, or for the place columns found. */
function matchedPlaces({ input, placeColumns }: CheckContext, index: FeatureIndex) {
  return matchRegions(input.rows, { ...input.match, columns: placeColumns }, index);
}

/** Why a choropleth of a table with coordinates and no places is better as a symbol map. */
export const COORDINATES_NOT_PLACES =
  'This table has latitude and longitude but no column of places. A Symbol map places each row by its coordinates.';

/** Why a choropleth of a table with coordinates and a place column could be a symbol map too. */
export const COORDINATES_TOO =
  'This table also has latitude and longitude. A Symbol map places each row by its coordinates.';

/**
 * `has-coordinates`: a choropleth of a table with a place column that also has latitude and
 * longitude columns, offered a symbol map as an alternative. City names can match counties by
 * accident (Austin, Columbus, Denver), so the offer does not wait for the places to fail. Without
 * a place column `no-place-column` makes the offer instead.
 */
export const hasCoordinates: Check = (context) => {
  const { geography, placeColumns, placedByRegions, input } = context;
  if (!geography || !placedByRegions || placeColumns.length === 0) return undefined;
  if (input.kind !== 'choropleth') return undefined;
  const coordinates = coordinateColumns(context.columns);
  if (!coordinates) return undefined;
  return {
    code: 'has-coordinates',
    severity: 'warns',
    message: COORDINATES_TOO,
    columns: [coordinates.latitude, coordinates.longitude],
    fixes: [{ kind: 'make-symbol-map' }],
  };
};

/**
 * `no-place-column`: no column matches more than half its rows. A choropleth of a table whose
 * columns are named for latitude and longitude is pointed at a symbol map, which those columns
 * place. Otherwise it names the closest column only when it matches some rows, since a column
 * that matches none is no lead.
 */
export const noPlaceColumn: Check = (context) => {
  const { geography, placeColumns, placedByRegions, input } = context;
  if (!geography || !placedByRegions || placeColumns.length > 0) return undefined;
  const coordinates = input.kind === 'choropleth' ? coordinateColumns(context.columns) : undefined;
  if (coordinates)
    return {
      code: 'no-place-column',
      severity: 'blocks',
      message: COORDINATES_NOT_PLACES,
      columns: [coordinates.latitude, coordinates.longitude],
      fixes: [{ kind: 'make-symbol-map' }, { kind: 'choose-columns' }],
    };
  const closest = closestColumn(context, geography.index);
  if (!closest) return undefined;
  return {
    code: 'no-place-column',
    severity: 'blocks',
    message:
      closest.matched > 0
        ? `No column matches ${geography.name}. The closest is ${closest.column}, with ${closest.matched} of ${counted(input.rows.length, 'row')} matched.`
        : `No column matches ${geography.name}. Choose the column with your places, or another map.`,
    columns: closest.matched > 0 ? [closest.column] : [],
    fixes: [{ kind: 'choose-columns' }, { kind: 'change-geography' }],
  };
};

/** How another set fits the table: the place columns it suggests and the rows they match. */
function otherFit(
  context: CheckContext,
  other: NonNullable<CheckContext['input']['others']>[number],
) {
  const { rows } = context.input;
  const columns = suggestMatchColumns(rows, context.columns, other.index);
  return {
    other,
    columns,
    matched: columns.length > 0 ? matchedRows(rows, columns, other.index) : 0,
  };
}

/**
 * `other-geography`: another set matches more than half the rows, and at least twice as many as
 * the chosen set. The other set is read on the place columns `suggestMatchColumns` gives it (which
 * match more than half the rows, or there are none), as the geography picker's list counts it, so the notice never names a set the list shows as matching nothing. A set that
 * matches a handful of rows by chance (one ward named like a county) is no lead, however little the
 * chosen set matches.
 */
export const otherGeography: Check = (context) => {
  const { geography, placedByRegions, input } = context;
  if (!geography || !placedByRegions) return undefined;
  const compared = columnsToCompare(context, geography.index);
  if (compared.length === 0) return undefined;
  const match = matchRegions(input.rows, { ...input.match, columns: compared }, geography.index);
  const chosen = match.keys.filter((key) => key !== null).length;
  const better = (input.others ?? [])
    .map((other) => otherFit(context, other))
    .filter(({ matched }) => matched > chosen && matched >= chosen * 2)
    .sort((a, b) => b.matched - a.matched)[0];
  if (!better) return undefined;
  // The suggestion threshold uses rows. Show distinct places, as the picker and Match do.
  const comparedPlaces = placeCount(match.report);
  const { matched, places } = placeCount(
    matchRegions(input.rows, { columns: better.columns }, better.other.index).report,
  );
  const unit = places === input.rows.length && comparedPlaces.places === places ? 'row' : 'place';
  const counts = `${groupedCount(matched)} of ${counted(places, unit)} ${matchVerb(matched)} ${better.other.name} and ${groupedCount(comparedPlaces.matched)} ${matchVerb(comparedPlaces.matched)} ${geography.name}`;
  return {
    code: 'other-geography',
    comparedPlaces,
    severity: 'warns',
    message: `${better.columns.join(', ')} looks like ${better.other.name}, not ${geography.name}: ${counts}.`,
    columns: better.columns,
    fixes: [{ kind: 'change-geography', geography: better.other.id }],
  };
};

/**
 * The column headers that name places of `index`, when there are enough of them (three) to say the
 * table holds its places across its headers; `[]` otherwise. The picker reads it for every set to
 * preselect the one the headers name.
 */
export function placeHeaders(columns: readonly string[], index: FeatureIndex): string[] {
  const named = columns.filter((column) => index.lookup(column).length > 0);
  return named.length < HEADER_PLACES_NEEDED ? [] : named;
}

/** `places-in-headers`: three or more column names are places in the chosen set. */
export const placesInHeaders: Check = ({ geography, columns }) => {
  if (!geography) return undefined;
  const headers = placeHeaders(columns, geography.index);
  if (headers.length === 0) return undefined;
  const [first, second] = headers.map((header) => cut(header, QUOTED_LENGTH));
  return {
    code: 'places-in-headers',
    severity: 'blocks',
    message: `${groupedCount(headers.length)} column headers are places, like ${first} and ${second}. Stack those columns to give each place a row.`,
    columns: headers,
    fixes: [{ kind: 'go-to-data', column: headers[0] }],
  };
};

/** The first column, apart from the places and the measure, that differs within every repeated region. */
function varyingColumn(context: CheckContext, keys: (string | null)[], repeated: Set<string>) {
  const { input, columns, placeColumns } = context;
  const candidates = columns.filter(
    (column) => !placeColumns.includes(column) && column !== input.measure,
  );
  return candidates.find((column) => {
    const seen = new Map<string, Set<string>>();
    keys.forEach((key, position) => {
      if (key === null || !repeated.has(key)) return;
      const values = seen.get(key) ?? new Set<string>();
      values.add(cellKey(input.rows[position]?.[column]));
      seen.set(key, values);
    });
    return [...seen.values()].every((values) => values.size > 1);
  });
}

/** The sentence and fixes for several rows per place, by the column that varies when there is one. */
function combineAdvice(
  column: string | undefined,
  allRepeat: boolean,
): Pick<MapDataIssue, 'message' | 'fixes'> {
  const who = allRepeat ? 'Each place has' : 'Most places have';
  if (column === undefined)
    return {
      message: `${who} several rows. Combine them into one row each.`,
      fixes: [
        { kind: 'combine-rows', summary: 'sum' },
        { kind: 'combine-rows', summary: 'mean' },
      ],
    };
  return {
    message: `${who} several rows, one for each ${column}. Keep one ${column} or combine them.`,
    fixes: [
      { kind: 'keep-one-value', column },
      { kind: 'combine-rows', column, summary: 'sum' },
      { kind: 'combine-rows', column, summary: 'mean' },
    ],
  };
}

/** List a few names at most, even when an uploaded table repeats every place. */
function namedPlaces(names: readonly string[]): string {
  const shown = names.slice(0, 3).map((name) => cut(name, QUOTED_LENGTH));
  if (names.length > shown.length) shown.push(`${groupedCount(names.length - shown.length)} more`);
  return andList(shown);
}

/** A mixed spelling needs a correction first, since a summary groups the written names. */
function duplicateMessage(duplicates: MatchReport['duplicates'], aliases: Map<string, string[]>) {
  const first = duplicates.find(({ featureId }) => aliases.has(featureId)) ?? duplicates[0];
  const names = first && aliases.get(first.featureId);
  const explanation = 'A region needs one row to show a value.';
  if (first && names) {
    const rest = duplicates.length - 1;
    const other = rest
      ? ` ${counted(rest, 'other region')} also ${rest === 1 ? 'has' : 'have'} several rows.`
      : '';
    return `${namedPlaces(names)} match ${cut(first.name, QUOTED_LENGTH)}.${other} ${explanation}`;
  }
  if (first && duplicates.length === 1)
    return `${counted(first.rows, 'row')} match ${cut(first.name, QUOTED_LENGTH)}. ${explanation}`;
  return `${namedPlaces(duplicates.map(({ name }) => name))} each match several rows. ${explanation}`;
}

/** One warning per table: flag individual collisions or, for a repeated series, offer aggregation. */
export const severalRowsPerPlace: Check = (context) => {
  const { geography, placeColumns, input } = context;
  if (!geography || input.kind !== 'choropleth' || input.playback || placeColumns.length === 0)
    return undefined;
  const { keys, report } = matchedPlaces(context, geography.index);
  if (!report.duplicates.length) return undefined;
  const aliases = duplicateAliases(report);
  const repeated = new Set(report.duplicates.map(({ featureId }) => featureId));
  if (aliases.size || !isMost(repeated.size, report.matched.length))
    return {
      code: 'duplicate-region',
      severity: 'warns',
      message: duplicateMessage(report.duplicates, aliases),
      columns: placeColumns,
      fixes: [{ kind: 'open-match-report' }],
    };
  const column = varyingColumn(context, keys, repeated);
  return {
    code: 'several-rows-per-place',
    severity: 'warns',
    columns: placeFirst(context, [...placeColumns, ...(column === undefined ? [] : [column])]),
    ...combineAdvice(column, repeated.size === report.matched.length),
  };
};

/**
 * How many states a county's candidates lie in. The only two-part set is US counties, whose ids
 * are five-digit FIPS codes that start with the state's two digits.
 */
const statesOf = (candidates: readonly string[]) =>
  new Set(candidates.map((id) => id.slice(0, 2))).size;

/**
 * The sentence for ambiguous county names, shown with the place that spans the most states. When
 * every ambiguous name repeats within one state (Baltimore city and county), a state column cannot
 * tell them apart, so only the codes are offered.
 */
function countyAdvice(ambiguous: MatchReport['ambiguous']): string {
  const widest = ambiguous
    .map(({ place, candidates }) => ({ place, candidates, states: statesOf(candidates) }))
    .sort((a, b) => b.states - a.states)[0] as {
    place: string;
    candidates: string[];
    states: number;
  };
  const place = cut(widest.place, QUOTED_LENGTH);
  if (widest.states > 1)
    return `Counties like “${place}” are in ${widest.states} states. Add a state column, or use 5-digit county codes (FIPS).`;
  return `“${place}” matches ${groupedCount(widest.candidates.length)} counties in one state. Use 5-digit county codes (FIPS).`;
}

/** `county-needs-state`: a two-part set matched on one column whose names repeat across states. */
export const countyNeedsState: Check = (context) => {
  const { geography, placedByRegions } = context;
  if (!geography || !placedByRegions || geography.keyParts !== 2) return undefined;
  const columns = columnsToCompare(context, geography.index);
  if (columns.length !== 1) return undefined;
  const { report } = matchRegions(context.input.rows, { columns }, geography.index);
  if (report.ambiguous.length === 0) return undefined;
  return {
    code: 'county-needs-state',
    severity: 'blocks',
    message: countyAdvice(report.ambiguous),
    columns,
    fixes: [{ kind: 'choose-columns' }],
  };
};

/** `partly-matched`: some places of the author's match are unmatched or ambiguous. */
export const partlyMatched: Check = (context) => {
  const { geography, placedByRegions, input } = context;
  if (!geography || !placedByRegions || !input.match) return undefined;
  const { report } = matchedPlaces(context, geography.index);
  const { matched, places } = placeCount(report);
  const blank = rowsWithoutPlace(report);
  const details = [];
  if (matched !== places)
    details.push(`${groupedCount(matched)} of ${counted(places, 'place')} matched.`);
  if (blank) details.push(`${counted(blank, 'row')} with no place.`);
  if (!details.length) return undefined;
  return {
    code: 'partly-matched',
    severity: 'warns',
    message: details.join(' '),
    columns: input.match.columns,
    fixes: [{ kind: 'open-match-report' }],
  };
};

/** The same drawing count for each candidate in the picker and the chosen map's data checks. */
export function projectionCount(
  report: MatchReport,
  geography: NonNullable<CheckContext['geography']>,
) {
  const excluded = projectionGaps(geography.id, geography.index, geography.projection);
  if (!excluded.size) return undefined;
  const missing = report.matched.filter(({ featureId }) => excluded.has(featureId));
  if (!missing.length) return undefined;
  const ids = new Set(missing.map(({ featureId }) => featureId));
  const names = geography.index.features.filter(({ id }) => ids.has(id)).map(({ name }) => name);
  return {
    drawn: report.matched.length - missing.length,
    message: `${andList(names)} ${names.length === 1 ? "isn't" : "aren't"} on this map.`,
  };
}

/** A place may match a boundary that cannot be drawn on the chosen map. */
export const outsideProjection: Check = (context) => {
  const { geography, placedByRegions, input } = context;
  if (!geography || !placedByRegions || !input.match) return undefined;
  const { report } = matchedPlaces(context, geography.index);
  const gap = projectionCount(report, geography);
  if (!gap) return undefined;
  const { places } = placeCount(report);
  const count = `${groupedCount(gap.drawn)} of ${counted(places, 'place')} ${places === 1 ? 'is' : 'are'} drawn.`;
  return {
    code: 'outside-projection',
    severity: 'warns',
    message: `${count} ${gap.message}`,
    columns: input.match.columns,
    fixes: [],
  };
};
