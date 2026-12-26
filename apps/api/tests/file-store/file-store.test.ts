import { afterEach, describe, expect, it, test } from 'bun:test';
import type { BufferView, NonSharedBuffer } from 'node:buffer';
import type {
  ReadFileOptionsWithBuffer,
  ReadFileOptionsWithBufferEncoding,
  ReadFileOptionsWithStringEncoding,
} from 'node:fs';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { MAX_PROJECT_BYTES, parseProject } from '@openstudio/core/project';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { ChartNotFoundError, StaleWriteError, StoreFullError } from '@openstudio/library/errors';
import { chartFixture, pendingChartFixture } from '@openstudio/library/test/chart-fixtures';
import { describeChartStore } from '@openstudio/library/test/describe-chart-store';
import { describeProjectStore } from '@openstudio/library/test/describe-project-store';
import { createFileStore, type FileStore, type FileStoreFs } from '../../src/file-store/file-store';
import { readIndex } from '../../src/file-store/index-file';
import { tempFolder } from '../helpers/temp-folder';

const stores: FileStore[] = [];
const permissions: string[] = [];
const releases: (() => void)[] = [];
afterEach(async () => {
  for (const release of releases.splice(0)) release();
  for (const path of permissions.splice(0)) await fs.chmod(path, 0o700);
  for (const store of stores.splice(0)) await store.close();
});
async function temp() {
  const folder = tempFolder('openstudio-files-');
  return folder;
}
async function open(folder: string, options: { now?: () => number; fs?: FileStoreFs } = {}) {
  const store = await createFileStore(folder, { now: () => 1000, ...options });
  stores.push(store);
  return store;
}
const chartPath = (folder: string, id = 'chart-1') => join(folder, 'charts', `${id}.studio.json`);
const pretty = (body: string) => JSON.stringify(parseProject(body), null, 2);

describeChartStore(
  { describe, it, expect },
  async ({ now }) => open(await temp(), { now }),
  'derived-meta',
);

test('reopening refreshes an old preview in Trash without editing the chart or index', async () => {
  const folder = await temp();
  const store = await open(folder);
  const meta = await store.put(chartFixture());
  if (meta.thumbnail === undefined) throw new Error('Missing thumbnail');
  expect(meta.thumbnail).toContain('viewBox="0 0 560 350"');
  await store.delete(meta.id, 800);
  const original = await store.get(meta.id);
  await store.close();
  const index = await readIndex(folder);
  const path = join(folder, '.openstudio/thumbs/chart-1.svg');
  await fs.writeFile(path, '<svg viewBox="0 0 128 80"/>');
  const reopened = await open(folder);
  expect(await reopened.get(meta.id)).toEqual(original);
  expect(await fs.readFile(path, 'utf8')).toBe(meta.thumbnail);
  expect(await readIndex(folder)).toEqual(index);
});

test('creates the complete layout and writes pretty projects, an index and unchanged thumbnail sidecars', async () => {
  const parent = await temp();
  const folder = join(parent, 'nested/library');
  const store = await open(folder);
  expect((await fs.readdir(folder)).sort()).toEqual(['.openstudio', 'charts']);
  expect((await fs.readdir(join(folder, '.openstudio'))).sort()).toEqual([
    '.gitignore',
    'library.json',
    'thumbs',
    'tmp',
    'trash',
  ]);
  expect(await fs.readFile(join(folder, '.openstudio/.gitignore'), 'utf8')).toBe('*');
  const record = chartFixture();
  const meta = await store.put(record);
  expect(await fs.readFile(chartPath(folder), 'utf8')).toBe(pretty(record.body));
  const thumbnailPath = join(folder, '.openstudio/thumbs/chart-1.svg');
  if (meta.thumbnail === undefined) throw new Error('Missing thumbnail');
  const before = await fs.stat(thumbnailPath);
  const updated = await store.put(chartFixture('chart-1', { title: 'New title' }));
  const after = await fs.stat(thumbnailPath);
  expect({
    body: await fs.readFile(thumbnailPath, 'utf8'),
    ino: after.ino,
    mtimeMs: after.mtimeMs,
  }).toEqual({ body: meta.thumbnail, ino: before.ino, mtimeMs: before.mtimeMs });
  const { thumbnail: _thumbnail, ...indexed } = updated;
  const stat = await fs.stat(chartPath(folder));
  expect(await readIndex(folder)).toEqual({
    seeded: false,
    charts: {
      'chart-1': {
        meta: indexed,
        mtimeMs: stat.mtimeMs,
        ino: stat.ino,
        size: stat.size,
        sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
      },
    },
  });
  expect(await fs.readdir(join(folder, '.openstudio/tmp'))).toEqual([]);
});

test('external edits advance the revision, title and thumbnail at detection time; touching identical bytes does not', async () => {
  const folder = await temp();
  const clock = { time: 1000 };
  const store = await open(folder, { now: () => clock.time });
  const first = await store.put(chartFixture());
  const changed = parseProject(chartFixture('chart-1', { title: 'Outside title' }).body);
  changed.spec.data = [{ year: '2024-01-01', revenue: 15, company: 'Apple' }];
  changed.source = changed.spec.data;
  const body = JSON.stringify(changed, null, 2);
  await fs.writeFile(chartPath(folder), body);
  clock.time = 2000;
  const expected = { ...deriveMeta(first.id, body, first, 2000), revision: 2 };
  expect(expected.thumbnail).not.toBe(first.thumbnail);
  expect(await store.list()).toEqual([expected]);
  await fs.utimes(chartPath(folder), new Date(0), new Date(0));
  clock.time = 3000;
  expect(await store.list()).toEqual([expected]);
  expect(await (await open(folder)).get(first.id)).toEqual({ meta: expected, body });
});

test('a conditional put detects same-size outside bytes even with the stored mtime restored', async () => {
  const folder = await temp();
  const store = await open(folder);
  const first = await store.put(chartFixture('chart-1', { title: 'Title A' }));
  const before = await fs.stat(chartPath(folder));
  const body = (await fs.readFile(chartPath(folder), 'utf8')).replace('Title A', 'Title B');
  await fs.writeFile(chartPath(folder), body);
  await fs.utimes(chartPath(folder), before.atime, before.mtime);
  const after = await fs.stat(chartPath(folder));
  // Simulate a filesystem whose stat resolution reports exactly the indexed timestamp.
  const index = await readIndex(folder);
  if (!index) throw new Error('Missing index');
  index.charts['chart-1'].mtimeMs = after.mtimeMs;
  await fs.writeFile(join(folder, '.openstudio/library.json'), JSON.stringify(index));
  const reopened = await open(folder);
  const put = reopened.put(chartFixture(), { expectedRevision: first.revision });
  await expect(put).rejects.toBeInstanceOf(StaleWriteError);
  await expect(put).rejects.toMatchObject({
    current: { ...deriveMeta(first.id, body, first, 1000), revision: 2 },
  });
  expect(await fs.readFile(chartPath(folder), 'utf8')).toBe(body);
});

test('a half-written outside file is reread after 500 ms before a damaged row is published', async () => {
  const folder = await temp();
  const firstStore = await open(folder);
  const first = await firstStore.put(chartFixture());
  await fs.writeFile(chartPath(folder), '{');
  const complete = pretty(chartFixture('chart-1', { title: 'Complete outside save' }).body);
  let sawPartial = false;
  const retry = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  releases.push(release.resolve);
  const started = Date.now();
  type ReadPath = Parameters<typeof fs.readFile>[0];
  type ReadOptions = Parameters<typeof fs.readFile>[1];
  function delayedRead<T extends NodeJS.ArrayBufferView>(
    path: ReadPath,
    options: ReadFileOptionsWithBuffer<T>,
  ): Promise<BufferView<T>>;
  function delayedRead(
    path: ReadPath,
    options?: ReadFileOptionsWithBufferEncoding | null,
  ): Promise<NonSharedBuffer>;
  function delayedRead(
    path: ReadPath,
    options: BufferEncoding | ReadFileOptionsWithStringEncoding,
  ): Promise<string>;
  function delayedRead(path: ReadPath, options: ReadOptions): Promise<string | NonSharedBuffer>;
  async function delayedRead(
    path: ReadPath,
    options?: ReadOptions,
  ): Promise<string | NodeJS.ArrayBufferView> {
    if (String(path) === chartPath(folder) && sawPartial) {
      retry.resolve();
      await release.promise;
    }
    const body = await fs.readFile(path, options ?? null);
    if (String(path) === chartPath(folder) && body.toString() === '{') sawPartial = true;
    return body;
  }
  const store = await open(folder, { fs: { ...fs, readFile: delayedRead } });
  const listed = store.list();
  await retry.promise;
  expect(Date.now() - started).toBeGreaterThanOrEqual(500);
  await fs.writeFile(chartPath(folder), complete);
  release.resolve();
  expect(await listed).toEqual([{ ...deriveMeta(first.id, complete, first, 1000), revision: 2 }]);
});

test('damaged, newer and linked files list exact reasons; linked targets are never opened', async () => {
  const folder = await temp();
  const store = await open(folder);
  const broken = '{';
  const newer = JSON.stringify({ ...parseProject(chartFixture().body), version: 6 });
  await fs.writeFile(chartPath(folder, 'broken'), broken);
  await fs.writeFile(chartPath(folder, 'newer'), newer);
  const target = join(folder, 'private.json');
  await fs.writeFile(target, chartFixture().body);
  await fs.symlink(target, chartPath(folder, 'linked'));
  expect(await store.list()).toEqual([
    { ...deriveMeta('broken', broken, null, 1000), revision: 1 },
    {
      ...deriveMeta('linked', '', null, 1000),
      revision: 1,
      statusReason: 'Linked files are not opened.',
    },
    { ...deriveMeta('newer', newer, null, 1000), revision: 1 },
  ]);
  expect(await store.get('linked')).toBeNull();
  expect(await fs.readFile(target, 'utf8')).toBe(chartFixture().body);
});

test('ignores unrelated and temporary files, reports misnamed projects and resolves ids by exact case', async () => {
  const folder = await temp();
  const store = await open(folder);
  const meta = await store.put(chartFixture('foo'));
  for (const name of [
    '.DS_Store',
    '._chart-1.studio.json',
    'leftover.tmp',
    'foo.studio.json.tmp',
    'Jobs Report.studio.json',
  ])
    await fs.writeFile(join(folder, 'charts', name), '{}');
  expect(await store.list()).toEqual([meta]);
  expect(await store.misnamed()).toEqual(['Jobs Report.studio.json']);
  expect(await store.get('Foo')).toBeNull();
  expect(await store.getMeta('Foo')).toBeNull();
  const invalid = store.put(chartFixture('../escape'));
  await expect(invalid).rejects.toBeInstanceOf(ProjectFormatError);
  expect(await store.get('../escape')).toBeNull();
  await expect(store.delete('', 1000)).rejects.toBeInstanceOf(ChartNotFoundError);
  await expect(store.restore('missing')).rejects.toBeInstanceOf(ChartNotFoundError);
  expect((await fs.readdir(folder)).sort()).toEqual(['.openstudio', 'charts']);
});

test('delete and restore move bytes between charts and trash, and purge honors keep and the cutoff', async () => {
  const folder = await temp();
  const store = await open(folder);
  const first = await store.put(chartFixture('first'));
  const second = await store.put(chartFixture('second'));
  const third = await store.put(chartFixture('third'));
  await store.delete(first.id, 10);
  expect((await fs.readdir(join(folder, 'charts'))).sort()).toEqual([
    'second.studio.json',
    'third.studio.json',
  ]);
  expect(await fs.readFile(join(folder, '.openstudio/trash/first.studio.json'), 'utf8')).toBe(
    pretty(chartFixture('first').body),
  );
  await store.restore(first.id);
  expect(await fs.readdir(join(folder, '.openstudio/trash'))).toEqual([]);
  expect(await store.get(first.id)).toEqual({
    meta: { ...first, revision: 3 },
    body: pretty(chartFixture('first').body),
  });
  await store.delete(first.id, 10);
  await store.delete(second.id, 10);
  await store.delete(third.id, 20);
  expect(await store.purge(20, { keep: [second.id] })).toBe(1);
  expect(await store.list({ includeDeleted: true })).toEqual([
    { ...second, deletedAt: 10, revision: 2 },
    { ...third, deletedAt: 20, revision: 2 },
  ]);
  expect((await fs.readdir(join(folder, '.openstudio/trash'))).sort()).toEqual([
    'second.studio.json',
    'third.studio.json',
  ]);
  expect((await fs.readdir(join(folder, '.openstudio/thumbs'))).sort()).toEqual([
    'second.svg',
    'third.svg',
  ]);
});

test('restore refuses a live replacement with its current metadata and preserves both files', async () => {
  const folder = await temp();
  const store = await open(folder);
  const first = await store.put(chartFixture());
  await store.delete(first.id, 1000);
  const deleted = await store.getMeta(first.id);
  const body = pretty(chartFixture(first.id, { title: 'Live replacement' }).body);
  await fs.writeFile(chartPath(folder), body);
  const restored = store.restore(first.id);
  await expect(restored).rejects.toBeInstanceOf(StaleWriteError);
  const expected = { ...deriveMeta(first.id, body, deleted, 1000), revision: 3 };
  delete expected.deletedAt;
  await expect(restored).rejects.toMatchObject({ current: expected });
  expect(await fs.readFile(chartPath(folder), 'utf8')).toBe(body);
  expect(await fs.readFile(join(folder, '.openstudio/trash/chart-1.studio.json'), 'utf8')).toBe(
    pretty(chartFixture().body),
  );
});

for (const corruption of [
  null,
  '{',
  '{"seeded":true,"charts":[]}',
  '{"seeded":true,"charts":{"bad":{}}}',
]) {
  test(`rebuilds a ${corruption === null ? 'missing' : corruption} index from files with revision 1`, async () => {
    const folder = await temp();
    const store = await open(folder);
    await store.put(chartFixture());
    await store.put(chartFixture());
    await store.close();
    const path = join(folder, '.openstudio/library.json');
    if (corruption === null) await fs.unlink(path);
    else await fs.writeFile(path, corruption);
    const rebuilt = await open(folder, { now: () => 2000 });
    const body = pretty(chartFixture().body);
    expect(await rebuilt.get('chart-1')).toEqual({
      meta: { ...deriveMeta('chart-1', body, null, 2000), revision: 1 },
      body,
    });
    const index = await readIndex(folder);
    expect(index?.charts['chart-1'].meta.revision).toBe(1);
  });
}

test('a reopened folder lists a chart waiting for data from its index without reading the body', async () => {
  const folder = await temp();
  const store = await open(folder);
  const pending = await store.put(pendingChartFixture());
  await store.close();
  await fs.chmod(chartPath(folder), 0o000);
  permissions.push(chartPath(folder));
  const reopened = await open(folder);
  expect(await reopened.list()).toEqual([pending]);
  expect(pending.pendingData).toBe(true);
});

test('an indexed row from before the flag claims nothing until the next save derives it', async () => {
  const folder = await temp();
  const store = await open(folder);
  const pending = await store.put(pendingChartFixture());
  await store.close();
  const index = await readIndex(folder);
  if (!index) throw new Error('Missing index');
  const { pendingData: _pending, ...legacy } = index.charts['chart-1'].meta;
  index.charts['chart-1'].meta = legacy;
  await fs.writeFile(join(folder, '.openstudio/library.json'), JSON.stringify(index));
  const reopened = await open(folder);
  const { pendingData: _flag, ...unflagged } = pending;
  const listed = await reopened.list();
  expect(listed).toEqual([unflagged]);
  expect(listed[0].pendingData).toBeUndefined();
  const saved = await reopened.put(pendingChartFixture(), { expectedRevision: pending.revision });
  expect(saved.pendingData).toBe(true);
  expect((await readIndex(folder))?.charts['chart-1'].meta.pendingData).toBe(true);
});

test('an unchanged indexed list reads no chart bodies', async () => {
  const folder = await temp();
  const store = await open(folder);
  const meta = await store.put(chartFixture());
  await fs.chmod(chartPath(folder), 0o000);
  permissions.push(chartPath(folder));
  expect(await store.list()).toEqual([meta]);
});

test('a read-only destination leaves the previous bytes, metadata and temporary directory intact', async () => {
  const folder = await temp();
  const store = await open(folder);
  const meta = await store.put(chartFixture());
  await fs.chmod(join(folder, 'charts'), 0o500);
  permissions.push(join(folder, 'charts'));
  await expect(store.put(chartFixture('chart-1', { title: 'Refused' }))).rejects.toMatchObject({
    code: 'EACCES',
  });
  expect(await store.get(meta.id)).toEqual({ meta, body: pretty(chartFixture().body) });
  expect(await fs.readdir(join(folder, '.openstudio/tmp'))).toEqual([]);
});

test('writes compact text when the indented text would pass 20 MB, and reads it back', async () => {
  const folder = await temp();
  const store = await open(folder);
  const project = parseProject(chartFixture().body);
  project.story = Array.from({ length: 19000 }, () => ({ text: 'x'.repeat(1030) }));
  const body = JSON.stringify(project);
  expect(new TextEncoder().encode(body).length).toBeLessThan(MAX_PROJECT_BYTES);
  expect(new TextEncoder().encode(pretty(body)).length).toBeGreaterThan(MAX_PROJECT_BYTES);
  const meta = await store.put(chartFixture('large', {}, body));
  expect(await fs.readFile(join(folder, 'charts', 'large.studio.json'), 'utf8')).toBe(body);
  expect(await store.get('large')).toEqual({ meta, body });
});

test('refuses a project over 20 MB measured compact, and writes nothing', async () => {
  const folder = await temp();
  const store = await open(folder);
  const project = parseProject(chartFixture().body);
  project.story = Array.from({ length: 20000 }, () => ({ text: 'x'.repeat(1030) }));
  const body = JSON.stringify(project);
  expect(new TextEncoder().encode(body).length).toBeGreaterThan(MAX_PROJECT_BYTES);
  await expect(store.put(chartFixture('large', {}, body))).rejects.toEqual(
    new ImportRefusedError('Choose a Studio project smaller than 20 MB.'),
  );
  expect(await fs.readdir(join(folder, 'charts'))).toEqual([]);
  expect(await fs.readdir(join(folder, '.openstudio/tmp'))).toEqual([]);
  expect(await fs.readdir(join(folder, '.openstudio/thumbs'))).toEqual([]);
  expect(await readIndex(folder)).toEqual({ seeded: false, charts: {} });
});

test('maps injected ENOSPC at rename to StoreFullError without replacing the old chart', async () => {
  const folder = await temp();
  const initial = await open(folder);
  const meta = await initial.put(chartFixture());
  const error = Object.assign(new Error('No space'), { code: 'ENOSPC' });
  const store = await open(folder, {
    fs: {
      ...fs,
      async rename(from, to) {
        if (String(to) === chartPath(folder)) throw error;
        await fs.rename(from, to);
      },
    },
  });
  await expect(store.put(chartFixture('chart-1', { title: 'No room' }))).rejects.toBeInstanceOf(
    StoreFullError,
  );
  expect(await store.get(meta.id)).toEqual({ meta, body: pretty(chartFixture().body) });
  expect(await fs.readdir(join(folder, '.openstudio/tmp'))).toEqual([]);
});

test('serializes conditional writes per id and close waits for their persisted index', async () => {
  const folder = await temp();
  const gate = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  releases.push(gate.resolve);
  let hold = false;
  const store = await open(folder, {
    fs: {
      ...fs,
      async rename(from, to) {
        if (hold && String(to) === chartPath(folder)) {
          started.resolve();
          await gate.promise;
        }
        await fs.rename(from, to);
      },
    },
  });
  const first = await store.put(chartFixture());
  hold = true;
  const winner = store.put(chartFixture('chart-1', { title: 'Winner' }), { expectedRevision: 1 });
  const loser = store.put(chartFixture('chart-1', { title: 'Loser' }), { expectedRevision: 1 });
  const losing = loser.then(
    (meta) => ({ meta }),
    (error: unknown) => ({ error }),
  );
  await started.promise;
  let closed = false;
  const closing = store.close().then(() => {
    closed = true;
  });
  expect(await store.getMeta('unrelated')).toBeNull();
  expect(closed).toBe(false);
  gate.resolve();
  const winning = await winner;
  expect(await losing).toEqual({ error: expect.any(StaleWriteError) });
  // A refused caller operation is reported to that caller; close must still finish flushing.
  await closing;
  expect(await (await open(folder)).get(first.id)).toEqual({
    meta: winning,
    body: pretty(chartFixture('chart-1', { title: 'Winner' }).body),
  });
});

test('valid ids that match Object prototype names save and rebuild as ordinary charts', async () => {
  const folder = await temp();
  const store = await open(folder);
  const constructorMeta = await store.put(chartFixture('constructor'));
  const toStringMeta = await store.put(chartFixture('toString'));
  expect(await store.list()).toEqual([constructorMeta, toStringMeta]);
  await store.close();
  await fs.unlink(join(folder, '.openstudio/library.json'));
  const reopened = await open(folder);
  const rebuiltIndex = await readIndex(folder);
  expect(Object.keys(rebuiltIndex?.charts ?? {}).sort()).toEqual(['constructor', 'toString']);
  expect(await reopened.get('constructor')).toEqual({
    meta: constructorMeta,
    body: pretty(chartFixture('constructor').body),
  });
  expect(await reopened.get('toString')).toEqual({
    meta: toStringMeta,
    body: pretty(chartFixture('toString').body),
  });
});

test('restore keeps the record and targeted purge removes only the confirmed chart', async () => {
  const folder = await temp();
  const store = await open(folder, { now: () => 100 });
  const record = join(folder, '.openstudio/person-parts/chart-1.json');
  const id = 'chart-1';
  const origin = { by: 'Agent', changes: [] };
  for (const key of [id, 'copy']) {
    await store.put(chartFixture(key), { origin });
    await store.put(chartFixture(key, { title: 'Mine' }));
    await store.delete(key, 200);
  }
  expect(await store.purgeRemoved(300, { only: [id] })).toEqual({ purged: 1, removed: [id] });
  await expect(fs.stat(record)).rejects.toMatchObject({ code: 'ENOENT' });
  await store.put(chartFixture(id, { title: 'Reused' }), { expectedRevision: null });
  expect(await store.personParts(id)).toEqual({ status: 'none' });
  await store.restore('copy');
  expect(await store.personParts('copy')).toEqual({
    status: 'known',
    parts: [{ part: 'title', at: 100, revision: 2 }],
  });
  await store.delete('copy', 300);
  expect(await store.purge(400)).toBe(1);
  await store.put(chartFixture('copy'));
  expect(await store.personParts('copy')).toEqual({ status: 'none' });
});

test('rebuilding the index dates an offline title change before the next save', async () => {
  const folder = await temp();
  const store = await open(folder);
  await store.put(chartFixture(), { origin: { by: 'Agent', changes: [] } });
  await store.close();
  await fs.unlink(join(folder, '.openstudio/library.json'));
  await fs.writeFile(chartPath(folder), chartFixture('chart-1', { title: 'Offline' }).body);
  const clock = { time: 2000 };
  const rebuilt = await open(folder, { now: () => clock.time });
  clock.time = 3000;
  await rebuilt.put(chartFixture('chart-1', { title: 'Further edits' }));
  expect(await rebuilt.personParts('chart-1')).toEqual({
    status: 'known',
    parts: [{ part: 'title', at: 2000, revision: 1 }],
  });
});

test('rebuilding a missing index retains trash for 30 more days instead of using the old project mtime', async () => {
  const folder = await temp();
  const store = await open(folder);
  const first = await store.put(chartFixture());
  await store.delete(first.id, 1500);
  await store.close();
  await fs.unlink(join(folder, '.openstudio/library.json'));
  const rebuilt = await open(folder, { now: () => 2000 });
  const body = pretty(chartFixture().body);
  const expected = { ...deriveMeta(first.id, body, null, 2000), revision: 1, deletedAt: 2000 };
  expect(await rebuilt.list()).toEqual([]);
  expect(await rebuilt.get(first.id)).toEqual({ meta: expected, body });
  expect(await rebuilt.purge(2000)).toBe(0);
  expect(await rebuilt.purge(2001)).toBe(1);
  expect(await rebuilt.get(first.id)).toBeNull();
});

test('moving a deleted file back outside the server makes it live even when its stat and bytes are unchanged', async () => {
  const folder = await temp();
  const clock = { time: 1000 };
  const store = await open(folder, { now: () => clock.time });
  const first = await store.put(chartFixture());
  await store.delete(first.id, 1500);
  await fs.rename(join(folder, '.openstudio/trash/chart-1.studio.json'), chartPath(folder));
  clock.time = 2000;
  expect(await store.list()).toEqual([{ ...first, revision: 3, updatedAt: 2000 }]);
  expect(await store.get(first.id)).toEqual({
    meta: { ...first, revision: 3, updatedAt: 2000 },
    body: pretty(chartFixture().body),
  });
});

describeProjectStore({ describe, it, expect }, async () => open(await temp()));
