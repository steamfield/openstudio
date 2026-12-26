/** Creates portable folder snapshots while chart and theme writes are held. */
import { chmodSync, createReadStream, createWriteStream } from 'node:fs';
import * as nodeFs from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { StoreFullError } from '@openstudio/library/errors';
import {
  type BackupManifest,
  COPIED_ROOTS,
  completedSnapshots,
  EXCLUDED_STATE,
  MANIFEST_FILE,
  readManifest,
  type Snapshot,
  scheduledDirectory,
  snapshotName,
} from './backup-format';
import { schemaVersion } from './db/migrate';
import type { SqlDatabase } from './db/sqlite';
import { hasCode } from './file-store/io';
import type { Logger } from './logging';

/** A scheduled snapshot whose deletion has started. */
const PRUNED_NAME = /^\.\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z(-\d+)?\.pruned$/;

/** Every new ext4 volume has this folder at its root, so a restore onto one can't expect it gone. */
const LOST_AND_FOUND = 'lost+found';

/** Filesystem operations used to copy and publish snapshots. */
export type BackupFs = Pick<
  typeof nodeFs,
  'mkdir' | 'readdir' | 'lstat' | 'rename' | 'rm' | 'writeFile' | 'readFile' | 'chmod'
> &
  Partial<{
    createReadStream: typeof createReadStream;
    createWriteStream: typeof createWriteStream;
  }>;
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
  /** Writes a completed snapshot. A scheduled one goes in the destination's `scheduled` folder.
   * @throws Unexpected source, database, hold and programming errors.
   * @throws {BackupRunningError} When another backup is running.
   * @throws {BackupFailedError} When the destination cannot be written.
   * @throws {StoreFullError} With "There is not enough space for the backup in ${directory}. Free some space, or set OPENSTUDIO_BACKUP_DIR to another disk." when full.
   */
  take(options?: { scheduled?: true }): Promise<Snapshot>;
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
  publications?: Holdable;
  now: () => number;
  version: string;
  fs?: BackupFs;
  logger?: Logger;
}): Backups {
  let running = false;
  return {
    directory: options.directory,
    async take({ scheduled } = {}) {
      if (running) throw new BackupRunningError();
      running = true;
      try {
        const snapshot = async () => {
          const target = scheduled ? scheduledDirectory(options.directory) : options.directory;
          await prepareDestination(options, target);
          return takeSnapshot(options, target);
        };
        const work = () => (options.themes ? options.themes.hold(snapshot) : snapshot());
        const holdStores = () => (options.store ? options.store.hold(work) : work());
        return await (options.publications ? options.publications.hold(holdStores) : holdStores());
      } finally {
        running = false;
      }
    },
  };
}

/** Creates the target folder and clears what interrupted snapshots of either kind left behind.
 * @throws {BackupFailedError} When a destination cannot be created or cleaned.
 * @throws {StoreFullError} When the destination is full.
 * @throws Filesystem errors when a destination cannot be listed.
 */
async function prepareDestination(
  options: Parameters<typeof createBackups>[0],
  target: string,
): Promise<void> {
  const fs: BackupFs = options.fs ?? nodeFs;
  await destinationWrite(target, () => fs.mkdir(target, { recursive: true }));
  for (const directory of [options.directory, scheduledDirectory(options.directory)])
    await removePartials(directory, fs, options.logger);
}

/** Removes abandoned staging entries from one folder, if it exists.
 * @throws {BackupFailedError} When an entry cannot be removed.
 * @throws Filesystem errors when the folder cannot be listed.
 */
async function removePartials(directory: string, fs: BackupFs, logger?: Logger): Promise<void> {
  let names: string[];
  try {
    names = await fs.readdir(directory);
  } catch (error) {
    if (hasCode(error, 'ENOENT') || hasCode(error, 'ENOTDIR')) return;
    throw error;
  }
  for (const name of names) {
    if (!/^\..*\.partial$/.test(name)) continue;
    await destinationWrite(directory, () =>
      fs.rm(join(directory, name), { recursive: true, force: true }),
    );
    logger?.info({ name }, 'removed partial backup');
  }
}

/** Deletes the oldest scheduled snapshots beyond `keep`, never the one just taken.
 * Each is renamed before it is emptied, so an interrupted deletion can't pass for a snapshot.
 * @param latest - Name of the snapshot just taken. It counts as kept even when a wrong clock gave
 * older snapshots later names.
 * @throws {AggregateError} When some snapshots could not be deleted. The others are gone.
 * @throws Filesystem errors when the scheduled folder cannot be listed.
 */
export async function pruneScheduled(
  directory: string,
  { keep, latest }: { keep: number; latest: string },
): Promise<void> {
  const scheduled = scheduledDirectory(directory);
  const older: Snapshot[] = [];
  for await (const snapshot of completedSnapshots(scheduled))
    if (snapshot.name !== latest) older.push(snapshot);
  const failures: unknown[] = [];
  const attempt = (work: Promise<void>) =>
    work.catch((error: unknown) => {
      failures.push(error);
    });
  for (const { name, path } of older.slice(keep - 1).reverse())
    await attempt(nodeFs.rename(path, join(scheduled, `.${name}.pruned`)));
  for (const name of await nodeFs.readdir(scheduled))
    if (PRUNED_NAME.test(name))
      await attempt(nodeFs.rm(join(scheduled, name), { recursive: true, force: true }));
  if (failures.length)
    throw new AggregateError(failures, 'Some old scheduled backups could not be deleted.', {
      cause: failures[0],
    });
}

/** Copies a held folder and publishes its manifest atomically.
 * @throws {BackupFailedError} When the destination cannot be written.
 * @throws Unexpected source, database, inventory or cleanup errors.
 * @throws {StoreFullError} When the destination is full.
 */
async function takeSnapshot(options: Parameters<typeof createBackups>[0], directory: string) {
  const { db, version, logger } = options;
  const fs: BackupFs = options.fs ?? nodeFs;
  let partial: string | undefined;
  try {
    // Real paths, because either setting may reach the same place through a link.
    const folder = await nodeFs.realpath(options.folder);
    const destination = await nodeFs.realpath(options.directory);
    const createdAt = options.now();
    const name = await availableName(directory, snapshotName(createdAt), fs);
    const staging = join(directory, `.${name}.partial`);
    partial = staging;
    await destinationWrite(directory, () => fs.mkdir(staging));
    if (db) {
      await destinationWrite(directory, () => fs.mkdir(join(staging, '.openstudio')));
      vacuumInto(db, join(partial, '.openstudio/server.db'), directory);
    }
    for (const root of COPIED_ROOTS) {
      const source = join(folder, root);
      if (await exists(source, fs))
        await copyTree(source, join(partial, root), {
          fs,
          directory,
          excluded: (path) =>
            resolve(path) === destination ||
            (resolve(join(path, '..')) === join(folder, '.openstudio') &&
              EXCLUDED_STATE.some((name) => name === basename(path))),
        });
    }
    const manifest: BackupManifest = {
      format: 1,
      app: version,
      schema: db ? schemaVersion(db) : null,
      createdAt,
      ...(await inventory(partial, fs)),
    };
    await destinationWrite(directory, () =>
      fs.writeFile(join(staging, MANIFEST_FILE), JSON.stringify(manifest)),
    );
    const path = join(directory, name);
    await destinationWrite(directory, () => fs.rename(staging, path));
    logger?.info({ name, charts: manifest.charts, bytes: manifest.bytes }, 'backup taken');
    return { ...manifest, name, path };
  } catch (error) {
    await cleanup(partial ? [partial] : [], fs, directory, error);
    throw error;
  }
}

/** Restores a snapshot into an empty folder.
 * @throws {RestoreRefusedError} When the snapshot, schema or target is unsuitable.
 * @throws {BackupFailedError} When the destination cannot be written.
 * @throws Unexpected source, inventory or cleanup errors.
 * @throws {StoreFullError} When the destination is full.
 */
export async function restoreSnapshot(
  snapshot: string,
  folder: string,
  options: { knownSchema: number; fs?: BackupFs },
): Promise<BackupManifest> {
  const fs: BackupFs = options.fs ?? nodeFs;
  let copying = false;
  let existing = false;
  const copied: string[] = [];
  try {
    const manifest = await restoreManifest(snapshot, options.knownSchema);
    existing = await exists(folder, fs);
    if (existing && (await fs.readdir(folder)).some((name) => name !== LOST_AND_FOUND))
      throw new RestoreRefusedError(
        `Restore into a new or empty folder. ${folder} already has files.`,
      );
    refuseNestedRestore(snapshot, folder);
    copying = true;
    await destinationWrite(folder, () => fs.mkdir(folder, { recursive: true }));
    for (const name of await fs.readdir(snapshot)) {
      if (name === MANIFEST_FILE) continue;
      const target = join(folder, name);
      copied.push(target);
      await copyTree(join(snapshot, name), target, {
        fs,
        directory: folder,
        excluded: () => false,
      });
    }
    return manifest;
  } catch (error) {
    if (copying) await cleanup(existing ? copied : [folder], fs, folder, error);
    throw error;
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
  options: { fs: BackupFs; excluded: (path: string) => boolean; directory: string },
): Promise<void> {
  const { fs, excluded, directory } = options;
  if (excluded(source)) return;
  const stat = await fs.lstat(source);
  if (stat.isSymbolicLink()) return;
  if (stat.isDirectory()) {
    await destinationWrite(directory, () => fs.mkdir(target, { recursive: true }));
    for (const name of await fs.readdir(source))
      await copyTree(join(source, name), join(target, name), options);
  } else if (stat.isFile()) {
    await copyFile(source, target, { fs, directory, mode: stat.mode });
  }
}

/** Streams a file while attributing the first stream error to its originating side.
 * @throws {BackupFailedError} When the destination cannot be written.
 * @throws {StoreFullError} When the destination is full.
 * @throws Unexpected source and programming errors.
 */
async function copyFile(
  source: string,
  target: string,
  { fs, directory, mode }: { fs: BackupFs; directory: string; mode: number },
): Promise<void> {
  const input = (fs.createReadStream ?? createReadStream)(source);
  try {
    let output: ReturnType<typeof createWriteStream>;
    try {
      output = (fs.createWriteStream ?? createWriteStream)(target, { mode });
    } catch (cause) {
      throw backupFailure(directory, cause);
    }
    await copyStream(input, output, directory);
    await destinationWrite(directory, () => fs.chmod(target, mode));
  } finally {
    input.destroy();
  }
}

/** Pipes bytes while preserving the originating stream's failure.
 * @throws {BackupFailedError} When the write stream fails.
 * @throws {StoreFullError} When the destination is full.
 * @throws Unexpected read-stream and pipeline errors.
 */
async function copyStream(
  input: ReturnType<typeof createReadStream>,
  output: ReturnType<typeof createWriteStream>,
  directory: string,
): Promise<void> {
  let failure: { side: 'source' | 'destination'; cause: Error } | undefined = input.errored
    ? { side: 'source', cause: input.errored }
    : undefined;
  input.once('error', (cause) => {
    failure ??= { side: 'source', cause };
  });
  if (output.errored) failure ??= { side: 'destination', cause: output.errored };
  output.once('error', (cause) => {
    failure ??= { side: 'destination', cause };
  });
  try {
    await pipeline(input, output);
  } catch (cause) {
    if (failure?.side === 'destination') throw backupFailure(directory, failure.cause);
    throw failure ? failure.cause : cause;
  }
}

/** Copies SQLite into the destination while retaining unexpected database errors.
 * @throws {StoreFullError} When SQLite reports a full destination disk.
 * @throws Unexpected SQLite errors for every other database failure.
 */
function vacuumInto(db: SqlDatabase, path: string, directory: string): void {
  try {
    db.prepare('VACUUM INTO ?').run(path);
    // SQLite creates the copy with the default mode, and it holds sessions and password hashes.
    chmodSync(path, 0o600);
  } catch (cause) {
    if (hasCode(cause, 'SQLITE_FULL')) throw backupFailure(directory, cause);
    throw cause;
  }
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
 * @throws {AggregateError} When cleanup also fails.
 */
async function cleanup(paths: readonly string[], fs: BackupFs, directory: string, cause: unknown) {
  try {
    for (const path of paths)
      await destinationWrite(directory, () => fs.rm(path, { recursive: true, force: true }));
  } catch (error) {
    throw new AggregateError([cause, error], 'Backup and cleanup failed.', { cause });
  }
}

/** Wraps destination filesystem writes while leaving programming failures unexpected.
 * @throws {BackupFailedError} When the destination filesystem refuses a write.
 * @throws {StoreFullError} When the destination is full.
 * @throws Unexpected errors from the write.
 */
async function destinationWrite<T>(directory: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (cause) {
    throw backupFailure(directory, cause);
  }
}

/** Maps destination filesystem errors and preserves unexpected failures. */
function backupFailure(directory: string, cause: unknown): unknown {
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
  if (
    cause instanceof Error &&
    'code' in cause &&
    typeof cause.code === 'string' &&
    /^E[A-Z]+$/.test(cause.code)
  )
    return new BackupFailedError(directory, { cause });
  return cause;
}
