/**
 * The one rule for which of OpenChart's map warnings an author or agent reads, shared by the
 * render report and the editor's join report: noise the map's own shape explains is dropped, and
 * symbols on regions whose places match nothing get the warning the engine never raises. Pure.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { featureIndex } from '../geography/feature-index';
import { matchRegions } from '../geography/match';
import { isSymbolMap, regionKeyMatch } from '../geography/predicates';
import { regionsLeftOutOnPurpose } from '../geography/projection-gaps';
import { type GeographyRef, REGION_KEY_FIELD } from '../geography/types';
import { cut, groupedCount } from '../geography/wording';
import { publishedRows } from '../shipped-map-columns';

/** A compile warning as OpenChart reports it. */
export interface MapWarning {
  code: string;
  message: string;
  context?: Record<string, unknown>;
}

/** What the caller wants to read: every warning, or only those about joining rows to regions. */
export interface MapWarningOptions {
  /** True for the editor's join report, which shows only the join warnings. */
  joinOnly?: boolean;
}

/** The warnings about joining rows or points to regions. */
const JOIN_WARNINGS: ReadonlySet<string> = new Set([
  'AMBIGUOUS_DATA_KEYS',
  'DUPLICATE_DATA_KEYS',
  'FOCUS_UNMATCHED',
  'MISSING_DATA_KEYS',
  'UNMATCHED_DATA_KEYS',
  'UNMATCHED_FEATURES',
  'UNMATCHED_POINT_KEYS',
  'UNMATCHED_SYMBOL_PLACES',
]);

/**
 * The row-join warnings of a symbol map whose rows are not keyed on `Region id`. They are keyed on their
 * identity only because OpenChart needs a key, so this join can never match and its warnings say
 * nothing about the map; its symbols' own misses come as `UNMATCHED_POINT_KEYS`.
 */
const ROW_JOIN_WARNINGS: ReadonlySet<string> = new Set([
  'AMBIGUOUS_DATA_KEYS',
  'DUPLICATE_DATA_KEYS',
  'MISSING_DATA_KEYS',
  'UNMATCHED_DATA_KEYS',
  'UNMATCHED_FEATURES',
]);

/** How many places the unmatched-symbols sentence names before it counts the rest. */
const NAMED_PLACES = 5;
/** How much of one place's text the sentence quotes. */
const PLACE_TEXT_LIMIT = 40;

/** `places` listed, the first few as given and the rest as a count. */
function firstFew(places: readonly string[]): string {
  const shown = places.slice(0, NAMED_PLACES).map((place) => cut(place, PLACE_TEXT_LIMIT));
  const rest = places.length - shown.length;
  return rest > 0 ? `${shown.join(', ')} and ${groupedCount(rest)} more` : shown.join(', ');
}

/**
 * The warning for a symbol map on regions whose places match no region, or more than one: those
 * rows get no `Region id`, so their symbols are not drawn, and OpenChart says nothing about a
 * null key. Places the author left off the map, and rows with no place, are not named.
 */
function unplacedSymbols(map: GeoMapSpec, geography: GeographyRef | undefined): MapWarning[] {
  const match = regionKeyMatch({ spec: map, geography });
  if (!match || !isSymbolMap(map)) return [];
  const { report } = matchRegions(map.data, match, featureIndex(map.geo));
  const places = [...report.unmatched, ...report.ambiguous]
    .map(({ place }) => place)
    .filter((place) => place.trim() !== '');
  if (places.length === 0) return [];
  const [count, verb] =
    places.length === 1
      ? ['1 place matches', 'is']
      : [`${groupedCount(places.length)} places match`, 'are'];
  return [
    {
      code: 'UNMATCHED_SYMBOL_PLACES',
      message: `${count} no region and ${verb} not drawn: ${firstFew(places)}.`,
    },
  ];
}

/**
 * How many features a `NULL_PROJECTION` warning says were dropped, or undefined when it carries no
 * list. OpenChart lists them by its own reading of each feature's name, never by id, so only the
 * count is compared.
 */
function droppedCount(warning: MapWarning): number | undefined {
  const dropped = warning.context?.features;
  return Array.isArray(dropped) ? dropped.length : undefined;
}

/** The ids of the regions no row is joined to, read from the map's key column. */
function regionsWithoutRows(map: GeoMapSpec): string[] {
  const field = map.encoding.key?.field;
  if (field === undefined) return [];
  const joined = new Set(map.data.map((row) => String(row[field])));
  return featureIndex(map.geo)
    .features.filter(({ id }) => !joined.has(id))
    .map(({ id }) => id);
}

/**
 * True when `warning` is only about regions the set's projection leaves out on purpose: a
 * `NULL_PROJECTION` that drops no more features than the set has such regions, or an
 * `UNMATCHED_FEATURES` whose regions without rows are all such regions (they are never drawn, so
 * no neutral fill shows). A larger drop means some other region failed to project, so it shows.
 */
function projectsAsDesigned(
  warning: MapWarning,
  map: GeoMapSpec,
  geography: GeographyRef | undefined,
): boolean {
  const leftOut = regionsLeftOutOnPurpose(geography, map.geo);
  if (leftOut.size === 0) return false;
  if (warning.code === 'NULL_PROJECTION') {
    const dropped = droppedCount(warning);
    return dropped !== undefined && dropped <= leftOut.size;
  }
  if (warning.code !== 'UNMATCHED_FEATURES') return false;
  return regionsWithoutRows(map).every((id) => leftOut.has(id));
}

/**
 * `warning` without the rows the author left off the map: OpenChart counts every row with no key
 * in `MISSING_DATA_KEYS`, and a left-off row has none by design. The warning counts only the rest,
 * in OpenChart's words, and is dropped when no other row lacks a key. Any other warning as given.
 */
function withoutLeftOffRows(
  warning: MapWarning,
  map: GeoMapSpec,
  geography: GeographyRef | undefined,
): MapWarning | undefined {
  if (warning.code !== 'MISSING_DATA_KEYS') return warning;
  const rows = publishedRows({ spec: map, geography });
  if (rows === map.data) return warning;
  const field = map.encoding.key?.field;
  const missing = rows.filter((row) => field === undefined || row[field] == null).length;
  if (missing === 0) return undefined;
  return { ...warning, message: `${missing} data row(s) have no map key.` };
}

/**
 * The regions OpenChart's `DUPLICATE_DATA_KEYS` names: keys of more than one row that are a region
 * of `map`'s boundaries.
 */
function duplicateRegions(map: GeoMapSpec, warnings: readonly MapWarning[]): Set<string> {
  const keys = warnings.find(({ code }) => code === 'DUPLICATE_DATA_KEYS')?.context?.keys;
  if (!Array.isArray(keys) || keys.length === 0) return new Set();
  const regions = new Set(featureIndex(map.geo).features.map(({ id }) => id));
  return new Set(keys.map(String).filter((key) => regions.has(key)));
}

/**
 * `warning` without the regions that have more than one row, which `DUPLICATE_DATA_KEYS` already
 * reports. OpenChart 9.14 leaves a duplicated key unjoined, then also lists it among the data keys
 * that matched no feature and counts its region among the features with no data, though its rows
 * name that region. An `UNMATCHED_DATA_KEYS` whose keys are all duplicates is dropped, and
 * `UNMATCHED_FEATURES` counts the rest in OpenChart's words. Any other warning as given.
 */
function withoutDuplicates(
  warning: MapWarning,
  duplicates: ReadonlySet<string>,
): MapWarning | undefined {
  if (duplicates.size === 0) return warning;
  if (warning.code === 'UNMATCHED_DATA_KEYS') {
    const keys = warning.context?.keys;
    const all = Array.isArray(keys) && keys.every((key) => duplicates.has(String(key)));
    return all ? undefined : warning;
  }
  if (warning.code !== 'UNMATCHED_FEATURES') return warning;
  const count = warning.context?.count;
  if (typeof count !== 'number') return warning;
  const left = count - duplicates.size;
  if (left <= 0) return undefined;
  return {
    ...warning,
    message: `${left} geo feature(s) have no matching data and will use neutral fill.`,
    context: { ...warning.context, count: left },
  };
}

/**
 * The messages of `warnings` worth showing for `map`, then a sentence for symbols on regions that
 * are not drawn: every warning except the row-join warnings of a symbol map not keyed on
 * `Region id`, and the `NULL_PROJECTION` and `UNMATCHED_FEATURES` that are only about regions a
 * bundled set's projection leaves out on purpose (the US territories under albersUsa). Rows the
 * author left off the map are not counted as rows with no key, and a region with several rows
 * only as ambiguous. With `joinOnly`, only the join warnings.
 */
export function shownMapWarnings(
  map: GeoMapSpec,
  warnings: readonly MapWarning[],
  geography: GeographyRef | undefined,
  { joinOnly = false }: MapWarningOptions = {},
): string[] {
  const joinsRowIds = isSymbolMap(map) && map.encoding.key?.field !== REGION_KEY_FIELD;
  const duplicates = duplicateRegions(map, warnings);
  return [...warnings, ...unplacedSymbols(map, geography)]
    .flatMap((warning) => withoutLeftOffRows(warning, map, geography) ?? [])
    .flatMap((warning) => withoutDuplicates(warning, duplicates) ?? [])
    .filter(({ code }) => !joinOnly || JOIN_WARNINGS.has(code))
    .filter(({ code }) => !(joinsRowIds && ROW_JOIN_WARNINGS.has(code)))
    .filter((warning) => !projectsAsDesigned(warning, map, geography))
    .map(({ message }) => message);
}
