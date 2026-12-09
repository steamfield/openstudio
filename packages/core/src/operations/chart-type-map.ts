/**
 * How `chartType.choose` builds a map type: it names the geography, matches the rows to its
 * regions, and takes a map's matched regions out again before any other type is built.
 */
import type { ChartTypeId } from '../chart-type';
import { choroplethPlaceColumns } from '../chart-types/maps';
import { placedSymbols } from '../chart-types/symbol-map';
import { NO_ROWS } from '../geography/data-checks/value-checks';
import { isSymbolMap, keyedOnRegions } from '../geography/predicates';
import {
  BUNDLED_GEOGRAPHY_IDS,
  type BundledGeographyId,
  type GeographyMatch,
  type LoadedGeography,
  REGION_KEY_FIELD,
} from '../geography/types';
import { orList } from '../geography/wording';
import { prepareProject, type StudioProject } from '../project';
import { mapOf } from '../spec-kind';
import { columnInputSpec } from './columns';
import { notLoaded } from './map-input';
import { type OperationContext, OperationRefusedError } from './types';

/** The gallery types drawn on a geography, which `chartType.choose` builds from a loaded set. */
export const MAP_TYPE_IDS: readonly ChartTypeId[] = ['choropleth', 'symbolMap'];
/** The refusal for a map type chosen with no geography, listing the ids a caller can send. */
const CHOOSE_GEOGRAPHY = `Choose a geography for the map: set “geography” to ${orList(BUNDLED_GEOGRAPHY_IDS)}.`;

/** The bundled set the project names, or undefined. */
export function bundledIdOf(project: StudioProject): BundledGeographyId | undefined {
  const source = project.geography?.source;
  return source?.kind === 'bundled' ? source.id : undefined;
}

/**
 * The project with no geography, and, when its map is joined to matched regions, no key on
 * `Region id`, no points standing on it and rows without the column, so the next build reads only
 * the author's columns. Every build makes its own points layer, so none is lost.
 */
export function withoutMatchedRegions(project: StudioProject): StudioProject {
  const { geography: _geography, ...unmatched } = project;
  const map = mapOf(project.spec);
  if (!map || !keyedOnRegions(map)) return unmatched;
  const { key, ...unkeyed } = map.encoding;
  const encoding = key?.field === REGION_KEY_FIELD ? unkeyed : map.encoding;
  const { points: _points, ...withoutPoints } = map;
  const data = map.data.map(({ [REGION_KEY_FIELD]: _region, ...row }) => row);
  return { ...unmatched, spec: { ...withoutPoints, encoding, data } };
}

/**
 * The match a map built on set `id` records: none when it places nothing on regions (a symbol
 * map placed by coordinates), the project's own when it already matches places on that set (so
 * switching between map types keeps the author's fixes), else the place columns the set suggests.
 */
function matchFor(
  previous: StudioProject,
  built: StudioProject,
  named: StudioProject,
  loaded: LoadedGeography,
): GeographyMatch | undefined {
  if (!keyedOnRegions(built.spec)) return undefined;
  return (
    keptMatch(previous, loaded) ?? {
      columns: choroplethPlaceColumns(columnInputSpec(named), loaded),
    }
  );
}

/** The project's match when it already matches places on `loaded`, else undefined. */
function keptMatch(project: StudioProject, loaded: LoadedGeography): GeographyMatch | undefined {
  const match = project.geography?.match;
  return match && bundledIdOf(project) === loaded.id ? match : undefined;
}

/**
 * The built project, with a symbol map's points moved onto regions when the project it replaces
 * already matched places on that set, so the author's match keeps drawing the symbols. A build
 * from a table with coordinates places them by coordinates otherwise.
 */
function onKeptRegions(
  previous: StudioProject,
  built: StudioProject,
  loaded: LoadedGeography,
): StudioProject {
  const map = mapOf(built.spec);
  if (!map?.points || !isSymbolMap(map) || keyedOnRegions(map) || !keptMatch(previous, loaded))
    return built;
  return { ...built, spec: { ...map, ...placedSymbols(map, map.points, undefined) } };
}

/**
 * The map type that `buildType` builds, on the named geography or the one the project already
 * names, with the match recorded on the project when it places anything on regions, and the rows
 * keyed to them. `choose` never gets here for a map type on the geography it already names, so
 * the author's match is never reset.
 * @throws {OperationRefusedError} When no geography is named, the operation context has not
 * loaded it, the table has no rows, or the columns cannot make a map.
 */
export function buildMap(
  project: StudioProject,
  context: OperationContext,
  geography: BundledGeographyId | undefined,
  buildType: (named: StudioProject) => StudioProject,
): StudioProject {
  const id = geography ?? bundledIdOf(project);
  if (!id) throw new OperationRefusedError(CHOOSE_GEOGRAPHY);
  const loaded = context.geography?.(id);
  if (!loaded) throw new OperationRefusedError(notLoaded(id));
  const source = { kind: 'bundled', id } as const;
  const named = { ...withoutMatchedRegions(project), geography: { source } };
  // A table's columns are read from its rows, so with none `fits` would wrongly say it lacks columns.
  if (columnInputSpec(named).data.length === 0) throw new OperationRefusedError(NO_ROWS);
  const built = onKeptRegions(project, buildType(named), loaded);
  const match = matchFor(project, built, named, loaded);
  const recorded = match ? { source, match } : { source };
  return prepareProject({ ...built, geography: recorded }, built.recipe);
}
