/**
 * Verifies stream retries, cancellation and local delivery.
 *
 * MSW answers the served API. The direct transport in the diagnostic test pins the exact
 * transport error and mid-body TypeError, which the socket bridge cannot preserve.
 */
import { formatChartEvent } from '@openstudio/library/events';
import { network as mswNetwork } from '@openstudio/test-network/node';
import { studioRoute } from '@openstudio/test-network/studio';
import { HttpResponse } from 'msw';
import { expect, it, onTestFinished, vi } from 'vitest';
import { startEventsStream } from './events-stream';
import { onLibraryChange, onProjectsChanged, onStoreReconnect } from './library-events';

/** Delegates relative page URLs to the real fetch; only MSW fakes the server. */
const pending: Promise<void>[] = [];
const pageFetch: typeof fetch = (input, init) => {
  const response = globalThis.fetch(new URL(String(input), 'http://studio.test'), init);
  pending.push(
    response.then(
      () => {},
      () => {},
    ),
  );
  return response;
};
async function requestsSettled() {
  await Promise.all(pending.splice(0));
}

it('retries at capped delays, delivers events locally, and announces each successful reconnect once', async () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const requests: { at: number; path: string; token: string | null }[] = [];
  const events: ({ id: string; revision: number | null } | { type: 'projects' })[] = [];
  onTestFinished(onProjectsChanged(() => events.push({ type: 'projects' })));
  const reconnects: number[] = [];
  const started = Date.now();
  const firstRequest = Promise.withResolvers<void>();
  let body: ReadableStreamDefaultController<Uint8Array> | undefined;
  let failures = 4;

  mswNetwork.use(
    studioRoute('http://studio.test', async ({ request }) => {
      requests.push({
        at: Date.now() - started,
        path: new URL(request.url).pathname,
        token: request.headers.get('X-OpenStudio-Token'),
      });
      firstRequest.resolve();
      if (failures-- > 0) return HttpResponse.error();
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            body = controller;
            // Flush headers as the real events server does; Node otherwise buffers them.
            controller.enqueue(new TextEncoder().encode(': connected\n\n'));
            request.signal?.addEventListener(
              'abort',
              () => controller.error(new DOMException('Aborted', 'AbortError')),
              { once: true },
            );
          },
        }),
      );
    }),
  );

  onTestFinished(onLibraryChange((id, revision) => events.push({ id, revision })));
  onTestFinished(onStoreReconnect(() => reconnects.push(Date.now() - started)));
  const stop = startEventsStream({
    location: { kind: 'folder', path: '/charts' },
    token: { currentToken: () => 'secret', refreshToken: async () => 'secret' },
    fetch: pageFetch,
  });
  onTestFinished(stop);
  await firstRequest.promise;
  await vi.advanceTimersByTimeAsync(0);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
  expect(requests.map((r) => r.at)).toEqual([0]);
  for (const delay of [1_000, 2_000, 4_000, 5_000]) {
    const before = [...requests];
    await vi.advanceTimersByTimeAsync(delay - 1);
    await requestsSettled();
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toEqual(before);
    await vi.advanceTimersByTimeAsync(1);
    await requestsSettled();
    await vi.advanceTimersByTimeAsync(0);
  }
  expect(requests).toEqual(
    [0, 1_000, 3_000, 7_000, 12_000].map((at) => ({
      at,
      path: '/_studio/v1/events',
      token: 'secret',
    })),
  );
  body?.enqueue(new TextEncoder().encode('data: {"type":"projects"}\n\n'));
  body?.enqueue(new TextEncoder().encode(formatChartEvent({ id: 'chart-1', revision: 4 })));
  await vi.advanceTimersByTimeAsync(0);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
  expect(events).toEqual([{ type: 'projects' }, { id: 'chart-1', revision: 4 }]);
  expect(reconnects).toEqual([12_000]);
  body?.close();
  await vi.advanceTimersByTimeAsync(0);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(1_000);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
  expect(reconnects).toEqual([12_000, 13_000]);
  stop();
  await vi.advanceTimersByTimeAsync(60_000);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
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

  mswNetwork.use(
    studioRoute('http://studio.test', async ({ request }) => {
      paths.push(new URL(request.url).pathname);
      return HttpResponse.error();
    }),
  );

  const options = {
    location: { kind: 'folder', path: '/charts' },
    token: { currentToken: () => 'secret', refreshToken: async () => 'secret' },
    fetch: pageFetch,
  } as const;
  const stopWaiting = startEventsStream(options);
  stopWaiting();
  held.resolve();
  await lock;
  await vi.advanceTimersByTimeAsync(60_000);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
  expect(paths).toEqual([]);
  const stopRetry = startEventsStream(options);
  onTestFinished(stopRetry);
  await vi.waitFor(() => expect(paths).toEqual(['/_studio/v1/events']));
  stopRetry();
  await vi.advanceTimersByTimeAsync(60_000);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
  expect(paths).toEqual(['/_studio/v1/events']);
});

it('never opens a folder stream for browser storage', async () => {
  mswNetwork.use(
    studioRoute('http://studio.test', async ({ request }) => {
      paths.push(new URL(request.url).pathname);
      return new Response();
    }),
  );

  const paths: string[] = [];
  const stop = startEventsStream({
    location: { kind: 'browser' },
    token: { currentToken: () => '', refreshToken: async () => null },
    fetch: pageFetch,
  });
  onTestFinished(stop);
  await navigator.locks.request('openstudio.events', () => {});
  expect(paths).toEqual([]);
});

it('announces the first connection and backs off immediately closed successful streams to the cap', async () => {
  mswNetwork.use(
    studioRoute('http://studio.test', async () => {
      requests.push(Date.now() - start);
      first.resolve();
      return new Response(
        new ReadableStream({
          start(body) {
            body.close();
          },
        }),
      );
    }),
  );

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
    fetch: pageFetch,
  });
  onTestFinished(stop);
  await first.promise;
  await vi.advanceTimersByTimeAsync(17_000);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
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
    // MSW replaces transport errors and cannot preserve these exact diagnostic sentences
    // or the mid-body TypeError; the assertions below pin both.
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
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
  const messages = () =>
    warnings.mock.calls.map(([message, cause]) => [
      message,
      cause instanceof Error ? cause.message : cause,
    ]);
  expect(messages()).toEqual([
    ['OpenStudio events disconnected; reconnecting.', 'Server stopped.'],
  ]);
  await vi.advanceTimersByTimeAsync(5_000);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
  body?.enqueue(new TextEncoder().encode(formatChartEvent({ id: 'chart-1', revision: 2 })));
  await vi.advanceTimersByTimeAsync(0);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
  body?.error(new TypeError('Connection dropped.'));
  await vi.advanceTimersByTimeAsync(0);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
  expect(messages()).toEqual([
    ['OpenStudio events disconnected; reconnecting.', 'Server stopped.'],
    ['OpenStudio events disconnected; reconnecting.', 'Connection dropped.'],
  ]);
});

it('resets an outage backoff after a connection survives a heartbeat interval', async () => {
  mswNetwork.use(
    studioRoute('http://studio.test', async ({ request }) => {
      requests.push(Date.now() - start);
      first.resolve();
      if (failures-- > 0) return HttpResponse.error();
      return new Response(
        new ReadableStream({
          start(controller) {
            body = controller;
            // Flush headers as the real events server does; Node otherwise buffers them.
            controller.enqueue(new TextEncoder().encode(': connected\n\n'));
            request.signal?.addEventListener('abort', () =>
              controller.error(new DOMException('Aborted', 'AbortError')),
            );
          },
        }),
      );
    }),
  );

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
    fetch: pageFetch,
  });
  onTestFinished(stop);
  await first.promise;
  await vi.advanceTimersByTimeAsync(32_001);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
  body?.close();
  await vi.advanceTimersByTimeAsync(0);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(999);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
  expect(requests).toEqual([0, 1_000, 3_000, 7_000, 12_000]);
  await vi.advanceTimersByTimeAsync(1);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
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
  mswNetwork.use(
    studioRoute('http://studio.test', async ({ request }) => {
      requests.push(`${Date.now() - started} ${new URL(request.url).pathname}`);
      first.resolve();
      if (requests.length === 1)
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode(': connected\n\n'));
            },
            cancel() {
              events.push('cancelled');
            },
          }),
          { status: 401 },
        );
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(': connected\n\n'));
            request.signal?.addEventListener('abort', () => controller.close(), { once: true });
          },
        }),
      );
    }),
  );
  onTestFinished(onStoreReconnect(() => events.push('reconnected')));
  const stop = startEventsStream({
    location: { kind: 'server', host: 'studio.example.org' },
    token: {
      currentToken: () => 'csrf',
      async refreshToken() {
        await pageFetch('./');
        return 'refreshed';
      },
    },
    fetch: pageFetch,
  });
  onTestFinished(stop);
  await vi.advanceTimersByTimeAsync(0);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
  // Wait for the lock claim without hanging if no connection was scheduled.
  expect(requests).toEqual(['0 /_studio/v1/events']);
  await first.promise;
  expect(events).toEqual(['cancelled']);
  await vi.advanceTimersByTimeAsync(999);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
  expect(requests).toEqual(['0 /_studio/v1/events']);
  await vi.advanceTimersByTimeAsync(1);
  await requestsSettled();
  await vi.advanceTimersByTimeAsync(0);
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
  mswNetwork.use(
    studioRoute(
      'http://studio.test',
      async ({ request }) =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(
                new TextEncoder().encode(formatChartEvent({ id: 'chart-1', revision: 2, editor })),
              );
              request.signal?.addEventListener('abort', () => controller.close(), { once: true });
            },
          }),
        ),
    ),
  );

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
    fetch: pageFetch,
  });
  onTestFinished(stop);
  await vi.waitFor(() =>
    expect(received).toEqual([{ id: 'chart-1', revision: 2, change: undefined, editor }]),
  );
});
