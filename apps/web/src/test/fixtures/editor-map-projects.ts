/** Saved-map input for boundary loading, before a set can be loaded or attached. */
import type { BundledGeographyId } from '@openstudio/core/geography/types';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { regionMapSpec } from '@openstudio/core/test/generate/maps';

export function unattachedMap(
  id: BundledGeographyId,
  column: string,
  rows: Record<string, string | number>[],
  title = 'Rates',
): StudioProject {
  const spec = regionMapSpec(rows, { chrome: { title } });
  return {
    ...newProject(spec),
    geography: { source: { kind: 'bundled', id }, match: { columns: [column] } },
  };
}
