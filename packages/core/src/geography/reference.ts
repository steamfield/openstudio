/**
 * Reads `project.geography` and moves a bundled map between its saved form, which names its
 * boundaries without carrying them, and its attached form. Pure.
 */
import { ProjectFormatError } from '../errors';
import type { StudioProject } from '../project';
import { isPlainObject, isStringList } from '../project-format/fields';
import { mapOf } from '../spec-kind';
import {
  BUNDLED_GEOGRAPHY_IDS,
  type BundledGeographyId,
  type GeographyRef,
  UNATTACHED_TOPOLOGY,
} from './types';

const GEOGRAPHY_KEYS = ['source', 'match'];
const BUNDLED_SOURCE_KEYS = ['kind', 'id'];
const EMBEDDED_SOURCE_KEYS = ['kind', 'name'];
const MATCH_KEYS = ['columns', 'assign', 'ignore'];

/** A match reads one place column, or two for a place and its parent (county and state). */
const MAX_MATCH_COLUMNS = 2;

/** The marker `UNATTACHED_TOPOLOGY` puts in a saved map's `geo.features`. */
const UNATTACHED_OBJECT = 'unattached';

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

function isBundledId(value: unknown): value is BundledGeographyId {
  return BUNDLED_GEOGRAPHY_IDS.some((id) => id === value);
}

/**
 * Checks `geography.source`: a bundled id this version ships, or an embedded set with an optional name.
 * @throws {ProjectFormatError} Naming the source field that is wrong, or saying the bundled id is unknown.
 */
function checkSource(source: unknown): void {
  if (!isPlainObject(source)) throw fieldRefusal('geography.source', 'be an object');
  if (source.kind === 'bundled') {
    checkKnownKeys(source, BUNDLED_SOURCE_KEYS, 'geography.source');
    if (!isBundledId(source.id))
      throw new ProjectFormatError('This map uses a geography this version does not have.');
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
 * @throws {ProjectFormatError} With a sentence naming the field that is wrong, or "This map uses a
 * geography this version does not have." for an unknown bundled id.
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
 * The project as it is saved: a bundled map's `geo.features` replaced by `UNATTACHED_TOPOLOGY` and
 * its `geo.detailLayers` removed. Any other project is returned as it is. Never mutates `project`.
 */
export function withoutBundledGeometry(project: StudioProject): StudioProject {
  const map = mapOf(project.spec);
  if (!map || bundledId(project) === undefined) return project;
  // Spreading `rest` keeps `features` in its place, so an attached and an unattached project
  // serialize to the same text.
  const { detailLayers: _detailLayers, ...rest } = map.geo;
  return { ...project, spec: { ...map, geo: { ...rest, features: UNATTACHED_TOPOLOGY } } };
}

/** Whether `features` is the saved placeholder rather than real boundaries. */
function isUnattached(features: unknown): boolean {
  return (
    isPlainObject(features) &&
    isPlainObject(features.objects) &&
    features.objects[UNATTACHED_OBJECT] !== undefined
  );
}

/** The bundled geography a map is waiting for, or undefined when its boundaries are attached or it names none. */
export function needsGeography(project: StudioProject): BundledGeographyId | undefined {
  const map = mapOf(project.spec);
  if (!map || !isUnattached(map.geo.features)) return undefined;
  return bundledId(project);
}
