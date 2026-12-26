/** Finds the server that is running for a folder, trusting only one that names the folder itself. */
import { realpath, stat } from 'node:fs/promises';
import { hasCode } from '../file-store/io';
import { HEALTH_PATH } from '../paths';
import type { ServerProcesses } from './processes';
import { readServerRecord, type ServerRecord } from './server-record';

const HEALTH_TIMEOUT_MS = 2_000;

/** The named chart folder isn't there. */
export class MissingFolderError extends Error {
  override name = 'MissingFolderError';
  constructor(folder: string, cause: unknown) {
    super(`The chart folder ${folder} does not exist. Choose an existing folder.`, { cause });
  }
}

/**
 * Resolves an existing folder to its real path.
 * @throws {MissingFolderError} When there is no folder at that path.
 * @throws Other filesystem errors when it cannot be inspected.
 */
export async function existingFolder(folder: string): Promise<string> {
  try {
    const root = await realpath(folder);
    if ((await stat(root)).isDirectory()) return root;
  } catch (error) {
    if (!hasCode(error, 'ENOENT') && !hasCode(error, 'ENOTDIR')) throw error;
    throw new MissingFolderError(folder, error);
  }
  throw new MissingFolderError(folder, undefined);
}

/**
 * The folder's record, once its process runs and its address answers for this folder.
 * @param folder - The folder's real path.
 * @returns Null when the record is missing, damaged or stale, or its server has another folder.
 * @throws Filesystem errors when an existing record cannot be read.
 */
export async function answeringServer(
  folder: string,
  processes: Pick<ServerProcesses, 'fetch' | 'isRunning'>,
): Promise<ServerRecord | null> {
  const record = await readServerRecord(folder);
  if (!record || !processes.isRunning(record.pid)) return null;
  // The server's own answer decides: a copied folder brings the original's record along.
  return (await folderServedAt(record.url, processes)) === folder ? { ...record, folder } : null;
}

/** The folder a server says it serves, or null when nothing there says so in time. */
async function folderServedAt(
  url: string,
  processes: Pick<ServerProcesses, 'fetch'>,
): Promise<string | null> {
  try {
    const response = await processes.fetch(`${url}${HEALTH_PATH}`, {
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      redirect: 'error',
    });
    const health: unknown = await response.json();
    if (typeof health !== 'object' || health === null || !('folder' in health)) return null;
    return typeof health.folder === 'string' ? health.folder : null;
  } catch {
    // A refused connection, a timeout and a page that isn't JSON all mean the same thing here:
    // another program, or nothing, is at the recorded address.
    return null;
  }
}
