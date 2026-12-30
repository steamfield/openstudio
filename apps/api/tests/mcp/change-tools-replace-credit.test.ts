/** Replacing OpenData through MCP reports the same public credit as the editor. */
import { expect, onTestFinished, test } from 'bun:test';
import { importDelimited } from '@openstudio/core/document';
import { pendingTableProject } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject } from '@openstudio/core/project';
import { saveChart } from '../../src/mcp/chart-target';
import { mcpClient } from '../helpers/mcp-client';
import { textOf } from '../helpers/mcp-results';

test('replace_data quotes the unchanged source in the preview and write', async () => {
  const { client, store, context } = await mcpClient({ era: 'modern' });
  onTestFinished(() => client.close());
  const url = 'https://tryopendata.ai/datasets/hud/rents';
  const credit = { text: 'HUD', href: url };
  const accepted = applyOperation(
    pendingTableProject('Rent'),
    {
      name: 'data.importOpenData',
      input: {
        mapping: {},
        imported: importDelimited('State,Rent\nOhio,950'),
        credit,
        origin: {
          kind: 'opendata',
          title: 'Rent',
          datasets: ['hud/rents'],
          sql: 'SELECT * FROM "hud/rents"',
          params: [],
          retrievedAt: '2026-01-01T00:00:00Z',
          url,
        },
      },
    },
    context,
  );
  if (!accepted.ok) throw new Error(accepted.message);
  const id = 'rents';
  await saveChart(context, id, accepted.project, { expectedRevision: null });
  const args = { id, revision: 1, csv: 'State,Rent\nIowa,850', image: false };
  const message =
    'The previous query was removed. The source still says “HUD”. Edit Source name in Visualize under Annotate.';
  const preview = await client.callTool({
    name: 'replace_data',
    arguments: { ...args, preview: true },
  });
  expect(textOf(preview)).toContain(message);
  const written = await client.callTool({ name: 'replace_data', arguments: args });
  expect(textOf(written)).toContain(message);
  const saved = await store.get(id);
  if (!saved) throw new Error('Missing replacement');
  const project = parseProject(saved.body);
  expect([
    saved.meta.revision,
    project.dataOrigin,
    project.spec.chrome?.source,
    project.source,
  ]).toEqual([2, undefined, credit, [{ State: 'Iowa', Rent: 850, _rowId: expect.any(String) }]]);
});
