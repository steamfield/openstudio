/**
 * Operations that change a map's geography, how its places match regions, and its color scale
 * (RFC 08): `map.setGeography`, `map.setMatchColumns`, `map.assignRegion` and `map.ignorePlace`,
 * then `map.setColorScale` and `map.setSymbols` from their own modules. The registry imports this list;
 * add an operation here and nowhere else. Every match change prepares the rows again, so the
 * `Region id` keys always follow the settings.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { moveToGeography } from '../geography/attach';
import { featureIndex } from '../geography/feature-index';
import { suggestMatchColumns } from '../geography/match';
import { isSymbolMap, keyedOnRegions } from '../geography/predicates';
import { needsGeography } from '../geography/reference';
import {
  BUNDLED_GEOGRAPHY_IDS,
  BUNDLED_GEOGRAPHY_NAMES,
  type BundledGeographyId,
  type GeographyMatch,
  type GeographyRef,
  type LoadedGeography,
} from '../geography/types';
import { cut, groupedCount } from '../geography/wording';
import { prepareProject, type StudioProject } from '../project';
import { mapOf } from '../spec-kind';
import { callInput, defineOperation, readBoolean, readOneOf, readString } from './define';
import { setColorScaleOperation } from './map-color-scale';
import {
  noSuchColumn,
  notAMap,
  notLoaded,
  placeColumns,
  readMatchColumns,
  readPlaces,
} from './map-input';
import { setSymbolsOperation } from './map-symbols';
import { type AnyOperationDef, type OperationContext, OperationRefusedError } from './types';

const NO_GEOGRAPHY =
  'This map has no geography to match places to. Choose Choropleth map to give it one.';

function requireMap(project: StudioProject): GeoMapSpec {
  const map = mapOf(project.spec);
  if (!map) throw new OperationRefusedError(notAMap(project));
  return map;
}

/** @throws {OperationRefusedError} On a chart, or on a map that names no geography (a legacy map). */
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
  return loadedSet(geography, context)?.name ?? BUNDLED_GEOGRAPHY_NAMES[source.id];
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
  const matched = keyedOnRegions(map);
  if (!matched && !isSymbolMap(map))
    throw new OperationRefusedError('Choose Choropleth map first to give this map a geography.');
  const loaded = context.geography?.(id);
  if (!loaded) throw new OperationRefusedError(notLoaded(id));
  const source = { kind: 'bundled', id } as const;
  // Symbols placed by coordinates match no places, so the new set needs no match.
  const geography: GeographyRef = matched
    ? { source, match: { columns: matchColumnsFor(project, map, loaded) } }
    : { source };
  return moveToGeography({ ...project, geography }, loaded);
}

function setMatchColumns(
  project: StudioProject,
  columns: string[],
  context: OperationContext,
): StudioProject {
  const geography = requireGeography(project);
  const map = requireMap(project);
  const { latitude, longitude } = map.points ?? {};
  if (isSymbolMap(map) && !keyedOnRegions(map) && latitude && longitude)
    throw new OperationRefusedError(
      `Symbols are placed by ${latitude.field} and ${longitude.field}, so the map matches no places. Place symbols on regions first.`,
    );
  const available = placeColumns(map);
  const missing = columns.find((column) => !available.includes(column));
  if (missing !== undefined) throw new OperationRefusedError(noSuchColumn(missing, available));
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
  const { source } = geography;
  const waitingFor =
    source.kind === 'bundled' && !loadedSet(geography, context)
      ? source.id
      : needsGeography(project);
  if (waitingFor) throw new OperationRefusedError(notLoaded(waitingFor));
  const regions = featureIndex(requireMap(project).geo).features;
  if (!regions.some(({ id }) => id === featureId))
    throw new OperationRefusedError(
      `${setName(geography, context)} has no region “${cut(featureId, 40)}”. Use an id from the match report's candidates.`,
    );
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

/** The name the report shows for `featureId` on `project`'s map, or the id itself. */
function regionName(project: StudioProject, featureId: string): string {
  const map = mapOf(project.spec);
  const region = map && featureIndex(map.geo).features.find(({ id }) => id === featureId);
  return region?.name ?? featureId;
}

function placesLabel(places: string[], ignored: boolean): string {
  const [only] = places;
  const named = places.length === 1 ? `“${only}”` : `${groupedCount(places.length)} places`;
  return ignored ? `Leave ${named} off the map` : `Put ${named} back on the map`;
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
    label: (id) => `Change the map to ${BUNDLED_GEOGRAPHY_NAMES[id]}`,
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
  setColorScaleOperation,
  setSymbolsOperation,
] as const satisfies readonly AnyOperationDef[];
