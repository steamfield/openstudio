/** The measure shown to authors after a chart has been built. */
import { preparationProblem } from '../preparation';
import type { StudioProject } from '../project';
import { rowIdentities } from '../row-identities';
import { profileColumns, readAssignment } from './assign';
import type { ColumnAssignment } from './types';

const MAX_ALTERNATIVES = 5;

// A heading in a receipt cannot start another line of the report.
function heading(name: string): string {
  const line = name.replace(/[\r\n]+/g, ' ');
  return line.length > 100 ? `${line.slice(0, 100)}…` : line;
}

function plotted({
  values,
  labels,
  groupBy,
  end,
  x,
  y,
  size,
}: ColumnAssignment): string | undefined {
  const fields = values ?? y;
  if (!fields?.length) return;
  const label = labels?.[0] ?? x?.[0];
  return (
    fields.map(heading).join(', ') +
    (end?.length ? ` to ${heading(end[0])}` : '') +
    (label ? ` by ${heading(label)}` : '') +
    (groupBy?.length ? `, grouped by ${heading(groupBy[0])}` : '') +
    (size?.length ? `, sized by ${heading(size[0])}` : '')
  );
}

/**
 * Describe the actual encoding, including the original columns of a wide comparison.
 * Withhold the sentence for stale rows or a private assignment.
 * Transformed or stacked rows no longer describe the original candidates.
 */
export function measureSummary(
  project: StudioProject,
  withheld: ReadonlySet<string> = rowIdentities(project),
): string | undefined {
  if (preparationProblem(project)) return;
  const assignment = readAssignment(project.spec, project.recipe);
  const chart = plotted(assignment);
  if (!chart) return;
  const privateField = (field: string) => withheld.has(field) || project.columns?.[field]?.hidden;
  const used = new Set(Object.values(assignment).flat());
  if ([...used].some(privateField)) return;
  if (
    ('transform' in project.spec && project.spec.transform?.length) ||
    (assignment.values?.length ?? 0) > 1
  )
    return `${chart}.`;
  const alternatives = profileColumns(project.spec).columns.filter(
    ({ field, type }) => type === 'number' && !used.has(field) && !privateField(field),
  );
  if (!alternatives.length) return `${chart}.`;
  const names = alternatives
    .slice(0, MAX_ALTERNATIVES)
    .map(({ field }) => heading(field))
    .join(', ');
  const rest = alternatives.length - MAX_ALTERNATIVES;
  const more = rest > 0 ? ` and ${rest} more` : '';
  return `${chart}. ${names}${more} ${alternatives.length === 1 ? 'is' : 'are'} available.`;
}
