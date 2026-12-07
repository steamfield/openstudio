/** W5's real pasted table and display values. Chrome is written for this fixed sample. */
import { type FieldType, readPastedTable, readProjectColumn } from '../../../lib/studio-data';
import type { StudioProject } from '../../../lib/studio-demo';
import { CHECK_COLUMNS_TSV } from './check-columns';

export function start(): StudioProject {
  const result = readPastedTable(CHECK_COLUMNS_TSV);
  if (!result.ok) throw new Error(`W5 sample could not be read: ${result.message}`);
  return result.project;
}
export function columnType(project: StudioProject, column: string): FieldType {
  return project.sourceFields?.[column]?.type ?? 'text';
}
/** The sample's YYYY date format writes the same year as its numeric or text reading. */
export function valuesOf(project: StudioProject, column: string): string[] {
  return readProjectColumn(project, column).texts;
}
export function headerReading(project: StudioProject, column: 'Year' | 'Visitors') {
  return readProjectColumn(project, column);
}
export function stillAlt(project: StudioProject): string {
  return (['Year', 'Visitors'] as const)
    .map(
      (column) =>
        `${column} read as ${columnType(project, column)}: ${valuesOf(project, column)
          .map((v) => v || 'empty')
          .join(', ')}`,
    )
    .join('; ');
}
