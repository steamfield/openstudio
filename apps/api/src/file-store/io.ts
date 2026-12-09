import { randomUUID } from 'node:crypto';
import { constants, type Stats } from 'node:fs';
import * as nodeFs from 'node:fs/promises';
import { basename, join } from 'node:path';
import { StoreFullError } from '@openstudio/library/errors';
import type { FileStoreFs } from './file-store';

export function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

export async function remove(path: string, fs: FileStoreFs): Promise<void> {
  try {
    await fs.unlink(path);
  } catch (error) {
    if (!hasCode(error, 'ENOENT')) throw error;
  }
}

export async function withSpaceError<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (hasCode(error, 'ENOSPC') || hasCode(error, 'EDQUOT'))
      throw new StoreFullError('The chart folder is full. Free some space and try again.', {
        cause: error,
      });
    throw error;
  }
}

/** Every replacement is staged on the same filesystem as its destination. */
export async function atomicWrite(
  folder: string,
  path: string,
  text: string | Uint8Array,
  fs: FileStoreFs = nodeFs,
): Promise<Stats> {
  return withSpaceError(async () => {
    const temporary = join(folder, '.openstudio/tmp', `${basename(path)}-${randomUUID()}`);
    try {
      await fs.writeFile(temporary, text, { flag: 'wx' });
      const stat = await fs.lstat(temporary);
      await fs.rename(temporary, path);
      return stat;
    } finally {
      await remove(temporary, fs);
    }
  });
}

/** Opening with NOFOLLOW closes the lstat/read symlink-swap window. */
export async function readProjectText(path: string, fs: FileStoreFs): Promise<string | null> {
  try {
    return await fs.readFile(path, {
      encoding: 'utf8',
      flag: constants.O_RDONLY | constants.O_NOFOLLOW,
    });
  } catch (error) {
    if (hasCode(error, 'ELOOP')) return null;
    throw error;
  }
}
