/** W6's sample and W6b's static transcript, all run through core's public operations. */

import { assistantReplyLabel } from '../../../lib/studio-agents';
import { readPastedTable } from '../../../lib/studio-data';
import type { OperationCall, StudioProject } from '../../../lib/studio-demo';
import { demoContext, runOperation } from '../../../lib/studio-demo-operations';
import { SAMPLE } from './shape-your-data';

export function start(): StudioProject {
  const read = readPastedTable(SAMPLE);
  if (!read.ok) throw new Error(`W6 sample refused: ${read.message}`);
  const result = runOperation(
    read.project,
    { name: 'chartType.applyFirstSuggestion', input: {} },
    demoContext('shape-start', () => 1000),
  );
  if (!result.ok) throw new Error(`W6 chart refused: ${result.message}`);
  return result.project;
}
export function recipeEntries(project: StudioProject) {
  // Read core's step name from its removal preview so reader edits keep the same
  // formatting as RecipeList in the editor, without duplicating condition labels.
  return project.recipe.map(({ id }) => {
    const result = runOperation(
      project,
      { name: 'recipe.removeStep', input: { id } },
      demoContext('shape-label'),
    );
    if (!result.ok) throw new Error(`W6 step label refused: ${result.message}`);
    return { id, label: result.label.slice('Remove the step “'.length, -1) };
  });
}
export function stillAlt(project: StudioProject): string {
  return `Trips by date, ${project.spec.data.length} rows`;
}

/** Build-time transcript: a month total, then a total column and a calculated share. */
export function assistantTranscript() {
  let project = start();
  const context = demoContext('shape-assistant', () => 1000);
  const turns: { request: string; reply: string; changes: string[]; undo: string }[] = [];
  const turn = (request: string, reply: string, calls: OperationCall[]) => {
    const changes = calls.map((call) => {
      const result = runOperation(project, call, context);
      if (!result.ok) throw new Error(`W6b ${call.name} refused: ${result.message}`);
      project = result.project;
      return result.label;
    });
    turns.push({ request, reply, changes, undo: assistantReplyLabel(changes[0]) });
  };
  turn('Show the monthly total.', 'I added up Trips for each month of Date.', [
    {
      name: 'data.setSummary',
      input: {
        op: 'sum',
        field: 'Trips',
        groupby: ['Date'],
        period: { field: 'Date', unit: 'month' },
      },
    },
  ]);
  turn(
    'Add a column with the share of the total.',
    'I added Total trips across the months, then divided Trips by Total trips to make Share.',
    [
      {
        name: 'recipe.derive',
        input: { transform: { joinaggregate: [{ op: 'sum', field: 'Trips', as: 'Total trips' }] } },
      },
      {
        name: 'recipe.derive',
        input: {
          transform: { calculate: { op: '/', field: 'Trips', field2: 'Total trips' }, as: 'Share' },
        },
      },
    ],
  );
  return turns;
}
