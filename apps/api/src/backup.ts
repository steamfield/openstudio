/** Declares backup creation, restore and their typed refusals. */
import type * as nodeFs from 'node:fs/promises';
import type { BackupManifest } from './backup-format';
import type { SqlDatabase } from './db/sqlite';
import type { Logger } from './logging';

/** Filesystem operations used to copy and publish snapshots. */
export type BackupFs = Pick<
  typeof nodeFs,
  'mkdir' | 'readdir' | 'lstat' | 'copyFile' | 'rename' | 'rm' | 'writeFile' | 'readFile' | 'chmod'
>;
/** A store that can pause writes during a snapshot. */
export interface Holdable {
  /** Runs work while store writes are held.
   * @throws Errors from the held work.
   */
  hold<T>(work: () => Promise<T>): Promise<T>;
}
/** A server's backup destination and snapshot operation. */
export interface Backups {
  readonly directory: string;
  /** Writes a completed snapshot.
   * @throws {BackupRunningError} When another backup is running.
   * @throws {BackupFailedError} When the destination cannot be written.
   * @throws {StoreFullError} With "There is not enough space for the backup in ${directory}. Free some space, or set OPENSTUDIO_BACKUP_DIR to another disk." when full.
   */
  take(): Promise<BackupManifest & { name: string; path: string }>;
}
/** Refuses overlapping backups. */
export class BackupRunningError extends Error {
  override name = 'BackupRunningError';
  constructor() {
    super('A backup is already running. Wait for it to finish.');
  }
}
/** Reports a destination failure with its original cause. */
export class BackupFailedError extends Error {
  override name = 'BackupFailedError';
  constructor(directory: string, options: { cause: unknown }) {
    super(
      `Cannot write the backup to ${directory}. Check that the folder exists and OpenStudio can write to it.`,
      options,
    );
  }
}
/** Refuses a snapshot or restore destination that cannot be used. */
export class RestoreRefusedError extends Error {
  override name = 'RestoreRefusedError';
}

/** Builds the folder's snapshot service.
 * @throws {Error} Until backup creation is implemented.
 */
export function createBackups(_options: {
  folder: string;
  directory: string;
  db: SqlDatabase | null;
  store: Holdable | null;
  now: () => number;
  version: string;
  fs?: BackupFs;
  logger?: Logger;
}): Backups {
  throw new Error('not implemented');
}

/** Restores a snapshot into an empty folder.
 * @throws {Error} Until restore is implemented.
 */
export async function restoreSnapshot(
  _snapshot: string,
  _folder: string,
  _options: {
    knownSchema: number;
    fs?: BackupFs;
  },
): Promise<BackupManifest> {
  throw new Error('not implemented');
}
