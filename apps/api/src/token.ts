/** Persists the folder's bearer token with owner-only file permissions. */
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function readOrCreateToken(folder: string): Promise<string> {
  const dir = join(folder, '.openstudio');
  await mkdir(dir, { recursive: true });
  const path = join(dir, 'token');
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
  }
  const token = randomBytes(32).toString('hex');
  try {
    await writeFile(path, token, { flag: 'wx', mode: 0o600 });
    return token;
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'EEXIST') throw error;
    return readFile(path, 'utf8');
  }
}
