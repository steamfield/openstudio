/** Puts loaded boundaries into a map project and prepares its rows again. Pure. */
import type { StudioProject } from '../project';
import type { LoadedGeography } from './types';

/**
 * The project with `spec.geo` taken from `loaded`, keeping the project's own `geo.zoom` and
 * `geo.focus`, and its rows prepared again so they carry region keys. Never mutates `project`.
 * @throws {ProjectFormatError} When `loaded` is a different geography from the one the project
 * names, or the project is a chart or a table.
 */
export function attachGeography(_project: StudioProject, _loaded: LoadedGeography): StudioProject {
  throw new Error('not implemented');
}
