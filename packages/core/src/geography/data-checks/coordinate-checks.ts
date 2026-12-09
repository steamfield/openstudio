/**
 * The data checks for a symbol map placed by latitude and longitude: no coordinate columns, rows
 * with a blank coordinate, coordinates off the map, and latitude and longitude swapped. The checks
 * read the columns the map places its symbols by; before there is a map they are guessed by name.
 * Also which rows a symbol map can draw, so the map and the checks agree.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import type { Check, CheckContext } from '../data-checks';
import { counted, groupedCount } from '../wording';
import { isMost, numberIn } from './value-checks';

const LATITUDE_NAME = /^(lat|latitude)$/i;
const LONGITUDE_NAME = /^(lon|lng|long|longitude)$/i;
const MAX_LATITUDE = 90;
const MAX_LONGITUDE = 180;
/** Five row numbers keep the sentence under its length ceiling even at 20,000 rows. */
const LISTED_ROWS = 5;

/** The latitude and longitude columns a symbol map is placed by. */
type CoordinatePair = NonNullable<CheckContext['coordinates']>;

/** The two coordinate columns, found by name, or undefined unless both are there. */
export function coordinateColumns(columns: string[]): CheckContext['coordinates'] {
  return coordinateGuess(columns).pair;
}

/**
 * The coordinate columns found by name, and whether the names leave it open: more than one column
 * is named like a latitude or like a longitude ("Lat" and "Latitude"), so the first pair is a guess
 * the author should confirm.
 */
export function coordinateGuess(columns: readonly string[]): {
  pair: CoordinatePair | undefined;
  ambiguous: boolean;
} {
  const latitudes = columns.filter((column) => LATITUDE_NAME.test(column.trim()));
  const longitudes = columns.filter((column) => LONGITUDE_NAME.test(column.trim()));
  const [latitude] = latitudes;
  const [longitude] = longitudes;
  return {
    pair: latitude && longitude ? { latitude, longitude } : undefined,
    ambiguous: latitudes.length > 1 || longitudes.length > 1,
  };
}

/** Each row's latitude and longitude when both are numbers, with its 1-based row number. */
function pairsOf(rows: readonly DataRow[], coordinates: CoordinatePair) {
  return rows.flatMap((row, position) => {
    const latitude = numberIn(row[coordinates.latitude]);
    const longitude = numberIn(row[coordinates.longitude]);
    if (latitude === undefined || longitude === undefined) return [];
    return [{ row: position + 1, latitude, longitude }];
  });
}

function coordinatePairs({ input, coordinates }: CheckContext) {
  return coordinates ? pairsOf(input.rows, coordinates) : [];
}

type Pair = ReturnType<typeof pairsOf>[number];

const onTheMap = ({ latitude, longitude }: Pair) =>
  Math.abs(latitude) <= MAX_LATITUDE && Math.abs(longitude) <= MAX_LONGITUDE;

/** The pairs whose latitude is past ±90 while the longitude would fit as one. */
const swappedPairs = (pairs: readonly Pair[]) =>
  pairs.filter(
    ({ latitude, longitude }) =>
      Math.abs(latitude) > MAX_LATITUDE && Math.abs(longitude) <= MAX_LATITUDE,
  );

/**
 * The rows a symbol map placed by `coordinates` draws: those with both coordinates on the map.
 * None while the two columns look swapped, as a choropleth whose places match nothing colors no
 * region: the symbols that did fall on the map would stand in the wrong places.
 */
export function placedRows(rows: readonly DataRow[], coordinates: CoordinatePair): DataRow[] {
  const pairs = pairsOf(rows, coordinates);
  if (isMost(swappedPairs(pairs).length, pairs.length)) return [];
  const placed = new Set(pairs.filter(onTheMap).map(({ row }) => row));
  return rows.filter((_, position) => placed.has(position + 1));
}

/** The listed row numbers, the first few and a count of the rest: "3", "3 and 7", "1, 2 and 9 more". */
function rowList(rows: number[]): string {
  const rest = rows.length - LISTED_ROWS;
  if (rest > 0) return `${rows.slice(0, LISTED_ROWS).join(', ')} and ${groupedCount(rest)} more`;
  const last = rows.at(-1);
  return rows.length > 1 ? `${rows.slice(0, -1).join(', ')} and ${last}` : String(last);
}

/** "1 row has" or "N rows have", with the noun for the row list after it. */
function rowsHave(rows: readonly number[]): [count: string, noun: string] {
  return rows.length === 1
    ? ['1 row has', 'row']
    : [`${groupedCount(rows.length)} rows have`, 'rows'];
}

/** Why a table makes no symbol map; `symbolMapBehavior.fits` and `no-coordinates` both say it. */
export const NO_COORDINATES =
  'A symbol map needs two number columns to read as latitude and longitude, or a column of places.';

/** `no-coordinates`: a symbol map with neither coordinate columns nor a place column. */
export const noCoordinates: Check = ({ input, coordinates, placeColumns }) => {
  if (input.kind !== 'symbolMap' || coordinates || placeColumns.length > 0) return undefined;
  return {
    code: 'no-coordinates',
    severity: 'blocks',
    message: NO_COORDINATES,
    columns: [],
    fixes: [{ kind: 'choose-columns' }],
  };
};

/**
 * The coordinate columns a set of rows leaves blank, as the sentence names them: the latitude, the
 * longitude, or both joined by "or" when some rows miss one and some the other.
 */
function blankColumns(
  { latitude, longitude }: { latitude: string; longitude: string },
  rows: readonly DataRow[],
): string {
  const noLatitude = rows.some((row) => numberIn(row[latitude]) === undefined);
  const noLongitude = rows.some((row) => numberIn(row[longitude]) === undefined);
  if (noLatitude && noLongitude) return `${latitude} or ${longitude}`;
  return noLatitude ? latitude : longitude;
}

/**
 * `coordinates-missing`: rows without a number in both coordinate columns, which OpenChart cannot
 * place and leaves off the map. It warns with the rows named, and blocks when no row is left.
 */
export const coordinatesMissing: Check = (context) => {
  const { input, geography, placedByRegions, coordinates } = context;
  if (!geography || placedByRegions || !coordinates) return undefined;
  const placed = new Set(coordinatePairs(context).map(({ row }) => row));
  const blank = input.rows.filter((_, position) => !placed.has(position + 1));
  if (blank.length === 0) return undefined;
  const columns = [coordinates.latitude, coordinates.longitude];
  const missing = blankColumns(coordinates, blank);
  if (placed.size === 0) {
    return {
      code: 'coordinates-missing',
      severity: 'blocks',
      message: `No row has a number in both ${coordinates.latitude} and ${coordinates.longitude}, so no symbol is drawn. Fill them in, or choose the columns to place symbols by.`,
      columns,
      fixes: [{ kind: 'go-to-data' }, { kind: 'choose-columns' }],
    };
  }
  const rows = input.rows.flatMap((_, position) =>
    placed.has(position + 1) ? [] : [position + 1],
  );
  const [count, noun] = rowsHave(rows);
  return {
    code: 'coordinates-missing',
    severity: 'warns',
    message: `${count} no ${missing} and ${rows.length === 1 ? 'is' : 'are'} not drawn: ${noun} ${rowList(rows)}.`,
    columns,
    fixes: [{ kind: 'go-to-data' }],
  };
};

/** `coordinates-out-of-range`: some rows have a latitude past 90 or a longitude past 180. */
export const coordinatesOutOfRange: Check = (context) => {
  const { geography, placedByRegions, coordinates } = context;
  if (!geography || placedByRegions || !coordinates) return undefined;
  const offMap = coordinatePairs(context)
    .filter((pair) => !onTheMap(pair))
    .map(({ row }) => row);
  if (offMap.length === 0) return undefined;
  const [count, noun] = rowsHave(offMap);
  const { latitude, longitude } = coordinates;
  return {
    code: 'coordinates-out-of-range',
    severity: 'warns',
    message: `${count} coordinates off the map: ${noun} ${rowList(offMap)}. ${latitude} must be within ±90 and ${longitude} within ±180.`,
    columns: [coordinates.latitude, coordinates.longitude],
    fixes: [{ kind: 'go-to-data' }],
  };
};

/** `coordinates-swapped`: in most rows the latitude is out of range and the longitude would fit. */
export const coordinatesSwapped: Check = (context) => {
  const { geography, placedByRegions, coordinates } = context;
  if (!geography || placedByRegions || !coordinates) return undefined;
  const pairs = coordinatePairs(context);
  const swapped = swappedPairs(pairs);
  if (!isMost(swapped.length, pairs.length)) return undefined;
  const { latitude, longitude } = coordinates;
  const past = `${groupedCount(swapped.length)} of ${counted(pairs.length, 'row')} ${swapped.length === 1 ? 'has' : 'have'}`;
  return {
    code: 'coordinates-swapped',
    severity: 'blocks',
    message: `${latitude} and ${longitude} look swapped: ${past} a ${latitude} beyond ±90. Swap them to place the symbols.`,
    columns: [coordinates.latitude, coordinates.longitude],
    fixes: [{ kind: 'swap-coordinates' }],
  };
};
