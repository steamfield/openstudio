/** Defines portable backup names, manifests and folder locations. */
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

/** Finds the newest completed snapshot with a valid manifest.
 * @throws Filesystem errors other than a missing backup directory or manifest.
 */
export async function lastBackup(
  directory: string,
): Promise<(BackupManifest & { name: string; path: string }) | null> {
  let entries: string[];
  try {
    entries = await readdir(directory);
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
  const names = entries
    .filter((name) => SNAPSHOT_NAME.test(name))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  for (const name of names) {
    const path = join(directory, name);
    const manifest = await readManifest(path);
    if (manifest) return { ...manifest, name, path };
  }
  return null;
}

/** Resolves the configured backup destination or the folder default. */
export function backupDirectory(folder: string, setting: string | undefined): string {
  return setting || join(folder, 'backups');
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
