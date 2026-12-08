/** Exercises accounts sessions, proxy isolation and the editor store's page-tag refresh. */
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { SignedOutError } from '@openstudio/library/errors';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, it, onTestFinished } from 'vitest';
import { commands } from 'vitest/browser';
import { openStore } from '../store/open-store';
import { accountsServer } from './local-server';

function seededChart() {
  return {
    id: expect.any(String),
    title: 'Amazon pulls away from its peers',
    typeLabel: 'Line chart',
    createdAt: expect.any(Number),
    updatedAt: expect.any(Number),
    revision: 1,
    bytes: expect.any(Number),
    formatVersion: 2,
    status: 'ok',
    thumbnail: expect.any(String),
    themeId: 'clarity',
  };
}

it('Ada lists charts through the proxy and a missing session receives the complete signed-out refusal', async () => {
  const server = await accountsServer();
  await expect(commands.localRead(server.key, '.openstudio/token')).rejects.toThrow('ENOENT');
  await expect(server.signIn('unknown@example.org')).rejects.toThrow(
    'No fixture member has email unknown@example.org.',
  );
  await expect(server.signOut('unknown@example.org')).rejects.toThrow(
    'No fixture member has email unknown@example.org.',
  );
  const response = await server.request('/charts');
  expect([response.status, await response.json()]).toEqual([
    200,
    { charts: [seededChart()], misnamed: [] },
  ]);
  expect(
    JSON.parse(
      document.querySelector<HTMLMetaElement>('meta[name="openstudio-server"]')?.content ?? 'null',
    ),
  ).toEqual({
    token: server.token,
    folder: server.folder,
    version: APP_VERSION,
    mode: 'accounts',
  });
  const signedOut = await server.request('/charts', { credentials: 'omit' });
  expect([signedOut.status, await signedOut.json()]).toEqual([
    401,
    {
      error: {
        code: 'signed_out',
        message: 'Signed out. Sign in again to save.',
        requestId: expect.any(String),
      },
    },
  ]);
});

it('two accounts servers keep their cookies, charts, members and event requests isolated', async () => {
  const first = await accountsServer();
  const firstBefore = await first.listCharts();
  const firstStore = await openStore();
  const second = await accountsServer();
  const secondBefore = await second.listCharts();
  // The second store reads the second server's page tag in this iframe.
  document.querySelector<HTMLMetaElement>('meta[name="openstudio-server"]')?.remove();
  const secondStore = await openStore();
  const firstRecord = chartFixture('first-chart', { title: 'First workspace' });
  const secondRecord = chartFixture('second-chart', { title: 'Second workspace' });
  const firstMeta = await firstStore.store.put(firstRecord, { expectedRevision: null });
  const secondMeta = await secondStore.store.put(secondRecord, { expectedRevision: null });
  expect(await first.listCharts()).toEqual({
    charts: [firstMeta, ...firstBefore.charts],
    misnamed: [],
  });
  expect(await second.listCharts()).toEqual({
    charts: [secondMeta, ...secondBefore.charts],
    misnamed: [],
  });
  expect(await firstStore.store.list()).toEqual([firstMeta, ...firstBefore.charts]);
  expect(await secondStore.store.list()).toEqual([secondMeta, ...secondBefore.charts]);
  await second.signIn(second.accounts.member.email);
  const profile = await second.request('/me');
  expect([profile.status, await profile.json()]).toEqual([
    200,
    {
      id: expect.any(String),
      name: 'Bea',
      email: 'bea@example.org',
      role: 'member',
      workspace: 'Metro Desk',
    },
  ]);
  const controller = new AbortController();
  onTestFinished(() => controller.abort());
  const events = await first.request('/events', { signal: controller.signal });
  expect([events.status, events.headers.get('content-type')]).toEqual([200, 'text/event-stream']);
  await events.body?.cancel();
  await second.signOut(second.accounts.member.email);
  await expect(secondStore.store.list()).rejects.toThrow(SignedOutError);
  expect(await firstStore.store.list()).toEqual([firstMeta, ...firstBefore.charts]);
});

it('a stale write refreshes the page tag once after Ada signs out and signs in again', async () => {
  const server = await accountsServer();
  const before = await server.listCharts();
  const send = globalThis.fetch;
  const traffic: { path: string; status: number }[] = [];
  onTestFinished(() => {
    globalThis.fetch = send;
  });
  globalThis.fetch = async (input, init) => {
    const response = await send(input, init);
    traffic.push({
      path: typeof input === 'string' ? input.replace(location.origin, '') : String(input),
      status: response.status,
    });
    return response;
  };
  const opened = await openStore();
  const record = chartFixture('reconnected-chart', { title: 'Saved after signing in again' });
  await server.signOut(server.accounts.admin.email);
  await expect(opened.store.list()).rejects.toThrow(SignedOutError);
  const fresh = await server.signIn(server.accounts.admin.email);
  expect(fresh.token).not.toBe(server.token);
  const refused = await server.request('/charts/reconnected-chart', {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain', 'If-None-Match': '*' },
    body: record.body,
  });
  expect([refused.status, await refused.json()]).toEqual([
    403,
    {
      error: {
        code: 'csrf',
        message: 'This page is out of date. Reload it and try again.',
        requestId: expect.any(String),
      },
    },
  ]);
  const stored = await opened.store.put(record, { expectedRevision: null });
  expect(traffic).toEqual([
    { path: '/_studio/v1/charts', status: 401 },
    { path: '/_studio/v1/charts/reconnected-chart', status: 403 },
    { path: '/_studio/v1/charts/reconnected-chart', status: 403 },
    { path: './', status: 200 },
    { path: '/_studio/v1/charts/reconnected-chart', status: 200 },
  ]);
  const saved = await opened.store.get(record.meta.id);
  expect(saved).toEqual({ meta: stored, body: expect.any(String) });
  expect(JSON.parse(saved?.body ?? 'null')).toEqual(JSON.parse(record.body));
  expect(await server.listCharts()).toEqual({ charts: [stored, ...before.charts], misnamed: [] });
  expect(opened.token?.currentToken()).toBe(fresh.token);
});
