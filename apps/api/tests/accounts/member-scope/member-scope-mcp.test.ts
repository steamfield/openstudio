/** Checks that MCP tools bind implicit chart targets and open requests to the request member. */

import { expect, test } from 'bun:test';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { writeResult } from '../../../src/mcp/results';
import { mcpRoutes } from '../../../src/mcp/server';
import { createPresence } from '../../../src/presence';
import { createRouter } from '../../../src/router';
import { ENVELOPE, MCP_HEADERS, mcpTestApp } from '../../helpers/mcp-client';

const resultMeta = {
  resultType: 'complete',
  _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'openstudio', version: APP_VERSION } },
};

function memberMcp() {
  const { context, store } = mcpTestApp();
  const presence = createPresence(context.now);
  const app = createRouter();
  app.use(async (c, next) => {
    c.set('member', { id: 'm1', name: 'Member', email: 'm1@example.test', role: 'member' });
    c.set('requestId', 'member-mcp-test');
    await next();
  });
  app.route(
    '/mcp',
    mcpRoutes({
      ...context,
      token: null,
      openChart: presence.openChart,
      requestOpen: presence.requestOpen,
    }),
  );
  const call = (name: string, args: unknown) =>
    app.request('/mcp', {
      method: 'POST',
      headers: {
        ...MCP_HEADERS,
        'Mcp-Method': 'tools/call',
        'Mcp-Name': name,
        'Mcp-Protocol-Version': '2026-07-28',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args, _meta: ENVELOPE },
      }),
    });
  return { context, store, presence, call };
}

test('an MCP edit with no id changes only the request member open chart', async () => {
  const { context, store, presence, call } = memberMcp();
  const meta = await store.put(chartFixture('chart-1'));
  await store.put(chartFixture('chart-2'));
  const original = await store.get('chart-1');
  const untouched = await store.get('chart-2');
  if (!original) throw new Error('Missing original chart');
  presence.report('m1', 'one', 'chart-1', true);
  presence.report('m2', 'two', 'chart-2', true);
  const operation: OperationCall = {
    name: 'axis.setTitle',
    input: { axis: 'y', title: 'Amount' },
  };
  const applied = applyOperation(parseProject(original.body), operation, context);
  if (!applied.ok) throw new Error(applied.message);
  const response = await call('change_chart', { operations: [operation], image: false });
  const body = serializeProject(applied.project);
  const expectedMeta = { ...deriveMeta('chart-1', body, meta, context.now()), revision: 2 };
  expect([response.status, await response.json()]).toEqual([
    200,
    {
      jsonrpc: '2.0',
      id: 1,
      result: {
        ...resultMeta,
        ...(await writeResult(context, {
          id: 'chart-1',
          revision: 2,
          labels: ['Set the vertical axis title to “Amount”'],
          project: applied.project,
        })),
      },
    },
  ]);
  expect([await store.get('chart-1'), await store.get('chart-2')]).toEqual([
    { meta: expectedMeta, body },
    untouched,
  ]);
});

test('MCP creation opens only a tab of the request member when another member reported later', async () => {
  const { context, store, presence, call } = memberMcp();
  const events: unknown[] = [];
  presence.events('m1', (event) => events.push(event));
  presence.report('m1', 'one', null, true);
  presence.report('m2', 'two', null, true);
  const response = await call('create_chart', { csv: 'name\nAlice', image: false });
  const saved = await store.get('chart-1');
  if (!saved) throw new Error('Missing created chart');
  expect([response.status, await response.json(), events]).toEqual([
    200,
    {
      jsonrpc: '2.0',
      id: 1,
      result: {
        ...resultMeta,
        ...(await writeResult(context, {
          id: 'chart-1',
          revision: 1,
          labels: [`Created ${saved.meta.typeLabel} "${saved.meta.title}"`],
          notes: [
            'Theme: "Clarity" (id "clarity"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
            'Studio could not suggest a chart, so this stays a table. Name a type from list_chart_types to try it.',
          ],
          project: parseProject(saved.body),
        })),
      },
    },
    [{ type: 'open', id: 'chart-1', tab: 'one' }],
  ]);
});

test('MCP duplication copies the named chart and leaves the member open tab where it was', async () => {
  const { store, presence, call } = memberMcp();
  await store.put(chartFixture('source'));
  await store.put(chartFixture('open'));
  const source = await store.get('source');
  if (!source) throw new Error('Missing source chart');
  const events: unknown[] = [];
  presence.events('m1', (event) => events.push(event));
  presence.report('m1', 'one', 'open', true);
  const response = await call('duplicate_chart', { id: 'source', revision: 1, image: false });
  const copy = await store.get('chart-1');
  if (!copy) throw new Error('Missing copy');
  expect([response.status, (await response.json()).result.isError, events]).toEqual([
    200,
    undefined,
    [],
  ]);
  expect([presence.openChart('m1'), copy.body]).toEqual(['open', source.body]);
  expect(await store.get('source')).toEqual(source);
});
