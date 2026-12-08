/** Startup database settings apply to the live handle before it reaches accounts services. */
import { afterEach, expect, test } from 'bun:test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { MIGRATIONS } from '../../src/db/migrations';
import { openAccountsDatabase } from '../../src/main';
import { processHarness } from '../helpers/process';

const harness = processHarness();
afterEach(() => harness.cleanup());

test('the accounts database migrates with WAL, foreign keys, busy timeout and strict bindings', async () => {
  const folder = await harness.temp();
  await mkdir(join(folder, '.openstudio'));
  const db = openAccountsDatabase(folder);
  try {
    expect({
      journal: db.query('PRAGMA journal_mode').get(),
      foreignKeys: db.query('PRAGMA foreign_keys').get(),
      busyTimeout: db.query('PRAGMA busy_timeout').get(),
      version: db.query('PRAGMA user_version').get(),
    }).toEqual({
      journal: { journal_mode: 'wal' },
      foreignKeys: { foreign_keys: 1 },
      busyTimeout: { timeout: 5000 },
      version: { user_version: MIGRATIONS.length },
    });
    expect(() =>
      db.query('INSERT INTO setting (key, value) VALUES ($key, $value)').run({ $key: 'test' }),
    ).toThrow();
    db.run(`INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt, role)
      VALUES ('member', 'Ada', 'ada@example.org', 0, 0, 0, 'admin')`);
    db.run(`INSERT INTO agent_token (id, userId, name, tokenHash, createdAt)
      VALUES ('agent', 'member', 'Agent', 'hash', 0)`);
    db.run('DELETE FROM "user" WHERE id = \'member\'');
    expect(db.query('SELECT * FROM agent_token').all()).toEqual([]);
  } finally {
    db.close();
  }
});
