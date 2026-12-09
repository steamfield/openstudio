/** Provides storage and process facts for server operations. */
import * as nodeFs from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

/** Disk capacity and space available to the server. */
export type DiskSpace = { totalBytes: number; freeBytes: number };
/** Filesystem operations used to inspect a folder without following symbolic links. */
export type SystemFs = Pick<typeof nodeFs, 'lstat' | 'readdir'>;
/** Runtime services used by the System route. */
export type SystemDeps = {
  startedAt: number;
  rssBytes(): number;
  diskSpace(path: string): Promise<DiskSpace | null>;
};

/** Reads disk capacity, returning null when the filesystem cannot report it. */
export async function readDiskSpace(path: string): Promise<DiskSpace | null> {
  try {
    const stats = await nodeFs.statfs(path);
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

/** Counts regular-file bytes outside excluded paths, ignoring children removed during the walk.
 * @throws Filesystem errors for the root or child errors other than ENOENT and ENOTDIR.
 */
export async function folderBytes(
  folder: string,
  exclude: string[],
  fs: SystemFs = nodeFs,
): Promise<number> {
  const root = resolve(folder);
  const excluded = exclude.map((path) => resolve(path));
  /** Visits one path without following symbolic links.
   * @throws Filesystem errors for the root or child errors other than ENOENT and ENOTDIR.
   */
  async function visit(path: string): Promise<number> {
    if (
      excluded.some(
        (root) => path === root || path.startsWith(root.endsWith(sep) ? root : `${root}${sep}`),
      )
    )
      return 0;
    try {
      const stats = await fs.lstat(path);
      if (stats.isFile()) return stats.size;
      if (!stats.isDirectory()) return 0;
      let bytes = 0;
      for (const name of await fs.readdir(path)) bytes += await visit(join(path, name));
      // The root must still be a directory even when every missing child was ignored.
      if (path === root) await fs.readdir(root);
      return bytes;
    } catch (error) {
      if (missingChild(error, path, root)) return 0;
      throw error;
    }
  }
  return visit(root);
}

/** Recognizes missing descendants while preserving errors for the data folder itself. */
function missingChild(error: unknown, path: string, root: string): boolean {
  return (
    path !== root &&
    error instanceof Error &&
    'code' in error &&
    (error.code === 'ENOENT' || error.code === 'ENOTDIR')
  );
}
