/**
 * The app's own server as browser tests perturb it. Requests to `/_studio/v1/...` are same-origin,
 * so they reach the real local server unless a handler answers them. These helpers add the three
 * things tests need on top of that: answering one request with a failure, holding a real request
 * (or its real answer) until the test releases it, and recording the exchanges the app made.
 * A handler that wants the real answer after its own work calls `forwardToServer`.
 * A test adds the handlers these helpers return with `network.use(...)` from `./browser`.
 */
import { bypass, type HttpHandler, HttpResponse, http, passthrough } from 'msw';
import { network } from './browser';

/** The path every app request to the local server starts with. */
export const STUDIO_V1 = '/_studio/v1';

/**
 * Sends `request` (changed or not) on to the real server, without any handler seeing it again.
 * The answer is copied into a fresh `Response`: one that names the URL actually fetched can't
 * be handed back as the answer to a request with another URL.
 */
export async function forwardToServer(request: Request): Promise<Response> {
  const answer = await fetch(bypass(request));
  return new Response(answer.body, answer);
}

/** One request the app sent to the server and the status the server answered. */
export interface StudioExchange {
  method: string;
  /** The URL below the page's origin, so `/_studio/v1/me` or an absolute URL for another origin. */
  path: string;
  status: number;
  /** The parsed JSON body, the text when it isn't JSON, or null when the request had none. */
  body: unknown;
  /** The `X-OpenStudio-Token` header the request carried. */
  token: string | null;
  /** The request's abort signal, so a test can check the app cancelled it. */
  signal: AbortSignal;
}

function parsedBody(text: string): unknown {
  if (text === '') return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** Reads `request` and the status it was answered with into one exchange. */
export async function exchangeOf(request: Request, status: number): Promise<StudioExchange> {
  const text = await request.clone().text();
  return {
    method: request.method,
    path: request.url.replace(location.origin, ''),
    status,
    body: parsedBody(text),
    token: request.headers.get('X-OpenStudio-Token'),
    signal: request.signal,
  };
}

/**
 * Answers every request under `/_studio/` whose path `matches` with the real server's answer for
 * the rest of the test and records it in the returned list as the answer arrives. A more specific handler a test adds
 * afterwards answers first.
 */
export function recordStudioExchanges(
  matches: (path: string) => boolean = () => true,
): StudioExchange[] {
  const exchanges: StudioExchange[] = [];
  network.use(
    http.all('/_studio/*', async ({ request }) => {
      if (!matches(request.url.replace(location.origin, ''))) return passthrough();
      const response = await forwardToServer(request.clone());
      exchanges.push(await exchangeOf(request, response.status));
      return response;
    }),
  );
  return exchanges;
}

/** Answers a request to `path` (below `/_studio/v1`) with `status` and no body. */
export function failStudio(
  path: string,
  status: number,
  options: { method?: 'get' | 'post' | 'put' | 'delete'; once?: boolean } = {},
): HttpHandler {
  return http[options.method ?? 'get'](
    `${STUDIO_V1}${path}`,
    () => new HttpResponse(null, { status }),
    { once: options.once ?? false },
  );
}

/**
 * Holds each request to `path` (below `/_studio/v1`, `*` matches the rest) until `released`
 * settles, then lets the real server answer it. `onHeld` runs when a request arrives, so a test
 * can wait until the app has asked. Only requests with `method` are held when it is given.
 */
export function holdStudioRequest(
  path: string,
  released: Promise<void>,
  options: { method?: string; onHeld?: () => void } = {},
): HttpHandler {
  return http.all(`${STUDIO_V1}${path}`, async ({ request }) => {
    if (options.method && request.method !== options.method) return passthrough();
    options.onHeld?.();
    await released;
    return passthrough();
  });
}

/**
 * Lets the real server answer each request to `path` at once, then keeps the answer from the app
 * until `released` settles, so the server has already acted when the app is still waiting.
 */
export function holdStudioAnswer(path: string, released: Promise<void>): HttpHandler {
  return http.all(`${STUDIO_V1}${path}`, async ({ request }) => {
    const response = await forwardToServer(request);
    await released;
    return response;
  });
}
