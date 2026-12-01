import { randomUUID } from 'node:crypto';
import * as nodeFs from 'node:fs/promises';
import { join } from 'node:path';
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
    if (hasCode(error, 'ENOSPC'))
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
  text: string,
  fs: FileStoreFs = nodeFs,
): Promise<void> {
  await withSpaceError(async () => {
    const temporary = join(folder, '.openstudio/tmp', randomUUID());
    try {
      await fs.writeFile(temporary, text, { flag: 'wx' });
      await fs.rename(temporary, path);
    } finally {
      await remove(temporary, fs);
    }
  });
}
