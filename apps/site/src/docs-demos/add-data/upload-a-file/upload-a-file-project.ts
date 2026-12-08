/** The pre-parsed workbook uses the same core table reader as a pasted table. */
import { readPastedTable } from '../../../lib/studio-data';
import type { StudioProject } from '../../../lib/studio-demo';
import { SAMPLE_SHEET, SHEETS } from './upload-a-file';

export function projectForSheet(name: string): StudioProject {
  const sheet = SHEETS.find((sheet) => sheet.name === name);
  if (!sheet) throw new RangeError(`W3 has no sheet named "${name}".`);
  const reading = readPastedTable(
    ['Month\tTrips', ...sheet.rows.map(({ Month, Trips }) => `${Month}\t${Trips}`)].join('\n'),
  );
  if (!reading.ok) throw new Error(`Core refuses W3's workbook fixture: ${reading.message}`);
  return reading.project;
}

export function start(): StudioProject {
  return projectForSheet(SAMPLE_SHEET);
}

export function chartDescription(project: StudioProject | null): string {
  return project && project.chartType !== 'table'
    ? `Line chart of trips by month: ${project.source.map((row) => `${row.Month}, ${row.Trips}`).join('; ')}.`
    : 'No chart yet';
}
