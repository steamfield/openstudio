import { afterEach, expect, spyOn, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { parseProject } from '@openstudio/core/project';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { ChartNotFoundError, StaleWriteError, StoreFullError } from '@openstudio/library/errors';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { createFileStore, type FileStore, type FileStoreFs } from '../../src/file-store/file-store';
import { readIndex } from '../../src/file-store/index-file';
import { tempFolder } from '../helpers/temp-folder';
import { reads, stats } from './fs-seam';

const stores: FileStore[] = [];
const releases: (() => void)[] = [];
const pending: Promise<unknown>[] = [];
const restores: (() => void)[] = [];
afterEach(async () => {
  for (const release of releases.splice(0)) release();
  for (const restore of restores.splice(0)) restore();
  await Promise.allSettled(pending.splice(0));
  for (const store of stores.splice(0)) await store.close();
});
async function temp() {
  const folder = tempFolder('openstudio-review-');
  return folder;
}
async function open(
  folder: string,
  options: { fs?: FileStoreFs; seed?: (store: ChartStore) => Promise<void> } = {},
) {
  const promise = createFileStore(folder, { now: () => 1000, ...options });
  pending.push(promise);
  const store = await promise;
  stores.push(store);
  return store;
}
const chart = (folder: string, id = 'chart-1') => join(folder, 'charts', `${id}.studio.json`);
const trash = (folder: string, id = 'chart-1') =>
  join(folder, '.openstudio/trash', `${id}.studio.json`);
const pretty = (title: string, id = 'chart-1') =>
  JSON.stringify(parseProject(chartFixture(id, { title }).body), null, 2);
const failure = (code: string) => Object.assign(new Error(`Injected ${code}`), { code });

for (const expectedRevision of [undefined, null]) {
  test(`put refuses case-variant collisions at revision ${expectedRevision} without changing either name`, async () => {
    const folder = await temp();
    const store = await open(folder);
    const meta = await store.put(chartFixture('foo'));
    await expect(
      store.put(chartFixture('Foo', { title: 'Overwrite' }), { expectedRevision }),
    ).rejects.toMatchObject({ name: 'StaleWriteError', current: meta });
    expect(await fs.readdir(join(folder, 'charts'))).toEqual(['foo.studio.json']);
    expect(await fs.readFile(chart(folder, 'foo'), 'utf8')).toBe(pretty('Revenue', 'foo'));
    expect(await store.list()).toEqual([meta]);
  });
}

for (const operation of ['delete', 'restore'] as const) {
  test(`${operation} refuses a case-variant destination in trash or charts`, async () => {
    const folder = await temp();
    const store = await open(folder);
    const first = await store.put(chartFixture('foo'));
    if (operation === 'restore') await store.delete('foo', 1000);
    const destination = operation === 'delete' ? trash(folder, 'Foo') : chart(folder, 'Foo');
    await fs.writeFile(destination, pretty('Collision', 'Foo'));
    const colliding = await store.getMeta('Foo');
    await expect(
      operation === 'delete' ? store.delete('foo', 2000) : store.restore('foo'),
    ).rejects.toMatchObject({ name: 'StaleWriteError', current: colliding });
    expect(await fs.readFile(destination, 'utf8')).toBe(pretty('Collision', 'Foo'));
    const source = operation === 'delete' ? chart(folder, 'foo') : trash(folder, 'foo');
    expect(await fs.readFile(source, 'utf8')).toBe(pretty('Revenue', 'foo'));
    expect(await store.getMeta('foo')).toEqual(
      operation === 'delete' ? first : { ...first, deletedAt: 1000, revision: 2 },
    );
  });
}

test('conditional overwrite of unchanged damaged bytes does not schedule another damaged-file delay or index write', async () => {
  const folder = await temp();
  const initial = await open(folder);
  await fs.writeFile(chart(folder), '{');
  const [damaged] = await initial.list();
  let indexWrites = 0;
  const store = await open(folder, {
    fs: {
      ...fs,
      async writeFile(path, data, options) {
        if (String(path).includes('library.json-')) indexWrites++;
        await fs.writeFile(path, data, options);
      },
    },
  });
  const timer = spyOn(globalThis, 'setTimeout');
  restores.push(() => timer.mockRestore());
  await expect(
    store.put(chartFixture(), { expectedRevision: damaged.revision - 1 }),
  ).rejects.toBeInstanceOf(StaleWriteError);
  expect({
    delays: timer.mock.calls.filter((call) => call[1] === 500),
    indexWrites,
    listed: await store.list(),
  }).toEqual({ delays: [], indexWrites: 0, listed: [damaged] });
  const saved = await store.put(chartFixture(), { expectedRevision: damaged.revision });
  expect(saved).toEqual({ ...deriveMeta(saved.id, pretty('Revenue'), damaged, 1000), revision: 2 });
  expect(timer.mock.calls.filter((call) => call[1] === 500)).toEqual([]);
});

test('rebuild rereads damaged files concurrently instead of waiting behind another damaged file', async () => {
  const folder = await temp();
  await fs.mkdir(join(folder, 'charts'));
  const ids = ['one', 'two', 'three'];
  for (const id of ids) await fs.writeFile(chart(folder, id), '{');
  const entered = new Map(ids.map((id) => [chart(folder, id), Promise.withResolvers<void>()]));
  const seen = new Set<string>();
  const gate = Promise.withResolvers<void>();
  releases.push(gate.resolve);
  const opening = open(folder, {
    fs: {
      ...fs,
      readFile: reads(async (path) => {
        if (!entered.has(path)) return;
        if (seen.has(path)) {
          entered.get(path)?.resolve();
          await gate.promise;
        }
        seen.add(path);
      }),
    },
  });
  await Promise.all([...entered.values()].map(({ promise }) => promise));
  gate.resolve();
  const store = await opening;
  expect((await store.list()).sort((a, b) => a.id.localeCompare(b.id))).toEqual(
    ids.sort().map((id) => ({ ...deriveMeta(id, '{', null, 1000), revision: 1 })),
  );
});

for (const boundary of ['lstat', 'readFile'] as const) {
  test(`refresh resolves removal racing ${boundary} to a missing chart and removes its index row`, async () => {
    const folder = await temp();
    const initial = await open(folder);
    await initial.put(chartFixture());
    let armed = true;
    const unlink = async (path: string) => {
      if (armed && path === chart(folder)) {
        armed = false;
        await fs.unlink(path);
      }
    };
    const seam: FileStoreFs = {
      ...fs,
      [boundary]: boundary === 'lstat' ? stats(unlink) : reads(unlink),
    };
    const store = await open(folder, { fs: seam });
    if (boundary === 'readFile') await fs.utimes(chart(folder), new Date(0), new Date(0));
    expect(await store.list()).toEqual([]);
    expect(await store.get('chart-1')).toBeNull();
    expect(await readIndex(folder)).toEqual({
      seeded: false,
      charts: {},
      missing: {
        'chart-1': {
          createdAt: 1000,
          revision: 2,
          sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
        },
      },
    });
  });
}

test('get returns null when a file disappears after metadata refresh', async () => {
  const folder = await temp();
  const initial = await open(folder);
  await initial.put(chartFixture());
  const store = await open(folder, {
    fs: {
      ...fs,
      readFile: reads(async (path) => {
        if (path === chart(folder)) await fs.unlink(path);
      }),
    },
  });
  expect(await store.get('chart-1')).toBeNull();
  expect(await readIndex(folder)).toEqual({
    seeded: false,
    charts: {},
    missing: {
      'chart-1': { createdAt: 1000, revision: 2, sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
    },
  });
});

for (const operation of ['delete', 'restore'] as const) {
  test(`${operation} maps a disappearing rename source to ChartNotFoundError`, async () => {
    const folder = await temp();
    const initial = await open(folder);
    await initial.put(chartFixture());
    if (operation === 'restore') await initial.delete('chart-1', 1000);
    const source = operation === 'delete' ? chart(folder) : trash(folder);
    const store = await open(folder, {
      fs: {
        ...fs,
        async rename(from, to) {
          if (String(from) === source) await fs.unlink(from);
          await fs.rename(from, to);
        },
      },
    });
    await expect(
      operation === 'delete' ? store.delete('chart-1', 2000) : store.restore('chart-1'),
    ).rejects.toMatchObject({
      name: 'ChartNotFoundError',
      id: 'chart-1',
      message: new ChartNotFoundError('chart-1').message,
      cause: { code: 'ENOENT' },
    });
    expect(await store.list({ includeDeleted: true })).toEqual([]);
    expect(await fs.readdir(join(folder, 'charts'))).toEqual([]);
    expect(await fs.readdir(join(folder, '.openstudio/trash'))).toEqual([]);
  });
}

test('a thumbnail write failure preserves the committed new index and removes the stale sidecar without failing put', async () => {
  const folder = await temp();
  const initial = await open(folder);
  const first = await initial.put(chartFixture());
  const project = parseProject(chartFixture('chart-1', { title: 'New data' }).body);
  project.source = [{ id: 'apple-2024', year: '2024-01-01', revenue: 15, company: 'Apple' }];
  project.spec.data = project.source;
  const body = JSON.stringify(project);
  let committed: ChartMeta | undefined;
  const store = await open(folder, {
    fs: {
      ...fs,
      async writeFile(path, data, options) {
        if (String(path).includes('.svg-')) {
          committed = (await readIndex(folder))?.charts['chart-1'].meta;
          throw failure('EIO');
        }
        await fs.writeFile(path, data, options);
      },
    },
  });
  const meta = await store.put(chartFixture('chart-1', {}, body));
  const { thumbnail: _thumbnail, ...expected } = {
    ...deriveMeta(first.id, JSON.stringify(parseProject(body), null, 2), first, 1000),
    revision: 2,
  };
  expect({
    meta,
    committed,
    index: (await readIndex(folder))?.charts['chart-1'].meta,
    sidecars: await fs.readdir(join(folder, '.openstudio/thumbs')),
  }).toEqual({ meta: expected, committed: expected, index: expected, sidecars: [] });
});

test('an outside edit between rename and return is detected using the staged file stat', async () => {
  const folder = await temp();
  const outside = pretty('Outside edit');
  const store = await open(folder, {
    fs: {
      ...fs,
      async rename(from, to) {
        await fs.rename(from, to);
        if (String(to) === chart(folder)) {
          await fs.writeFile(to, outside);
          await fs.utimes(to, new Date(0), new Date(0));
        }
      },
    },
  });
  const first = await store.put(chartFixture());
  expect(await store.list()).toEqual([
    { ...deriveMeta(first.id, outside, first, 1000), revision: 2 },
  ]);
});

test('a list coalesces index writes after 50 outside edits and flushes all 50 entries', async () => {
  const folder = await temp();
  const initial = await open(folder);
  const ids = Array.from({ length: 50 }, (_, index) => `chart-${index}`);
  const before = await Promise.all(ids.map((id) => initial.put(chartFixture(id))));
  const allRead = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  releases.push(gate.resolve);
  let readCount = 0;
  let writes = 0;
  const store = await open(folder, {
    fs: {
      ...fs,
      readFile: reads(
        async () => {},
        async (path) => {
          if (path.startsWith(join(folder, 'charts'))) {
            if (++readCount === 50) allRead.resolve();
          }
        },
      ),
      async writeFile(path, data, options) {
        if (String(path).includes('library.json-')) {
          writes++;
          await gate.promise;
        }
        await fs.writeFile(path, data, options);
      },
    },
  });
  await Promise.all(ids.map((id) => fs.writeFile(chart(folder, id), pretty(`Outside ${id}`, id))));
  const listed = store.list();
  pending.push(listed);
  await allRead.promise;
  gate.resolve();
  const expected = before
    .map((meta) => ({
      ...deriveMeta(meta.id, pretty(`Outside ${meta.id}`, meta.id), meta, 1000),
      revision: 2,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  expect((await listed).sort((a, b) => a.id.localeCompare(b.id))).toEqual(expected);
  await store.close();
  const index = await readIndex(folder);
  expect(
    Object.values(index?.charts ?? {})
      .map(({ meta }) => meta)
      .sort((a, b) => a.id.localeCompare(b.id)),
  ).toEqual(expected.map(({ thumbnail: _thumbnail, ...meta }) => meta));
  expect(writes).toBeLessThanOrEqual(2);
});

for (const method of ['list', 'get'] as const) {
  test(`${method} never opens a linked target swapped in after lstat`, async () => {
    const folder = await temp();
    const initial = await open(folder);
    const first = await initial.put(chartFixture());
    const target = join(folder, 'secret.json');
    await fs.writeFile(target, pretty('Secret target'));
    let armed = true;
    let targetOpened = false;
    const store = await open(folder, {
      fs: {
        ...fs,
        lstat: stats(
          async () => {},
          async (path, stat) => {
            if (armed && path === chart(folder) && stat.isFile()) {
              armed = false;
              await fs.unlink(path);
              await fs.symlink(target, path);
            }
          },
        ),
        readFile: reads(
          async () => {},
          async (path, body) => {
            if (path === chart(folder) && body === pretty('Secret target')) targetOpened = true;
          },
        ),
      },
    });
    if (method === 'list') await fs.utimes(chart(folder), new Date(0), new Date(0));
    const result = method === 'list' ? await store.list() : await store.get('chart-1');
    if (method === 'get')
      expect({ result, targetOpened }).toEqual({ result: null, targetOpened: false });
    else
      expect({ result, targetOpened }).toEqual({
        result: [
          {
            ...deriveMeta(first.id, '', first, 1000),
            statusReason: 'Linked files are not opened.',
            revision: 2,
          },
        ],
        targetOpened: false,
      });
    expect(await fs.readFile(target, 'utf8')).toBe(pretty('Secret target'));
  });
}

test('get refreshes and rereads a body changed after the initial metadata refresh', async () => {
  const folder = await temp();
  const initial = await open(folder);
  const first = await initial.put(chartFixture());
  let armed = true;
  const body = pretty('Changed during get');
  const store = await open(folder, {
    fs: {
      ...fs,
      readFile: reads(async (path) => {
        if (armed && path === chart(folder)) {
          armed = false;
          await fs.writeFile(path, body);
        }
      }),
    },
  });
  expect(await store.get('chart-1')).toEqual({
    meta: { ...deriveMeta(first.id, body, first, 1000), revision: 2 },
    body,
  });
});

test('quota exhaustion maps to StoreFullError and leaves the old chart intact', async () => {
  const folder = await temp();
  const initial = await open(folder);
  const first = await initial.put(chartFixture());
  const store = await open(folder, {
    fs: {
      ...fs,
      async rename(from, to) {
        if (String(to) === chart(folder)) throw failure('EDQUOT');
        await fs.rename(from, to);
      },
    },
  });
  await expect(store.put(chartFixture('chart-1', { title: 'Refused' }))).rejects.toBeInstanceOf(
    StoreFullError,
  );
  expect(await store.get('chart-1')).toEqual({ meta: first, body: pretty('Revenue') });
});

test('a checkout with different capitalization cannot inherit or purge the missing chart’s record', async () => {
  const folder = await temp();
  const store = await open(folder);
  await store.put(chartFixture('chart'), { origin: { by: 'Agent', changes: [] } });
  const conversation = { sendRows: true, transcript: { entries: [] } };
  await store.putAssistant('chart', conversation);
  await fs.unlink(chart(folder, 'chart'));
  expect(await store.get('chart')).toBeNull();
  await fs.writeFile(chart(folder, 'Chart'), pretty('Different chart', 'Chart'));
  expect(await store.personParts('Chart')).toEqual({ status: 'none' });
  expect(await store.getAssistant('Chart')).toBeNull();
  await store.delete('Chart', 1000);
  expect(await store.purge(2000)).toBe(1);
  await fs.writeFile(chart(folder, 'chart'), pretty('Revenue', 'chart'));
  expect(await store.personParts('chart')).toEqual({ status: 'known', parts: [] });
  expect(await store.getAssistant('chart')).toEqual(conversation);
});

test('purge ages shadowed trash by its mtime, honors keep and retains the live chart after refused restore', async () => {
  const folder = await temp();
  const store = await open(folder);
  const first = await store.put(chartFixture(), { origin: { by: 'Agent', changes: [] } });
  await store.delete(first.id, 1000);
  await fs.utimes(trash(folder), new Date(2000), new Date(2000));
  const body = pretty('Live replacement');
  await fs.writeFile(chart(folder), body);
  await expect(store.restore(first.id)).rejects.toBeInstanceOf(StaleWriteError);
  const live = {
    ...deriveMeta(first.id, body, { ...first, deletedAt: 1000, revision: 2 }, 1000),
    revision: 3,
  };
  expect(await store.list({ includeDeleted: true })).toEqual([live]);
  expect(await store.purge(2000)).toBe(0);
  expect(await store.purge(2001, { keep: [first.id] })).toBe(0);
  expect(await fs.readFile(trash(folder), 'utf8')).toBe(pretty('Revenue'));
  expect(await store.purge(2001, { only: [first.id] })).toBe(0);
  expect(await store.purge(2001)).toBe(1);
  expect(await store.personParts(first.id)).toEqual({
    status: 'known',
    parts: [{ part: 'title', at: 1000, revision: 3 }],
  });
  expect(await fs.readdir(join(folder, '.openstudio/trash'))).toEqual([]);
  expect(await store.get(first.id)).toEqual({ meta: live, body });
});

test('the seed callback runs once only for a first empty folder and the store persists its marker', async () => {
  const folder = await temp();
  const seed = async (store: ChartStore) => {
    await store.put(chartFixture());
  };
  const first = await open(folder, { seed });
  const meta = await first.getMeta('chart-1');
  if (!meta) throw new Error('The seed callback did not create its chart');
  expect(await first.list()).toEqual([meta]);
  expect((await readIndex(folder))?.seeded).toBe(true);
  await fs.unlink(chart(folder));
  const second = await open(folder, { seed });
  expect(await second.list()).toEqual([]);
  expect(await fs.readdir(join(folder, 'charts'))).toEqual([]);
  expect(await readIndex(folder)).toEqual({
    seeded: true,
    charts: {},
    missing: {
      'chart-1': { createdAt: 1000, revision: 2, sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
    },
  });
});

for (const state of ['corrupt empty', 'missing populated'] as const) {
  test(`a ${state} index rebuild does not invoke the seed callback`, async () => {
    const folder = await temp();
    const initial = await open(folder);
    if (state === 'missing populated') {
      await initial.put(chartFixture('existing'));
      await fs.unlink(join(folder, '.openstudio/library.json'));
    } else await fs.writeFile(join(folder, '.openstudio/library.json'), '{');
    const store = await open(folder, {
      seed: async () => {
        throw new Error('An existing library must not seed again');
      },
    });
    const expected =
      state === 'missing populated'
        ? [{ ...deriveMeta('existing', pretty('Revenue', 'existing'), null, 1000), revision: 1 }]
        : [];
    expect(await store.list()).toEqual(expected);
    expect(await fs.readdir(join(folder, 'charts'))).toEqual(
      expected.map(({ id }) => `${id}.studio.json`),
    );
    const index = await readIndex(folder);
    expect({ ...index, charts: Object.keys(index?.charts ?? {}) }).toEqual({
      seeded: false,
      charts: expected.map(({ id }) => id),
    });
  });
}

test('put protects a case-variant extension even when the existing name is outside the chart-name filter', async () => {
  const folder = await temp();
  const store = await open(folder);
  const body = pretty('External project', 'foo');
  const path = join(folder, 'charts/foo.STUDIO.JSON');
  await fs.writeFile(path, body);
  await expect(store.put(chartFixture('Foo'))).rejects.toMatchObject({
    name: 'StaleWriteError',
    current: { ...deriveMeta('foo', body, null, 1000), revision: 1 },
  });
  expect(await fs.readdir(join(folder, 'charts'))).toEqual(['foo.STUDIO.JSON']);
  expect(await fs.readFile(path, 'utf8')).toBe(body);
});
