/** The shared token: none in accounts mode, OPENSTUDIO_TOKEN first, else the folder's own. */
import { afterEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { UsageError } from '../../src/cli/args';
import { localToken } from '../../src/cli/local-token';

const folders: string[] = [];
afterEach(async () => {
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});

const STORED = 'a'.repeat(64);
const FROM_ENV = 'b'.repeat(64);

/** A folder whose `.openstudio/token` holds `STORED`, written with `mode`. */
async function folderWithToken(mode = 0o600) {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-local-token-'));
  folders.push(folder);
  await mkdir(join(folder, '.openstudio'));
  await writeFile(join(folder, '.openstudio/token'), STORED, { mode });
  return folder;
}

test('the folder token is the shared token when OPENSTUDIO_TOKEN is unset', async () => {
  expect(await localToken({}, await folderWithToken())).toBe(STORED);
});

test('OPENSTUDIO_TOKEN wins over the folder token', async () => {
  expect(await localToken({ tokenValue: FROM_ENV }, await folderWithToken())).toBe(FROM_ENV);
});

test('accounts mode has no shared token and leaves the folder token alone', async () => {
  const folder = await folderWithToken(0o000);
  expect(await localToken({ accounts: { secret: 'signing' }, tokenValue: FROM_ENV }, folder)).toBe(
    '',
  );
  expect(await readdir(join(folder, '.openstudio'))).toEqual(['token']);
});

test('an unreadable folder token is refused with the corrective line and keeps its cause', async () => {
  const folder = await folderWithToken(0o000);
  const refusal = await localToken({}, folder).then(
    (token) => ({ token }),
    (error: unknown) => {
      if (!(error instanceof UsageError)) throw error;
      return { message: error.message, hasCause: error.cause instanceof Error };
    },
  );
  expect(refusal).toEqual({
    message: `Cannot read ${folder}/.openstudio/token. Delete it or fix its permissions.`,
    hasCause: true,
  });
});
