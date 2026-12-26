/** Publishing after the operator moved storage, for example from the server's disk to a bucket. */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { diskPublications } from '../../../src/file-store/publications';
import { createLogger } from '../../../src/logging';
import { recoverFiles } from '../../../src/publish/journal';
import { noteStorageLocation } from '../../../src/publish/location';
import { tempFolder } from '../../helpers/temp-folder';
import { fixture, result } from './publication-fixture';

let f: Awaited<ReturnType<typeof fixture>>;
beforeEach(async () => {
  f = await fixture();
});
afterEach(() => f.close());

/** Empty storage of its own, as a new bucket or prefix is. */
function emptyStorage() {
  const folder = tempFolder('openstudio-moved-');
  mkdirSync(join(folder, '.openstudio/tmp'), { recursive: true });
  return diskPublications(folder);
}

/** Restarts the server on this storage, as main.ts does: note the location, then recover. */
async function startOn(location: string, storage: ReturnType<typeof emptyStorage>) {
  Object.assign(f.storage, storage);
  const logger = createLogger('silent');
  noteStorageLocation(f.db, location, logger);
  await recoverFiles({ db: f.db, storage: f.storage }, logger);
  f.restart();
}

/** The status of every file a published page and its font styles load, by its path. */
async function loadedBy(url: string) {
  const page = await (await f.readerGet(url)).text();
  const loads = /<(?:link rel="stylesheet" href|script type="module" src|img src)="([^"]+)"/g;
  const urls = [...page.matchAll(loads)].map(([, address]) => address);
  const styles = urls.find((address) => address.endsWith('/fonts/fonts.css')) ?? '';
  const css = await (await f.readerGet(styles)).text();
  for (const [, font] of css.matchAll(/url\("?([^")]+)"?\)/g))
    urls.push(new URL(font, styles).href);
  const kinds = { runtime: 0, font: 0 };
  const missing: string[] = [];
  for (const address of urls) {
    if (address.includes('/runtime/')) kinds.runtime++;
    if (address.endsWith('.woff2')) kinds.font++;
    if ((await f.readerGet(address)).status !== 200) missing.push(address);
  }
  return { loads: { runtime: kinds.runtime > 0, font: kinds.font > 0 }, missing };
}

const complete = { loads: { runtime: true, font: true }, missing: [] };

test('a chart published after a move brings its runtime and fonts, and moving back keeps working', async () => {
  const [disk, bucket] = [emptyStorage(), emptyStorage()];
  await startOn('disk', disk);
  const first = await result(await f.publish(0));
  expect(await loadedBy(first.url ?? '')).toEqual(complete);
  await startOn('bucket', bucket);
  const second = await result(await f.publish(1));
  expect(await loadedBy(second.url ?? '')).toEqual(complete);
  await startOn('disk', disk);
  const third = await result(await f.publish(2));
  expect(await loadedBy(third.url ?? '')).toEqual(complete);
});

test('a failed publication after an upgrade leaves the runtime live charts already load', async () => {
  const disk = emptyStorage();
  await startOn('disk', disk);
  const { url } = await result(await f.publish(0));
  // Rows from a version that didn't record where files were.
  f.db.run("UPDATE publish_object SET location = ''");
  const { put } = f.storage;
  f.storage.put = async () => {
    // One lost upload, after which the rollback itself succeeds.
    f.storage.put = put;
    throw new Error('offline');
  };
  expect((await f.publish(1)).status).toBe(503);
  expect(await loadedBy(url ?? '')).toEqual(complete);
});

test('a deletion that failed before a move waits for its own storage', async () => {
  const [disk, bucket] = [emptyStorage(), emptyStorage()];
  await startOn('disk', disk);
  const { url } = await result(await f.publish(0));
  const pinned = `${new URL(url ?? '').pathname.slice('/p/'.length)}v/1/index.html`;
  const { remove } = f.storage;
  f.storage.remove = async () => {
    throw new Error('offline');
  };
  await f.request(`${f.path}?expectedVersion=1`, f.admin, { method: 'DELETE' });
  f.storage.remove = remove;
  expect(await disk.read(pinned)).not.toBeNull();
  await startOn('bucket', bucket);
  expect(await disk.read(pinned)).not.toBeNull();
  await startOn('disk', disk);
  expect(await disk.read(pinned)).toBeNull();
});
