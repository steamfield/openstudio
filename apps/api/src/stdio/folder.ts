/** Resolves the configured folder from the client's current checkout without creating anything. */
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Server } from '@modelcontextprotocol/server';
import { FOLDER_SETTINGS_FILE } from '@openstudio/library/folder-settings';
import { ServerStartError } from '../background/ensure';
import type { FileAccess } from './command';

async function exists(path: string, files: FileAccess) {
  try {
    await files.stat(path);
    return true;
  } catch (cause) {
    if (
      cause instanceof Error &&
      'code' in cause &&
      (cause.code === 'ENOENT' || cause.code === 'ENOTDIR')
    )
      return false;
    throw new ServerStartError(`Cannot check ${path}. Check the folder permissions.`, { cause });
  }
}

async function checkout(directory: string, files: FileAccess) {
  for (let here = directory; ; here = dirname(here)) {
    // Worktrees have a .git file, ordinary checkouts a directory.
    if (await exists(join(here, '.git'), files)) return here;
    if (dirname(here) === here) return directory;
  }
}

async function clientDirectory(server: Server, cwd: string) {
  if (!server.getClientCapabilities()?.roots) return cwd;
  try {
    const { roots } = await server.listRoots();
    return roots.length ? fileURLToPath(roots[0].uri) : cwd;
  } catch (cause) {
    throw new ServerStartError(
      'Cannot read the client’s first root. Pass an absolute folder to openstudio mcp.',
      { cause },
    );
  }
}

/**
 * Keeps the roots until the client changes checkouts, sharing an outstanding lookup across calls.
 * @throws ServerStartError from the returned lookup when the root or folder is unavailable.
 */
export function folderLookup(server: Server, argument: string, cwd: string, files: FileAccess) {
  let directory: Promise<string> | undefined;
  server.setNotificationHandler('notifications/roots/list_changed', () => {
    directory = undefined;
  });
  return async () => {
    let folder = argument;
    if (!isAbsolute(folder)) {
      if (!directory) {
        const lookup = clientDirectory(server, cwd);
        directory = lookup;
        void lookup.catch(() => {
          if (directory === lookup) directory = undefined;
        });
      }
      folder = resolve(await checkout(await directory, files), argument);
    }
    if (!(await exists(join(folder, FOLDER_SETTINGS_FILE), files)))
      throw new ServerStartError(`No openstudio.json in ${folder}. Run openstudio init there.`);
    return folder;
  };
}
