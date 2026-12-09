/** Checks revision policy and purge authorization through chart HTTP routes. */

import { expect, test } from 'bun:test';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { statusFor } from '@openstudio/library/wire';
import type { Member } from '../../src/accounts/types';
import { createRouter } from '../../src/router';
import { chartRoutes } from '../../src/routes/charts';

const member: Member = { id: 'm1', name: 'Member', email: 'm1@example.test', role: 'member' };
const admin: Member = { ...member, id: 'admin', role: 'admin' };
const requestId = 'member-scope-test';
const body = chartFixture().body;
const path = '/charts/chart-1';
const expected = { ...deriveMeta('chart-1', body, null, 1000), revision: 1 };

function chartApp(requireRevision?: boolean, signedIn: Member | null = member) {
  const store = createMemoryStore();
  const app = createRouter();
  app.use(async (c, next) => {
    c.set('member', signedIn);
    c.set('requestId', requestId);
    await next();
  });
  app.onError((error, c) => {
    const wire = statusFor(error, {
      conditional:
        c.req.header('If-Match') !== undefined || c.req.header('If-None-Match') !== undefined,
    });
    if (!wire) throw error;
    const { status, ...failure } = wire;
    return c.json({ error: { ...failure, requestId: c.get('requestId') } }, status);
  });
  app.route('/', chartRoutes(store, { now: () => 1000, requireRevision }));
  return { app, store };
}

function put(match: string, text = body): RequestInit {
  return {
    method: 'PUT',
    headers: { 'If-Match': match, 'content-type': 'text/plain' },
    body: text,
  };
}

test('required revisions reject wildcard overwrites with 412 and the complete current metadata', async () => {
  const { app, store } = chartApp(true);
  await app.request(path, { method: 'PUT', body });
  const response = await app.request(
    path,
    put('*', chartFixture('chart-1', { title: 'Refused' }).body),
  );
  expect([response.status, await response.json(), await store.get('chart-1')]).toEqual([
    412,
    {
      error: {
        code: 'precondition_failed',
        message: 'Read the chart revision before saving it.',
        current: expected,
        requestId,
      },
    },
    { meta: expected, body },
  ]);
});

test('required revisions still allow wildcard creation of a missing chart', async () => {
  const { app, store } = chartApp(true);
  const response = await app.request(path, put('*'));
  expect([response.status, await response.json(), await store.get('chart-1')]).toEqual([
    200,
    expected,
    { meta: expected, body },
  ]);
});

test('required revisions allow a quoted current revision and keep stale matches at 412', async () => {
  const { app, store } = chartApp(true);
  await app.request(path, put('*'));
  const revised = chartFixture('chart-1', { title: 'Updated' }).body;
  const current = { ...deriveMeta('chart-1', revised, expected, 1000), revision: 2 };
  const updated = await app.request(path, put('"1"', revised));
  expect([updated.status, await updated.json(), await store.get('chart-1')]).toEqual([
    200,
    current,
    { meta: current, body: revised },
  ]);
  const refused = await app.request(path, put('"1"'));
  expect([refused.status, await refused.json(), await store.get('chart-1')]).toEqual([
    412,
    {
      error: {
        code: 'precondition_failed',
        message: 'This chart was changed in another tab.',
        current,
        requestId,
      },
    },
    { meta: current, body: revised },
  ]);
});

test.each([
  false,
  undefined,
])('revision policy %s preserves wildcard overwrites', async (policy) => {
  const { app, store } = chartApp(policy);
  await app.request(path, put('*'));
  const revised = chartFixture('chart-1', { title: 'Updated' }).body;
  const current = { ...deriveMeta('chart-1', revised, expected, 1000), revision: 2 };
  const response = await app.request(path, put('*', revised));
  expect([response.status, await response.json(), await store.get('chart-1')]).toEqual([
    200,
    current,
    { meta: current, body: revised },
  ]);
});

test('a member cannot purge and gets the forbidden envelope without losing deleted charts', async () => {
  const { app, store } = chartApp();
  await app.request(path, put('*'));
  await store.delete('chart-1', 50);
  const deleted = { meta: { ...expected, revision: 2, deletedAt: 50 }, body };
  const response = await app.request('/purge', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ before: 100 }),
  });
  expect([response.status, await response.json(), await store.get('chart-1')]).toEqual([
    403,
    { error: { code: 'forbidden', message: 'Only admins can purge deleted charts.', requestId } },
    deleted,
  ]);
});

test.each([
  admin,
  null,
])('an admin or null member (%j) can purge deleted charts', async (signedIn) => {
  const { app, store } = chartApp(false, signedIn);
  await app.request(path, put('*'));
  await store.delete('chart-1', 50);
  const response = await app.request('/purge', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ before: 100 }),
  });
  expect([response.status, await response.json(), await store.get('chart-1')]).toEqual([
    200,
    { purged: 1 },
    null,
  ]);
});
