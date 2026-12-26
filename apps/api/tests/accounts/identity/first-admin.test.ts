/** Covers starting a server with an admin from its settings instead of a setup code. */
import { afterEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { workspaceName } from '../../../src/accounts/setup';
import { createMember, insertMember, listMembers } from '../../../src/accounts/users';
import { UsageError } from '../../../src/cli/args';
import { printedErrors, processHarness } from '../../helpers/process';
import { tempFolder } from '../../helpers/temp-folder';
import {
  ORGANIZATION_ONLY,
  openAccounts,
  type StartSettings,
  startAccounts,
} from './start.test-support';

const harness = processHarness();
afterEach(() => harness.cleanup());

const PASSWORD = 'correct horse battery';
const DANA = { email: 'dana@example.org', workspace: 'Metro Desk' };
const withPassword: StartSettings = { firstAdmin: { ...DANA, password: PASSWORD } };
const withOrganization: StartSettings = { firstAdmin: DANA, oidc: ORGANIZATION_ONLY };
const folderFor = () => tempFolder('openstudio-first-admin-');
const codeFile = (folder: string) => join(folder, '.openstudio/setup-code');
type Started = Pick<Awaited<ReturnType<typeof openAccounts>>, 'db' | 'deps'>;

/** The members and the workspace name a start left behind. */
function people({ db }: Started) {
  return {
    workspace: workspaceName(db),
    members: listMembers(db).map(({ name, email, role }) => ({ name, email, role })),
  };
}
const created = {
  workspace: 'Metro Desk',
  members: [{ name: 'dana', email: 'dana@example.org', role: 'admin' as const }],
};
const signInKind = async ({ deps }: Started, password: string) =>
  (await deps.sessions.signIn({ email: DANA.email, password })).kind;

test('the configured admin replaces an unused setup code and signs in with the password', async () => {
  const folder = folderFor();
  const waiting = await startAccounts(folder);
  expect(waiting.state).toEqual({
    setupCode: expect.stringMatching(/^[a-f0-9]{32}$/),
    members: 0,
    admins: 0,
  });
  expect(existsSync(codeFile(folder))).toBe(true);
  waiting.stop();

  const started = await startAccounts(folder, withPassword);
  expect(started.state).toEqual({ setupCode: null, members: 1, admins: 1 });
  expect(started.secrets).toEqual([]);
  expect(existsSync(codeFile(folder))).toBe(false);
  expect(people(started)).toEqual(created);
  expect(await signInKind(started, PASSWORD)).toBe('signed-in');
});

test('with passwords off the admin is created without one', async () => {
  const folder = folderFor();
  const started = await startAccounts(folder, withOrganization);
  expect(started.state).toEqual({ setupCode: null, members: 1, admins: 1 });
  expect(existsSync(codeFile(folder))).toBe(false);
  expect(people(started)).toEqual(created);
  expect(started.db.prepare('SELECT * FROM account').all()).toEqual([]);
});

test('a local part longer than a name can be is cut to 100 characters', async () => {
  const email = `${'d'.repeat(120)}@example.org`;
  const started = await startAccounts(folderFor(), {
    ...withOrganization,
    firstAdmin: { ...DANA, email },
  });
  expect(people(started).members).toEqual([{ name: 'd'.repeat(100), email, role: 'admin' }]);
});

test.each([
  ['a different email', { email: 'luis@example.org' }],
  ['the same email', {}],
])('once an admin exists the settings change nothing, with %s', async (_name, change) => {
  const folder = folderFor();
  (await startAccounts(folder, withPassword)).stop();
  const again = await startAccounts(folder, {
    firstAdmin: { ...DANA, workspace: 'Other Desk', password: 'another long password', ...change },
  });
  expect(again.state).toEqual({ setupCode: null, members: 1, admins: 1 });
  expect(people(again)).toEqual(created);
  expect(await signInKind(again, PASSWORD)).toBe('signed-in');
});

test('a member who already has the email is promoted and takes the configured password', async () => {
  const folder = folderFor();
  const earlier = await openAccounts(folder);
  await createMember(earlier.deps.auth, {
    name: 'Dana Ortiz',
    email: DANA.email,
    password: 'her earlier password',
    role: 'member',
  });
  earlier.db.close();

  const started = await startAccounts(folder, withPassword);
  expect(people(started)).toEqual({
    workspace: 'Metro Desk',
    members: [{ name: 'Dana Ortiz', email: 'dana@example.org', role: 'admin' }],
  });
  expect(await signInKind(started, 'her earlier password')).toBe('mismatch');
  expect(await signInKind(started, PASSWORD)).toBe('signed-in');
});

test.each([
  ['a password', withPassword],
  ['organization sign-in', withOrganization],
])('a start that failed halfway finishes on the next start, with %s', async (_name, settings) => {
  const folder = folderFor();
  const broken = await openAccounts(folder);
  broken.db.run(
    `CREATE TRIGGER full_disk BEFORE UPDATE ON "user" BEGIN SELECT RAISE(ABORT, 'disk full'); END`,
  );
  broken.db.close();
  await expect(startAccounts(folder, settings)).rejects.toThrow('disk full');

  const repaired = await openAccounts(folder);
  expect(people(repaired).members).toEqual([{ ...created.members[0], role: 'member' }]);
  repaired.db.run('DROP TRIGGER full_disk');
  repaired.db.close();
  const started = await startAccounts(folder, settings);
  expect(started.state).toEqual({ setupCode: null, members: 1, admins: 1 });
  expect(people(started)).toEqual(created);
  if (settings === withPassword) expect(await signInKind(started, PASSWORD)).toBe('signed-in');
});

test('a start that stopped before saving the password sets it on the next start', async () => {
  const folder = folderFor();
  const stopped = await openAccounts(folder);
  insertMember(stopped.db, { name: 'dana', email: DANA.email, role: 'member' }, stopped.deps.clock);
  stopped.db.close();
  const started = await startAccounts(folder, withPassword);
  expect(people(started)).toEqual(created);
  expect(await signInKind(started, PASSWORD)).toBe('signed-in');
});

test('an address only the authentication service refuses names the setting', async () => {
  const start = startAccounts(folderFor(), {
    firstAdmin: { ...DANA, email: 'dana@exa_mple.org', password: PASSWORD },
  });
  await expect(start).rejects.toThrow(
    new UsageError('Set OPENSTUDIO_ADMIN_EMAIL to an email address like dana@example.org.'),
  );
});

/** Runs the real entry point's arguments and settings for a folder. */
const command = (folder: string, port: number) => [
  process.execPath,
  'src/main.ts',
  'local',
  folder,
  '--port',
  String(port),
  '--public-url',
  `http://127.0.0.1:${port}`,
  '--no-open',
];
const root = resolve(import.meta.dirname, '../../..');
const environment = {
  ...process.env,
  OPENSTUDIO_ASSETS: resolve(import.meta.dirname, '../../fixtures/assets'),
  OPENSTUDIO_ACCOUNTS: '1',
  OPENSTUDIO_SECRET: 'first-admin-process-secret-32-characters',
  OPENSTUDIO_TOKEN: '',
  OPENSTUDIO_PUBLIC_URL: '',
  OPENSTUDIO_TRUST_PROXY: '0',
  OPENSTUDIO_DOCKER: '0',
};

test('the server starts with its admin and prints no setup code', async () => {
  const folder = await harness.temp();
  const running = await harness.startLocal((port) => command(folder, port), root, {
    ...environment,
    OPENSTUDIO_ADMIN_EMAIL: DANA.email,
    OPENSTUDIO_ADMIN_PASSWORD: PASSWORD,
    OPENSTUDIO_WORKSPACE: DANA.workspace,
  });
  const { stdout } = running.output();
  expect(stdout).toContain('\nMembers  1 (1 admins)\n');
  expect(stdout.toLowerCase()).not.toContain('setup');
  expect(existsSync(codeFile(folder))).toBe(false);
  const origin = `http://127.0.0.1:${running.port}`;
  const response = await fetch(`${origin}/sign-in`, {
    method: 'POST',
    redirect: 'manual',
    headers: { origin },
    body: new URLSearchParams({ email: DANA.email, password: PASSWORD }),
  });
  expect([response.status, response.headers.get('location')]).toEqual([303, '/']);
});

test('passwords off with nobody to be the admin refuses the start and names the fix', async () => {
  const folder = await harness.temp();
  const refused = await harness.command(command(folder, await harness.freePort()), root, {
    ...environment,
    OPENSTUDIO_OIDC_ISSUER: ORGANIZATION_ONLY.issuer,
    OPENSTUDIO_OIDC_CLIENT_ID: ORGANIZATION_ONLY.clientId,
    OPENSTUDIO_OIDC_CLIENT_SECRET: ORGANIZATION_ONLY.clientSecret,
    OPENSTUDIO_OIDC_ONLY: '1',
  });
  expect([refused.status, refused.stdout, printedErrors(refused.stderr)]).toEqual([
    1,
    '',
    [
      'This server has no admin yet. Set OPENSTUDIO_ADMIN_EMAIL and OPENSTUDIO_WORKSPACE to create one who signs in with your organization.',
    ],
  ]);
  expect(existsSync(codeFile(folder))).toBe(false);
});
