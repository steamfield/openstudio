/** Stops the server that is running for a folder, and nothing else. */
import { hostname } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { checkFolderLockHost } from '../file-store/folder-lock';
import { answeringServer, existingFolder } from './find-server';
import { type LockHolder, lockActivity, lockHolder, lockNames } from './lock-holder';
import type { ServerProcesses } from './processes';

/** A server forces its own exit after five seconds, so one that takes longer is stuck. */
const EXIT_TIMEOUT_MS = 8_000;
const POLL_MS = 50;

/** The folder's server can't be stopped from here. The message says what to do. */
export class ServerStopError extends Error {
  override name = 'ServerStopError';
}

/**
 * Stops a folder's server and waits for it to exit. Servers without a record are found by the lock.
 * @returns False when nothing is running for the folder.
 * @throws {MissingFolderError} When the folder doesn't exist.
 * @throws {ForeignFolderLockError} When the server runs on another host, such as in a container.
 * @throws {ServerStopError} When the lock's process is a backup or isn't a server of this folder,
 * or won't exit.
 * @throws Filesystem errors when the folder's private files can't be read.
 */
export async function stopServer(folder: string, processes: ServerProcesses): Promise<boolean> {
  const root = await existingFolder(folder);
  const pid = await verifiedServer(root, processes);
  if (pid === null) return false;
  processes.stop(pid);
  await waitForExit(pid, processes);
  return true;
}

/**
 * The lock's process, once the folder's address answers for it or it is seen refreshing the lock.
 * @returns Null when nothing is running.
 * @throws {ForeignFolderLockError} When another host has the lock and no server here answers.
 * @throws {ServerStopError} When a running process has the lock's pid but does neither, or is a
 * backup.
 */
async function verifiedServer(root: string, processes: ServerProcesses): Promise<number | null> {
  const answering = await answeringServer(root, processes);
  if (answering && (await lockNames(root, answering.pid))) return answering.pid;
  await checkFolderLockHost(root, hostname());
  const holder = await lockHolder(root, processes);
  if (holder === null) return null;
  const { pid } = holder;
  if (holder.isBackup)
    throw new ServerStopError(
      `This folder is being backed up (process ${pid}), and no server is running for it. Nothing was stopped.`,
    );
  const activity = await lockActivity(root);
  if (activity === 'gone') return null;
  // The lock may have changed hands while it was watched.
  if (activity === 'refreshed' && isSameServer(await lockHolder(root, processes), pid)) return pid;
  throw new ServerStopError(
    `Process ${pid} has this folder's lock but doesn't act like its server, so it was left running. If no OpenStudio is open, delete ${join(root, '.openstudio/lock')}.`,
  );
}

function isSameServer(holder: LockHolder | null, pid: number): boolean {
  return holder !== null && holder.pid === pid && !holder.isBackup;
}

/** @throws {ServerStopError} When the process is still running after eight seconds. */
async function waitForExit(
  pid: number,
  processes: Pick<ServerProcesses, 'isRunning' | 'now'>,
): Promise<void> {
  const deadline = processes.now() + EXIT_TIMEOUT_MS;
  while (processes.isRunning(pid)) {
    if (processes.now() >= deadline)
      throw new ServerStopError(
        `OpenStudio (process ${pid}) was asked to stop but is still running after 8 seconds.`,
      );
    await sleep(POLL_MS);
  }
}
