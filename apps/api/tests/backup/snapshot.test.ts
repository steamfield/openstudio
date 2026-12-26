/** Verifies snapshot layout, database consistency, inventory and failure cleanup. */

import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { createWriteStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { StoreFullError } from '@openstudio/library/errors';
import { createAgentToken } from '../../src/accounts/agent-tokens';
import { BackupFailedError, BackupRunningError, createBackups } from '../../src/backup';
import { type BackupManifest, readManifest } from '../../src/backup-format';
import { schemaVersion } from '../../src/db/migrate';
import type { SqlDatabase } from '../../src/db/sqlite';
import { createLogger } from '../../src/logging';
import { addMember, setUp } from '../helpers/accounts';
import { chart, diskAccounts, files, fixture, NOW } from './backup.test-support';

const STAMP = '2026-12-08T14-03-22Z';
test('layout copies only persistent roots and never follows symlinks or nested backups', async () => {
  const { folder, directory, store, backups } = await fixture();
  for (const id of ['one', 'two', 'gone']) await store.put({ meta: { id }, body: chart(id) });
  await store.delete('gone', NOW);
  for (const [name, text] of Object.entries({
    '.openstudio/assistant/one.json': 'assistant',
    '.openstudio/token': 'secret',
    '.openstudio/setup-code': 'secret',
    '.openstudio/backup-key': 'secret',
    '.openstudio/lock': 'lock',
    '.openstudio/logs/server.log': 'log',
    '.openstudio/tmp/work': 'temporary',
    'themes/t.theme.json': '{}',
    'notes.txt': 'stray',
    'backups/old/chart': 'old',
  })) {
    await fs.mkdir(join(folder, name, '..'), { recursive: true });
    await fs.writeFile(join(folder, name), text);
  }
  await fs.symlink(join(folder, 'notes.txt'), join(folder, 'charts/link.studio.json'));
  const backup = await backups.take();
  expect(await files(backup.path)).toEqual([
    '.openstudio/.gitignore',
    '.openstudio/assistant/one.json',
    '.openstudio/library.json',
    '.openstudio/thumbs/gone.svg',
    '.openstudio/thumbs/one.svg',
    '.openstudio/thumbs/two.svg',
    '.openstudio/trash/gone.studio.json',
    'backup.json',
    'charts/one.studio.json',
    'charts/two.studio.json',
    'themes/t.theme.json',
  ]);
  const nested = createBackups({
    folder,
    directory: join(folder, 'themes/backups'),
    db: null,
    store,
    now: () => NOW,
    version: 'test',
  });
  expect(await files((await nested.take()).path)).toEqual(await files(backup.path));
  expect((await fs.readdir(directory)).sort()).toEqual([STAMP, 'old']);
});

test('manifest asserts the entire fixed-size inventory and backup log', async () => {
  const { folder, directory } = await fixture();
  await fs.rm(join(folder, '.openstudio'), { recursive: true });
  await fs.mkdir(join(folder, '.openstudio/trash'), { recursive: true });
  await fs.writeFile(join(folder, 'charts/a.studio.json'), '123');
  await fs.writeFile(join(folder, 'charts/b.studio.json'), '4567');
  await fs.writeFile(join(folder, '.openstudio/trash/c.studio.json'), '89');
  const lines: string[] = [];
  const logger = createLogger('info', {
    write: (line) => {
      lines.push(line);
    },
  });
  const result = await createBackups({
    folder,
    directory,
    store: null,
    db: null,
    now: () => NOW,
    version: 'test',
    logger,
  }).take();
  const manifest: BackupManifest = {
    format: 1,
    app: 'test',
    schema: null,
    createdAt: NOW,
    charts: 2,
    deleted: 1,
    files: 3,
    bytes: 9,
  };
  expect(result).toEqual({ ...manifest, name: STAMP, path: join(directory, STAMP) });
  expect(await readManifest(result.path)).toEqual(manifest);
  expect(lines.map((line) => JSON.parse(line))).toEqual([
    {
      time: expect.any(String),
      level: 'info',
      msg: 'backup taken',
      name: STAMP,
      charts: 2,
      bytes: 9,
    },
  ]);
});

test('database snapshot opens with whole live tables and user_version including WAL writes', async () => {
  const { folder, directory, store } = await fixture();
  const deps = await diskAccounts(folder);
  const ada = await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  createAgentToken(deps.db, { userId: ada.id, name: 'agent', expiresAt: null }, deps.clock);
  const backup = await createBackups({
    folder,
    directory,
    store,
    db: deps.db,
    now: () => NOW,
    version: 'test',
  }).take();
  expect((await fs.stat(join(backup.path, '.openstudio/server.db'))).mode & 0o777).toBe(0o600);
  const db = new Database(join(backup.path, '.openstudio/server.db'), {
    readonly: true,
    strict: true,
  });
  try {
    expect(schemaVersion(db)).toBe(schemaVersion(deps.db));
    for (const table of ['user', 'account', 'setting', 'agent_token'])
      expect(db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all()).toEqual(
        deps.db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all(),
      );
  } finally {
    db.close();
  }
  expect(await files(backup.path)).toEqual([
    '.openstudio/.gitignore',
    '.openstudio/library.json',
    '.openstudio/server.db',
    'backup.json',
  ]);
});

test('overlapping takes refuse and a later take in the same second uses suffix 2', async () => {
  const { directory, backups } = await fixture();
  const first = backups.take();
  await expect(backups.take()).rejects.toEqual(new BackupRunningError());
  expect((await first).name).toBe(STAMP);
  expect((await backups.take()).name).toBe(`${STAMP}-2`);
  expect((await fs.readdir(directory)).sort()).toEqual([STAMP, `${STAMP}-2`]);
});

test.each(['ENOSPC', 'EDQUOT', 'EACCES'])(
  'third-copy %s cleans partial output and retains its cause',
  async (code) => {
    const { folder, directory, store } = await fixture();
    await store.put({ meta: { id: 'one' }, body: chart() });
    let copies = 0;
    const cause = Object.assign(new Error('copy failed'), { code });
    const backups = createBackups({
      folder,
      directory,
      store,
      db: null,
      now: () => NOW,
      version: 'test',
      fs: {
        ...fs,
        createWriteStream: (...args) => {
          const stream = createWriteStream(...args);
          if (++copies === 3) stream.destroy(cause);
          return stream;
        },
      },
    });
    const expected =
      code === 'EACCES'
        ? new BackupFailedError(directory, { cause })
        : new StoreFullError(
            `There is not enough space for the backup in ${directory}. Free some space, or set OPENSTUDIO_BACKUP_DIR to another disk.`,
            { cause },
          );
    await expect(backups.take()).rejects.toEqual(expected);
    expect(await fs.readdir(directory)).toEqual([]);
    expect((await store.put({ meta: { id: 'one' }, body: chart('After failure') })).revision).toBe(
      2,
    );
  },
);

test('a backup directory that is a file gives the destination refusal', async () => {
  const { directory, backups } = await fixture();
  await fs.writeFile(directory, 'file');
  await expect(backups.take()).rejects.toThrow(new BackupFailedError(directory, { cause: null }));
  expect(await fs.readFile(directory, 'utf8')).toBe('file');
});

test.each(['SQLITE_FULL', 'SQLITE_CORRUPT', 'SQLITE_BUSY', 'SQLITE_IOERR_WRITE'])(
  'VACUUM %s distinguishes a full destination disk from unexpected database errors',
  async (code) => {
    const { folder, directory, store } = await fixture();
    const cause = Object.assign(new Error('vacuum failed'), { code });
    const db: SqlDatabase = {
      prepare() {
        return {
          get() {
            throw new Error('Unexpected read after failed VACUUM.');
          },
          all() {
            throw new Error('Unexpected read after failed VACUUM.');
          },
          run() {
            throw cause;
          },
        };
      },
      run() {
        throw new Error('Unexpected unprepared statement.');
      },
    };
    const backups = createBackups({
      folder,
      directory,
      db,
      store,
      now: () => NOW,
      version: 'test',
    });
    if (code === 'SQLITE_FULL') {
      const error = await backups.take().catch((error: unknown) => error);
      expect(error).toEqual(
        new StoreFullError(
          `There is not enough space for the backup in ${directory}. Free some space, or set OPENSTUDIO_BACKUP_DIR to another disk.`,
          { cause },
        ),
      );
      expect(error).toHaveProperty('cause', cause);
    } else await expect(backups.take()).rejects.toEqual(cause);
    expect(await fs.readdir(directory)).toEqual([]);
  },
);
