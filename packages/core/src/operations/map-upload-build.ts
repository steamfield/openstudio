/**
 * What `map.uploadGeography` does to a project: builds a map of the asked type on the uploaded
 * shapes, or moves a map of that type onto them, keeping the hand matches whose regions the new
 * shapes still have and saying which it dropped. Also the place columns an upload matches on,
 * which the upload dialog counts with, so the dialog and the result agree.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { deriveChartType } from '../chart-type';
import { profileColumns } from '../chart-types/assign';
import { choroplethPlaceColumns } from '../chart-types/maps';
import { chartTypeDef } from '../chart-types/registry';
import type { ChartTypeDef } from '../chart-types/types';
import { CompositionError } from '../composition';
import { NO_ROWS } from '../geography/data-checks/value-checks';
import { featureIndex } from '../geography/feature-index';
import { matchRegions, suggestMatchColumns } from '../geography/match';
import { keyedOnRegions } from '../geography/predicates';
import type { GeographyMatch, GeographyRef, LoadedGeography } from '../geography/types';
import { andList } from '../geography/wording';
import { prepareProject, type StudioProject } from '../project';
import { mapOf } from '../spec-kind';
import { withoutMatchedRegions } from './chart-type-map';
import { buildColumnAssignment, columnInputSpec } from './columns';
import { atStartingHeight } from './layout';
import { placeColumns } from './map-input';
import { withRowIdentity } from './row-identity';
import { type NoticedProject, type OperationContext, OperationRefusedError } from './types';

/** The map types an upload can make or keep. */
export type UploadMapType = 'choropleth' | 'symbolMap';

/** A map's `geo` on uploaded shapes, as the upload operation writes it. */
export type UploadedGeo = GeoMapSpec['geo'];

/** True when `project` is already a map of `type`, which an upload moves rather than rebuilds. */
export function isMapOfType(project: StudioProject, type: UploadMapType): boolean {
  return deriveChartType(project.spec) === type;
}

/** The uploaded set as the map builds read a loaded one: one place column, no catalog id. */
function uploadedSet(name: string, geo: UploadedGeo): LoadedGeography {
  return { name, geo, keyParts: 1 };
}

/**
 * The place column an upload on `geo` matches: for a map of `type` already, the column the new
 * shapes suggest, else the map's own one column, else its first column; for any other chart, the
 * column a new map of `type` would pick. Empty when the table has no columns.
 */
export function uploadPlaceColumns(
  project: StudioProject,
  type: UploadMapType,
  geo: UploadedGeo,
): string[] {
  const map = mapOf(project.spec);
  if (!map || !isMapOfType(project, type))
    return choroplethPlaceColumns(columnInputSpec(project), uploadedSet('', geo));
  const candidates = placeColumns(map);
  const suggested = suggestMatchColumns(map.data, candidates, featureIndex(geo));
  if (suggested.length) return suggested;
  const current = (project.geography?.match?.columns ?? []).filter((column) =>
    candidates.includes(column),
  );
  if (current.length === 1) return current;
  return candidates.slice(0, 1);
}

/**
 * True when some of the table's places match `geo`'s regions by its `idField` alone, read from the
 * place column `uploadPlaceColumns` picks: the test for a field the author could key the table on.
 */
export function keysSomePlace(
  project: StudioProject,
  type: UploadMapType,
  geo: UploadedGeo,
): boolean {
  const [column] = uploadPlaceColumns(project, type, geo);
  if (column === undefined) return false;
  const rows = columnInputSpec(project).data;
  return matchRegions(rows, { columns: [column] }, featureIndex(geo)).report.matched.length > 0;
}

/** `def` whose build draws on `loaded` rather than on a set from the operation context. */
function builtOn(def: ChartTypeDef, loaded: LoadedGeography): ChartTypeDef {
  return {
    ...def,
    build: (spec, assignment) => def.build(spec, assignment, { geography: loaded }),
  };
}

/**
 * A new map of `type` on `loaded`, from a chart, a table or a map of the other type.
 * @throws {OperationRefusedError} When the table has no rows or its columns cannot make the map.
 */
export function buildUploadedMap(
  project: StudioProject,
  type: UploadMapType,
  source: GeographyRef['source'],
  loaded: LoadedGeography,
  context: OperationContext,
): StudioProject {
  const def = chartTypeDef(type);
  if (!def) throw new Error(`The ${type} chart type is not registered.`);
  const unmatched = { ...withoutMatchedRegions(project), geography: { source } };
  const named = type === 'symbolMap' ? withRowIdentity(unmatched, context) : unmatched;
  const input = columnInputSpec(named);
  if (input.data.length === 0) throw new OperationRefusedError(NO_ROWS);
  const reason = def.fits(profileColumns(input));
  if (reason) throw new OperationRefusedError(reason);
  let built: StudioProject;
  try {
    built = buildColumnAssignment(named, builtOn(def, loaded), {}, context);
  } catch (cause) {
    if (!(cause instanceof CompositionError)) throw cause;
    throw new OperationRefusedError(cause.message, { cause });
  }
  const columns = keyedOnRegions(built.spec) ? choroplethPlaceColumns(input, loaded) : [];
  const geography = columns.length ? { source, match: { columns } } : { source };
  const map = prepareProject({ ...built, geography }, built.recipe);
  return atStartingHeight(project, map, context.newChartHeight);
}

/** A hand match the new file cannot keep: the place as the author matched it, and its region. */
interface DroppedMatch {
  place: string;
  region: string;
}

/** The hand matches of `match` whose region `geo` still has, and the ones whose region it lacks. */
function keptHandMatches(match: GeographyMatch, before: GeoMapSpec, geo: UploadedGeo) {
  const ids = new Set(featureIndex(geo).features.map(({ id }) => id));
  const names = new Map(featureIndex(before.geo).features.map(({ id, name }) => [id, name]));
  const entries = Object.entries(match.assign ?? {});
  const assign = Object.fromEntries(entries.filter(([, id]) => ids.has(id)));
  const dropped: DroppedMatch[] = entries
    .filter(([, id]) => !ids.has(id))
    .map(([place, id]) => ({ place, region: names.get(id) ?? id }));
  return { assign, dropped };
}

/**
 * The sentence for hand matches dropped because their regions are not in the new file `fileName`:
 * the places the author matched, the regions, and that Undo brings them back.
 */
function droppedNotice(dropped: readonly DroppedMatch[], fileName: string): string {
  const places = andList(dropped.map(({ place }) => place));
  const regions = andList([...new Set(dropped.map(({ region }) => region))]);
  if (dropped.length === 1)
    return `${places} was matched to ${regions}, which is not in ${fileName}, so it is unmatched again. Undo brings it back.`;
  return `${places} were matched to ${regions}, which are not in ${fileName}, so they are unmatched again. Undo brings them back.`;
}

/**
 * `project`'s map of its own type moved onto uploaded `geo`: the shapes replace the old set's,
 * keeping only the author's `zoom` and `focus`; places match again on the upload's place column,
 * keeping the ignored places and the hand matches whose regions the shapes still have. A symbol
 * map placed by coordinates keeps its match settings unread. With a notice when hand matches
 * were dropped.
 */
export function movedToUpload(
  project: StudioProject,
  type: UploadMapType,
  source: GeographyRef['source'],
  geo: UploadedGeo,
): StudioProject | NoticedProject {
  const map = mapOf(project.spec);
  if (!map) throw new Error('movedToUpload was given a project that is not a map.');
  const { zoom, focus } = map.geo;
  const view = {
    ...(zoom === undefined ? {} : { zoom }),
    ...(focus === undefined ? {} : { focus }),
  };
  const moved = { ...project, spec: { ...map, geo: { ...geo, ...view } } };
  const previous = project.geography?.match;
  if (!keyedOnRegions(map)) {
    const geography = previous ? { source, match: previous } : { source };
    return prepareProject({ ...moved, geography }, project.recipe);
  }
  const { assign, dropped } = previous
    ? keptHandMatches(previous, map, geo)
    : { assign: {}, dropped: [] };
  const match: GeographyMatch = {
    columns: uploadPlaceColumns(project, type, geo),
    ...(Object.keys(assign).length ? { assign } : {}),
    ...(previous?.ignore?.length ? { ignore: previous.ignore } : {}),
  };
  const result = prepareProject({ ...moved, geography: { source, match } }, project.recipe);
  const fileName = source.kind === 'embedded' && source.name ? source.name : 'the new file';
  return dropped.length ? { project: result, notice: droppedNotice(dropped, fileName) } : result;
}
