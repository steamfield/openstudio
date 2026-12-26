/** Defines portable backup names, manifests and folder locations. */
import type { Dirent } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from '@hono/zod-openapi';

/** The supported snapshot format. */
export const BACKUP_FORMAT = 1;
/** The manifest stored at the snapshot root. */
export const MANIFEST_FILE = 'backup.json';
/** Source roots copied when present. */
export const COPIED_ROOTS = ['charts', 'themes', '.openstudio'] as const;
/** Transient state excluded directly under .openstudio. */
export const EXCLUDED_STATE = [
  'server.db',
  'server.db-wal',
  'server.db-shm',
  'token',
  'setup-code',
  'backup-key',
  'lock',
  'server.json',
  'last-server.json',
  'logs',
  'tmp',
] as const;
/** Recognizes completed snapshot names, including collision suffixes. */
export const SNAPSHOT_NAME = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z(-\d+)?$/;
/** Validates a snapshot manifest without accepting unknown fields. */
export const BackupManifest = z
  .strictObject({
    format: z.literal(BACKUP_FORMAT),
    app: z.string(),
    schema: z.number().nullable(),
    createdAt: z.number(),
    charts: z.number(),
    deleted: z.number(),
    files: z.number(),
    bytes: z.number(),
  })
  .openapi('BackupManifest');
/** The validated snapshot inventory. */
export type BackupManifest = z.infer<typeof BackupManifest>;
/** A completed snapshot with its folder name and full path. */
export type Snapshot = BackupManifest & { name: string; path: string };
/** Credentials for asking the running server to back up its folder. */
export type BackupKeyFile = { url: string; origin: string; key: string };

/** Formats a UTC timestamp at second precision.
 * @throws {RangeError} When the timestamp is outside the Date range.
 */
export function snapshotName(now: number): string {
  return `${new Date(now).toISOString().slice(0, 19).replaceAll(':', '-')}Z`;
}

/** Reads a valid manifest, or null for a missing or invalid manifest.
 * @throws Filesystem errors other than missing or invalid manifest paths.
 */
export async function readManifest(snapshot: string): Promise<BackupManifest | null> {
  let text: string;
  try {
    text = await readFile(join(snapshot, MANIFEST_FILE), 'utf8');
  } catch (error) {
    if (missing(error) || (error instanceof Error && 'code' in error && error.code === 'EISDIR'))
      return null;
    throw error;
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
  const result = BackupManifest.safeParse(value);
  return result.success ? result.data : null;
}

/** Finds the newest completed snapshot, whether a person or the schedule took it.
 * @throws Filesystem errors other than a missing backup directory or an unreadable manifest.
 */
export async function lastBackup(directory: string): Promise<Snapshot | null> {
  const manual = await newestSnapshot(directory);
  const scheduled = await newestSnapshot(scheduledDirectory(directory));
  if (!manual || !scheduled) return manual ?? scheduled;
  return scheduled.createdAt > manual.createdAt ? scheduled : manual;
}

/** Finds the newest completed snapshot directly inside one folder.
 * @throws Filesystem errors other than a missing folder or an unreadable manifest.
 */
export async function newestSnapshot(directory: string): Promise<Snapshot | null> {
  for await (const snapshot of completedSnapshots(directory)) return snapshot;
  return null;
}

/** Yields the completed snapshots directly inside one folder, newest first by name.
 * Links, other files and folders without a readable manifest are passed over.
 * @throws Filesystem errors other than a missing folder or an unreadable manifest.
 */
export async function* completedSnapshots(directory: string): AsyncGenerator<Snapshot> {
  let entries: Dirent[];
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (missing(error)) return;
    throw error;
  }
  const names = entries
    .filter((entry) => entry.isDirectory() && SNAPSHOT_NAME.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  for (const name of names) {
    const path = join(directory, name);
    const manifest = await listedManifest(path);
    if (manifest) yield { ...manifest, name, path };
  }
}

/** Reads a listed folder's manifest, or null when the filesystem refuses to.
 * One damaged or private entry must not hide the readable snapshots beside it.
 * @throws Errors that did not come from the filesystem.
 */
async function listedManifest(snapshot: string): Promise<BackupManifest | null> {
  try {
    return await readManifest(snapshot);
  } catch (error) {
    if (error instanceof Error && 'code' in error) return null;
    throw error;
  }
}

/** Resolves the configured backup destination or the folder default. */
export function backupDirectory(folder: string, setting: string | undefined): string {
  return setting || join(folder, 'backups');
}

/** Locates the folder for scheduled snapshots, the only one that is ever pruned. */
export function scheduledDirectory(directory: string): string {
  return join(directory, 'scheduled');
}

/** Locates the running server's private backup credentials. */
export function backupKeyPath(folder: string): string {
  return join(folder, '.openstudio/backup-key');
}

/** Identifies missing paths without hiding other filesystem failures. */
function missing(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    (error.code === 'ENOENT' || error.code === 'ENOTDIR')
  );
}
