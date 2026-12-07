import { readPastedTable } from '../../../lib/studio-data';
import type { OperationCall, StudioProject } from '../../../lib/studio-demo';
import { demoContext, runOperation } from '../../../lib/studio-demo-operations';

/** The same small chart in both share walkthroughs, built through core. */
export function start(): StudioProject {
  const reading = readPastedTable('Year\tTrips\n2022\t240\n2023\t310\n2024\t380');
  if (!reading.ok) throw new Error(`Share sample: ${reading.message}`);
  let project = reading.project;
  for (const call of [
    { name: 'chartType.applyFirstSuggestion', input: {} },
    { name: 'text.set', input: { key: 'title', text: 'More trips each year' } },
  ] satisfies OperationCall[]) {
    const result = runOperation(
      project,
      call,
      demoContext('share-sample', () => 1000),
    );
    if (!result.ok) throw new Error(`Share sample: ${result.message}`);
    project = result.project;
  }
  return project;
}
export const stillAlt = () => 'More trips each year';
