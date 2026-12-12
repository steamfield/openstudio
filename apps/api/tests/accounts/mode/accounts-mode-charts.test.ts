/** Checks revision and member authorization policies through the assembled accounts app. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createApp } from '../../../src/app';
import { ErrorEnvelope } from '../../../src/errors';
import { createLogger } from '../../../src/logging';
import { accountsDeps, addMember, type Browser, setUp, signIn } from '../../helpers/accounts';

// One fixed clock for the whole file, near the real time because Better Auth reads Date.now
// for its own session dates while the fixture's sessions read this clock.
const NOW = Date.now();
const deps = accountsDeps({ now: () => NOW });
let browser: Browser;
const records: Record<string, unknown>[] = [];
beforeAll(async () => {
  await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  browser = await signIn(deps, 'bea@example.org');
});
afterAll(() => deps.db.close());

/** Creates a real memory library and an authenticated HTTP interface to it. */
function fixture() {
  const store = createMemoryStore();
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    token: 'unused',
    folder: '/charts',
    version: 'test',
    store,
    assets: { embedded: new Map() },
    logger: createLogger('info', {
      write: (line: string) => {
        records.push(JSON.parse(line));
      },
    }),
  });
  const request = (path: string, init: RequestInit = {}) => {
    const headers = new Headers({
      host: deps.site.host,
      origin: deps.site.origin,
      cookie: browser.cookie,
      'x-openstudio-token': browser.csrf,
      'x-request-id': 'chart-test',
    });
    new Headers(init.headers).forEach((value, name) => {
      headers.set(name, value);
    });
    return app.request(`${deps.site.origin}/_studio/v1${path}`, { ...init, headers });
  };
  const person = { id: browser.member.id, name: browser.member.name };
  return { store, request, attribution: { createdBy: person, updatedBy: person } };
}

const body = chartFixture().body;
const expected = { ...deriveMeta('chart-1', body, null, NOW), revision: 1 };

/** Sends the same conditional text write as the editor. */
function put(match: string, text = body): RequestInit {
  return {
    method: 'PUT',
    headers: { 'if-match': match, 'content-type': 'text/plain' },
    body: text,
  };
}

test('accounts require a revision instead of wildcard overwrites', async () => {
  const { store, request, attribution } = fixture();
  const created = await request('/charts/chart-1', put('*'));
  expect([created.status, await created.json()]).toEqual([200, { ...expected, ...attribution }]);
  const response = await request(
    '/charts/chart-1',
    put('*', chartFixture('chart-1', { title: 'Refused' }).body),
  );
  expect([
    response.status,
    ErrorEnvelope.parse(await response.json()),
    await store.get('chart-1'),
  ]).toEqual([
    412,
    {
      error: {
        code: 'precondition_failed',
        message: 'Read the chart revision before saving it.',
        current: { ...expected, ...attribution },
        requestId: 'chart-test',
      },
    },
    { meta: expected, body },
  ]);
});

test('a quoted current revision saves and a stale revision keeps the complete current chart', async () => {
  const { store, request, attribution } = fixture();
  await request('/charts/chart-1', put('*'));
  const revised = chartFixture('chart-1', { title: 'Updated' }).body;
  const current = { ...deriveMeta('chart-1', revised, expected, NOW), revision: 2 };
  const updated = await request('/charts/chart-1', put('"1"', revised));
  expect([updated.status, await updated.json(), await store.get('chart-1')]).toEqual([
    200,
    { ...current, ...attribution },
    { meta: current, body: revised },
  ]);
  const refused = await request('/charts/chart-1', put('"1"'));
  expect([
    refused.status,
    ErrorEnvelope.parse(await refused.json()),
    await store.get('chart-1'),
  ]).toEqual([
    412,
    {
      error: {
        code: 'precondition_failed',
        message: 'This chart was changed in another tab.',
        current: { ...current, ...attribution },
        requestId: 'chart-test',
      },
    },
    { meta: current, body: revised },
  ]);
});

test('member purge returns forbidden, retains trash and logs its request id and code', async () => {
  const { store, request, attribution } = fixture();
  await request('/charts/chart-1', put('*'));
  const deleted = await request('/charts/chart-1?at=50', { method: 'DELETE' });
  expect([deleted.status, await deleted.text()]).toEqual([204, '']);
  const deletedList = {
    charts: [{ ...expected, ...attribution, revision: 2, deletedAt: 50 }],
    misnamed: [],
  };
  const before = await request('/charts?includeDeleted=1');
  expect([before.status, await before.json()]).toEqual([200, deletedList]);
  const response = await request('/purge', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ before: 100 }),
  });
  expect([
    response.status,
    ErrorEnvelope.parse(await response.json()),
    await store.get('chart-1'),
  ]).toEqual([
    403,
    {
      error: {
        code: 'forbidden',
        message: 'Only admins can purge deleted charts.',
        requestId: 'chart-test',
      },
    },
    { meta: { ...expected, revision: 2, deletedAt: 50 }, body },
  ]);
  const after = await request('/charts?includeDeleted=1');
  expect([after.status, await after.json()]).toEqual([200, deletedList]);
  expect(records.filter((r) => r.msg === 'request' && r.status === 403)).toEqual([
    {
      level: 'info',
      time: expect.any(String),
      msg: 'request',
      requestId: 'chart-test',
      method: 'POST',
      route: '/_studio/v1/purge',
      status: 403,
      code: 'forbidden',
      durationMs: expect.any(Number),
    },
  ]);
});
