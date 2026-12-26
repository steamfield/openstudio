/** Checks who owns a folder when a process id can't settle it: other hosts and shared hostnames. */
import { afterEach, expect, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import {
  type FolderLock,
  FolderLockedError,
  type FolderLockFs,
  ForeignFolderLockError,
  takeFolderLock,
} from '../../src/file-store/folder-lock';
import { tempFolder } from '../helpers/temp-folder';
import { until } from '../helpers/until';

const locks: FolderLock[] = [];
afterEach(async () => {
  for (const lock of locks.splice(0)) await lock.release();
});

/** Owners refresh this often. A claimer takes at least 100 looks, so it can't miss them all. */
const heartbeatMs = 5;
/** A window short enough to wait out when nobody refreshes the lock. */
const abandonedMs = 50;
const HOUR_MS = 3_600_000;
const hostA = { pid: 1, hostname: 'container-a', isRunning: () => false };
const hostB = { pid: 1, hostname: 'container-b', isRunning: () => false };
const HELD_BY_A =
  'Another OpenStudio on container-a is using this folder. Stop it first. Only one server can use a data folder.';

type Options = Parameters<typeof takeFolderLock>[1];

/** Takes a lock that is released after the test. */
async function take(folder: string, options: Options): Promise<FolderLock> {
  const lock = await takeFolderLock(folder, options);
  locks.push(lock);
  return lock;
}

/** Creates a folder, optionally with a lock its owner no longer refreshes. */
async function lockFolder(left?: object) {
  const folder = tempFolder('openstudio-lock-hosts-');
  const state = join(folder, '.openstudio');
  const path = join(state, 'lock');
  await fs.mkdir(state);
  if (left) await fs.writeFile(path, JSON.stringify(left));
  return {
    folder,
    path,
    state,
    text: () => fs.readFile(path, 'utf8'),
    mtime: async () => (await fs.lstat(path)).mtimeMs,
  };
}

/** Waits until an unrelated owner has refreshed its own lock several times. */
async function severalHeartbeats(): Promise<void> {
  let beats = 0;
  const { folder } = await lockFolder();
  await take(folder, {
    ...hostB,
    heartbeatMs,
    fs: {
      ...fs,
      async utimes(...args) {
        await fs.utimes(...args);
        beats++;
      },
    },
  });
  await until('an unrelated owner to refresh ten times', () => beats >= 10);
}

for (const [name, clock] of [
  ['the same clock', () => Date.now()],
  ['a clock an hour behind', () => Date.now() - HOUR_MS],
] as const) {
  test(`a lock another host refreshes with ${name} is refused by host and left alone`, async () => {
    const { folder, state, text } = await lockFolder();
    await take(folder, { ...hostA, heartbeatMs, now: clock });
    const owned = await text();
    const refusal = await takeFolderLock(folder, { ...hostB, abandonedMs: 1000 }).catch(
      (error: unknown) => error,
    );
    expect(refusal).toBeInstanceOf(FolderLockedError);
    expect(refusal).toMatchObject({ message: HELD_BY_A, pid: 1, host: 'container-a' });
    expect(await text()).toBe(owned);
    expect(await fs.readdir(state)).toEqual(['lock']);
  });
}

for (const [name, offset] of [
  ['old', -HOUR_MS],
  ['in the future', HOUR_MS],
] as const) {
  test(`a lock whose file time is ${name} is claimed only after the whole window`, async () => {
    const { folder, path, state, text } = await lockFolder({ ...hostA, id: 'left-behind' });
    const time = new Date(Date.now() + offset);
    await fs.utimes(path, time, time);
    const started = performance.now();
    await take(folder, { ...hostB, abandonedMs: 200 });
    // Timers may round down a little; claiming on the file's age would take a few milliseconds.
    expect(performance.now() - started).toBeGreaterThan(100);
    expect(JSON.parse(await text())).toEqual({
      pid: 1,
      hostname: 'container-b',
      id: expect.any(String),
    });
    expect(await fs.readdir(state)).toEqual(['lock']);
  });
}

test('a clean release lets a waiting host start without the rest of its window', async () => {
  const { folder, path, text } = await lockFolder();
  const owner = await take(folder, hostA);
  const watching = Promise.withResolvers<void>();
  let looks = 0;
  // The default 20 second window outlasts this test's time limit.
  const claim = take(folder, {
    ...hostB,
    fs: {
      ...fs,
      async lstat(...args: Parameters<typeof fs.lstat>) {
        if (args[0] === path && ++looks === 2) watching.resolve();
        return fs.lstat(...args);
      },
    } as FolderLockFs,
  });
  await watching.promise;
  await owner.release();
  await claim;
  expect(JSON.parse(await text())).toMatchObject({ hostname: 'container-b' });
});

test('two hosts that both find one lock abandoned leave one owner', async () => {
  const { folder, state, text } = await lockFolder({ pid: 1, hostname: 'container-c', id: 'dead' });
  const bothReclaiming = Promise.withResolvers<void>();
  const reclaimers = new Set<string>();
  /** Holds each host at the reclaim guard until both have judged the lock abandoned. */
  const meetAtGuard = (host: string): FolderLockFs => ({
    ...fs,
    async link(from, to) {
      if (String(to).endsWith('.reclaim')) {
        reclaimers.add(host);
        if (reclaimers.size === 2) bothReclaiming.resolve();
        await bothReclaiming.promise;
      }
      await fs.link(from, to);
    },
  });
  const results = await Promise.allSettled(
    [hostA, hostB].map((host) =>
      take(folder, { ...host, heartbeatMs, abandonedMs, fs: meetAtGuard(host.hostname) }),
    ),
  );
  const owner = JSON.parse(await text()).hostname;
  expect(['container-a', 'container-b']).toContain(owner);
  expect(
    results.map((result) => (result.status === 'fulfilled' ? 'owner' : result.reason.message)),
  ).toEqual(
    [hostA, hostB].map(({ hostname }) =>
      hostname === owner ? 'owner' : HELD_BY_A.replace('container-a', owner),
    ),
  );
  expect(await fs.readdir(state)).toEqual(['lock']);
});

test('an owner that refreshes after the last look keeps its lock', async () => {
  const { folder, path, state, text } = await lockFolder({ ...hostA, id: 'slow' });
  const original = await text();
  let awake = false;
  let time = Date.now();
  const seam = {
    ...fs,
    async link(...args: Parameters<typeof fs.link>) {
      await fs.link(...args);
      // The owner wakes once the claimer has given up on it and holds the reclaim guard.
      if (String(args[1]).endsWith('.reclaim')) awake = true;
    },
    async lstat(...args: Parameters<typeof fs.lstat>) {
      if (awake && args[0] === path) {
        time += 1000;
        await fs.utimes(path, new Date(time), new Date(time));
      }
      return fs.lstat(...args);
    },
  } as FolderLockFs;
  await expect(take(folder, { ...hostB, abandonedMs, fs: seam })).rejects.toThrow(HELD_BY_A);
  expect(awake).toBe(true);
  expect(await text()).toBe(original);
  expect(await fs.readdir(state)).toEqual(['lock']);
});

test('a second container with the same hostname and pid is refused while the first refreshes', async () => {
  const { folder, text } = await lockFolder();
  await take(folder, { ...hostA, heartbeatMs });
  const owned = await text();
  await expect(take(folder, { ...hostA, abandonedMs: 1000 })).rejects.toEqual(
    new FolderLockedError(1),
  );
  expect(await text()).toBe(owned);
});

test('a command watching its own hostname and pid refuses another host that takes the lock', async () => {
  const { folder, path } = await lockFolder({ ...hostA, id: 'dead' });
  let looks = 0;
  const seam = {
    ...fs,
    readFile: (async (...args: Parameters<typeof fs.readFile>) => {
      if (args[0] === path && ++looks === 3)
        await fs.writeFile(path, JSON.stringify({ ...hostB, id: 'new' }));
      return fs.readFile(...args);
    }) as typeof fs.readFile,
  };
  await expect(take(folder, { ...hostA, refuseForeignHost: true, fs: seam })).rejects.toEqual(
    new ForeignFolderLockError(folder, 'container-b'),
  );
});

test('an owner whose lock was replaced is told once and leaves the new lock alone', async () => {
  const { folder, path, text } = await lockFolder();
  let lost = 0;
  const lock = await take(folder, { ...hostA, heartbeatMs, onLost: () => lost++ });
  const replacement = JSON.stringify({ pid: 1, hostname: 'container-b', id: 'new' });
  await fs.writeFile(path, replacement);
  await until('the owner to notice', () => lost > 0);
  const untouched = (await fs.lstat(path)).mtimeMs;
  await severalHeartbeats();
  await lock.release();
  expect({ lost, text: await text(), mtime: (await fs.lstat(path)).mtimeMs }).toEqual({
    lost: 1,
    text: replacement,
    mtime: untouched,
  });
});

test('an owner whose lock was removed is told once and does not recreate it', async () => {
  const { folder, path, state } = await lockFolder();
  let lost = 0;
  await take(folder, { ...hostA, heartbeatMs, onLost: () => lost++ });
  await fs.unlink(path);
  await until('the owner to notice', () => lost > 0);
  await severalHeartbeats();
  expect(lost).toBe(1);
  expect(await fs.readdir(state)).toEqual([]);
});

test('an owner keeps its lock when the data folder is moved away and back', async () => {
  const { folder, mtime } = await lockFolder();
  let lost = 0;
  await take(folder, { ...hostA, heartbeatMs, onLost: () => lost++ });
  await fs.rename(folder, `${folder}-moved`);
  try {
    await severalHeartbeats();
  } finally {
    await fs.rename(`${folder}-moved`, folder);
  }
  const returned = await mtime();
  await until('the refresh to resume', async () => (await mtime()) !== returned);
  expect(lost).toBe(0);
});

test('a failed refresh is reported once and tried again at the next heartbeat', async () => {
  const { folder, mtime } = await lockFolder();
  let failures = 0;
  const reported: unknown[] = [];
  const stalled = Object.assign(new Error('Volume stalled'), { code: 'EIO' });
  let lost = 0;
  await take(folder, {
    ...hostA,
    heartbeatMs,
    onLost: () => lost++,
    onRefreshFailed: (error) => reported.push(error),
    fs: {
      ...fs,
      async utimes(...args) {
        if (failures++ < 3) throw stalled;
        await fs.utimes(...args);
      },
    },
  });
  const claimed = await mtime();
  await until('a refresh after three failures', async () => (await mtime()) !== claimed);
  expect(reported).toEqual([stalled]);
  expect(lost).toBe(0);
});

test('release waits for a refresh under way, then ends the heartbeat without reporting a loss', async () => {
  const { folder, path, state } = await lockFolder();
  const events: string[] = [];
  const refreshing = Promise.withResolvers<void>();
  const finishRefresh = Promise.withResolvers<void>();
  const lock = await take(folder, {
    ...hostA,
    heartbeatMs,
    onLost: () => events.push('lost'),
    fs: {
      ...fs,
      async utimes(...args) {
        refreshing.resolve();
        await finishRefresh.promise;
        await fs.utimes(...args);
        events.push('refreshed');
      },
      async unlink(target) {
        await fs.unlink(target);
        if (target === path) events.push('removed');
      },
    },
  });
  await refreshing.promise;
  const released = lock.release();
  await severalHeartbeats();
  expect(events).toEqual([]);
  finishRefresh.resolve();
  await released;
  await severalHeartbeats();
  expect(events).toEqual(['refreshed', 'removed']);
  expect(await fs.readdir(state)).toEqual([]);
});

test('a reclaim guard with an old file time is respected while its holder works', async () => {
  const dead = { pid: 99, hostname: 'container-a', id: 'dead' };
  const { folder, path, state, text } = await lockFolder(dead);
  const guard = `${path}.reclaim`;
  const winner = JSON.stringify({ pid: 101, hostname: 'container-a', id: 'winner' });
  await fs.writeFile(guard, 'another host with a slow clock');
  await fs.utimes(guard, new Date(0), new Date(0));
  let looks = 0;
  const seam = {
    ...fs,
    readFile: (async (...args: Parameters<typeof fs.readFile>) => {
      // The other reclaimer finishes while this one is waiting for it.
      if (args[0] === guard && ++looks === 3) {
        await fs.writeFile(path, winner);
        await fs.unlink(guard);
      }
      return fs.readFile(...args);
    }) as typeof fs.readFile,
  };
  await expect(
    take(folder, { ...hostA, isRunning: (pid) => pid === 101, fs: seam }),
  ).rejects.toEqual(new FolderLockedError(101));
  expect(await text()).toBe(winner);
  expect(await fs.readdir(state)).toEqual(['lock']);
});

test('a reclaimer whose guard was taken over leaves the new guard in place', async () => {
  const { folder, path } = await lockFolder({ pid: 99, hostname: 'container-a', id: 'dead' });
  const guard = `${path}.reclaim`;
  await take(folder, {
    ...hostA,
    fs: {
      ...fs,
      async link(from, to) {
        await fs.link(from, to);
        // This reclaimer stalls here long enough for another to clear its guard and take it.
        if (to === guard) {
          await fs.unlink(guard);
          await fs.writeFile(guard, 'another reclaimer');
        }
      },
    },
  });
  expect(await fs.readFile(guard, 'utf8')).toBe('another reclaimer');
});
