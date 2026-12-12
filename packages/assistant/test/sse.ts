/**
 * SSE and HTTP recording replay for provider adapter tests: `replayRecording` is an MSW handler for
 * the Node test network, `replayFetch` the older stubbed `fetch` (still used by tests not yet
 * moved to MSW).
 */

import { type HttpHandler, http } from 'msw';
import type { FetchTransport } from '../src/model-client';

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

/** Outbound request captured by `replayFetch`. */
export interface RecordedRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

/** Stubbed `fetch` paired with the recorded requests it received. */
export interface ReplayFetch {
  fetch: FetchTransport;
  readonly requests: RecordedRequest[];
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
      // Yield a macrotask between chunks so a network client reads them one at a time.
      if (index > 0) await new Promise((resolve) => setTimeout(resolve, 1));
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

/**
 * Creates a `fetch` implementation that replays each exchange in `recording` in order,
 * preserving frame boundaries and recording every outbound URL, headers and parsed JSON body.
 * @throws {Error} Never on construction; calling `fetch` beyond the recorded exchanges throws an error naming the exchange count.
 */
export function replayFetch(recording: Recording): ReplayFetch {
  const requests: RecordedRequest[] = [];
  let nextExchange = 0;

  const stubFetch: FetchTransport = async (input, init) => {
    const request = new Request(input, init);
    if (request.signal.aborted) throw abortError(request.signal);

    const headers: Record<string, string> = {};
    request.headers.forEach((value, name) => {
      headers[name.toLowerCase()] = value;
    });

    const rawBody =
      request.method === 'GET' || request.method === 'HEAD' ? '' : await request.text();
    let body: unknown;
    if (rawBody.length > 0) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        body = rawBody;
      }
    }
    requests.push({ url: request.url, method: request.method, headers, body });

    if (nextExchange >= recording.exchanges.length) {
      throw new Error(
        `Replay fetch exhausted: received request ${nextExchange + 1}, but recording has ${recording.exchanges.length} exchange(s).`,
      );
    }

    const exchange = recording.exchanges[nextExchange];
    nextExchange += 1;
    return sseResponse(
      exchange.events.map((event) => event.frame),
      exchange.status,
      request.signal,
    );
  };

  return { fetch: stubFetch, requests };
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
