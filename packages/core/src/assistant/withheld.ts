/** Shared policy for columns whose values must stay in the browser. */
import { pointKeyOnlyLabels } from '../geography/predicates';
import { REGION_KEY_FIELD } from '../geography/types';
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
  // A map's matched region ids are derived keys, never data the assistant reads or writes.
  if (mapOf(spec)) names.add(REGION_KEY_FIELD);
  return names;
}

/**
 * Identity columns of the chart rows and of a map's point rows, which add the point key unless it
 * only labels the symbols (a city name is data, not a row id).
 */
export function identityColumns(project: StudioProject): {
  rows: Set<string>;
  points: Set<string>;
} {
  const rows = rowIdentities(project);
  const points = new Set(rows);
  const map = mapOf(project.spec);
  const pointKey = map?.points?.key?.field;
  if (map && pointKey !== undefined && !pointKeyOnlyLabels(map)) points.add(pointKey);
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
