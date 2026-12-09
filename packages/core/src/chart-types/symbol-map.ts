/**
 * Build and fit behavior for the symbol map (RFC 08): a points layer over a loaded geography,
 * placed by latitude and longitude columns when the table has them, or at the centers of the
 * regions its places match (on the `Region id` column that matching writes) when it does not.
 * Also how a symbol map's points are placed, which `map.setSymbols` changes with the same rules.
 */

import type { EncodingChannel, GeoMapPointsLayer, GeoMapSpec } from '@opendata-ai/openchart-core';
import { CompositionError, visibleFields } from '../composition';
import { fieldType } from '../document';
import {
  coordinateColumns,
  isCoordinateName,
  NO_COORDINATES,
} from '../geography/data-checks/coordinate-checks';
import { NO_ROWS } from '../geography/data-checks/value-checks';
import { namesEveryRow } from '../geography/predicates';
import { sizedPoints } from '../geography/symbol-sizes';
import { type LoadedGeography, REGION_KEY_FIELD } from '../geography/types';
import { mapOf, type SupportedSpec } from '../spec-kind';
import { rowKeyOf } from './build-base';
import { choroplethPlaceColumns } from './maps';
import type { BuildContext, ChartTypeBehavior, ColumnAssignment, ColumnProfile } from './types';

/** The fill opacity a new symbol map draws with. */
export const SYMBOL_OPACITY = 0.85;

/** Where a symbol map's points stand. */
export type SymbolPlace = 'coordinates' | 'regions';

/** A column a symbol map can read, with whether its cells were read as numbers. */
export interface SymbolColumn {
  field: string;
  numeric: boolean;
}

/** The latitude and longitude columns a symbol map is placed by. */
export interface Coordinates {
  latitude: string;
  longitude: string;
}

/** The settings every build keeps: column types and roles, chrome, theme, footer, motion. */
const CARRIED_SETTINGS = ['fields', 'chrome', 'theme', 'watermark', 'animation'] as const;

/** The columns of `spec` a symbol map may read, in data order, without identity or `Region id`. */
export function symbolColumns(spec: SupportedSpec): SymbolColumn[] {
  const rowKey = rowKeyOf(spec);
  return visibleFields(spec)
    .filter((field) => field !== rowKey && field !== REGION_KEY_FIELD)
    .map((field) => ({ field, numeric: fieldType(spec.data, field, spec.fields) === 'number' }));
}

/** The latitude and longitude columns found by name, when both are read as numbers. */
export function numericCoordinates(columns: readonly SymbolColumn[]): Coordinates | undefined {
  const found = coordinateColumns(columns.map(({ field }) => field));
  const numeric = (field: string) =>
    columns.some((column) => column.field === field && column.numeric);
  return found && numeric(found.latitude) && numeric(found.longitude) ? found : undefined;
}

/**
 * The first number column not in `taken` and not named as a coordinate, which sizes the symbols,
 * or undefined for one size.
 */
export function sizeColumn(columns: readonly SymbolColumn[], taken: readonly string[]) {
  return columns.find(
    ({ field, numeric }) => numeric && !taken.includes(field) && !isCoordinateName(field),
  )?.field;
}

/**
 * The column the map's rows are keyed on. OpenChart refuses a map whose rows have no key, though
 * a symbol map colors no regions, so the rows' own identity serves (the table's or chart's key,
 * the map's current one, or an identity column); symbols on regions with none key on `Region id`.
 * A column that places the points is never the key: two places can share a latitude.
 * @throws {Error} When symbols placed by coordinates have rows with no identity, which
 * `chartType.choose` and `map.setSymbols` rule out by giving the rows one first.
 */
function rowKey(spec: SupportedSpec, onRegions: boolean): EncodingChannel {
  const identity = Object.keys(spec.fields ?? {}).find(
    (field) => spec.fields?.[field]?.role === 'identity',
  );
  const keys = [rowKeyOf(spec), mapOf(spec)?.encoding.key?.field, identity];
  const own = keys.find((field) => field !== undefined && field !== REGION_KEY_FIELD);
  if (own === undefined && !onRegions)
    throw new Error('Symbols placed by coordinates need rows with an identity to key them on.');
  return { field: own ?? REGION_KEY_FIELD, type: 'nominal' };
}

/** Headers that name places, whole and in any case; a column under one can label symbols. */
const PLACE_NAME_HEADERS: ReadonlySet<string> = new Set(
  [
    ['name', 'names'],
    ['city', 'cities'],
    ['town', 'towns'],
    ['place', 'places'],
    ['location', 'locations'],
    ['site', 'sites'],
    ['station', 'stations'],
    ['venue', 'venues'],
    ['address', 'addresses'],
  ].flat(),
);

/** True when `field`'s header is a place-name word such as City or Stations. */
function namesPlaces(field: string): boolean {
  return PLACE_NAME_HEADERS.has(field.trim().toLowerCase());
}

/**
 * The channel that names each point, which OpenChart uses as the point's accessible label: the
 * first of the matched place columns (`placeColumns`), then the columns headed by a place-name
 * word, that is text holding a different value in every row; or none, and points are labelled by
 * their position. Any other column (an email, a note) never becomes a label, since a label key
 * would put its values in every point. A repeated name cannot tell two points apart.
 */
function nameKey(
  rows: readonly Record<string, unknown>[],
  columns: readonly SymbolColumn[],
  placeColumns: readonly string[],
): EncodingChannel | undefined {
  const candidates = [
    ...placeColumns.flatMap((place) => columns.filter(({ field }) => field === place)),
    ...columns.filter(({ field }) => namesPlaces(field)),
  ];
  const field = candidates.find(
    ({ field, numeric }) => !numeric && namesEveryRow(rows, field),
  )?.field;
  return field === undefined ? undefined : { field, type: 'nominal' };
}

/**
 * `points` placed by `coordinates`, or on matched regions when it is undefined, with the map's
 * row key to suit, taken from `keyedLike` (the map itself, or the chart a build replaces): the
 * channels that place points are set and the other placement's are removed.
 * @throws {Error} When placing by coordinates rows that have no identity (see `rowKey`).
 */
export function placedSymbols(
  spec: GeoMapSpec,
  points: GeoMapPointsLayer,
  coordinates: Coordinates | undefined,
  keyedLike: SupportedSpec = spec,
): Pick<GeoMapSpec, 'encoding' | 'points'> {
  const { longitude: _longitude, latitude: _latitude, feature: _feature, ...rest } = points;
  const placement = coordinates
    ? {
        longitude: { field: coordinates.longitude, type: 'quantitative' as const },
        latitude: { field: coordinates.latitude, type: 'quantitative' as const },
      }
    : { feature: { field: REGION_KEY_FIELD, type: 'nominal' as const } };
  const key = rowKey(keyedLike, coordinates === undefined);
  return { encoding: { ...spec.encoding, key }, points: { ...rest, ...placement } };
}

/** The carried settings `spec` has set, leaving out the ones it does not. */
function carriedSettings(spec: SupportedSpec): Partial<GeoMapSpec> {
  return Object.fromEntries(
    CARRIED_SETTINGS.filter((key) => spec[key] !== undefined).map((key) => [key, spec[key]]),
  );
}

/**
 * The symbol map over `spec`'s rows and the loaded set: by the `chosen` coordinate columns, else
 * by the columns named for them (number or not), else on the regions the place column matches.
 * @throws {CompositionError} When the spec has no rows, or neither coordinates nor a text column.
 */
function symbolMapSpec(
  spec: SupportedSpec,
  geography: LoadedGeography,
  chosen: Coordinates | undefined,
): GeoMapSpec {
  if (!spec.data.length) throw new CompositionError(NO_ROWS);
  const columns = symbolColumns(spec);
  // Columns named for coordinates place the symbols even when a stray cell made one text: the
  // checks block on that text, and the map never moves to region centers without saying so.
  const coordinates = chosen ?? coordinateColumns(columns.map(({ field }) => field));
  if (!coordinates && !columns.some(({ numeric }) => !numeric))
    throw new CompositionError(NO_COORDINATES);
  const taken = coordinates
    ? [coordinates.latitude, coordinates.longitude]
    : choroplethPlaceColumns(spec, geography);
  const size = sizeColumn(columns, taken);
  const base: GeoMapSpec = {
    type: 'map',
    data: spec.data,
    geo: { ...geography.geo },
    encoding: {},
  };
  const key = nameKey(spec.data, columns, coordinates ? [] : taken);
  const unsized: GeoMapPointsLayer = {
    data: spec.data,
    ...(key ? { key } : {}),
    opacity: SYMBOL_OPACITY,
  };
  const points = size ? sizedPoints(unsized, size) : unsized;
  return { ...base, ...placedSymbols(base, points, coordinates, spec), ...carriedSettings(spec) };
}

/** The symbol map implementation. */
export const symbolMapBehavior: ChartTypeBehavior = {
  /**
   * The reason a profile cannot make a symbol map, or undefined when it fits. A symbol map needs
   * two columns read as numbers, which the author can choose as latitude and longitude when their
   * names do not say, or a column of places that is not numbers.
   */
  fits(profile: ColumnProfile): string | undefined {
    const columns = profile.columns.map(({ field, type }) => ({
      field,
      numeric: type === 'number',
    }));
    const numbers = columns.filter(({ numeric }) => numeric).length;
    if (numbers >= 2 || columns.some(({ numeric }) => !numeric)) return undefined;
    return NO_COORDINATES;
  },
  /**
   * A map spec on `context.geography`'s `geo` with no region color, and a points layer placed by
   * `context.coordinates`, else the coordinate columns found by name, or by `Region id` when the
   * table has none, sized by the first numeric
   * column that is not a coordinate or a place column. The rows are keyed on their identity.
   * @throws {CompositionError} When the spec has no rows or no column to place symbols by.
   * @throws {Error} When `context.geography` is missing, which `chartType.choose` rules out
   * before it builds, so it is a bug rather than a refusal.
   */
  build(spec: SupportedSpec, _assignment: ColumnAssignment, context?: BuildContext): SupportedSpec {
    if (!context?.geography)
      throw new Error('The symbol map build needs the loaded geography in its build context.');
    return symbolMapSpec(spec, context.geography, context.coordinates);
  },
};
