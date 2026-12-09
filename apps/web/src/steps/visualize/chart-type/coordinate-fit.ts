/**
 * How a table placed by latitude and longitude fits each bundled set, for the geography picker of
 * a symbol map: how many rows fall inside the set's extent, and which set to preselect (the one
 * holding the most rows, the smaller one on a tie). The extents are boxes around each set's land,
 * not its outlines, so the picker can count without loading any boundaries. Pure.
 */
import type { Coordinates } from '@openstudio/core/chart-types/symbol-map';
import type { FieldTypes } from '@openstudio/core/geography/data-checks';
import { coordinateGuess } from '@openstudio/core/geography/data-checks/coordinate-checks';
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import type { StudioProject } from '@openstudio/core/project';

/** A box in degrees: west, south, east, north. */
type Box = readonly [west: number, south: number, east: number, north: number];

/** The 50 states, DC and Puerto Rico: the lower 48, Alaska on both sides of 180°, Hawaii, Puerto Rico. */
const UNITED_STATES: readonly Box[] = [
  [-125, 24.4, -66.9, 49.4],
  [-180, 51, -129.9, 71.5],
  [172, 51, 180, 53],
  [-160.3, 18.9, -154.8, 22.3],
  [-67.3, 17.9, -65.2, 18.6],
];

/** The boxes each set's regions lie in, as the sets are drawn (Europe as `europe.ts` clips it). */
const EXTENTS: Record<BundledGeographyId, readonly Box[]> = {
  'world-countries': [[-180, -90, 180, 90]],
  'us-states': UNITED_STATES,
  'us-counties': UNITED_STATES,
  'europe-countries': [[-25, 34, 45, 72]],
};

type Rows = StudioProject['spec']['data'];

/**
 * How the table's coordinates fit the sets: rows inside each, the set to preselect, and how many
 * rows have no number in one of the two columns, which are inside no set.
 */
export interface CoordinateFit {
  coordinates: Coordinates;
  inside: Partial<Record<BundledGeographyId, number>>;
  best: BundledGeographyId | undefined;
  missing: number;
}

/**
 * A cell as a finite number, or undefined for a blank (empty, null, spaces), a boolean or text that
 * is no number. `Number(null)` and `Number(' ')` are 0, a real place, so blanks are ruled out first.
 */
function numberOf(value: unknown): number | undefined {
  if (value === null || value === undefined || typeof value === 'boolean') return undefined;
  if (typeof value === 'string' && value.trim() === '') return undefined;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : undefined;
}

/** The area of a box in square degrees, which only orders sets by size. */
function area([west, south, east, north]: Box): number {
  return (east - west) * (north - south);
}

/** True when the point lies in one of `boxes`. */
function inside(boxes: readonly Box[], latitude: number, longitude: number): boolean {
  return boxes.some(
    ([west, south, east, north]) =>
      longitude >= west && longitude <= east && latitude >= south && latitude <= north,
  );
}

/**
 * The coordinate columns a symbol map would be placed by: the ones named for them, as the build
 * places by, even when a stray cell made one text (the `coordinates-text` check then blocks).
 */
export function tableCoordinates(fields: FieldTypes): Coordinates | undefined {
  return coordinateGuess(Object.keys(fields)).pair;
}

/**
 * Whether the picker asks which columns hold the coordinates, and what it offers: it asks when the
 * table has two number columns or more and their names give no latitude and longitude, or give
 * two of either ("Lat" and "Latitude"). A pair named plainly among all the columns asks nothing,
 * even when a stray cell made one of them text. `guess` is the pair the names give, if any, which the
 * selects start from when the names are ambiguous.
 */
export function coordinateQuestion(fields: FieldTypes): {
  ask: boolean;
  columns: string[];
  guess: Coordinates | undefined;
} {
  const columns = Object.entries(fields)
    .filter(([, type]) => type === 'number')
    .map(([field]) => field);
  // A pair named in any column, number or text, is the one the build places by: no question.
  const named = coordinateGuess(Object.keys(fields));
  if (named.pair && !named.ambiguous) return { ask: false, columns, guess: named.pair };
  const { pair, ambiguous } = coordinateGuess(columns);
  return { ask: columns.length >= 2 && (!pair || ambiguous), columns, guess: pair };
}

/** How `rows` placed by `coordinates` fit each of `ids`, in the order given. */
export function coordinateFit(
  rows: Rows,
  coordinates: Coordinates,
  ids: readonly BundledGeographyId[],
): CoordinateFit {
  const points = rows.flatMap((row) => {
    const latitude = numberOf(row[coordinates.latitude]);
    const longitude = numberOf(row[coordinates.longitude]);
    return latitude === undefined || longitude === undefined ? [] : [{ latitude, longitude }];
  });
  const counted = ids.map((id) => ({
    id,
    rows: points.filter(({ latitude, longitude }) => inside(EXTENTS[id], latitude, longitude))
      .length,
    size: EXTENTS[id].reduce((total, box) => total + area(box), 0),
  }));
  const best = counted.reduce<(typeof counted)[number] | undefined>((top, entry) => {
    if (entry.rows === 0) return top;
    if (!top || entry.rows > top.rows || (entry.rows === top.rows && entry.size < top.size))
      return entry;
    return top;
  }, undefined);
  return {
    coordinates,
    inside: Object.fromEntries(counted.map(({ id, rows: count }) => [id, count])),
    best: best?.id,
    missing: rows.length - points.length,
  };
}
