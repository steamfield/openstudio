/** Shared policy for columns whose values must stay in the browser. */
import type { StudioProject } from '../project';
import { mapOf } from '../spec-kind';

function rowIdentities(project: StudioProject): Set<string> {
  const names = new Set<string>();
  for (const [name, field] of [
    ...Object.entries(project.sourceFields ?? {}),
    ...Object.entries(project.spec.fields ?? {}),
  ])
    if (field.role === 'identity') names.add(name);
  const spec = project.spec;
  const key = 'type' in spec && spec.type === 'table' ? spec.rowKey : spec.encoding.key?.field;
  if (key !== undefined) names.add(key);
  if (project.sourceKey !== undefined) names.add(project.sourceKey);
  return names;
}

/** Identity columns of the chart rows and of a map's point rows (which add the point key). */
export function identityColumns(project: StudioProject): {
  rows: Set<string>;
  points: Set<string>;
} {
  const rows = rowIdentities(project);
  const points = new Set(rows);
  const pointKey = mapOf(project.spec)?.points?.key?.field;
  if (pointKey !== undefined) points.add(pointKey);
  return { rows, points };
}

/** Identity and hidden columns for each table: values that never leave the browser. */
export function withheldColumns(project: StudioProject): {
  rows: Set<string>;
  points: Set<string>;
} {
  const { rows, points } = identityColumns(project);
  for (const [name, column] of Object.entries(project.columns ?? {}))
    if (column.hidden) {
      rows.add(name);
      points.add(name);
    }
  return { rows, points };
}
