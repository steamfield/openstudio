/**
 * The geography picker's logic, without React: load the bundled sets' name tables, rank the sets
 * by how many of the table's places they match on the place columns core suggests for each, and
 * decide which data checks the picker shows and whether one of them stops the choice. Sets are
 * ranked from their name tables (`loadNamesIndex`), never by loading boundaries.
 */
import {
  type FieldTypes,
  type MapDataIssue,
  mapDataChecks,
} from '@openstudio/core/geography/data-checks';
import { placeHeaders, projectionCount } from '@openstudio/core/geography/data-checks/place-checks';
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

/** A match can fall outside a set's projection. */
export type PickerCount = PlaceCount & { gap?: ReturnType<typeof projectionCount> };

/** How one set did against the table. */
export interface SetFit {
  /**
   * The columns core's `suggestMatchColumns` picks for the set (a county and state pair when it
   * wins), which the picker reads places from and the map build also reads.
   */
  columns: string[];
  /** Distinct places read through `columns`, and those that name exactly one region. */
  count: PickerCount;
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
  'outside-projection',
  'county-needs-state',
  'other-geography',
  'places-in-headers',
  'coordinates-text',
  'coordinates-swapped',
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
 * `set`, counted as Match counts them; none without columns.
 */
export function matchedPlaces(rows: Rows, match: GeographyMatch, set: PickerSet): PickerCount {
  if (match.columns.length === 0) return { matched: 0, places: 0 };
  const { report } = matchRegions(rows, match, set.index);
  const gap = projectionCount(report, set);
  return { ...placeCount(report), ...(gap && { gap }) };
}

/**
 * How `set` fits the table: the place columns core suggests for it, a county and state pair
 * included.
 */
function fitOf(rows: Rows, columns: readonly string[], set: PickerSet): SetFit {
  const suggested = suggestMatchColumns(rows, columns, set.index);
  return { columns: suggested, count: matchedPlaces(rows, { columns: suggested }, set) };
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
 * The set whose places the most column headers name, when no row names a place: a table with a
 * column per state is a US states table whose places need stacking, so the picker opens on US
 * states and its places-in-headers notice, not on the first set saying nothing matches.
 */
function headerSet(
  columns: readonly string[],
  sets: readonly PickerSet[],
): BundledGeographyId | undefined {
  let best: { id: BundledGeographyId; named: number } | undefined;
  for (const set of sets) {
    const named = placeHeaders(columns, set.index).length;
    if (named > 0 && (!best || named > best.named)) best = { id: set.id, named };
  }
  return best?.id;
}

/**
 * Each set's fit on its own place columns, and the best set: the one that ranks above every other
 * (see `outranks`), the earlier set when neither does. With no row matched anywhere it is the set
 * the column headers name, if they name one; else there is none.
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
  return { fits, best: top?.id ?? headerSet(columns, sets) };
}

/** The fewest places worth a map; below this a bar chart compares them better. */
const MAP_PLACES = 5;
/** The share of a table's places a set must know. */
const MAP_SHARE = 0.8;
/** Checks that say a map would not show what the table holds. */
const UNSUITED: readonly MapDataIssue['code'][] = ['several-rows-per-place', 'duplicate-region'];

/** Whether these columns could suit a map, which decides if the name tables are worth loading. */
export function couldSuitMap(rows: Rows, fields: FieldTypes): boolean {
  const types = Object.values(fields);
  return rows.length >= MAP_PLACES && types.length > 1 && types.includes('number');
}

/**
 * Whether a choropleth suits the table: some set knows at least four in five of its places and
 * five or more of them, each place has one row, and nothing blocks the map.
 */
export function suitsMap(rows: Rows, fields: FieldTypes, sets: readonly PickerSet[]): boolean {
  if (!couldSuitMap(rows, fields)) return false;
  const { fits, best } = rankSets(rows, Object.keys(fields), sets);
  const geography = sets.find(({ id }) => id === best);
  const fit = best && fits[best];
  if (!geography || !fit) return false;
  const { matched, places } = fit.count;
  if (matched < MAP_PLACES || matched / places < MAP_SHARE) return false;
  const issues = mapDataChecks({
    rows,
    fields,
    kind: 'choropleth',
    geography,
    match: { columns: fit.columns },
    others: [],
  });
  return !issues.some(({ code, severity }) => severity === 'blocks' || UNSUITED.includes(code));
}

/**
 * The checks the picker shows for `chosen`, and the reason the primary button is off when one
 * blocks. `no-place-column` is left out beside `other-geography`, which names the better set and
 * asks for a column if the partial match falls below the automatic threshold.
 */
export function pickerChecks(
  issues: readonly MapDataIssue[],
  chosen: PickerSet,
  matched: number | undefined,
): PickerChecks {
  const codes = new Set(issues.map(({ code }) => code));
  // Places in the headers explain everything else the picker could say, so that notice leads.
  const shown = issues
    .filter(
      ({ code }) =>
        PICKER_CHECKS.includes(code) &&
        !(code === 'no-place-column' && codes.has('other-geography')),
    )
    .sort(
      (a, b) => Number(b.code === 'places-in-headers') - Number(a.code === 'places-in-headers'),
    );
  if (codes.has('places-in-headers')) return { shown, blocked: 'Stack the place columns first.' };
  if (codes.has('coordinates-text'))
    return { shown, blocked: 'Fix the coordinates in Data first.' };
  if (codes.has('coordinates-swapped')) return { shown, blocked: 'Swap the coordinates first.' };
  if (codes.has('other-geography') && !matched)
    return { shown, blocked: `No place matches ${chosen.name}.` };
  if (codes.has('no-place-column')) return { shown, blocked: 'Choose the place column first.' };
  return { shown, blocked: undefined };
}
