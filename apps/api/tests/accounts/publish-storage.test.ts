/** A public reader must never follow a link out of the publication directory. */
import { afterEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { diskPublications } from '../../src/file-store/publications';
import { describePublishStorage } from './publish-storage-contract';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function setup() {
  const folder = await mkdtemp(join(tmpdir(), 'studio-published-'));
  roots.push(folder);
  await mkdir(join(folder, '.openstudio/tmp'), { recursive: true });
  return { folder, storage: diskPublications(folder) };
}
describePublishStorage(async () => (await setup()).storage);
test('refuses linked parent directories and files for public reads and mutations', async () => {
  const { folder, storage } = await setup();
  const base = join(folder, '.openstudio/published');
  const outside = join(folder, 'private');
  await writeFile(outside, 'secret');
  await mkdir(join(base, 'c'), { recursive: true });
  await symlink(folder, join(base, 'c', 'link'));
  await symlink(outside, join(base, 'c', 'private'));
  for (const key of ['c/link/private', 'c/private']) {
    await expect(storage.read(key)).rejects.toThrow('Unsafe publication path');
    await expect(
      storage.put({ key, contents: 'oops', cache: 'stable', contentType: 'text/plain' }),
    ).rejects.toThrow('Unsafe publication path');
    await expect(storage.remove(key)).rejects.toThrow('Unsafe publication path');
  }
  expect(await readFile(outside, 'utf8')).toEqual('secret');
});
