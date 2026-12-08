/** Serves queued provider responses over a real socket and records incoming requests. */

import { createModelClient } from '@openstudio/assistant/providers';
import type { OrganizationProvider } from '@openstudio/assistant/proxy-wire';
import { sseResponse } from '@openstudio/assistant/test/sse';
import type { AssistantDeps } from '../../src/assistant-proxy/deps';

/** A queued provider response, including an optional held SSE stream. */
export type FakeProviderResponse =
  | { frames: readonly string[]; status?: number; hold?: boolean }
  | { status: number; json: unknown };
/** A request received by the fake, with client disconnection state. */
export interface ProviderRequest {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: unknown;
  hungUp: boolean;
}
/** A fake provider with per-path response queues. */
export interface FakeProvider {
  requests: ProviderRequest[];
  /** Queues the next response for a pathname. */
  enqueue(path: string, response: FakeProviderResponse): void;
  /** Returns the base URL expected by a provider adapter. */
  baseUrl(provider: OrganizationProvider): string;
  /** Stops the test server, including any held streams. */
  close(): Promise<void>;
}

/** Starts a provider on an ephemeral port; close it in the test's finalizer.
 * @throws {Error} If the test server cannot bind a socket.
 */
export function fakeProvider(): FakeProvider {
  const requests: ProviderRequest[] = [];
  const queues = new Map<string, FakeProviderResponse[]>();
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      const raw = await request.text();
      const entry: ProviderRequest = {
        method: request.method,
        path,
        headers: Object.fromEntries(request.headers),
        body: raw ? JSON.parse(raw) : null,
        hungUp: request.signal.aborted,
      };
      requests.push(entry);
      request.signal.addEventListener(
        'abort',
        () => {
          entry.hungUp = true;
        },
        { once: true },
      );
      const queued = queues.get(path)?.shift();
      if (!queued)
        return Response.json(
          { error: { message: `No queued response for ${path}` } },
          { status: 500 },
        );
      if ('json' in queued) return Response.json(queued.json, { status: queued.status });
      if (!queued.hold) return sseResponse(queued.frames, queued.status, request.signal);
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            for (const frame of queued.frames) controller.enqueue(new TextEncoder().encode(frame));
            request.signal.addEventListener('abort', () => controller.close(), { once: true });
          },
          cancel() {
            entry.hungUp = true;
          },
        }),
        { status: queued.status ?? 200, headers: { 'content-type': 'text/event-stream' } },
      );
    },
  });
  return {
    requests,
    enqueue(path, response) {
      const queue = queues.get(path) ?? [];
      queue.push(response);
      queues.set(path, queue);
    },
    baseUrl(provider) {
      const url = server.url.origin;
      return provider === 'openrouter' || provider === 'openai' ? `${url}/api/v1` : url;
    },
    async close() {
      await server.stop(true);
    },
  };
}

/** Connects real adapters to the fake's HTTP boundary.
 * @throws {Error} Propagates provider construction failures.
 */
export function connectTo(fake: FakeProvider): AssistantDeps['connect'] {
  return (provider, key) => createModelClient(provider, { key, baseUrl: fake.baseUrl(provider) });
}
