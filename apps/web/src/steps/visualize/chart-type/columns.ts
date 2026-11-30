/** Assignable column choices for the Chart type tab's role pickers. */
import type { ColumnAssignment, ColumnProfile, RoleDef } from '@openstudio/core/chart-types/types';

/**
 * Numeric roles exclude occupied columns; category choices reach the operation's refusals.
 * @throws Never.
 */
export function roleColumns(
  role: RoleDef,
  profile: ColumnProfile,
  assignment: ColumnAssignment,
): string[] {
  if (role.id === 'labels' || role.id === 'groupBy')
    return profile.columns.map((column) => column.field);
  const occupied = Object.entries(assignment)
    .filter(([id]) => id !== role.id)
    .flatMap(([, columns]) => columns);
  return profile.columns
    .filter((column) => role.accepts.includes(column.type) && !occupied.includes(column.field))
    .map((column) => column.field);
}
