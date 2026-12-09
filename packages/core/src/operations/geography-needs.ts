/**
 * Which bundled boundary set an operation call cannot run without: the one place that says so, for
 * the editor and the server to load before they apply a call. It mirrors the operations whose
 * `run` reads `context.geography`: `chartType.choose` building a map type (choropleth or symbol
 * map), `map.setGeography`, `map.setMatchColumns`, `map.assignRegion`, and `map.setSymbols`
 * moving symbols onto regions, which matches places to suggest the place column. Every other
 * `map.setSymbols` call runs without it. (`columns.set` also passes the set to a build,
 * but maps have no Columns roles, so it never builds one.) Every other call runs on a map whose
 * boundaries are not attached.
 */
import { deriveChartType } from '../chart-type';
import { keyedOnRegions } from '../geography/predicates';
import { BUNDLED_GEOGRAPHY_IDS, type BundledGeographyId } from '../geography/types';
import type { StudioProject } from '../project';
import { isPlainObject } from '../project-format/fields';
import type { OperationCall } from './types';

/** The gallery types `chartType.choose` builds on a loaded set. */
const MAP_TYPES: readonly unknown[] = ['choropleth', 'symbolMap'];

/** Operations that read the set the project already names. */
const READS_PROJECT_SET: readonly string[] = ['map.setMatchColumns', 'map.assignRegion'];

function isBundledId(value: unknown): value is BundledGeographyId {
  return BUNDLED_GEOGRAPHY_IDS.some((id) => id === value);
}

function projectSet(project: StudioProject): BundledGeographyId | undefined {
  const source = project.geography?.source;
  return source?.kind === 'bundled' ? source.id : undefined;
}

/** The set `chartType.choose` builds a map on, or undefined when it builds none or changes nothing. */
function chosenMapSet(project: StudioProject, input: Record<string, unknown>) {
  if (!MAP_TYPES.includes(input.type)) return undefined;
  const named = isBundledId(input.geography) ? input.geography : undefined;
  const current = projectSet(project);
  // The same type on the same set returns the project unchanged, as `chartType.choose` does.
  const unchanged =
    deriveChartType(project.spec) === input.type && (named === undefined || named === current);
  return unchanged ? undefined : (named ?? current);
}

/**
 * The bundled set `call` needs loaded to run on `project`, or undefined when it runs without one.
 * An input that names no valid set needs none: the operation refuses it with its own sentence.
 */
export function geographyNeededBy(
  project: StudioProject,
  call: OperationCall,
): BundledGeographyId | undefined {
  const input = isPlainObject(call.input) ? call.input : {};
  if (call.name === 'chartType.choose') return chosenMapSet(project, input);
  if (call.name === 'map.setGeography') return isBundledId(input.id) ? input.id : undefined;
  if (READS_PROJECT_SET.includes(call.name)) return projectSet(project);
  if (call.name === 'map.setSymbols') return symbolsOnRegionsSet(project, input);
  return undefined;
}

/**
 * The set `map.setSymbols` matches places on when it moves symbols from coordinates to regions,
 * or undefined when it moves nothing there (they already stand on regions, or it changes only
 * how they look).
 */
function symbolsOnRegionsSet(project: StudioProject, input: Record<string, unknown>) {
  if (input.place !== 'regions' || keyedOnRegions(project.spec)) return undefined;
  return projectSet(project);
}
