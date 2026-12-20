/** Disk publication objects live inside the backed-up server state, never in the editor asset tree. */
import { constants } from 'node:fs';
import { lstat, mkdir, open, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { checkKey, type PublishStorage } from '../publish/storage';
import { atomicWrite, hasCode } from './io';

/** Inspect each parent, including the root, before walking through it.
 * @throws {Error} For symlinks, non-files, or filesystem failures.
 */
async function objectPath(folder: string, key: string, create: boolean): Promise<string> {
  checkKey(key);
  let path = folder;
  const parts = ['.openstudio', 'published', ...key.split('/')];
  for (const [index, segment] of parts.entries()) {
    path = join(path, segment);
    const leaf = index === parts.length - 1;
    if (create && !leaf) await ensureParent(path);
    await checkPath(path, leaf, create);
  }
  return path;
}

async function ensureParent(path: string) {
  try {
    await mkdir(path, { mode: 0o700 });
  } catch (error) {
    if (!hasCode(error, 'EEXIST')) throw error;
  }
}

async function checkPath(path: string, leaf: boolean, create: boolean) {
  try {
    const stat = await lstat(path);
    if (leaf ? !stat.isFile() : !stat.isDirectory()) throw new Error('Unsafe publication path');
  } catch (error) {
    if (!(leaf && create && hasCode(error, 'ENOENT'))) throw error;
  }
}

/** Stage replacements in the file store's private tmp directory and commit by rename. */
export function diskPublications(folder: string): PublishStorage {
  return {
    async read(key) {
      try {
        const file = await open(
          await objectPath(folder, key, false),
          constants.O_RDONLY | constants.O_NOFOLLOW,
        );
        try {
          return new Uint8Array(await file.readFile());
        } finally {
          await file.close();
        }
      } catch (error) {
        if (hasCode(error, 'ENOENT')) return null;
        throw error;
      }
    },
    async put(file) {
      await atomicWrite(folder, await objectPath(folder, file.key, true), file.contents);
    },
    async remove(key) {
      try {
        await unlink(await objectPath(folder, key, false));
      } catch (error) {
        if (!hasCode(error, 'ENOENT')) throw error;
      }
    },
  };
}
