/** W5's real pasted table and display values. Chrome is written for this fixed sample. */
import { type FieldType, readPastedTable } from '../../../lib/studio-data';
import type { StudioProject } from '../../../lib/studio-demo';
import { CHECK_COLUMNS_TSV, MIXED_LABEL } from './check-columns';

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
  return project.source.map((row) => (row[column] == null ? '' : String(row[column])));
}
export function headerReading(project: StudioProject, column: 'Year' | 'Visitors') {
  const type = columnType(project, column);
  const values = valuesOf(project, column);
  const written = values.filter(Boolean);
  const missing = values.length - written.length;
  const count = `${written.length} values`;
  const gaps = missing ? `${missing} missing` : 'none missing';
  return {
    type,
    label: type === 'text' ? MIXED_LABEL : type === 'date' ? 'Date, as YYYY' : 'Number',
    samples: written.slice(0, 3),
    summary:
      type === 'text'
        ? [`${count}, ${new Set(written).size} distinct, ${gaps}`]
        : type === 'number'
          ? [column === 'Year' ? 'From 2023 to 2025' : 'From 120 to 150', `${count}, ${gaps}`]
          : [`${count}, ${gaps}`],
  };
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
