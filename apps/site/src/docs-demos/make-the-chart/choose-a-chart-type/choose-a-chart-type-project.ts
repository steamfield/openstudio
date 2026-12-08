import { galleryOf } from '../../../lib/studio-chart-gallery';
import { readPastedTable } from '../../../lib/studio-data';
import type { StudioProject } from '../../../lib/studio-demo';
import { demoContext, runOperation } from '../../../lib/studio-demo-operations';
export const NOTE = 'Spring membership drive';
/** A small illustrative long table: dates, two series, and two numeric choices. */
export function start(): StudioProject {
  const reading = readPastedTable(
    'Date\tPass\tTrips\tMembers\n2024-01-01\tMonthly\t40\t30\n2024-02-01\tMonthly\t70\t60\n2024-03-01\tMonthly\t90\t80\n2024-01-01\tAnnual\t30\t20\n2024-02-01\tAnnual\t60\t50\n2024-03-01\tAnnual\t80\t70',
  );
  if (!reading.ok) throw new Error(`W7 sample refused: ${reading.message}`);
  const result = runOperation(
    reading.project,
    {
      name: 'chartType.choose',
      input: {
        type: 'line',
        assignment: { labels: ['Date'], values: ['Trips'], groupBy: ['Pass'] },
      },
    },
    demoContext('w7-start', () => 1000),
  );
  if (!result.ok) throw new Error(`W7 line refused: ${result.message}`);
  const note = runOperation(
    result.project,
    {
      name: 'annotation.add',
      input: { draft: { kind: 'text', axis: 'y', x: '2024-02-01', y: '60', text: NOTE } },
    },
    demoContext('w7-note', () => 1000),
  );
  if (!note.ok) throw new Error(`W7 note refused: ${note.message}`);
  return note.project;
}
export function chartDescription(project: StudioProject) {
  const state = galleryOf(project);
  return `${state.groups.flatMap((group) => group.tiles).find((tile) => tile.id === state.current)?.name} chart of ${state.assignment.values?.join(', ')}, ${state.notes.length ? NOTE : 'no notes'}`;
}
