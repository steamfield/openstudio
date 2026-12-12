/** Chooses the shared editor token a local or public server starts with. */
import { join } from 'node:path';
import { readOrCreateToken } from '../token';
import { type LocalArgs, UsageError } from './args';

/**
 * Returns no shared token in accounts mode, OPENSTUDIO_TOKEN when set, or the folder's token,
 * creating that one on first start.
 * @returns An empty string in accounts mode, where each member signs in instead.
 * @throws {UsageError} When the folder token cannot be read or created, with the original error as cause.
 */
export async function localToken(
  args: Pick<LocalArgs, 'accounts' | 'tokenValue'>,
  folder: string,
): Promise<string> {
  if (args.accounts) return '';
  if (args.tokenValue !== undefined) return args.tokenValue;
  try {
    return await readOrCreateToken(folder);
  } catch (error) {
    throw new UsageError(
      `Cannot read ${join(folder, '.openstudio/token')}. Delete it or fix its permissions.`,
      { cause: error },
    );
  }
}
