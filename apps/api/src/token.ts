/** Persists 32 random bytes as 64 lowercase hex characters with owner-only permissions. */
import { randomBytes } from 'node:crypto';
import { chmod, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function readOrCreateToken(folder: string): Promise<string> {
  const dir = join(folder, '.openstudio');
  await mkdir(dir, { recursive: true });
  const path = join(dir, 'token');
  try {
    const token = (await readFile(path, 'utf8')).trim();
    if (/^[a-f0-9]{64}$/.test(token)) {
      if (((await stat(path)).mode & 0o177) !== 0) await chmod(path, 0o600);
      return token;
    }
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
  }
  const token = randomBytes(32).toString('hex');
  const temporary = join(dir, `.token-${randomBytes(16).toString('hex')}`);
  try {
    await writeFile(temporary, token, { flag: 'wx', mode: 0o600 });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
  return token;
}
