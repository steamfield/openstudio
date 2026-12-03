/** Source columns shared by the editor's data requirement and the Data grid. */
import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import type { StudioProject } from '@openstudio/core/project';

/** Row keys in first-seen order across sparse rows, excluding identity fields. */
export function sourceColumnKeys(
  data: DataRow[],
  fields?: Record<string, FieldMetadata>,
): string[] {
  return [...new Set(data.flatMap(Object.keys))].filter(
    (key) => fields?.[key]?.role !== 'identity',
  );
}

/** Whether the source has any columns the Data grid can show. */
export function hasSourceColumns({
  source,
  sourceFields,
}: Pick<StudioProject, 'source' | 'sourceFields'>): boolean {
  return sourceColumnKeys(source, sourceFields).length > 0;
}
