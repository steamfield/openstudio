/** Owns folder locks and checks whether command callers can verify their host. */
import { randomUUID } from 'node:crypto';
import * as nodeFs from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { hasCode } from './io';

/** An exclusively owned chart folder. */
export interface FolderLock {
  /** Releases this owner's lock.
   * @throws Filesystem errors when releasing the lock fails.
   */
  release(): Promise<void>;
}

/** Filesystem calls used by the lock protocol. */
export type FolderLockFs = Pick<
  typeof nodeFs,
  'mkdir' | 'readFile' | 'writeFile' | 'rename' | 'unlink' | 'link' | 'lstat'
>;
type LockOptions = {
  pid: number;
  hostname: string;
  isRunning: (pid: number) => boolean;
  fs?: FolderLockFs;
  now?: () => number;
  refuseForeignHost?: true;
  /** Called once when another process has replaced this owner's lock. */
  onLost?: () => void;
  /** How often the owner refreshes the lock. */
  heartbeatMs?: number;
  /** How long a lock must stay unchanged before another host may claim it. */
  abandonedMs?: number;
};

/** Refuses a lock owned by another running process. */
export class FolderLockedError extends Error {
  override name = 'FolderLockedError';
  constructor(readonly pid: number) {
    super(`Another OpenStudio is using this folder (process ${pid}). Stop it first.`);
  }
}

/** Refuses a command that cannot check a lock on another host. */
export class ForeignFolderLockError extends Error {
  override name = 'ForeignFolderLockError';
  constructor(folder: string, host: string) {
    super(
      `The server using ${folder} runs on another host (${host}). Run this command where the server runs. For Docker, run: docker compose exec openstudio bun /app/main.js backup /data`,
    );
  }
}

/** Checks an existing lock's host without creating a folder or claiming its lock.
 * @throws {ForeignFolderLockError} When the lock belongs to another host.
 * @throws Filesystem errors when reading the lock fails.
 */
export async function checkFolderLockHost(folder: string, hostname: string): Promise<void> {
  const lock = await readLock(join(folder, '.openstudio/lock'), nodeFs, Date.now);
  if (lock) refuseForeignLock(folder, lock.value, hostname);
}

/** Refuses locks whose owning process cannot be checked from this host.
 * @throws {ForeignFolderLockError} When the recorded hostname differs.
 */
function refuseForeignLock(folder: string, value: unknown, hostname: string): void {
  if (isPlainObject(value) && typeof value.hostname === 'string' && value.hostname !== hostname)
    throw new ForeignFolderLockError(folder, value.hostname);
}

/** Claims a folder lock, optionally refusing hosts a command cannot check.
 * @throws {FolderLockedError} When another local process holds the lock.
 * @throws {ForeignFolderLockError} When a command refuses a different host.
 * @throws Filesystem errors when claiming or reading the lock fails.
 */
export async function takeFolderLock(folder: string, options: LockOptions): Promise<FolderLock> {
  const fs = options.fs ?? nodeFs;
  const now = options.now ?? Date.now;
  await fs.mkdir(join(folder, '.openstudio'), { recursive: true });
  const path = join(folder, '.openstudio/lock');
  const text = JSON.stringify({ pid: options.pid, hostname: options.hostname });
  for (;;) {
    try {
      await claimLock(path, text, fs);
      break;
    } catch (error) {
      if (!hasCode(error, 'EEXIST')) throw error;
    }
    const existing = await readLock(path, fs, now);
    if (!existing) continue;
    if (options.refuseForeignHost) refuseForeignLock(folder, existing.value, options.hostname);
    if (existing.young || liveLock(existing.value, options))
      throw new FolderLockedError(lockPid(existing.value, existing.text));
    await reclaimLock(path, existing.text, fs, now);
  }
  return {
    async release() {
      try {
        if ((await fs.readFile(path, 'utf8')) === text) await fs.unlink(path);
      } catch (error) {
        if (!hasCode(error, 'ENOENT')) throw error;
      }
    },
  };
}

function lockPid(value: unknown, text: string): number {
  if (isPlainObject(value) && typeof value.pid === 'number') return value.pid;
  return Number(text.match(/"pid"\s*:\s*(\d+)/)?.[1] ?? 0);
}

function liveLock(value: unknown, options: LockOptions): boolean {
  return (
    isPlainObject(value) &&
    typeof value.pid === 'number' &&
    Number.isSafeInteger(value.pid) &&
    value.pid > 0 &&
    value.hostname === options.hostname &&
    value.pid !== options.pid &&
    options.isRunning(value.pid)
  );
}

async function removeLock(path: string, fs: FolderLockFs): Promise<void> {
  try {
    await fs.unlink(path);
  } catch (error) {
    if (!hasCode(error, 'ENOENT')) throw error;
  }
}

async function readLock(
  path: string,
  fs: FolderLockFs,
  now: () => number,
): Promise<{ text: string; value: unknown; young: boolean } | null> {
  try {
    const stat = await fs.lstat(path);
    const text = await fs.readFile(path, 'utf8');
    try {
      return { text, value: JSON.parse(text), young: false };
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      return { text, value: null, young: now() - stat.mtimeMs < 2000 };
    }
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return null;
    throw error;
  }
}

function unsupportedLink(error: unknown): boolean {
  return hasCode(error, 'EPERM') || hasCode(error, 'ENOTSUP') || hasCode(error, 'EXDEV');
}

async function publish(
  source: string,
  path: string,
  text: string,
  fs: FolderLockFs,
): Promise<void> {
  try {
    await fs.link(source, path);
  } catch (error) {
    if (!unsupportedLink(error)) throw error;
    await fs.writeFile(path, text, { flag: 'wx' });
  }
}

/** Publish complete contents exclusively, with wx fallback on filesystems without hard links. */
async function claimLock(path: string, text: string, fs: FolderLockFs): Promise<void> {
  const temporary = `${path}-${randomUUID()}`;
  try {
    await fs.writeFile(temporary, text, { flag: 'wx' });
    await publish(temporary, path, text, fs);
  } finally {
    await removeLock(temporary, fs);
  }
}

/**
 * Removes a stale lock only while holding the reclaim guard, and only if the lock still holds the
 * stale text. A starter that read the stale lock earlier can be arbitrarily late, so moving or
 * removing the path without the guard could displace an owner that claimed it in the meantime.
 */
async function reclaimLock(
  path: string,
  staleText: string,
  fs: FolderLockFs,
  now: () => number,
): Promise<void> {
  const guard = `${path}.reclaim`;
  try {
    await claimLock(guard, staleText, fs);
  } catch (error) {
    if (!hasCode(error, 'EEXIST')) throw error;
    await waitForGuard(guard, fs, now);
    return;
  }
  try {
    let text: string;
    try {
      text = await fs.readFile(path, 'utf8');
    } catch (error) {
      if (hasCode(error, 'ENOENT')) return;
      throw error;
    }
    if (text === staleText) await removeLock(path, fs);
  } finally {
    await removeLock(guard, fs);
  }
}

/** Waits briefly for another reclaimer, clearing a guard left by a process that died holding it. */
async function waitForGuard(guard: string, fs: FolderLockFs, now: () => number): Promise<void> {
  try {
    if (now() - (await fs.lstat(guard)).mtimeMs >= 2000) {
      await removeLock(guard, fs);
      return;
    }
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return;
    throw error;
  }
  await setTimeout(10);
}
