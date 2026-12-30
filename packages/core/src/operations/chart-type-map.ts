/**
 * How `chartType.choose` builds a map type: it names the geography, matches the rows to its
 * regions, and takes a map's matched regions out again before any other type is built.
 */
import type { ChartTypeId } from '../chart-type';
import { choroplethPlaceColumns } from '../chart-types/maps';
import { placedSymbols } from '../chart-types/symbol-map';
import { visibleFields } from '../composition';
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
import { withSavedSetting } from '../refine/saved-settings';
import { mapOf } from '../spec-kind';
import { columnInputSpec } from './columns';
import { notLoaded } from './map-input';
import { withRowIdentity } from './row-identity';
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
 * The match a map built on set `id` records: the project's own when it already matches places on
 * that set, so switching between map types keeps the author's columns, assignments and ignored
 * places; else, for a map that places anything on regions, the place columns the set suggests.
 * A symbol map placed by coordinates keeps the author's match unread, for when its symbols go
 * back on regions, and gets none suggested.
 */
function matchFor(
  previous: StudioProject,
  built: StudioProject,
  named: StudioProject,
  loaded: LoadedGeography,
): GeographyMatch | undefined {
  const kept = loaded.id && keptMatch(previous, loaded.id);
  if (kept || !keyedOnRegions(built.spec)) return kept;
  return { columns: choroplethPlaceColumns(columnInputSpec(named), loaded) };
}

/** A hand match is meaningful only for its own boundaries and place columns. */
export function keptMatch(
  project: StudioProject,
  id: BundledGeographyId,
): GeographyMatch | undefined {
  if (bundledIdOf(project) === id) return project.geography?.match;
  const table = project.tableSettings?.geography;
  const saved =
    table?.source.kind === 'bundled' && table.source.id === id
      ? table.match
      : project.refineSettings?.matches?.[id];
  if (!saved) return;
  const fields = visibleFields(columnInputSpec(project));
  return saved.columns.every((field) => fields.includes(field)) ? saved : undefined;
}

/** Remember only hand edits. Automatic matches are recomputed from the current rows. */
export function rememberMatches(project: StudioProject, id: BundledGeographyId): StudioProject {
  const geography = project.geography ?? project.tableSettings?.geography;
  const matches = { ...project.refineSettings?.matches };
  if (geography?.source.kind === 'bundled' && geography.source.id !== id) {
    const match = geography.match;
    if (match && (match.assign || match.ignore)) matches[geography.source.id] = match;
  }
  delete matches[id];
  return withSavedSetting(project, 'matches', Object.keys(matches).length ? matches : undefined);
}

/** True when `project` is a symbol map whose symbols stand on matched regions. */
function symbolsOnRegions(project: StudioProject): boolean {
  return isSymbolMap(project.spec) && keyedOnRegions(project.spec);
}

/**
 * The built project, with a symbol map's points moved onto regions when the project it replaces
 * is a symbol map on regions, so a change of set keeps where symbols stand. Otherwise the build's
 * placement stands: by coordinates when the table has them (so a symbol map that went to a
 * choropleth comes back where its coordinates put it), on regions when it does not.
 */
function onKeptRegions(previous: StudioProject, built: StudioProject): StudioProject {
  const map = mapOf(built.spec);
  if (!map?.points || !isSymbolMap(map) || keyedOnRegions(map) || !symbolsOnRegions(previous))
    return built;
  return { ...built, spec: { ...map, ...placedSymbols(map, map.points, undefined) } };
}

/**
 * The map type `type` that `buildType` builds, on the named geography or the one the project
 * already names, with the match recorded on the project (see `matchFor`) and the rows keyed to
 * regions when it places anything on them. A symbol map's rows get an identity when they have
 * none. `choose` never gets here for a map type on the geography it already names, so the
 * author's match is never reset.
 * @throws {OperationRefusedError} When no geography is named, the operation context has not
 * loaded it, the table has no rows, or the columns cannot make a map.
 */
export function buildMap(
  project: StudioProject,
  type: ChartTypeId,
  context: OperationContext,
  geography: BundledGeographyId | undefined,
  buildType: (named: StudioProject) => StudioProject,
): StudioProject {
  const id = geography ?? bundledIdOf(project);
  if (!id) throw new OperationRefusedError(CHOOSE_GEOGRAPHY);
  const loaded = context.geography?.(id);
  if (!loaded) throw new OperationRefusedError(notLoaded(id));
  const source = { kind: 'bundled', id } as const;
  const unmatched = {
    ...withoutMatchedRegions(rememberMatches(project, id)),
    geography: { source },
  };
  // A symbol map keys its rows on their identity, never on a column that places them.
  const named = type === 'symbolMap' ? withRowIdentity(unmatched, context) : unmatched;
  // A table's columns are read from its rows, so with none `fits` would wrongly say it lacks columns.
  if (columnInputSpec(named).data.length === 0) throw new OperationRefusedError(NO_ROWS);
  const built = onKeptRegions(project, buildType(named));
  const match = matchFor(project, built, named, loaded);
  const recorded = match ? { source, match } : { source };
  return prepareProject({ ...built, geography: recorded }, built.recipe);
}
