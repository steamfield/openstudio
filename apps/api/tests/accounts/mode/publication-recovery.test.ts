/** Faults at the object boundary must not make a client guess which version is live. */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { serializeProject } from '@openstudio/core/project';
import { purgeUrls } from '../../../src/publish/purge';
import { PublicationStorageError } from '../../../src/publish/s3';
import { fixture, result } from './publication-fixture';

let f: Awaited<ReturnType<typeof fixture>>;
beforeEach(async () => {
  f = await fixture();
});
afterEach(() => f.close());

async function edit() {
  const changed = {
    ...f.project,
    spec: { ...f.project.spec, chrome: { ...f.project.spec.chrome, title: 'Correction' } },
  };
  return f.store.put({ meta: f.meta, body: serializeProject(changed) });
}

test('a save during immutable uploads aborts and erases only the attempted edition', async () => {
  const first = await result(await f.publish(0));
  const put = f.storage.put;
  let saved = false;
  f.storage.put = async (file) => {
    await put(file);
    if (file.cache === 'version' && !saved) {
      saved = true;
      await edit();
    }
  };
  const response = await f.publish(1);
  expect([response.status, (await response.json()).error.code]).toEqual([
    412,
    'precondition_failed',
  ]);
  const prefix = new URL(first.url ?? '').pathname.slice('/p/'.length);
  expect(await f.storage.read(`${prefix}v/2/index.html`)).toBeNull();
  expect(await result(await f.request(f.path))).toEqual({ ...first, changed: true });
});

test('a failed stable page swap rolls the image back and logs a safe, correlated failure', async () => {
  const first = await result(await f.publish(0));
  const image = `${first.url}fallback.png`;
  const before = await (await f.readerGet(image)).arrayBuffer();
  const meta = await edit();
  const put = f.storage.put;
  let interrupted = false;
  f.storage.put = async (file) => {
    if (file.cache === 'stable' && file.key.endsWith('index.html') && !interrupted) {
      interrupted = true;
      throw new Error('PRIVATE STORAGE ERROR');
    }
    await put(file);
  };
  const response = await f.publish(1, meta.revision);
  const { error } = await response.json();
  expect([response.status, error.code]).toEqual([503, 'publish_failed']);
  expect(await (await f.readerGet(image)).arrayBuffer()).toEqual(before);
  expect(await result(await f.request(f.path))).toEqual({ ...first, changed: true });
  expect(f.logs).toEqual([
    expect.objectContaining({
      level: 'error',
      reason: 'publish_failed',
      requestId: error.requestId,
    }),
  ]);
  expect(JSON.stringify([f.logs, error])).not.toContain('PRIVATE STORAGE ERROR');
  expect((await result(await f.publish(1, meta.revision))).version).toBe(2);
});

test('a bucket failure is logged with what the bucket refused, and the author sees no detail', async () => {
  const cause = Object.assign(new Error('withheld'), { name: 'TimeoutError', code: 'ETIMEDOUT' });
  f.storage.put = async () => {
    throw new PublicationStorageError('Publication storage found no credentials for the write', {
      cause,
    });
  };
  const { error } = await (await f.publish(0)).json();
  expect(f.logs).toEqual([
    {
      level: 'error',
      time: expect.any(String),
      requestId: error.requestId,
      reason: 'publish_failed',
      storage: 'Publication storage found no credentials for the write',
      causeName: 'TimeoutError',
      causeCode: 'ETIMEDOUT',
      msg: 'Publication failed',
    },
  ]);
  expect(JSON.stringify(error)).not.toContain('credentials');
});

test('a missing build gives a logged render failure without leaking the resource or chart', async () => {
  f.embedded.delete('/embed/files.json');
  const response = await f.publish(0);
  const { error } = await response.json();
  expect([response.status, error.code]).toEqual([422, 'publish_render']);
  expect(f.logs).toEqual([
    expect.objectContaining({
      level: 'error',
      reason: 'publish_render',
      requestId: error.requestId,
    }),
  ]);
  expect(JSON.stringify(f.logs)).not.toContain('files.json');
});

test('pending purge and deletion do not block takedown, republication or the replacement image', async () => {
  const first = await result(await f.publish(0));
  const remove = f.storage.remove;
  f.storage.remove = async () => {
    throw new Error('offline');
  };
  f.storage.purge = async () => {
    throw new Error('bad token');
  };
  const taken = await result(
    await f.request(`${f.path}?expectedVersion=1`, f.admin, { method: 'DELETE' }),
  );
  expect(taken).toMatchObject({ published: false, versions: [] });
  expect((await f.readerGet(first.versions[0].url)).status).toBe(404);
  expect(f.logs).toContainEqual(
    expect.objectContaining({
      level: 'warn',
      kind: 'Error',
      msg: 'Publication cleanup is pending',
    }),
  );
  f.restart();
  const second = await result(await f.publish(1));
  expect(second).toMatchObject({ version: 2, url: first.url, published: true });
  f.storage.remove = remove;
  const third = await result(await f.publish(2));
  expect(third.version).toBe(3);
  expect((await f.readerGet(`${first.url}fallback.png`)).status).toBe(200);
  expect(
    await f.storage.read(`${new URL(first.versions[0].url).pathname.slice(3)}index.html`),
  ).toBeNull();
  delete f.storage.purge;
  f.logs.length = 0;
  expect((await result(await f.publish(3))).version).toBe(4);
  expect((await result(await f.publish(4))).version).toBe(5);
  expect(f.logs.map((record) => record.msg)).toEqual([
    'Cache purge disabled. Cached files will expire normally.',
  ]);
});

test('the twenty newest numbered editions remain readable and the shared runtime is retained', async () => {
  const first = await result(await f.publish(0));
  let live = first;
  for (let version = 1; version <= 20; version++) live = await result(await f.publish(version));
  expect(live.versions.map((v) => v.version)).toEqual(Array.from({ length: 20 }, (_, i) => 21 - i));
  expect((await f.readerGet(first.versions[0].url)).status).toBe(404);
  expect((await f.readerGet(`${first.url}v/2/`)).status).toBe(200);
  expect(
    await (await f.readerGet(`${f.site.origin}/p/runtime/${f.runtime}/runtime.js`)).text(),
  ).toBe('runtime/runtime.js');
}, 30000);

test('takedown purges every edition and both forms of the reader URL', async () => {
  const first = await result(await f.publish(0));
  const urls: string[] = [];
  f.storage.purge = async (keys) => {
    urls.push(...purgeUrls(`${f.site.origin}/p/`, keys));
  };
  await result(await f.request(`${f.path}?expectedVersion=1`, f.admin, { method: 'DELETE' }));
  expect(urls.sort()).toEqual(
    [
      '',
      'index.html',
      'embed.js',
      'fallback.png',
      'v/1/',
      'v/1/index.html',
      'v/1/fallback.png',
      'v/1/fonts/fonts.css',
    ]
      .map((path) => first.url + path)
      .sort(),
  );
});

test('a missing stable index cannot prevent takedown of the numbered files', async () => {
  const first = await result(await f.publish(0));
  const key = `${new URL(first.url ?? '').pathname.slice(3)}index.html`;
  await f.storage.remove(key);
  const down = await result(
    await f.request(`${f.path}?expectedVersion=1`, f.admin, { method: 'DELETE' }),
  );
  expect(down).toMatchObject({ published: false, versions: [] });
  expect((await f.readerGet(first.versions[0].url)).status).toBe(404);
  expect(await (await f.readerGet(first.url ?? '')).text()).toContain('no longer available');
});

test('disk readers see the committed edition until all its replacements are public', async () => {
  const first = await result(await f.publish(0));
  const live = first.url ?? '';
  const before = await (await f.readerGet(live)).text();
  const put = f.storage.put;
  let during = '';
  f.storage.put = async (file) => {
    await put(file);
    if (file.cache === 'stable' && file.key.endsWith('index.html'))
      during = await (await f.readerGet(live)).text();
  };
  const second = await result(await f.publish(1));
  expect(during === before).toBe(true);
  expect(await (await f.readerGet(live)).text()).toEqual(
    await (await f.readerGet(second.versions[0].url)).text(),
  );
});

test('a save during the final swap cannot strand a visible index without its files', async () => {
  await f.publish(0);
  const put = f.storage.put;
  f.storage.put = async (file) => {
    await put(file);
    if (file.cache === 'stable' && file.key.endsWith('/index.html')) await edit();
  };
  const live = await result(await f.publish(1));
  expect([live.version, (await f.readerGet(live.versions[0].url)).status]).toEqual([2, 200]);
  expect(await result(await f.request(f.path))).toEqual({ ...live, changed: true });
});
