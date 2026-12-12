/**
 * A record of the requests a test sent through an MSW network, for tests whose assertion is what
 * was sent (method, URL, headers, body, order). Observe `request:start` to include unhandled
 * requests, or record requests inside a responder. Both use the same ordered snapshots.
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
  /** Metadata arrives in send order; bodies fill in as read. Prefer sent() at an assertion boundary. */
  readonly requests: SentRequest[];
  /** Every logged request in the order it was sent, once all their bodies are read. */
  sent(): Promise<SentRequest[]>;
}

function requestMetadata(request: Request): SentRequest {
  return {
    method: request.method,
    url: request.url,
    headers: Object.fromEntries(
      [...request.headers].filter(([name]) => !TRANSPORT_HEADERS.has(name)),
    ),
    body: undefined,
  };
}

async function readBody(request: Request): Promise<unknown> {
  const text = await request.text();
  let body: unknown = text === '' ? undefined : text;
  if (text !== '') {
    try {
      body = JSON.parse(text);
    } catch {
      // Not JSON: keep the text.
    }
  }
  return body;
}

/** A log a responder records directly, awaiting that request before sending its response. */
export interface RequestRecorder extends RequestLog {
  record(request: Request): Promise<SentRequest>;
}

/** Shares the same dense, ordered snapshots between event observers and answering handlers. */
export function createRequestLog(): RequestRecorder {
  const pending: Promise<SentRequest>[] = [];
  const requests: SentRequest[] = [];
  return {
    requests,
    record(request) {
      const sent = requestMetadata(request);
      requests.push(sent);
      const reading = readBody(request.clone()).then((body) => {
        sent.body = body;
        return sent;
      });
      pending.push(reading);
      return reading;
    },
    sent: () => Promise.all(pending),
  };
}

/**
 * Logs each request `network` sees whose URL `matches`, until the test finishes. Name the
 * upstream being checked (`url.origin === OPENDATA_ORIGIN`): the network also sees requests
 * to other upstreams and, in the browser, the app's own server.
 */
export function logRequests(network: RequestEvents, matches: (url: URL) => boolean): RequestLog {
  const log = createRequestLog();
  const listener: RequestStartListener = ({ request }) => {
    if (matches(new URL(request.url))) {
      void log.record(request);
    }
  };
  network.events.on('request:start', listener);
  onTestFinished(() => {
    network.events.removeListener('request:start', listener);
  });
  return log;
}
