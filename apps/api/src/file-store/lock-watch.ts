/**
 * Keeps an owned lock file visibly alive, and tells a lock that is still being refreshed from an
 * abandoned one. Everything here compares what was seen on the file at two moments. A file's time
 * is never compared with this host's clock, because hosts sharing a network volume disagree.
 */
import type * as nodeFs from 'node:fs/promises';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { hasCode } from './io';

/** Filesystem calls used by the lock protocol. */
export type FolderLockFs = Pick<
  typeof nodeFs,
  'mkdir' | 'readFile' | 'writeFile' | 'rename' | 'unlink' | 'link' | 'lstat' | 'utimes'
>;

/** What a lock file looked like at one moment. */
export interface LockObservation {
  text: string;
  mtimeMs: number;
}

/** What happened to a watched lock: removed, touched or replaced, or left alone throughout. */
export type WatchOutcome =
  { state: 'gone' } | { state: 'changed'; latest: LockObservation } | { state: 'unchanged' };

/** Looks taken across one window. A lock counts as unchanged only when every look agrees. */
const LOOKS_PER_WINDOW = 100;

/** Reads a lock file's text and modification time, or null when it is missing.
 * @throws Filesystem errors other than a missing file.
 */
export async function observeLock(path: string, fs: FolderLockFs): Promise<LockObservation | null> {
  try {
    // Read first: opening a file makes NFS refetch attributes it may have cached for a minute.
    const text = await fs.readFile(path, 'utf8');
    return { text, mtimeMs: (await fs.lstat(path)).mtimeMs };
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return null;
    throw error;
  }
}

/** Whether two looks saw the same owner with no refresh in between. */
export function sameObservation(before: LockObservation, after: LockObservation): boolean {
  return before.text === after.text && before.mtimeMs === after.mtimeMs;
}

/**
 * Watches a lock for a window, stopping at the first change.
 * The window is counted in looks rather than elapsed time, so a watcher that was itself paused
 * can't mistake its own pause for the owner's silence.
 *
 * @param baseline - The look every later one is compared with.
 * @throws Filesystem errors other than a missing file.
 */
export async function watchLock(
  path: string,
  baseline: LockObservation,
  windowMs: number,
  fs: FolderLockFs,
): Promise<WatchOutcome> {
  for (let look = 0; look < LOOKS_PER_WINDOW; look++) {
    await sleep(windowMs / LOOKS_PER_WINDOW);
    const latest = await observeLock(path, fs);
    if (!latest) return { state: 'gone' };
    if (!sameObservation(baseline, latest)) return { state: 'changed', latest };
  }
  return { state: 'unchanged' };
}

/** An owner's running refresh of its lock. */
export interface LockHeartbeat {
  /** Stops refreshing, and waits for a refresh already under way so it can't land later. */
  stop(): Promise<void>;
}

/**
 * Refreshes an owned lock's modification time until it is stopped or the lock is lost.
 * The timer doesn't keep the process running.
 *
 * @param owned - The lock's path and the exact text this owner wrote.
 * @param options.onLost - Told once when the lock was removed or belongs to another owner.
 * @param options.onRefreshFailed - Told the first failure of each run of failed refreshes.
 */
export function startHeartbeat(
  owned: { path: string; text: string },
  options: {
    heartbeatMs: number;
    now: () => number;
    fs: FolderLockFs;
    onLost?: () => void;
    onRefreshFailed?: (error: unknown) => void;
  },
): LockHeartbeat {
  let stopped = false;
  let failing = false;
  let timer: ReturnType<typeof setTimeout>;
  let currentBeat: Promise<void> = Promise.resolve();

  async function beat(): Promise<void> {
    let stillOwned = true;
    try {
      stillOwned = await refreshLock(owned, options);
      failing = false;
    } catch (error) {
      // A network volume can fail for a moment. One missed beat is harmless, and an owner that
      // keeps failing learns whether it lost the lock at the first beat that works.
      if (!failing) options.onRefreshFailed?.(error);
      failing = true;
    }
    if (stopped) return;
    if (stillOwned) scheduleBeat();
    else {
      stopped = true;
      options.onLost?.();
    }
  }

  function scheduleBeat(): void {
    timer = setTimeout(() => {
      currentBeat = beat();
    }, options.heartbeatMs);
    timer.unref();
  }

  scheduleBeat();
  return {
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await currentBeat;
    },
  };
}

/**
 * Touches the lock if this owner still holds it, and reports whether it does.
 * @throws Filesystem errors, including a missing data folder. A folder that was moved away took
 * its lock along, so nobody else owns it, and it may come back.
 */
async function refreshLock(
  owned: { path: string; text: string },
  { fs, now }: { fs: FolderLockFs; now: () => number },
): Promise<boolean> {
  const current = await observeLock(owned.path, fs);
  if (!current) {
    await fs.lstat(dirname(owned.path));
    return false;
  }
  if (current.text !== owned.text) return false;
  const refreshedAt = new Date(now());
  await fs.utimes(owned.path, refreshedAt, refreshedAt);
  return true;
}
