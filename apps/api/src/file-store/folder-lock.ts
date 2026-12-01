import { randomUUID } from 'node:crypto';
import * as nodeFs from 'node:fs/promises';
import { link, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { hasCode, remove } from './io';

export interface FolderLock {
  release(): Promise<void>;
}

export class FolderLockedError extends Error {
  override name = 'FolderLockedError';

  constructor(readonly pid: number) {
    super(`Another OpenStudio is using this folder (process ${pid}). Stop it first.`);
  }
}

export async function takeFolderLock(
  folder: string,
  options: { pid: number; hostname: string; isRunning: (pid: number) => boolean },
): Promise<FolderLock> {
  await mkdir(join(folder, '.openstudio'), { recursive: true });
  const path = join(folder, '.openstudio/lock');
  const text = JSON.stringify({ pid: options.pid, hostname: options.hostname });
  for (;;) {
    try {
      await claimLock(path, text);
      break;
    } catch (error) {
      if (!hasCode(error, 'EEXIST')) throw error;
    }
    const existing = await readLock(path);
    if (liveLock(existing, options)) throw new FolderLockedError(existing.pid);
    await remove(path, nodeFs);
  }
  return {
    async release() {
      try {
        if ((await readFile(path, 'utf8')) === text) await unlink(path);
      } catch (error) {
        if (!hasCode(error, 'ENOENT')) throw error;
      }
    },
  };
}

function liveLock(
  value: unknown,
  options: { pid: number; hostname: string; isRunning: (pid: number) => boolean },
): value is { pid: number } {
  return (
    isPlainObject(value) &&
    typeof value.pid === 'number' &&
    Number.isSafeInteger(value.pid) &&
    value.pid > 0 &&
    value.hostname === options.hostname &&
    value.pid !== options.pid &&
    options.isRunning(value.pid)
  );
}

async function readLock(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (hasCode(error, 'ENOENT') || error instanceof SyntaxError) return null;
    throw error;
  }
}

/** Publish complete lock contents exclusively; another starter never sees an empty lock. */
async function claimLock(path: string, text: string): Promise<void> {
  const temporary = `${path}-${randomUUID()}`;
  try {
    await writeFile(temporary, text, { flag: 'wx' });
    await link(temporary, path);
  } finally {
    await remove(temporary, nodeFs);
  }
}
