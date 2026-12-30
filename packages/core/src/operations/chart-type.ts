/**
 * Operations for choosing a gallery type or the first buildable suggestion. Choosing a map type
 * also names its geography and matches the rows to its regions; choosing any other type takes a
 * map's matched regions out again.
 */
import { CHART_TYPE_LABELS, type ChartTypeId, deriveChartType } from '../chart-type';
import { autoAssign, profileColumns, readAssignment } from '../chart-types/assign';
import { carryTableSettings } from '../chart-types/carry-over';
import { CHART_TYPES, chartTypeDef } from '../chart-types/registry';
import { restoreChart, savedChart } from '../chart-types/saved-chart';
import { suggestChartTypes } from '../chart-types/suggest';
import { switchNotice } from '../chart-types/switch-notice';
import { type Coordinates, symbolColumns } from '../chart-types/symbol-map';
import type { ChartTypeDef, ColumnAssignment, RoleId } from '../chart-types/types';
import { SeveralValuesError, severalValuesChoices } from '../chart-types/value-column';
import { CompositionError, encodingRows } from '../composition';
import { BUNDLED_GEOGRAPHY_IDS, type BundledGeographyId } from '../geography/types';
import type { StudioProject } from '../project';
import { buildMap, bundledIdOf, MAP_TYPE_IDS, withoutMatchedRegions } from './chart-type-map';
import { buildColumnAssignment, columnInputSpec } from './columns';
import {
  callInput,
  defineOperation,
  type FieldPath,
  readColumnNames,
  readObject,
  readOneOf,
  readOptional,
  readString,
} from './define';
import { atStartingHeight } from './layout';
import { checkedCoordinates } from './map-coordinates';
import { type AnyOperationDef, type OperationContext, OperationRefusedError } from './types';

const ROLE_IDS: readonly RoleId[] = ['labels', 'values', 'end', 'groupBy', 'x', 'y', 'size'];
const TYPE_IDS: readonly ChartTypeId[] = [...CHART_TYPES.map((def) => def.id), 'map', 'custom'];

/** What `chartType.choose` was asked for. */
interface ChooseRequest {
  type: ChartTypeId;
  assignment?: ColumnAssignment;
  /** The bundled set a map type is drawn on; ignored for any other type. */
  geography?: BundledGeographyId;
  /**
   * The latitude and longitude columns a symbol map is placed by, for a table whose columns are
   * not named for them or name two pairs; ignored for any other type.
   */
  coordinates?: Coordinates;
}

function readCoordinates(input: unknown): Coordinates {
  return {
    latitude: readString(input, ['coordinates', 'latitude']),
    longitude: readString(input, ['coordinates', 'longitude']),
  };
}

/**
 * The symbol map type built on `coordinates`, checked against the table: it fits whatever names
 * the columns have, and its build places the symbols by them.
 * @throws {OperationRefusedError} When a column is missing, read as text, or given for both.
 */
function placedOn(def: ChartTypeDef, project: StudioProject, coordinates: Coordinates) {
  const chosen = checkedCoordinates(symbolColumns(columnInputSpec(project)), coordinates);
  return {
    ...def,
    fits: () => undefined,
    build: (spec, assignment, built) =>
      def.build(spec, assignment, { ...built, coordinates: chosen }),
  } satisfies ChartTypeDef;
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

/**
 * `def` built from the project's columns, assigned automatically unless `assignment` is given.
 * @throws {SeveralValuesError} When only Group by is missing and several Values could replace it.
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
  const previous = savedChart(project) ?? project;
  const keep = readAssignment(previous.spec, previous.recipe);
  if (previous !== project && keep.values) {
    const numbers = new Set(
      profile.columns.filter((column) => column.type === 'number').map((column) => column.field),
    );
    keep.values = keep.values.filter((value) => numbers.has(value));
  }
  const columns = assignment ?? autoAssign(def, profile, encodingRows(inputSpec), keep);
  try {
    return buildColumnAssignment(project, def, columns, context);
  } catch (cause) {
    if (!(cause instanceof CompositionError)) throw cause;
    const choices = severalValuesChoices(project, def, profile, columns);
    if (choices) throw new SeveralValuesError(choices, { cause });
    throw new OperationRefusedError(cause.message, { cause });
  }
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
    : { ...request, geography: undefined, coordinates: undefined };
  const rebuilds = asked.assignment !== undefined || asked.coordinates !== undefined;
  if (!rebuilds && alreadyChosen(project, asked)) return project;
  const built = isMap
    ? buildMap(project, request.type, context, asked.geography, (named) =>
        build(
          named,
          request.type === 'symbolMap' && asked.coordinates
            ? placedOn(def, named, asked.coordinates)
            : def,
          context,
        ),
      )
    : build(withoutMatchedRegions(project), def, context, asked.assignment);
  const restored =
    project.tableSettings?.chart && !asked.assignment && !isMap
      ? restoreChart(project, built)
      : carryTableSettings(project, built);
  return atStartingHeight(project, restored, context.newChartHeight);
}

function firstSuggestion(project: StudioProject, context: OperationContext): StudioProject {
  const inputSpec = columnInputSpec(project);
  const profile = profileColumns(inputSpec);
  const keep = readAssignment(project.spec, project.recipe);
  const rows = encodingRows(inputSpec);
  for (const type of suggestChartTypes(profile, undefined, rows, keep)) {
    const def = chartTypeDef(type)!;
    const assignment = autoAssign(def, profile, rows, keep);
    try {
      return choose(
        project,
        { type, assignment: type === 'table' ? undefined : assignment },
        context,
      );
    } catch (cause) {
      if (!(cause instanceof OperationRefusedError)) throw cause;
    }
  }
  throw new OperationRefusedError('Choose a chart type.');
}

function withSwitchNotice(before: StudioProject, project: StudioProject) {
  const notice = switchNotice(before, project.spec, false, project.recipe);
  return notice ? { project, notice } : project;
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
      coordinates: readOptional(input, 'coordinates', readCoordinates),
    }),
    label: ({ type }) =>
      `Change chart type to ${chartTypeDef(type)?.name ?? CHART_TYPE_LABELS[type]}`,
    run: (project, request, context) =>
      withSwitchNotice(project, choose(project, request, context)),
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
    run: (project, _input, context) => withSwitchNotice(project, firstSuggestion(project, context)),
  }),
] as const satisfies readonly AnyOperationDef[];
