/** Turns the number columns an author names, or could name, into what a chart type plots. */
import type { ChartTypeId } from '../chart-type';
import { encodingRows } from '../composition';
import { pointsShareMapRows } from '../geography/predicates';
import { cut } from '../geography/wording';
import { columnInputSpec } from '../operations/columns';
import {
  type OperationCall,
  OperationRefusedError,
  type OperationResult,
} from '../operations/types';
import type { StudioProject } from '../project';
import { rowIdentities } from '../row-identities';
import { mapOf } from '../spec-kind';
import { autoAssign, profileColumns, readAssignment } from './assign';
import { chartTypeDef } from './registry';
import type { ChartTypeDef, ColumnAssignment, ColumnProfile, RoleId } from './types';

type Refusal = Extract<OperationResult, { ok: false }>;

const MAX_LISTED_COLUMNS = 8;
const MAX_NAME_LENGTH = 100;

const quoted = (column: string) => `“${cut(column, MAX_NAME_LENGTH)}”`;

function refusal(message: string): Refusal {
  return { ok: false, reason: 'refused', message };
}

/** The columns a refusal may list: every one that is neither hidden nor a row identity. */
function publicColumns(project: StudioProject, profile: ColumnProfile): ColumnProfile['columns'] {
  const identities = rowIdentities(project);
  return profile.columns.filter(
    ({ field }) => !identities.has(field) && !project.columns?.[field]?.hidden,
  );
}

function numberColumnsLine(columns: ColumnProfile['columns']): string {
  const numbers = columns.filter(({ type }) => type === 'number');
  if (!numbers.length) return 'The data has no number columns.';
  const listed = numbers
    .slice(0, MAX_LISTED_COLUMNS)
    .map(({ field }) => cut(field, MAX_NAME_LENGTH))
    .join(', ');
  const rest = numbers.length - MAX_LISTED_COLUMNS;
  return `Number columns: ${listed}${rest > 0 ? ` and ${rest} more` : ''}.`;
}

/**
 * A type refused for having no Group by column when several Values would build it. `message` is the
 * author's sentence; `choices` also names Values and lists the number columns that could fill it.
 */
export class SeveralValuesError extends OperationRefusedError {
  override name = 'SeveralValuesError';
  readonly choices: string;

  constructor(message: string, choices: string, options?: ErrorOptions) {
    super(message, options);
    this.choices = choices;
  }
}

/**
 * The ways to build `def` when `assignment` has one value and lacks only its required Group by, and two or more number
 * columns could be its Values instead, or undefined when that is not what is missing. Never lists a
 * hidden or identity column.
 */
export function severalValuesChoices(
  project: StudioProject,
  def: ChartTypeDef,
  profile: ColumnProfile,
  assignment: ColumnAssignment,
): string | undefined {
  const values = def.roles.find(({ id }) => id === 'values');
  const group = def.roles.find(({ id }) => id === 'groupBy');
  if (!values?.stacks || !group || group.min < 1) return undefined;
  if (assignment.groupBy?.length || assignment.values?.length !== 1) return undefined;
  const assigned = [assignment.labels?.[0], assignment.values[0]];
  if (!assigned.every((field) => profile.columns.some((column) => column.field === field)))
    return undefined;
  const numbers = publicColumns(project, profile).filter(
    ({ field, type }) => type === 'number' && !assignment.labels?.includes(field),
  );
  if (numbers.length < 2) return undefined;
  return `${def.plural} need ${group.label} or several ${values.label}. ${numberColumnsLine(numbers)}`;
}

/** Why `value` cannot be plotted, or undefined when it is a number column readers may see. */
function valueProblem(
  project: StudioProject,
  profile: ColumnProfile,
  value: string,
): string | undefined {
  const columns = publicColumns(project, profile);
  const column = columns.find(({ field }) => field === value);
  if (column?.type === 'number') return undefined;
  const choices = numberColumnsLine(columns);
  if (column) {
    const readAs = column.type === 'date' ? 'dates' : 'text';
    return `${quoted(value)} is read as ${readAs}, so it cannot be the value. ${choices}`;
  }
  if (rowIdentities(project).has(value) || project.columns?.[value]?.hidden)
    return `${quoted(value)} is hidden or identifies rows, so it cannot be the value. ${choices}`;
  return `There is no ${quoted(value)} column in the data. ${choices}`;
}

/**
 * Why no chart of `type` could plot `value` from the data as it arrived, so the reason comes before
 * any the type itself gives. Undefined when it could, and for a table or a symbol map whose symbols
 * have rows of their own, which {@link valueColumnCalls} refuses in their own words.
 * @throws {Error} When the project's rows cannot be prepared or its transforms cannot run.
 */
export function valueRefusal(
  project: StudioProject,
  type: ChartTypeId,
  value: string,
): Refusal | undefined {
  const ownSymbols =
    type === 'symbolMap' &&
    mapOf(project.spec)?.points &&
    !pointsShareMapRows(project.spec, project.geography);
  if (type === 'table' || ownSymbols) return undefined;
  const problem = valueProblem(project, profileColumns(columnInputSpec(project)), value);
  return problem === undefined ? undefined : refusal(problem);
}

/** The current roles with `value` alone in `role`, taken out of any other role that held it. */
function assignmentWithValue(
  current: ColumnAssignment,
  role: RoleId,
  value: string,
): ColumnAssignment {
  const others = Object.entries(current).filter(([, columns]) => !columns.includes(value));
  return { ...Object.fromEntries(others), [role]: [value] };
}

/** The role that holds a type's value, or undefined for a table or a map, which have no roles. */
function valueRole(def: ChartTypeDef): RoleId | undefined {
  return (['values', 'y'] as const).find((role) => def.roles.some(({ id }) => id === role));
}

/**
 * The roles that build `type` with `value` plotted from the start, so no other role takes the
 * column first. Undefined when the project already plots it that way, when the type has no such
 * role, and when `value` cannot be plotted, which {@link valueColumnCalls} gives the reason for.
 * @throws {Error} When the project's rows cannot be prepared or its transforms cannot run.
 */
export function valueAssignment(
  project: StudioProject,
  type: ChartTypeId,
  value: string,
): ColumnAssignment | undefined {
  const def = chartTypeDef(type);
  const role = def && valueRole(def);
  if (!def || !role) return undefined;
  const current = readAssignment(project.spec, project.recipe);
  const plotted = current[role];
  if (project.chartType === def.id && plotted?.length === 1 && plotted[0] === value)
    return undefined;
  const input = columnInputSpec(project);
  const profile = profileColumns(input);
  if (valueProblem(project, profile, value)) return undefined;
  return autoAssign(def, profile, encodingRows(input), assignmentWithValue(current, role, value));
}

/**
 * The calls that make `value` the plotted column of the project's current chart type: its Values
 * role, a scatter plot's Y, a choropleth's color or a symbol map's size. The other roles keep
 * their columns, and one that `value` was taken from is filled again automatically.
 *
 * @returns The calls to apply in order, none when it is plotted already, or a refusal naming the
 * column. A refusal never lists a hidden or identity column.
 * @throws {Error} When the project's rows cannot be prepared or its transforms cannot run.
 */
export function valueColumnCalls(project: StudioProject, value: string): OperationCall[] | Refusal {
  const def = chartTypeDef(project.chartType);
  if (!def || def.id === 'table')
    return refusal(
      `${quoted(value)} was not plotted, because a table shows every column. Leave out value, or name a chart type from list_chart_types.`,
    );
  if (def.id === 'symbolMap' && !pointsShareMapRows(project.spec, project.geography))
    return refusal(
      `${quoted(value)} was not plotted, because this map's symbols have rows of their own. Leave out value to keep them as they are.`,
    );
  const problem = valueProblem(project, profileColumns(columnInputSpec(project)), value);
  if (problem) return refusal(problem);
  if (def.id === 'choropleth') return [{ name: 'map.setMeasure', input: { field: value } }];
  if (def.id === 'symbolMap') return [{ name: 'map.setSymbols', input: { sizeField: value } }];
  const assignment = valueAssignment(project, def.id, value);
  return assignment ? [{ name: 'chartType.choose', input: { type: def.id, assignment } }] : [];
}
