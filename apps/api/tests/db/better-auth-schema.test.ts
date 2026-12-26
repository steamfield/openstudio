/** Verifies the accounts schema and upgrades that preserve existing server data. */
import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { betterAuthSchema } from '../../scripts/better-auth-schema';
import { revokeAccess } from '../../src/accounts/revoke';
import { migrate, schemaVersion } from '../../src/db/migrate';
import { BETTER_AUTH_SCHEMA, MIGRATIONS } from '../../src/db/migrations';

const handles: Database[] = [];
afterEach(() => {
  for (const db of handles.splice(0)) db.close();
});

function migrated(migrations = MIGRATIONS) {
  const db = new Database(':memory:', { strict: true });
  handles.push(db);
  db.run('PRAGMA foreign_keys = ON');
  migrate(db, migrations);
  return db;
}

test('migration 1 holds exactly the schema Better Auth generates for our options', async () => {
  expect(BETTER_AUTH_SCHEMA).toBe((await betterAuthSchema()).trim());
});

test('migration 1 creates Better Auth tables and ours', () => {
  const tables = migrated(MIGRATIONS.slice(0, 1))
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

test('an existing accounts database upgrades without losing rows or writing policy defaults', () => {
  const db = migrated(MIGRATIONS.slice(0, 1));
  db.run(`INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt, role)
    VALUES ('ada', 'Ada', 'ada@example.org', 0, 1000, 1000, 'admin');
    INSERT INTO setting VALUES ('workspace.name', 'Metro Desk');`);
  migrate(db, MIGRATIONS);
  expect(
    db.prepare('SELECT id, name, email, emailVerified, createdAt, updatedAt, role FROM user').all(),
  ).toEqual([
    {
      id: 'ada',
      name: 'Ada',
      email: 'ada@example.org',
      emailVerified: 0,
      createdAt: 1000,
      updatedAt: 1000,
      role: 'admin',
    },
  ]);
  expect(db.prepare('SELECT * FROM setting ORDER BY key').all()).toEqual([
    { key: 'workspace.name', value: 'Metro Desk' },
  ]);
  const columns = Object.fromEntries(
    ['provider_key', 'model_allow', 'assistant_limit', 'assistant_usage'].map((table) => [
      table,
      db
        .prepare<{ name: string }, []>(`PRAGMA table_info(${table})`)
        .all()
        .map((column) => column.name),
    ]),
  );
  expect(columns).toEqual({
    provider_key: ['provider', 'label', 'nonce', 'ciphertext', 'updatedAt', 'updatedBy'],
    model_allow: [
      'provider',
      'model',
      'label',
      'inputPrice',
      'outputPrice',
      'contextLength',
      'position',
    ],
    assistant_limit: ['userId', 'weeklyMicros'],
    assistant_usage: [
      'userId',
      'day',
      'provider',
      'model',
      'inputTokens',
      'outputTokens',
      'costMicros',
      'turns',
    ],
  });
  expect(migrate(db, MIGRATIONS)).toEqual([]);
});

test('a version-2 database with a user row migrates to 9 and keeps the row', () => {
  const db = migrated(MIGRATIONS.slice(0, 2));
  db.run(`INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt, role)
    VALUES ('ada', 'Ada', 'ada@example.org', 0, 1000, 1000, 'admin');`);
  expect(migrate(db, MIGRATIONS)).toEqual([3, 4, 5, 6, 7, 8, 9]);
  expect(schemaVersion(db)).toBe(9);
  expect(db.prepare('SELECT * FROM user').all()).toEqual([
    {
      id: 'ada',
      name: 'Ada',
      email: 'ada@example.org',
      emailVerified: 0,
      image: null,
      createdAt: 1000,
      updatedAt: 1000,
      role: 'admin',
      banned: null,
      banReason: null,
      banExpires: null,
    },
  ]);
  expect(
    db
      .prepare<{ name: string }, []>(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
      )
      .all()
      .map((row) => row.name),
  ).toEqual([
    'access_request',
    'account',
    'agent_token',
    'assistant_limit',
    'assistant_usage',
    'chart_assistant',
    'chart_author',
    'chart_publish',
    'chart_publish_version',
    'link',
    'model_allow',
    'oidc_identity',
    'provider_key',
    'publish_journal',
    'publish_object',
    'publish_usage',
    'removed_member',
    'session',
    'setting',
    'user',
    'verification',
  ]);
  expect(
    Object.fromEntries(
      ['chart_author', 'chart_assistant'].map((table) => [
        table,
        db
          .prepare<{ name: string }, []>(`PRAGMA table_info(${table})`)
          .all()
          .map((row) => row.name),
      ]),
    ),
  ).toEqual({
    chart_author: ['chartId', 'createdBy', 'updatedBy', 'updatedAt', 'createdAt'],
    chart_assistant: ['chartId', 'userId', 'record'],
  });
  expect(db.prepare('PRAGMA index_info("chart_assistant_userId_idx")').all()).toEqual([
    { seqno: 0, cid: 1, name: 'userId' },
  ]);
  db.run(`INSERT INTO chart_author (chartId, createdBy, updatedBy, updatedAt) VALUES ('rainfall', 'ada', 'ada', 1000);
    INSERT INTO chart_assistant VALUES ('rainfall', 'ada', '{}');
    DELETE FROM user WHERE id = 'ada';`);
  expect(db.prepare('SELECT * FROM chart_author').all()).toEqual([
    { chartId: 'rainfall', createdBy: 'ada', updatedBy: 'ada', updatedAt: 1000, createdAt: null },
  ]);
  expect(db.prepare('SELECT * FROM chart_assistant').all()).toEqual([]);
  expect(migrate(db, MIGRATIONS)).toEqual([]);
});

test('migration 4 preserves legacy author rows with a nullable creation time', () => {
  const db = migrated(MIGRATIONS.slice(0, 3));
  db.run("INSERT INTO chart_author VALUES ('legacy', 'ada', 'bea', 2000)");
  expect(migrate(db, MIGRATIONS)).toEqual([4, 5, 6, 7, 8, 9]);
  expect(schemaVersion(db)).toBe(9);
  expect(db.prepare('SELECT * FROM chart_author').all()).toEqual([
    { chartId: 'legacy', createdBy: 'ada', updatedBy: 'bea', updatedAt: 2000, createdAt: null },
  ]);
  expect(db.prepare('PRAGMA table_info(chart_author)').all()).toEqual([
    { cid: 0, name: 'chartId', type: 'TEXT', notnull: 1, dflt_value: null, pk: 1 },
    { cid: 1, name: 'createdBy', type: 'TEXT', notnull: 0, dflt_value: null, pk: 0 },
    { cid: 2, name: 'updatedBy', type: 'TEXT', notnull: 1, dflt_value: null, pk: 0 },
    { cid: 3, name: 'updatedAt', type: 'INTEGER', notnull: 1, dflt_value: null, pk: 0 },
    { cid: 4, name: 'createdAt', type: 'INTEGER', notnull: 0, dflt_value: null, pk: 0 },
  ]);
  expect(migrate(db, MIGRATIONS)).toEqual([]);
});
