import { expect, onTestFinished, test } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { ErrorEnvelope } from '../../src/errors';
import { createFileStore } from '../../src/file-store/file-store';
import type { RouteStore } from '../../src/routes/charts';
import { testApp } from '../helpers/app';
import { mcpClient } from '../helpers/mcp-client';
import { tempFolder } from '../helpers/temp-folder';

const path = (id = 'chart-1') => `/_studio/v1/charts/${id}/last-agent-edit`;

async function fileStore() {
  const store = await createFileStore(tempFolder('studio-last-agent-edit-'), { now: () => 100 });
  onTestFinished(() => store.close());
  return store;
}

/** A real agent creates a bar chart and commits sort, subtitle and a note in one batch. */
async function agentBatch(store: RouteStore) {
  const { client } = await mcpClient({ era: 'modern', store });
  onTestFinished(() => client.close());
  const created = await client.callTool({
    name: 'create_chart',
    arguments: { csv: 'region,salary\nNorth,10\nSouth,20', image: false },
  });
  const changed = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      image: false,
      operations: [
        { name: 'sorting.setOrder', input: { axis: 'y', by: 'value', descending: true } },
        { name: 'text.set', input: { key: 'subtitle', text: 'Jane Roe earns 98,000' } },
        {
          name: 'annotation.add',
          input: { draft: { kind: 'text', x: '15', y: 'North', text: 'Private' } },
        },
      ],
    },
  });
  expect([created.isError, changed.isError]).toEqual([undefined, undefined]);
}

async function failure(
  response: Response,
  status: number,
  error: Omit<ErrorEnvelope['error'], 'requestId'>,
) {
  expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
    status,
    { error: { ...error, requestId: response.headers.get('x-request-id') ?? '' } },
  ]);
}

test('a fresh read after an agent batch names its revision, client and fixed changes', async () => {
  const store = await fileStore();
  await agentBatch(store);
  const response = await testApp({ store }).app.request(path());
  const text = await response.text();
  expect([response.status, response.headers.get('cache-control'), JSON.parse(text)]).toEqual([
    200,
    'no-store',
    {
      edit: {
        revision: 2,
        client: 'test',
        changes: ['Changed the sort order', 'Edited the subtitle', 'Added an annotation'],
      },
    },
  ]);
  expect(text).not.toMatch(/Jane|98,000|Private|largest|chrome:|annotation:/);
});

test('an editor save over the agent batch keeps the batch and its revision', async () => {
  const store = await fileStore();
  await agentBatch(store);
  const { app } = testApp({ store });
  const saved = await app.request('/_studio/v1/charts/chart-1', {
    method: 'PUT',
    headers: { 'if-match': '"2"' },
    body: chartFixture('chart-1', { title: 'Mine' }).body,
  });
  const response = await app.request(path());
  expect([saved.status, (await store.getMeta('chart-1'))?.revision, await response.json()]).toEqual(
    [
      200,
      3,
      {
        edit: {
          revision: 2,
          client: 'test',
          changes: ['Changed the sort order', 'Edited the subtitle', 'Added an annotation'],
        },
      },
    ],
  );
});

test('a chart no agent has changed, and a store that keeps no summaries, read as null', async () => {
  const store = await fileStore();
  await store.put(chartFixture(), { expectedRevision: null });
  const memory = createMemoryStore();
  await memory.put(chartFixture());
  const responses = await Promise.all(
    [store, memory].map((s) => testApp({ store: s }).app.request(path())),
  );
  expect(
    await Promise.all(
      responses.map(async (r) => [r.status, r.headers.get('cache-control'), await r.json()]),
    ),
  ).toEqual([
    [200, 'no-store', { edit: null }],
    [200, 'no-store', { edit: null }],
  ]);
});

test('a missing, deleted or malformed chart id is the not found envelope', async () => {
  const store = await fileStore();
  await store.put(chartFixture(), { expectedRevision: null, origin: { by: 'Agent', changes: [] } });
  await store.put(chartFixture('chart-2'), { expectedRevision: null });
  await store.delete('chart-2', 200);
  const { app } = testApp({ store });
  for (const id of ['chart-9', 'chart-2', 'bad_name'])
    await failure(await app.request(path(id)), 404, {
      code: 'not_found',
      message: `There is no chart ${id}.`,
      id,
    });
});

test('a store failure while checking the chart is the internal envelope', async () => {
  const store = createMemoryStore();
  const failing = {
    ...store,
    getMeta: async () => {
      throw new Error('disk gone');
    },
  };
  const { app } = testApp({ store: failing });
  await failure(await app.request(path()), 500, {
    code: 'internal',
    message: 'Internal server error.',
  });
});

test('the OpenAPI document declares the route and its response schema', async () => {
  const { app } = testApp();
  const doc = await (await app.request('/openapi.json')).json();
  const operation = doc.paths['/_studio/v1/charts/{id}/last-agent-edit'];
  expect([
    Object.keys(operation),
    operation.get.operationId,
    Object.keys(operation.get.responses).sort(),
    doc.components.schemas.LastAgentEdit,
  ]).toEqual([
    ['get'],
    'getLastAgentEdit',
    ['200', '404', '500'],
    {
      type: 'object',
      properties: {
        edit: {
          type: ['object', 'null'],
          properties: {
            revision: { type: 'integer', exclusiveMinimum: 0 },
            client: { type: 'string', minLength: 1 },
            changes: { type: 'array', minItems: 1, items: { type: 'string', minLength: 1 } },
          },
          required: ['revision', 'client', 'changes'],
        },
      },
      required: ['edit'],
    },
  ]);
});
