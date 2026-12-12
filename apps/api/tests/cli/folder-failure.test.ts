/** Folder startup failures become one corrective refusal, or pass through untouched. */
import { afterEach, expect, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StoreFullError } from '@openstudio/library/errors';
import { UsageError } from '../../src/cli/args';
import { folderFailure } from '../../src/cli/folder-failure';
import { createFileStore } from '../../src/file-store/file-store';

const folders: string[] = [];
afterEach(async () => {
  for (const folder of folders.splice(0)) {
    await chmod(join(folder, 'charts'), 0o700).catch(() => undefined);
    await rm(folder, { recursive: true, force: true });
  }
});

const FOLDER = '/author/charts';
const WRITE = `Cannot write to ${FOLDER}. Choose a folder you can write to.`;
const READ = `Cannot read ${FOLDER}/charts. Fix its permissions.`;

/** An error shaped as Node's filesystem calls raise them. */
function systemError(code: string, syscall: string): Error {
  return Object.assign(new Error(`${code}: ${syscall} '${FOLDER}'`), { code, syscall });
}

/** What `folderFailure` threw for `error`: its type, message and whether it kept the cause. */
function refusalFor(error: unknown, folder = FOLDER) {
  try {
    folderFailure(folder, error);
  } catch (thrown) {
    if (thrown === error) return { rethrown: true };
    if (!(thrown instanceof UsageError)) throw thrown;
    return { name: thrown.name, message: thrown.message, keepsCause: thrown.cause === error };
  }
  throw new Error('folderFailure returned instead of throwing.');
}

test.each([
  [
    'a full store',
    new StoreFullError('The disk quota was exhausted'),
    `The chart folder ${FOLDER} is full. Free some space and start again.`,
  ],
  ['EACCES reading the charts', systemError('EACCES', 'scandir'), READ],
  ['EPERM reading the charts', systemError('EPERM', 'scandir'), READ],
  ['EACCES creating a folder', systemError('EACCES', 'mkdir'), WRITE],
  ['EPERM opening a file', systemError('EPERM', 'open'), WRITE],
  ['a read-only filesystem', systemError('EROFS', 'mkdir'), WRITE],
  ['a file where the folder should be', systemError('ENOTDIR', 'mkdir'), WRITE],
])('%s becomes the corrective refusal and keeps its cause', (_, error, message) => {
  expect(refusalFor(error)).toEqual({ name: 'UsageError', message, keepsCause: true });
});

test.each([
  ['a missing path', systemError('ENOENT', 'scandir')],
  ['an I/O error reading the charts', systemError('EIO', 'scandir')],
  ['a plain error', new Error('Unexpected index shape')],
  ['a thrown string', 'not an error'],
])('%s is rethrown as it is', (_, error) => {
  expect(refusalFor(error)).toEqual({ rethrown: true });
});

test('a charts folder the store cannot list becomes the read refusal for that folder', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-folder-failure-'));
  folders.push(folder);
  await mkdir(join(folder, 'charts'), { mode: 0o300 });
  const failure = await createFileStore(folder, { now: Date.now }).then(
    async (store) => {
      await store.close();
      return undefined;
    },
    (error: unknown) => error,
  );
  expect(refusalFor(failure, folder)).toEqual({
    name: 'UsageError',
    message: `Cannot read ${folder}/charts. Fix its permissions.`,
    keepsCause: true,
  });
});
