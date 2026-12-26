import { afterEach, expect, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  type FolderLock,
  FolderLockedError,
  takeFolderLock,
} from '../../src/file-store/folder-lock';
import { tempFolder } from '../helpers/temp-folder';

const locks: FolderLock[] = [];
afterEach(async () => {
  for (const lock of locks.splice(0)) await lock.release();
});
async function temp() {
  const folder = tempFolder('openstudio-lock-');
  await mkdir(join(folder, '.openstudio'));
  return folder;
}
/** Every owner's lock carries its own random id. */
const id = expect.stringMatching(/^[0-9a-f-]{36}$/);
const options = { pid: 42, hostname: 'this-machine', isRunning: (pid: number) => pid !== 99 };
// Only the first two have to be watched. The rest keep the default 20 second window, so a row that
// was watched by mistake runs out of time.
for (const [name, text, abandonedMs] of [
  ['another hostname', JSON.stringify({ pid: 101, hostname: 'other-machine' }), 50],
  ['our own pid', JSON.stringify({ pid: 42, hostname: 'this-machine' }), 50],
  ['dead pid', JSON.stringify({ pid: 99, hostname: 'this-machine' })],
  ['missing hostname', JSON.stringify({ pid: 101 })],
  ['hostname that is not text', JSON.stringify({ pid: 101, hostname: 7 })],
  ['corrupt lock', '{'],
  ['invalid pid', JSON.stringify({ pid: '101', hostname: 'this-machine' })],
] as const) {
  test(`takes over a ${name} and releases its exclusive lock`, async () => {
    const folder = await temp();
    const path = join(folder, '.openstudio/lock');
    await writeFile(path, text);
    if (name === 'corrupt lock') await fs.utimes(path, new Date(0), new Date(0));
    const lock = await takeFolderLock(folder, { ...options, abandonedMs });
    locks.push(lock);
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({
      pid: 42,
      hostname: 'this-machine',
      id,
    });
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
    id,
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
  // Force the interleaving that lets a late reclaimer displace a fresh owner: every starter
  // reads the dead owner's lock before anyone moves it, then only the first starter may move
  // or remove the lock path until a new owner has claimed it.
  const staleRead = Promise.withResolvers<void>();
  const claimed = Promise.withResolvers<void>();
  let staleReads = 0;
  let moves = 0;
  const lockPath = (target: unknown) => String(target) === path;
  const afterFirstMove = async () => {
    if (++moves > 1) await claimed.promise;
  };
  const seam = {
    ...fs,
    readFile: (async (...args: Parameters<typeof fs.readFile>) => {
      const text = await fs.readFile(...args);
      if (lockPath(args[0]) && String(text).includes('"pid":99') && ++staleReads === 8)
        staleRead.resolve();
      if (lockPath(args[0])) await staleRead.promise;
      return text;
    }) as typeof fs.readFile,
    async link(from: Parameters<typeof fs.link>[0], to: Parameters<typeof fs.link>[1]) {
      await fs.link(from, to);
      if (lockPath(to)) claimed.resolve();
    },
    async rename(from: Parameters<typeof fs.rename>[0], to: Parameters<typeof fs.rename>[1]) {
      if (lockPath(from)) await afterFirstMove();
      await fs.rename(from, to);
    },
    async unlink(target: Parameters<typeof fs.unlink>[0]) {
      if (lockPath(target)) await afterFirstMove();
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
    id,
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
      id,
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
      id,
    });
  });
}

test('a newer owner that replaces the stale lock after it was read keeps its bytes and refuses the starter', async () => {
  const folder = await temp();
  const path = join(folder, '.openstudio/lock');
  const original = JSON.stringify({ pid: 99, hostname: options.hostname });
  const owner = JSON.stringify({ pid: 101, hostname: options.hostname });
  await writeFile(path, original);
  let replaced = false;
  const seam = {
    ...fs,
    readFile: (async (...args: Parameters<typeof fs.readFile>) => {
      const text = await fs.readFile(...args);
      // Another starter reclaims the dead lock and claims it just after this starter read it.
      if (String(args[0]) === path && !replaced) {
        replaced = true;
        await writeFile(path, owner);
      }
      return text;
    }) as typeof fs.readFile,
  };
  await expect(takeFolderLock(folder, { ...options, fs: seam })).rejects.toEqual(
    new FolderLockedError(101),
  );
  expect(await readFile(path, 'utf8')).toBe(owner);
  expect(await readdir(join(folder, '.openstudio'))).toEqual(['lock']);
});

test('a reclaim guard left by a starter that died is cleared after two seconds', async () => {
  const folder = await temp();
  const path = join(folder, '.openstudio/lock');
  await writeFile(path, JSON.stringify({ pid: 99, hostname: options.hostname }));
  await writeFile(`${path}.reclaim`, JSON.stringify({ pid: 99, hostname: options.hostname }));
  const lock = await takeFolderLock(folder, options);
  locks.push(lock);
  expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({
    pid: options.pid,
    hostname: options.hostname,
    id,
  });
  expect(await readdir(join(folder, '.openstudio'))).toEqual(['lock']);
}, 15_000);
