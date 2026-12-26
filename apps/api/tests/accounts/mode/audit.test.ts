/**
 * The audit trail's entries for settings, publishing, backups and start-up, and what holds for every
 * line: no secret in one, a failed write never reaching the request, and the server's own output.
 */
import { afterEach, expect, test } from 'bun:test';
import { mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import { accountsStartState } from '../../../src/accounts/bootstrap';
import { createAudit } from '../../../src/audit';
import { FONT_FACES } from '../../../src/fonts';
import { createServerGeography } from '../../../src/geography';
import { fixture as backupFixture } from '../../backup/backup.test-support';
import { addMember, type Browser, PASSWORD, SETUP_CODE, signIn } from '../../helpers/accounts';
import { connectTo, fakeProvider } from '../../helpers/fake-provider';
import { processHarness } from '../../helpers/process';
import {
  bo,
  CLIENT,
  cleanup,
  entry,
  identityProvider,
  memberNamed,
  NEW_PASSWORD,
  organizationSignIn,
  REQUEST_ID,
  requestAccess,
  server,
  setupForm,
  signed,
  staffed,
} from './audit.test-support';
import { fixture as publicationFixture } from './publication-fixture';

const harness = processHarness();
afterEach(() => harness.cleanup());

const POLICY = {
  enabled: false,
  sendRows: true,
  ownKeys: true,
  defaultModel: null,
  defaultWeeklyLimitUsd: null,
};
const MODEL = {
  provider: 'openrouter',
  id: 'vendor/fit',
  label: 'Fit',
  pricing: { input: 0.3, output: 1.5 },
  contextLength: null,
};
const API_KEY = 'sk-organization-test-3f9a';

/** A server whose storage and charts are real, with one saved chart. */
async function publishingServer() {
  const f = await publicationFixture();
  cleanup.push(() => f.close());
  const bundled = await Promise.all(
    FONT_FACES.map(async (face) => ({
      ...face,
      data: await readFile(resolve(import.meta.dirname, '../../../src', face.path)),
    })),
  );
  const s = await staffed({
    store: f.store,
    publishing: {
      storage: f.storage,
      reader: {
        base: `${f.site.origin}/p/`,
        assets: { embedded: f.embedded },
        geography: createServerGeography(),
        themes: createMemoryThemeStore(),
        bundled,
      },
    },
  });
  const path = `/charts/${f.meta.id}/publish`;
  const publish = (who: Browser, revision = f.meta.revision) =>
    s.send(`/_studio/v1${path}`, {
      method: 'POST',
      headers: {
        ...signed(who),
        'content-type': 'application/json',
        'if-match': `"${revision}"`,
      },
      body: JSON.stringify({ expectedVersion: 0 }),
    });
  return { ...s, chart: f.meta, storage: f.storage, path, publish };
}

/** A server whose snapshots go to a real folder. */
async function backupServer(backupKey?: string) {
  const { backups, directory, store } = await backupFixture();
  const s = await staffed({
    store,
    backupKey,
    operations: {
      backups,
      backupDirectory: directory,
      docker: false,
      system: { startedAt: 0, rssBytes: () => 0, diskSpace: async () => null },
    },
  });
  return { ...s, directory };
}

/** An assistant provider that accepts a key each time `acceptKey` is called. */
function assistantProvider() {
  const provider = fakeProvider();
  cleanup.push(() => provider.close());
  const acceptKey = () => provider.enqueue('/api/v1/key', { status: 200, json: { data: {} } });
  return { provider, connect: connectTo(provider), acceptKey };
}

test('turning organization sign-in on or off records a change, and saving the same none', async () => {
  const s = await staffed({ oidc: identityProvider({ only: undefined }).oidc });
  const save = (enabled: boolean) => s.api(s.ada, 'PUT', '/admin/sign-in', { enabled });
  expect((await save(true)).status).toBe(200);
  expect((await save(true)).status).toBe(200);
  expect((await save(false)).status).toBe(200);
  expect(s.recorded()).toEqual([
    entry('sign_in_settings_changed', s.ada.member, { detail: { enabled: true } }),
    entry('sign_in_settings_changed', s.ada.member, { detail: { enabled: false } }),
  ]);
});

test('an assistant policy save names the settings it changed and never their values', async () => {
  const s = await staffed();
  const save = (policy: object) => s.api(s.ada, 'PUT', '/admin/assistant', policy);
  expect((await save(POLICY)).status).toBe(200);
  const defaultModel = { provider: MODEL.provider, id: MODEL.id };
  expect((await save({ ...POLICY, defaultModel })).status).toBe(400);
  expect(s.recorded()).toEqual([]);
  const changed = { ...POLICY, sendRows: false, ownKeys: false, defaultWeeklyLimitUsd: 25 };
  const named = (setting: string) => [
    entry('assistant_settings_changed', s.ada.member, { detail: { setting } }),
  ];
  expect((await save(changed)).status).toBe(200);
  expect(s.recorded()).toEqual(named('sendRows,ownKeys,defaultWeeklyLimit'));
  await s.api(s.ada, 'PUT', '/admin/assistant/models', { models: [MODEL] });
  s.recorded();
  expect((await save({ ...changed, enabled: true, defaultModel })).status).toBe(200);
  expect(s.recorded()).toEqual(named('enabled,defaultModel'));
});

test('assistant keys, models and limits are recorded by name when saved and removed', async () => {
  const { connect, acceptKey, provider } = assistantProvider();
  const s = await staffed({ connect });
  const key = '/admin/assistant/keys/openrouter';
  const limit = `/admin/assistant/limits/${s.bea.id}`;
  provider.enqueue('/api/v1/key', { status: 401, json: { error: { message: 'No such key' } } });
  expect((await s.api(s.ada, 'PUT', key, { key: API_KEY })).status).toBe(400);
  expect((await s.api(s.ada, 'DELETE', key)).status).toBe(404);
  expect((await s.api(s.ada, 'DELETE', limit)).status).toBe(404);
  expect(s.recorded()).toEqual([]);
  acceptKey();
  const statuses = [
    await s.api(s.ada, 'PUT', key, { key: API_KEY }),
    await s.api(s.ada, 'PUT', '/admin/assistant/models', { models: [MODEL] }),
    await s.api(s.ada, 'PUT', limit, { weeklyUsd: 10 }),
    await s.api(s.ada, 'DELETE', limit),
    await s.api(s.ada, 'DELETE', key),
  ].map((response) => response.status);
  expect(statuses).toEqual([200, 200, 200, 204, 204]);
  const changed = (detail: Record<string, string | boolean>, target?: string) =>
    entry('assistant_settings_changed', s.ada.member, { ...(target ? { target } : {}), detail });
  expect(s.recorded()).toEqual([
    changed({ setting: 'providerKey' }, 'openrouter'),
    changed({ setting: 'models' }),
    changed({ setting: 'memberLimit' }, 'bea@example.org'),
    changed({ setting: 'memberLimit', removed: true }, 'bea@example.org'),
    changed({ setting: 'providerKey', removed: true }, 'openrouter'),
  ]);
});

test('publishing and unpublishing record the chart, and refused attempts nothing', async () => {
  const s = await publishingServer();
  const bea = await signIn(s.deps, 'bea@example.org');
  expect((await s.publish(bea, s.chart.revision + 1)).status).toBe(412);
  expect(s.recorded()).toEqual([]);
  expect((await s.publish(bea)).status).toBe(200);
  expect(s.recorded()).toEqual([entry('published', s.bea, { target: s.chart.id })]);
  const unpublish = (version: number) =>
    s.api(s.ada, 'DELETE', `${s.path}?expectedVersion=${version}`);
  expect((await unpublish(2)).status).toBe(409);
  expect(s.recorded()).toEqual([]);
  expect((await unpublish(1)).status).toBe(200);
  expect(s.recorded()).toEqual([entry('unpublished', s.ada.member, { target: s.chart.id })]);
});

test('a publish its storage fails records nothing', async () => {
  const s = await publishingServer();
  s.storage.put = async () => {
    throw new Error('The bucket is unreachable.');
  };
  expect((await s.publish(s.ada)).status).toBe(503);
  expect(s.recorded()).toEqual([]);
});

test('pausing publishing records the change, and saving the same none', async () => {
  const s = await publishingServer();
  const save = async (enabled: boolean) => {
    const response = await s.api(s.ada, 'PUT', '/admin/published', { enabled });
    expect([response.status, await response.json()]).toEqual([200, { enabled }]);
  };
  for (const enabled of [true, false, false, true]) await save(enabled);
  expect(s.recorded()).toEqual(
    [false, true].map((enabled) =>
      entry('publishing_settings_changed', s.ada.member, { detail: { enabled } }),
    ),
  );
});

test('a backup an admin takes is recorded once it completes', async () => {
  const s = await backupServer();
  const bea = await signIn(s.deps, 'bea@example.org');
  expect((await s.api(bea, 'POST', '/backups')).status).toBe(403);
  expect(s.recorded()).toEqual([]);
  expect((await s.api(s.ada, 'POST', '/backups')).status).toBe(201);
  expect(s.recorded()).toEqual([entry('backup_taken', s.ada.member)]);
});

test('the backup command records a backup with no actor, and a failed backup records nothing', async () => {
  const backupKey = 'a'.repeat(64);
  const s = await backupServer(backupKey);
  const command = await s.send('/_studio/v1/backups', {
    method: 'POST',
    headers: { authorization: `Bearer ${backupKey}` },
  });
  expect(command.status).toBe(201);
  expect(s.recorded()).toEqual([entry('backup_taken', null)]);
  // A file where the backup folder should be makes the next snapshot fail.
  await rm(s.directory, { recursive: true });
  await writeFile(s.directory, '');
  expect((await s.api(s.ada, 'POST', '/backups')).status).toBe(500);
  expect(s.recorded()).toEqual([]);
});

test('the first admin from settings is recorded once, with no actor or address', async () => {
  const { deps } = await server({ setup: false });
  const settings = { email: 'ada@example.org', workspace: 'Metro Desk', password: PASSWORD };
  await accountsStartState(deps, [], settings);
  await accountsStartState(deps, [], settings);
  expect(deps.audited).toEqual([
    { action: 'setup', actor: null, target: 'ada@example.org', address: null },
  ]);
});

test('a member the settings make the first admin is recorded with the promotion', async () => {
  const { deps } = await server({ setup: false });
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  const settings = { email: 'bea@example.org', workspace: 'Metro Desk', password: NEW_PASSWORD };
  await accountsStartState(deps, [], settings);
  const started = { actor: null, target: 'bea@example.org', address: null };
  expect(deps.audited).toEqual([
    { action: 'password_changed', ...started },
    { action: 'setup', ...started },
    { action: 'role_changed', ...started, detail: { from: 'member', to: 'admin' } },
  ]);
});

test('a failing audit write is reported once and the requests still succeed', async () => {
  const failure = new Error('The disk is gone.');
  const reports: unknown[] = [];
  const audit = createAudit(
    {
      write() {
        throw failure;
      },
    },
    (error) => reports.push(error),
  );
  const s = await server({ audit });
  for (const attempt of ['first', 'second'])
    expect([
      attempt,
      (await s.post('/sign-in', { email: 'ada@example.org', password: PASSWORD })).status,
    ]).toEqual([attempt, 303]);
  expect(reports).toEqual([failure]);
});

test('no secret a full run used appears in its lines', async () => {
  const lines: string[] = [];
  const { connect, acceptKey } = assistantProvider();
  const { provider, oidc } = identityProvider({ only: undefined, allowedDomains: ['example.org'] });
  const s = await server({
    setup: false,
    demo: true,
    oidc,
    connect,
    audit: createAudit({ write: (line) => lines.push(line) }),
  });
  const secrets: Record<string, string> = {
    password: PASSWORD,
    newPassword: NEW_PASSWORD,
    setupCode: SETUP_CODE,
    apiKey: API_KEY,
    clientSecret: CLIENT.clientSecret,
  };
  const codeFrom = async (response: Response) =>
    new URL((await response.json()).url).pathname.split('/')[2] ?? '';
  await s.post('/setup', setupForm);
  const ada = await signIn(s.deps, 'ada@example.org');
  Object.assign(secrets, { csrf: ada.csrf, sessionId: ada.sessionId });
  for (const cookie of ada.cookie.split('; ')) {
    const [name = '', value = ''] = cookie.split(/=(.*)/);
    secrets[name] = value;
  }
  await s.post('/sign-in', { email: PASSWORD, password: PASSWORD });

  const invited = { email: 'dana@example.org', role: 'member' };
  secrets.inviteCode = await codeFrom(await s.api(ada, 'POST', '/admin/invites', invited));
  await s.post(`/invite/${secrets.inviteCode}`, { name: 'Dana', password: PASSWORD });
  const dana = memberNamed(s, invited.email);
  secrets.resetCode = await codeFrom(await s.api(ada, 'POST', `/admin/members/${dana.id}/reset`));
  await s.post(`/reset/${secrets.resetCode}`, { password: NEW_PASSWORD });

  const { path, id } = await requestAccess(s, ada);
  secrets.requestToken = path.split('/')[2] ?? '';
  await s.api(ada, 'POST', `/admin/access-requests/${id}/approve`);
  const opened = await s.post(path);
  secrets.requestInviteCode = opened.headers.get('location')?.split('/')[2] ?? '';

  const token = await s.api(ada, 'POST', '/me/tokens', { name: 'Laptop', expiresAt: null });
  secrets.agentToken = (await token.json()).token;
  acceptKey();
  await s.api(ada, 'PUT', '/admin/assistant/keys/openrouter', { key: API_KEY });
  await s.api(ada, 'PUT', '/admin/sign-in', { enabled: true });
  const landed = await organizationSignIn(s, provider, bo);
  secrets.providerSession = landed.headers.getSetCookie()[1]?.split(';')[0]?.split('=')[1] ?? '';
  await s.send('/sign-out', { method: 'POST', headers: { cookie: ada.cookie } });

  expect(lines.map((line) => JSON.parse(line).action)).toEqual([
    'setup',
    'sign_in',
    'sign_in_failed',
    'invite_created',
    'member_joined',
    'sign_in',
    'reset_link_created',
    'password_changed',
    'sign_in',
    'access_request_decided',
    'invite_created',
    'agent_token_created',
    'assistant_settings_changed',
    'sign_in_settings_changed',
    'member_joined',
    'sign_in',
    'sign_out',
  ]);
  // An empty value would be in every line, and a missing one in none.
  expect(Object.values(secrets).every((secret) => secret.length >= 16)).toBe(true);
  const text = lines.join('');
  expect(Object.keys(secrets).filter((name) => text.includes(secrets[name] ?? ''))).toEqual([]);
});

test('a silent server writes its audit lines to audit.log and stdout, not server.log', async () => {
  const folder = await realpath(await harness.temp());
  const assets = join(folder, 'assets');
  await mkdir(assets);
  await writeFile(join(assets, 'index.html'), '<html><head></head><body>Editor</body></html>');
  const running = await harness.startLocal(
    (port) => [
      ...[process.execPath, 'src/main.ts', 'local', folder, '--port', String(port)],
      ...['--public-url', `http://127.0.0.1:${port}`, '--no-open', '--log-level', 'silent'],
    ],
    resolve(import.meta.dirname, '../../..'),
    {
      ...process.env,
      OPENSTUDIO_ACCOUNTS: '1',
      OPENSTUDIO_SECRET: 'audit-process-secret-at-least-32-characters',
      OPENSTUDIO_ADMIN_EMAIL: 'ada@example.org',
      OPENSTUDIO_ADMIN_PASSWORD: PASSWORD,
      OPENSTUDIO_WORKSPACE: 'Metro Desk',
      OPENSTUDIO_ASSETS: assets,
      OPENSTUDIO_LOG_STDOUT: '1',
    },
  );
  const origin = `http://127.0.0.1:${running.port}`;
  const signedIn = await fetch(`${origin}/sign-in`, {
    method: 'POST',
    redirect: 'manual',
    headers: { origin, 'x-request-id': REQUEST_ID },
    body: new URLSearchParams({ email: 'ada@example.org', password: PASSWORD }),
  });
  expect(signedIn.status).toBe(303);
  running.child.kill('SIGTERM');
  expect(await running.exited).toBe(0);
  const log = (name: string) => readFile(join(folder, '.openstudio/logs', name), 'utf8');
  const file = await log('audit.log');
  const common = { level: 'info', time: expect.any(String), event: 'audit', msg: 'audit' };
  expect(
    file
      .trimEnd()
      .split('\n')
      .map((line) => JSON.parse(line)),
  ).toEqual([
    { ...common, action: 'setup', actor: null, target: 'ada@example.org', address: null },
    {
      ...common,
      action: 'sign_in',
      actor: { id: expect.any(String), email: 'ada@example.org' },
      detail: { method: 'password' },
      address: '127.0.0.1',
      requestId: REQUEST_ID,
    },
  ]);
  const printed = running
    .output()
    .stdout.split('\n')
    .filter((line) => line.startsWith('{'));
  expect(printed).toEqual(file.trimEnd().split('\n'));
  expect(await log('server.log')).toBe('');
});
