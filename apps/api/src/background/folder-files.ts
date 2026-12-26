/** Clears what an earlier server left in its folder, and removes this one's files when it stops. */
import { rmSync } from 'node:fs';
import { backupKeyPath } from '../backup-format';
import type { FolderLock } from '../file-store/folder-lock';
import { readLastServer, serverRecordPath, writeLastServer } from './server-record';

/**
 * Clears a crashed server's files and notes that this process has the folder now. Call it once the
 * lock is held, before anything slow: it is how a waiting command knows a record will follow.
 * @returns The port the folder's last server used, or null when none is known.
 * @throws Filesystem errors when the files cannot be read or replaced.
 */
export async function startServerFiles(folder: string, pid: number): Promise<number | null> {
  rmSync(backupKeyPath(folder), { force: true });
  rmSync(serverRecordPath(folder), { force: true });
  const port = (await readLastServer(folder))?.port ?? null;
  writeLastServer(folder, { pid, port });
  return port;
}

/**
 * Removes the backup key and the server's record unless another server took the folder, and with
 * it the files. Synchronous so a forced exit can call it.
 * @throws Filesystem errors when the lock cannot be read or a file cannot be removed.
 */
export function removeServerFiles(lock: FolderLock, folder: string): void {
  if (!lock.isOwned()) return;
  rmSync(backupKeyPath(folder), { force: true });
  rmSync(serverRecordPath(folder), { force: true });
}

/**
 * Removes the server's files, then releases the folder lock.
 * @throws Filesystem errors when the files or the lock cannot be removed.
 */
export async function releaseFolder(lock: FolderLock, folder: string): Promise<void> {
  try {
    removeServerFiles(lock, folder);
  } finally {
    await lock.release();
  }
}
