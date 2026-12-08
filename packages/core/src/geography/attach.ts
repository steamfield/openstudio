/** Puts loaded boundaries into a map project and prepares its rows again. Pure. */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '../errors';
import { prepareProject, type StudioProject } from '../project';
import { mapOf } from '../spec-kind';
import type { LoadedGeography } from './types';

/**
 * The loaded set's geo settings with the reader-facing `zoom` and `focus` the author chose for
 * this map, which belong to the project and not to the boundary set.
 */
function geoWithOwnView(map: GeoMapSpec, loaded: LoadedGeography): GeoMapSpec['geo'] {
  const { zoom: _loadedZoom, focus: _loadedFocus, ...settings } = loaded.geo;
  const { zoom, focus } = map.geo;
  return {
    ...settings,
    ...(zoom === undefined ? {} : { zoom }),
    ...(focus === undefined ? {} : { focus }),
  };
}

/**
 * The project with `spec.geo` taken from `loaded`, keeping the project's own `geo.zoom` and
 * `geo.focus`, and its rows prepared again so they carry region keys. Never mutates `project`.
 * @throws {ProjectFormatError} When `loaded` is a different geography from the one the project
 * names, the project is a chart or a table, or its recipe no longer prepares (from `prepareProject`).
 * @throws {TypeError} When a recipe cell cannot be converted to text, as `prepareProject` throws.
 */
export function attachGeography(project: StudioProject, loaded: LoadedGeography): StudioProject {
  const map = mapOf(project.spec);
  if (!map) throw new ProjectFormatError('Boundaries can only be attached to a map.');
  const source = project.geography?.source;
  const namedId = source?.kind === 'bundled' ? source.id : undefined;
  if (loaded.id === undefined || loaded.id !== namedId)
    throw new ProjectFormatError(
      `These boundaries are ${loaded.name}, which is not the geography this map uses.`,
    );
  const attached = { ...project, spec: { ...map, geo: geoWithOwnView(map, loaded) } };
  return prepareProject(attached, project.recipe);
}
