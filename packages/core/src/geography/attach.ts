/**
 * Puts loaded boundaries into a map project and prepares its rows again, for one project or for
 * a whole undo history. Pure.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '../errors';
import type { HistoryEntry, NamedHistory } from '../history';
import { prepareProject, type StudioProject } from '../project';
import { mapOf } from '../spec-kind';
import { isGeometrySetting, needsGeography } from './reference';
import type { GeographyLookup, LoadedGeography } from './types';

type Geo = GeoMapSpec['geo'];

/** Settings the catalog never fills: how readers zoom and what the map opens on are the author's. */
const AUTHOR_ONLY_SETTINGS = new Set(['zoom', 'focus']);

/** `geo`'s entries without the ones bound to the boundary geometry, in their order. */
function settingsOf(geo: Geo): [string, unknown][] {
  return Object.entries(geo).filter(([key]) => !isGeometrySetting(key));
}

/** `loaded`'s geometry-bound entries, which always come from the set being drawn. */
function geometryOf(loaded: LoadedGeography): [string, unknown][] {
  return Object.entries(loaded.geo).filter(([key]) => isGeometrySetting(key));
}

/**
 * The map's `geo` drawn on `loaded`: the set's geometry (`features`, `objectKey`, `fitObjectKey`,
 * `detailLayers`, `insets`), every other setting the project has kept as the project has it, and
 * the set's own settings filling only what the project leaves unset. Every kept setting and
 * `features` stay in the project's order, so the attached and saved forms serialize alike.
 */
function keptSettingsGeo(map: GeoMapSpec, loaded: LoadedGeography): Geo {
  const own = Object.entries(map.geo).flatMap(([key, value]): [string, unknown][] => {
    if (key === 'features') return [[key, loaded.geo.features]];
    return isGeometrySetting(key) ? [] : [[key, value]];
  });
  const filled = settingsOf(loaded.geo).filter(
    ([key]) => !AUTHOR_ONLY_SETTINGS.has(key) && !Object.hasOwn(map.geo, key),
  );
  const geometry = geometryOf(loaded).filter(([key]) => key !== 'features');
  return Object.fromEntries([...own, ...filled, ...geometry]) as Partial<Geo> as Geo;
}

/**
 * The loaded set's geo settings with the reader-facing `zoom` and `focus` the author chose for
 * this map: what a map moved to another set draws with, so no setting from the old set survives.
 */
function catalogGeoWithOwnView(map: GeoMapSpec, loaded: LoadedGeography): Geo {
  const { zoom: _loadedZoom, focus: _loadedFocus, ...settings } = loaded.geo;
  const { zoom, focus } = map.geo;
  return {
    ...settings,
    ...(zoom === undefined ? {} : { zoom }),
    ...(focus === undefined ? {} : { focus }),
  };
}

/**
 * The map spec of `project`, checked against `loaded`.
 * @throws {Error} When the project is a chart or a table, or `loaded` is a different geography
 * from the one the project names: callers check both first, so either is a bug.
 */
function mapFor(project: StudioProject, loaded: LoadedGeography): GeoMapSpec {
  const map = mapOf(project.spec);
  if (!map) {
    const kind = 'type' in project.spec ? project.spec.type : 'chart';
    throw new Error(`attachGeography was given a ${kind} project; it attaches only to a map.`);
  }
  const source = project.geography?.source;
  const namedId = source?.kind === 'bundled' ? source.id : undefined;
  if (loaded.id === undefined || loaded.id !== namedId)
    throw new Error(
      `attachGeography was given the ${loaded.id ?? 'uploaded'} set for a map that names ${namedId ?? 'no bundled set'}.`,
    );
  return map;
}

/**
 * The project with `loaded`'s boundaries attached and its rows prepared again so they carry
 * region keys. The set supplies what is bound to its geometry; every other `geo` setting the
 * project has (an author's projection, say) is kept, and the set fills only the ones it lacks,
 * never `zoom` or `focus`. So attaching never changes the project's saved text. Never mutates
 * `project`.
 * @throws {Error} When the project is a chart or a table, or `loaded` is a different geography
 * from the one the project names: callers check both first, so either is a bug.
 * @throws {ProjectFormatError} When the project's recipe no longer prepares (from `prepareProject`).
 * @throws {TypeError} When a recipe cell cannot be converted to text, as `prepareProject` throws.
 */
export function attachGeography(project: StudioProject, loaded: LoadedGeography): StudioProject {
  const map = mapFor(project, loaded);
  const attached = { ...project, spec: { ...map, geo: keptSettingsGeo(map, loaded) } };
  return prepareProject(attached, project.recipe);
}

/**
 * The project moved onto another set, `loaded`, which it already names: the set's geometry and
 * settings replace the previous set's, keeping only the author's `zoom` and `focus`, and the rows
 * are prepared again. A US projection never survives a move to the world.
 * @throws {Error} As {@link attachGeography}.
 * @throws {ProjectFormatError} When the project's recipe no longer prepares.
 * @throws {TypeError} When a recipe cell cannot be converted to text.
 */
export function moveToGeography(project: StudioProject, loaded: LoadedGeography): StudioProject {
  const map = mapFor(project, loaded);
  const moved = { ...project, spec: { ...map, geo: catalogGeoWithOwnView(map, loaded) } };
  return prepareProject(moved, project.recipe);
}

/** What {@link attachHistory} did: the history, and why a project waiting for a set stayed so. */
export interface AttachedHistory {
  history: NamedHistory;
  /** The first refusal that left a project unattached, for the caller to log once. */
  failure?: ProjectFormatError;
}

/**
 * `history` with every project in it (present, past and future) that waits for a set `lookup`
 * holds given its boundaries, keeping labels and the open edit group; `history` itself when none
 * changes. A project whose recipe no longer prepares stays unattached, a valid state, and its
 * refusal is returned once in `failure`.
 * @throws {Error} When attaching hits a bug rather than a refusal; see {@link attachGeography}.
 */
export function attachHistory(history: NamedHistory, lookup: GeographyLookup): AttachedHistory {
  let failure: ProjectFormatError | undefined;
  const attached = (project: StudioProject): StudioProject => {
    const id = needsGeography(project);
    const loaded = id === undefined ? undefined : lookup(id);
    if (!loaded) return project;
    try {
      return attachGeography(project, loaded);
    } catch (cause) {
      if (!(cause instanceof ProjectFormatError)) throw cause;
      failure ??= cause;
      return project;
    }
  };
  const entry = (item: HistoryEntry): HistoryEntry => {
    const project = attached(item.project);
    return project === item.project ? item : { ...item, project };
  };
  const present = attached(history.present);
  const past = history.past.map(entry);
  const future = history.future.map(entry);
  const changed =
    present !== history.present ||
    past.some((item, index) => item !== history.past[index]) ||
    future.some((item, index) => item !== history.future[index]);
  const next = changed ? { ...history, past, present, future } : history;
  return failure ? { history: next, failure } : { history: next };
}
