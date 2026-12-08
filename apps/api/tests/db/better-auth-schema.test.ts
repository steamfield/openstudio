import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { betterAuthSchema } from '../../scripts/better-auth-schema';
import { revokeAccess } from '../../src/accounts/revoke';
import { migrate } from '../../src/db/migrate';
import { BETTER_AUTH_SCHEMA, MIGRATIONS } from '../../src/db/migrations';

const handles: Database[] = [];
afterEach(() => {
  for (const db of handles.splice(0)) db.close();
});

function migrated() {
  const db = new Database(':memory:', { strict: true });
  handles.push(db);
  db.run('PRAGMA foreign_keys = ON');
  migrate(db, MIGRATIONS);
  return db;
}

test('migration 1 holds exactly the schema Better Auth generates for our options', async () => {
  expect(BETTER_AUTH_SCHEMA).toBe((await betterAuthSchema()).trim());
});

test('migration 1 creates Better Auth tables and ours', () => {
  const tables = migrated()
    .prepare<{ name: string }, []>(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    )
    .all()
    .map((row) => row.name);
  expect(tables).toEqual([
    'account',
    'agent_token',
    'link',
    'session',
    'setting',
    'user',
    'verification',
  ]);
});

test("revokeAccess removes one member's sessions and agent tokens and nobody else's", () => {
  const db = migrated();
  const at = '2026-12-08T00:00:00.000Z';
  for (const id of ['dana', 'luis']) {
    db.prepare(
      'INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "role") VALUES (?, ?, ?, 0, ?, ?, ?)',
    ).run(id, id, `${id}@example.org`, at, at, 'member');
    db.prepare(
      'INSERT INTO "session" ("id", "expiresAt", "token", "createdAt", "updatedAt", "userId") VALUES (?, ?, ?, ?, ?, ?)',
    ).run(`s-${id}`, at, `t-${id}`, at, at, id);
    db.prepare(
      'INSERT INTO "agent_token" ("id", "userId", "name", "tokenHash", "createdAt") VALUES (?, ?, ?, ?, 0)',
    ).run(`a-${id}`, id, 'laptop', `h-${id}`);
  }
  revokeAccess(db, 'dana');
  expect([
    db.prepare('SELECT "id" FROM "session" ORDER BY "id"').all(),
    db.prepare('SELECT "id" FROM "agent_token" ORDER BY "id"').all(),
  ]).toEqual([[{ id: 's-luis' }], [{ id: 'a-luis' }]]);
});
