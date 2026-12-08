/** Creates portable folder snapshots while chart and theme writes are held. */
import * as nodeFs from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { StoreFullError } from '@openstudio/library/errors';
import {
  type BackupManifest,
  COPIED_ROOTS,
  EXCLUDED_STATE,
  MANIFEST_FILE,
  readManifest,
  snapshotName,
} from './backup-format';
import { schemaVersion } from './db/migrate';
import type { SqlDatabase } from './db/sqlite';
import { hasCode } from './file-store/io';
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

/** Builds the folder's snapshot service. */
export function createBackups(options: {
  folder: string;
  directory: string;
  db: SqlDatabase | null;
  store: Holdable | null;
  themes?: Holdable;
  now: () => number;
  version: string;
  fs?: BackupFs;
  logger?: Logger;
}): Backups {
  let running = false;
  return {
    directory: options.directory,
    async take() {
      if (running) throw new BackupRunningError();
      running = true;
      try {
        const snapshot = () => takeSnapshot(options);
        const work = () => (options.themes ? options.themes.hold(snapshot) : snapshot());
        return await (options.store ? options.store.hold(work) : work());
      } catch (error) {
        if (error instanceof BackupFailedError || error instanceof StoreFullError) throw error;
        throw backupFailure(options.directory, error);
      } finally {
        running = false;
      }
    },
  };
}

/** Copies a held folder and publishes its manifest atomically.
 * @throws {BackupFailedError} When snapshot creation or cleanup fails.
 * @throws {StoreFullError} When the destination is full.
 */
async function takeSnapshot(options: Parameters<typeof createBackups>[0]) {
  const { folder, directory, db, version, logger } = options;
  const fs = options.fs ?? nodeFs;
  let partial: string | undefined;
  try {
    const createdAt = options.now();
    await fs.mkdir(directory, { recursive: true });
    const name = await availableName(directory, snapshotName(createdAt), fs);
    partial = join(directory, `.${name}.partial`);
    await fs.mkdir(partial);
    if (db) {
      await fs.mkdir(join(partial, '.openstudio'));
      db.prepare('VACUUM INTO ?').run(join(partial, '.openstudio/server.db'));
    }
    for (const root of COPIED_ROOTS) {
      const source = join(folder, root);
      if (await exists(source, fs))
        await copyTree(
          source,
          join(partial, root),
          fs,
          (path) =>
            resolve(path) === resolve(directory) ||
            (resolve(join(path, '..')) === resolve(folder, '.openstudio') &&
              EXCLUDED_STATE.some((name) => name === basename(path))),
        );
    }
    const manifest: BackupManifest = {
      format: 1,
      app: version,
      schema: db ? schemaVersion(db) : null,
      createdAt,
      ...(await inventory(partial, fs)),
    };
    await fs.writeFile(join(partial, MANIFEST_FILE), JSON.stringify(manifest));
    const path = join(directory, name);
    await fs.rename(partial, path);
    logger?.info({ name, charts: manifest.charts, bytes: manifest.bytes }, 'backup taken');
    return { ...manifest, name, path };
  } catch (error) {
    await cleanup(partial ? [partial] : [], fs, directory, error);
    throw backupFailure(directory, error);
  }
}

/** Restores a snapshot into an empty folder.
 * @throws {RestoreRefusedError} When the snapshot, schema or target is unsuitable.
 * @throws {BackupFailedError} When copying or cleanup fails.
 * @throws {StoreFullError} When the destination is full.
 */
export async function restoreSnapshot(
  snapshot: string,
  folder: string,
  options: { knownSchema: number; fs?: BackupFs },
): Promise<BackupManifest> {
  const fs = options.fs ?? nodeFs;
  let copying = false;
  let existing = false;
  const copied: string[] = [];
  try {
    const manifest = await restoreManifest(snapshot, options.knownSchema);
    existing = await exists(folder, fs);
    if (existing && (await fs.readdir(folder)).length !== 0)
      throw new RestoreRefusedError(
        `Restore into a new or empty folder. ${folder} already has files.`,
      );
    refuseNestedRestore(snapshot, folder);
    copying = true;
    await fs.mkdir(folder, { recursive: true });
    for (const name of await fs.readdir(snapshot)) {
      if (name === MANIFEST_FILE) continue;
      const target = join(folder, name);
      copied.push(target);
      await copyTree(join(snapshot, name), target, fs, () => false);
    }
    return manifest;
  } catch (error) {
    if (copying) await cleanup(existing ? copied : [folder], fs, folder, error);
    if (error instanceof RestoreRefusedError) throw error;
    throw backupFailure(folder, error);
  }
}

/** Reads a completed snapshot and refuses schemas this install cannot restore.
 * @throws {RestoreRefusedError} When the manifest or schema is unsuitable.
 * @throws Filesystem errors when the manifest cannot be read.
 */
async function restoreManifest(snapshot: string, knownSchema: number): Promise<BackupManifest> {
  const manifest = await readManifest(snapshot);
  if (!manifest || basename(snapshot).endsWith('.partial'))
    throw new RestoreRefusedError(
      `${snapshot} is not an OpenStudio backup. Choose a folder inside backups/ that holds backup.json.`,
    );
  if (manifest.schema !== null && manifest.schema > knownSchema)
    throw new RestoreRefusedError(
      'This backup was made by a newer OpenStudio. Update this install, then restore it.',
    );
  return manifest;
}

/** Refuses a destination that would recursively copy the snapshot into itself.
 * @throws {RestoreRefusedError} When the target lies inside the snapshot.
 */
function refuseNestedRestore(snapshot: string, folder: string): void {
  const child = relative(resolve(snapshot), resolve(folder));
  if (child === '' || (!isAbsolute(child) && child !== '..' && !child.startsWith(`..${sep}`)))
    throw new RestoreRefusedError('Choose a restore folder outside the snapshot.');
}

/** Finds a free completed and staging name without replacing existing snapshots.
 * @throws Filesystem errors when checking names fails.
 */
async function availableName(directory: string, stamp: string, fs: BackupFs): Promise<string> {
  let name = stamp;
  for (let suffix = 2; ; suffix++) {
    if (
      !(await exists(join(directory, name), fs)) &&
      !(await exists(join(directory, `.${name}.partial`), fs))
    )
      return name;
    name = `${stamp}-${suffix}`;
  }
}

/** Checks existence without following symbolic links.
 * @throws Filesystem errors other than a missing path.
 */
async function exists(path: string, fs: BackupFs): Promise<boolean> {
  try {
    await fs.lstat(path);
    return true;
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return false;
    throw error;
  }
}

/** Copies regular files and directories, excluding links and transient paths.
 * @throws Filesystem errors when reading or copying fails.
 */
async function copyTree(
  source: string,
  target: string,
  fs: BackupFs,
  excluded: (path: string) => boolean,
): Promise<void> {
  if (excluded(source)) return;
  const stat = await fs.lstat(source);
  if (stat.isSymbolicLink()) return;
  if (stat.isDirectory()) {
    await fs.mkdir(target, { recursive: true });
    for (const name of await fs.readdir(source))
      await copyTree(join(source, name), join(target, name), fs, excluded);
  } else if (stat.isFile()) await fs.copyFile(source, target);
}

/** Counts the completed payload, including the vacuumed database.
 * @throws Filesystem errors when enumerating the snapshot fails.
 */
async function inventory(folder: string, fs: BackupFs, directory = '') {
  const result = { charts: 0, deleted: 0, files: 0, bytes: 0 };
  for (const name of await fs.readdir(join(folder, directory))) {
    const path = join(directory, name);
    const stat = await fs.lstat(join(folder, path));
    if (stat.isDirectory()) {
      const nested = await inventory(folder, fs, path);
      result.charts += nested.charts;
      result.deleted += nested.deleted;
      result.files += nested.files;
      result.bytes += nested.bytes;
    } else {
      result.files++;
      result.bytes += stat.size;
      if (!name.endsWith('.studio.json')) continue;
      result.charts += Number(directory === 'charts');
      result.deleted += Number(directory === '.openstudio/trash');
    }
  }
  return result;
}

/** Removes incomplete output while retaining both errors if cleanup also fails.
 * @throws {BackupFailedError} When cleanup fails.
 */
async function cleanup(paths: readonly string[], fs: BackupFs, directory: string, cause: unknown) {
  try {
    for (const path of paths) await fs.rm(path, { recursive: true, force: true });
  } catch (error) {
    throw new BackupFailedError(directory, {
      cause: new AggregateError([cause, error], 'Backup and cleanup failed.'),
    });
  }
}

/** Maps storage failures to the shared refusal and preserves all other causes. */
function backupFailure(directory: string, cause: unknown): Error {
  if (
    cause instanceof StoreFullError ||
    hasCode(cause, 'ENOSPC') ||
    hasCode(cause, 'EDQUOT') ||
    hasCode(cause, 'SQLITE_FULL')
  )
    return new StoreFullError(
      `There is not enough space for the backup in ${directory}. Free some space, or set OPENSTUDIO_BACKUP_DIR to another disk.`,
      { cause },
    );
  return new BackupFailedError(directory, { cause });
}
