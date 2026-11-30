/** Operations for assigning columns to the current chart type's roles. */
import { deriveChartType } from '../chart-type';
import { checkAssignment, profileColumns, readAssignment } from '../chart-types/assign';
import { chartTypeDef } from '../chart-types/registry';
import type { RoleId } from '../chart-types/types';
import { CompositionError } from '../composition';
import { type StudioProject, updateSpec } from '../project';
import { callInput, defineOperation, readBoolean, readColumnNames, readOneOf } from './define';
import { type AnyOperationDef, OperationRefusedError } from './types';

const ROLE_IDS = ['labels', 'values', 'end', 'groupBy', 'x', 'y', 'size'] as const;

function setColumns(project: StudioProject, role: RoleId, columns: string[]): StudioProject {
  const def = chartTypeDef(deriveChartType(project.spec));
  if (!def || def.id === 'table') throw new OperationRefusedError('Choose a chart type first.');
  const current = readAssignment(project.spec, project.recipe);
  const reason = checkAssignment(def, current, role, columns, profileColumns(project.spec));
  if (reason) throw new OperationRefusedError(reason);
  try {
    return updateSpec(project, def.build(project.spec, { ...current, [role]: columns }));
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
  return `${role === 'values' ? 'Show' : 'Use'} ${columns.join(', ')} as ${label.toLowerCase()}`;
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
    run: (project, { role, columns }) => setColumns(project, role, columns),
  }),
  defineOperation({
    name: 'columns.setSmallMultiples',
    callInput: callInput<{ on: boolean }>(),
    parse: (input) => ({ on: readBoolean(input, 'on') }),
    label: ({ on }) => (on ? 'Split into small multiples' : 'Combine small multiples'),
    /**
     * Lane 3/a fills the small multiples operation.
     * @throws {Error} Until lane 3/a implements the operation.
     */
    run: () => {
      throw new Error('not implemented');
    },
  }),
] as const satisfies readonly AnyOperationDef[];
