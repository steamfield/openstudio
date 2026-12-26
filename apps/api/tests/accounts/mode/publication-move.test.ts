/** Publishing after the operator moved storage, for example from the server's disk to a bucket. */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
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

describe('a chart published on the disk before the server moved to a bucket', () => {
  const CDN = 'https://cdn.example.org/';
  let bucket: ReturnType<typeof emptyStorage>;
  let embedded: string;

  beforeEach(async () => {
    const logger = createLogger('silent');
    noteStorageLocation(f.db, 'disk', logger);
    embedded = (await result(await f.publish(0))).url ?? '';
    bucket = emptyStorage();
    noteStorageLocation(f.db, 'bucket', logger);
    f.useBucket(CDN, bucket);
  });

  /** What a reader who follows an article's old address gets. */
  async function atOldAddress(path = '') {
    const response = await f.readerGet(`${embedded}${path}`);
    return { status: response.status, location: response.headers.get('location') };
  }
  const served = { status: 200, location: null };
  const folder = () => `c/${new URL(embedded).pathname.split('/').at(-2)}/`;

  test('keeps its address, runtime and fonts', async () => {
    expect(await loadedBy(embedded)).toEqual(complete);
    expect(await result(await f.request(f.path))).toMatchObject({
      url: embedded,
      versions: [{ version: 1, url: `${embedded}v/1/` }],
    });
  });

  test('keeps answering while its correction uploads to the bucket', async () => {
    const seen: unknown[] = [];
    const { put } = bucket;
    bucket.put = async (file) => {
      seen.push(await atOldAddress());
      return put(file);
    };
    await result(await f.publish(1));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen).toEqual(seen.map(() => served));
  });

  test('sends its old address to the bucket once it is published again', async () => {
    const corrected = await result(await f.publish(1));
    expect(corrected).toMatchObject({
      url: `${CDN}${folder()}`,
      versions: [
        { version: 2, url: `${CDN}${folder()}v/2/` },
        { version: 1, url: `${embedded}v/1/` },
      ],
    });
    expect(await atOldAddress()).toEqual({ status: 302, location: `${CDN}${folder()}` });
    expect(await atOldAddress('embed.js')).toEqual({
      status: 302,
      location: `${CDN}${folder()}embed.js`,
    });
    expect(await loadedBy(`${embedded}v/1/`)).toEqual(complete);
  });

  test('is gone from its old address once it is taken down', async () => {
    expect(await atOldAddress('v/1/')).toEqual(served);
    await result(await f.request(`${f.path}?expectedVersion=1`, f.admin, { method: 'DELETE' }));
    expect(await atOldAddress()).toEqual({ status: 302, location: `${CDN}${folder()}` });
    expect(await atOldAddress('v/1/')).toEqual({ status: 404, location: null });
    const page = await bucket.read(`${folder()}index.html`);
    const text = new TextDecoder().decode(page ?? undefined);
    expect(text).toContain('no longer available');
    const [, script] = /<script type="module" src="([^"]+)"/.exec(text) ?? [];
    expect(script).toStartWith(`${CDN}runtime/`);
    expect(await bucket.read(script.slice(CDN.length))).not.toBeNull();
  });

  describe('and moved back to the disk', () => {
    const moveBack = () => {
      noteStorageLocation(f.db, 'disk', createLogger('silent'));
      f.useDisk();
    };
    const atBucket = () => ({ status: 302, location: `${CDN}${folder()}` });

    test('stays down when it was taken down in between', async () => {
      await result(await f.request(`${f.path}?expectedVersion=1`, f.admin, { method: 'DELETE' }));
      moveBack();
      expect(await atOldAddress()).toEqual(atBucket());
      expect(await atOldAddress('v/1/')).toEqual({ status: 404, location: null });
    });

    test('keeps its loader when it is taken down on the disk', async () => {
      await result(await f.publish(1));
      moveBack();
      await result(await f.request(`${f.path}?expectedVersion=2`, f.admin, { method: 'DELETE' }));
      expect(await (await f.readerGet(embedded)).text()).toContain('no longer available');
      expect(await atOldAddress('embed.js')).toEqual(served);
    });

    test('keeps its correction when it was published again in between', async () => {
      await result(await f.publish(1));
      moveBack();
      expect(await atOldAddress()).toEqual(atBucket());
      expect(await result(await f.request(f.path))).toMatchObject({
        url: `${CDN}${folder()}`,
        versions: [
          { version: 2, url: `${CDN}${folder()}v/2/` },
          { version: 1, url: `${embedded}v/1/` },
        ],
      });
    });
  });

  test('follows a correction to the bucket it is in after a second move', async () => {
    await result(await f.publish(1));
    noteStorageLocation(f.db, 'second bucket', createLogger('silent'));
    f.useBucket('https://second.example.org/', emptyStorage());
    expect(await atOldAddress()).toEqual({ status: 302, location: `${CDN}${folder()}` });
  });
});

test('upgrading and moving to a bucket in one restart keeps charts on the disk readable', async () => {
  const { url } = await result(await f.publish(0));
  // As a version that didn't record locations left them.
  f.db.run("UPDATE publish_object SET location = ''");
  noteStorageLocation(f.db, 'bucket', createLogger('silent'));
  f.useBucket('https://cdn.example.org/', emptyStorage());
  expect(await loadedBy(url ?? '')).toEqual(complete);
  expect((await result(await f.request(f.path))).url).toBe(url);
});

test('upgrading a server that already moved to a bucket leaves its takedown in place', async () => {
  const { url } = await result(await f.publish(0));
  const bucket = emptyStorage();
  f.useBucket('https://cdn.example.org/', bucket);
  await result(await f.request(`${f.path}?expectedVersion=1`, f.admin, { method: 'DELETE' }));
  // As a version that recorded neither locations nor where a takedown was written left them.
  f.db.run("UPDATE publish_object SET location = ''");
  f.db.prepare('UPDATE chart_publish SET url = ?').run(url ?? '');
  noteStorageLocation(f.db, 'bucket', createLogger('silent'));
  const old = await f.readerGet(url ?? '');
  expect([old.status, old.headers.get('location')]).toEqual([
    302,
    `https://cdn.example.org${new URL(url ?? '').pathname.slice('/p'.length)}`,
  ]);
});
