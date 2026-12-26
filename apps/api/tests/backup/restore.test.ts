/** Checks restore refusals, cleanup and the account and chart round trip. */

import { expect, test } from 'bun:test';
import { createWriteStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { StoreFullError } from '@openstudio/library/errors';
import { EXAMPLES_ID } from '@openstudio/library/projects';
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
import { addMember, setUp, signIn } from '../helpers/accounts';
import { chart, diskAccounts, files, fixture, NOW, temp } from './backup.test-support';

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

test.each(['missing', 'format', 'partial', 'extra', 'file'])(
  'restore refuses %s snapshots before checking the target',
  async (kind) => {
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
  },
);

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

test('a new volume, empty but for lost+found, takes a restore and keeps that folder', async () => {
  const { backups } = await fixture();
  const backup = await backups.take();
  const plain = await temp();
  await restoreSnapshot(backup.path, plain, { knownSchema: MIGRATIONS.length });
  const volume = await temp();
  await fs.mkdir(join(volume, 'lost+found'));
  await fs.writeFile(join(volume, 'lost+found', 'recovered'), 'original');
  await restoreSnapshot(backup.path, volume, { knownSchema: MIGRATIONS.length });
  expect(await files(volume)).toEqual([...(await files(plain)), 'lost+found/recovered'].sort());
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

test('a restored snapshot keeps projects, notes, archive state and chart assignments', async () => {
  const { store, backups } = await fixture();
  await store.put({ meta: { id: 'filed' }, body: chart('Filed') });
  await store.put({ meta: { id: 'example' }, body: chart('Example') });
  await store.put({ meta: { id: 'loose' }, body: chart('Loose') });
  const schools = await store.projects.create({ name: 'Schools', note: 'Due Friday' });
  const empty = await store.projects.create({ name: 'Next week' });
  await store.projects.move('filed', schools.id);
  await store.projects.move('example', EXAMPLES_ID);
  await store.projects.update(schools.id, { archived: true });
  const backup = await backups.take();

  const target = join(await temp(), 'restored');
  await restoreSnapshot(backup.path, target, { knownSchema: MIGRATIONS.length });
  const restored = await createFileStore(target, { now: () => NOW });
  try {
    const filing = (await restored.list()).map(({ id, projectId }) => [id, projectId ?? null]);
    expect([await restored.projects.list(), filing.sort()]).toEqual([
      [empty, { ...schools, archived: true }],
      [
        ['example', EXAMPLES_ID],
        ['filed', schools.id],
        ['loose', null],
      ],
    ]);
  } finally {
    await restored.close();
  }
});
