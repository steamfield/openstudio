/** Exercises the spawned server options through real HTTP and browser credentials. */
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { readServerTag } from '@openstudio/library/location';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import type { ChartMeta } from '@openstudio/library/types';
import { expect, it } from 'vitest';
import { createAccountsApi } from '../accounts/api';
import { openStore } from '../store/open-store';
import { accountsServer } from './local-server';
import { enableAssistant, json, OPENROUTER_KEY, spend } from './organization-assistant';
import { renderStudio } from './studio';

it('proxies health and lists a chart written into the local folder by a browser command', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/' });
  const local = studio.local;
  if (!local) throw new Error('The local harness did not return its server helpers.');
  expect(
    readServerTag(
      document.querySelector<HTMLMetaElement>('meta[name="openstudio-server"]')?.content ?? null,
    ),
  ).toEqual({
    folder: local.folder,
    token: local.token,
    version: APP_VERSION,
  });
  const health = await local.request('/health');
  expect([health.status, await health.json()]).toEqual([
    200,
    { version: APP_VERSION, folder: local.folder, build: expect.any(String) },
  ]);
  const before: { charts: ChartMeta[]; misnamed: string[] } = await (
    await local.request('/charts')
  ).json();
  expect(before.misnamed).toEqual([]);
  const record = chartFixture('command-written', { title: 'Written outside the editor' });
  const filesBefore = await local.listCharts();
  await local.writeFile('charts/command-written.studio.json', record.body);
  expect(await local.readFile('charts/command-written.studio.json')).toBe(record.body);
  expect(await local.listCharts()).toEqual([...filesBefore, 'command-written.studio.json'].sort());
  const response = await local.request('/charts');
  const expected = {
    id: 'command-written',
    search: record.meta.search,
    title: 'Written outside the editor',
    typeLabel: 'Line chart',
    createdAt: expect.any(Number),
    updatedAt: expect.any(Number),
    revision: 1,
    bytes: new TextEncoder().encode(record.body).length,
    formatVersion: 2,
    status: 'ok',
    thumbnail: expect.any(String),
    themeId: 'clarity',
  };
  expect([response.status, await response.json()]).toEqual([
    200,
    {
      charts: [expected, ...before.charts],
      misnamed: [],
    },
  ]);
  await local.stop();
  await local.restart();
  const restartedHealth = await local.request('/health');
  expect([restartedHealth.status, await restartedHealth.json()]).toEqual([
    200,
    { version: APP_VERSION, folder: local.folder, build: expect.any(String) },
  ]);
});

it('redirects a queued key check with its real authorization header', async () => {
  const server = await accountsServer({ provider: true });
  await server.provider.queue('/openrouter.ai/api/v1/key', {
    status: 200,
    json: { data: { label: 'test' } },
  });
  expect(
    await server
      .as(server.accounts.admin.email)
      .request('/admin/assistant/keys/openrouter', json('PUT', { key: OPENROUTER_KEY })),
  ).toEqual({
    status: 200,
    body: {
      provider: 'openrouter',
      label: '••••aaaa',
      updatedAt: expect.any(Number),
      readable: true,
    },
  });
  expect(await server.provider.requests()).toEqual([
    {
      method: 'GET',
      path: '/openrouter.ai/api/v1/key',
      body: null,
      hungUp: false,
      headers: expect.objectContaining({ authorization: `Bearer ${OPENROUTER_KEY}` }),
    },
  ]);
});

it('refuses the redirect entry without a provider URL', async () => {
  await expect(
    accountsServer({ provider: true, env: { OPENSTUDIO_TEST_PROVIDER_URL: '' } }),
  ).rejects.toThrow('OPENSTUDIO_TEST_PROVIDER_URL is not set.');
});

it('reads low disk from the OS result shim without a provider', async () => {
  const server = await accountsServer({ env: { OPENSTUDIO_TEST_DISK_USED: '0.95' } });
  const response = await server.as(server.accounts.admin.email).request('/admin/system');
  expect(response.status).toBe(200);
  const status = await (await pageApi()).systemStatus();
  expect(response).toMatchObject({
    status: 200,
    body: { storage: { warning: 'low', disk: status.storage.disk } },
  });
  const disk = status.storage.disk;
  if (!disk) throw new Error('The disk shim did not return geometry.');
  expect(Math.round(((disk.totalBytes - disk.freeBytes) / disk.totalBytes) * 100)).toBe(95);
});

it('keeps localhost public configuration and loopback writes usable', async () => {
  const server = await accountsServer({ publicUrl: 'localhost' });
  const admin = server.as(server.accounts.admin.email);
  const response = await admin.request('/admin/system');
  expect(response.status).toBe(200);
  const status = await (await pageApi()).systemStatus();
  const port = new URL(status.url.current).port;
  expect(status.url).toEqual({
    configured: `http://localhost:${port}`,
    current: `http://127.0.0.1:${port}`,
  });
  expect(response).toMatchObject({ status: 200, body: { url: status.url } });
  const created = await admin.request(
    '/me/tokens',
    json('POST', { name: 'Localhost probe', expiresAt: null }),
  );
  expect(created).toEqual({
    status: 201,
    body: {
      token: expect.any(String),
      info: {
        id: expect.any(String),
        name: 'Localhost probe',
        createdAt: expect.any(Number),
        lastUsedAt: null,
        expiresAt: null,
      },
    },
  });
  await expect(
    server.useLink(`http://localhost:${port}/invite/test`, { password: 'twelve words are enough' }),
  ).rejects.toThrow('useLink needs the default public URL.');
});

it('seeds last week at allowlist prices without adding spend to this week', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server);
  await server.seedUsage([
    {
      email: server.accounts.member.email,
      provider: 'openrouter',
      model: 'moonshotai/kimi-k3.1-pro',
      weeksAgo: 1,
      inputTokens: 100000,
      outputTokens: 10000,
    },
  ]);
  const admin = server.as(server.accounts.admin.email);
  const current = await admin.request('/admin/assistant/usage');
  const thisWeek = await (await pageApi()).workspaceUsage();
  const zero = {
    current: true,
    limitUsd: null,
    limitSource: 'default',
    spentUsd: 0,
    inputTokens: 0,
    outputTokens: 0,
    turns: 0,
    models: [],
  };
  expect(current).toEqual({
    status: 200,
    body: {
      weekStart: thisWeek.weekStart,
      resetsAt: thisWeek.weekStart + 604800000,
      members: [
        { ...zero, memberId: expect.any(String), name: 'Ada' },
        { ...zero, memberId: expect.any(String), name: 'Bea' },
      ],
    },
  });
  const last = await admin.request(`/admin/assistant/usage?week=${thisWeek.weekStart - 604800000}`);
  expect(last).toEqual({
    status: 200,
    body: {
      weekStart: thisWeek.weekStart - 604800000,
      resetsAt: thisWeek.weekStart,
      members: [
        {
          ...zero,
          memberId: expect.any(String),
          name: 'Bea',
          spentUsd: 0.45,
          inputTokens: 100000,
          outputTokens: 10000,
          turns: 1,
          models: [
            {
              provider: 'openrouter',
              model: 'moonshotai/kimi-k3.1-pro',
              spentUsd: 0.45,
              inputTokens: 100000,
              outputTokens: 10000,
              turns: 1,
            },
          ],
        },
        { ...zero, memberId: expect.any(String), name: 'Ada' },
      ],
    },
  });
});

it('signs the page member in after a secret change and leaves stored keys unreadable', async () => {
  const server = await accountsServer({ provider: true, as: 'member' });
  await enableAssistant(server);
  await spend(server, server.accounts.member.email, 'moonshotai/kimi-k3.1-pro', 100000, 10000);
  const admin = server.as(server.accounts.admin.email);
  const before = await admin.request('/admin/assistant');
  if (!before.body || typeof before.body !== 'object') throw new Error('Missing settings.');
  const oldToken = server.token;
  await server.restart({ env: { OPENSTUDIO_SECRET: 'b'.repeat(64) } });
  const api = await pageApi();
  const member = await api.me();
  expect(
    readServerTag(
      document.querySelector<HTMLMetaElement>('meta[name="openstudio-server"]')?.content ?? null,
    ),
  ).toEqual({
    token: server.token,
    folder: server.folder,
    version: server.version,
    mode: 'accounts',
    memberId: member.id,
  });
  expect(server.token).not.toBe(oldToken);
  expect(member).toEqual({
    id: expect.any(String),
    name: 'Bea',
    email: server.accounts.member.email,
    role: 'member',
    workspace: 'Metro Desk',
    passwords: true,
    hasPassword: true,
  });
  expect(await admin.request('/admin/assistant')).toEqual({
    status: 200,
    body: {
      ...before.body,
      keys: [
        {
          provider: 'openrouter',
          label: '••••aaaa',
          updatedAt: expect.any(Number),
          readable: false,
        },
      ],
    },
  });
});

it.each(['', 'no', '-0.1', '1.1'])('refuses invalid disk fraction %s at startup', async (value) => {
  await expect(accountsServer({ env: { OPENSTUDIO_TEST_DISK_USED: value } })).rejects.toThrow(
    'OPENSTUDIO_TEST_DISK_USED must be a number from 0 to 1.',
  );
});

it('refuses historical spend for a model outside the allowlist', async () => {
  const server = await accountsServer();
  await expect(
    server.seedUsage([
      {
        email: server.accounts.member.email,
        provider: 'openrouter',
        model: 'missing',
        weeksAgo: 1,
        inputTokens: 1,
        outputTokens: 1,
      },
    ]),
  ).rejects.toThrow('openrouter/missing is not an allowed model.');
});

/** Opens the API with the page's current server tag. */
async function pageApi() {
  const { token } = await openStore();
  if (!token) throw new Error('Missing accounts page token.');
  return createAccountsApi({ base: location.origin, fetch: globalThis.fetch, token });
}

it('shows the Meter specimen at empty, partial and full shares', async () => {
  const studio = await renderStudio({ hash: '#/specimen' });
  for (const value of [0, 37, 100]) {
    const meter = studio.getByRole('meter', { name: `${value}% used`, exact: true });
    await expect.element(meter).toHaveAttribute('aria-valuenow', String(value));
    await expect.element(meter).toHaveAttribute('aria-valuemin', '0');
    await expect.element(meter).toHaveAttribute('aria-valuemax', '100');
    await expect.element(studio.getByText(`${value}% used`, { exact: true })).toBeVisible();
  }
});

it('an editor on the demo can fetch its account session without reading a server page', async () => {
  const server = await accountsServer({ env: { OPENSTUDIO_EDITOR_PATH: '/app/' } });
  const response = await server.request('/me');
  expect(await response.json()).toMatchObject({
    name: 'Ada',
    email: 'ada@example.org',
    role: 'admin',
    workspace: 'Metro Desk',
    csrf: server.token,
    version: server.version,
  });
  expect(response.headers.get('cache-control')).toContain('no-store');
});
