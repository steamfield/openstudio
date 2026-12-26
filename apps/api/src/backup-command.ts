/** Runs offline snapshots or requests one from the folder's running accounts server. */
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from '@hono/zod-openapi';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { StoreFullError } from '@openstudio/library/errors';
import {
  BackupFailedError,
  BackupRunningError,
  createBackups,
  RestoreRefusedError,
  restoreSnapshot,
} from './backup';
import { type BackupKeyFile, backupDirectory, backupKeyPath } from './backup-format';
import { parseLocalArgs, UsageError } from './cli/args';
import { NewerDatabaseError } from './db/migrate';
import { MIGRATIONS } from './db/migrations';
import type { SqlDatabase } from './db/sqlite';
import {
  checkFolderLockHost,
  FolderLockedError,
  ForeignFolderLockError,
  takeFolderLock,
} from './file-store/folder-lock';
import { hasCode } from './file-store/io';
import { Backup } from './schemas/system';

/** Process services used by backup and restore commands. */
export type CommandIo = {
  stdout(line: string): void;
  stderr(line: string): void;
  /** Opens an existing database, returning null when it is missing.
   * @throws Database or filesystem errors when opening fails.
   */
  openDatabase(path: string): (SqlDatabase & { close(): void }) | null;
  hostname: string;
  pid: number;
  isRunning(pid: number): boolean;
  fetch: typeof fetch;
  now(): number;
};

/** Runs a backup or restore command and returns its exit status.
 * @throws Output errors when writing command results fails.
 */
export async function runBackupCommand(
  argv: string[],
  env: Record<string, string | undefined>,
  io: CommandIo,
): Promise<number> {
  try {
    if (argv[0] === 'restore') {
      if (
        argv.length !== 3 ||
        !argv[1] ||
        !argv[2] ||
        argv.slice(1).some((arg) => arg.startsWith('-'))
      )
        throw new UsageError('Use openstudio restore <backup folder> <new folder>.');
      await checkFolderLockHost(argv[2], io.hostname);
      const manifest = await restoreSnapshot(argv[1], argv[2], { knownSchema: MIGRATIONS.length });
      io.stdout(`Restored ${manifest.charts} ${plural(manifest.charts)} to ${argv[2]}`);
      io.stdout(`Start it with: openstudio local ${argv[2]}`);
    } else {
      if (
        argv[0] !== 'backup' ||
        argv.length > 2 ||
        argv[1] === '' ||
        argv.slice(1).some((arg) => arg.startsWith('-'))
      )
        throw new UsageError('Use openstudio backup [folder].');
      const { folder } = parseLocalArgs(['local', ...argv.slice(1)], { HOME: env.HOME });
      const backup = await backUpFolder(folder, env, io);
      io.stdout(`Backed up ${backup.charts} ${plural(backup.charts)} to ${backup.path}`);
      io.stdout(`Restore it with: openstudio restore ${backup.path} <empty folder>`);
    }
    return 0;
  } catch (error) {
    const message = commandRefusal(error)
      ? error.message
      : `Backup or restore failed (${error instanceof Error ? error.constructor.name : typeof error}).`;
    io.stderr(message.replace(/[\r\n]+/g, ' '));
    return 1;
  }
}

/** Chooses the lock-protected offline path or the running server.
 * @throws Command, lock, database and backup errors when a snapshot cannot be taken.
 */
async function backUpFolder(
  folder: string,
  env: Record<string, string | undefined>,
  io: CommandIo,
) {
  await requireFolder(folder);
  let lock: Awaited<ReturnType<typeof takeFolderLock>>;
  try {
    lock = await takeFolderLock(folder, { ...io, refuseForeignHost: true, purpose: 'backup' });
  } catch (error) {
    if (!(error instanceof FolderLockedError)) throw error;
    return requestBackup(folder, io);
  }
  let db: ReturnType<CommandIo['openDatabase']> = null;
  try {
    const { backupDir } = parseLocalArgs(['local', folder], {
      OPENSTUDIO_BACKUP_DIR: env.OPENSTUDIO_BACKUP_DIR,
    });
    db = io.openDatabase(join(folder, '.openstudio/server.db'));
    return await createBackups({
      folder,
      directory: backupDirectory(folder, backupDir),
      db,
      store: null,
      now: () => io.now(),
      version: APP_VERSION,
    }).take();
  } finally {
    try {
      db?.close();
    } finally {
      await lock.release();
    }
  }
}

/** Requires an existing data folder before the lock protocol can create private state.
 * @throws {UsageError} When the folder is missing or is not a directory.
 * @throws Other filesystem errors when the folder cannot be inspected.
 */
async function requireFolder(folder: string): Promise<void> {
  let info: Awaited<ReturnType<typeof stat>>;
  try {
    info = await stat(folder);
  } catch (error) {
    if (!hasCode(error, 'ENOENT') && !hasCode(error, 'ENOTDIR')) throw error;
    throw new UsageError(`The chart folder ${folder} does not exist. Choose an existing folder.`, {
      cause: error,
    });
  }
  if (!info.isDirectory())
    throw new UsageError(`Choose a chart folder. ${folder} is not a folder.`);
}

/** Identifies refusals whose messages are safe to print directly. */
function commandRefusal(error: unknown): error is Error {
  return (
    error instanceof UsageError ||
    error instanceof RestoreRefusedError ||
    error instanceof BackupRunningError ||
    error instanceof BackupFailedError ||
    error instanceof StoreFullError ||
    error instanceof FolderLockedError ||
    error instanceof ForeignFolderLockError ||
    error instanceof NewerDatabaseError
  );
}

/** Reads the private credentials, treating missing and malformed files as unsupported servers.
 * @throws Filesystem errors other than missing paths.
 */
async function readKey(folder: string): Promise<BackupKeyFile | null> {
  try {
    const value: unknown = JSON.parse(await readFile(backupKeyPath(folder), 'utf8'));
    const result = z
      .strictObject({ url: z.string().url(), origin: z.string().url(), key: z.string().min(1) })
      .safeParse(value);
    return result.success ? result.data : null;
  } catch (error) {
    if (hasCode(error, 'ENOENT') || hasCode(error, 'ENOTDIR') || error instanceof SyntaxError)
      return null;
    throw error;
  }
}

/** Requests a live snapshot with the folder's private credentials.
 * @throws {UsageError} When the server is unavailable or refuses the request.
 * @throws Response validation errors for a malformed server response.
 */
async function requestBackup(folder: string, io: CommandIo): Promise<Backup> {
  const key = await readKey(folder);
  if (!key)
    throw new UsageError(
      `The server using ${folder} doesn't take backups while it runs. Stop it, then run openstudio backup again.`,
    );
  let response: Response;
  try {
    response = await io.fetch(`${key.url}/_studio/v1/backups`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key.key}`, origin: key.origin },
    });
  } catch (error) {
    throw new UsageError(
      `Could not reach the server using ${folder} at ${key.url}. Check that it is running, or stop it and run openstudio backup again.`,
      { cause: error },
    );
  }
  const body: unknown = await response.json();
  if (!response.ok) {
    const envelope = z.object({ error: z.object({ message: z.string() }) }).parse(body);
    throw new UsageError(envelope.error.message);
  }
  return Backup.parse(body);
}

/** Selects the chart noun used in command output. */
function plural(charts: number): string {
  return charts === 1 ? 'chart' : 'charts';
}
