/** Verifies the compiled binary's bundled SQLite across the executable boundary. */
import { Database } from 'bun:sqlite';
import { afterEach, beforeAll, expect, test } from 'bun:test';
import { mkdir, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { migrate, schemaVersion } from '../../src/db/migrate';
import { MIGRATIONS } from '../../src/db/migrations';
import { processHarness } from '../helpers/process';

const root = resolve(import.meta.dirname, '../../../..');
const api = join(root, 'apps/api');
const harness = processHarness();
afterEach(harness.cleanup);

beforeAll(async () => {
  if (process.env.OPENSTUDIO_BINARY) return;
  expect((await harness.command([process.execPath, 'run', 'build'], root)).status).toBe(0);
  const build = await harness.command(
    [process.execPath, 'run', '--cwd', api, 'build', '--', '--compile', '--reuse-web'],
    root,
  );
  expect(build).toEqual({ status: 0, stdout: expect.any(String), stderr: expect.any(String) });
}, 120_000);

test('compiled backup writes a standalone readable SQLite snapshot of a stopped folder', async () => {
  const folder = await harness.temp();
  await mkdir(join(folder, '.openstudio'));
  const db = new Database(join(folder, '.openstudio/server.db'), { strict: true });
  try {
    migrate(db, MIGRATIONS);
    db.prepare('INSERT INTO setting (key, value) VALUES (?, ?)').run('workspace', 'Metro Desk');
  } finally {
    db.close();
  }
  const binary =
    process.env.OPENSTUDIO_BINARY ??
    join(api, 'dist', `openstudio-${process.platform}-${process.arch}`);
  const result = await harness.command([binary, 'backup', folder], folder);
  const names = await readdir(join(folder, 'backups'));
  expect(names).toEqual([expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/)]);
  const path = join(folder, 'backups', names[0]);
  expect(result).toEqual({
    status: 0,
    stdout: `Backed up 0 charts to ${path}\nRestore it with: openstudio restore ${path} <empty folder>\n`,
    stderr: '',
  });
  const snapshot = new Database(join(path, '.openstudio/server.db'), {
    readonly: true,
    strict: true,
  });
  try {
    expect({
      schema: schemaVersion(snapshot),
      settings: snapshot.prepare('SELECT * FROM setting').all(),
    }).toEqual({
      schema: MIGRATIONS.length,
      settings: [{ key: 'workspace', value: 'Metro Desk' }],
    });
  } finally {
    snapshot.close();
  }
});
