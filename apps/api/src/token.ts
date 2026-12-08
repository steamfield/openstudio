/** The editor token: kept in the folder as 64 hex characters, and compared in constant time. */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { chmod, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Reads the folder token or creates it with private filesystem permissions.
 * @throws Filesystem errors when the token cannot be read, secured or written.
 */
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

/** Compares a presented token with the expected one without leaking where they differ. */
export function matchesToken(value: string | undefined, expected: Buffer): boolean {
  if (value === undefined) return false;
  const actual = Buffer.from(value);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Produces a SHA-256 hex digest so failure budgets never retain presented credentials. */
export function tokenDigest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
