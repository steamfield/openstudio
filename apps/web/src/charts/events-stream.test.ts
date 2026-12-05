import { formatChartEvent } from '@openstudio/library/events';
import { expect, it, onTestFinished, vi } from 'vitest';
import { startEventsStream } from './events-stream';
import { onLibraryChange, onStoreReconnect } from './library-events';

it('stops requesting events and releases the lock when a refused token cannot be refreshed', async () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const requests: { path: string; token: string | null }[] = [];
  const refreshes: string[] = [];
  const refreshed = Promise.withResolvers<void>();
  const stop = startEventsStream({
    location: { kind: 'folder', path: '/charts' },
    token: {
      currentToken: () => 'expired',
      refreshToken: async (rejected) => {
        refreshes.push(rejected);
        refreshed.resolve();
        return null;
      },
    },
    fetch: async (input, init) => {
      requests.push({
        path: String(input),
        token: new Headers(init?.headers).get('X-OpenStudio-Token'),
      });
      return new Response(null, { status: 403 });
    },
  });
  onTestFinished(stop);
  await refreshed.promise;
  await vi.advanceTimersByTimeAsync(60_000);
  expect({ requests, refreshes, locks: await navigator.locks.query() }).toEqual({
    requests: [{ path: '/_studio/v1/events', token: 'expired' }],
    refreshes: ['expired'],
    locks: { held: [], pending: [] },
  });
});

it('reconnects after the backoff with a refreshed token and delivers events', async () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const started = Date.now();
  const requests: { at: number; path: string; token: string | null }[] = [];
  const refreshes: string[] = [];
  const events: { id: string; revision: number | null }[] = [];
  const reconnects: number[] = [];
  const refreshed = Promise.withResolvers<void>();
  let token = 'expired';
  onTestFinished(onLibraryChange((id, revision) => events.push({ id, revision })));
  onTestFinished(onStoreReconnect(() => reconnects.push(Date.now() - started)));
  const stop = startEventsStream({
    location: { kind: 'folder', path: '/charts' },
    token: {
      currentToken: () => token,
      refreshToken: async (rejected) => {
        refreshes.push(rejected);
        token = 'fresh';
        refreshed.resolve();
        return token;
      },
    },
    fetch: async (input, init) => {
      const credential = new Headers(init?.headers).get('X-OpenStudio-Token');
      requests.push({ at: Date.now() - started, path: String(input), token: credential });
      if (credential !== 'fresh') return new Response(null, { status: 403 });
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              new TextEncoder().encode(formatChartEvent({ id: 'chart-1', revision: 4 })),
            );
            init?.signal?.addEventListener(
              'abort',
              () => controller.error(new DOMException('Aborted', 'AbortError')),
              { once: true },
            );
          },
        }),
      );
    },
  });
  onTestFinished(stop);
  await refreshed.promise;
  await vi.advanceTimersByTimeAsync(999);
  expect(requests).toEqual([{ at: 0, path: '/_studio/v1/events', token: 'expired' }]);
  await vi.advanceTimersByTimeAsync(1);
  expect({ requests, refreshes, events, reconnects }).toEqual({
    requests: [
      { at: 0, path: '/_studio/v1/events', token: 'expired' },
      { at: 1_000, path: '/_studio/v1/events', token: 'fresh' },
    ],
    refreshes: ['expired'],
    events: [{ id: 'chart-1', revision: 4 }],
    reconnects: [1_000],
  });
});

it('retries at capped delays, delivers events locally, and announces each successful reconnect once', async () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const requests: { at: number; path: string; token: string | null }[] = [];
  const events: { id: string; revision: number | null }[] = [];
  const reconnects: number[] = [];
  const started = Date.now();
  const firstRequest = Promise.withResolvers<void>();
  let body: ReadableStreamDefaultController<Uint8Array> | undefined;
  let failures = 4;
  const network: typeof fetch = async (input, init) => {
    requests.push({
      at: Date.now() - started,
      path: String(input),
      token: new Headers(init?.headers).get('X-OpenStudio-Token'),
    });
    firstRequest.resolve();
    if (failures-- > 0) throw new TypeError('Server is stopped.');
    return new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          body = controller;
          init?.signal?.addEventListener(
            'abort',
            () => controller.error(new DOMException('Aborted', 'AbortError')),
            { once: true },
          );
        },
      }),
    );
  };
  onTestFinished(onLibraryChange((id, revision) => events.push({ id, revision })));
  onTestFinished(onStoreReconnect(() => reconnects.push(Date.now() - started)));
  const stop = startEventsStream({
    location: { kind: 'folder', path: '/charts' },
    token: { currentToken: () => 'secret', refreshToken: async () => 'secret' },
    fetch: network,
  });
  onTestFinished(stop);
  await firstRequest.promise;
  await vi.advanceTimersByTimeAsync(0);
  expect(requests.map((r) => r.at)).toEqual([0]);
  for (const delay of [1_000, 2_000, 4_000, 5_000]) {
    const before = [...requests];
    await vi.advanceTimersByTimeAsync(delay - 1);
    expect(requests).toEqual(before);
    await vi.advanceTimersByTimeAsync(1);
  }
  expect(requests).toEqual(
    [0, 1_000, 3_000, 7_000, 12_000].map((at) => ({
      at,
      path: '/_studio/v1/events',
      token: 'secret',
    })),
  );
  body?.enqueue(new TextEncoder().encode(formatChartEvent({ id: 'chart-1', revision: 4 })));
  await vi.advanceTimersByTimeAsync(0);
  expect(events).toEqual([{ id: 'chart-1', revision: 4 }]);
  expect(reconnects).toEqual([12_000]);
  body?.close();
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(reconnects).toEqual([12_000, 13_000]);
  stop();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(requests.map((r) => r.at)).toEqual([0, 1_000, 3_000, 7_000, 12_000, 13_000]);
  await vi.waitFor(async () =>
    expect(await navigator.locks.query()).toEqual({ held: [], pending: [] }),
  );
});

it('cancels a waiting claim and a pending retry without opening another stream', async () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const held = Promise.withResolvers<void>();
  const acquired = Promise.withResolvers<void>();
  const lock = navigator.locks.request('openstudio.events', async () => {
    acquired.resolve();
    await held.promise;
  });
  onTestFinished(async () => {
    held.resolve();
    await lock;
  });
  await acquired.promise;
  const paths: string[] = [];
  const network: typeof fetch = async (input) => {
    paths.push(String(input));
    throw new TypeError('Server is stopped.');
  };
  const options = {
    location: { kind: 'folder', path: '/charts' },
    token: { currentToken: () => 'secret', refreshToken: async () => 'secret' },
    fetch: network,
  } as const;
  const stopWaiting = startEventsStream(options);
  stopWaiting();
  held.resolve();
  await lock;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(paths).toEqual([]);
  const stopRetry = startEventsStream(options);
  onTestFinished(stopRetry);
  await vi.waitFor(() => expect(paths).toEqual(['/_studio/v1/events']));
  stopRetry();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(paths).toEqual(['/_studio/v1/events']);
});

it('never opens a folder stream for browser storage', async () => {
  const paths: string[] = [];
  const stop = startEventsStream({
    location: { kind: 'browser' },
    token: { currentToken: () => '', refreshToken: async () => null },
    fetch: async (input) => {
      paths.push(String(input));
      return new Response();
    },
  });
  onTestFinished(stop);
  await navigator.locks.request('openstudio.events', () => {});
  expect(paths).toEqual([]);
});

it('announces the first connection and backs off immediately closed successful streams to the cap', async () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const warnings = vi.spyOn(console, 'warn');
  onTestFinished(() => warnings.mockRestore());
  const start = Date.now();
  const requests: number[] = [];
  const connected: number[] = [];
  const first = Promise.withResolvers<void>();
  onTestFinished(onStoreReconnect(() => connected.push(Date.now() - start)));
  const stop = startEventsStream({
    location: { kind: 'folder', path: '/charts' },
    token: { currentToken: () => 'secret', refreshToken: async () => 'secret' },
    fetch: async () => {
      requests.push(Date.now() - start);
      first.resolve();
      return new Response(
        new ReadableStream({
          start(body) {
            body.close();
          },
        }),
      );
    },
  });
  onTestFinished(stop);
  await first.promise;
  await vi.advanceTimersByTimeAsync(17_000);
  expect(
    warnings.mock.calls.map(([message, cause]) => [
      message,
      cause instanceof Error ? cause.message : cause,
    ]),
  ).toEqual([['OpenStudio events disconnected; reconnecting.', 'OpenStudio events stream ended.']]);
  expect({ requests, connected }).toEqual({
    requests: [0, 1_000, 3_000, 7_000, 12_000, 17_000],
    connected: [0, 1_000, 3_000, 7_000, 12_000, 17_000],
  });
});

it('warns once through failed attempts and warns again after a successful connection', async () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const warnings = vi.spyOn(console, 'warn');
  onTestFinished(() => warnings.mockRestore());
  const first = Promise.withResolvers<void>();
  let failures = 4;
  let body: ReadableStreamDefaultController<Uint8Array> | undefined;
  const stop = startEventsStream({
    location: { kind: 'folder', path: '/charts' },
    token: { currentToken: () => 'secret', refreshToken: async () => 'secret' },
    fetch: async (_input, init) => {
      first.resolve();
      if (failures-- > 0) throw new TypeError('Server stopped.');
      return new Response(
        new ReadableStream({
          start(controller) {
            body = controller;
            init?.signal?.addEventListener('abort', () =>
              controller.error(new DOMException('Aborted', 'AbortError')),
            );
          },
        }),
      );
    },
  });
  onTestFinished(stop);
  await first.promise;
  await vi.advanceTimersByTimeAsync(7_000);
  const messages = () =>
    warnings.mock.calls.map(([message, cause]) => [
      message,
      cause instanceof Error ? cause.message : cause,
    ]);
  expect(messages()).toEqual([
    ['OpenStudio events disconnected; reconnecting.', 'Server stopped.'],
  ]);
  await vi.advanceTimersByTimeAsync(5_000);
  body?.enqueue(new TextEncoder().encode(formatChartEvent({ id: 'chart-1', revision: 2 })));
  await vi.advanceTimersByTimeAsync(0);
  body?.error(new TypeError('Connection dropped.'));
  await vi.advanceTimersByTimeAsync(0);
  expect(messages()).toEqual([
    ['OpenStudio events disconnected; reconnecting.', 'Server stopped.'],
    ['OpenStudio events disconnected; reconnecting.', 'Connection dropped.'],
  ]);
});

it('resets an outage backoff after a connection survives a heartbeat interval', async () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const start = Date.now();
  const requests: number[] = [];
  const first = Promise.withResolvers<void>();
  let failures = 4;
  let body: ReadableStreamDefaultController<Uint8Array> | undefined;
  const stop = startEventsStream({
    location: { kind: 'folder', path: '/charts' },
    token: { currentToken: () => 'secret', refreshToken: async () => 'secret' },
    fetch: async (_input, init) => {
      requests.push(Date.now() - start);
      first.resolve();
      if (failures-- > 0) throw new TypeError('Server stopped.');
      return new Response(
        new ReadableStream({
          start(controller) {
            body = controller;
            init?.signal?.addEventListener('abort', () =>
              controller.error(new DOMException('Aborted', 'AbortError')),
            );
          },
        }),
      );
    },
  });
  onTestFinished(stop);
  await first.promise;
  await vi.advanceTimersByTimeAsync(32_001);
  body?.close();
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(999);
  expect(requests).toEqual([0, 1_000, 3_000, 7_000, 12_000]);
  await vi.advanceTimersByTimeAsync(1);
  expect(requests).toEqual([0, 1_000, 3_000, 7_000, 12_000, 33_001]);
});
