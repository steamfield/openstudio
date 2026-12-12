/**
 * Verifies stream retries, cancellation and local delivery.
 *
 * Every test hands the stream its own `fetch` instead of faking the network with MSW. The stream
 * requests the relative path `/_studio/v1/events`, which Node's `fetch` cannot resolve (there is
 * no page origin), and the tests hold the response body open, error it and cancel it under fake
 * timers, which they drive through the body's own controller.
 */
import { formatChartEvent } from '@openstudio/library/events';
import { expect, it, onTestFinished, vi } from 'vitest';
import { startEventsStream } from './events-stream';
import { onLibraryChange, onStoreReconnect } from './library-events';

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

it('a signed-out server stream cancels its body and reconnects after the wait without refreshing', async () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const requests: string[] = [];
  const events: string[] = [];
  const started = Date.now();
  const first = Promise.withResolvers<void>();
  const network: typeof fetch = async (input, init) => {
    requests.push(`${Date.now() - started} ${String(input)}`);
    first.resolve();
    if (requests.length === 1)
      return new Response(
        new ReadableStream({
          cancel() {
            events.push('cancelled');
          },
        }),
        { status: 401 },
      );
    return new Response(
      new ReadableStream({
        start(controller) {
          init?.signal?.addEventListener('abort', () => controller.close(), { once: true });
        },
      }),
    );
  };
  onTestFinished(onStoreReconnect(() => events.push('reconnected')));
  const stop = startEventsStream({
    location: { kind: 'server', host: 'studio.example.org' },
    token: {
      currentToken: () => 'csrf',
      async refreshToken() {
        await network('./');
        return 'refreshed';
      },
    },
    fetch: network,
  });
  onTestFinished(stop);
  await vi.advanceTimersByTimeAsync(0);
  // Wait for the lock claim without hanging if no connection was scheduled.
  expect(requests).toEqual(['0 /_studio/v1/events']);
  await first.promise;
  expect(events).toEqual(['cancelled']);
  await vi.advanceTimersByTimeAsync(999);
  expect(requests).toEqual(['0 /_studio/v1/events']);
  await vi.advanceTimersByTimeAsync(1);
  expect({ requests, events }).toEqual({
    requests: ['0 /_studio/v1/events', '1000 /_studio/v1/events'],
    events: ['cancelled', 'reconnected'],
  });
  stop();
  await vi.waitFor(async () =>
    expect(await navigator.locks.query()).toEqual({ held: [], pending: [] }),
  );
});

it('delivers a server frame with its editor to library listeners', async () => {
  const editor = { id: 'bea', name: 'Bea' };
  const received: unknown[] = [];
  onTestFinished(
    onLibraryChange((id, revision, change, editor) =>
      received.push({ id, revision, change, editor }),
    ),
  );
  const stop = startEventsStream({
    location: { kind: 'server', host: 'studio.example.org' },
    token: { currentToken: () => 'csrf', refreshToken: async () => 'csrf' },
    fetch: async (_input, init) =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(
              new TextEncoder().encode(formatChartEvent({ id: 'chart-1', revision: 2, editor })),
            );
            init?.signal?.addEventListener('abort', () => controller.close(), { once: true });
          },
        }),
      ),
  });
  onTestFinished(stop);
  await vi.waitFor(() =>
    expect(received).toEqual([{ id: 'chart-1', revision: 2, change: undefined, editor }]),
  );
});
