/**
 * SSE and HTTP recording replay harness over a stubbed `fetch` for provider adapter tests.
 */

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
    pull(controller) {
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
