/** Invite and reset contracts against the migrated SQLite schema. */
import { Database } from 'bun:sqlite';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  consumeLink,
  createInvite,
  createReset,
  INVITE_MS,
  type Link,
  LinkUnusableError,
  listOpenInvites,
  RESET_MS,
  readLink,
  releaseLink,
  revokeInvite,
} from '../../../src/accounts/links';
import { migrate } from '../../../src/db/migrate';
import { MIGRATIONS } from '../../../src/db/migrations';
import type { SqlDatabase } from '../../../src/db/sqlite';

let db: Database;
let now: number;
let draw: number;
const clock = {
  now: () => now,
  randomBytes: (length: number) => new Uint8Array(length).fill(++draw),
};
const invite = { email: '  NEW@Example.org  ', role: 'member', createdBy: 'dana' } satisfies {
  email: string;
  role: 'member';
  createdBy: string;
};
const reset = { userId: 'dana', createdBy: 'luis' };

beforeEach(() => {
  now = 1_800_000_000_000;
  draw = 0;
  db = new Database(':memory:', { strict: true });
  db.run('PRAGMA foreign_keys = ON');
  migrate(db, MIGRATIONS);
  for (const id of ['dana', 'luis']) {
    db.prepare(
      'INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "role") VALUES (?, ?, ?, 0, ?, ?, ?)',
    ).run(id, id, `${id}@example.org`, now, now, 'member');
  }
});
afterEach(() => db.close());

function expectedLink(kind: Link['kind']): Link {
  return {
    id: Buffer.alloc(16, 2).toString('hex'),
    kind,
    email: kind === 'invite' ? 'new@example.org' : null,
    role: kind === 'invite' ? 'member' : null,
    userId: kind === 'reset' ? 'dana' : null,
    createdBy: kind === 'invite' ? 'dana' : 'luis',
    createdAt: now,
    expiresAt: now + (kind === 'invite' ? INVITE_MS : RESET_MS),
    usedAt: null,
  };
}

test('invite reads never consume; only the first consume succeeds; only its hash is stored', () => {
  const code = Buffer.alloc(16, 1).toString('base64url');
  const link = expectedLink('invite');
  expect(createInvite(db, invite, clock)).toEqual({ code, link });
  expect(readLink(db, 'invite', code, now)).toEqual(link);
  expect(readLink(db, 'invite', code, now)).toEqual(link);
  expect(db.prepare('SELECT * FROM "link"').all()).toEqual([
    { ...link, codeHash: createHash('sha256').update(code).digest('hex') },
  ]);
  expect(consumeLink(db, 'invite', code, now + 1)).toEqual({ ...link, usedAt: now + 1 });
  expect(readLink(db, 'invite', code, now + 1)).toBeNull();
  expect(() => consumeLink(db, 'invite', code, now + 1)).toThrow(new LinkUnusableError('invite'));
  expect(new LinkUnusableError('invite').message).toBe(
    "This invite link can't be used. Ask an admin for a new link.",
  );
});

test('two consumes have exactly one winner even with an interleaved read', () => {
  const { code, link } = createInvite(db, invite, clock);
  const outcomes: (Link | LinkUnusableError)[] = [];
  function attempt(handle: SqlDatabase) {
    try {
      return consumeLink(handle, 'invite', code, now);
    } catch (error) {
      if (error instanceof LinkUnusableError) return error;
      throw error;
    }
  }
  const real: SqlDatabase = db;
  const interleaved: SqlDatabase = {
    run: (sql) => real.run(sql),
    prepare<Row>(sql: string) {
      const statement = real.prepare<Row>(sql);
      return {
        all: (...params) => statement.all(...params),
        run: (...params) => statement.run(...params),
        get(...params) {
          const row = statement.get(...params);
          if (/^\s*SELECT\b/i.test(sql) && sql.includes('"link"')) {
            outcomes.push(attempt(real));
          }
          return row;
        },
      };
    },
  };
  outcomes.push(attempt(interleaved));
  if (outcomes.length === 1) outcomes.push(attempt(real));
  expect(outcomes).toEqual([{ ...link, usedAt: now }, new LinkUnusableError('invite')]);
  expect(readLink(db, 'invite', code, now)).toBeNull();
});

test.each([-1, 0, 1])('invite expiry boundary at expiresAt %d ms', (offset) => {
  const { code, link } = createInvite(db, invite, clock);
  const at = link.expiresAt + offset;
  expect(readLink(db, 'invite', code, at)).toEqual(offset < 0 ? link : null);
  if (offset < 0) {
    expect(consumeLink(db, 'invite', code, at)).toEqual({ ...link, usedAt: at });
  } else {
    expect(() => consumeLink(db, 'invite', code, at)).toThrow(new LinkUnusableError('invite'));
  }
});

test.each(['invite', 'reset'] satisfies Link['kind'][])(
  'a %s code cannot act as the other kind',
  (kind) => {
    const { code, link } =
      kind === 'invite' ? createInvite(db, invite, clock) : createReset(db, reset, clock);
    const other = kind === 'invite' ? 'reset' : 'invite';
    expect(readLink(db, other, code, now)).toBeNull();
    expect(() => consumeLink(db, other, code, now)).toThrow(new LinkUnusableError(other));
    expect(readLink(db, kind, code, now)).toEqual(link);
  },
);

test.each([
  '',
  'a'.repeat(21),
  'a'.repeat(23),
  `${'a'.repeat(21)}/`,
  `${'a'.repeat(21)}=`,
  `${'a'.repeat(21)}\n`,
])('malformed code %j is refused without querying SQLite', (code) => {
  db.close();
  for (const kind of ['invite', 'reset'] satisfies Link['kind'][]) {
    expect(readLink(db, kind, code, now)).toBeNull();
    expect(() => consumeLink(db, kind, code, now)).toThrow(new LinkUnusableError(kind));
  }
});

test('a well-formed unknown code is unusable for both kinds', () => {
  for (const kind of ['invite', 'reset'] satisfies Link['kind'][]) {
    expect(readLink(db, kind, 'a'.repeat(22), now)).toBeNull();
    expect(() => consumeLink(db, kind, 'a'.repeat(22), now)).toThrow(new LinkUnusableError(kind));
  }
  expect(new LinkUnusableError('reset').message).toBe(
    "This reset link can't be used. Ask an admin for a new link.",
  );
});

test('reset creation stores only the hash and expires after one hour', () => {
  const code = Buffer.alloc(16, 1).toString('base64url');
  const link = expectedLink('reset');
  expect(createReset(db, reset, clock)).toEqual({ code, link });
  expect(db.prepare('SELECT * FROM "link"').all()).toEqual([
    { ...link, codeHash: createHash('sha256').update(code).digest('hex') },
  ]);
  expect(readLink(db, 'reset', code, link.expiresAt - 1)).toEqual(link);
  expect(readLink(db, 'reset', code, link.expiresAt)).toBeNull();
  expect(() => consumeLink(db, 'reset', code, link.expiresAt + 1)).toThrow(
    new LinkUnusableError('reset'),
  );
  expect(consumeLink(db, 'reset', code, link.expiresAt - 1)).toEqual({
    ...link,
    usedAt: link.expiresAt - 1,
  });
});

test('reset revokes only its member access and unused resets, preserving used links and invites', () => {
  const used = createReset(db, reset, clock);
  consumeLink(db, 'reset', used.code, now);
  const earlier = createReset(db, reset, clock);
  createReset(db, { userId: 'luis', createdBy: 'dana' }, clock);
  createInvite(db, invite, clock);
  for (const id of ['dana', 'luis']) {
    db.prepare(
      'INSERT INTO "session" ("id", "expiresAt", "token", "createdAt", "updatedAt", "userId") VALUES (?, ?, ?, ?, ?, ?)',
    ).run(`s-${id}`, now + 1000, `t-${id}`, now, now, id);
    db.prepare(
      'INSERT INTO "agent_token" ("id", "userId", "name", "tokenHash", "createdAt") VALUES (?, ?, ?, ?, ?)',
    ).run(`a-${id}`, id, 'laptop', `h-${id}`, now);
  }
  const sessions = db.prepare('SELECT * FROM "session" WHERE "userId" = ?').all('luis');
  const tokens = db.prepare('SELECT * FROM "agent_token" WHERE "userId" = ?').all('luis');
  const links = db
    .prepare('SELECT * FROM "link" WHERE "id" != ? ORDER BY "id"')
    .all(earlier.link.id);
  now += 1;
  const fresh = createReset(db, reset, clock);
  expect(db.prepare('SELECT * FROM "session"').all()).toEqual(sessions);
  expect(db.prepare('SELECT * FROM "agent_token"').all()).toEqual(tokens);
  expect(db.prepare('SELECT * FROM "link" ORDER BY "id"').all()).toEqual([
    ...links,
    { ...fresh.link, codeHash: createHash('sha256').update(fresh.code).digest('hex') },
  ]);
  expect(readLink(db, 'reset', earlier.code, now)).toBeNull();
  expect(readLink(db, 'reset', fresh.code, now)).toEqual(fresh.link);
});

test('reset insert failure rolls back revoked access and deleted links; unknown members write nothing', () => {
  const existing = createReset(db, reset, clock);
  db.prepare(
    'INSERT INTO "session" ("id", "expiresAt", "token", "createdAt", "updatedAt", "userId") VALUES (?, ?, ?, ?, ?, ?)',
  ).run('session', now + 1, 'token', now, now, 'dana');
  db.prepare(
    'INSERT INTO "agent_token" ("id", "userId", "name", "tokenHash", "createdAt") VALUES (?, ?, ?, ?, ?)',
  ).run('agent', 'dana', 'laptop', 'hash', now);
  const snapshot = () =>
    ['session', 'agent_token', 'link'].map((table) =>
      db.prepare(`SELECT * FROM "${table}" ORDER BY "id"`).all(),
    );
  const before = snapshot();
  expect(() => createReset(db, { userId: 'missing', createdBy: 'luis' }, clock)).toThrow(
    'FOREIGN KEY constraint failed',
  );
  expect(snapshot()).toEqual(before);
  expect(() => createReset(db, { userId: 'dana', createdBy: 'missing' }, clock)).toThrow(
    'FOREIGN KEY constraint failed',
  );
  expect(snapshot()).toEqual(before);
  expect(readLink(db, 'reset', existing.code, now)).toEqual(existing.link);
});

test('releasing a consumed link makes it usable again', () => {
  const { code, link } = createReset(db, reset, clock);
  expect(consumeLink(db, 'reset', code, now)).toEqual({ ...link, usedAt: now });
  expect(readLink(db, 'reset', code, now)).toBeNull();
  releaseLink(db, link.id);
  expect(readLink(db, 'reset', code, now)).toEqual(link);
  expect(consumeLink(db, 'reset', code, now + 1)).toEqual({ ...link, usedAt: now + 1 });
});

test('open invites are newest first and omit used, expired and reset links; revoke only deletes invites', () => {
  const expired = createInvite(db, invite, clock);
  now = expired.link.expiresAt;
  const oldest = createInvite(db, invite, clock);
  now += 1;
  const used = createInvite(db, invite, clock);
  consumeLink(db, 'invite', used.code, now);
  const resetLink = createReset(db, reset, clock);
  now += 1;
  const newest = createInvite(db, invite, clock);
  expect(listOpenInvites(db, now)).toEqual([newest.link, oldest.link]);
  expect(revokeInvite(db, resetLink.link.id)).toBe(false);
  expect(readLink(db, 'reset', resetLink.code, now)).toEqual(resetLink.link);
  expect(revokeInvite(db, newest.link.id)).toBe(true);
  expect(revokeInvite(db, newest.link.id)).toBe(false);
  expect(listOpenInvites(db, now)).toEqual([oldest.link]);
  expect(readLink(db, 'invite', newest.code, now)).toBeNull();
});
