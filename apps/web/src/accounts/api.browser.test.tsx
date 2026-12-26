/** Exercises the accounts client and member/link helpers against a real accounts server. */
import { ForbiddenError, SignedOutError } from '@openstudio/library/errors';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, test } from 'vitest';
import { openStore } from '../store/open-store';
import { accountsServer } from '../test/local-server';
import { recordStudioExchanges } from '../test/network/studio-server';
import { OPENROUTER_KEY } from '../test/organization-assistant';
import {
  AccountError,
  type AllowedModel,
  type AssistantPolicyInput,
  createAccountsApi,
} from './api';

/** Opens the real page credential used by the accounts client. */
async function client() {
  const { token } = await openStore();
  if (!token) throw new Error('The accounts client needs a server token.');
  return createAccountsApi({ base: location.origin, fetch: globalThis.fetch, token });
}

const ADA = { name: 'Ada', email: 'ada@example.org', role: 'admin' } as const;
const BEA = { name: 'Bea', email: 'bea@example.org', role: 'member' } as const;

test('Ada reads her profile and the complete member list', async () => {
  await accountsServer();
  const api = await client();
  const me = await api.me();
  expect(me).toEqual({
    id: expect.any(String),
    ...ADA,
    workspace: 'Metro Desk',
    passwords: true,
    hasPassword: true,
  });
  expect(await api.listMembers()).toEqual([
    { id: me.id, ...ADA, createdAt: expect.any(Number), lastActiveAt: expect.any(Number) },
    { id: expect.any(String), ...BEA, createdAt: expect.any(Number), lastActiveAt: null },
  ]);
});

test('a created token is listed until it is revoked', async () => {
  await accountsServer();
  const api = await client();
  expect(await api.listTokens()).toEqual([]);
  const created = await api.createToken({ name: 'Claude', expiresAt: null });
  expect(created).toEqual({
    token: expect.any(String),
    info: {
      id: expect.any(String),
      name: 'Claude',
      createdAt: expect.any(Number),
      lastUsedAt: null,
      expiresAt: null,
    },
  });
  expect(await api.listTokens()).toEqual([created.info]);
  expect(await api.revokeToken(created.info.id)).toBeUndefined();
  expect(await api.listTokens()).toEqual([]);
});

test('a created invite is listed until revoked, and its revoked link answers 410', async () => {
  const server = await accountsServer();
  const api = await client();
  const me = await api.me();
  expect(await api.listInvites()).toEqual([]);
  const invite = await api.createInvite({ email: 'cy@example.org', role: 'admin' });
  expect(invite).toEqual({
    url: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+\/invite\/[A-Za-z0-9_-]{22}$/),
    expiresAt: expect.any(Number),
    invite: {
      id: expect.any(String),
      kind: 'invite',
      email: 'cy@example.org',
      role: 'admin',
      userId: null,
      createdBy: me.id,
      createdAt: expect.any(Number),
      expiresAt: invite.expiresAt,
      usedAt: null,
    },
  });
  expect(await api.listInvites()).toEqual([invite.invite]);
  expect(await api.revokeInvite(invite.invite.id)).toBeUndefined();
  expect(await api.listInvites()).toEqual([]);
  expect(
    await server.useLink(invite.url, { name: 'Cy', password: server.accounts.member.password }),
  ).toEqual({ status: 410, location: null });
});

test('an added member can be promoted, reset once by link, and removed', async () => {
  const server = await accountsServer();
  const api = await client();
  const before = await api.listMembers();
  // One member's lifecycle: each step acts on the member the step before it left.
  const credentials = await server.addMember({
    name: 'Cara',
    email: 'cara@example.org',
    role: 'member',
  });
  expect(credentials).toEqual({
    email: 'cara@example.org',
    password: server.accounts.member.password,
  });
  const withCara = await api.listMembers();
  const cara = withCara.find((member) => member.email === credentials.email);
  if (!cara) throw new Error('The added member was not listed.');
  expect(withCara).toEqual([
    { ...before[0], lastActiveAt: expect.any(Number) },
    before[1],
    {
      id: cara.id,
      name: 'Cara',
      email: credentials.email,
      role: 'member',
      createdAt: expect.any(Number),
      lastActiveAt: null,
    },
  ]);
  expect(await api.changeRole(cara.id, 'admin')).toEqual({
    id: cara.id,
    name: 'Cara',
    email: credentials.email,
    role: 'admin',
  });
  const reset = await api.createReset(cara.id);
  expect(reset).toEqual({
    url: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+\/reset\/[A-Za-z0-9_-]{22}$/),
    expiresAt: expect.any(Number),
  });
  expect(await server.useLink(reset.url, { password: 'a replacement password' })).toEqual({
    status: 303,
    location: '/',
  });
  expect(await server.useLink(reset.url, { password: 'a replacement password' })).toEqual({
    status: 410,
    location: null,
  });
  expect(await api.removeMember(cara.id)).toBeUndefined();
  expect(await api.listMembers()).toEqual([
    { ...before[0], lastActiveAt: expect.any(Number) },
    before[1],
  ]);
});

test('an invite for a malformed or already used email is refused with its field error', async () => {
  await accountsServer();
  const api = await client();
  await expect(api.createInvite({ email: 'bea', role: 'member' })).rejects.toEqual(
    new AccountError('Enter an email address like dana@example.org.', 'invalid_input', 'email'),
  );
  await expect(api.createInvite({ email: 'bea@example.org', role: 'member' })).rejects.toEqual(
    new AccountError('Someone on this server already uses that email.', 'email_taken'),
  );
  expect(await api.listInvites()).toEqual([]);
});

test('a short new password is refused on the new-password field', async () => {
  const server = await accountsServer();
  const api = await client();
  await expect(
    api.changePassword({ current: server.accounts.admin.password, next: 'short' }),
  ).rejects.toMatchObject({
    name: 'AccountError',
    code: 'invalid_input',
    field: 'next',
    message: 'Use a password of at least 12 characters.',
  });
});

test('changing the password keeps Ada signed in', async () => {
  const server = await accountsServer();
  const api = await client();
  const me = await api.me();
  expect(
    await api.changePassword({
      current: server.accounts.admin.password,
      next: 'a replacement password',
    }),
  ).toBeUndefined();
  expect(await api.me()).toEqual(me);
});

test('the member fixture signs in Bea, uses her page tag, and preserves access refusals', async () => {
  const server = await accountsServer({ as: 'member' });
  const api = await client();
  expect(await api.me()).toEqual({
    id: expect.any(String),
    name: 'Bea',
    email: 'bea@example.org',
    role: 'member',
    workspace: 'Metro Desk',
    passwords: true,
    hasPassword: true,
  });
  await expect(api.listMembers()).rejects.toEqual(
    new ForbiddenError('Your role does not allow this.'),
  );
  const created = await api.createToken({ name: 'Bea token', expiresAt: null });
  expect(await api.listTokens()).toEqual([created.info]);
  await server.signOut(server.accounts.member.email);
  await expect(api.me()).rejects.toEqual(new SignedOutError('Signed out. Sign in again to save.'));
});

test('reads System status and takes a portable backup with their exact statuses', async () => {
  const server = await accountsServer({ env: { OPENSTUDIO_TEST_DISK_USED: '0.37' } });
  const response = await server.request('/charts/budget', {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain', 'If-None-Match': '*' },
    body: chartFixture('budget', { title: 'Budget' }).body,
  });
  expect(response.status).toBe(200);
  const { api, exchanges } = await observedClient();
  const status = await api.systemStatus();
  const folder = status.storage.folder;
  expect(folder).toMatch(/^\/.*\/openstudio-local-test-[^/]+$/);
  expect(status).toEqual({
    version: server.version,
    url: {
      configured: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+$/),
      current: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+$/),
    },
    storage: {
      folder,
      usedBytes: expect.any(Number),
      disk: { totalBytes: expect.any(Number), freeBytes: expect.any(Number) },
      warning: null,
    },
    backups: {
      directory: `${folder}/backups`,
      command: `openstudio backup ${folder}`,
      last: null,
    },
    database: { schema: expect.any(Number), bytes: expect.any(Number) },
    process: { startedAt: expect.any(Number), rssBytes: expect.any(Number) },
  });
  const backup = await api.takeBackup();
  expect(backup).toEqual({
    format: 1,
    app: server.version,
    schema: status.database.schema,
    createdAt: expect.any(Number),
    charts: 1,
    deleted: 0,
    files: expect.any(Number),
    bytes: expect.any(Number),
    name: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    path: `${folder}/backups/${backup.name}`,
  });
  expect((await api.systemStatus()).backups.last).toEqual(backup);
  expect(exchanges.map(({ status }) => status)).toEqual([200, 201, 200]);
});

test('round trips every assistant API method with whole responses and statuses', async () => {
  // One chain on purpose: the catalog needs the stored key, the policy's default model needs
  // the allowed list, and the usage report's 0.5 limit comes from that policy.
  const server = await accountsServer({ provider: true });
  const { api, exchanges } = await observedClient();
  const weekStart =
    new Date().setUTCHours(0, 0, 0, 0) - ((new Date().getUTCDay() + 6) % 7) * 86400000;
  const policy = {
    enabled: false,
    sendRows: true,
    ownKeys: true,
    defaultModel: null,
    defaultWeeklyLimitUsd: null,
  };
  expect(await api.assistantConfig()).toEqual({
    enabled: false,
    models: [],
    defaultModel: null,
    sendRows: true,
    ownKeys: true,
  });
  const zero = {
    spentUsd: 0,
    inputTokens: 0,
    outputTokens: 0,
    turns: 0,
    models: [],
    limitUsd: null,
  };
  expect(await api.myAssistantUsage()).toEqual({
    weekStart,
    resetsAt: weekStart + 604800000,
    ...zero,
  });
  expect(await api.assistantSettings()).toEqual({ ...policy, keys: [], models: [], limits: [] });
  const models: AllowedModel[] = [
    {
      provider: 'openrouter',
      id: 'moonshotai/kimi-k3.1-pro',
      label: 'Kimi K3.1 Pro',
      pricing: { input: 3, output: 15 },
      contextLength: 256000,
    },
  ];
  await server.provider.queue('/openrouter.ai/api/v1/key', {
    status: 200,
    json: { data: { label: 'test' } },
  });
  const key = await api.putProviderKey('openrouter', OPENROUTER_KEY);
  expect(key).toEqual({
    provider: 'openrouter',
    label: '••••aaaa',
    updatedAt: expect.any(Number),
    readable: true,
  });
  await server.provider.queue('/openrouter.ai/api/v1/models', {
    status: 200,
    json: {
      data: [
        {
          id: models[0].id,
          name: models[0].label,
          context_length: 256000,
          pricing: { prompt: '0.000003', completion: '0.000015' },
          supported_parameters: ['tools'],
        },
      ],
    },
  });
  expect(await api.assistantCatalog('openrouter', new AbortController().signal)).toEqual([
    {
      id: models[0].id,
      label: models[0].label,
      tested: true,
      suggested: true,
      contextLength: 256000,
      pricing: { input: 3, output: 15 },
    },
  ]);
  expect(await api.replaceAllowedModels(models)).toEqual(models);
  const enabled = {
    enabled: true,
    sendRows: false,
    ownKeys: false,
    defaultModel: { provider: 'openrouter', id: models[0].id },
    defaultWeeklyLimitUsd: 0.5,
  } satisfies AssistantPolicyInput;
  expect(await api.setAssistantPolicy(enabled)).toEqual({
    ...enabled,
    models,
    keys: [key],
    limits: [],
  });
  const members = await api.listMembers();
  const memberId = members[1].id;
  expect(await api.setMemberLimit(memberId, null)).toEqual({ memberId, weeklyUsd: null });
  expect(await api.clearMemberLimit(memberId)).toBeUndefined();
  const report = {
    weekStart,
    resetsAt: weekStart + 604800000,
    members: members.map((member) => ({
      ...zero,
      limitUsd: 0.5,
      memberId: member.id,
      name: member.name,
      current: true,
      limitSource: 'default',
    })),
  };
  expect(await api.workspaceUsage()).toEqual(report);
  expect(await api.workspaceUsage(weekStart - 604800000)).toEqual({
    ...report,
    weekStart: weekStart - 604800000,
    resetsAt: weekStart,
  });
  expect(await api.deleteProviderKey('openrouter')).toBeUndefined();
  expect(await api.assistantSettings()).toEqual({ ...enabled, models, keys: [], limits: [] });
  expect(exchanges.map(({ status }) => status)).toEqual([
    200, 200, 200, 200, 200, 200, 200, 200, 200, 204, 200, 200, 204, 200,
  ]);
});

/** Observes the real transport's status without replacing a server answer. */
async function observedClient() {
  const { token } = await openStore();
  if (!token) throw new Error('Missing accounts credentials.');
  const exchanges = recordStudioExchanges();
  const api = createAccountsApi({ base: location.origin, fetch: globalThis.fetch, token });
  return { api, exchanges };
}
