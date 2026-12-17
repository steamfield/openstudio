import { expect, test } from 'bun:test';
import { pendingTableProject } from '@openstudio/core/new-chart';
import { saveChart } from '../../src/mcp/chart-target';
import { textResult } from '../../src/mcp/results';
import { mcpClient } from '../helpers/mcp-client';
import { clean } from '../helpers/mcp-results';
import { render } from './render.test-support';

const waiting = 'Waiting for data. Go to the Data step to continue setup or import a table.';
const id = 'rent';
const total = {
  transforms: [{ aggregate: [{ op: 'sum', field: 'Rent', as: 'total' }], groupby: [] }],
};

test('read_chart gives a waiting draft and its pin without reporting a placeholder row', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, id, pendingTableProject('Fair market rents'), {
      expectedRevision: null,
    });
    expect(clean(await client.callTool({ name: 'read_chart', arguments: { id } }))).toEqual(
      textResult(waiting, 'Chart: rent', 'Revision: 1', 'Editor: http://127.0.0.1/#/chart/rent'),
    );
  } finally {
    await client.close();
  }
});

test.each([
  ['check_chart', { revision: 1 }],
  ['render_chart', { format: 'svg' }],
  ['compute_rows', { transforms: [] }],
] as const)('%s refuses an identity-only draft', async (name, args) => {
  const { client, context } = await mcpClient({ era: 'legacy', render });
  try {
    await saveChart(context, id, pendingTableProject('Fair market rents'), {
      expectedRevision: null,
    });
    expect(clean(await client.callTool({ name, arguments: { id, ...args } }))).toEqual({
      ...textResult(waiting),
      isError: true,
    });
  } finally {
    await client.close();
  }
});

test('replace_data fills the waiting draft and only its real rows enter calculations', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, id, pendingTableProject('Fair market rents'), {
      expectedRevision: null,
    });
    const filled = await client.callTool({
      name: 'replace_data',
      arguments: { id, revision: 1, csv: 'State,Rent\nIllinois,1200\nIowa,900', image: false },
    });
    expect(filled.isError).toBeUndefined();
    expect(
      clean(await client.callTool({ name: 'compute_rows', arguments: { id, ...total } })),
    ).toEqual(
      textResult(
        JSON.stringify({
          columns: ['total'],
          rows: [{ total: 2100 }],
          totalRows: 1,
          truncated: false,
          sources: { total: 'Rent' },
        }),
      ),
    );
  } finally {
    await client.close();
  }
});
