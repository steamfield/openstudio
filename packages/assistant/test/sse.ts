/**
 * SSE and HTTP recording replay for provider adapter tests: `replayRecording` is an MSW handler for
 * the Node test network, and `sseResponse` builds the streamed response it and other handlers
 * answer with.
 */

import { type HttpHandler, http } from 'msw';

/** Resolves on the next macrotask, without a timer that fake timers could hold. */
function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

/** One captured SSE frame (or HTTP error body) inside a recorded exchange. */
export interface RecordedEvent {
  frame: string;
  payload?: unknown;
}

/** One recorded HTTP exchange from a live spike run or documented-format fixture. */
export interface RecordedExchange {
  url: string;
  status: number;
  request: unknown;
  headers: Record<string, string>;
  events: RecordedEvent[];
  sdkPayloads?: unknown[];
  sdkMissing?: { path: string; value: unknown }[];
}

/** Top-level structure of the JSON recording files under `test/recordings/`. */
export interface Recording {
  provider: string;
  transport: string;
  model: string;
  date: string;
  origin: string;
  source?: 'documented';
  docs?: string;
  exchanges: RecordedExchange[];
}

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException('The operation was aborted.', 'AbortError');
}

function contentTypeFor(frames: readonly string[], status: number): string {
  if (status >= 400) {
    const first = frames.find((frame) => frame.trim().length > 0)?.trimStart();
    if (first && (first.startsWith('{') || first.startsWith('['))) {
      return 'application/json; charset=utf-8';
    }
  }
  return 'text/event-stream; charset=utf-8';
}

/**
 * Builds a streamed HTTP `Response` delivering each string in `frames` as its own chunk
 * so split SSE frames and tool arguments remain split across reads.
 * @throws {Error} Never.
 */
export function sseResponse(
  frames: readonly string[],
  status = 200,
  signal?: AbortSignal,
): Response {
  const encoder = new TextEncoder();
  let index = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      // Yield a macrotask between chunks so a network client reads them one at a time. A
      // MessageChannel message, not a timer: a test that holds the clock with fake timers
      // would otherwise stall the stream after its first chunk.
      if (index > 0) await nextTask();
      if (signal?.aborted) {
        controller.error(abortError(signal));
        return;
      }
      if (index >= frames.length) {
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(frames[index]));
      index += 1;
    },
  });
  return new Response(body, {
    status,
    headers: { 'content-type': contentTypeFor(frames, status) },
  });
}

/** How `replayRecording` answers, beyond the recording itself. */
export interface ReplayOptions {
  /** Overrides the response's content type, for a recording of a plain JSON endpoint. */
  contentType?: string;
}

/**
 * An MSW handler that answers each request to `url` with the next exchange of `recording`, in
 * order, delivering every frame as its own chunk. Add it with `network.use(...)` and read what
 * was sent with the upstream's request log. A request past the last exchange gets a 500 whose
 * text names the exchange count.
 */
export function replayRecording(
  url: string,
  recording: Recording,
  options: ReplayOptions = {},
): HttpHandler {
  let nextExchange = 0;
  return http.all(url, ({ request }) => {
    if (nextExchange >= recording.exchanges.length) {
      return new Response(
        `Replay exhausted: received request ${nextExchange + 1}, but recording has ${recording.exchanges.length} exchange(s).`,
        { status: 500 },
      );
    }
    const exchange = recording.exchanges[nextExchange];
    nextExchange += 1;
    const response = sseResponse(
      exchange.events.map((event) => event.frame),
      exchange.status,
      request.signal,
    );
    if (options.contentType) response.headers.set('content-type', options.contentType);
    return response;
  });
}
