/**
 * Reading `map.setSymbols` input: the symbol shapes, palettes and ranges it accepts, and the
 * refusals that list the valid values and echo what was received.
 */
import {
  DIVERGING_PALETTES,
  type GeoMapPointShape,
  SEQUENTIAL_PALETTES,
} from '@opendata-ai/openchart-core';
import { isPlainObject } from '../project-format/fields';
import { readNullable, readOneOf, readOptional, readString } from './define';
import { OperationInputError } from './types';

/**
 * What a control sends to `map.setSymbols`. Every field is optional and one call is one undo
 * step, labelled by the first field present in this order: place, latitude and longitude, sizeField,
 * radius, color, opacity, shape.
 */
export interface SetSymbolsInput {
  /** Place symbols by the latitude and longitude columns, or at the centers of matched regions. */
  place?: 'coordinates' | 'regions';
  /**
   * The column whose places the regions match, with `place: 'regions'`. Without it the move picks
   * the column itself, and asks for one when no column's places match half the rows.
   */
  placeColumn?: string;
  /** The number column that holds each row's latitude; places symbols by coordinates. */
  latitude?: string;
  /** The number column that holds each row's longitude; places symbols by coordinates. */
  longitude?: string;
  /** The symbol shape for every point. */
  shape?: GeoMapPointShape;
  /** The numeric column that sizes symbols, or null for one size. */
  sizeField?: string | null;
  /** The smallest and largest radius in px, each 0 to 60, min below max; 0 keeps areas proportional. */
  radius?: [min: number, max: number];
  /**
   * `'one'` for every symbol in the theme's first color, or a column that colors them with an
   * optional palette. OpenChart has no way to give points one explicit color.
   */
  color?: 'one' | { field: string; palette?: string };
  /** Fill opacity, 0.05 to 1. */
  opacity?: number;
}

/** The symbol shapes OpenChart draws for a map's points. */
export const SYMBOL_SHAPES = [
  'circle',
  'square',
  'diamond',
  'triangle',
  'spike',
] as const satisfies readonly GeoMapPointShape[];
/** The palettes that color symbols by a number column, as `map.setPalette` offers for regions. */
export const SYMBOL_PALETTES = [
  ...Object.keys(SEQUENTIAL_PALETTES),
  ...Object.keys(DIVERGING_PALETTES),
] as const;
const MIN_RADIUS = 0;
const MAX_RADIUS = 60;
const MIN_OPACITY = 0.05;
const MAX_OPACITY = 1;
/** The settings a `map.setSymbols` call can change, in label order; a call names at least one. */
export const SYMBOL_FIELDS = [
  'place',
  'latitude',
  'longitude',
  'sizeField',
  'radius',
  'color',
  'opacity',
  'shape',
] as const;
/** How much of a received value a refusal echoes. */
const ECHOED_LENGTH = 40;

/** `value` as a refusal echoes it: JSON, cut to 40 characters. */
function received(value: unknown): string {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > ECHOED_LENGTH ? `${text.slice(0, ECHOED_LENGTH)}…` : text;
}

/**
 * Why a radius range of two numbers cannot be used, in the author's words: the one sentence the
 * Symbols section and an agent's call both show.
 */
export const RADIUS_RANGE = `The smallest radius must be below the largest. Both are ${MIN_RADIUS} to ${MAX_RADIUS} px.`;

/**
 * @throws {OperationInputError} With {@link RADIUS_RANGE} for two numbers out of order or out of
 * range, else naming “radius” and the value received.
 */
function readRadius(input: unknown): [number, number] {
  const value = isPlainObject(input) ? input.radius : undefined;
  const pair = Array.isArray(value) && value.length === 2 ? value : [];
  const [min, max] = pair;
  const isNumber = (size: unknown): size is number =>
    typeof size === 'number' && Number.isFinite(size);
  if (!isNumber(min) || !isNumber(max))
    throw new OperationInputError(
      `“radius” must be [min, max]: two numbers in px; received ${received(value)}.`,
    );
  const inRange = (size: number) => size >= MIN_RADIUS && size <= MAX_RADIUS;
  if (inRange(min) && inRange(max) && min < max) return [min, max];
  throw new OperationInputError(RADIUS_RANGE);
}

/** @throws {OperationInputError} Naming “opacity”, its range and the value received. */
function readOpacity(input: unknown): number {
  const value = isPlainObject(input) ? input.opacity : undefined;
  if (typeof value === 'number' && value >= MIN_OPACITY && value <= MAX_OPACITY) return value;
  throw new OperationInputError(
    `“opacity” must be a number from ${MIN_OPACITY} to ${MAX_OPACITY}; received ${received(value)}.`,
  );
}

/**
 * `'one'` for one color, or `{ field, palette? }` for a column's colors.
 * @throws {OperationInputError} Naming “color” or the field inside it that is wrong.
 */
function readSymbolColor(input: unknown): NonNullable<SetSymbolsInput['color']> {
  const color = isPlainObject(input) ? input.color : undefined;
  if (color === 'one') return color;
  if (!isPlainObject(color) || !Object.hasOwn(color, 'field'))
    throw new OperationInputError(
      `“color” must be "one" for one color or { field, palette? } for a column's colors; received ${received(color)}.`,
    );
  const field = readString(input, ['color', 'field']);
  const palette = readOptional(input, ['color', 'palette'], (value, path) =>
    readOneOf(value, path, SYMBOL_PALETTES),
  );
  return palette === undefined ? { field } : { field, palette };
}

/**
 * The settings a `map.setSymbols` call changes; at least one is given.
 * @throws {OperationInputError} Naming the field that is missing, mistyped or out of range, with
 * the valid values and the value received.
 */
export function readSymbolsInput(input: unknown): SetSymbolsInput {
  if (isPlainObject(input) && input.placeColumn !== undefined && input.place !== 'regions')
    throw new OperationInputError('“placeColumn” goes with “place”: "regions".');
  if (!isPlainObject(input) || !SYMBOL_FIELDS.some((field) => input[field] !== undefined))
    throw new OperationInputError(
      `Set at least one of ${SYMBOL_FIELDS.map((field) => `“${field}”`).join(', ')}.`,
    );
  const placeColumn = readOptional(input, 'placeColumn', readString);
  const read: SetSymbolsInput = {
    place: readOptional(input, 'place', (value, path) =>
      readOneOf(value, path, ['coordinates', 'regions']),
    ),
    placeColumn,
    latitude: readOptional(input, 'latitude', readString),
    longitude: readOptional(input, 'longitude', readString),
    sizeField: readOptional(input, 'sizeField', (value, path) =>
      readNullable(value, path, readString),
    ),
    radius: readOptional(input, 'radius', readRadius),
    color: readOptional(input, 'color', readSymbolColor),
    opacity: readOptional(input, 'opacity', readOpacity),
    shape: readOptional(input, 'shape', (value, path) => readOneOf(value, path, SYMBOL_SHAPES)),
  };
  return Object.fromEntries(
    Object.entries(read).filter(([, value]) => value !== undefined),
  ) as SetSymbolsInput;
}
