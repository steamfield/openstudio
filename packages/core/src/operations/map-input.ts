/**
 * Reading the map operations' inputs (`map.setMatchColumns`, `map.ignorePlace`,
 * `map.setColorScale`), the columns a map can match places on, and the refusal sentences the map
 * operations in several modules share. Each reader throws `OperationInputError` naming the field.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { CHART_TYPE_LABELS, deriveChartType } from '../chart-type';
import { visibleFields } from '../composition';
import type { ColorScaleModel } from '../geography/color-scale';
import {
  BUNDLED_GEOGRAPHY_NAMES,
  type BundledGeographyId,
  REGION_KEY_FIELD,
} from '../geography/types';
import { cut } from '../geography/wording';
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

/**
 * @throws {OperationInputError} Naming “breaks” unless it lists 2 to 8 finite numbers, the breaks
 * of 3 to 9 steps (the most steps a palette draws, as for “classes”).
 */
function readBreaks(input: unknown): number[] {
  const breaks = isPlainObject(input) ? input.breaks : undefined;
  if (
    !Array.isArray(breaks) ||
    breaks.length < 2 ||
    !breaks.every((value) => typeof value === 'number' && Number.isFinite(value))
  )
    throw new OperationInputError('“breaks” must list at least two numbers.');
  if (breaks.length > MAX_CLASSES - 1)
    throw new OperationInputError(
      `“breaks” lists ${breaks.length} numbers; a map draws at most ${MAX_CLASSES} steps, so give at most ${MAX_CLASSES - 1} breaks.`,
    );
  return [...breaks];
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
  // Equal ranges and custom steps are threshold breaks, which OpenChart draws without a midpoint.
  if (method !== 'quantile')
    refusePresent(input, 'midpoint', 'continuous scales and equal-count steps');
  if (method === 'custom') {
    refusePresent(input, 'classes', 'equal and quantile steps');
    return { mode, method, breaks: readBreaks(input) };
  }
  refusePresent(input, 'breaks', 'custom steps');
  return { mode, method, classes: readClasses(input), ...centered };
}

/** How many column names a refusal lists before counting the rest. */
const LISTED_COLUMNS = 8;

/** `columns` as a refusal lists them: the first eight, then how many more there are. */
function columnList(columns: readonly string[]): string {
  const listed = columns.slice(0, LISTED_COLUMNS).join(', ');
  const rest = columns.length - LISTED_COLUMNS;
  return rest > 0 ? `${listed} and ${rest} more` : listed;
}

/** The refusal for a column the map data lacks, listing the ones it has. */
export function noSuchColumn(missing: string, available: readonly string[]): string {
  return `There is no “${cut(missing, 40)}” column in the map data. Choose one of ${columnList(available)}.`;
}

/** The columns a map's places can be matched on: every visible column but `Region id`. */
export function placeColumns(map: GeoMapSpec): string[] {
  return visibleFields(map).filter((field) => field !== REGION_KEY_FIELD);
}

/** The refusal for a change that needs the bundled set `id`, which the context has not loaded. */
export function notLoaded(id: BundledGeographyId): string {
  return `The ${BUNDLED_GEOGRAPHY_NAMES[id]} boundaries are not loaded, so this change cannot run. Try again.`;
}

/** What `project` is, with its article: "a Bar chart", "an Area chart". */
function chartKind(project: StudioProject): string {
  const label = CHART_TYPE_LABELS[deriveChartType(project.spec)];
  const article = /^[aeiou]/i.test(label) ? 'an' : 'a';
  return `${article} ${label}`;
}

/**
 * The refusal for a map setting on a project that is not a map, naming what it is: "This setting
 * applies to maps, and this chart is a Bar chart. Choose a map type first."
 */
export function notAMap(project: StudioProject): string {
  return `This setting applies to maps, and this chart is ${chartKind(project)}. Choose a map type first.`;
}

/**
 * The refusal for a symbol setting on a project that is not a symbol map: "This setting applies
 * to symbol maps, and this chart is a Choropleth map. Choose Symbol map first."
 */
export function notASymbolMap(project: StudioProject): string {
  return `This setting applies to symbol maps, and this chart is ${chartKind(project)}. Choose Symbol map first.`;
}
