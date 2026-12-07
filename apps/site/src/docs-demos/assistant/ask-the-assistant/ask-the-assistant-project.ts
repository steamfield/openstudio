/** Real operations and the assistant's shared Undo naming, as in the landing session builder. */
import { assistantReplyLabel } from '../../../lib/studio-agents';
import { highlightedSeries, readPastedTable } from '../../../lib/studio-data';
import type { OperationCall, StudioProject } from '../../../lib/studio-demo';
import { demoContext, runOperation } from '../../../lib/studio-demo-operations';
import { BAR, HIGHLIGHT, SAMPLE, SORT } from './ask-the-assistant';
export function start(): StudioProject {
  const read = readPastedTable(SAMPLE);
  if (!read.ok) throw new Error(`W15 sample refused: ${read.message}`);
  return read.project;
}
export function run(calls: readonly OperationCall[], project = start()) {
  const context = demoContext('ask', () => 1000);
  const changes: string[] = [];
  for (const call of calls) {
    const result = runOperation(project, call, context);
    if (!result.ok) throw new Error(`W15 ${call.name} refused: ${result.message}`);
    project = result.project;
    changes.push(result.label);
  }
  return { project, changes, undo: changes.length ? assistantReplyLabel(changes[0]) : null };
}
export const firstReply = () => run([BAR, SORT]);
export const highlightReply = () => run([HIGHLIGHT], firstReply().project);
export function chartDescription(project: StudioProject) {
  const highlight = highlightedSeries(project).includes('Amazon');
  return `${project.chartType} chart of company revenue${highlight ? ', highlighting Amazon' : ''}; rows: ${project.spec.data.map((row) => `${row.Company} ${row.Revenue}`).join(', ')}`;
}
export const CANDIDATES = [
  { title: 'Compare company revenue', type: 'bar' },
  { title: 'Compare revenue in columns', type: 'column' },
  { title: 'Compare revenue as dots', type: 'dot' },
] as const;
export function candidateProjects(project: StudioProject) {
  return CANDIDATES.map((candidate) => ({
    ...candidate,
    project: run(
      [
        {
          name: 'chartType.choose',
          input: { type: candidate.type, assignment: { labels: ['Company'], values: ['Revenue'] } },
        },
      ],
      project,
    ).project,
  }));
}
