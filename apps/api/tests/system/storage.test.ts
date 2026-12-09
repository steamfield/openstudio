/** Checks filesystem accounting against real temporary paths. */
import { afterEach, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, parse } from 'node:path';
import { folderBytes } from '../../src/system';
import { stats } from '../file-store/fs-seam';

const folders: string[] = [];
afterEach(async () => {
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});

/** Creates a directory owned by this test's finalizer.
 * @throws Filesystem errors when the temporary folder cannot be created.
 */
async function temp() {
  const folder = await mkdtemp(join(tmpdir(), 'system-storage-'));
  folders.push(folder);
  return folder;
}

test('folder bytes exclude backups and symlinks and include hidden logs', async () => {
  const folder = await temp();
  await mkdir(join(folder, 'backups/nested'), { recursive: true });
  await mkdir(join(folder, '.openstudio/logs'), { recursive: true });
  await mkdir(join(folder, 'backups-other'));
  await writeFile(join(folder, 'chart'), '12345');
  await writeFile(join(folder, '.openstudio/logs/server.log'), '1234567');
  await writeFile(join(folder, 'backups/nested/snapshot'), '123456789');
  await writeFile(join(folder, 'backups-other/keep'), '123');
  await symlink(join(folder, 'chart'), join(folder, 'linked-file'));
  await symlink(join(folder, '.openstudio'), join(folder, 'linked-folder'));
  await symlink(join(folder, 'missing'), join(folder, 'dangling'));
  expect(await folderBytes(folder, [join(folder, 'backups')])).toBe(15);
  expect(await folderBytes(folder, [folder])).toBe(0);
  expect(await folderBytes(folder, [parse(folder).root])).toBe(0);
});

test('a folder that vanishes while its walk is pending rejects instead of reporting partial bytes', async () => {
  const folder = await temp();
  await writeFile(join(folder, 'data'), 'abc');
  const counting = folderBytes(folder, []);
  rmSync(folder, { recursive: true });
  await expect(counting).rejects.toThrow(/ENOENT/);
});

test('a child removed before inspection contributes zero bytes', async () => {
  const folder = await temp();
  await writeFile(join(folder, 'keep'), '12345');
  await writeFile(join(folder, 'gone'), '123456789');
  await mkdir(join(folder, 'nested'));
  await writeFile(join(folder, 'nested/keep'), '123');
  expect(
    await folderBytes(folder, [], {
      ...fs,
      lstat: stats(async (path) => {
        if (path === join(folder, 'gone')) await rm(path);
      }),
    }),
  ).toBe(8);
});

test('a child permission failure still rejects with its original error', async () => {
  const folder = await temp();
  await writeFile(join(folder, 'denied'), '123');
  const denied = Object.assign(new Error('Permission denied while inspecting child.'), {
    code: 'EACCES',
  });
  await expect(
    folderBytes(folder, [], {
      ...fs,
      lstat: stats(async (path) => {
        if (path === join(folder, 'denied')) throw denied;
      }),
    }),
  ).rejects.toEqual(denied);
});

test.each([
  'removed',
  'replaced',
] as const)('a child directory %s before reading contributes zero bytes', async (change) => {
  const folder = await temp();
  await writeFile(join(folder, 'keep'), '12345');
  const child = join(folder, 'changing');
  await mkdir(child);
  await writeFile(join(child, 'old'), '123456789');
  expect(
    await folderBytes(folder, [], {
      ...fs,
      lstat: stats(
        async () => {},
        async (path) => {
          if (path !== child) return;
          await rm(child, { recursive: true });
          if (change === 'replaced') await writeFile(child, '123');
        },
      ),
    }),
  ).toBe(5);
});

test('a root removed during child inspection still rejects', async () => {
  const folder = await temp();
  await writeFile(join(folder, 'child'), '123');
  await expect(
    folderBytes(folder, [], {
      ...fs,
      lstat: stats(async (path) => {
        if (path === join(folder, 'child')) await rm(folder, { recursive: true });
      }),
    }),
  ).rejects.toThrow(/ENOENT/);
});
