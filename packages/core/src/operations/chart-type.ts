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
import type { ChartTypeDef, ColumnAssignment, RoleId } from '../chart-types/types';
import { CompositionError, encodingRows } from '../composition';
import { NO_ROWS } from '../geography/data-checks/value-checks';
import { keyedOnRegions } from '../geography/predicates';
import {
  BUNDLED_GEOGRAPHY_IDS,
  type BundledGeographyId,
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
const MAP_TYPE_IDS: readonly ChartTypeId[] = ['choropleth'];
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
 * The project with no geography, and, when its map is keyed on matched regions, no key on
 * `Region id` and rows without the column, so the next build reads only the author's columns.
 */
function withoutMatchedRegions(project: StudioProject): StudioProject {
  const { geography: _geography, ...unmatched } = project;
  const map = mapOf(project.spec);
  if (!map || !keyedOnRegions(map)) return unmatched;
  const { key: _key, ...encoding } = map.encoding;
  const data = map.data.map(({ [REGION_KEY_FIELD]: _region, ...row }) => row);
  return { ...unmatched, spec: { ...map, encoding, data } };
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
 * The map type `def` on the named geography, or the one the project already names, with the
 * match recorded on the project and the rows keyed to their regions. `choose` never gets here for
 * a choropleth on the geography it already names, so the author's match is never reset.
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
  const built = build(named, def, context);
  const match = { columns: choroplethPlaceColumns(columnInputSpec(named), loaded) };
  return prepareProject({ ...built, geography: { source, match } }, built.recipe);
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
