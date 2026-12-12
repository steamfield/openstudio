/**
 * A record of the requests a test sent through an MSW network, for tests whose assertion is what
 * was sent (method, URL, headers, body, order). It listens to the network's `request:start`
 * event, so it sees every matching request, handled or not, and needs no spy on `fetch`.
 */
import { onTestFinished } from 'vitest';

/** One request as it left the code under test. */
export interface SentRequest {
  method: string;
  url: string;
  /**
   * The headers the code set, lower-cased as `Headers` stores them. Those Node's `fetch` adds to
   * every request on the wire (`TRANSPORT_HEADERS`) are left out, so an assertion covers every
   * header the code chose without pinning the runtime's defaults.
   */
  headers: Record<string, string>;
  /** The parsed JSON body, the text when it isn't JSON, or undefined when there is none. */
  body: unknown;
}

/**
 * Headers Node's `fetch` (undici) writes on every request. MSW intercepts Node requests at the
 * socket, so it sees them; in the browser it intercepts `fetch` itself and never does.
 */
export const TRANSPORT_HEADERS = new Set([
  'accept-encoding',
  'accept-language',
  'connection',
  'content-length',
  'host',
  'sec-fetch-mode',
  'user-agent',
]);

type RequestStartListener = (event: { request: Request }) => void;

/** The part of an MSW network (`setupServer()`, `defineNetwork()`) the log needs. */
export interface RequestEvents {
  events: {
    on(type: 'request:start', listener: RequestStartListener): unknown;
    removeListener(type: 'request:start', listener: RequestStartListener): unknown;
  };
}

/** The requests logged so far. */
export interface RequestLog {
  /** Logged requests whose bodies have been read so far, in send order. Prefer sent() at an assertion boundary. */
  readonly requests: SentRequest[];
  /** Every logged request in the order it was sent, once all their bodies are read. */
  sent(): Promise<SentRequest[]>;
}

/** Reads a cloned request into the common snapshot used by handlers and logs. */
export async function readRequest(request: Request): Promise<SentRequest> {
  const text = await request.text();
  let body: unknown = text === '' ? undefined : text;
  if (text !== '') {
    try {
      body = JSON.parse(text);
    } catch {
      // Not JSON: keep the text.
    }
  }
  return {
    method: request.method,
    url: request.url,
    headers: Object.fromEntries(
      [...request.headers].filter(([name]) => !TRANSPORT_HEADERS.has(name)),
    ),
    body,
  };
}

/**
 * Logs each request `network` sees whose URL `matches`, until the test finishes. Name the
 * upstream being checked (`url.origin === OPENDATA_ORIGIN`): the network also sees requests
 * to other upstreams and, in the browser, the app's own server.
 */
export function logRequests(network: RequestEvents, matches: (url: URL) => boolean): RequestLog {
  const pending: Promise<SentRequest>[] = [];
  const requests: SentRequest[] = [];
  const listener: RequestStartListener = ({ request }) => {
    if (matches(new URL(request.url))) {
      const index = pending.length;
      pending.push(
        readRequest(request.clone()).then((sent) => {
          requests[index] = sent;
          return sent;
        }),
      );
    }
  };
  network.events.on('request:start', listener);
  onTestFinished(() => {
    network.events.removeListener('request:start', listener);
  });
  return { requests, sent: () => Promise.all(pending) };
}
