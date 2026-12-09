/**
 * The data checks for a symbol map placed by latitude and longitude: no coordinates, coordinates
 * off the map, and latitude and longitude swapped. Also finds the coordinate columns by name.
 */
import type { Check, CheckContext } from '../data-checks';
import { counted } from '../wording';
import { isMost, numberIn } from './value-checks';

const LATITUDE_NAME = /^(lat|latitude)$/i;
const LONGITUDE_NAME = /^(lon|lng|long|longitude)$/i;
const MAX_LATITUDE = 90;
const MAX_LONGITUDE = 180;
/** Five row numbers keep the sentence under its length ceiling even at 20,000 rows. */
const LISTED_ROWS = 5;

/** The two coordinate columns, found by name, or undefined unless both are there. */
export function coordinateColumns(columns: string[]): CheckContext['coordinates'] {
  const latitude = columns.find((column) => LATITUDE_NAME.test(column.trim()));
  const longitude = columns.find((column) => LONGITUDE_NAME.test(column.trim()));
  return latitude && longitude ? { latitude, longitude } : undefined;
}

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

/** Why a table makes no symbol map; `symbolMapBehavior.fits` and `no-coordinates` both say it. */
export const NO_COORDINATES =
  'A symbol map needs columns named Latitude and Longitude (or Lat and Lon), or a column of places.';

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

/** `coordinates-out-of-range`: some rows have a latitude past 90 or a longitude past 180. */
export const coordinatesOutOfRange: Check = (context) => {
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
  const swapped = pairs.filter(
    ({ latitude, longitude }) =>
      Math.abs(latitude) > MAX_LATITUDE && Math.abs(longitude) <= MAX_LATITUDE,
  );
  if (!isMost(swapped.length, pairs.length)) return undefined;
  const { latitude, longitude } = coordinates;
  const past = `${swapped.length} of ${counted(pairs.length, 'row')} ${swapped.length === 1 ? 'has' : 'have'}`;
  return {
    code: 'coordinates-swapped',
    severity: 'blocks',
    message: `${latitude} and ${longitude} look swapped: ${past} a ${latitude} beyond ±90. Swap the two columns.`,
    columns: [coordinates.latitude, coordinates.longitude],
    fixes: [{ kind: 'swap-coordinates' }],
  };
};
