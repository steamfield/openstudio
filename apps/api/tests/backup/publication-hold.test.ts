/** A backup must capture the edition in its database even if a correction is queued. */
import { expect, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { createBackups } from '../../src/backup';
import { diskPublications } from '../../src/file-store/publications';
import { publicationWriter } from '../../src/publish/writer';
import { diskAccounts, fixture, NOW } from './backup.test-support';

test('publication writes wait until the backup finishes copying its public files', async () => {
  const { folder, store, directory } = await fixture();
  const { db } = await diskAccounts(folder);
  const publications = publicationWriter();
  const storage = diskPublications(folder);
  const key = 'c/123456789A/index.html';
  const write = (contents: string) =>
    publications.hold(() =>
      storage.put({ key, contents, cache: 'stable', contentType: 'text/html' }),
    );
  await write('Edition one');
  const order: string[] = [];
  let correction: Promise<unknown> | undefined;
  const backups = createBackups({
    folder,
    directory,
    store,
    db,
    publications,
    version: 'test',
    now: () => NOW,
    fs: {
      ...fs,
      chmod: async (path, mode) => {
        if (String(path).endsWith(key))
          correction = write('Edition two').then(() => order.push('publish'));
        await fs.chmod(path, mode);
      },
      rename: async (source, target) => {
        await fs.rename(source, target);
        order.push('backup');
      },
    },
  });
  const snapshot = await backups.take();
  await correction;
  expect(order).toEqual(['backup', 'publish']);
  expect(await fs.readFile(join(snapshot.path, '.openstudio/published', key), 'utf8')).toBe(
    'Edition one',
  );
  expect(await storage.read(key)).toEqual(new TextEncoder().encode('Edition two'));
});
