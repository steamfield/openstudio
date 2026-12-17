import { REGION_KEY_FIELD } from './geography/types';
import type { StudioProject } from './project';
import { mapOf } from './spec-kind';

/** Source and prepared row identifiers, including derived map keys. */
export function rowIdentities(project: StudioProject): Set<string> {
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
  if (mapOf(spec)) names.add(REGION_KEY_FIELD);
  return names;
}
