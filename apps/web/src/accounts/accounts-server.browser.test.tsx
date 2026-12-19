/** Exercises accounts sessions, proxy isolation and the editor store's page-tag refresh. */
import { serializeProject } from '@openstudio/core/project';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { ForbiddenError, SignedOutError } from '@openstudio/library/errors';
import { searchFields } from '@openstudio/library/search-fields';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, it, onTestFinished } from 'vitest';
import { commands } from 'vitest/browser';
import { actOnCharts } from '../charts/bulk-actions';
import { deleteLibraryProject } from '../charts/project-actions';
import { openStore } from '../store/open-store';
import { accountsServer } from '../test/local-server';
import { recordStudioExchanges } from '../test/network/studio-server';

function seededChart() {
  return {
    id: expect.any(String),
    title: 'Amazon pulls away from its peers',
    search: chartFixture().meta.search,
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
  const firstRecord = chartFixture(
    'first-chart',
    { title: 'First workspace' },
    serializeProject(chartProject('line', { title: 'First workspace' })),
  );
  const secondRecord = chartFixture(
    'second-chart',
    { title: 'Second workspace' },
    serializeProject(chartProject('line', { title: 'Second workspace' })),
  );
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
  const exchanges = recordStudioExchanges();
  const opened = await openStore();
  const record = chartFixture(
    'reconnected-chart',
    { title: 'Saved after signing in again' },
    serializeProject(chartProject('line', { title: 'Saved after signing in again' })),
  );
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
  expect(exchanges.map(({ path, status }) => ({ path, status }))).toEqual([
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

it("member commands use independent sessions and reuse each member's agent token", async () => {
  const server = await accountsServer();
  const admin = server.as(server.accounts.admin.email);
  expect(await admin.request('/me')).toEqual({
    status: 200,
    body: {
      id: expect.any(String),
      name: 'Ada',
      email: server.accounts.admin.email,
      role: 'admin',
      workspace: 'Metro Desk',
    },
  });
  await expect(server.as('unknown@example.org').request('/me')).rejects.toThrow(
    'No fixture member has email unknown@example.org.',
  );
  const added = await server.addMember({ name: 'Lin', email: 'lin@example.org', role: 'member' });
  const lin = server.as(added.email);
  const me = await lin.request('/me');
  expect(me).toEqual({
    status: 200,
    body: {
      id: expect.any(String),
      name: 'Lin',
      email: added.email,
      role: 'member',
      workspace: 'Metro Desk',
    },
  });
  const linId =
    me.body !== null && typeof me.body === 'object' && 'id' in me.body ? me.body.id : null;
  const rainfall = chartProject('line', { title: 'Rainfall' });
  const record = chartFixture(
    'lin-chart',
    { title: 'Rainfall', search: searchFields(rainfall) },
    serializeProject(rainfall),
  );
  const saved = await lin.request('/charts/lin-chart', {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain', 'If-None-Match': '*' },
    body: record.body,
  });
  expect(saved).toEqual({
    status: 200,
    body: {
      ...record.meta,
      revision: 1,
      createdAt: expect.any(Number),
      updatedAt: expect.any(Number),
      bytes: expect.any(Number),
      thumbnail: expect.any(String),
      createdBy: { id: linId, name: 'Lin' },
      updatedBy: { id: linId, name: 'Lin' },
    },
  });
  const { charts } = await server.listCharts();
  const listing = {
    jsonrpc: '2.0',
    id: 1,
    result: {
      resultType: 'complete',
      _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'openstudio', version: APP_VERSION } },
      content: [
        {
          type: 'text',
          text: [
            `${charts.length} charts`,
            ...charts.map(
              (meta) => `${meta.id}  ${meta.title}  ${meta.typeLabel}  revision ${meta.revision}`,
            ),
          ].join('\n'),
        },
      ],
    },
  };
  expect(await admin.mcp('list_charts', {})).toEqual(listing);
  expect(await Promise.all([lin.mcp('list_charts', {}), lin.mcp('list_charts', {})])).toEqual([
    listing,
    listing,
  ]);
  const token = {
    id: expect.any(String),
    name: 'Browser test agent',
    createdAt: expect.any(Number),
    lastUsedAt: expect.any(Number),
    expiresAt: null,
  };
  expect(await admin.request('/me/tokens')).toEqual({ status: 200, body: [token] });
  expect(await lin.request('/me/tokens')).toEqual({ status: 200, body: [token] });
  const profile = await server.request('/me');
  expect([profile.status, await profile.json()]).toEqual([
    200,
    {
      id: expect.any(String),
      name: 'Ada',
      email: server.accounts.admin.email,
      role: 'admin',
      workspace: 'Metro Desk',
    },
  ]);
});

it('an agent and a signed-in user share filing without granting away project ownership', async () => {
  const server = await accountsServer();
  const agent = server.as(server.accounts.member.email);
  const { store } = await openStore();
  const published = await store.put(chartFixture('schools', { title: 'Enrollment' }), {
    expectedRevision: null,
  });
  const original = await store.get(published.id);
  const desk = await store.projects.create({ name: 'Sunday', note: 'Runs online' });
  const refused = await agent.mcp('update_project', { id: desk.id, name: 'Elsewhere' });
  expect(refused).toMatchObject({ result: { isError: true } });
  expect(await store.projects.list()).toEqual([desk]);
  await agent.mcp('move_charts', { ids: [published.id], projectId: desk.id });
  expect(await store.get(published.id)).toEqual({
    ...original,
    meta: { ...published, projectId: desk.id },
  });
  await agent.mcp('create_project', { name: 'Schools', note: 'Student counts' });
  const [schools] = await store.projects.list();
  const member = await agent.request('/me');
  expect(member.status).toBe(200);
  const memberId =
    member.body && typeof member.body === 'object' && 'id' in member.body ? member.body.id : null;
  expect(await store.projects.list()).toEqual([
    {
      id: expect.any(String),
      createdAt: expect.any(Number),
      archived: false,
      createdBy: { id: memberId, name: 'Bea' },
      visibility: 'workspace',
      name: 'Schools',
      note: 'Student counts',
    },
    desk,
  ]);
  const receipt = await store.projects.remove(schools.id);
  expect(await store.projects.restore(receipt)).toEqual(schools);
  await agent.mcp('update_project', { id: schools.id, archived: true });
  expect(await store.projects.list()).toEqual([{ ...schools, archived: true }, desk]);
});

it('a refused project deletion leaves its charts untouched and a member can still undo a move out of the archive', async () => {
  const server = await accountsServer({ as: 'member' });
  const admin = server.as(server.accounts.admin.email);
  await admin.mcp('create_project', { name: 'Investigations' });
  const { store, location } = await openStore();
  const [group] = await store.projects.list();
  const chart = await store.put(chartFixture('headline'), { expectedRevision: null });
  await store.projects.move(chart.id, group.id);
  const original = await store.get(chart.id);
  await expect(deleteLibraryProject(store, location, group, true)).rejects.toBeInstanceOf(
    ForbiddenError,
  );
  expect(await store.get(chart.id)).toEqual(original);
  await admin.mcp('update_project', { id: group.id, archived: true });
  const moved = await actOnCharts(store, location, [{ ...chart, projectId: group.id }], {
    kind: 'move',
    projectId: null,
  });
  expect(await store.getMeta(chart.id)).toEqual(chart);
  expect(await moved.undo?.()).toEqual({ message: 'Moved 1 chart back.', failed: [] });
  expect([await store.get(chart.id), await store.projects.list()]).toEqual([
    original,
    [{ ...group, archived: true }],
  ]);
});
