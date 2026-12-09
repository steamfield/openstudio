/**
 * What Refine's Symbols section reads from a symbol map's spec on every render: where the symbols
 * stand, which columns place, size and color them, the radius range, shape and opacity, and the
 * columns each select offers. Pure, so Undo, Redo and outside changes always show as they are.
 */
import type { GeoMapPointShape, GeoMapSpec } from '@opendata-ai/openchart-core';
import { symbolColumns } from '@openstudio/core/chart-types/symbol-map';
import { isCoordinateName } from '@openstudio/core/geography/data-checks/coordinate-checks';
import { pointColorChannel, pointsOnRegions } from '@openstudio/core/geography/predicates';
import { SYMBOL_SHAPES } from '@openstudio/core/operations/map-symbols-input';
import type { SelectOption } from '../../../../ui';
import { fieldOptions } from '../../../field-options';
import { type PaletteOption, paletteOptions } from './color-options';

/** The radius range OpenChart draws sized symbols with when the map sets none, in px. */
export const DEFAULT_RADIUS: readonly [number, number] = [3, 20];
/** The fill opacity OpenChart draws symbols with when the map sets none. */
const DEFAULT_OPACITY = 0.85;

/** The symbol settings as the section shows them. */
export interface SymbolReading {
  place: 'coordinates' | 'regions';
  latitude: string | undefined;
  longitude: string | undefined;
  /** The column that sizes the symbols, or undefined for one size. */
  sizeField: string | undefined;
  radius: readonly [number, number];
  /** The column that colors the symbols, or undefined for one color. */
  colorField: string | undefined;
  /** True when the color column is read as numbers, so a palette applies. */
  colorNumeric: boolean;
  /** The palette the color column is drawn in, or undefined for the theme's. */
  palette: string | undefined;
  shape: GeoMapPointShape;
  /** Fill opacity as a whole percent, 5 to 100. */
  opacityPercent: number;
}

/** The shapes the Shape select lists, in core's order, named for people. */
export const SHAPE_OPTIONS: readonly SelectOption<GeoMapPointShape>[] = SYMBOL_SHAPES.map(
  (shape) => ({ value: shape, label: shape[0]?.toUpperCase() + shape.slice(1) }),
);

/** The field a channel names, when it is one. */
function fieldOf(channel: unknown): string | undefined {
  return typeof channel === 'object' && channel !== null && 'field' in channel
    ? String(channel.field)
    : undefined;
}

/** The two numbers of an authored radius range, or the default when the map sets none. */
function radiusOf(range: unknown): readonly [number, number] {
  if (!Array.isArray(range) || range.length !== 2) return DEFAULT_RADIUS;
  const [min, max] = range;
  return typeof min === 'number' && typeof max === 'number' ? [min, max] : DEFAULT_RADIUS;
}

/** The symbol settings of `map`, which must have a points layer to read anything but defaults. */
export function readSymbols(map: GeoMapSpec): SymbolReading {
  const points = map.points;
  const color = pointColorChannel(points);
  const colorField = fieldOf(color);
  const shape = typeof points?.shape === 'string' ? points.shape : 'circle';
  return {
    place: pointsOnRegions(map) ? 'regions' : 'coordinates',
    latitude: fieldOf(points?.latitude),
    longitude: fieldOf(points?.longitude),
    sizeField: fieldOf(points?.size),
    radius: radiusOf(points?.size?.scale?.range),
    colorField,
    colorNumeric: color?.type === 'quantitative',
    palette: color?.scale?.scheme,
    shape,
    opacityPercent: Math.round((points?.opacity ?? DEFAULT_OPACITY) * 100),
  };
}

/**
 * True for a column that places the symbols or is named as a coordinate ("Lat", "Longitude"),
 * which never sizes or colors them, even on a map placed at region centers.
 */
function isPlacing(field: string, reading: SymbolReading): boolean {
  return field === reading.latitude || field === reading.longitude || isCoordinateName(field);
}

/**
 * The columns Size by lists: the number columns but the coordinates, and the current size column
 * even when it is now read as text, so the select still shows what it names.
 */
export function sizeOptions(map: GeoMapSpec, reading: SymbolReading) {
  const names = symbolColumns(map)
    .filter(
      ({ field, numeric }) =>
        (numeric && !isPlacing(field, reading)) || field === reading.sizeField,
    )
    .map(({ field }) => field);
  return fieldOptions(map.data, map.fields, names);
}

/** The columns Color by lists: every column the symbols can read but the coordinates. */
export function colorOptions(map: GeoMapSpec, reading: SymbolReading) {
  const names = symbolColumns(map)
    .map(({ field }) => field)
    .filter((field) => !isPlacing(field, reading) || field === reading.colorField);
  return fieldOptions(map.data, map.fields, names);
}

/** The most category colors a key tells apart; past it, colors repeat. */
export const KEY_COLORS = 12;

/**
 * How many different values a category color column holds past what a key can show, or undefined
 * when it holds {@link KEY_COLORS} or fewer, or colors by numbers.
 */
export function repeatedColors(map: GeoMapSpec, reading: SymbolReading): number | undefined {
  const field = reading.colorField;
  if (field === undefined || reading.colorNumeric) return undefined;
  const values = new Set(
    (map.points?.data ?? map.data).flatMap((row) => {
      const value = row[field];
      return value === null || value === undefined || value === '' ? [] : [String(value)];
    }),
  );
  return values.size > KEY_COLORS ? values.size : undefined;
}

/** The palettes a number color column can take, read against the points' own scheme. */
export function symbolPaletteOptions(map: GeoMapSpec): PaletteOption[] {
  return paletteOptions({
    ...map,
    encoding: { ...map.encoding, color: pointColorChannel(map.points) },
  });
}

/** The section head's summary, as the board writes it. */
export function symbolsSummary(reading: SymbolReading, placed: boolean): string {
  if (!placed) return 'Not placed';
  return reading.place === 'regions' ? 'At region centers' : 'By coordinates';
}
