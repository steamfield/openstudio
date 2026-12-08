/**
 * The data checks about a map's places: no place column, a better set, places in the headers,
 * several rows per place, counties without a state, and places that did not match. Places are found
 * through `matchRegions`, never by a column's field type.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import type { Check, CheckContext, MapDataIssue } from '../data-checks';
import { matchRegions } from '../match';
import type { FeatureIndex } from '../types';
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

/** A count of places with the noun agreeing: "1 place", "6 places". */
const placeCount = (total: number) => `${total} ${total === 1 ? 'place' : 'places'}`;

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

/** `no-place-column`: no column matches more than half its rows; names the closest one. */
export const noPlaceColumn: Check = (context) => {
  const { geography, placeColumns, placedByRegions, input } = context;
  if (!geography || !placedByRegions || placeColumns.length > 0) return undefined;
  const closest = closestColumn(context, geography.index);
  if (!closest) return undefined;
  return {
    code: 'no-place-column',
    severity: 'blocks',
    message: `No column matches ${geography.name}. The closest is ${closest.column}, with ${closest.matched} of ${placeCount(input.rows.length)}.`,
    columns: [closest.column],
    fixes: [{ kind: 'choose-columns' }, { kind: 'change-geography' }],
  };
};

/** `other-geography`: another set matches the place column at least twice as well. */
export const otherGeography: Check = (context) => {
  const { geography, placedByRegions, input } = context;
  if (!geography || !placedByRegions) return undefined;
  const columns = columnsToCompare(context, geography.index);
  if (columns.length === 0) return undefined;
  const chosen = matchedRows(input.rows, columns, geography.index);
  const better = (input.others ?? [])
    .map((other) => ({ other, matched: matchedRows(input.rows, columns, other.index) }))
    .filter(({ matched }) => matched > chosen && matched >= chosen * 2)
    .sort((a, b) => b.matched - a.matched)[0];
  if (!better) return undefined;
  return {
    code: 'other-geography',
    severity: 'warns',
    message: `${columns.join(', ')} looks like ${better.other.name}, not ${geography.name}.`,
    columns,
    fixes: [{ kind: 'change-geography', geography: better.other.id }],
  };
};

/** `places-in-headers`: three or more column names are places in the chosen set. */
export const placesInHeaders: Check = ({ geography, columns }) => {
  if (!geography) return undefined;
  const placeHeaders = columns.filter((column) => geography.index.lookup(column).length > 0);
  if (placeHeaders.length < HEADER_PLACES_NEEDED) return undefined;
  return {
    code: 'places-in-headers',
    severity: 'blocks',
    message: 'Your places are in the column headers. A map needs one row for each place.',
    columns: placeHeaders,
    fixes: [{ kind: 'go-to-data' }],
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
function combineAdvice(column: string | undefined): Pick<MapDataIssue, 'message' | 'fixes'> {
  if (column === undefined)
    return {
      message: 'Each place has several rows. Combine them into one row each.',
      fixes: [
        { kind: 'combine-rows', summary: 'sum' },
        { kind: 'combine-rows', summary: 'mean' },
      ],
    };
  return {
    message: `Each place has several rows, one for each ${column}. Keep one ${column.toLowerCase()} or combine them.`,
    fixes: [
      { kind: 'keep-one-value', column },
      { kind: 'combine-rows', column, summary: 'sum' },
      { kind: 'combine-rows', column, summary: 'mean' },
    ],
  };
}

/** `several-rows-per-place`: more than half the matched regions have more than one row. */
export const severalRowsPerPlace: Check = (context) => {
  const { geography, placedByRegions, placeColumns } = context;
  if (!geography || !placedByRegions || placeColumns.length === 0) return undefined;
  const { keys, report } = matchedPlaces(context, geography.index);
  const regions = new Set(keys.filter((key) => key !== null));
  const repeated = new Set(report.duplicates.map(({ featureId }) => featureId));
  if (!isMost(repeated.size, regions.size)) return undefined;
  const column = varyingColumn(context, keys, repeated);
  return {
    code: 'several-rows-per-place',
    severity: 'warns',
    columns: placeFirst(context, [...placeColumns, ...(column === undefined ? [] : [column])]),
    ...combineAdvice(column),
  };
};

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
    message: 'County names repeat across states. Add a state column or use FIPS codes.',
    columns,
    fixes: [{ kind: 'choose-columns' }],
  };
};

/** `partly-matched`: some places of the author's match are unmatched or ambiguous. */
export const partlyMatched: Check = (context) => {
  const { geography, placedByRegions, input } = context;
  if (!geography || !placedByRegions || !input.match) return undefined;
  const { report } = matchedPlaces(context, geography.index);
  const missed = report.unmatched.length + report.ambiguous.length;
  if (missed === 0) return undefined;
  return {
    code: 'partly-matched',
    severity: 'warns',
    message: `${report.matched.length} of ${placeCount(report.matched.length + missed)} matched.`,
    columns: input.match.columns,
    fixes: [{ kind: 'open-match-report' }],
  };
};
