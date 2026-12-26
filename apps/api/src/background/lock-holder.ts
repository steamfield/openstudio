/** Finds which process holds a folder's lock, and whether it is really a server of that folder. */
import * as nodeFs from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { z } from '@hono/zod-openapi';
import { observeLock, watchLock } from '../file-store/lock-watch';
import type { ServerProcesses } from './processes';

/** A server refreshes its lock every five seconds, so a live one does it within this window. */
const REFRESH_WINDOW_MS = 7_000;

const Holder = z.object({
  pid: z.number().int().positive(),
  hostname: z.string(),
  purpose: z.string().optional(),
});

/** A running process that has a folder's lock. */
export interface LockHolder {
  pid: number;
  /** Whether it is backing the folder up instead of serving it. */
  isBackup: boolean;
}

function lockPath(folder: string): string {
  return join(folder, '.openstudio/lock');
}

/**
 * The running process a folder's lock names.
 * @returns Null when there is no lock, its process is gone, or it belongs to another host, where
 * its pid means nothing here.
 * @throws Filesystem errors other than a missing lock.
 */
export async function lockHolder(
  folder: string,
  processes: Pick<ServerProcesses, 'isRunning'>,
): Promise<LockHolder | null> {
  const holder = await namedHolder(folder);
  if (holder?.hostname !== hostname()) return null;
  const { pid, purpose } = holder;
  return processes.isRunning(pid) ? { pid, isBackup: purpose === 'backup' } : null;
}

/**
 * The host a folder's lock names, when it isn't this one.
 * @throws Filesystem errors other than a missing lock.
 */
export async function foreignLockHost(folder: string): Promise<string | null> {
  const host = (await namedHolder(folder))?.hostname;
  return host === undefined || host === hostname() ? null : host;
}

/**
 * Whether a folder's lock names this pid on any host, for a server that was already found by its
 * address. A computer's hostname can change with its network while the server runs.
 * @throws Filesystem errors other than a missing lock.
 */
export async function lockNames(folder: string, pid: number): Promise<boolean> {
  const holder = await namedHolder(folder);
  return holder?.pid === pid && holder.purpose !== 'backup';
}

/** What a folder's lock says, or null when it is missing or damaged. */
async function namedHolder(folder: string): Promise<z.infer<typeof Holder> | null> {
  const seen = await observeLock(lockPath(folder), nodeFs);
  const holder = Holder.safeParse(seen && lockValue(seen.text));
  return holder.success ? holder.data : null;
}

/** The lock's JSON value, or null while its owner is still writing it. */
function lockValue(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
}

/**
 * Waits for the lock's owner to refresh it. Only a live owner does, so this tells one from an
 * unrelated process that was given a crashed server's pid. It takes up to seven seconds.
 * @returns `gone` when the lock was removed meanwhile.
 * @throws Filesystem errors other than a missing lock.
 */
export async function lockActivity(folder: string): Promise<'refreshed' | 'silent' | 'gone'> {
  const seen = await observeLock(lockPath(folder), nodeFs);
  if (!seen) return 'gone';
  const outcome = await watchLock(lockPath(folder), seen, REFRESH_WINDOW_MS, nodeFs);
  if (outcome.state === 'gone') return 'gone';
  return outcome.state === 'changed' ? 'refreshed' : 'silent';
}
