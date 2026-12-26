/** Owns folder locks and checks whether command callers can verify their host. */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as nodeFs from 'node:fs/promises';
import { join } from 'node:path';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { hasCode } from './io';
import {
  type FolderLockFs,
  type LockObservation,
  observeLock,
  sameObservation,
  startHeartbeat,
  watchLock,
} from './lock-watch';

export type { FolderLockFs } from './lock-watch';

const HEARTBEAT_MS = 5_000;
const ABANDONED_MS = 20_000;
/** A reclaim takes a few filesystem calls, so a guard this old belongs to a dead process. */
const GUARD_ABANDONED_MS = 2_000;
/** How long an unreadable lock may still be one that its owner is writing. */
const PARTIAL_WRITE_MS = 2_000;

/** An exclusively owned chart folder. */
export interface FolderLock {
  /** Whether the lock file still names this owner. Synchronous so a forced exit can ask.
   * @throws Filesystem errors other than a missing file.
   */
  isOwned(): boolean;
  /** Releases this owner's lock.
   * @throws Filesystem errors when releasing the lock fails.
   */
  release(): Promise<void>;
}

type LockOptions = {
  pid: number;
  hostname: string;
  isRunning: (pid: number) => boolean;
  fs?: FolderLockFs;
  now?: () => number;
  refuseForeignHost?: true;
  /** Written in the lock, so a command that stops servers leaves a backup alone. */
  purpose?: 'backup';
  /** Called once when another process has replaced this owner's lock. */
  onLost?: () => void;
  /** Called with the first failure of each run of failed refreshes. They are retried regardless. */
  onRefreshFailed?: (error: unknown) => void;
  /** Called with the window's length before each wait for another owner's refresh. */
  onWait?: (windowMs: number) => void;
  /** How often the owner refreshes the lock. Five seconds unless set. */
  heartbeatMs?: number;
  /** How long another host's lock must stay unchanged to be claimed. Twenty seconds unless set. */
  abandonedMs?: number;
};

/** Refuses a lock held by another running server. */
export class FolderLockedError extends Error {
  override name = 'FolderLockedError';
  /** @param host - Set only when the holder runs on another host, where its pid means nothing. */
  constructor(
    readonly pid: number,
    readonly host?: string,
  ) {
    super(
      host === undefined
        ? `Another OpenStudio is using this folder (process ${pid}). Stop it first.`
        : `Another OpenStudio on ${host} is using this folder. Stop it first. Only one server can use a data folder.`,
    );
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
  const host = foreignHost(value, hostname);
  if (host !== undefined) throw new ForeignFolderLockError(folder, host);
}

/** The lock's hostname when it names a host other than ours. */
function foreignHost(value: unknown, hostname: string): string | undefined {
  if (!isPlainObject(value) || typeof value.hostname !== 'string') return undefined;
  return value.hostname === hostname ? undefined : value.hostname;
}

/**
 * Claims a folder lock and keeps it refreshed until it is released.
 * A lock whose owner can't be checked by pid is watched first, so this can take `abandonedMs`.
 * Two servers can overlap for up to one heartbeat when an owner that was paused past the window
 * wakes just as its lock is reclaimed; `onLost` is how that owner learns to stop.
 *
 * @throws {FolderLockedError} When another server holds the lock.
 * @throws {ForeignFolderLockError} When a command refuses a different host.
 * @throws Filesystem errors when claiming or reading the lock fails.
 */
export async function takeFolderLock(folder: string, options: LockOptions): Promise<FolderLock> {
  const fs = options.fs ?? nodeFs;
  const now = options.now ?? Date.now;
  await fs.mkdir(join(folder, '.openstudio'), { recursive: true });
  const path = join(folder, '.openstudio/lock');
  // The id keeps two owners with the same hostname and pid from writing the same text.
  const text = JSON.stringify({
    pid: options.pid,
    hostname: options.hostname,
    id: randomUUID(),
    purpose: options.purpose,
  });
  while (!(await claimLock(path, text, fs))) {
    const existing = await readLock(path, fs, now);
    if (!existing) continue;
    if (options.refuseForeignHost) refuseForeignLock(folder, existing.value, options.hostname);
    if (existing.young || liveLock(existing.value, options))
      throw lockedError(existing.text, options.hostname);
    if (
      ownerUnknown(existing.value, options) &&
      !(await isAbandoned(folder, path, existing, options))
    )
      continue;
    await reclaimLock(path, existing, fs);
  }
  const heartbeat = startHeartbeat(
    { path, text },
    {
      heartbeatMs: options.heartbeatMs ?? HEARTBEAT_MS,
      now,
      fs,
      onLost: options.onLost,
      onRefreshFailed: options.onRefreshFailed,
    },
  );
  return {
    isOwned() {
      try {
        return readFileSync(path, 'utf8') === text;
      } catch (error) {
        if (hasCode(error, 'ENOENT')) return false;
        throw error;
      }
    },
    async release() {
      await heartbeat.stop();
      await removeOwnLock(path, text, fs);
    },
  };
}

/** Whether only watching can tell if the owner is alive: another host, or our own pid. */
function ownerUnknown(value: unknown, options: LockOptions): boolean {
  if (foreignHost(value, options.hostname) !== undefined) return true;
  return isPlainObject(value) && value.hostname === options.hostname && value.pid === options.pid;
}

/**
 * Watches a lock for the abandoned window. False means it was removed and is free to claim.
 * @throws {FolderLockedError} When the lock was refreshed or replaced.
 * @throws {ForeignFolderLockError} When a command finds another host replaced the lock.
 * @throws Filesystem errors when reading the lock fails.
 */
async function isAbandoned(
  folder: string,
  path: string,
  existing: LockObservation,
  options: LockOptions,
): Promise<boolean> {
  const windowMs = options.abandonedMs ?? ABANDONED_MS;
  options.onWait?.(windowMs);
  const outcome = await watchLock(path, existing, windowMs, options.fs ?? nodeFs);
  if (outcome.state !== 'changed') return outcome.state === 'unchanged';
  if (options.refuseForeignHost)
    refuseForeignLock(folder, parseLock(outcome.latest.text), options.hostname);
  throw lockedError(outcome.latest.text, options.hostname);
}

/** Names the lock's holder, by host when it runs on another one. */
function lockedError(text: string, hostname: string): FolderLockedError {
  const value = parseLock(text);
  return new FolderLockedError(lockPid(value, text), foreignHost(value, hostname));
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

/** Removes a lock or guard only while it still holds the text its owner wrote. */
async function removeOwnLock(path: string, text: string, fs: FolderLockFs): Promise<void> {
  if ((await observeLock(path, fs))?.text === text) await removeLock(path, fs);
}

/** The lock's JSON value, or null for text that isn't complete JSON. */
function parseLock(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
}

async function readLock(
  path: string,
  fs: FolderLockFs,
  now: () => number,
): Promise<(LockObservation & { value: unknown; young: boolean }) | null> {
  const seen = await observeLock(path, fs);
  if (!seen) return null;
  const value = parseLock(seen.text);
  return { ...seen, value, young: value === null && now() - seen.mtimeMs < PARTIAL_WRITE_MS };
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

/**
 * Publishes complete contents exclusively, with wx fallback on filesystems without hard links.
 * @returns False when the path is already taken.
 */
async function claimLock(path: string, text: string, fs: FolderLockFs): Promise<boolean> {
  const temporary = `${path}-${randomUUID()}`;
  try {
    await fs.writeFile(temporary, text, { flag: 'wx' });
    await publish(temporary, path, text, fs);
    return true;
  } catch (error) {
    if (!hasCode(error, 'EEXIST')) throw error;
    return false;
  } finally {
    await removeLock(temporary, fs);
  }
}

/**
 * Removes a stale lock only while holding the reclaim guard, and only if nobody replaced or
 * refreshed it since it was seen. A starter that read the stale lock earlier can be arbitrarily
 * late, so removing the path without the guard could displace an owner that claimed it meanwhile.
 */
async function reclaimLock(path: string, stale: LockObservation, fs: FolderLockFs): Promise<void> {
  const guard = `${path}.reclaim`;
  const guardText = JSON.stringify({ reclaimer: randomUUID() });
  while (!(await claimLock(guard, guardText, fs))) await waitForGuard(guard, fs);
  try {
    const current = await observeLock(path, fs);
    if (current && sameObservation(stale, current)) await removeLock(path, fs);
  } finally {
    // A reclaimer that stalled may have had its guard cleared and taken by another one.
    await removeOwnLock(guard, guardText, fs);
  }
}

/** Waits for another reclaimer to finish, clearing a guard left by a process that died holding it. */
async function waitForGuard(guard: string, fs: FolderLockFs): Promise<void> {
  const held = await observeLock(guard, fs);
  if (!held) return;
  const outcome = await watchLock(guard, held, GUARD_ABANDONED_MS, fs);
  if (outcome.state === 'unchanged') await removeLock(guard, fs);
}
