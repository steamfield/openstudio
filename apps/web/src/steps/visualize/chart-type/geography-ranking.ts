/**
 * The geography picker's logic, without React: load the bundled sets' name tables, rank the sets
 * by how many of the table's places they match on the place columns core suggests for each, and
 * decide which data checks the picker shows and whether one of them stops the choice. Sets are
 * ranked from their name tables (`loadNamesIndex`), never by loading boundaries.
 */
import type { MapDataIssue } from '@openstudio/core/geography/data-checks';
import {
  matchRegions,
  type PlaceCount,
  placeCount,
  suggestMatchColumns,
} from '@openstudio/core/geography/match';
import type {
  BundledGeographyId,
  FeatureIndex,
  GeographyMatch,
} from '@openstudio/core/geography/types';
import type { StudioProject } from '@openstudio/core/project';

/** One bundled set as the picker reads it: its name table's index and how its keys are built. */
export interface PickerSet {
  id: BundledGeographyId;
  name: string;
  keyParts: 1 | 2;
  index: FeatureIndex;
}

/** How one set did against the table. */
export interface SetFit {
  /**
   * The columns core's `suggestMatchColumns` picks for the set (a county and state pair when it
   * wins), which the picker reads places from and the map build also reads.
   */
  columns: string[];
  /** Distinct places read through `columns`, and those that name exactly one region. */
  count: PlaceCount;
}

/** Each set's fit, and the set that matches the most places. */
export interface Ranking {
  fits: Partial<Record<BundledGeographyId, SetFit>>;
  best: BundledGeographyId | undefined;
}

/** The checks the picker shows for the chosen set, and why the primary button is off, if it is. */
export interface PickerChecks {
  shown: MapDataIssue[];
  blocked: string | undefined;
}

type Rows = StudioProject['spec']['data'];

/** The checks that say the table has no place column for the chosen set, so no counts show. */
export const NO_PLACE_CODES: readonly MapDataIssue['code'][] = [
  'no-place-column',
  'places-in-headers',
];

/** The data checks the picker draws; the rest belong to Refine's Match and Color sections. */
const PICKER_CHECKS: readonly MapDataIssue['code'][] = [
  'no-place-column',
  'has-coordinates',
  'other-geography',
  'places-in-headers',
  'coordinates-text',
];

/**
 * Every bundled set with its names index, from the name tables alone. A set whose table fails to
 * load is logged and left out, so it is not ranked or offered.
 * @throws When the catalog or the names module itself cannot be imported.
 */
export async function loadPickerSets(): Promise<PickerSet[]> {
  const [{ loadNamesIndex }, { GEOGRAPHIES }] = await Promise.all([
    import('@openstudio/geography/names-index'),
    import('@openstudio/geography/catalog'),
  ]);
  const loaded = await Promise.allSettled(GEOGRAPHIES.map(({ id }) => loadNamesIndex(id)));
  return GEOGRAPHIES.flatMap(({ id, name, keyParts }, position) => {
    const result = loaded[position];
    if (result?.status === 'fulfilled') return [{ id, name, keyParts, index: result.value }];
    console.warn(`The ${name} names could not be loaded for the geography picker.`, result?.reason);
    return [];
  });
}

/**
 * How many distinct places `rows` hold under `match` and how many name exactly one region of
 * `index`, counted as Match counts them; none without columns.
 */
export function matchedPlaces(rows: Rows, match: GeographyMatch, index: FeatureIndex): PlaceCount {
  if (match.columns.length === 0) return { matched: 0, places: 0 };
  return placeCount(matchRegions(rows, match, index).report);
}

/**
 * How `set` fits the table: the place columns core suggests for it, a county and state pair
 * included.
 */
function fitOf(rows: Rows, columns: readonly string[], set: PickerSet): SetFit {
  const suggested = suggestMatchColumns(rows, columns, set.index);
  return { columns: suggested, count: matchedPlaces(rows, { columns: suggested }, set.index) };
}

/**
 * True when `a` ranks above `b`: it matches more places, or as many from a column further left in
 * `columns`.
 */
function outranks(a: SetFit, b: SetFit, columns: readonly string[]): boolean {
  if (a.count.matched !== b.count.matched) return a.count.matched > b.count.matched;
  const position = (fit: SetFit) => columns.indexOf(fit.columns[0] ?? '');
  return a.count.matched > 0 && position(a) < position(b);
}

/**
 * Each set's fit on its own place columns, and the best set: the one that ranks above every other
 * (see `outranks`), the earlier set when neither does. With no row matched anywhere there is none.
 */
export function rankSets(
  rows: Rows,
  columns: readonly string[],
  sets: readonly PickerSet[],
): Ranking {
  const fits = Object.fromEntries(sets.map((set) => [set.id, fitOf(rows, columns, set)]));
  const matching = sets.flatMap((set) => {
    const fit = fits[set.id];
    return fit && fit.count.matched > 0 ? [{ id: set.id, fit }] : [];
  });
  const top = matching.reduce<(typeof matching)[number] | undefined>(
    (best, entry) => (best && !outranks(entry.fit, best.fit, columns) ? best : entry),
    undefined,
  );
  return { fits, best: top?.id };
}

/**
 * The checks the picker shows for `chosen`, and the reason the primary button is off when one
 * blocks. `no-place-column` is left out beside `other-geography`, which names the better set and
 * then blocks only when `chosen` matches no row.
 */
export function pickerChecks(
  issues: readonly MapDataIssue[],
  chosen: PickerSet,
  matched: number | undefined,
): PickerChecks {
  const codes = new Set(issues.map(({ code }) => code));
  const shown = issues.filter(
    ({ code }) =>
      PICKER_CHECKS.includes(code) && !(code === 'no-place-column' && codes.has('other-geography')),
  );
  if (codes.has('places-in-headers')) return { shown, blocked: 'Stack the place columns first.' };
  if (codes.has('coordinates-text'))
    return { shown, blocked: 'Fix the coordinates in Data first.' };
  if (codes.has('other-geography'))
    return { shown, blocked: matched ? undefined : `No place matches ${chosen.name}.` };
  if (codes.has('no-place-column')) return { shown, blocked: 'Choose the place column first.' };
  return { shown, blocked: undefined };
}
