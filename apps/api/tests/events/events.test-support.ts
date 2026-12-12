/** Shared real-folder store and server fixture for the events tests. */
import { expect } from 'bun:test';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { type ChartEvent, readChartEvents } from '@openstudio/library/events';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createApp } from '../../src/app';
import { createFileStore } from '../../src/file-store/file-store';
import { watchCharts } from '../../src/file-store/watch';
import { createLogger } from '../../src/logging';
import { startServer } from '../../src/server';
import { until } from '../helpers/until';

export const cleanup: (() => void | Promise<void>)[] = [];

export async function fixture(now: () => number = () => 1000) {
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

export const expected = (revision: number) => ({ id: 'chart-1', revision });
