/**
 * The geography picker's logic, without React: load the bundled sets' name tables, rank the sets
 * by how many of the table's rows they match on the place columns core suggests for each, and
 * decide which data checks the picker shows and whether one of them stops the choice. Sets are
 * ranked from their name tables (`loadNamesIndex`), never by loading boundaries.
 */
import type { MapDataIssue } from '@openstudio/core/geography/data-checks';
import { matchRegions, suggestMatchColumns } from '@openstudio/core/geography/match';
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
  /** The columns core's `suggestMatchColumns` picks for the set, which the map build also reads. */
  suggested: string[];
  /** The columns the picker reads places from: `suggested`, or a county and state pair. */
  columns: string[];
  /** Rows that name exactly one region through `columns`. */
  matched: number;
}

/** Each set's fit, and the set that matches the most rows. */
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

/** How many of `rows` name exactly one region of `index` under `match`; none without columns. */
export function matchedRows(rows: Rows, match: GeographyMatch, index: FeatureIndex): number {
  if (match.columns.length === 0) return 0;
  return matchRegions(rows, match, index).keys.filter((key) => key !== null).length;
}

/** A cell as a place to look up: text or a number, else undefined. */
function placeText(cell: unknown): string | undefined {
  if (typeof cell === 'number') return String(cell);
  return typeof cell === 'string' && cell.trim() !== '' ? cell : undefined;
}

/**
 * The county and state columns that together name exactly one county on the most rows, when that
 * is more than half of them; undefined otherwise. `suggestMatchColumns` reads one column at a
 * time, so it never finds a county column whose names repeat across states.
 */
function countyStatePair(
  rows: Rows,
  columns: readonly string[],
  index: FeatureIndex,
): { columns: string[]; matched: number } | undefined {
  let top: { columns: string[]; matched: number } | undefined;
  for (const county of columns)
    for (const state of columns) {
      if (county === state) continue;
      const matched = rows.filter((row) => {
        const place = placeText(row[county]);
        const parent = placeText(row[state]);
        return (
          place !== undefined && parent !== undefined && index.lookup(place, parent).length === 1
        );
      }).length;
      if (matched * 2 > rows.length && matched > (top?.matched ?? 0))
        top = { columns: [county, state], matched };
    }
  return top;
}

/**
 * How `set` fits the table: core's suggested columns, and for a two-part set a county and state
 * pair when it matches more rows than they do (a FIPS column alone stays a match for counties).
 */
function fitOf(rows: Rows, columns: readonly string[], set: PickerSet): SetFit {
  const suggested = suggestMatchColumns(rows, columns, set.index);
  const matched = matchedRows(rows, { columns: suggested }, set.index);
  const pair = set.keyParts === 2 ? countyStatePair(rows, columns, set.index) : undefined;
  if (pair && pair.matched > matched)
    return { suggested, columns: pair.columns, matched: matchedRows(rows, pair, set.index) };
  return { suggested, columns: suggested, matched };
}

/**
 * True when `a` names places inside `b`'s: `a` matches a county and state pair on more than half
 * the rows and `b` reads that state column alone, so the table is about counties, not states.
 */
function nestsIn(a: SetFit, b: SetFit, rows: number): boolean {
  const [, parent] = a.columns;
  return (
    parent !== undefined &&
    a.matched * 2 > rows &&
    b.columns.length === 1 &&
    b.columns[0] === parent
  );
}

/**
 * True when `a` ranks above `b`: it names places inside `b`'s, or matches more rows, or as many
 * from a column further left in `columns`.
 */
function outranks(a: SetFit, b: SetFit, columns: readonly string[], rows: number): boolean {
  if (nestsIn(a, b, rows)) return true;
  if (nestsIn(b, a, rows)) return false;
  if (a.matched !== b.matched) return a.matched > b.matched;
  const position = (fit: SetFit) => columns.indexOf(fit.columns[0] ?? '');
  return a.matched > 0 && position(a) < position(b);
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
    return fit && fit.matched > 0 ? [{ id: set.id, fit }] : [];
  });
  const top = matching.reduce<(typeof matching)[number] | undefined>(
    (best, entry) => (best && !outranks(entry.fit, best.fit, columns, rows.length) ? best : entry),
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
  if (codes.has('other-geography'))
    return { shown, blocked: matched ? undefined : `No place matches ${chosen.name}.` };
  if (codes.has('no-place-column')) return { shown, blocked: 'Choose the place column first.' };
  return { shown, blocked: undefined };
}
