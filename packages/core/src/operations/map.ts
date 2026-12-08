/**
 * Operations that change a map's geography, how its places match regions, and its color scale
 * (RFC 08): `map.setGeography`, `map.setMatchColumns`, `map.assignRegion`, `map.ignorePlace` and
 * `map.setColorScale`. The registry imports this list; add an operation here and nowhere else.
 * Every match change prepares the rows again, so the `Region id` keys always follow the settings.
 */
import { DIVERGING_PALETTES, type GeoMapSpec } from '@opendata-ai/openchart-core';
import { visibleFields } from '../composition';
import { attachGeography } from '../geography/attach';
import { type ColorScaleModel, writeColorScale } from '../geography/color-scale';
import { featureIndex } from '../geography/feature-index';
import { suggestMatchColumns } from '../geography/match';
import { keyedOnRegions } from '../geography/predicates';
import { needsGeography } from '../geography/reference';
import {
  BUNDLED_GEOGRAPHY_IDS,
  type BundledGeographyId,
  type GeographyMatch,
  type GeographyRef,
  type LoadedGeography,
  REGION_KEY_FIELD,
} from '../geography/types';
import { prepareProject, type StudioProject } from '../project';
import { isPlainObject } from '../project-format/fields';
import { mapOf } from '../spec-kind';
import {
  callInput,
  defineOperation,
  readBoolean,
  readNumber,
  readOneOf,
  readOptional,
  readString,
  readStringList,
} from './define';
import {
  type AnyOperationDef,
  type OperationContext,
  OperationInputError,
  OperationRefusedError,
} from './types';

/** The names the catalog gives each bundled set, for labels, which cannot see loaded sets. */
const GEOGRAPHY_NAMES: Record<BundledGeographyId, string> = {
  'world-countries': 'World countries',
  'us-states': 'US states',
  'us-counties': 'US counties',
  'europe-countries': 'Europe countries',
};

const NOT_A_MAP = 'This setting applies to maps.';
const NO_GEOGRAPHY = 'Choose a geography for the map.';
const NOT_LOADED = "Load the map's boundaries first.";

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
function readMatchColumns(input: unknown): string[] {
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
function readPlaces(input: unknown): string[] {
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
function readColorScaleInput(input: unknown): ColorScaleModel {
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
function placeColumns(map: GeoMapSpec): string[] {
  return visibleFields(map).filter((field) => field !== REGION_KEY_FIELD);
}

function requireMap(project: StudioProject): GeoMapSpec {
  const map = mapOf(project.spec);
  if (!map) throw new OperationRefusedError(NOT_A_MAP);
  return map;
}

function requireGeography(project: StudioProject): GeographyRef {
  requireMap(project);
  if (!project.geography) throw new OperationRefusedError(NO_GEOGRAPHY);
  return project.geography;
}

function requireMatch(project: StudioProject): GeographyMatch {
  const { match } = requireGeography(project);
  if (!match) throw new OperationRefusedError('Choose the column of places first.');
  return match;
}

/** The loaded set the context holds for a bundled map, or undefined for an embedded one. */
function loadedSet(geography: GeographyRef, context: OperationContext) {
  const { source } = geography;
  return source.kind === 'bundled' ? context.geography?.(source.id) : undefined;
}

/** The set's name as refusals say it. */
function setName(geography: GeographyRef, context: OperationContext): string {
  const { source } = geography;
  if (source.kind === 'embedded') return source.name ?? 'This geography';
  return loadedSet(geography, context)?.name ?? GEOGRAPHY_NAMES[source.id];
}

/** The project with `match` in place of its match settings and its rows keyed again. */
function rematched(project: StudioProject, match: GeographyMatch): StudioProject {
  const geography = requireGeography(project);
  return prepareProject({ ...project, geography: { ...geography, match } }, project.recipe);
}

/** `match` with these ignored places, leaving `ignore` out when there are none. */
function withIgnored(match: GeographyMatch, ignore: string[]): GeographyMatch {
  const { ignore: _previous, ...rest } = match;
  return ignore.length ? { ...rest, ignore } : rest;
}

/**
 * The place columns for `loaded`: the column that matches most of its places, else the current
 * ones the set can read, else the first column.
 * @throws {OperationRefusedError} When the map has no column to match on.
 */
function matchColumnsFor(project: StudioProject, map: GeoMapSpec, loaded: LoadedGeography) {
  const candidates = placeColumns(map);
  const suggested = suggestMatchColumns(map.data, candidates, featureIndex(loaded.geo));
  if (suggested.length) return suggested;
  const current = (project.geography?.match?.columns ?? [])
    .filter((column) => candidates.includes(column))
    .slice(0, loaded.keyParts);
  if (current.length) return current;
  const [first] = candidates;
  if (first === undefined)
    throw new OperationRefusedError('A map needs a column of places and a column of values.');
  return [first];
}

function setGeography(
  project: StudioProject,
  id: BundledGeographyId,
  context: OperationContext,
): StudioProject {
  const map = requireMap(project);
  if (!keyedOnRegions(map))
    throw new OperationRefusedError('Choose Choropleth map first to give this map a geography.');
  const loaded = context.geography?.(id);
  if (!loaded) throw new OperationRefusedError(NOT_LOADED);
  const columns = matchColumnsFor(project, map, loaded);
  const geography: GeographyRef = { source: { kind: 'bundled', id }, match: { columns } };
  return attachGeography({ ...project, geography }, loaded);
}

function setMatchColumns(
  project: StudioProject,
  columns: string[],
  context: OperationContext,
): StudioProject {
  const geography = requireGeography(project);
  const map = requireMap(project);
  const missing = columns.find((column) => !placeColumns(map).includes(column));
  if (missing !== undefined)
    throw new OperationRefusedError(
      `There is no “${missing}” column in the map data. Choose a column of places.`,
    );
  const keyParts =
    geography.source.kind === 'embedded' ? 1 : loadedSet(geography, context)?.keyParts;
  if (columns.length > 1 && keyParts === 1)
    throw new OperationRefusedError(
      `${setName(geography, context)} matches places on one column. Choose one place column.`,
    );
  return rematched(project, { ...geography.match, columns });
}

/**
 * @throws {OperationRefusedError} When the boundaries are not attached or, for a bundled map,
 * not loaded in the context, or the set has no feature `featureId`.
 */
function assignRegion(
  project: StudioProject,
  { place, featureId }: { place: string; featureId: string },
  context: OperationContext,
): StudioProject {
  const match = requireMatch(project);
  const geography = requireGeography(project);
  const bundledMissing = geography.source.kind === 'bundled' && !loadedSet(geography, context);
  if (bundledMissing || needsGeography(project)) throw new OperationRefusedError(NOT_LOADED);
  const regions = featureIndex(requireMap(project).geo).features;
  if (!regions.some(({ id }) => id === featureId))
    throw new OperationRefusedError(`That region is not in ${setName(geography, context)}.`);
  // The matcher checks ignore before assign, so an assigned place must stop being ignored.
  const assigned = { ...match, assign: { ...match.assign, [place]: featureId } };
  const ignore = (match.ignore ?? []).filter((ignored) => ignored !== place);
  return rematched(project, withIgnored(assigned, ignore));
}

function ignorePlaces(
  project: StudioProject,
  { places, ignored }: { places: string[]; ignored: boolean },
): StudioProject {
  const match = requireMatch(project);
  const current = match.ignore ?? [];
  const ignore = ignored
    ? [...current, ...places.filter((place) => !current.includes(place))]
    : current.filter((place) => !places.includes(place));
  return rematched(project, withIgnored(match, ignore));
}

/**
 * @throws {OperationRefusedError} For a text measure, breaks out of order, or a midpoint on a
 * palette that is not diverging.
 */
function setColorScale(project: StudioProject, model: ColorScaleModel): StudioProject {
  const map = requireMap(project);
  const color = map.encoding.color;
  if (color?.type !== 'quantitative')
    throw new OperationRefusedError('Choose a numeric map measure to set its color scale.');
  if (model.mode === 'stepped' && model.method === 'custom') {
    if (model.breaks.some((value, index) => index > 0 && value <= (model.breaks[index - 1] ?? 0)))
      throw new OperationRefusedError('Put the breaks in ascending order.');
  } else if (model.midpoint !== undefined) {
    const scheme = color.scale?.scheme;
    if (scheme === undefined || !Object.hasOwn(DIVERGING_PALETTES, scheme))
      throw new OperationRefusedError('Choose a diverging palette before setting a midpoint.');
  }
  return { ...project, spec: writeColorScale(map, model) };
}

/** The name the report shows for `featureId` on `project`'s map, or the id itself. */
function regionName(project: StudioProject, featureId: string): string {
  const map = mapOf(project.spec);
  const region = map && featureIndex(map.geo).features.find(({ id }) => id === featureId);
  return region?.name ?? featureId;
}

function placesLabel(places: string[], ignored: boolean): string {
  const [only] = places;
  const named = places.length === 1 ? `“${only}”` : `${places.length} places`;
  return ignored ? `Leave ${named} off the map` : `Put ${named} back on the map`;
}

function colorScaleLabel(model: ColorScaleModel): string {
  if (model.mode === 'continuous') return 'Color the map on a continuous scale';
  if (model.method === 'custom')
    return `Color the map in ${model.breaks.length + 1} steps at custom breaks`;
  return `Color the map in ${model.classes} ${model.method} steps`;
}

function columnsLabel(columns: string[]): string {
  return `Match map places by ${columns.join(' and ')}`;
}

/** Every operation in this area, in the order the registry lists them. */
export const mapOperations = [
  defineOperation({
    name: 'map.setGeography',
    callInput: callInput<{ id: BundledGeographyId }>(),
    parse: (input) => readOneOf(input, 'id', BUNDLED_GEOGRAPHY_IDS),
    label: (id) => `Change the map to ${GEOGRAPHY_NAMES[id]}`,
    run: setGeography,
  }),
  defineOperation({
    name: 'map.setMatchColumns',
    callInput: callInput<{ columns: string[] }>(),
    parse: readMatchColumns,
    label: columnsLabel,
    run: setMatchColumns,
  }),
  defineOperation({
    name: 'map.assignRegion',
    callInput: callInput<{ place: string; featureId: string }>(),
    parse: (input) => ({
      place: readString(input, 'place'),
      featureId: readString(input, 'featureId'),
    }),
    label: ({ place, featureId }, _before, after) =>
      `Match “${place}” to ${regionName(after, featureId)}`,
    run: assignRegion,
  }),
  defineOperation({
    name: 'map.ignorePlace',
    callInput: callInput<{ places: string[]; ignored: boolean }>(),
    parse: (input) => ({ places: readPlaces(input), ignored: readBoolean(input, 'ignored') }),
    label: ({ places, ignored }) => placesLabel(places, ignored),
    run: ignorePlaces,
  }),
  defineOperation({
    name: 'map.setColorScale',
    callInput: callInput<ColorScaleCall>(),
    parse: readColorScaleInput,
    label: colorScaleLabel,
    run: setColorScale,
  }),
] as const satisfies readonly AnyOperationDef[];
