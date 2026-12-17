/** The measure shown to authors after a chart has been built. */
import { columnInputSpec } from '../operations/columns';
import type { StudioProject } from '../project';
import { profileColumns, readAssignment } from './assign';

/** Describe only visible fields. Omit the summary for charts without a Values role. */
export function measureSummary(
  project: StudioProject,
  withheld: ReadonlySet<string> = new Set(),
): string | undefined {
  const assignment = readAssignment(project.spec, project.recipe);
  const { values, labels, groupBy } = assignment;
  if (
    !values?.length ||
    Object.values(assignment)
      .flat()
      .some((field) => withheld.has(field) || project.columns?.[field]?.hidden)
  )
    return;
  const label = labels?.[0];
  const group = groupBy?.[0];
  const chart =
    values.join(', ') + (label ? ` by ${label}` : '') + (group ? `, grouped by ${group}` : '');
  const used = new Set(Object.values(assignment).flat());
  const alternatives = profileColumns(columnInputSpec(project)).columns.filter(
    ({ field, type }) =>
      type === 'number' &&
      !used.has(field) &&
      !withheld.has(field) &&
      !project.columns?.[field]?.hidden,
  );
  if (!alternatives.length) return `${chart}.`;
  const names = alternatives
    .slice(0, 5)
    .map(({ field }) => field)
    .join(', ');
  const more = alternatives.length > 5 ? ` and ${alternatives.length - 5} more` : '';
  return `${chart}. ${names}${more} ${alternatives.length === 1 ? 'is' : 'are'} available.`;
}
