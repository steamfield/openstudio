/** Provides storage and process facts for server operations. */
import { statfs } from 'node:fs/promises';

/** Disk capacity and space available to the server. */
export type DiskSpace = { totalBytes: number; freeBytes: number };
/** Runtime services used by the System route. */
export type SystemDeps = {
  startedAt: number;
  rssBytes(): number;
  diskSpace(path: string): Promise<DiskSpace | null>;
};

/** Reads disk capacity, returning null when the filesystem cannot report it. */
export async function readDiskSpace(path: string): Promise<DiskSpace | null> {
  try {
    const stats = await statfs(path);
    return { totalBytes: stats.blocks * stats.bsize, freeBytes: stats.bavail * stats.bsize };
  } catch {
    return null;
  }
}

/** Warns when at least ninety percent of the disk is used. */
export function storageWarning(space: DiskSpace | null): 'low' | null {
  return space &&
    space.totalBytes > 0 &&
    (space.totalBytes - space.freeBytes) / space.totalBytes >= 0.9
    ? 'low'
    : null;
}

/** Counts regular-file bytes outside excluded paths.
 * @throws {Error} Until folder accounting is implemented.
 */
export async function folderBytes(_folder: string, _exclude: string[]): Promise<number> {
  throw new Error('not implemented');
}
