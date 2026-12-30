/** Covers watcher recovery: nameless notifications, backup renames, replaced and missing charts folders, retries and close races. */
import { afterEach, expect, jest, test } from 'bun:test';
import { mkdirSync, rmSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { ChartEvent } from '@openstudio/library/events';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createApp } from '../../src/app';
import { createFileStore } from '../../src/file-store/file-store';
import { watchCharts } from '../../src/file-store/watch';
import { createLogger } from '../../src/logging';
import { startServer } from '../../src/server';
import { tempFolder } from '../helpers/temp-folder';
import { until } from '../helpers/until';
import { cleanup, expected, fixture } from './events.test-support';

afterEach(async () => {
  jest.useRealTimers();
  for (const close of cleanup.splice(0).reverse()) await close();
}, 8000);

test('a nameless notification refreshes all files even when their stats are preserved', async () => {
  const f = await fixture();
  await f.store.put(chartFixture('chart-2'));
  for (const id of ['chart-1', 'chart-2'])
    await fs.utimes(join(f.folder, 'charts', `${id}.studio.json`), new Date(2000), new Date(2000));
  await f.drain();
  f.watcher.close();
  const stream = await f.connect();
  for (const id of ['chart-1', 'chart-2']) {
    const path = join(f.folder, 'charts', `${id}.studio.json`);
    const text = (await fs.readFile(path, 'utf8')).replace(
      '"title": "Revenue"',
      '"title": "Outside"',
    );
    await fs.writeFile(path, text);
    await fs.utimes(path, new Date(2000), new Date(2000));
  }
  await f.store.changed('');
  await until('two chart events', () => stream.events.length >= 2);
  const expectedEvents = [
    { id: 'chart-1', revision: 2 },
    { id: 'chart-2', revision: 2 },
  ];
  expect([
    stream.events.sort((a, b) => (a.id ?? '').localeCompare(b.id ?? '')),
    f.deliveries.sort((a, b) => (a.id ?? '').localeCompare(b.id ?? '')),
  ]).toEqual([expectedEvents, expectedEvents]);
}, 8000);

test('a backup-rename save spanning the coalesce window preserves creation and emits once', async () => {
  let now = 1000;
  const f = await fixture(() => now);
  await f.drain();
  const stream = await f.connect();
  const path = join(f.folder, 'charts/chart-1.studio.json');
  const before = await f.store.getMeta('chart-1');
  await fs.rename(path, join(f.folder, 'backup.studio.json'));
  // The missing-file notification must enter refresh before the replacement is written.
  // This is the real save gap under test, longer than the 40 ms coalesce.
  await until('missing-file refresh to start', () => f.refreshing.size > 0);
  // This delay is the external writer's save gap, not a readiness wait.
  await delay(100);
  expect([stream.events, f.deliveries]).toEqual([[], []]);
  now = 2000;
  await fs.writeFile(path, chartFixture('chart-1', { title: 'Backup rename' }).body);
  await f.drain();
  await until('replacement event', () => stream.events.length > 0);
  const meta = await f.store.getMeta('chart-1');
  expect([stream.events, f.deliveries, meta?.createdAt, meta?.updatedAt, meta?.title]).toEqual([
    [expected(2)],
    [expected(2)],
    before?.createdAt,
    2000,
    'Backup rename',
  ]);
}, 8000);

test('replacing the charts directory re-arms watching and later writes emit once', async () => {
  const f = await fixture();
  await f.drain();
  const path = join(f.folder, 'charts/chart-1.studio.json');
  const text = await fs.readFile(path, 'utf8');
  const stream = await f.connect();
  await fs.rm(join(f.folder, 'charts'), { recursive: true });
  await fs.mkdir(join(f.folder, 'charts'));
  await fs.writeFile(path, text);
  await until('watcher re-arm after directory replacement', () => f.rearms.length > 0);
  await f.drain();
  expect([stream.events, f.deliveries, f.rearms]).toEqual([[], [], ['re-armed']]);
  await fs.writeFile(path, chartFixture('chart-1', { title: 'After replacement' }).body);
  await f.drain();
  await until('event after directory replacement', () => stream.events.length > 0);
  expect([stream.events, f.deliveries]).toEqual([[expected(2)], [expected(2)]]);
}, 8000);

test('close prevents a nameless scan from scheduling refreshes or index writes afterwards', async () => {
  const f = await fixture();
  // The seed was saved before watching began. Stop before the first write so only the
  // explicit scan below can see it, without waiting for an unrelated filesystem event.
  f.watcher.close();
  const stream = await f.connect();
  await fs.writeFile(
    join(f.folder, 'charts/chart-1.studio.json'),
    chartFixture('chart-1', { title: 'Do not refresh after close' }).body,
  );
  const indexPath = join(f.folder, '.openstudio/library.json');
  const before = await fs.readFile(indexPath, 'utf8');
  // changed has started its asynchronous directory scan, but has not queued per-id work.
  const scanning = f.store.changed('');
  const purging = f.store.purge(0);
  await f.store.close();
  const atClose = await fs.readFile(indexPath, 'utf8');
  await scanning;
  expect(await purging).toBe(0);
  await f.store.changed('chart-1.studio.json');
  expect([atClose, await fs.readFile(indexPath, 'utf8'), stream.events, f.deliveries]).toEqual([
    before,
    before,
    [],
    [],
  ]);
}, 8000);

test('a failed watcher retries and reports its successful re-arm', async () => {
  const parent = tempFolder('openstudio-watch-retry-');
  const folder = join(parent, 'library');
  const store = await createFileStore(folder, { now: () => 1000 });
  cleanup.push(() => store.close());
  await store.put(chartFixture());
  const backup = join(parent, 'backup');
  await fs.rename(join(folder, 'charts'), backup);
  const errors: unknown[] = [];
  const deliveries: ChartEvent[] = [];
  cleanup.push(store.subscribe((event) => deliveries.push(event)));
  const rearms: string[] = [];
  const refreshing = new Set<Promise<void>>();
  let rescanned = false;
  const watcher = watchCharts(
    folder,
    (name) => {
      if (name === '') rescanned = true;
      const work = store.changed(name);
      refreshing.add(work);
      void work.then(
        () => refreshing.delete(work),
        (error: unknown) => {
          refreshing.delete(work);
          errors.push(error);
        },
      );
    },
    {
      onError: (error) => errors.push(error),
      onRearm: () => rearms.push('re-armed'),
      onFolderGone: () => {
        throw new Error('Served folder unexpectedly disappeared');
      },
    },
  );
  cleanup.push(() => watcher.close());
  expect(
    errors.map((error) => (error instanceof Error && 'code' in error ? error.code : null)),
  ).toEqual(['ENOENT']);
  await fs.rename(backup, join(folder, 'charts'));
  await until('successful retry after watcher error', () => rearms.length > 0);
  await fs.writeFile(
    join(folder, 'charts/chart-1.studio.json'),
    chartFixture('chart-1', { title: 'After watcher error' }).body,
  );
  // Recovery may report either the file or its scheduled nameless rescan. Both must
  // refresh the real store, including a write made immediately after re-arming.
  await until('chart event after watcher error', () => deliveries.length > 0);
  await Promise.all(refreshing);
  expect([rearms, deliveries, (await store.getMeta('chart-1'))?.title]).toEqual([
    ['re-armed'],
    [expected(2)],
    'After watcher error',
  ]);
  await until('recovery rescan to settle', () => rescanned && refreshing.size === 0);
  await fs.writeFile(
    join(folder, 'charts/chart-1.studio.json'),
    chartFixture('chart-1', { title: 'Later watcher edit' }).body,
  );
  await until('later event after watcher recovery', () => deliveries.length > 1);
  expect([deliveries, (await store.getMeta('chart-1'))?.title]).toEqual([
    [expected(2), expected(3)],
    'Later watcher edit',
  ]);
}, 8000);

test('a missing charts directory reports once per outage and once per recovery', async () => {
  const folder = tempFolder('openstudio-watch-outage-');
  const charts = join(folder, 'charts');
  await fs.mkdir(charts);
  const reports: string[] = [];
  const gone: string[] = [];
  const changes: string[] = [];
  const watcher = watchCharts(folder, (name) => changes.push(name), {
    onError: (error) => {
      if (!(error instanceof Error) || !('code' in error)) throw error;
      reports.push(String(error.code));
    },
    onRearm: () => reports.push('recovered'),
    onFolderGone: () => gone.push('folder gone'),
  });
  cleanup.push(() => watcher.close());
  jest.useFakeTimers();
  for (let outage = 0; outage < 2; outage++) {
    await fs.rm(charts, { recursive: true });
    await until('missing charts report', () => {
      jest.advanceTimersByTime(100);
      return reports.length >= outage * 2 + 1;
    });
    // Advance the retry clock while the real directory remains absent.
    jest.advanceTimersByTime(7000);
    expect([reports, gone]).toEqual([
      outage === 0 ? ['ENOENT'] : ['ENOENT', 'recovered', 'ENOENT'],
      [],
    ]);
    await fs.mkdir(charts);
    await until('charts recovery', () => {
      jest.advanceTimersByTime(2000);
      return reports.length >= (outage + 1) * 2;
    });
    const marker = `after-${outage}`;
    // A watcher started a moment ago can miss a write made right then (the OS starts
    // delivering events asynchronously; the watcher's own rescan covers that gap), so
    // keep writing until the named event arrives.
    await until('write after recovery', async () => {
      await fs.writeFile(join(charts, marker), '');
      jest.advanceTimersByTime(50);
      return changes.includes(marker);
    });
    expect([reports, gone]).toEqual([
      Array.from({ length: outage + 1 }, () => ['ENOENT', 'recovered']).flat(),
      [],
    ]);
  }
}, 8000);

test('a served folder restored before the next confirmation keeps its server available', async () => {
  const parent = tempFolder('openstudio-folder-gap-');
  const folder = join(parent, 'library');
  const store = await createFileStore(folder, { now: () => 1000 });
  cleanup.push(() => store.close());
  const meta = await store.put(chartFixture());
  const app = createApp({
    mode: 'local',
    folder,
    token: 'test-token',
    version: 'test',
    store,
    assets: { dir: resolve(import.meta.dirname, '../fixtures/assets') },
    logger: createLogger('silent'),
  });
  const server = await startServer(app, 0);
  cleanup.push(() => server.close());
  const gone: string[] = [];
  const errors: unknown[] = [];
  let closing: Promise<void> | undefined;
  jest.useFakeTimers();
  const watcher = watchCharts(folder, () => {}, {
    onError: (error) => errors.push(error),
    onRearm: () => {},
    onFolderGone: () => {
      gone.push('gone');
      closing = server.close();
    },
  });
  cleanup.push(async () => {
    watcher.close();
    await closing;
  });
  const backup = join(parent, 'backup');
  jest.advanceTimersByTime(1999);
  await fs.rename(folder, backup);
  jest.advanceTimersByTime(1);
  // A refresh failure in the same interval uses the same confirmation state.
  await fs.readdir(folder).catch((error: unknown) => watcher.reportError(error));
  const health = await fetch(`http://127.0.0.1:${server.port}/_studio/v1/health`);
  expect([health.status, await health.json(), gone, errors]).toEqual([
    200,
    { version: 'test' },
    [],
    [],
  ]);
  await fs.rename(backup, folder);
  jest.advanceTimersByTime(2000);
  const response = await fetch(`http://127.0.0.1:${server.port}/_studio/v1/charts`, {
    headers: { 'x-openstudio-token': 'test-token' },
  });
  expect([response.status, await response.json(), gone, errors]).toEqual([
    200,
    { charts: [meta], misnamed: [] },
    [],
    [],
  ]);
}, 8000);

test('a removed served folder is reported within four seconds when a check runs a millisecond early', () => {
  const folder = tempFolder('openstudio-folder-removed-');
  mkdirSync(join(folder, 'charts'));
  jest.useFakeTimers();
  const gone: string[] = [];
  const watcher = watchCharts(folder, () => {}, {
    onError: () => {},
    onRearm: () => {},
    onFolderGone: () => gone.push('gone'),
  });
  cleanup.push(() => watcher.close());
  // Nothing here awaits, so no watcher event arrives and only the timed check can notice.
  rmSync(folder, { recursive: true });
  jest.advanceTimersByTime(2000);
  expect(gone).toEqual([]);
  jest.setSystemTime(Date.now() - 1);
  jest.advanceTimersByTime(2000);
  expect(gone).toEqual(['gone']);
});
