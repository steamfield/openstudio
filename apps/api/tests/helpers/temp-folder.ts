/** One temporary folder per test, removed when the test finishes. */

import { onTestFinished } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { chmod, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Creates a folder named with `prefix` and registers its recursive removal with
 * `onTestFinished`, which runs after the test's `afterEach` hooks. A store or process closed in
 * an `afterEach` is therefore closed before its folder goes. A tree the test made unreadable or
 * read-only is made writable again before it is removed. Call it inside a test or a per-test
 * hook; a folder made in `beforeAll` needs its own `afterAll`.
 * @param prefix Start of the folder name, for example `openstudio-files-`.
 * @param parent Folder to create it in; defaults to the OS temp folder.
 * @returns The absolute path of the new, empty folder.
 */
export function tempFolder(prefix: string, parent = tmpdir()): string {
  const folder = mkdtempSync(join(parent, prefix));
  onTestFinished(() => removeFolder(folder));
  return folder;
}

async function removeFolder(folder: string): Promise<void> {
  try {
    await rm(folder, { recursive: true, force: true });
  } catch {
    // Bun reports a folder it could not read or empty as ENOTEMPTY rather than EACCES, so any
    // first failure gets one retry after access is restored; a second failure is thrown.
    await restoreAccess(folder);
    await rm(folder, { recursive: true, force: true });
  }
}

/** Gives the owner full access to every folder under `folder`, so a test's chmod cannot block removal. */
async function restoreAccess(folder: string): Promise<void> {
  await chmod(folder, 0o700);
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (entry.isDirectory()) await restoreAccess(join(folder, entry.name));
  }
}
