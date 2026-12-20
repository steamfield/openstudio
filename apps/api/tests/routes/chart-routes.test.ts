import { expect, it, onTestFinished } from 'bun:test';
import { ImportRefusedError } from '@openstudio/core/errors';
import { MAX_PROJECT_BYTES, newProject } from '@openstudio/core/project';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { StoreFullError } from '@openstudio/library/errors';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import type { ChartStore } from '@openstudio/library/types';
import { ErrorEnvelope } from '../../src/errors';
import { createFileStore } from '../../src/file-store/file-store';
import { testApp } from '../helpers/app';
import { tempFolder } from '../helpers/temp-folder';

const path = '/_studio/v1/charts/chart-1';
const body = chartFixture().body;
const put = (fields: Record<string, string | undefined> = {}, text = body): RequestInit => {
  const headers = new Headers();
  for (const [key, value] of Object.entries(fields))
    if (value !== undefined) headers.set(key, value);
  return { method: 'PUT', headers, body: text };
};
const expected = { ...deriveMeta('chart-1', body, null, 1000), revision: 1 };

async function failure(
  response: Response,
  status: number,
  error: Omit<ErrorEnvelope['error'], 'requestId'>,
) {
  expect([
    response.status,
    response.headers.get('content-type')?.split(';')[0],
    ErrorEnvelope.parse(await response.json()),
  ]).toEqual([
    status,
    'application/json',
    { error: { ...error, requestId: response.headers.get('x-request-id') ?? '' } },
  ]);
}

it('creates from raw text, derives metadata, returns ETag and lists the exact envelope', async () => {
  const { app, requests } = testApp({ now: () => 1000 });
  const created = await app.request(
    path,
    put({ 'If-None-Match': '*', 'Content-Type': 'application/json' }),
  );
  expect([created.status, await created.json()]).toEqual([200, expected]);
  expect(requests()).toEqual([
    expect.objectContaining({
      level: 'info',
      method: 'PUT',
      route: '/_studio/v1/charts/:id',
      status: 200,
      requestId: created.headers.get('x-request-id') ?? '',
    }),
  ]);
  const read = await app.request(path);
  expect([read.status, read.headers.get('ETag'), await read.json()]).toEqual([
    200,
    '"1"',
    { meta: expected, body },
  ]);
  const meta = await app.request(`${path}/meta`);
  expect([meta.status, await meta.json()]).toEqual([200, expected]);
  const list = await app.request('/_studio/v1/charts');
  expect([list.status, await list.json()]).toEqual([200, { charts: [expected], misnamed: [] }]);
});

it('creates without a precondition only when missing and rejects an existing chart with 409', async () => {
  const { app, store } = testApp({ now: () => 1000 });
  const created = await app.request(path, put());
  expect([created.status, await created.json()]).toEqual([200, expected]);
  await failure(await app.request(path, put()), 409, {
    code: 'conflict',
    message: 'Read the chart revision before saving it.',
    current: expected,
  });
  expect(await store.get('chart-1')).toEqual({ meta: expected, body });
});

it('checks revisions and create-only preconditions, returning the complete current metadata', async () => {
  const { app, store } = testApp({ now: () => 1000 });
  await app.request(path, put({ 'If-None-Match': '*' }));
  const updated = await app.request(path, put({ 'If-Match': '"1"' }));
  const current = { ...expected, revision: 2 };
  expect([updated.status, await updated.json()]).toEqual([200, current]);
  const read = await app.request(path);
  expect([read.status, read.headers.get('ETag'), await read.json()]).toEqual([
    200,
    '"2"',
    { meta: current, body },
  ]);
  for (const headers of [{ 'If-Match': '"1"' }, { 'If-None-Match': '*' }] satisfies HeadersInit[]) {
    await failure(
      await app.request(path, put(headers, chartFixture('chart-1', { title: 'Refused' }).body)),
      412,
      { code: 'precondition_failed', message: 'This chart was changed in another tab.', current },
    );
    expect(await store.get('chart-1')).toEqual({ meta: current, body });
  }
  await failure(await app.request('/_studio/v1/charts/missing', put({ 'If-Match': '"1"' })), 412, {
    code: 'precondition_failed',
    message: 'This chart was changed in another tab.',
    current: null,
  });
});

it.each(['missing', 'live', 'deleted'])(
  'If-Match wildcard unconditionally writes a %s chart while retaining its deletion state',
  async (state) => {
    const { app, store } = testApp({ now: () => 1000 });
    if (state !== 'missing') await app.request(path, put({ 'If-None-Match': '*' }));
    if (state === 'deleted') await store.delete('chart-1', 500);
    const previous = await store.getMeta('chart-1');
    const revised = chartFixture('chart-1', { title: 'Replacement' }).body;
    const response = await app.request(path, put({ 'If-Match': '*' }, revised));
    const meta = {
      ...deriveMeta('chart-1', revised, previous, 1000),
      revision: (previous?.revision ?? 0) + 1,
      ...(state === 'deleted' ? { deletedAt: 500 } : {}),
    };
    expect([response.status, await response.json(), await store.get('chart-1')]).toEqual([
      200,
      meta,
      { meta, body: revised },
    ]);
  },
);

it.each([
  ['', 'This is not a valid Studio project.'],
  ['{broken', 'This is not a valid Studio project.'],
  [
    '{"version":2}',
    'Spec error: spec must have a "mark" field for charts, a "layer" array for layered charts, or a "type" field for tables/graphs/sankey/tilemap/map/barlist/race',
  ],
  [
    JSON.stringify({ format: 'openchart-studio', version: 6 }),
    'Saved by a newer OpenStudio. Update this install to open it.',
  ],
])(
  'invalid raw project %j is 422 before any store access and leaves the old record intact',
  async (invalid, expectedMessage) => {
    const memory = createMemoryStore();
    const meta = await memory.put(chartFixture());
    const original = await memory.get(meta.id);
    const forbidden = () => {
      throw new Error('Parsing must precede store access');
    };
    const { app } = testApp({ store: { ...memory, getMeta: forbidden, put: forbidden } });
    const response = await app.request(path, put({}, invalid));
    expect(response.status).toBe(422);
    const error = ErrorEnvelope.parse(await response.json());
    expect(error).toEqual({
      error: {
        code: 'unprocessable',
        message: expectedMessage,
        requestId: response.headers.get('x-request-id') ?? '',
      },
    });
    expect(await memory.get(meta.id)).toEqual(original);
  },
);

it.each([MAX_PROJECT_BYTES + 1, MAX_PROJECT_BYTES + 65_537])(
  'refuses %i bytes with the same 413 sentence and no stored chart',
  async (bytes) => {
    const { app, store } = testApp();
    await failure(await app.request(path, put({}, 'x'.repeat(bytes))), 413, {
      code: 'payload_too_large',
      message: 'Choose a Studio project smaller than 20 MB.',
    });
    expect(await store.list({ includeDeleted: true })).toEqual([]);
  },
);

it.each(['memory', 'file'])(
  'refuses a small upload whose prepared rows exceed 20 MB in the %s store',
  async (kind) => {
    const folder =
      kind === 'file'
        ? await createFileStore(tempFolder('studio-prepared-size-'), { now: () => 100 })
        : undefined;
    if (folder) onTestFinished(() => folder.close());
    const { app, store } = testApp({ store: folder });
    const table = newProject({
      type: 'table',
      columns: [{ key: 'Notes' }],
      data: [{ Notes: 'Old' }],
    });
    const text = JSON.stringify({ ...table, source: [{ Notes: 'x'.repeat(10_000_001) }] });
    const response = await app.request(path, put({}, text));
    await failure(response, 413, {
      code: 'payload_too_large',
      message:
        kind === 'memory'
          ? 'This project exceeds 20 MB. Reduce the source data before saving.'
          : 'Choose a Studio project smaller than 20 MB.',
    });
    expect(await store.list({ includeDeleted: true })).toEqual([]);
  },
);

it('lists misnamed files separately and includes deleted charts only when requested', async () => {
  const store = {
    ...createMemoryStore(),
    misnamed: async () => ['bad name.json', 'chart_2.studio.json'],
  };
  const { app } = testApp({ store, now: () => 1000 });
  await app.request(path, put());
  await store.delete('chart-1', 50);
  for (const [query, charts] of [
    ['', []],
    ['?includeDeleted=1', [{ ...expected, deletedAt: 50, revision: 2 }]],
  ] as const) {
    const response = await app.request(`/_studio/v1/charts${query}`);
    expect([response.status, await response.json()]).toEqual([
      200,
      { charts, misnamed: ['bad name.json', 'chart_2.studio.json'] },
    ]);
  }
});

it('deletes, restores and purges by cutoff while preserving retained and live charts', async () => {
  const { app, store } = testApp({ now: () => 1000 });
  await app.request(path, put());
  const removed = await app.request(`${path}?at=50`, { method: 'DELETE' });
  expect([removed.status, await removed.text(), await store.get('chart-1')]).toEqual([
    204,
    '',
    { meta: { ...expected, revision: 2, deletedAt: 50 }, body },
  ]);
  const restored = await app.request(`${path}/restore`, { method: 'POST' });
  expect([restored.status, await restored.text(), await store.get('chart-1')]).toEqual([
    204,
    '',
    { meta: { ...expected, revision: 3 }, body },
  ]);
  await failure(await app.request(`${path}/restore`, { method: 'POST' }), 409, {
    code: 'conflict',
    message: 'This chart is already live.',
    current: { ...expected, revision: 3 },
  });
  await store.put(chartFixture('kept'));
  await store.put(chartFixture('cutoff'));
  await store.put(chartFixture('live'));
  await store.delete('kept', 49);
  await store.delete('cutoff', 50);
  await store.delete('chart-1', 49);
  const purged = await app.request('/_studio/v1/purge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ before: 50, keep: ['kept'] }),
  });
  expect([
    purged.status,
    await purged.json(),
    await store.get('chart-1'),
    (await store.list({ includeDeleted: true })).map((row) => row.id).sort(),
  ]).toEqual([200, { purged: 1 }, null, ['cutoff', 'kept', 'live']]);
});

it.each([
  ['get', '', 'GET'],
  ['meta', '/meta', 'GET'],
  ['delete', '?at=1', 'DELETE'],
  ['restore', '/restore', 'POST'],
])('a missing chart on %s returns the id in the 404 envelope', async (_, suffix, method) => {
  const { app } = testApp();
  await failure(await app.request(`${path}${suffix}`, { method }), 404, {
    code: 'not_found',
    id: 'chart-1',
    message: 'There is no chart chart-1.',
  });
});

it.each([
  ['a'.repeat(65), 'a'.repeat(65)],
  ['..%2F', '../'],
  ['encoded%2Fslash', 'encoded/slash'],
  ['bad_name', 'bad_name'],
  ['bad%ZZ', 'bad%ZZ'],
])('invalid id %s is 404 before any store call on every id route', async (id, echoedId) => {
  const forbidden = () => {
    throw new Error('Invalid id reached store');
  };
  const store: ChartStore = {
    projects: createMemoryStore().projects,
    kind: 'memory',
    list: forbidden,
    get: forbidden,
    getMeta: forbidden,
    put: forbidden,
    putAssistant: forbidden,
    getAssistant: forbidden,
    delete: forbidden,
    restore: forbidden,
    purge: forbidden,
  };
  const { app } = testApp({ store });
  for (const [suffix, init] of [
    ['', {}],
    ['/meta', {}],
    ['/assistant', {}],
    [
      '/assistant',
      { method: 'PUT', headers: { 'content-type': 'application/json' }, body: 'null' },
    ],
    ['', put()],
    ['?at=1', { method: 'DELETE' }],
    ['/restore', { method: 'POST' }],
  ] satisfies [string, RequestInit][]) {
    const response = await app.request(`/_studio/v1/charts/${id}${suffix}`, init);
    expect(response.status).toBe(404);
    const error = ErrorEnvelope.parse(await response.json());
    expect(error).toEqual({
      error: {
        code: 'not_found',
        id: echoedId,
        message: `There is no chart ${echoedId}.`,
        requestId: response.headers.get('x-request-id') ?? '',
      },
    });
  }
});

it.each([
  { 'If-Match': '1' },
  { 'If-Match': 'W/"1"' },
  { 'If-Match': '"-1"' },
  { 'If-Match': '"1.5"' },
  { 'If-Match': '"9007199254740992"' },
  { 'If-None-Match': '"1"' },
  { 'If-Match': '"1"', 'If-None-Match': '*' },
] satisfies HeadersInit[])(
  'malformed preconditions %j are 400 without writing',
  async (headers) => {
    const { app, store } = testApp();
    await failure(await app.request(path, put(headers)), 400, {
      code: 'bad_request',
      message: 'Invalid request.',
    });
    expect(await store.list()).toEqual([]);
  },
);

it.each(['put', 'delete', 'restore', 'purge'])(
  'reports a full store during %s with the 507 envelope',
  async (operation) => {
    const store = createMemoryStore();
    await store.put(chartFixture());
    await store.delete('chart-1', 1);
    const full = () => {
      throw new StoreFullError('Disk is full.');
    };
    const { app } = testApp({
      store: { ...store, put: full, delete: full, restore: full, purge: full },
    });
    let response: Response;
    if (operation === 'put') response = await app.request(path, put({ 'If-Match': '*' }));
    else if (operation === 'purge')
      response = await app.request('/_studio/v1/purge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"before":2}',
      });
    else
      response = await app.request(`${path}${operation === 'delete' ? '?at=2' : '/restore'}`, {
        method: operation === 'delete' ? 'DELETE' : 'POST',
      });
    await failure(response, 507, { code: 'insufficient_storage', message: 'Disk is full.' });
  },
);

it('carries a store size refusal through the same 413 envelope', async () => {
  const { app } = testApp({
    store: {
      ...createMemoryStore(),
      put: async () => {
        throw new ImportRefusedError('Choose a Studio project smaller than 20 MB.');
      },
    },
  });
  await failure(await app.request(path, put()), 413, {
    code: 'payload_too_large',
    message: 'Choose a Studio project smaller than 20 MB.',
  });
});

it('identifies the local API and supplied version in OpenAPI', async () => {
  const { app } = testApp();
  const response = await app.request('/openapi.json');
  const document = await response.json();
  expect([response.status, document.info]).toEqual([
    200,
    { title: 'OpenStudio local API', version: 'test-version' },
  ]);
});
