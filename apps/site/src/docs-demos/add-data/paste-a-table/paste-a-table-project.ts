/** Read pasted data and run real operations through the site's core seam. */
import { playCalls } from '../../../demo/state/demo-history';
import { highlightedSeries, readPastedTable, titleOf } from '../../../lib/studio-data';
import type { OperationCall, StudioProject } from '../../../lib/studio-demo';
import { demoContext } from '../../../lib/studio-demo-operations';

export const OLD_TSV =
  'Month\tPass\tTrips\n2023-01\tMonthly pass\t20\n2023-01\tStudent pass\t40\n2023-02\tMonthly pass\t25\n2023-02\tStudent pass\t70\n2023-03\tMonthly pass\t30\n2023-03\tStudent pass\t100';
export const context = () => demoContext('paste-table', () => 1000);

export function readTable(text: string) {
  const reading = readPastedTable(text);
  if (!reading.ok) throw new Error(`W2 sample refused: ${reading.message}`);
  return reading.project;
}
export function replacementCall(text: string, mapping: Record<string, string>): OperationCall {
  const table = readTable(text);
  return {
    name: 'data.replaceData',
    input: {
      imported: {
        rows: table.source,
        key: table.sourceKey ?? '_rowId',
        columns: table.columns,
        fields: Object.fromEntries(
          Object.entries(table.sourceFields ?? {})
            .filter(([, meta]) => meta.role !== 'identity')
            .map(([key, meta]) => [key, meta.type]),
        ),
      },
      mapping,
    },
  };
}
/** Existing design is baseline state, so replacing rows is the only undo step. */
export function start(): StudioProject {
  return playCalls(
    readTable(OLD_TSV),
    [
      { name: 'chartType.applyFirstSuggestion', input: {} },
      { name: 'text.set', input: { key: 'title', text: 'Student rides rise in spring' } },
      { name: 'colors.setHighlight', input: { values: ['Student pass'] } },
    ],
    context(),
  ).project;
}
export const fieldCall = () => null;
export const fieldValue = () => undefined;
export function stillAlt(project: StudioProject): string {
  const months = [...new Set(project.source.map((row) => String(row.Month)))];
  return `Line chart titled “${titleOf(project)}”, highlighting ${highlightedSeries(project).join(' and ')}, ${months.join(', ')}`;
}
