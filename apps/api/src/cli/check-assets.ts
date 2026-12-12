/** Confirms the editor build is on disk before a local server starts serving it. */
import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { UsageError } from './args';

/**
 * Checks that `path` holds a readable editor `index.html`.
 * @throws {UsageError} When the file is missing or unreadable, with the original error as cause.
 */
export async function checkAssets(path: string): Promise<void> {
  try {
    await access(join(path, 'index.html'), constants.R_OK);
  } catch (error) {
    throw new UsageError(
      `Editor files not found at ${path}. Run bun run build or set OPENSTUDIO_ASSETS.`,
      { cause: error },
    );
  }
}
