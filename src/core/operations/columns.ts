/** Operations for assigning columns to the current chart type's roles. */
import type { ChartSpec, FacetChannel } from '@opendata-ai/openchart-core';
import { deriveChartType, markOf } from '../chart-type';
import { checkAssignment, profileColumns, readAssignment } from '../chart-types/assign';
import { groupChannel, keyEncoding } from '../chart-types/build-base';
import { carryOver } from '../chart-types/carry-over';
import { chartTypeDef } from '../chart-types/registry';
import type { ChartTypeDef, ColumnAssignment, RoleId } from '../chart-types/types';
import { assertCompositionObservations, CompositionError, encodingRows } from '../composition';
import { prepareProject, type StudioProject, updateSpec } from '../project';
import { withColumnsStack } from '../recipe/columns-stack';
import type { StackRecipeStep } from '../recipe/stack';
import type { RecipeStep } from '../recipe/types';
import { chartOf, type SupportedSpec } from '../spec-kind';
import { callInput, defineOperation, readBoolean, readColumnNames, readOneOf } from './define';
import { type AnyOperationDef, type OperationContext, OperationRefusedError } from './types';

const ROLE_IDS = ['labels', 'values', 'end', 'groupBy', 'x', 'y', 'size'] as const;

function assignedStack(project: StudioProject): StackRecipeStep | undefined {
  const values = readAssignment(project.spec, project.recipe).values;
  if ((values?.length ?? 0) < 2) return undefined;
  return project.recipe.find(
    (step): step is StackRecipeStep => step.kind === 'stack' && step.owner === 'columns',
  );
}

function preparedForBuild(project: StudioProject, recipe: RecipeStep[]): SupportedSpec {
  // Preparing a table avoids checking the old encodings against a different row shape.
  const table = chartTypeDef('table')!.build(project.spec, {});
  const prepared = prepareProject({ ...project, spec: table }, recipe).spec;
  const rows = { data: prepared.data, fields: prepared.fields };
  const chart = chartOf(project.spec);
  if (!chart) return prepared;
  const next: ChartSpec = { ...chart, ...rows };
  const { key: _key, ...encoding } = chart.encoding;
  next.encoding = { ...encoding, ...keyEncoding(prepared) };
  return next;
}

function facetChannel(spec: SupportedSpec, field: string): FacetChannel {
  const { sort, ...channel } = groupChannel(spec, field);
  return {
    ...channel,
    type: channel.type === 'ordinal' ? 'ordinal' : 'nominal',
    ...(sort === 'ascending' || sort === 'descending' || sort === null ? { sort } : {}),
  };
}

function withFacet(spec: SupportedSpec, field: string | undefined): SupportedSpec {
  const chart = chartOf(spec);
  if (!chart) return spec;
  const next: ChartSpec = { ...chart };
  next.encoding = { ...chart.encoding };
  if (field) next.encoding.facet = facetChannel(chart, field);
  else delete next.encoding.facet;
  return next;
}

/**
 * Reads assignable rows before the recognized Columns stack, retaining authored transforms.
 * @throws {Error} When preceding recipe steps cannot prepare their rows.
 */
export function columnInputSpec(project: StudioProject): SupportedSpec {
  const stack = assignedStack(project);
  return stack
    ? preparedForBuild(project, project.recipe.slice(0, project.recipe.indexOf(stack)))
    : project.spec;
}

function availableHeading(base: string, taken: ReadonlySet<string>): string {
  let heading = base;
  for (let suffix = 2; taken.has(heading); suffix++) heading = `${base} ${suffix}`;
  return heading;
}

function valuesStack(
  project: StudioProject,
  columns: string[],
  context: OperationContext,
): StackRecipeStep {
  const current = assignedStack(project);
  const inputSpec = columnInputSpec(project);
  const taken = new Set([
    ...project.source.flatMap(Object.keys),
    ...inputSpec.data.flatMap(Object.keys),
    ...encodingRows(inputSpec).flatMap(Object.keys),
  ]);
  return {
    id: current?.id ?? context.newId(),
    owner: 'columns',
    kind: 'stack',
    columns,
    key: current?.key ?? availableHeading('Series', taken),
    value: current?.value ?? availableHeading('Value', taken),
  };
}

/**
 * Builds an assignment using the one Columns stack, or its first Value for an unstackable type.
 * @throws {CompositionError} When the assignment cannot represent the observations.
 * @throws {OperationRefusedError} When several Values also specify Group by.
 * @throws {Error} When recipe preparation or authored transforms fail.
 */
export function buildColumnAssignment(
  project: StudioProject,
  def: ChartTypeDef,
  assignment: ColumnAssignment,
  context: OperationContext,
): StudioProject {
  const stacks = def.roles.some((role) => role.id === 'values' && role.stacks);
  const values = assignment.values ?? [];
  const stack = stacks && values.length > 1 ? valuesStack(project, values, context) : null;
  if (stack && assignment.groupBy?.length)
    throw new OperationRefusedError('Use several Values or a Group by column, not both.');
  const previous = assignedStack(project);
  const recipe = stack || previous ? withColumnsStack(project.recipe, stack) : project.recipe;
  const spec = stack || previous ? preparedForBuild(project, recipe) : project.spec;
  const columns = stack
    ? { ...assignment, values: [stack.value], groupBy: [stack.key] }
    : { ...assignment, ...(values.length ? { values: values.slice(0, 1) } : {}) };
  const facet = stack?.key ?? columns.groupBy?.[0];
  const chart = chartOf(spec);
  const faceted =
    chart &&
    facet &&
    ((def.smallMultiples && chart.encoding.facet) || def.group === 'Parts of a whole');
  const facetField = faceted ? facet : undefined;
  const built = def.build(withFacet(spec, facetField), columns);
  return updateSpec({ ...project, recipe }, carryOver(project.spec, withFacet(built, facetField)));
}

function setColumns(
  project: StudioProject,
  role: RoleId,
  columns: string[],
  context: OperationContext,
): StudioProject {
  const def = chartTypeDef(deriveChartType(project.spec));
  if (!def || def.id === 'table') throw new OperationRefusedError('Choose a chart type first.');
  const current = readAssignment(project.spec, project.recipe);
  const inputSpec = columnInputSpec(project);
  const reason = checkAssignment(def, current, role, columns, profileColumns(inputSpec));
  if (reason) throw new OperationRefusedError(reason);
  if (role === 'values' && columns.length > 1) {
    const available = new Set(inputSpec.data.flatMap(Object.keys));
    const calculated = columns.find((column) => !available.has(column));
    if (calculated)
      throw new OperationRefusedError(
        `${calculated} comes from a calculation, so it can't be stacked with other Values. Choose columns from the data.`,
      );
  }
  try {
    return buildColumnAssignment(project, def, { ...current, [role]: columns }, context);
  } catch (cause) {
    if (!(cause instanceof CompositionError)) throw cause;
    throw new OperationRefusedError(cause.message, { cause });
  }
}

function setSmallMultiples(project: StudioProject, on: boolean): StudioProject {
  const def = chartTypeDef(deriveChartType(project.spec));
  const chart = chartOf(project.spec);
  if (!def || !chart) throw new OperationRefusedError('Choose a chart type first.');
  if (!def.smallMultiples)
    throw new OperationRefusedError(`${def.plural} have no small multiples.`);
  const group = assignedStack(project)?.key ?? readAssignment(project.spec).groupBy?.[0];
  if (!group) throw new OperationRefusedError('Choose a Group by column or several Values first.');
  const next = withFacet(chart, on ? group : undefined);
  const nextChart = chartOf(next)!;
  try {
    assertCompositionObservations(markOf(chart), nextChart.encoding, encodingRows(chart));
    return updateSpec(project, next);
  } catch (cause) {
    if (!(cause instanceof CompositionError)) throw cause;
    throw new OperationRefusedError(cause.message, { cause });
  }
}

function columnLabel(project: StudioProject, role: RoleId, columns: string[]): string {
  const def = chartTypeDef(deriveChartType(project.spec));
  const label = def?.roles.find((candidate) => candidate.id === role)?.label ?? role;
  if (!columns.length) return `Clear ${label}`;
  if (role === 'groupBy') return `Group by ${columns.join(', ')}`;
  const names =
    columns.length > 1 ? `${columns.slice(0, -1).join(', ')} and ${columns.at(-1)}` : columns[0];
  return `${role === 'values' ? 'Show' : 'Use'} ${names} as ${label.toLowerCase()}`;
}

/**
 * The Columns operations in registry order.
 * @throws {OperationInputError} When role or columns do not parse.
 * @throws {OperationRefusedError} When the assignment cannot build the current type.
 * @throws {Error} When a build fails unexpectedly.
 */
export const columnOperations = [
  defineOperation({
    name: 'columns.set',
    callInput: callInput<{ role: RoleId; columns: string[] }>(),
    parse: (input) => ({
      role: readOneOf(input, 'role', ROLE_IDS),
      columns: readColumnNames(input, 'columns'),
    }),
    label: ({ role, columns }, project) => columnLabel(project, role, columns),
    run: (project, { role, columns }, context) => setColumns(project, role, columns, context),
  }),
  defineOperation({
    name: 'columns.setSmallMultiples',
    callInput: callInput<{ on: boolean }>(),
    parse: (input) => ({ on: readBoolean(input, 'on') }),
    label: ({ on }) => (on ? 'Split into small multiples' : 'Combine small multiples'),
    run: (project, { on }) => setSmallMultiples(project, on),
  }),
] as const satisfies readonly AnyOperationDef[];
