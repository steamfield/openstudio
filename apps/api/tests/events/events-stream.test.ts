/** Covers the events stream itself: heartbeats, disconnects, guards, OpenAPI and watcher startup errors. */
import { afterEach, expect, jest, test } from 'bun:test';
import { resolve } from 'node:path';
import { HEARTBEAT } from '@openstudio/library/events';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createApp } from '../../src/app';
import { watchCharts } from '../../src/file-store/watch';
import { createLogger } from '../../src/logging';
import { tempFolder } from '../helpers/temp-folder';
import { until } from '../helpers/until';
import { cleanup, fixture } from './events.test-support';

afterEach(async () => {
  jest.useRealTimers();
  for (const close of cleanup.splice(0).reverse()) await close();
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
    '/_studio/v1/beat',
    '/_studio/v1/charts',
    '/_studio/v1/charts/{id}',
    '/_studio/v1/charts/{id}/assistant',
    '/_studio/v1/charts/{id}/last-agent-edit',
    '/_studio/v1/charts/{id}/meta',
    '/_studio/v1/charts/{id}/project',
    '/_studio/v1/charts/{id}/restore',
    '/_studio/v1/health',
    '/_studio/v1/presence',
    '/_studio/v1/projects',
    '/_studio/v1/projects/restore',
    '/_studio/v1/projects/{id}',
    '/_studio/v1/purge',
  ]);
}, 8000);

test('a watcher startup error is reported and closing remains safe', async () => {
  const folder = tempFolder('openstudio-watch-startup-');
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
