/** Checks member lifecycle changes against SQLite and the configured Argon2id hasher. */

import { expect, test } from 'bun:test';
import { APIError } from 'better-auth/api';
import { AccountInputError } from '../../../src/accounts/input';
import {
  changeRole,
  createMember,
  EmailTakenError,
  findMember,
  insertMember,
  LastAdminError,
  listMembers,
  MemberNotFoundError,
  type NewMember,
  removeMember,
  renameMember,
  setPassword,
} from '../../../src/accounts/users';
import { identityFixture as fixture, password } from './identity.test-support';

test('create, list, activity, rename and role changes return the complete member list admins first', async () => {
  const { db, auth, now } = fixture();
  const admin = await createMember(auth, {
    name: 'Zoe',
    email: ' ZOE@example.org ',
    password,
    role: 'admin',
  });
  const bob = await createMember(auth, {
    name: 'bob',
    email: 'bob@example.org',
    password,
    role: 'member',
  });
  const amy = await createMember(auth, {
    name: 'Amy',
    email: 'amy@example.org',
    password,
    role: 'member',
  });
  db.prepare('UPDATE "user" SET createdAt = ?, updatedAt = ?').run(
    '2026-01-01T00:00:00.000Z',
    '2026-01-01T00:00:00.000Z',
  );
  await auth.api.signInEmail({ body: { email: bob.email, password } });
  db.prepare('UPDATE "session" SET updatedAt = ? WHERE userId = ?').run(
    '2026-02-01T00:00:00.000Z',
    bob.id,
  );
  db.prepare(
    'INSERT INTO agent_token (id, userId, name, tokenHash, createdAt, lastUsedAt) VALUES (?, ?, ?, ?, ?, ?)',
  ).run('token', bob.id, 'laptop', 'hash', 0, Date.parse('2026-03-01T00:00:00Z'));
  const createdAt = Date.parse('2026-01-01T00:00:00Z');
  expect(listMembers(db)).toEqual([
    { ...admin, createdAt, lastActiveAt: null },
    { ...amy, createdAt, lastActiveAt: null },
    { ...bob, createdAt, lastActiveAt: Date.parse('2026-03-01T00:00:00Z') },
  ]);
  db.prepare('UPDATE "session" SET updatedAt = ? WHERE userId = ?').run(
    Date.parse('2026-04-01T00:00:00Z'),
    bob.id,
  );
  const renamed = renameMember(db, amy.id, '  Anna  ', now);
  const changed: string[] = [];
  expect(
    changeRole(
      {
        db,
        accessChanged: (id) => {
          changed.push(id);
          expect(findMember(db, id)?.role).toBe('admin');
          db.run('BEGIN IMMEDIATE');
          db.run('COMMIT');
        },
        now,
      },
      bob.id,
      'admin',
    ),
  ).toEqual({ ...bob, role: 'admin' });
  expect([renamed, findMember(db, amy.id), changed, listMembers(db)]).toEqual([
    { ...amy, name: 'Anna' },
    { ...amy, name: 'Anna' },
    [bob.id],
    [
      { ...bob, role: 'admin', createdAt, lastActiveAt: Date.parse('2026-04-01T00:00:00Z') },
      { ...admin, createdAt, lastActiveAt: null },
      { ...amy, name: 'Anna', createdAt, lastActiveAt: null },
    ],
  ]);
  expect(
    db
      .prepare<{ updatedAt: string }, [string]>('SELECT updatedAt FROM "user" WHERE id = ?')
      .get(amy.id)?.updatedAt,
  ).not.toBe('2026-01-01T00:00:00.000Z');
  expect(
    changeRole({ db, accessChanged: (id) => changed.push(id), now }, admin.id, 'member'),
  ).toEqual({
    ...admin,
    role: 'member',
  });
});
test('duplicate email refusal preserves Better Auth as cause', async () => {
  const { auth } = fixture();
  const member: NewMember = { name: 'Dana', email: 'dana@example.org', password, role: 'admin' };
  await createMember(auth, member);
  try {
    await createMember(auth, { ...member, email: 'DANA@example.org' });
    throw new Error('accepted');
  } catch (error) {
    expect(error).toBeInstanceOf(EmailTakenError);
    expect(error).toMatchObject({
      message: 'Someone on this server already uses that email.',
      cause: expect.any(APIError),
    });
  }
});
test('only admin cannot be demoted or removed and unknown ids have typed refusals', async () => {
  const deps = fixture();
  const admin = await createMember(deps.auth, {
    name: 'Dana',
    email: 'dana@example.org',
    password,
    role: 'admin',
  });
  const changed: string[] = [];
  const notify = (id: string) => {
    changed.push(id);
  };
  expect(() => changeRole({ ...deps, accessChanged: notify }, admin.id, 'member')).toThrow(
    new LastAdminError(),
  );
  expect(() => removeMember(deps.db, admin.id, notify)).toThrow(new LastAdminError());
  expect(findMember(deps.db, 'missing')).toBeNull();
  for (const action of [
    () => changeRole({ ...deps, accessChanged: notify }, 'missing', 'admin'),
    () => removeMember(deps.db, 'missing', notify),
    () => renameMember(deps.db, 'missing', 'Dana', deps.now),
  ])
    expect(action).toThrow(new MemberNotFoundError('missing'));
  await expect(
    setPassword({ ...deps, accessChanged: notify }, 'missing', password),
  ).rejects.toEqual(new MemberNotFoundError('missing'));
  expect([findMember(deps.db, admin.id), changed]).toEqual([admin, []]);
});
test('remove deletes sessions, tokens, links and accounts and notifies once after commit', async () => {
  const deps = fixture();
  const member = await createMember(deps.auth, {
    name: 'Dana',
    email: 'dana@example.org',
    password,
    role: 'member',
  });
  await deps.sessions.signIn({ email: member.email, password });
  deps.db
    .prepare(
      'INSERT INTO agent_token (id, userId, name, tokenHash, createdAt) VALUES (?, ?, ?, ?, ?)',
    )
    .run('token', member.id, 'laptop', 'hash', 0);
  deps.db
    .prepare(
      'INSERT INTO link (id, kind, codeHash, userId, createdBy, createdAt, expiresAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    .run('reset', 'reset', 'hash', member.id, member.id, 0, 1000);
  expect(deps.db.prepare('SELECT id FROM account').all()).not.toEqual([]);
  expect(deps.db.prepare('SELECT id FROM "session"').all()).not.toEqual([]);
  const changed: string[] = [];
  removeMember(deps.db, member.id, (id) => {
    changed.push(id);
    // A fresh transaction can begin only after the removal's transaction committed.
    deps.db.run('BEGIN IMMEDIATE');
    deps.db.run('COMMIT');
    deps.sessions.accessChanged(id);
  });
  expect([
    findMember(deps.db, member.id),
    ...['session', 'agent_token', 'link', 'account'].map((table) =>
      deps.db.prepare(`SELECT * FROM "${table}"`).all(),
    ),
    changed,
  ]).toEqual([null, [], [], [], [], [member.id]]);
});
test('set password stores Argon2id, revokes sessions, notifies and accepts only the new password', async () => {
  const deps = fixture();
  const member = await createMember(deps.auth, {
    name: 'Dana',
    email: 'dana@example.org',
    password,
    role: 'member',
  });
  await deps.sessions.signIn({ email: member.email, password });
  const changed: string[] = [];
  const next = 'a replacement password';
  await setPassword(
    {
      ...deps,
      accessChanged: (id) => {
        changed.push(id);
        deps.sessions.accessChanged(id);
      },
    },
    member.id,
    next,
  );
  const row = deps.db
    .prepare<{ password: string }, [string]>('SELECT password FROM account WHERE userId = ?')
    .get(member.id);
  expect(row?.password.startsWith('$argon2id$')).toBe(true);
  expect([
    await Bun.password.verify(next, row?.password ?? ''),
    await Bun.password.verify(password, row?.password ?? ''),
    deps.db.prepare('SELECT * FROM "session"').all(),
    changed,
  ]).toEqual([true, false, [], [member.id]]);
  expect(await deps.sessions.signIn({ email: member.email, password })).toEqual({
    kind: 'mismatch',
  });
  const result = await deps.sessions.signIn({ email: member.email, password: next });
  expect(result).toEqual({ kind: 'signed-in', member, headers: expect.any(Headers) });
});
test('member writes expose validator refusals without changing the member', async () => {
  const deps = fixture();
  await expect(
    createMember(deps.auth, { name: '', email: 'dana@example.org', password, role: 'member' }),
  ).rejects.toEqual(new AccountInputError('name', 'Enter a name.'));
  await expect(
    createMember(deps.auth, { name: 'Dana', email: 'bad', password, role: 'member' }),
  ).rejects.toEqual(
    new AccountInputError('email', 'Enter an email address like dana@example.org.'),
  );
  await expect(
    createMember(deps.auth, {
      name: 'Dana',
      email: 'dana@example.org',
      password: 'short',
      role: 'member',
    }),
  ).rejects.toEqual(new AccountInputError('password', 'Use a password of at least 12 characters.'));
  const member = await createMember(deps.auth, {
    name: 'Dana',
    email: 'dana@example.org',
    password,
    role: 'member',
  });
  expect(() => renameMember(deps.db, member.id, '', deps.now)).toThrow(
    new AccountInputError('name', 'Enter a name.'),
  );
  await expect(
    setPassword({ ...deps, accessChanged: deps.sessions.accessChanged }, member.id, 'short'),
  ).rejects.toEqual(new AccountInputError('password', 'Use a password of at least 12 characters.'));
  expect(findMember(deps.db, member.id)).toEqual(member);
});

test('unknown roles are refused rather than persisted', async () => {
  const deps = fixture();
  const member = await createMember(deps.auth, {
    name: 'Dana',
    email: 'dana@example.org',
    password,
    role: 'member',
  });
  for (const role of ['owner', '', undefined, null, 42]) {
    await expect(
      Reflect.apply(createMember, undefined, [
        deps.auth,
        { name: 'Other', email: 'other@example.org', password, role },
      ]),
    ).rejects.toMatchObject({ message: 'Choose admin or member.' });
    expect(() =>
      Reflect.apply(changeRole, undefined, [
        { ...deps, accessChanged: deps.sessions.accessChanged },
        member.id,
        role,
      ]),
    ).toThrow('Choose admin or member.');
  }
  expect(deps.db.prepare('SELECT id, name, email, role FROM "user"').all()).toEqual([member]);
});

test('concurrent duplicate member creation gives one member and an EmailTakenError with cause', async () => {
  const deps = fixture();
  const member: NewMember = { name: 'Dana', email: 'dana@example.org', password, role: 'member' };
  const results = await Promise.allSettled([
    createMember(deps.auth, member),
    createMember(deps.auth, { ...member, email: 'DANA@example.org' }),
  ]);
  const success = results.find((result) => result.status === 'fulfilled');
  const failure = results.find((result) => result.status === 'rejected');
  if (!success || !failure)
    throw new Error('expected one success and one refusal', { cause: results });
  expect(failure.reason).toBeInstanceOf(EmailTakenError);
  expect(failure.reason).toMatchObject({
    message: 'Someone on this server already uses that email.',
    cause: expect.objectContaining({ message: 'UNIQUE constraint failed: user.email' }),
  });
  expect(deps.db.prepare('SELECT id, name, email, role FROM "user"').all()).toEqual([
    success.value,
  ]);
});

test('a member inserted without a password has the row Better Auth writes, and no credential', async () => {
  const { db, auth, now } = fixture();
  const clock = { now, randomBytes: (length: number) => new Uint8Array(length).fill(10) };
  const created = await createMember(auth, {
    name: 'Zoe',
    email: 'zoe@example.org',
    password,
    role: 'admin',
  });
  const inserted = insertMember(
    db,
    { name: ' Amy ', email: ' AMY@example.org ', role: 'member' },
    clock,
  );
  expect(inserted).toEqual({
    id: '0a'.repeat(16),
    name: 'Amy',
    email: 'amy@example.org',
    role: 'member',
  });
  const row = (id: string) => db.prepare('SELECT * FROM "user" WHERE id = ?').get(id);
  const at = new Date(now()).toISOString();
  expect(row(inserted.id)).toEqual({
    ...(row(created.id) as object),
    ...inserted,
    createdAt: at,
    updatedAt: at,
  });
  expect(db.prepare('SELECT userId FROM account').all()).toEqual([{ userId: created.id }]);
  expect(() =>
    insertMember(db, { name: 'Z', email: 'Zoe@example.org', role: 'member' }, clock),
  ).toThrow(EmailTakenError);
});

test('a first password for a member without one writes the credential Better Auth would', async () => {
  const deps = fixture();
  const clock = { now: deps.now, randomBytes: (length: number) => new Uint8Array(length).fill(10) };
  const created = await createMember(deps.auth, {
    name: 'Zoe',
    email: 'zoe@example.org',
    password,
    role: 'admin',
  });
  const inserted = insertMember(
    deps.db,
    { name: 'Amy', email: 'amy@example.org', role: 'member' },
    clock,
  );
  expect(await deps.sessions.signIn({ email: inserted.email, password })).toEqual({
    kind: 'mismatch',
  });
  const changing = { ...deps, accessChanged: deps.sessions.accessChanged };
  await setPassword(changing, inserted.id, password);
  const credentials = () =>
    deps.db.prepare('SELECT * FROM account WHERE userId = ?').all(inserted.id) as object[];
  const at = new Date(deps.now()).toISOString();
  const first = {
    ...(deps.db.prepare('SELECT * FROM account WHERE userId = ?').get(created.id) as object),
    id: expect.stringMatching(/^[A-Za-z0-9]{32}$/),
    accountId: inserted.id,
    userId: inserted.id,
    password: expect.stringMatching(/^\$argon2id\$/),
    createdAt: at,
    updatedAt: at,
  };
  expect(credentials()).toEqual([first]);
  expect(await deps.sessions.signIn({ email: inserted.email, password })).toEqual({
    kind: 'signed-in',
    member: inserted,
    headers: expect.any(Headers),
  });
  deps.advance(1000);
  await setPassword(changing, inserted.id, 'a replacement password');
  expect(credentials()).toEqual([{ ...first, updatedAt: new Date(deps.now()).toISOString() }]);
});
