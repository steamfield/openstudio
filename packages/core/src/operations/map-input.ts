/**
 * Reading the map operations' inputs (`map.setMatchColumns`, `map.ignorePlace`,
 * `map.setColorScale`), the columns a map can match places on, and the refusal sentences the map
 * operations in several modules share. Each reader throws `OperationInputError` naming the field.
 */
import type { GeoMapPointShape, GeoMapSpec } from '@opendata-ai/openchart-core';
import { CHART_TYPE_LABELS, deriveChartType } from '../chart-type';
import { visibleFields } from '../composition';
import type { ColorScaleModel } from '../geography/color-scale';
import {
  BUNDLED_GEOGRAPHY_NAMES,
  type BundledGeographyId,
  REGION_KEY_FIELD,
} from '../geography/types';
import type { StudioProject } from '../project';
import { isPlainObject } from '../project-format/fields';
import { readNumber, readOneOf, readOptional, readStringList } from './define';
import { OperationInputError } from './types';

/** A match reads one place column, or two for a place and its parent (county and state). */
const MAX_MATCH_COLUMNS = 2;
const MIN_CLASSES = 2;
const MAX_CLASSES = 9;

/** What a control sends to `map.setColorScale`. */
export interface ColorScaleCall {
  mode: 'continuous' | 'stepped';
  method?: 'equal' | 'quantile' | 'custom';
  classes?: number;
  breaks?: number[];
  midpoint?: number;
}

/**
 * What a control sends to `map.setSymbols`. Every field is optional and one call is one undo
 * step, labelled by the first field present in this order: place, sizeField, radius, color,
 * opacity, shape.
 */
export interface SetSymbolsInput {
  /** Place symbols by the latitude and longitude columns, or at the centers of matched regions. */
  place?: 'coordinates' | 'regions';
  /** The symbol shape for every point. */
  shape?: GeoMapPointShape;
  /** The numeric column that sizes symbols, or null for one size. */
  sizeField?: string | null;
  /** The smallest and largest radius in px, each 1 to 60, min below max. */
  radius?: [min: number, max: number];
  /** One fill for every symbol, or a column that colors them with an optional palette. */
  color?: { fill: string } | { field: string; palette?: string };
  /** Fill opacity, 0.05 to 1. */
  opacity?: number;
}

/**
 * One or two distinct column names.
 * @throws {OperationInputError} Naming “columns” otherwise.
 */
export function readMatchColumns(input: unknown): string[] {
  const columns = readStringList(input, 'columns');
  const distinct = new Set(columns).size === columns.length;
  if (columns.length === 0 || columns.length > MAX_MATCH_COLUMNS || !distinct)
    throw new OperationInputError('“columns” must list one or two different column names.');
  return columns;
}

/**
 * At least one place, each listed once.
 * @throws {OperationInputError} Naming “places” when it is not a list of text or is empty.
 */
export function readPlaces(input: unknown): string[] {
  const places = [...new Set(readStringList(input, 'places'))];
  if (places.length === 0) throw new OperationInputError('“places” must list at least one place.');
  return places;
}

/** @throws {OperationInputError} Saying `field` does not belong with the other settings. */
function refusePresent(input: unknown, field: string, applies: string): void {
  if (isPlainObject(input) && input[field] !== undefined)
    throw new OperationInputError(`“${field}” applies only to ${applies}.`);
}

/** @throws {OperationInputError} Naming “breaks” unless it lists two or more finite numbers. */
function readBreaks(input: unknown): number[] {
  const breaks = isPlainObject(input) ? input.breaks : undefined;
  if (
    Array.isArray(breaks) &&
    breaks.length >= 2 &&
    breaks.every((value) => typeof value === 'number' && Number.isFinite(value))
  )
    return [...breaks];
  throw new OperationInputError('“breaks” must list at least two numbers.');
}

/** @throws {OperationInputError} Naming “classes” unless it is a whole number from 2 to 9. */
function readClasses(input: unknown): number {
  const classes = readNumber(input, 'classes');
  if (Number.isInteger(classes) && classes >= MIN_CLASSES && classes <= MAX_CLASSES) return classes;
  throw new OperationInputError(
    `“classes” must be a whole number from ${MIN_CLASSES} to ${MAX_CLASSES}.`,
  );
}

/**
 * The color scale model a `map.setColorScale` input describes.
 * @throws {OperationInputError} Naming the field that is missing, mistyped or out of range, or a
 * field that does not apply to the chosen mode and method.
 */
export function readColorScaleInput(input: unknown): ColorScaleModel {
  const mode = readOneOf(input, 'mode', ['continuous', 'stepped']);
  const midpoint = readOptional(input, 'midpoint', readNumber);
  const centered = midpoint === undefined ? {} : { midpoint };
  if (mode === 'continuous') {
    for (const field of ['method', 'classes', 'breaks'])
      refusePresent(input, field, 'stepped scales');
    return { mode, ...centered };
  }
  const method = readOneOf(input, 'method', ['equal', 'quantile', 'custom']);
  if (method === 'custom') {
    refusePresent(input, 'classes', 'equal and quantile steps');
    refusePresent(input, 'midpoint', 'continuous scales and equal and quantile steps');
    return { mode, method, breaks: readBreaks(input) };
  }
  refusePresent(input, 'breaks', 'custom steps');
  return { mode, method, classes: readClasses(input), ...centered };
}

/** The columns a map's places can be matched on: every visible column but `Region id`. */
export function placeColumns(map: GeoMapSpec): string[] {
  return visibleFields(map).filter((field) => field !== REGION_KEY_FIELD);
}

/** The refusal for a change that needs the bundled set `id`, which the context has not loaded. */
export function notLoaded(id: BundledGeographyId): string {
  return `The ${BUNDLED_GEOGRAPHY_NAMES[id]} boundaries are not loaded, so this change cannot run. Try again.`;
}

/**
 * The refusal for a map setting on a project that is not a map, naming what it is: "This setting
 * applies to maps, and this chart is a Bar chart. Choose a map type first."
 */
export function notAMap(project: StudioProject): string {
  const label = CHART_TYPE_LABELS[deriveChartType(project.spec)];
  const article = /^[aeiou]/i.test(label) ? 'an' : 'a';
  return `This setting applies to maps, and this chart is ${article} ${label}. Choose a map type first.`;
}
