/**
 * What in a table stops or weakens a map (RFC 08 "Data checks"): one pure list of issues, each with
 * its sentence and the fixes the interface turns into buttons. The gallery tile, the geography
 * picker, the Chart type tab and Refine's Match section all read this list, so they never disagree.
 * Places are found by `matchRegions` and `suggestMatchColumns`, never by a column's field type.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import type { FieldType } from '../document';
import { detectNumberFormat } from '../reading/numbers';
import { matchRegions, suggestMatchColumns } from './match';
import type { BundledGeographyId, FeatureIndex, GeographyMatch } from './types';

/** One code per row of the RFC's "Data checks" table. */
export type MapDataIssueCode =
  | 'too-few-columns'
  | 'no-place-column'
  | 'other-geography'
  | 'places-in-headers'
  | 'several-rows-per-place'
  | 'county-needs-state'
  | 'value-is-text'
  | 'no-value-column'
  | 'no-coordinates'
  | 'coordinates-out-of-range'
  | 'coordinates-swapped'
  | 'partly-matched'
  | 'midpoint-outside-data';

/** Every column of the table, in the table's order, with the type it is read as. */
export type FieldTypes = Readonly<Record<string, FieldType>>;

/**
 * One way to resolve an issue, which the interface turns into a button. `geography` names the set
 * a `change-geography` fix moves to; `column` names the column the fix acts on. `keep-one-value`
 * filters `column` to one value; `combine-rows` adds a summary step over `column` with `summary`
 * (Sum or Average); `use-median` sets the diverging midpoint to the measure's median.
 */
export interface MapDataFix {
  kind:
    | 'go-to-data'
    | 'choose-columns'
    | 'change-geography'
    | 'keep-one-value'
    | 'combine-rows'
    | 'swap-coordinates'
    | 'open-match-report'
    | 'use-median';
  geography?: BundledGeographyId;
  column?: string;
  summary?: 'sum' | 'mean';
}

/** One thing in the table that stops a map (`blocks`) or weakens it (`warns`). */
export interface MapDataIssue {
  code: MapDataIssueCode;
  severity: 'blocks' | 'warns';
  /** The RFC's sentence with the set, column and counts filled in. */
  message: string;
  /** The columns the issue concerns: place columns first, then the rest in table order. */
  columns: string[];
  /** The fixes, recommended first. */
  fixes: MapDataFix[];
}

/** What `mapDataChecks` reads. */
export interface MapDataCheckInput {
  rows: readonly DataRow[];
  fields: FieldTypes;
  kind: 'choropleth' | 'symbolMap';
  /** The chosen set; absent before the pick, when only the shape checks run. */
  geography?: { name: string; index: FeatureIndex; keyParts: 1 | 2 };
  match?: GeographyMatch;
  /** The other bundled sets' names, for `other-geography`. */
  others?: { id: BundledGeographyId; name: string; index: FeatureIndex }[];
  /** The map's value column once chosen, for `value-is-text` and `midpoint-outside-data`. */
  measure?: string;
  /** The diverging midpoint, for `midpoint-outside-data`; that check runs only when it is set. */
  midpoint?: number;
}

/** What every check reads, worked out once from the input. */
interface CheckContext {
  input: MapDataCheckInput;
  columns: string[];
  /** The chosen set, when there are rows to check against it. */
  geography?: NonNullable<MapDataCheckInput['geography']>;
  /** The match's columns, else the suggested one; `[]` when neither is known. */
  placeColumns: string[];
  coordinates?: { latitude: string; longitude: string };
  /** True when the place checks apply: a set is chosen and the map is not placed by coordinates. */
  placedByRegions: boolean;
}

type Check = (context: CheckContext) => MapDataIssue | undefined;

const LATITUDE_NAME = /^(lat|latitude)$/i;
const LONGITUDE_NAME = /^(lon|lng|long|longitude)$/i;
const MAX_LATITUDE = 90;
const MAX_LONGITUDE = 180;
const HEADER_PLACES_NEEDED = 3;
const LISTED_ROWS = 10;

/** True when more than half of `total` is `part`, the RFC's "most" and "more than half". */
const isMost = (part: number, total: number) => part * 2 > total;

/** The finite number a cell holds, or undefined for text, empty and anything else. */
function numberIn(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** True when a cell is text, or empty, rather than a number or another value. */
const isTextCell = (value: unknown) =>
  value === null || value === undefined || typeof value === 'string';

/** True when a cell holds something: not null, undefined or blank text. */
const isFilled = (value: unknown) =>
  typeof value === 'string' ? value.trim() !== '' : value !== null && value !== undefined;

/**
 * A cell as a comparable string. JSON rather than `String()`, which throws on an imported object
 * cell whose `toString` is not a function.
 */
const cellKey = (value: unknown) =>
  typeof value === 'string' ? value : (JSON.stringify(value) ?? 'undefined');

/** How many rows of `columns` find exactly one feature, through the matcher itself. */
function matchedRows(rows: readonly DataRow[], columns: string[], index: FeatureIndex): number {
  return matchRegions(rows, { columns }, index).keys.filter((key) => key !== null).length;
}

/** The two coordinate columns, found by name, or undefined unless both are there. */
function coordinateColumns(columns: string[]): CheckContext['coordinates'] {
  const latitude = columns.find((column) => LATITUDE_NAME.test(column.trim()));
  const longitude = columns.find((column) => LONGITUDE_NAME.test(column.trim()));
  return latitude && longitude ? { latitude, longitude } : undefined;
}

function checkContext(input: MapDataCheckInput): CheckContext {
  const columns = Object.keys(input.fields);
  const geography = input.rows.length > 0 ? input.geography : undefined;
  const placeColumns =
    input.match?.columns ??
    (geography ? suggestMatchColumns(input.rows, columns, geography.index) : []);
  const coordinates = input.kind === 'symbolMap' ? coordinateColumns(columns) : undefined;
  const placedByCoordinates = coordinates !== undefined && input.match === undefined;
  return {
    input,
    columns,
    geography,
    placeColumns,
    coordinates,
    placedByRegions: geography !== undefined && !placedByCoordinates,
  };
}

/** `columns` with the place columns first and the rest in table order. */
function placeFirst(context: CheckContext, columns: string[]): string[] {
  const rest = context.columns.filter(
    (column) => columns.includes(column) && !context.placeColumns.includes(column),
  );
  return [...context.placeColumns.filter((column) => columns.includes(column)), ...rest];
}

const tooFewColumns: Check = ({ columns }) =>
  columns.length >= 2
    ? undefined
    : {
        code: 'too-few-columns',
        severity: 'blocks',
        message: 'A map needs a column of places and a column of values.',
        columns: [],
        fixes: [{ kind: 'go-to-data' }],
      };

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

const noPlaceColumn: Check = (context) => {
  const { geography, placeColumns, placedByRegions, input } = context;
  if (!geography || !placedByRegions || placeColumns.length > 0) return undefined;
  const closest = closestColumn(context, geography.index);
  if (!closest) return undefined;
  return {
    code: 'no-place-column',
    severity: 'blocks',
    message: `No column matches ${geography.name}. The closest is ${closest.column}, with ${closest.matched} of ${input.rows.length} places.`,
    columns: [closest.column],
    fixes: [{ kind: 'choose-columns' }, { kind: 'change-geography' }],
  };
};

/** The place columns, or the closest column when none was found. */
function columnsToCompare(context: CheckContext, index: FeatureIndex): string[] {
  if (context.placeColumns.length > 0) return context.placeColumns;
  const closest = closestColumn(context, index);
  return closest ? [closest.column] : [];
}

const otherGeography: Check = (context) => {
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

const placesInHeaders: Check = ({ geography, columns }) => {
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

/** The matcher's keys and report for the input's own match, or for the place columns found. */
function matchedPlaces({ input, placeColumns }: CheckContext, index: FeatureIndex) {
  return matchRegions(input.rows, { ...input.match, columns: placeColumns }, index);
}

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

const severalRowsPerPlace: Check = (context) => {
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

const countyNeedsState: Check = (context) => {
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

/** True when a cell reads as a number in some written form, such as "4.2%" or "1,204". */
function readsAsNumber(value: unknown): boolean {
  if (numberIn(value) !== undefined) return true;
  return typeof value === 'string' && detectNumberFormat([value.trim()]) !== null;
}

const valueIsText: Check = ({ geography, input }) => {
  const { measure } = input;
  if (!geography || measure === undefined || input.fields[measure] !== 'text') return undefined;
  const cells = input.rows.map((row) => row[measure]).filter(isFilled);
  if (!isMost(cells.filter(readsAsNumber).length, cells.length)) return undefined;
  return {
    code: 'value-is-text',
    severity: 'blocks',
    message: `${measure} is read as text. Read it as a number to color by it.`,
    columns: [measure],
    fixes: [{ kind: 'go-to-data', column: measure }],
  };
};

const noValueColumn: Check = ({ input, columns, placeColumns }) => {
  if (input.kind !== 'choropleth' || columns.length < 2) return undefined;
  const valueColumns = columns.filter(
    (column) => input.fields[column] !== 'date' && !placeColumns.includes(column),
  );
  // Before the place column is known, one number or text column is the places themselves.
  const needed = placeColumns.length > 0 ? 1 : 2;
  if (valueColumns.length >= needed) return undefined;
  return {
    code: 'no-value-column',
    severity: 'blocks',
    message: 'Add a column of values to color the map by.',
    columns: [],
    fixes: [{ kind: 'go-to-data' }],
  };
};

const noCoordinates: Check = ({ input, coordinates, placeColumns }) => {
  if (input.kind !== 'symbolMap' || coordinates || placeColumns.length > 0) return undefined;
  return {
    code: 'no-coordinates',
    severity: 'blocks',
    message: 'A symbol map needs latitude and longitude columns, or a column of places.',
    columns: [],
    fixes: [{ kind: 'choose-columns' }],
  };
};

/** Each row's latitude and longitude when both are numbers, with its 1-based row number. */
function coordinatePairs({ input, coordinates }: CheckContext) {
  if (!coordinates) return [];
  return input.rows.flatMap((row, position) => {
    const latitude = numberIn(row[coordinates.latitude]);
    const longitude = numberIn(row[coordinates.longitude]);
    if (latitude === undefined || longitude === undefined) return [];
    return [{ row: position + 1, latitude, longitude }];
  });
}

/** The listed row numbers, the first few and a count of the rest. */
function rowList(rows: number[]): string {
  const listed = rows.slice(0, LISTED_ROWS).join(', ');
  const rest = rows.length - LISTED_ROWS;
  return rest > 0 ? `${listed} and ${rest} more` : listed;
}

const coordinatesOutOfRange: Check = (context) => {
  const { geography, placedByRegions, coordinates } = context;
  if (!geography || placedByRegions || !coordinates) return undefined;
  const offMap = coordinatePairs(context)
    .filter(
      ({ latitude, longitude }) =>
        Math.abs(latitude) > MAX_LATITUDE || Math.abs(longitude) > MAX_LONGITUDE,
    )
    .map(({ row }) => row);
  if (offMap.length === 0) return undefined;
  const [count, noun] =
    offMap.length === 1 ? ['1 row has', 'row'] : [`${offMap.length} rows have`, 'rows'];
  return {
    code: 'coordinates-out-of-range',
    severity: 'warns',
    message: `${count} coordinates off the map: ${noun} ${rowList(offMap)}.`,
    columns: [coordinates.latitude, coordinates.longitude],
    fixes: [{ kind: 'go-to-data' }],
  };
};

const coordinatesSwapped: Check = (context) => {
  const { geography, placedByRegions, coordinates } = context;
  if (!geography || placedByRegions || !coordinates) return undefined;
  const pairs = coordinatePairs(context);
  const swapped = pairs.filter(
    ({ latitude, longitude }) =>
      Math.abs(latitude) > MAX_LATITUDE && Math.abs(longitude) <= MAX_LATITUDE,
  );
  if (!isMost(swapped.length, pairs.length)) return undefined;
  return {
    code: 'coordinates-swapped',
    severity: 'blocks',
    message: 'Latitude and longitude look swapped.',
    columns: [coordinates.latitude, coordinates.longitude],
    fixes: [{ kind: 'swap-coordinates' }],
  };
};

const partlyMatched: Check = (context) => {
  const { geography, placedByRegions, input } = context;
  if (!geography || !placedByRegions || !input.match) return undefined;
  const { report } = matchedPlaces(context, geography.index);
  const missed = report.unmatched.length + report.ambiguous.length;
  if (missed === 0) return undefined;
  return {
    code: 'partly-matched',
    severity: 'warns',
    message: `${report.matched.length} of ${report.matched.length + missed} places matched.`,
    columns: input.match.columns,
    fixes: [{ kind: 'open-match-report' }],
  };
};

const midpointOutsideData: Check = ({ geography, input }) => {
  const { measure, midpoint } = input;
  if (!geography || measure === undefined || midpoint === undefined) return undefined;
  const values = input.rows.flatMap((row) => numberIn(row[measure]) ?? []);
  if (values.length === 0) return undefined;
  const side =
    midpoint > Math.max(...values) ? 'above' : midpoint < Math.min(...values) ? 'below' : undefined;
  if (side === undefined) return undefined;
  return {
    code: 'midpoint-outside-data',
    severity: 'warns',
    message: `${midpoint.toFixed(1)} is ${side} every value.`,
    columns: [measure],
    fixes: [{ kind: 'use-median', column: measure }],
  };
};

/** The checks in the RFC table's order, which is the order issues come back in. */
const CHECKS: readonly Check[] = [
  tooFewColumns,
  noPlaceColumn,
  otherGeography,
  placesInHeaders,
  severalRowsPerPlace,
  countyNeedsState,
  valueIsText,
  noValueColumn,
  noCoordinates,
  coordinatesOutOfRange,
  coordinatesSwapped,
  partlyMatched,
  midpointOutsideData,
];

/**
 * Issues that say the same thing as a sharper one, keyed by the issue dropped and naming the one
 * that drops it: places in the headers explain why no column holds places, and swapped coordinates
 * explain why they fall off the map.
 */
const SUPPRESSED_BY: Partial<Record<MapDataIssueCode, MapDataIssueCode>> = {
  'no-place-column': 'places-in-headers',
  'coordinates-out-of-range': 'coordinates-swapped',
};

/**
 * Every issue the table has for a map of `kind`, in the order the table shows them; `[]` when there
 * are none. Never throws: a match naming a missing column or rows with every place empty are
 * reported as issues.
 */
export function mapDataChecks(input: MapDataCheckInput): MapDataIssue[] {
  const context = checkContext(input);
  const issues = CHECKS.flatMap((check) => check(context) ?? []);
  const codes = new Set(issues.map(({ code }) => code));
  return issues.filter(({ code }) => {
    const sharper = SUPPRESSED_BY[code];
    return sharper === undefined || !codes.has(sharper);
  });
}
