/** Verifies first-run identity and the private setup-code file through real auth and files. */
import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, open, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAuth } from '../../../src/accounts/auth';
import { createBackoff } from '../../../src/accounts/backoff';
import { AccountInputError } from '../../../src/accounts/input';
import { createSessions } from '../../../src/accounts/sessions';
import {
  completeSetup,
  ensureSetupCode,
  needsSetup,
  SetupCodeError,
  SetupDoneError,
  setupCodeFile,
  workspaceName,
} from '../../../src/accounts/setup';
import { listMembers } from '../../../src/accounts/users';
import { migrate } from '../../../src/db/migrate';
import { MIGRATIONS } from '../../../src/db/migrations';

const handles: Database[] = [];
afterEach(() => {
  for (const db of handles.splice(0)) db.close();
});

/** A valid password used by the real Argon2id hasher. */
const password = 'twelve words are enough';
/** The server secret used to check the complete CSRF derivation. */
const secret = 'identity-tests-secret-at-least-32-characters';

/** Opens an isolated migrated database and the services a server shares.
 * @throws Database errors when the fixture cannot be initialized.
 */
function fixture(secure = false) {
  const db = new Database(':memory:', { strict: true });
  handles.push(db);
  db.run('PRAGMA foreign_keys = ON');
  migrate(db, MIGRATIONS);
  const auth = createAuth({
    database: db,
    secret,
    secure,
    origin: secure ? 'https://studio.example.org' : 'http://localhost:6170',
    passwords: {
      hash: (value) => Bun.password.hash(value, { algorithm: 'argon2id' }),
      verify: (value, hash) => Bun.password.verify(value, hash),
    },
  });
  let now = Date.now();
  const backoff = createBackoff(() => now);
  const sessions = createSessions({ auth, db, backoff, secret, now: () => now });
  return {
    db,
    auth,
    backoff,
    sessions,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

const folders: string[] = [];
afterEach(async () => {
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});
const code = 'abcd1234abcd1234abcd1234abcd1234';
const input = {
  code,
  name: ' Dana ',
  email: ' DANA@example.org ',
  password,
  workspace: ' Metro Desk ',
};

/** Makes a setup file in its own data folder. */
async function setup() {
  const folder = await mkdtemp(join(tmpdir(), 'identity-setup-'));
  folders.push(folder);
  const file = setupCodeFile(folder);
  const services = fixture();
  return { ...services, file, path: join(folder, '.openstudio/setup-code') };
}

test('setup code is written once with mode 0600, read trimmed, and removed after setup', async () => {
  const deps = await setup();
  expect([needsSetup(deps.db), workspaceName(deps.db), await deps.file.read()]).toEqual([
    true,
    null,
    null,
  ]);
  await deps.file.remove();
  expect(await ensureSetupCode(deps.db, deps.file, () => code)).toBe(code);
  expect([(await stat(deps.path)).mode & 0o777, await readFile(deps.path, 'utf8')]).toEqual([
    0o600,
    code,
  ]);
  expect(await ensureSetupCode(deps.db, deps.file, () => 'different')).toBe(code);
  await writeFile(deps.path, `  ${code}\n`);
  expect(await deps.file.read()).toBe(code);
  const member = await completeSetup(deps, input);
  await deps.file.write('leftover');
  expect(await ensureSetupCode(deps.db, deps.file, () => 'unused')).toBeNull();
  expect([needsSetup(deps.db), workspaceName(deps.db), await deps.file.read(), member]).toEqual([
    false,
    'Metro Desk',
    null,
    { id: member.id, name: 'Dana', email: 'dana@example.org', role: 'admin' },
  ]);
});
test('wrong, different-length and missing setup codes are refused before fields', async () => {
  const deps = await setup();
  for (const value of ['', 'x', code])
    await expect(completeSetup(deps, { ...input, code: value })).rejects.toEqual(
      new SetupCodeError(),
    );
  await deps.file.write(code);
  for (const value of ['x', 'z'.repeat(32)])
    await expect(completeSetup(deps, { ...input, code: value, name: '' })).rejects.toEqual(
      new SetupCodeError(),
    );
  expect([listMembers(deps.db), workspaceName(deps.db), await deps.file.read()]).toEqual([
    [],
    null,
    code,
  ]);
});
test('normalized setup code creates exactly the admin, workspace and no code file, then refuses a second setup', async () => {
  const deps = await setup();
  await deps.file.write(code);
  const member = await completeSetup(deps, {
    ...input,
    code: ' ABCD-1234 ABCD-1234 ABCD-1234 ABCD-1234 ',
  });
  const createdAt = deps.db
    .prepare<{ createdAt: string }, []>('SELECT createdAt FROM "user"')
    .get();
  expect([listMembers(deps.db), workspaceName(deps.db), await deps.file.read()]).toEqual([
    [{ ...member, createdAt: new Date(createdAt?.createdAt ?? '').getTime(), lastActiveAt: null }],
    'Metro Desk',
    null,
  ]);
  await expect(completeSetup(deps, { ...input, code: 'wrong', name: '' })).rejects.toEqual(
    new SetupDoneError(),
  );
});
test('concurrent setup calls create one admin and refuse the other as already set up', async () => {
  const deps = await setup();
  await deps.file.write(code);
  const [first, second] = await Promise.allSettled([
    completeSetup(deps, input),
    completeSetup(deps, { ...input, email: 'other@example.org' }),
  ]);
  if (first.status !== 'fulfilled')
    throw new Error('first setup did not complete', { cause: first });
  expect(second).toEqual({ status: 'rejected', reason: new SetupDoneError() });
  expect(deps.db.prepare('SELECT id, name, email, role FROM "user"').all()).toEqual([first.value]);
  expect([workspaceName(deps.db), await deps.file.read()]).toEqual(['Metro Desk', null]);
});
for (const [field, value, message] of [
  ['name', '', 'Enter a name.'],
  ['name', ' ', 'Enter a name.'],
  ['name', 'n'.repeat(101), 'Use a name of 100 characters or fewer.'],
  ['email', '', 'Enter an email address like dana@example.org.'],
  ['email', ' ', 'Enter an email address like dana@example.org.'],
  ['email', 'bad', 'Enter an email address like dana@example.org.'],
  ['email', 'e'.repeat(255), 'Enter an email address like dana@example.org.'],
  ['password', '', 'Use a password of at least 12 characters.'],
  ['password', ' ', 'Use a password of at least 12 characters.'],
  ['password', 'p'.repeat(257), 'Use a password of 256 characters or fewer.'],
  ['workspace', '', 'Name the workspace, such as "Metro Desk".'],
  ['workspace', ' ', 'Name the workspace, such as "Metro Desk".'],
  ['workspace', 'w'.repeat(61), 'Name the workspace, such as "Metro Desk".'],
]) {
  test(`setup refuses ${field} ${JSON.stringify(value)} without creating a member`, async () => {
    const deps = await setup();
    await deps.file.write(code);
    try {
      await completeSetup(deps, { ...input, [field]: value });
      throw new Error('accepted');
    } catch (error) {
      expect(error).toBeInstanceOf(AccountInputError);
      expect(error).toMatchObject({ field, message });
    }
    expect([listMembers(deps.db), workspaceName(deps.db), await deps.file.read()]).toEqual([
      [],
      null,
      code,
    ]);
  });
}

test('setup refuses a wrongly typed workspace and accepts the sixty-character boundary', async () => {
  const deps = await setup();
  await deps.file.write(code);
  for (const workspace of [undefined, null, 42, {}]) {
    await expect(
      Reflect.apply(completeSetup, undefined, [deps, { ...input, workspace }]),
    ).rejects.toMatchObject({
      field: 'workspace',
      message: 'Name the workspace, such as "Metro Desk".',
    });
  }
  const member = await completeSetup(deps, { ...input, workspace: 'w'.repeat(60) });
  expect([
    deps.db.prepare('SELECT id, name, email, role FROM "user"').all(),
    workspaceName(deps.db),
    await deps.file.read(),
  ]).toEqual([[member], 'w'.repeat(60), null]);
});

for (const stored of ['', '  \n\t ']) {
  test(`blank setup file ${JSON.stringify(stored)} is replaced with a fresh private code`, async () => {
    const deps = await setup();
    await deps.file.write(stored);
    expect(await deps.file.read()).toBeNull();
    expect(await ensureSetupCode(deps.db, deps.file, () => code)).toBe(code);
    expect([
      await readFile(deps.path, 'utf8'),
      await deps.file.read(),
      (await stat(deps.path)).mode & 0o777,
    ]).toEqual([code, code, 0o600]);
  });
}

test('blank normalized setup codes never grant setup, including a blank stored file', async () => {
  const deps = await setup();
  for (const stored of ['', '  ', ' - ']) {
    await deps.file.write(stored);
    for (const presented of ['', ' - '])
      await expect(completeSetup(deps, { ...input, code: presented })).rejects.toEqual(
        new SetupCodeError(),
      );
  }
  expect([listMembers(deps.db), workspaceName(deps.db)]).toEqual([[], null]);
});

test('setup code replacement renames a private file without truncating the previous inode', async () => {
  const deps = await setup();
  await deps.file.write(code);
  const previous = await open(deps.path, 'r');
  try {
    const next = '1234abcd1234abcd1234abcd1234abcd';
    await deps.file.write(next);
    expect([
      await previous.readFile('utf8'),
      await readFile(deps.path, 'utf8'),
      (await stat(deps.path)).mode & 0o777,
      await readdir(join(deps.path, '..')),
    ]).toEqual([code, next, 0o600, ['setup-code']]);
  } finally {
    await previous.close();
  }
});

test('setup succeeds when code cleanup fails and startup later removes the leftover', async () => {
  const deps = await setup();
  await deps.file.write(code);
  const member = await completeSetup(
    {
      ...deps,
      file: {
        ...deps.file,
        async remove() {
          throw new Error('cleanup unavailable');
        },
      },
    },
    input,
  );
  expect([
    deps.db.prepare('SELECT id, name, email, role FROM "user"').all(),
    workspaceName(deps.db),
    await deps.file.read(),
  ]).toEqual([[member], 'Metro Desk', code]);
  expect(await ensureSetupCode(deps.db, deps.file, () => 'unused')).toBeNull();
  expect(await deps.file.read()).toBeNull();
});

test('workspace persistence failure leaves setup without an admin', async () => {
  const deps = await setup();
  await deps.file.write(code);
  deps.db.run(
    "CREATE TRIGGER refuse_workspace BEFORE INSERT ON setting BEGIN SELECT RAISE(ABORT, 'workspace unavailable'); END",
  );
  await expect(completeSetup(deps, input)).rejects.toThrow('workspace unavailable');
  expect([listMembers(deps.db), workspaceName(deps.db), await deps.file.read()]).toEqual([
    [],
    null,
    code,
  ]);
});
