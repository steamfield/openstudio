/** Operations for choosing a gallery type or the first buildable suggestion. */
import { CHART_TYPE_LABELS, type ChartTypeId, deriveChartType } from '../chart-type';
import { autoAssign, profileColumns, readAssignment } from '../chart-types/assign';
import { carryOver } from '../chart-types/carry-over';
import { CHART_TYPES, chartTypeDef } from '../chart-types/registry';
import { suggestChartTypes } from '../chart-types/suggest';
import type { ColumnAssignment, RoleId } from '../chart-types/types';
import { CompositionError, encodingRows } from '../composition';
import { type StudioProject, updateSpec } from '../project';
import { buildColumnAssignment, columnInputSpec } from './columns';
import {
  callInput,
  defineOperation,
  readColumnNames,
  readObject,
  readOneOf,
  readOptional,
} from './define';
import { type AnyOperationDef, type OperationContext, OperationRefusedError } from './types';

const ROLE_IDS: readonly RoleId[] = ['labels', 'values', 'end', 'groupBy', 'x', 'y', 'size'];
const TYPE_IDS: readonly ChartTypeId[] = [...CHART_TYPES.map((def) => def.id), 'map', 'custom'];

function readColumnAssignment(input: unknown): ColumnAssignment {
  const assigned = readObject(input, 'assignment');
  const assignment: ColumnAssignment = {};
  for (const role of ROLE_IDS) {
    if (Object.hasOwn(assigned, role))
      assignment[role] = readColumnNames(input, ['assignment', role]);
  }
  return assignment;
}

function choose(
  project: StudioProject,
  type: ChartTypeId,
  context: OperationContext,
  assignment?: ColumnAssignment,
): StudioProject {
  const def = chartTypeDef(type);
  if (!def) throw new OperationRefusedError('Choose a chart type from the gallery.');
  if (assignment === undefined && deriveChartType(project.spec) === type) return project;
  const inputSpec = columnInputSpec(project);
  const profile = profileColumns(inputSpec);
  const reason = def.fits(profile);
  if (reason) throw new OperationRefusedError(reason);
  const columns =
    assignment ??
    autoAssign(def, profile, encodingRows(inputSpec), readAssignment(project.spec, project.recipe));
  try {
    const next = buildColumnAssignment(project, def, columns, context);
    return updateSpec(next, carryOver(project.spec, next.spec));
  } catch (cause) {
    if (!(cause instanceof CompositionError)) throw cause;
    throw new OperationRefusedError(cause.message, { cause });
  }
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
      return choose(project, type, context, assignment);
    } catch (cause) {
      if (!(cause instanceof OperationRefusedError)) throw cause;
    }
  }
  throw new OperationRefusedError('Choose a chart type.');
}

/**
 * The chart type operations in registry order.
 * @throws {OperationInputError} When an input has an unknown type or invalid assignment.
 * @throws {OperationRefusedError} When the requested type cannot be built.
 * @throws {Error} When a build fails unexpectedly.
 */
export const chartTypeOperations = [
  defineOperation({
    name: 'chartType.choose',
    callInput: callInput<{ type: ChartTypeId; assignment?: ColumnAssignment }>(),
    parse: (input) => ({
      type: readOneOf(input, 'type', TYPE_IDS),
      assignment: readOptional(input, 'assignment', readColumnAssignment),
    }),
    label: ({ type }) =>
      `Change chart type to ${chartTypeDef(type)?.name ?? CHART_TYPE_LABELS[type]}`,
    run: (project, { type, assignment }, context) => choose(project, type, context, assignment),
  }),
  defineOperation({
    name: 'chartType.applyFirstSuggestion',
    callInput: callInput<Record<string, never>>(),
    parse(input) {
      readObject(input, []);
      return {};
    },
    label: (_input, project) =>
      `Change chart type to ${chartTypeDef(firstSuggestion(project, { now: () => 0, newId: () => '' }).chartType)?.name}`,
    run: (project, _input, context) => firstSuggestion(project, context),
  }),
] as const satisfies readonly AnyOperationDef[];
