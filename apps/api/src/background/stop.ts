/** Stops the server that is running for a folder, and nothing else. */
import { hostname } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { checkFolderLockHost } from '../file-store/folder-lock';
import type { ServerProcesses } from './ensure';
import { answeringServer, existingFolder } from './find-server';
import { lockActivity, lockHolder } from './lock-holder';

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
 * @throws {ServerStopError} When the lock's process isn't a server of this folder, or won't exit.
 * @throws Filesystem errors when the folder's private files can't be read.
 */
export async function stopServer(folder: string, processes: ServerProcesses): Promise<boolean> {
  const root = await existingFolder(folder);
  await checkFolderLockHost(root, hostname());
  const pid = await verifiedServer(root, processes);
  if (pid === null) return false;
  processes.stop(pid);
  await waitForExit(pid, processes);
  return true;
}

/**
 * The lock's process, once the folder's address answers for it or it is seen refreshing the lock.
 * @returns Null when nothing is running.
 * @throws {ServerStopError} When a running process has the lock's pid but does neither.
 */
async function verifiedServer(root: string, processes: ServerProcesses): Promise<number | null> {
  const holder = await lockHolder(root, processes);
  if (holder === null) return null;
  if ((await answeringServer(root, processes))?.pid === holder) return holder;
  const activity = await lockActivity(root);
  if (activity === 'gone') return null;
  // The lock may have changed hands while it was watched.
  if (activity === 'refreshed' && (await lockHolder(root, processes)) === holder) return holder;
  throw new ServerStopError(
    `Process ${holder} has this folder's lock but doesn't act like its server, so it was left running. If no OpenStudio is open, delete ${join(root, '.openstudio/lock')}.`,
  );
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
