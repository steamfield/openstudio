/** Checks restore refusals, cleanup and the account and chart round trip. */

import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { createWriteStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { StoreFullError } from '@openstudio/library/errors';
import { createAuth } from '../../src/accounts/auth';
import { createSessions } from '../../src/accounts/sessions';
import { listMembers } from '../../src/accounts/users';
import { createApp } from '../../src/app';
import {
  BackupFailedError,
  createBackups,
  RestoreRefusedError,
  restoreSnapshot,
} from '../../src/backup';
import { MIGRATIONS } from '../../src/db/migrations';
import { createFileStore } from '../../src/file-store/file-store';
import { accountsDeps, addMember, setUp, signIn } from '../helpers/accounts';

const NOW = Date.parse('2026-12-08T14:03:22.123Z');
const cleanups: (() => Promise<unknown> | undefined)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Creates a temporary folder and registers its cleanup.
 * @throws Filesystem errors when creating the folder fails.
 */
async function temp() {
  const folder = await fs.mkdtemp(join(tmpdir(), 'openstudio-backup-'));
  cleanups.push(() => fs.rm(folder, { recursive: true, force: true }));
  return folder;
}

/** Creates a real chart store and a fixed-clock backup service.
 * @throws Filesystem and store errors when initialization fails.
 */
async function fixture() {
  const folder = await temp();
  const store = await createFileStore(folder, { now: () => NOW });
  cleanups.push(() => store.close());
  const directory = join(folder, 'backups');
  const backups = createBackups({
    folder,
    directory,
    store,
    db: null,
    now: () => NOW,
    version: 'test',
  });
  return { folder, directory, store, backups };
}

/** Creates valid chart text whose title identifies its revision. */
function chart(title = 'Original') {
  const project = newProject(structuredClone(revenueSpec));
  project.spec.chrome = { ...project.spec.chrome, title };
  return JSON.stringify(project, null, 2);
}

/** Enumerates the full regular-file payload, relative to a folder.
 * @throws Filesystem errors when enumeration fails.
 */
async function files(folder: string, prefix = ''): Promise<string[]> {
  const result: string[] = [];
  for (const entry of await fs.readdir(join(folder, prefix), { withFileTypes: true })) {
    const path = join(prefix, entry.name);
    if (entry.isDirectory()) result.push(...(await files(folder, path)));
    else result.push(path);
  }
  return result.sort();
}

/** Opens a durable migrated database with real account services.
 * @throws SQLite, filesystem and auth errors when opening fails.
 */
async function diskAccounts(folder: string, existing = false) {
  const base = accountsDeps({ secure: false });
  await fs.mkdir(join(folder, '.openstudio'), { recursive: true });
  const path = join(folder, '.openstudio/server.db');
  if (!existing) base.db.prepare('VACUUM INTO ?').run(path);
  base.db.close();
  const db = new Database(path, { strict: true });
  db.run('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0;');
  cleanups.push(() => {
    db.close();
    return undefined;
  });
  const secret = 'backup-tests-secret-with-at-least-32-characters';
  const auth = createAuth({
    database: db,
    secret,
    origin: base.site.origin,
    secure: false,
    passwords: {
      hash: (value) => Bun.password.hash(value, { algorithm: 'argon2id' }),
      verify: (value, hash) => Bun.password.verify(value, hash),
    },
  });
  const sessions = createSessions({ auth, db, backoff: base.backoff, secret, now: Date.now });
  return { ...base, db, auth, sessions };
}

test('round trip restores revisions, deleted charts, members and Ada password while backups run', async () => {
  const { folder, directory, store } = await fixture();
  const deps = await diskAccounts(folder);
  await setUp(deps);
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  const backups = createBackups({
    folder,
    directory,
    db: deps.db,
    store,
    now: () => NOW,
    version: 'test',
  });
  await store.put({ meta: { id: 'one' }, body: chart() });
  await store.put({ meta: { id: 'gone' }, body: chart() });
  const deleted = store.delete('one', NOW);
  const early = backups.take();
  const restore = store.restore('one');
  await Promise.all([deleted, early, restore]);
  const put = store.put({ meta: { id: 'one' }, body: chart('Saved') });
  const gone = store.delete('gone', NOW);
  const final = backups.take();
  await Promise.all([put, gone]);
  const expected = await store.list({ includeDeleted: true });
  const target = join(await temp(), 'restored');
  const backup = await final;
  const { name: _name, path: _path, ...manifest } = backup;
  expect(await restoreSnapshot(backup.path, target, { knownSchema: MIGRATIONS.length })).toEqual(
    manifest,
  );
  expect(await files(target)).toEqual(
    (await files(backup.path)).filter((name) => name !== 'backup.json'),
  );
  const restored = await createFileStore(target, { now: () => NOW });
  try {
    expect(await restored.list({ includeDeleted: true })).toEqual(expected);
    const restoredDeps = await diskAccounts(target, true);
    const app = createApp({
      mode: 'accounts',
      accounts: restoredDeps,
      site: restoredDeps.site,
      folder: target,
      token: '',
      version: 'test',
      store: restored,
      assets: { embedded: new Map() },
    });
    const ada = await signIn(restoredDeps, 'ada@example.org');
    const response = await app.request(`${restoredDeps.site.origin}/_studio/v1/admin/members`, {
      headers: { host: restoredDeps.site.host, cookie: ada.cookie },
    });
    expect([response.status, await response.json()]).toEqual([200, listMembers(restoredDeps.db)]);
    expect(
      listMembers(restoredDeps.db).map(({ lastActiveAt: _activity, ...member }) => member),
    ).toEqual(listMembers(deps.db).map(({ lastActiveAt: _activity, ...member }) => member));
  } finally {
    await restored.close();
  }
});

test.each([
  'missing',
  'format',
  'partial',
  'extra',
  'file',
])('restore refuses %s snapshots before checking the target', async (kind) => {
  const { backups } = await fixture();
  const backup = await backups.take();
  let snapshot = backup.path;
  if (kind === 'missing') await fs.rm(join(snapshot, 'backup.json'));
  if (kind === 'format' || kind === 'extra') {
    const { name: _name, path: _path, ...manifest } = backup;
    await fs.writeFile(
      join(snapshot, 'backup.json'),
      JSON.stringify(
        kind === 'format' ? { ...manifest, format: 2 } : { ...manifest, unexpected: true },
      ),
    );
  }
  if (kind === 'partial') {
    const partial = join(snapshot, '..', '.snapshot.partial');
    await fs.rename(snapshot, partial);
    snapshot = partial;
  }
  if (kind === 'file') snapshot = join(snapshot, 'backup.json');
  const target = await temp();
  await fs.writeFile(join(target, 'existing'), 'keep');
  await expect(
    restoreSnapshot(snapshot, target, { knownSchema: MIGRATIONS.length }),
  ).rejects.toEqual(
    new RestoreRefusedError(
      `${snapshot} is not an OpenStudio backup. Choose a folder inside backups/ that holds backup.json.`,
    ),
  );
  expect(await files(target)).toEqual(['existing']);
});

test('newer schema is refused before a nonempty target; nonempty restores never overwrite', async () => {
  const { backups } = await fixture();
  const backup = await backups.take();
  const { name: _name, path: _path, ...manifest } = backup;
  const target = await temp();
  await fs.writeFile(join(target, 'keep'), 'original');
  await fs.writeFile(
    join(backup.path, 'backup.json'),
    JSON.stringify({ ...manifest, schema: MIGRATIONS.length + 1 }),
  );
  await expect(
    restoreSnapshot(backup.path, target, { knownSchema: MIGRATIONS.length }),
  ).rejects.toEqual(
    new RestoreRefusedError(
      'This backup was made by a newer OpenStudio. Update this install, then restore it.',
    ),
  );
  await fs.writeFile(join(backup.path, 'backup.json'), JSON.stringify(manifest));
  await expect(
    restoreSnapshot(backup.path, target, { knownSchema: MIGRATIONS.length }),
  ).rejects.toEqual(
    new RestoreRefusedError(`Restore into a new or empty folder. ${target} already has files.`),
  );
  expect(await fs.readFile(join(target, 'keep'), 'utf8')).toBe('original');
  expect(await files(target)).toEqual(['keep']);
});

test('restore excludes backup.json and symlinks even from a modified snapshot', async () => {
  const { backups } = await fixture();
  const backup = await backups.take();
  await fs.writeFile(join(backup.path, 'payload'), 'data');
  await fs.symlink(join(backup.path, 'payload'), join(backup.path, 'link'));
  const target = await temp();
  await restoreSnapshot(backup.path, target, { knownSchema: MIGRATIONS.length });
  expect(await files(target)).toEqual([
    '.openstudio/.gitignore',
    '.openstudio/library.json',
    'payload',
  ]);
});

test.each(['ENOSPC', 'EACCES'])('restore cleans copied output on %s', async (code) => {
  const { backups } = await fixture();
  const backup = await backups.take();
  await fs.writeFile(join(backup.path, 'payload'), 'data');
  const folder = join(await temp(), 'target');
  let copies = 0;
  const cause = Object.assign(new Error('copy failed'), { code });
  const operation = restoreSnapshot(backup.path, folder, {
    knownSchema: MIGRATIONS.length,
    fs: {
      ...fs,
      createWriteStream: (...args) => {
        const stream = createWriteStream(...args);
        if (++copies === 2) stream.destroy(cause);
        return stream;
      },
    },
  });
  await expect(operation).rejects.toEqual(
    code === 'ENOSPC'
      ? new StoreFullError(
          `There is not enough space for the backup in ${folder}. Free some space, or set OPENSTUDIO_BACKUP_DIR to another disk.`,
          { cause },
        )
      : new BackupFailedError(folder, { cause }),
  );
  expect(await fs.readdir(join(folder, '..'))).toEqual([]);
});

test('restore refuses a destination inside its snapshot without modifying the source', async () => {
  const { backups } = await fixture();
  const backup = await backups.take();
  const original = await files(backup.path);
  const folder = join(backup.path, 'nested');
  await expect(
    restoreSnapshot(backup.path, folder, { knownSchema: MIGRATIONS.length }),
  ).rejects.toEqual(new RestoreRefusedError('Choose a restore folder outside the snapshot.'));
  expect(await files(backup.path)).toEqual(original);
});

test('restore keeps an existing empty destination after ENOSPC mid-copy', async () => {
  const { backups } = await fixture();
  const backup = await backups.take();
  await fs.writeFile(join(backup.path, 'payload'), 'data');
  const folder = await temp();
  let copies = 0;
  const cause = Object.assign(new Error('copy failed'), { code: 'ENOSPC' });
  const operation = restoreSnapshot(backup.path, folder, {
    knownSchema: MIGRATIONS.length,
    fs: {
      ...fs,
      createWriteStream: (...args) => {
        const stream = createWriteStream(...args);
        if (++copies === 3) stream.destroy(cause);
        return stream;
      },
    },
  });
  await expect(operation).rejects.toEqual(
    new StoreFullError(
      `There is not enough space for the backup in ${folder}. Free some space, or set OPENSTUDIO_BACKUP_DIR to another disk.`,
      { cause },
    ),
  );
  expect(await fs.readdir(folder)).toEqual([]);
});
