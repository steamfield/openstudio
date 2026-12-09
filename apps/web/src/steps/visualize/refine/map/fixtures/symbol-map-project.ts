/**
 * The projects the Symbols and Readers tests start from: 30 US cities pasted as text, with their
 * state, a census region, plausible coordinates and a generated Visits count (not a population),
 * turned into a symbol map on the US states by the real `chartType.choose`, then any further
 * steps applied as the same operations the editor runs.
 */
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { loadGeography } from '@openstudio/geography/load';

/** City, state, census region, latitude and longitude. */
const CITIES: readonly (readonly [string, string, string, number, number])[] = [
  ['New York', 'New York', 'Northeast', 40.71, -74.01],
  ['Los Angeles', 'California', 'West', 34.05, -118.24],
  ['Chicago', 'Illinois', 'Midwest', 41.88, -87.63],
  ['Houston', 'Texas', 'South', 29.76, -95.37],
  ['Phoenix', 'Arizona', 'West', 33.45, -112.07],
  ['Philadelphia', 'Pennsylvania', 'Northeast', 39.95, -75.17],
  ['San Antonio', 'Texas', 'South', 29.42, -98.49],
  ['San Diego', 'California', 'West', 32.72, -117.16],
  ['Dallas', 'Texas', 'South', 32.78, -96.8],
  ['Jacksonville', 'Florida', 'South', 30.33, -81.66],
  ['Austin', 'Texas', 'South', 30.27, -97.74],
  ['Fort Worth', 'Texas', 'South', 32.76, -97.33],
  ['San Jose', 'California', 'West', 37.34, -121.89],
  ['Columbus', 'Ohio', 'Midwest', 39.96, -83.0],
  ['Charlotte', 'North Carolina', 'South', 35.23, -80.84],
  ['Indianapolis', 'Indiana', 'Midwest', 39.77, -86.16],
  ['San Francisco', 'California', 'West', 37.77, -122.42],
  ['Seattle', 'Washington', 'West', 47.61, -122.33],
  ['Denver', 'Colorado', 'West', 39.74, -104.99],
  ['Oklahoma City', 'Oklahoma', 'South', 35.47, -97.52],
  ['Nashville', 'Tennessee', 'South', 36.16, -86.78],
  ['Baltimore', 'Maryland', 'South', 39.29, -76.61],
  ['El Paso', 'Texas', 'South', 31.76, -106.49],
  ['Las Vegas', 'Nevada', 'West', 36.17, -115.14],
  ['Boston', 'Massachusetts', 'Northeast', 42.36, -71.06],
  ['Detroit', 'Michigan', 'Midwest', 42.33, -83.05],
  ['Portland', 'Oregon', 'West', 45.52, -122.68],
  ['Louisville', 'Kentucky', 'South', 38.25, -85.76],
  ['Memphis', 'Tennessee', 'South', 35.15, -90.05],
  ['Milwaukee', 'Wisconsin', 'Midwest', 43.04, -87.91],
];

/** A generated visits count per row: falls with the row number, 920 to 48,700. */
const visits = (index: number) => Math.round(48000 / (1 + index * 0.55) + ((index * 7919) % 900));

/** How a table varies from the plain one, to put a data check in it. */
export interface CityTableOptions {
  /** Rows (0-based) whose Lat cell is left blank. */
  blankLat?: readonly number[];
  /** Rows (0-based) whose Lat cell is the text "unknown", which makes the column text. */
  textLat?: readonly number[];
  /** Rows (0-based) whose Lon is multiplied by ten, off the map. */
  offMap?: readonly number[];
  /** Rows (0-based) whose Lat and Lon trade places. */
  swapped?: readonly number[];
  /** Rows (0-based) whose State is a name no set has. */
  unknownState?: readonly number[];
  /** Leaves out the State column, so no column names a place. */
  noState?: boolean;
}

/** `City,State,Region,Lat,Lon,Visits` for the 30 cities, varied by `options`. */
export function cityTable(options: CityTableOptions = {}): string {
  const rows = CITIES.map(([city, state, region, lat, lon], index) => {
    const [latitude, longitude] = options.swapped?.includes(index) ? [lon, lat] : [lat, lon];
    const shownLat = options.blankLat?.includes(index)
      ? ''
      : options.textLat?.includes(index)
        ? 'unknown'
        : latitude;
    const shownLon = options.offMap?.includes(index) ? longitude * 10 : longitude;
    const shownState = options.unknownState?.includes(index) ? `Not ${state}` : state;
    const stateCell = options.noState ? [] : [shownState];
    return [city, ...stateCell, region, shownLat, shownLon, visits(index)].join(',');
  });
  const header = options.noState
    ? 'City,Region,Lat,Lon,Visits'
    : 'City,State,Region,Lat,Lon,Visits';
  return [header, ...rows].join('\n');
}

/** Every row's index, for a table whose every coordinate is changed. */
export const EVERY_ROW = CITIES.map((_, index) => index);

/**
 * The symbol map on the US states over `table` (pasted text) with `steps` applied in order. Its
 * undo history is empty, so the first Undo in a test is the test's.
 * @throws {Error} When the choose or a step is refused, which means the fixture is wrong.
 */
export async function symbolMapFrom(
  table: string,
  ...steps: OperationCall[]
): Promise<StudioProject> {
  const states = await loadGeography('us-states');
  const context = { now: Date.now, newId: () => crypto.randomUUID(), geography: () => states };
  let project = newChartFromText(table);
  const calls: OperationCall[] = [
    { name: 'chartType.choose', input: { type: 'symbolMap', geography: 'us-states' } },
    ...steps,
  ];
  for (const call of calls) {
    const applied = applyOperation(project, call, context);
    if (!applied.ok) throw new Error(`${call.name} was refused: ${applied.message}`);
    project = applied.project;
  }
  return project;
}

/** {@link symbolMapFrom} the plain 30-city table. */
export function symbolMapProject(...steps: OperationCall[]): Promise<StudioProject> {
  return symbolMapFrom(cityTable(), ...steps);
}
