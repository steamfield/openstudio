/**
 * Reads `project.geography` and moves a bundled map between its saved form, which names its
 * boundaries without carrying them, and its attached form. Pure.
 */
import type { DataRow, GeoMapSpec } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '../errors';
import type { StudioProject } from '../project';
import { isPlainObject, isStringList } from '../project-format/fields';
import { mapOf } from '../spec-kind';
import { isUnattached, keyedOnRegions, pointsShareMapRows } from './predicates';
import {
  BUNDLED_GEOGRAPHY_IDS,
  type BundledGeographyId,
  type GeographyRef,
  REGION_KEY_FIELD,
  UNATTACHED_TOPOLOGY,
} from './types';
import { cut } from './wording';

const GEOGRAPHY_KEYS = ['source', 'match'];
const BUNDLED_SOURCE_KEYS = ['kind', 'id'];
const EMBEDDED_SOURCE_KEYS = ['kind', 'name'];
const MATCH_KEYS = ['columns', 'assign', 'ignore'];

/** A match reads one place column, or two for a place and its parent (county and state). */
const MAX_MATCH_COLUMNS = 2;

/** The refusal for a `geography` field at `path` that is not what it must be. */
function fieldRefusal(path: string, requirement: string): ProjectFormatError {
  return new ProjectFormatError(`The project's "${path}" field must ${requirement}.`);
}

/**
 * Refuses the first key of `value` that is not in `known`.
 * @throws {ProjectFormatError} Naming the field at `path` and the unknown key.
 */
function checkKnownKeys(value: Record<string, unknown>, known: string[], path: string): void {
  const unknown = Object.keys(value).find((key) => !known.includes(key));
  if (unknown !== undefined)
    throw new ProjectFormatError(`The project's "${path}" field has an unknown key "${unknown}".`);
}

/** The refusal for a saved bundled id this version does not ship, naming it as the file has it. */
function unknownGeography(id: string): string {
  return `This map uses the geography “${cut(id, 40)}”, which this version does not have. Update OpenStudio to open it.`;
}

function isBundledId(value: unknown): value is BundledGeographyId {
  return BUNDLED_GEOGRAPHY_IDS.some((id) => id === value);
}

/**
 * Checks `geography.source`: a bundled id this version ships, or an embedded set with an optional name.
 * @throws {ProjectFormatError} Naming the source field that is wrong, or naming the bundled id this
 * version does not have.
 */
function checkSource(source: unknown): void {
  if (!isPlainObject(source)) throw fieldRefusal('geography.source', 'be an object');
  if (source.kind === 'bundled') {
    checkKnownKeys(source, BUNDLED_SOURCE_KEYS, 'geography.source');
    if (typeof source.id !== 'string') throw fieldRefusal('geography.source.id', 'be text');
    if (!isBundledId(source.id)) throw new ProjectFormatError(unknownGeography(source.id));
    return;
  }
  if (source.kind !== 'embedded')
    throw fieldRefusal('geography.source.kind', 'be "bundled" or "embedded"');
  checkKnownKeys(source, EMBEDDED_SOURCE_KEYS, 'geography.source');
  if (source.name !== undefined && typeof source.name !== 'string')
    throw fieldRefusal('geography.source.name', 'be text');
}

function isPlaceAssignment(value: unknown): boolean {
  return isPlainObject(value) && Object.values(value).every((id) => typeof id === 'string');
}

/**
 * Checks `geography.match`: one or two place columns, then optional assignments and ignored places.
 * @throws {ProjectFormatError} Naming the match field that is wrong.
 */
function checkMatch(match: unknown): void {
  if (!isPlainObject(match)) throw fieldRefusal('geography.match', 'be an object');
  checkKnownKeys(match, MATCH_KEYS, 'geography.match');
  const { columns, assign, ignore } = match;
  if (!isStringList(columns) || columns.length === 0 || columns.length > MAX_MATCH_COLUMNS)
    throw fieldRefusal('geography.match.columns', 'list one or two column names');
  if (assign !== undefined && !isPlaceAssignment(assign))
    throw fieldRefusal('geography.match.assign', 'map each place to a feature id');
  if (ignore !== undefined && !isStringList(ignore))
    throw fieldRefusal('geography.match.ignore', 'be a list of places');
}

/**
 * Checks a saved `geography` value and returns it typed.
 * @throws {ProjectFormatError} With a sentence naming the field that is wrong, or, for an unknown
 * bundled id, "This map uses the geography “<id>”, which this version does not have. Update
 * OpenStudio to open it."
 */
export function checkGeography(value: unknown): GeographyRef {
  if (!isPlainObject(value)) throw fieldRefusal('geography', 'be an object');
  checkKnownKeys(value, GEOGRAPHY_KEYS, 'geography');
  checkSource(value.source);
  if (value.match !== undefined) checkMatch(value.match);
  return value as unknown as GeographyRef;
}

/** The bundled geography a project names, or undefined when it names an embedded one or none. */
function bundledId(project: StudioProject): BundledGeographyId | undefined {
  const source = project.geography?.source;
  return source?.kind === 'bundled' ? source.id : undefined;
}

/**
 * True when prepare derives the map's `Region id` values from its match settings, so the saved
 * rows need not carry them.
 */
function derivesRegionKeys(project: StudioProject): boolean {
  return keyedOnRegions(project.spec) && project.geography?.match !== undefined;
}

/** `rows` without their `Region id` values, which prepare writes again from the match settings. */
function withoutRegionKeys(rows: DataRow[]): DataRow[] {
  return rows.map(({ [REGION_KEY_FIELD]: _key, ...row }) => row);
}

/**
 * The `geo` settings bound to a bundled set's geometry: the set always supplies them when it is
 * attached, and the saved form never carries them. Every other setting belongs to the project.
 */
const GEOMETRY_SETTINGS: ReadonlySet<string> = new Set([
  'features',
  'objectKey',
  'fitObjectKey',
  'detailLayers',
  'insets',
]);

/** True for a `geo` key that is bound to the boundary geometry rather than set by the author. */
export function isGeometrySetting(key: string): boolean {
  return GEOMETRY_SETTINGS.has(key);
}

/** A bundled map's `geo` as saved: placeholder boundaries and none of the other geometry-bound keys. */
function savedGeo(geo: GeoMapSpec['geo']): GeoMapSpec['geo'] {
  // Rebuilding in order keeps `features` in its place, so an attached and an unattached project
  // serialize to the same text.
  const kept = Object.entries(geo).flatMap(([key, value]): [string, unknown][] => {
    if (key === 'features') return [[key, UNATTACHED_TOPOLOGY]];
    return isGeometrySetting(key) ? [] : [[key, value]];
  });
  return Object.fromEntries(kept) as Partial<GeoMapSpec['geo']> as GeoMapSpec['geo'];
}

/**
 * True when `a` and `b` save to the same text: the same document, whatever boundaries either has
 * attached. Compares by identity first, so the common case costs nothing.
 */
export function sameSavedForm(a: StudioProject, b: StudioProject): boolean {
  return (
    a === b ||
    JSON.stringify(withoutBundledGeometry(a)) === JSON.stringify(withoutBundledGeometry(b))
  );
}

/**
 * True when `after` is `before` with its waiting boundaries attached and nothing else changed:
 * what a finished load does to the open map, which is no edit.
 */
export function isAttachedCopy(before: StudioProject, after: StudioProject): boolean {
  const waiting = needsGeography(before);
  return (
    waiting !== undefined &&
    needsGeography(after) === undefined &&
    after.geography?.source.kind === 'bundled' &&
    after.geography.source.id === waiting &&
    sameSavedForm(before, after)
  );
}

/**
 * A map's points as saved: empty when they draw the map's own rows, which prepare copies back
 * on load, else their own rows, without `Region id` when prepare derives it.
 */
function savedPoints(map: GeoMapSpec, geography: GeographyRef | undefined, derived: boolean) {
  if (!map.points) return {};
  if (pointsShareMapRows(map, geography)) return { points: { ...map.points, data: [] } };
  return derived ? { points: { ...map.points, data: withoutRegionKeys(map.points.data) } } : {};
}

/**
 * The project as it is saved: a bundled map's `geo.features` replaced by `UNATTACHED_TOPOLOGY`
 * and its other geometry-bound `geo` keys (`objectKey`, `fitObjectKey`, `detailLayers`, `insets`)
 * removed, a map whose keys come from matching (bundled or embedded) written without `Region id`
 * in its rows, and a symbol map's points written without the rows they share with the map, so
 * the file carries the table once and its saved text does not depend on whether the boundaries
 * were attached. Any other project is returned as it is. Never mutates `project`.
 */
export function withoutBundledGeometry(project: StudioProject): StudioProject {
  const map = mapOf(project.spec);
  const bundled = bundledId(project) !== undefined;
  const derived = derivesRegionKeys(project);
  const shared = map !== null && pointsShareMapRows(map, project.geography);
  if (!map || (!bundled && !derived && !shared)) return project;
  const geo = bundled ? savedGeo(map.geo) : map.geo;
  const data = derived ? withoutRegionKeys(map.data) : map.data;
  return {
    ...project,
    spec: { ...map, data, geo, ...savedPoints(map, project.geography, derived) },
  };
}

/** The bundled geography a map is waiting for, or undefined when its boundaries are attached or it names none. */
export function needsGeography(project: StudioProject): BundledGeographyId | undefined {
  const map = mapOf(project.spec);
  if (!map || !isUnattached(map.geo.features)) return undefined;
  return bundledId(project);
}
