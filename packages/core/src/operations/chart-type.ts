/**
 * Operations for choosing a gallery type or the first buildable suggestion. Choosing a map type
 * also names its geography and matches the rows to its regions; choosing any other type takes a
 * map's matched regions out again.
 */
import { CHART_TYPE_LABELS, type ChartTypeId, deriveChartType } from '../chart-type';
import { autoAssign, profileColumns, readAssignment } from '../chart-types/assign';
import { choroplethPlaceColumns } from '../chart-types/maps';
import { CHART_TYPES, chartTypeDef } from '../chart-types/registry';
import { suggestChartTypes } from '../chart-types/suggest';
import { placedSymbols } from '../chart-types/symbol-map';
import type { ChartTypeDef, ColumnAssignment, RoleId } from '../chart-types/types';
import { CompositionError, encodingRows } from '../composition';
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
import { buildColumnAssignment, columnInputSpec } from './columns';
import {
  callInput,
  defineOperation,
  type FieldPath,
  readColumnNames,
  readObject,
  readOneOf,
  readOptional,
} from './define';
import { notLoaded } from './map-input';
import { type AnyOperationDef, type OperationContext, OperationRefusedError } from './types';

const ROLE_IDS: readonly RoleId[] = ['labels', 'values', 'end', 'groupBy', 'x', 'y', 'size'];
const TYPE_IDS: readonly ChartTypeId[] = [...CHART_TYPES.map((def) => def.id), 'map', 'custom'];
/** The gallery types drawn on a geography, which `chartType.choose` builds from a loaded set. */
const MAP_TYPE_IDS: readonly ChartTypeId[] = ['choropleth', 'symbolMap'];
/** The refusal for a map type chosen with no geography, listing the ids a caller can send. */
const CHOOSE_GEOGRAPHY = `Choose a geography for the map: set “geography” to ${orList(BUNDLED_GEOGRAPHY_IDS)}.`;

/** What `chartType.choose` was asked for. */
interface ChooseRequest {
  type: ChartTypeId;
  assignment?: ColumnAssignment;
  /** The bundled set a map type is drawn on; ignored for any other type. */
  geography?: BundledGeographyId;
}

function readColumnAssignment(input: unknown): ColumnAssignment {
  const assigned = readObject(input, 'assignment');
  const assignment: ColumnAssignment = {};
  for (const role of ROLE_IDS) {
    if (Object.hasOwn(assigned, role))
      assignment[role] = readColumnNames(input, ['assignment', role]);
  }
  return assignment;
}

function readGeographyId(input: unknown, field: FieldPath): BundledGeographyId {
  return readOneOf(input, field, BUNDLED_GEOGRAPHY_IDS);
}

function bundledIdOf(project: StudioProject): BundledGeographyId | undefined {
  const source = project.geography?.source;
  return source?.kind === 'bundled' ? source.id : undefined;
}

/**
 * The project with no geography, and, when its map is joined to matched regions, no key on
 * `Region id`, no points standing on it and rows without the column, so the next build reads only
 * the author's columns. Every build makes its own points layer, so none is lost.
 */
function withoutMatchedRegions(project: StudioProject): StudioProject {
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
 * `def` built from the project's columns, assigned automatically unless `assignment` is given.
 * @throws {OperationRefusedError} When the columns do not fit the type or cannot build it.
 */
function build(
  project: StudioProject,
  def: ChartTypeDef,
  context: OperationContext,
  assignment?: ColumnAssignment,
): StudioProject {
  const inputSpec = columnInputSpec(project);
  const profile = profileColumns(inputSpec);
  const reason = def.fits(profile);
  if (reason) throw new OperationRefusedError(reason);
  const columns =
    assignment ??
    autoAssign(def, profile, encodingRows(inputSpec), readAssignment(project.spec, project.recipe));
  try {
    return buildColumnAssignment(project, def, columns, context);
  } catch (cause) {
    if (!(cause instanceof CompositionError)) throw cause;
    throw new OperationRefusedError(cause.message, { cause });
  }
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
 * The map type `def` on the named geography, or the one the project already names, with the
 * match recorded on the project when it places anything on regions, and the rows keyed to them.
 * `choose` never gets here for a map type on the geography it already names, so the author's
 * match is never reset.
 * @throws {OperationRefusedError} When no geography is named, the operation context has not
 * loaded it, the table has no rows, or the columns cannot make a map.
 */
function buildMap(
  project: StudioProject,
  def: ChartTypeDef,
  context: OperationContext,
  geography: BundledGeographyId | undefined,
): StudioProject {
  const id = geography ?? bundledIdOf(project);
  if (!id) throw new OperationRefusedError(CHOOSE_GEOGRAPHY);
  const loaded = context.geography?.(id);
  if (!loaded) throw new OperationRefusedError(notLoaded(id));
  const source = { kind: 'bundled', id } as const;
  const named = { ...withoutMatchedRegions(project), geography: { source } };
  // A table's columns are read from its rows, so with none `fits` would wrongly say it lacks columns.
  if (columnInputSpec(named).data.length === 0) throw new OperationRefusedError(NO_ROWS);
  const built = onKeptRegions(project, build(named, def, context), loaded);
  const match = matchFor(project, built, named, loaded);
  const recorded = match ? { source, match } : { source };
  return prepareProject({ ...built, geography: recorded }, built.recipe);
}

/** True when the project already is the requested type, on the requested geography if any. */
function alreadyChosen(project: StudioProject, { type, geography }: ChooseRequest): boolean {
  if (deriveChartType(project.spec) !== type) return false;
  return geography === undefined || geography === bundledIdOf(project);
}

/**
 * The project as the requested type, or the same project when nothing would change.
 * A map type has no Columns roles, so its `assignment` is ignored, as `geography` is for any
 * other type.
 * @throws {OperationRefusedError} When the type is not in the gallery or cannot be built, or a
 * map's geography is not named or not loaded.
 * @throws {Error} When a build fails unexpectedly.
 */
function choose(
  project: StudioProject,
  request: ChooseRequest,
  context: OperationContext,
): StudioProject {
  const def = chartTypeDef(request.type);
  if (!def) throw new OperationRefusedError('Choose a chart type from the gallery.');
  const isMap = MAP_TYPE_IDS.includes(request.type);
  const asked = isMap
    ? { ...request, assignment: undefined }
    : { ...request, geography: undefined };
  if (asked.assignment === undefined && alreadyChosen(project, asked)) return project;
  if (isMap) return buildMap(project, def, context, asked.geography);
  return build(withoutMatchedRegions(project), def, context, asked.assignment);
}

function firstSuggestion(project: StudioProject, context: OperationContext): StudioProject {
  const inputSpec = columnInputSpec(project);
  const profile = profileColumns(inputSpec);
  for (const type of suggestChartTypes(profile)) {
    const def = chartTypeDef(type)!;
    const assignment = autoAssign(
      def,
      profile,
      encodingRows(inputSpec),
      readAssignment(project.spec, project.recipe),
    );
    try {
      return choose(project, { type, assignment }, context);
    } catch (cause) {
      if (!(cause instanceof OperationRefusedError)) throw cause;
    }
  }
  throw new OperationRefusedError('Choose a chart type.');
}

/**
 * The chart type operations in registry order.
 * @throws {OperationInputError} When an input has an unknown type, geography or invalid assignment.
 * @throws {OperationRefusedError} When the requested type cannot be built, or a map names no
 * geography, or names one the context has not loaded.
 * @throws {Error} When a build fails unexpectedly.
 */
export const chartTypeOperations = [
  defineOperation({
    name: 'chartType.choose',
    callInput: callInput<ChooseRequest>(),
    parse: (input): ChooseRequest => ({
      type: readOneOf(input, 'type', TYPE_IDS),
      assignment: readOptional(input, 'assignment', readColumnAssignment),
      geography: readOptional(input, 'geography', readGeographyId),
    }),
    label: ({ type }) =>
      `Change chart type to ${chartTypeDef(type)?.name ?? CHART_TYPE_LABELS[type]}`,
    run: (project, request, context) => choose(project, request, context),
  }),
  defineOperation({
    name: 'chartType.applyFirstSuggestion',
    callInput: callInput<Record<string, never>>(),
    parse(input) {
      readObject(input, []);
      return {};
    },
    label: (_input, _before, after) =>
      `Change chart type to ${chartTypeDef(deriveChartType(after.spec))?.name}`,
    run: (project, _input, context) => firstSuggestion(project, context),
  }),
] as const satisfies readonly AnyOperationDef[];
