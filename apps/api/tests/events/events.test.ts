import { afterEach, expect, jest, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { type ChartEvent, HEARTBEAT, readChartEvents } from '@openstudio/library/events';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createApp } from '../../src/app';
import { createFileStore } from '../../src/file-store/file-store';
import { watchCharts } from '../../src/file-store/watch';
import { createLogger } from '../../src/logging';
import { startServer } from '../../src/server';
import { until } from '../helpers/until';

const cleanup: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  jest.useRealTimers();
  for (const close of cleanup.splice(0).reverse()) await close();
}, 8000);

async function fixture(now: () => number = () => 1000) {
  const folder = await fs.mkdtemp(join(tmpdir(), 'openstudio-events-'));
  cleanup.push(() => fs.rm(folder, { recursive: true, force: true }));
  const logs: Record<string, unknown>[] = [];
  const store = await createFileStore(folder, {
    now,
    logger: createLogger('warn', {
      write: (line: string) => {
        logs.push(JSON.parse(line));
      },
    }),
  });
  cleanup.push(() => store.close());
  await store.put(chartFixture());
  const errors: unknown[] = [];
  const rearms: string[] = [];
  const notified = new Set<string>();
  const refreshing = new Set<Promise<void>>();
  const watcher = watchCharts(
    folder,
    (name) => {
      notified.add(name);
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
  let marker = 0;
  const drain = async () => {
    const name = `.barrier-${marker++}`;
    await fs.writeFile(join(folder, 'charts', name), '');
    await until(`watcher barrier ${name}`, () => notified.has(name));
    await Promise.all(refreshing);
    expect(errors).toEqual([]);
  };
  const shutdown = new AbortController();
  const active = new Set<(event: ChartEvent) => void>();
  const deliveries: ChartEvent[] = [];
  const app = createApp({
    mode: 'local',
    folder,
    token: 'test-token',
    version: 'test',
    assets: { dir: resolve(import.meta.dirname, '../fixtures/assets') },
    store: Object.assign(Object.create(store), {
      subscribe(listener: (event: ChartEvent) => void) {
        active.add(listener);
        const off = store.subscribe((event) => {
          deliveries.push(event);
          listener(event);
        });
        return () => {
          off();
          active.delete(listener);
        };
      },
    }),
    events: { signal: shutdown.signal },
    logger: createLogger('silent'),
  });
  const server = await startServer(app, 0);
  cleanup.push(() => server.close());
  // End streams before waiting for the server to drain, even after a failed assertion.
  cleanup.push(() => shutdown.abort());
  const base = `http://127.0.0.1:${server.port}`;
  const headers = { 'x-openstudio-token': 'test-token', origin: base };
  async function connect() {
    const abort = new AbortController();
    cleanup.push(() => abort.abort());
    const response = await fetch(`${base}/_studio/v1/events`, { headers, signal: abort.signal });
    expect([response.status, response.headers.get('content-type')]).toEqual([
      200,
      'text/event-stream',
    ]);
    if (!response.body) throw new Error('Missing events body');
    const events: ChartEvent[] = [];
    const done = readChartEvents(response.body, (event) => events.push(event)).catch(
      (error: unknown) => {
        if (!(error instanceof Error) || error.name !== 'AbortError') throw error;
      },
    );
    return { events, abort, done };
  }
  return {
    folder,
    logs,
    store,
    watcher,
    drain,
    rearms,
    notified,
    refreshing,
    shutdown,
    active,
    deliveries,
    app,
    base,
    headers,
    connect,
  };
}

const expected = (revision: number) => ({ id: 'chart-1', revision });

test('an outside write with preserved size and mtime advances the revision exactly once', async () => {
  const f = await fixture();
  const path = join(f.folder, 'charts/chart-1.studio.json');
  await fs.utimes(path, new Date(2000), new Date(2000));
  await f.drain();
  const stream = await f.connect();
  expect((await f.store.getMeta('chart-1'))?.revision).toBe(1);
  const before = await fs.readFile(path, 'utf8');
  const text = before.replace('"title": "Revenue"', '"title": "Outside"');
  expect(text).not.toBe(before);
  expect(text.length).toBe(before.length);
  await fs.writeFile(path, text);
  await fs.utimes(path, new Date(2000), new Date(2000));
  await f.drain();
  await until('first chart event', () => stream.events.length > 0);
  expect([stream.events, f.deliveries]).toEqual([[expected(2)], [expected(2)]]);
  expect((await f.store.get('chart-1'))?.body).toBe(text);
}, 8000);

test('an editor PUT emits once and its watched rename adds no echo', async () => {
  const f = await fixture();
  const stream = await f.connect();
  const response = await fetch(`${f.base}/_studio/v1/charts/chart-1`, {
    method: 'PUT',
    headers: { ...f.headers, 'if-match': '"1"' },
    body: chartFixture('chart-1', { title: 'Editor' }).body,
  });
  expect(response.status).toBe(200);
  const meta = await response.json();
  expect(meta.revision).toBe(2);
  await f.drain();
  await until('first chart event', () => stream.events.length > 0);
  expect([stream.events, f.deliveries]).toEqual([[expected(2)], [expected(2)]]);
}, 8000);

test('touching the same bytes and unrelated or invalid filenames emits nothing', async () => {
  const f = await fixture();
  const stream = await f.connect();
  const path = join(f.folder, 'charts/chart-1.studio.json');
  const before = await f.store.getMeta('chart-1');
  await fs.utimes(path, new Date(2000), new Date(2000));
  await fs.writeFile(join(f.folder, 'charts/invalid name.studio.json'), chartFixture().body);
  await fs.writeFile(join(f.folder, 'charts/README'), 'ignored');
  await f.drain();
  expect([stream.events, f.deliveries, await f.store.getMeta('chart-1')]).toEqual([[], [], before]);
}, 8000);

test('delete and restore each emit once despite the watched moves', async () => {
  const f = await fixture();
  const stream = await f.connect();
  const deleted = await fetch(`${f.base}/_studio/v1/charts/chart-1?at=2000`, {
    method: 'DELETE',
    headers: f.headers,
  });
  expect([deleted.status, await deleted.text()]).toEqual([204, '']);
  await f.drain();
  await until('first chart event', () => stream.events.length > 0);
  expect([stream.events, f.deliveries]).toEqual([[expected(2)], [expected(2)]]);
  const restored = await fetch(`${f.base}/_studio/v1/charts/chart-1/restore`, {
    method: 'POST',
    headers: f.headers,
  });
  expect([restored.status, await restored.text()]).toEqual([204, '']);
  await f.drain();
  await until('second chart event', () => stream.events.length > 1);
  expect([stream.events, f.deliveries]).toEqual([
    [expected(2), expected(3)],
    [expected(2), expected(3)],
  ]);
}, 8000);

test('an outside removal and recreation keep advancing revisions', async () => {
  const f = await fixture();
  const stream = await f.connect();
  const path = join(f.folder, 'charts/chart-1.studio.json');
  const text = await fs.readFile(path, 'utf8');
  await fs.unlink(path);
  await f.drain();
  await until('first chart event', () => stream.events.length > 0);
  expect([stream.events, f.deliveries, await f.store.get('chart-1')]).toEqual([
    [expected(2)],
    [expected(2)],
    null,
  ]);
  await fs.writeFile(path, text);
  await f.drain();
  await until('second chart event', () => stream.events.length > 1);
  expect([stream.events, f.deliveries]).toEqual([
    [expected(2), expected(3)],
    [expected(2), expected(3)],
  ]);
}, 8000);

test('fake timers send heartbeats every 20 seconds and shutdown ends the stream', async () => {
  const f = await fixture();
  f.watcher.close();
  jest.useFakeTimers();
  const response = await f.app.request(`${f.base}/_studio/v1/events`, {
    headers: { ...f.headers, host: new URL(f.base).host },
  });
  if (!response.body) throw new Error('Missing events body');
  const reader = response.body.getReader();
  cleanup.push(() => reader.cancel());
  const decode = new TextDecoder();
  expect(decode.decode((await reader.read()).value)).toBe(HEARTBEAT);
  let arrivedEarly = false;
  const next = reader.read().then((frame) => {
    arrivedEarly = true;
    return frame;
  });
  jest.advanceTimersByTime(19_999);
  await Promise.resolve();
  expect(arrivedEarly).toBe(false);
  jest.advanceTimersByTime(1);
  expect(decode.decode((await next).value)).toBe(HEARTBEAT);
  jest.advanceTimersByTime(20_000);
  expect(decode.decode((await reader.read()).value)).toBe(HEARTBEAT);
  f.shutdown.abort();
  expect(await reader.read()).toEqual({ done: true, value: undefined });
  jest.advanceTimersByTime(20_000);
  expect([[...f.active], f.deliveries, jest.getTimerCount()]).toEqual([[], [], 0]);
}, 8000);

test('disconnecting the client removes its real store subscription and heartbeat timer', async () => {
  const f = await fixture();
  f.watcher.close();
  jest.useFakeTimers();
  const stream = await f.connect();
  stream.abort.abort();
  await stream.done;
  await until('subscription removal', () => f.active.size === 0);
  await f.store.put(chartFixture('chart-1', { title: 'After disconnect' }));
  jest.advanceTimersByTime(20_000);
  expect([stream.events, f.deliveries, [...f.active], jest.getTimerCount()]).toEqual([
    [],
    [],
    [],
    0,
  ]);
}, 8000);

test('events use the token and Host guards, reject unknown queries and appear in OpenAPI', async () => {
  const f = await fixture();
  const missing = await fetch(`${f.base}/_studio/v1/events`);
  expect(missing.status).toBe(403);
  const foreign = await fetch(`${f.base}/_studio/v1/events`, {
    headers: { ...f.headers, host: 'evil.example' },
  });
  const unknown = await fetch(`${f.base}/_studio/v1/events?extra=1`, { headers: f.headers });
  expect([
    missing.status,
    await missing.text(),
    foreign.status,
    await foreign.text(),
    unknown.status,
    (await unknown.json()).error.code,
  ]).toEqual([403, '', 421, '', 400, 'bad_request']);
  const spec = await (await fetch(`${f.base}/openapi.json`)).json();
  expect(spec.paths['/_studio/v1/events'].get).toEqual({
    operationId: 'chartEvents',
    responses: {
      '200': {
        description:
          'Chart writes as data: {id, revision} frames; : ping comments every 20 seconds',
        content: { 'text/event-stream': { schema: { type: 'string' } } },
      },
      '400': {
        description: 'Unknown query key',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
      },
      '403': { description: 'Missing or invalid local token (empty body)' },
      '421': { description: 'Non-loopback Host (empty body)' },
    },
  });
}, 8000);

test('the memory store does not mount an events route', async () => {
  const app = createApp({
    mode: 'local',
    folder: '/unused',
    token: 't',
    version: 'test',
    assets: { dir: resolve(import.meta.dirname, '../fixtures/assets') },
    store: createMemoryStore(),
    logger: createLogger('silent'),
  });
  const response = await app.request('http://127.0.0.1/_studio/v1/events', {
    headers: { host: '127.0.0.1', 'x-openstudio-token': 't' },
  });
  expect([response.status, (await response.json()).error.code]).toEqual([404, 'not_found']);
  const spec = await (
    await app.request('http://127.0.0.1/openapi.json', { headers: { host: '127.0.0.1' } })
  ).json();
  expect(Object.keys(spec.paths).sort()).toEqual([
    '/_studio/v1/charts',
    '/_studio/v1/charts/{id}',
    '/_studio/v1/charts/{id}/assistant',
    '/_studio/v1/charts/{id}/meta',
    '/_studio/v1/charts/{id}/restore',
    '/_studio/v1/health',
    '/_studio/v1/presence',
    '/_studio/v1/purge',
  ]);
}, 8000);

test('a watcher startup error is reported and closing remains safe', async () => {
  const folder = await fs.mkdtemp(join(tmpdir(), 'openstudio-watch-startup-'));
  cleanup.push(() => fs.rm(folder, { recursive: true, force: true }));
  const errors: unknown[] = [];
  const watcher = watchCharts(
    folder,
    () => {
      throw new Error('Unexpected change');
    },
    {
      onError: (error) => errors.push(error),
      onRearm: () => {},
      onFolderGone: () => {
        throw new Error('Served folder unexpectedly disappeared');
      },
    },
  );
  cleanup.push(() => watcher.close());
  expect(
    errors.map((error) => (error instanceof Error && 'code' in error ? error.code : null)),
  ).toEqual(['ENOENT']);
}, 8000);

test('a read or stale conditional PUT that discovers outside bytes emits only that change', async () => {
  const f = await fixture();
  const stream = await f.connect();
  // Force detection through another entry point before the watcher's coalesced callback.
  await fs.writeFile(
    join(f.folder, 'charts/chart-1.studio.json'),
    chartFixture('chart-1', { title: 'Outside first' }).body,
  );
  const refused = await fetch(`${f.base}/_studio/v1/charts/chart-1`, {
    method: 'PUT',
    headers: { ...f.headers, 'if-match': '"1"' },
    body: chartFixture('chart-1', { title: 'Must not land' }).body,
  });
  expect([refused.status, (await refused.json()).error.current.revision]).toEqual([412, 2]);
  await f.drain();
  await until('first chart event', () => stream.events.length > 0);
  expect([stream.events, f.deliveries]).toEqual([[expected(2)], [expected(2)]]);
}, 8000);

test('purging a deleted chart emits its removal and a new PUT advances past it', async () => {
  const f = await fixture();
  const stream = await f.connect();
  await f.store.delete('chart-1', 2000);
  expect(await f.store.purge(3000)).toBe(1);
  const meta = await f.store.put(chartFixture());
  await f.drain();
  await until('three chart events', () => stream.events.length >= 3);
  expect([stream.events, f.deliveries, meta.revision]).toEqual([
    [expected(2), expected(3), expected(4)],
    [expected(2), expected(3), expected(4)],
    4,
  ]);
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
    stream.events.sort((a, b) => a.id.localeCompare(b.id)),
    f.deliveries.sort((a, b) => a.id.localeCompare(b.id)),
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

test('a throwing subscriber is logged without failing a landed write or stopping other listeners', async () => {
  const f = await fixture();
  const stream = await f.connect();
  const off = f.store.subscribe(() => {
    throw new TypeError('private listener details');
  });
  cleanup.push(off);
  const later: ChartEvent[] = [];
  cleanup.push(f.store.subscribe((event) => later.push(event)));
  const record = chartFixture('chart-1', { title: 'Landed' });
  const meta = await f.store.put(record);
  await f.drain();
  await until('healthy subscriber event', () => stream.events.length > 0);
  expect([stream.events, f.deliveries, later, (await f.store.get('chart-1'))?.meta]).toEqual([
    [expected(2)],
    [expected(2)],
    [expected(2)],
    meta,
  ]);
  expect(
    f.logs.map(({ level, msg, id, revision, errorClass }) => ({
      level,
      msg,
      id,
      revision,
      errorClass,
    })),
  ).toEqual([
    {
      level: 'error',
      msg: 'chart event listener failed',
      id: 'chart-1',
      revision: 2,
      errorClass: 'TypeError',
    },
  ]);
  expect(
    f.logs.every((record) => !JSON.stringify(record).includes('private listener details')),
  ).toBe(true);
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
  await f.drain();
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
  const parent = await fs.mkdtemp(join(tmpdir(), 'openstudio-watch-retry-'));
  const folder = join(parent, 'library');
  cleanup.push(() => fs.rm(parent, { recursive: true, force: true }));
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
  const folder = await fs.mkdtemp(join(tmpdir(), 'openstudio-watch-outage-'));
  cleanup.push(() => fs.rm(folder, { recursive: true, force: true }));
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
  const parent = await fs.mkdtemp(join(tmpdir(), 'openstudio-folder-gap-'));
  cleanup.push(() => fs.rm(parent, { recursive: true, force: true }));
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
