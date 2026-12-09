/** Reads font uploads and collects assets after their last theme reference disappears. */
import { join } from 'node:path';
import { ThemeAssetMissingError } from '@openstudio/library/theme-errors';
import { themeAssetIds } from '@openstudio/library/theme-record';
import type { FileStoreFs } from '../file-store/file-store';
import { hasCode, remove } from '../file-store/io';
import { isAssetId, type ThemeIndex } from './theme-index';

/** Resolves an already validated asset address within the theme directory. */
export function assetPath(folder: string, id: string): string {
  return join(folder, 'themes/assets', `${id}.woff2`);
}

/** Checks for a regular font file without following symlinks.
 * @throws Filesystem errors other than a missing file. */
export async function assetExists(folder: string, id: string, fs: FileStoreFs): Promise<boolean> {
  try {
    return (await fs.lstat(assetPath(folder, id))).isFile();
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return false;
    throw error;
  }
}

/** Removes eligible uploads with no remaining body reference, updating the index in place.
 * @throws Filesystem errors when an eligible asset cannot be removed. */
export async function collectAssets(
  folder: string,
  index: ThemeIndex,
  fs: FileStoreFs,
  {
    bodies,
    candidates,
    cutoff,
  }: { bodies: { body: string }[]; candidates: string[]; cutoff: number },
): Promise<void> {
  const referenced = new Set(bodies.flatMap(({ body }) => themeAssetIds(body)));
  for (const id of candidates) {
    const asset = index.assets[id];
    if (asset && asset.addedAt <= cutoff && !referenced.has(id)) {
      await remove(assetPath(folder, id), fs);
      delete index.assets[id];
    }
  }
}

/** Refuses font references absent from the index or disk in their original body order.
 * @throws ThemeAssetMissingError with every missing font id.
 * @throws Filesystem errors when checking an uploaded font fails. */
export async function requireAssets(
  folder: string,
  index: ThemeIndex,
  fs: FileStoreFs,
  ids: string[],
): Promise<void> {
  const missing: string[] = [];
  for (const id of ids)
    if (!isAssetId(id) || !index.assets[id] || !(await assetExists(folder, id, fs)))
      missing.push(id);
  if (missing.length) throw new ThemeAssetMissingError(missing);
}
