/**
 * The app's own server as browser tests perturb it. The server is real (a Bun process the test
 * commands start, reached through the same-origin `/_studio` proxy), so a request reaches it
 * unless a handler answers. These helpers add what tests need on top of that: matching a route
 * by method and path, forwarding a request so the server still does the work, answering one with
 * a refusal, holding a real request (or its real answer) until the test releases it, sending the
 * editor's `./` page fetch to the served page, and recording every exchange the app made.
 * A test adds the handlers these helpers return with `network.use(...)` from `./browser`.
 */
import { bypass, type HttpHandler, type HttpResponseResolver, http, passthrough } from 'msw';
import { onTestFinished } from 'vitest';
import { network } from './browser';

/** The path every app request to the local server starts with. */
export const STUDIO_V1 = '/_studio/v1';

/** The page fetch's request URL: the app asks for `./`, which the browser resolves to this. */
function servedPageUrl(): string {
  return new URL('./', document.baseURI).href;
}

/** True for the editor's `./` page fetch, which a token or CSRF refresh makes. */
export function isPageRequest(request: Request): boolean {
  return request.url === servedPageUrl();
}

/**
 * The path a request asked for as the code under test wrote it: `./` for the page fetch, and the
 * URL's path (without origin or query) for everything else.
 */
export function requestPath(request: Request): string {
  return isPageRequest(request) ? './' : new URL(request.url).pathname;
}

/** What an editor tab tells the server about itself with `PUT /presence`. */
export interface PresenceReport {
  tab: string;
  chart: string | null;
  visible: boolean;
}

/** Reads a request's JSON body without using it up, so the request can still be forwarded. */
export async function jsonBody<Body>(request: Request): Promise<Body> {
  return (await request.clone().json()) as Body;
}

/**
 * Sends a request on to the real server without any handler seeing it again. The answer is
 * copied into a fresh `Response`: the network stamps its URL on the response it hands the page,
 * and a fetched response's URL can't change.
 * @param headers Replaces the request's headers when given, such as to swap its token.
 */
export async function forwardToServer(request: Request, headers?: Headers): Promise<Response> {
  const answer = await fetch(bypass(headers ? new Request(request, { headers }) : request));
  return new Response(answer.body, answer);
}

/**
 * A handler for the requests whose method is `method` (`'*'` for any) and whose path `matches`,
 * as `requestPath` words it. A resolver that returns nothing lets the next handler answer.
 */
export function localRoute(
  method: string,
  matches: (path: string) => boolean,
  resolver: HttpResponseResolver,
): HttpHandler {
  return http.all(
    ({ request }) => (method === '*' || request.method === method) && matches(requestPath(request)),
    resolver,
  );
}

/**
 * Sends the editor's `./` page fetch to the served page of the server `key` names, for the rest
 * of the test, so a refresh reads that server's current tag. Install it before the app opens its
 * store. While `serving()` is false the shim steps aside, so a handler added before it answers the
 * fetch, or the test page does, as it does before a restart changes the token. While it is true
 * the shim answers before any handler added earlier, as a wrapper installed later would.
 */
export function routeServedPage(key: string, serving: () => boolean = () => true): void {
  network.use(
    http.all(
      ({ request }) => isPageRequest(request) && serving(),
      ({ request }) => {
        const headers = new Headers(request.headers);
        headers.set('X-OpenStudio-Token', key);
        return forwardToServer(
          new Request(new URL('/_studio/__served-page', location.origin), {
            method: request.method,
            headers,
          }),
        );
      },
    ),
  );
}

/**
 * What a refusal answers with. With a `code` and `message` the body is the error shape the
 * server sends, so a faked refusal reads like a real one; without them the answer has no body.
 */
export type Refusal =
  { status: number } | { status: number; code: string; message: string; requestId?: string };

function refusalResponse(refusal: Refusal): Response {
  if (!('code' in refusal)) return new Response(null, { status: refusal.status });
  const { status, code, message, requestId } = refusal;
  return Response.json(
    { error: { code, message, ...(requestId ? { requestId } : {}) } },
    { status },
  );
}

/**
 * Answers the requests of `method` whose path `matches` with `refusal` instead of the server,
 * while `active()` is true; otherwise the request goes on to the real server. Use it to fail one
 * write or read that the server would accept.
 */
export function refuseRequests(
  method: string,
  matches: (path: string) => boolean,
  refusal: Refusal,
  active: () => boolean = () => true,
): HttpHandler {
  return localRoute(
    method,
    (path) => matches(path) && active(),
    () => refusalResponse(refusal),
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

/** One request the app sent to the server and the status it was answered with. */
export interface StudioExchange {
  method: string;
  /**
   * The path as `requestPath` words it for the app's own origin (`./` for the page fetch), or
   * the whole URL for another origin.
   */
  path: string;
  /** The answer's status, or null while the request is unanswered or when it failed. */
  status: number | null;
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

/**
 * Reads `request` and the `status` it was answered with into one exchange. The body is read from
 * a copy, so the request is still usable, and fills in a moment after this returns.
 */
export function exchangeOf(request: Request, status: number | null): StudioExchange {
  const sameOrigin = new URL(request.url).origin === location.origin;
  const exchange: StudioExchange = {
    method: request.method,
    path: sameOrigin ? requestPath(request) : request.url,
    status,
    body: null,
    token: request.headers.get('X-OpenStudio-Token'),
    signal: request.signal,
  };
  void request
    .clone()
    .text()
    .then((text) => {
      exchange.body = parsedBody(text);
    });
  return exchange;
}

/** True for a request the app sent to its own server or its served page. */
function isStudioRequest(request: Request): boolean {
  const url = new URL(request.url);
  return (
    url.origin === location.origin &&
    (url.pathname.startsWith(`${STUDIO_V1}/`) || isPageRequest(request))
  );
}

/** True for a request a handler forwarded with `bypass`, which repeats the one the app sent. */
function isForwardedCopy(request: Request): boolean {
  return !!request.headers.get('accept')?.includes('msw/passthrough');
}

/**
 * Records every request the app sends to its own server and its `./` page fetch, whoever
 * answers it (the real server, a handler, a held request), for the rest of the test. Each entry
 * is added as the request is sent, in send order, and takes its status when the answer arrives.
 * Only requests whose path (as `requestPath` words it) `matches` are recorded. The recorder only
 * watches: it answers nothing, and a request a handler forwards is recorded once.
 */
export function recordStudioExchanges(
  matches: (path: string) => boolean = () => true,
): StudioExchange[] {
  const exchanges: StudioExchange[] = [];
  const unanswered = new Map<string, StudioExchange>();
  const onStart = ({ requestId, request }: { requestId: string; request: Request }) => {
    if (isForwardedCopy(request) || !isStudioRequest(request)) return;
    if (!matches(requestPath(request))) return;
    const exchange = exchangeOf(request, null);
    unanswered.set(requestId, exchange);
    exchanges.push(exchange);
  };
  const onAnswer = ({ requestId, response }: { requestId: string; response: Response }) => {
    const exchange = unanswered.get(requestId);
    if (!exchange) return;
    exchange.status = response.status;
    unanswered.delete(requestId);
  };
  network.events.on('request:start', onStart);
  network.events.on('response:mocked', onAnswer);
  network.events.on('response:bypass', onAnswer);
  onTestFinished(() => {
    network.events.removeListener('request:start', onStart);
    network.events.removeListener('response:mocked', onAnswer);
    network.events.removeListener('response:bypass', onAnswer);
  });
  return exchanges;
}

const LAST_AGENT_EDIT_PATH = new RegExp(`^${STUDIO_V1}/charts/([^/]+)/last-agent-edit$`);

/**
 * Answers `GET /charts/{id}/last-agent-edit` with what `answer` returns for the decoded chart
 * id, in place of the server. Use `Response.json({ edit })` for the route's body, or a refusal
 * Response. Requests to other paths, and other methods on this one, go on to the real server.
 */
export function answerLastAgentEdit(
  answer: (id: string) => Response | Promise<Response>,
): HttpHandler {
  return localRoute(
    'GET',
    (path) => LAST_AGENT_EDIT_PATH.test(path),
    ({ request }) => {
      const [, id = ''] = LAST_AGENT_EDIT_PATH.exec(requestPath(request)) ?? [];
      return answer(decodeURIComponent(id));
    },
  );
}

/** The server's error body for a refused request, as `refuseRequests` would answer it. */
export function refusalAnswer(refusal: Refusal): Response {
  return refusalResponse(refusal);
}

/**
 * A handler that sends `GET {path}` to the real server and answers with the JSON body `change`
 * returns for it, for a server state the test server isn't in, such as an older server's answer.
 * Add it with `network.use(...)`.
 */
export function answerWith(path: string, change: (body: Record<string, unknown>) => unknown) {
  return localRoute(
    'GET',
    (requested) => requested === `${STUDIO_V1}${path}`,
    async ({ request }) => {
      const body = (await (await forwardToServer(request)).json()) as Record<string, unknown>;
      return Response.json(change(body));
    },
  );
}
