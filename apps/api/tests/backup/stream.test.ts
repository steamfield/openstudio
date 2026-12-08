/** Verifies snapshots and restores stream payloads while preserving bytes and file modes. */
import { afterEach, expect, test } from 'bun:test';
import { createWriteStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BackupFailedError, type BackupFs, createBackups, restoreSnapshot } from '../../src/backup';
import type { BackupManifest } from '../../src/backup-format';

const folders: string[] = [];
afterEach(async () => {
  for (const folder of folders.splice(0)) await fs.rm(folder, { recursive: true, force: true });
});

/** Creates a temporary folder with a multi-chunk payload.
 * @throws Filesystem errors when creating the source fails.
 */
async function fixture() {
  const folder = await fs.mkdtemp(join(tmpdir(), 'openstudio-stream-'));
  folders.push(folder);
  const bytes = Buffer.alloc(256 * 1024, 'a');
  await fs.mkdir(join(folder, 'charts'));
  await fs.writeFile(join(folder, 'charts/one.studio.json'), bytes);
  await fs.chmod(join(folder, 'charts/one.studio.json'), 0o640);
  return {
    folder,
    bytes,
    directory: join(folder, 'backups'),
    db: null,
    store: null,
    now: () => 0,
    version: 'test',
  };
}

test('backup and restore copy every byte and mode without whole-file reads or payload writes', async () => {
  const { bytes, ...options } = await fixture();
  const streaming: BackupFs = {
    ...fs,
    readFile: async () => {
      throw new Error('The payload must be streamed.');
    },
    writeFile: async (path, data, settings) => {
      if (!String(path).endsWith('/backup.json')) throw new Error('The payload must be streamed.');
      await fs.writeFile(path, data, settings);
    },
  };
  const backup = await createBackups({ ...options, fs: streaming }).take();
  const manifest: BackupManifest = {
    format: 1,
    app: 'test',
    schema: null,
    createdAt: 0,
    charts: 1,
    deleted: 0,
    files: 1,
    bytes: bytes.length,
  };
  expect(backup).toEqual({
    ...manifest,
    name: '1970-01-01T00-00-00Z',
    path: join(options.directory, '1970-01-01T00-00-00Z'),
  });
  const restored = join(options.folder, 'restored');
  expect(await restoreSnapshot(backup.path, restored, { knownSchema: 0, fs: streaming })).toEqual(
    manifest,
  );
  for (const folder of [backup.path, restored]) {
    const path = join(folder, 'charts/one.studio.json');
    expect({ bytes: await fs.readFile(path), mode: (await fs.lstat(path)).mode & 0o777 }).toEqual({
      bytes,
      mode: 0o640,
    });
  }
});

test('a destination stream failure retains its cause and removes the partial snapshot', async () => {
  const { bytes: _bytes, ...options } = await fixture();
  const cause = Object.assign(new Error('private destination'), { code: 'EACCES' });
  const backup = createBackups({
    ...options,
    fs: {
      ...fs,
      createWriteStream: (...args) => {
        const stream = createWriteStream(...args);
        stream.destroy(cause);
        return stream;
      },
    },
  });
  const error = await backup.take().catch((error: unknown) => error);
  expect(error).toEqual(new BackupFailedError(options.directory, { cause }));
  expect(error).toHaveProperty('cause', cause);
  expect(await fs.readdir(options.directory)).toEqual([]);
});
