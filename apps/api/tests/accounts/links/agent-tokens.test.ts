/** Agent-token contracts against real migrated SQLite, including member deletion. */
import { Database } from 'bun:sqlite';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  AgentTokenNameError,
  createAgentToken,
  listAgentTokens,
  resolveAgentToken,
  revokeAgentToken,
} from '../../../src/accounts/agent-tokens';
import { createInvite, createReset, readLink } from '../../../src/accounts/links';
import type { Member } from '../../../src/accounts/types';
import { migrate } from '../../../src/db/migrate';
import { MIGRATIONS } from '../../../src/db/migrations';

let db: Database;
let now: number;
let draw: number;
const clock = {
  now: () => now,
  randomBytes: (length: number) => new Uint8Array(length).fill(++draw),
};
const member: Member = { id: 'dana', name: 'Dana', email: 'dana@example.org', role: 'admin' };
const input = { userId: 'dana', name: '  Claude on laptop  ', expiresAt: null };

beforeEach(() => {
  now = 1_800_000_000_000;
  draw = 0;
  db = new Database(':memory:', { strict: true });
  db.run('PRAGMA foreign_keys = ON');
  migrate(db, MIGRATIONS);
  for (const user of [
    member,
    { id: 'luis', name: 'Luis', email: 'luis@example.org', role: 'member' },
  ]) {
    db.prepare(
      'INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "role") VALUES (?, ?, ?, 0, ?, ?, ?)',
    ).run(user.id, user.name, user.email, now, now, user.role);
  }
});
afterEach(() => db.close());

test('a shown-once token resolves its member and stores only a SHA-256 hash', () => {
  const token = `os_${Buffer.alloc(32, 1).toString('base64url')}`;
  const info = {
    id: Buffer.alloc(16, 2).toString('hex'),
    name: 'Claude on laptop',
    createdAt: now,
    lastUsedAt: null,
    expiresAt: null,
  };
  expect(createAgentToken(db, input, clock)).toEqual({ token, info });
  expect(db.prepare('SELECT * FROM "agent_token"').all()).toEqual([
    { ...info, userId: 'dana', tokenHash: createHash('sha256').update(token).digest('hex') },
  ]);
  expect(listAgentTokens(db, 'dana')).toEqual([info]);
  expect(resolveAgentToken(db, token, now)).toEqual(member);
  expect(listAgentTokens(db, 'dana')).toEqual([{ ...info, lastUsedAt: now }]);
  db.prepare('UPDATE "user" SET "name" = ?, "email" = ?, "role" = ? WHERE "id" = ?').run(
    'Renamed',
    'new@example.org',
    'member',
    'dana',
  );
  expect(resolveAgentToken(db, token, now + 1)).toEqual({
    id: 'dana',
    name: 'Renamed',
    email: 'new@example.org',
    role: 'member',
  });
});

test('last use changes on first use and at 60 seconds, with no write inside the minute', () => {
  const { token, info } = createAgentToken(db, input, clock);
  expect(resolveAgentToken(db, token, now)).toEqual(member);
  expect(listAgentTokens(db, 'dana')).toEqual([{ ...info, lastUsedAt: now }]);
  db.run(
    'CREATE TRIGGER "no_use_write" BEFORE UPDATE ON "agent_token" BEGIN SELECT RAISE(ABORT, \'unexpected token write\'); END',
  );
  expect(resolveAgentToken(db, token, now + 59_999)).toEqual(member);
  expect(listAgentTokens(db, 'dana')).toEqual([{ ...info, lastUsedAt: now }]);
  db.run('DROP TRIGGER "no_use_write"');
  expect(resolveAgentToken(db, token, now + 60_000)).toEqual(member);
  expect(listAgentTokens(db, 'dana')).toEqual([{ ...info, lastUsedAt: now + 60_000 }]);
  expect(resolveAgentToken(db, token, now + 120_001)).toEqual(member);
  expect(listAgentTokens(db, 'dana')).toEqual([{ ...info, lastUsedAt: now + 120_001 }]);
});

test.each([-1, 0, 1])('token expiry boundary at expiresAt %d ms', (offset) => {
  const expiresAt = now + 1000;
  const { token, info } = createAgentToken(db, { ...input, expiresAt }, clock);
  expect(resolveAgentToken(db, token, expiresAt + offset)).toEqual(offset < 0 ? member : null);
  expect(listAgentTokens(db, 'dana')).toEqual([
    { ...info, lastUsedAt: offset < 0 ? expiresAt + offset : null },
  ]);
});

test('token lists are private and newest first; only its member can revoke a token', () => {
  const first = createAgentToken(db, input, clock);
  now += 1;
  const second = createAgentToken(
    db,
    { ...input, name: 'Other client', expiresAt: now + 5000 },
    clock,
  );
  const other = createAgentToken(db, { ...input, userId: 'luis' }, clock);
  expect(listAgentTokens(db, 'dana')).toEqual([second.info, first.info]);
  expect(listAgentTokens(db, 'luis')).toEqual([other.info]);
  expect(listAgentTokens(db, 'missing')).toEqual([]);
  expect(revokeAgentToken(db, 'luis', first.info.id)).toBe(false);
  expect(listAgentTokens(db, 'dana')).toEqual([second.info, first.info]);
  expect(revokeAgentToken(db, 'dana', first.info.id)).toBe(true);
  expect(revokeAgentToken(db, 'dana', first.info.id)).toBe(false);
  expect(resolveAgentToken(db, first.token, now)).toBeNull();
  expect(listAgentTokens(db, 'dana')).toEqual([second.info]);
  expect(listAgentTokens(db, 'luis')).toEqual([other.info]);
});

test.each(['', '   ', 'x'.repeat(61)])(
  'token name %j is refused with the fixed name error',
  (name) => {
    expect(() => createAgentToken(db, { ...input, name }, clock)).toThrow(AgentTokenNameError);
    expect(() => createAgentToken(db, { ...input, name }, clock)).toThrow(
      'Name the token with 1 to 60 characters, such as "Claude on my laptop".',
    );
    expect(db.prepare('SELECT * FROM "agent_token"').all()).toEqual([]);
  },
);

test('a trimmed 60-character token name is retained', () => {
  const { info } = createAgentToken(db, { ...input, name: `  ${'x'.repeat(60)}  ` }, clock);
  expect(info).toEqual({
    id: Buffer.alloc(16, 2).toString('hex'),
    name: 'x'.repeat(60),
    createdAt: now,
    lastUsedAt: null,
    expiresAt: null,
  });
  expect(listAgentTokens(db, 'dana')).toEqual([info]);
});

test.each([
  '',
  'os_',
  `os_${'a'.repeat(42)}`,
  `os_${'a'.repeat(44)}`,
  'a'.repeat(43),
  `os_${'a'.repeat(42)}/`,
  `os_${'a'.repeat(42)}=`,
  `os_${'a'.repeat(43)}\n`,
])('malformed bearer %j is refused without querying SQLite', (token) => {
  db.close();
  expect(resolveAgentToken(db, token, now)).toBeNull();
});

test('a well-formed unknown bearer resolves to null without creating records', () => {
  expect(resolveAgentToken(db, `os_${'a'.repeat(43)}`, now)).toBeNull();
  expect(db.prepare('SELECT * FROM "agent_token"').all()).toEqual([]);
});

test('deleting a member cascades tokens and reset links and preserves the other member', () => {
  const reset = createReset(db, { userId: 'dana', createdBy: 'luis' }, clock);
  const otherReset = createReset(db, { userId: 'luis', createdBy: 'luis' }, clock);
  const invite = createInvite(
    db,
    { email: 'new@example.org', role: 'member', createdBy: 'dana' },
    clock,
  );
  const token = createAgentToken(db, input, clock);
  createAgentToken(db, { ...input, userId: 'luis' }, clock);
  const otherTokens = db.prepare('SELECT * FROM "agent_token" WHERE "userId" = ?').all('luis');
  const remainingLinks = db.prepare('SELECT * FROM "link" WHERE "id" = ?').all(otherReset.link.id);
  db.prepare('DELETE FROM "user" WHERE "id" = ?').run('dana');
  expect(resolveAgentToken(db, token.token, now)).toBeNull();
  expect(readLink(db, 'reset', reset.code, now)).toBeNull();
  expect(db.prepare('SELECT * FROM "agent_token"').all()).toEqual(otherTokens);
  expect(db.prepare('SELECT * FROM "link" ORDER BY "id"').all()).toEqual([
    ...remainingLinks,
    {
      ...invite.link,
      createdBy: null,
      codeHash: createHash('sha256').update(invite.code).digest('hex'),
    },
  ]);
  expect(readLink(db, 'reset', otherReset.code, now)).toEqual(otherReset.link);
});

test('a token whose member has no recognized role resolves to null', () => {
  const { token } = createAgentToken(db, input, clock);
  for (const role of [null, 'admin,member', 'owner']) {
    db.prepare('UPDATE "user" SET "role" = ? WHERE "id" = ?').run(role, 'dana');
    expect(resolveAgentToken(db, token, now)).toBeNull();
  }
  db.prepare('UPDATE "user" SET "role" = ? WHERE "id" = ?').run('admin', 'dana');
  expect(resolveAgentToken(db, token, now)).toEqual(member);
});
