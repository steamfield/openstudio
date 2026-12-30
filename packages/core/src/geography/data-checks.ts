/**
 * What in a table stops or weakens a map (RFC 08 "Data checks"): one pure list of issues, each with
 * its sentence and the fixes the interface turns into buttons. The gallery tile, the geography
 * picker, the Chart type tab and Refine's Match section all read this list, so they never disagree.
 * The checks themselves live in `data-checks/`; this module holds the types, works out what they
 * read, runs them in the RFC table's order and drops the issues a sharper one explains.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import type { FieldType } from '../document';
import {
  coordinateColumns,
  coordinatesMissing,
  coordinatesOutOfRange,
  coordinatesSwapped,
  coordinatesText,
  noCoordinates,
} from './data-checks/coordinate-checks';
import {
  countyNeedsState,
  hasCoordinates,
  noPlaceColumn,
  otherGeography,
  outsideProjection,
  partlyMatched,
  placesInHeaders,
  severalRowsPerPlace,
} from './data-checks/place-checks';
import {
  midpointOutsideData,
  noValueColumn,
  tooFewColumns,
  valueIsText,
} from './data-checks/value-checks';
import { type PlaceCount, suggestMatchColumns } from './match';
import type { BundledGeographyId, FeatureIndex, GeographyMatch, LoadedGeography } from './types';

/** One code per row of the RFC's "Data checks" table. */
export type MapDataIssueCode =
  | 'too-few-columns'
  | 'no-place-column'
  | 'has-coordinates'
  | 'other-geography'
  | 'places-in-headers'
  | 'several-rows-per-place'
  | 'duplicate-region'
  | 'county-needs-state'
  | 'value-is-text'
  | 'no-value-column'
  | 'no-coordinates'
  | 'coordinates-text'
  | 'coordinates-missing'
  | 'coordinates-out-of-range'
  | 'coordinates-swapped'
  | 'outside-projection'
  | 'partly-matched'
  | 'midpoint-outside-data';

/** Every column of the table, in the table's order, with the type it is read as. */
export type FieldTypes = Readonly<Record<string, FieldType>>;

/**
 * One way to resolve an issue, which the interface turns into a button. `geography` names the set
 * a `change-geography` fix moves to; `column` names the column the fix acts on. `keep-one-value`
 * filters `column` to one value; `combine-rows` adds a summary step over `column` with `summary`
 * (Sum or Average); `use-median` sets the diverging midpoint to the measure's median;
 * `make-symbol-map` makes the chart a symbol map placed by the table's coordinates instead.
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
    | 'use-median'
    | 'make-symbol-map';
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
  /** Distinct places in the chosen set, even when only the closest column matched. */
  comparedPlaces?: PlaceCount;
  /** The fixes, recommended first. */
  fixes: MapDataFix[];
}

/** What `mapDataChecks` reads. */
export interface MapDataCheckInput {
  rows: readonly DataRow[];
  fields: FieldTypes;
  kind: 'choropleth' | 'symbolMap';
  /** The chosen set; absent before the pick, when only the shape checks run. */
  geography?: {
    id?: BundledGeographyId;
    projection?: LoadedGeography['geo']['projection'];
    name: string;
    index: FeatureIndex;
    keyParts: 1 | 2;
  };
  match?: GeographyMatch;
  /** The other bundled sets' names, for `other-geography`. */
  others?: { id: BundledGeographyId; name: string; index: FeatureIndex }[];
  /** The map's value column once chosen, for `value-is-text` and `midpoint-outside-data`. */
  measure?: string;
  /** A region in a playback map can have one row per period. */
  playback?: boolean;
  /** The diverging midpoint, for `midpoint-outside-data`; that check runs only when it is set. */
  midpoint?: number;
  /**
   * The columns a symbol map places its symbols by, read from the map. Without them (before a
   * map is built) a symbol map's checks find the columns by name.
   */
  coordinates?: { latitude: string; longitude: string };
}

/** What every check reads, worked out once from the input. For the modules in `data-checks/`. */
export interface CheckContext {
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

/** One row of the RFC table: the issue the context has for it, or undefined. Never throws. */
export type Check = (context: CheckContext) => MapDataIssue | undefined;

function checkContext(input: MapDataCheckInput): CheckContext {
  const columns = Object.keys(input.fields);
  const geography = input.rows.length > 0 ? input.geography : undefined;
  const placeColumns =
    input.match?.columns ??
    (geography ? suggestMatchColumns(input.rows, columns, geography.index) : []);
  const coordinates =
    input.kind === 'symbolMap' ? (input.coordinates ?? coordinateColumns(columns)) : undefined;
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

/** The checks in the RFC table's order, which is the order issues come back in. */
const CHECKS: readonly Check[] = [
  tooFewColumns,
  noPlaceColumn,
  hasCoordinates,
  otherGeography,
  placesInHeaders,
  severalRowsPerPlace,
  countyNeedsState,
  valueIsText,
  noValueColumn,
  noCoordinates,
  coordinatesText,
  coordinatesMissing,
  coordinatesOutOfRange,
  coordinatesSwapped,
  partlyMatched,
  outsideProjection,
  midpointOutsideData,
];

/**
 * Issues that say the same thing as a sharper one, keyed by the issue dropped and naming the ones
 * that drop it: places in the headers, or county names that need a state, explain why no column
 * holds places, and swapped coordinates explain why they fall off the map.
 */
const SUPPRESSED_BY: Partial<Record<MapDataIssueCode, readonly MapDataIssueCode[]>> = {
  'no-place-column': ['places-in-headers', 'county-needs-state'],
  'coordinates-out-of-range': ['coordinates-swapped'],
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
    const sharper = SUPPRESSED_BY[code] ?? [];
    return !sharper.some((other) => codes.has(other));
  });
}
