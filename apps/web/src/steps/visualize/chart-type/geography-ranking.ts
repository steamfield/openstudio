/**
 * The geography picker's logic, without React: load the bundled sets' name tables, rank the sets
 * by how many of the table's rows they match, and decide which data checks the picker shows and
 * whether one of them stops the choice. Sets are ranked from their name tables
 * (`loadNamesIndex`), never by loading boundaries.
 */
import type { MapDataIssue } from '@openstudio/core/geography/data-checks';
import { matchRegions } from '@openstudio/core/geography/match';
import type { BundledGeographyId, FeatureIndex } from '@openstudio/core/geography/types';
import type { StudioProject } from '@openstudio/core/project';

/** One bundled set as the picker reads it: its name table's index and how its keys are built. */
export interface PickerSet {
  id: BundledGeographyId;
  name: string;
  keyParts: 1 | 2;
  index: FeatureIndex;
}

/** How each set did against the table: the place column read and each set's matched rows. */
export interface Ranking {
  placeColumn: string | undefined;
  matched: Partial<Record<BundledGeographyId, number>>;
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
  'other-geography',
  'places-in-headers',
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

/** How many of `rows` name exactly one region of `index` through `column`. */
function matchedRows(rows: Rows, column: string, index: FeatureIndex): number {
  return matchRegions(rows, { columns: [column] }, index).keys.filter((key) => key !== null).length;
}

/**
 * Ranks the sets by the column and set pair that matches the most rows; that column is the place
 * column every count reads. With no row matched anywhere there is no place column and no best set.
 * A tie goes to the earlier column, then the earlier set.
 */
export function rankSets(
  rows: Rows,
  columns: readonly string[],
  sets: readonly PickerSet[],
): Ranking {
  let top = { column: undefined as string | undefined, matched: 0 };
  for (const column of columns)
    for (const set of sets) {
      const matched = matchedRows(rows, column, set.index);
      if (matched > top.matched) top = { column, matched };
    }
  const { column } = top;
  if (column === undefined) return { placeColumn: undefined, matched: {}, best: undefined };
  const matched = Object.fromEntries(
    sets.map((set) => [set.id, matchedRows(rows, column, set.index)]),
  );
  const best = sets.reduce((a, b) => ((matched[b.id] ?? 0) > (matched[a.id] ?? 0) ? b : a));
  return { placeColumn: column, matched, best: best.id };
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
  if (codes.has('other-geography'))
    return { shown, blocked: matched ? undefined : `No place matches ${chosen.name}.` };
  if (codes.has('no-place-column')) return { shown, blocked: 'Choose the place column first.' };
  return { shown, blocked: undefined };
}
