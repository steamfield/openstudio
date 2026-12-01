import { afterEach, expect, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type FolderLock,
  FolderLockedError,
  takeFolderLock,
} from '../../src/file-store/folder-lock';

const folders: string[] = [];
const locks: FolderLock[] = [];
afterEach(async () => {
  for (const lock of locks.splice(0)) await lock.release();
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});
async function temp() {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-lock-'));
  folders.push(folder);
  await mkdir(join(folder, '.openstudio'));
  return folder;
}
const options = { pid: 42, hostname: 'this-machine', isRunning: (pid: number) => pid !== 99 };
for (const [name, text] of [
  ['dead pid', JSON.stringify({ pid: 99, hostname: 'this-machine' })],
  ['another hostname', JSON.stringify({ pid: 101, hostname: 'other-machine' })],
  ['our own pid', JSON.stringify({ pid: 42, hostname: 'this-machine' })],
  ['corrupt lock', '{'],
  ['invalid pid', JSON.stringify({ pid: '101', hostname: 'this-machine' })],
]) {
  test(`takes over a ${name} and releases its exclusive lock`, async () => {
    const folder = await temp();
    const path = join(folder, '.openstudio/lock');
    await writeFile(path, text);
    if (name === 'corrupt lock') await fs.utimes(path, new Date(0), new Date(0));
    const lock = await takeFolderLock(folder, options);
    locks.push(lock);
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({ pid: 42, hostname: 'this-machine' });
    await lock.release();
    await lock.release();
    expect(await readdir(join(folder, '.openstudio'))).toEqual([]);
  });
}

test('a live lock refuses with its pid and keeps the original lock bytes', async () => {
  const folder = await temp();
  const text = JSON.stringify({ pid: 101, hostname: 'this-machine' });
  await writeFile(join(folder, '.openstudio/lock'), text);
  await expect(takeFolderLock(folder, options)).rejects.toEqual(new FolderLockedError(101));
  expect(await readFile(join(folder, '.openstudio/lock'), 'utf8')).toBe(text);
});

test('release leaves a replacement owner’s lock untouched', async () => {
  const folder = await temp();
  const lock = await takeFolderLock(folder, options);
  locks.push(lock);
  const text = JSON.stringify({ pid: 101, hostname: 'this-machine' });
  await writeFile(join(folder, '.openstudio/lock'), text);
  await lock.release();
  expect(await readFile(join(folder, '.openstudio/lock'), 'utf8')).toBe(text);
});

test('simultaneous starters publish one complete exclusive lock', async () => {
  const folder = await temp();
  const results = await Promise.allSettled(
    Array.from({ length: 8 }, (_, index) =>
      takeFolderLock(folder, { ...options, pid: 200 + index }),
    ),
  );
  const winners = results.flatMap((result, index) =>
    result.status === 'fulfilled' ? [{ lock: result.value, pid: 200 + index }] : [],
  );
  locks.push(...winners.map(({ lock }) => lock));
  expect(winners.map(({ pid }) => pid)).toEqual([expect.any(Number)]);
  const owner = winners[0];
  if (!owner) throw new Error('No starter acquired the lock');
  expect(
    results.map((result, index) =>
      result.status === 'fulfilled' ? { pid: 200 + index } : result.reason,
    ),
  ).toEqual(
    Array.from({ length: 8 }, (_, index) =>
      200 + index === owner.pid ? { pid: owner.pid } : new FolderLockedError(owner.pid),
    ),
  );
  expect(JSON.parse(await readFile(join(folder, '.openstudio/lock'), 'utf8'))).toEqual({
    pid: owner.pid,
    hostname: options.hostname,
  });
  expect(await readdir(join(folder, '.openstudio'))).toEqual(['lock']);
});

test('eight starters taking over a dead-pid lock leave exactly one owner', async () => {
  const folder = await temp();
  await writeFile(
    join(folder, '.openstudio/lock'),
    JSON.stringify({ pid: 99, hostname: options.hostname }),
  );
  const path = join(folder, '.openstudio/lock');
  const claimed = Promise.withResolvers<void>();
  let unlinks = 0;
  const seam = {
    ...fs,
    async link(from: Parameters<typeof fs.link>[0], to: Parameters<typeof fs.link>[1]) {
      await fs.link(from, to);
      if (String(to) === path) claimed.resolve();
    },
    async unlink(target: Parameters<typeof fs.unlink>[0]) {
      // A late stale reclaimer must not unlink the newly published owner's lock.
      if (String(target) === path && ++unlinks > 1) await claimed.promise;
      await fs.unlink(target);
    },
  };
  const results = await Promise.allSettled(
    Array.from({ length: 8 }, (_, index) =>
      takeFolderLock(folder, { ...options, pid: 200 + index, fs: seam }),
    ),
  );
  const winners = results.flatMap((result, index) =>
    result.status === 'fulfilled' ? [{ lock: result.value, pid: 200 + index }] : [],
  );
  locks.push(...winners.map(({ lock }) => lock));
  expect(winners.map(({ pid }) => pid)).toEqual([expect.any(Number)]);
  const owner = winners[0];
  if (!owner) throw new Error('No starter acquired the lock');
  expect(
    results.map((result, index) =>
      result.status === 'fulfilled' ? { pid: 200 + index } : result.reason,
    ),
  ).toEqual(
    Array.from({ length: 8 }, (_, index) =>
      200 + index === owner.pid ? { pid: owner.pid } : new FolderLockedError(owner.pid),
    ),
  );
  expect(JSON.parse(await readFile(join(folder, '.openstudio/lock'), 'utf8'))).toEqual({
    pid: owner.pid,
    hostname: options.hostname,
  });
  expect(await readdir(join(folder, '.openstudio'))).toEqual(['lock']);
});

for (const code of ['EPERM', 'ENOTSUP', 'EXDEV']) {
  test(`exclusive lock falls back to wx when hard links fail with ${code}`, async () => {
    const folder = await temp();
    const seam = {
      ...fs,
      async link() {
        throw Object.assign(new Error('Hard links unavailable'), { code });
      },
    };
    const lock = await takeFolderLock(folder, { ...options, fs: seam });
    locks.push(lock);
    expect(JSON.parse(await readFile(join(folder, '.openstudio/lock'), 'utf8'))).toEqual({
      pid: options.pid,
      hostname: options.hostname,
    });
    await expect(takeFolderLock(folder, { ...options, pid: 101, fs: seam })).rejects.toEqual(
      new FolderLockedError(options.pid),
    );
    await lock.release();
    expect(await readdir(join(folder, '.openstudio'))).toEqual([]);
  });
}

for (const text of ['', '{"pid":101']) {
  test(`a young partial lock ${JSON.stringify(text)} is kept live until two seconds old`, async () => {
    const folder = await temp();
    const path = join(folder, '.openstudio/lock');
    await writeFile(path, text);
    const stat = await fs.lstat(path);
    const pid = text === '' ? 0 : 101;
    await expect(
      takeFolderLock(folder, { ...options, now: () => stat.mtimeMs + 1999 }),
    ).rejects.toEqual(new FolderLockedError(pid));
    expect(await readFile(path, 'utf8')).toBe(text);
    const lock = await takeFolderLock(folder, { ...options, now: () => stat.mtimeMs + 2000 });
    locks.push(lock);
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({
      pid: options.pid,
      hostname: options.hostname,
    });
  });
}

test('a reclaim that moved a newer owner restores its bytes and refuses instead of stealing the lock', async () => {
  const folder = await temp();
  const path = join(folder, '.openstudio/lock');
  const original = JSON.stringify({ pid: 99, hostname: options.hostname });
  const owner = JSON.stringify({ pid: 101, hostname: options.hostname });
  await writeFile(path, original);
  const seam = {
    ...fs,
    async rename(from: Parameters<typeof fs.rename>[0], to: Parameters<typeof fs.rename>[1]) {
      await writeFile(path, owner);
      await fs.rename(from, to);
    },
  };
  await expect(takeFolderLock(folder, { ...options, fs: seam })).rejects.toEqual(
    new FolderLockedError(101),
  );
  expect(await readFile(path, 'utf8')).toBe(owner);
  expect(await readdir(join(folder, '.openstudio'))).toEqual(['lock']);
});
