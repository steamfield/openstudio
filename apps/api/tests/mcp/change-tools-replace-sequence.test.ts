import { expect, onTestFinished, test } from 'bun:test';
import { prepareProject } from '@openstudio/core/project';
import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import { saveChart } from '../../src/mcp/chart-target';
import { mcpClient } from '../helpers/mcp-client';
import { textOf } from '../helpers/mcp-results';

test('a confirmed broken draft retains the point note reminder and reports the saved revision', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  onTestFinished(() => client.close());
  const base = monthlyRates();
  const source = base.source.map((row) => ({ ...row, Area: 'East' }));
  const project = prepareProject({ ...base, source, sequence: springSequence() }, [
    {
      kind: 'filter',
      id: 'keep-east',
      owner: 'data',
      match: 'all',
      conditions: [{ column: 'Area', op: 'equals', value: 'East' }],
    },
  ]);
  await saveChart(context, 'rates', project, { expectedRevision: null });
  const saved = await client.callTool({
    name: 'replace_data',
    arguments: {
      id: 'rates',
      revision: 1,
      csv: 'Date,Region,Rate\n2024-01-01,North,40\n2024-02-01,North,42',
      accept: ['recipe:keep-east:missing:Area'],
    },
  });
  expect(textOf(saved).split('\n\n')).toEqual([
    'Replace data',
    'Removed columns: Area.',
    'The data changed. Review the wording of point notes in Steps.',
    'Filter (keep-east) needs Area.',
    'Chart: rates',
    'Revision: 2',
    'Editor: http://127.0.0.1/#/chart/rates',
    'File: /tmp/example/charts/rates.studio.json',
    'Showing previous data. Filter needs Area. Repair the recipe before using these rows.',
  ]);
});
