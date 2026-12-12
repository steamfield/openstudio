/**
 * The app's own local server as browser tests fake it. The server is real (a Node process the
 * test commands start, reached through the `/_studio` proxy), so a handler built here either lets
 * a request reach it unchanged, forwards it with `forward` so the server still does the work, or
 * answers in its place to fail one write or read. Requests that no handler matches reach the
 * server by themselves, because the browser network lets the page's own origin through.
 *
 * `routeServedPage` is the one handler every local-server test needs: it sends the editor's
 * `./` page fetch (what a token or CSRF refresh reads) to the served page of the test's server.
 * `localRoute` and `refuseRequests` match by the server's path, so a test names `/events` or
 * `/_studio/v1/charts/<id>` and never the page's origin.
 */
import {
  logRequests,
  type RequestEvents,
  type RequestLog,
} from '@openstudio/test-network/request-log';
import { bypass, type HttpHandler, type HttpResponseResolver, http } from 'msw';
import { onTestFinished } from 'vitest';
import { network } from './browser';

/** The path under which the server answers its API. */
export const LOCAL_API_PATH = '/_studio/v1';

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
 * Sends a request on to the real server without any handler seeing it again.
 * @param headers Replaces the request's headers when given, such as to swap its token.
 */
export async function forward(request: Request, headers?: Headers): Promise<Response> {
  return unseal(await fetch(bypass(headers ? new Request(request, { headers }) : request)));
}

/**
 * Copies a response a real `fetch` returned. A handler can't return the original: the network
 * stamps its URL on the response it hands the page, and a fetched response's URL can't change.
 */
function unseal(response: Response): Response {
  return new Response(response.body, response);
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
        return forward(
          new Request(new URL('/_studio/__served-page', location.origin), {
            method: request.method,
            headers,
          }),
        );
      },
    ),
  );
}

/** Logs the requests the test sends to the local server and its served page, answered or not. */
export function logLocalServer(events: RequestEvents): RequestLog {
  return logRequests(
    events,
    (url) =>
      url.origin === location.origin &&
      (url.pathname.startsWith(`${LOCAL_API_PATH}/`) || url.href === servedPageUrl()),
  );
}

/** One answered request to the local server: the path as `requestPath` words it, and the status. */
export interface LocalResponse {
  path: string;
  status: number;
}

/**
 * Records the status of every answered request to the local server and its served page, in the
 * order the answers arrive, until the test finishes. The array fills as the test runs.
 */
export function traceLocalResponses(events: typeof network): LocalResponse[] {
  const answered: LocalResponse[] = [];
  const onResponse = ({ request, response }: { request: Request; response: Response }) => {
    const url = new URL(request.url);
    if (url.origin !== location.origin) return;
    if (!url.pathname.startsWith(`${LOCAL_API_PATH}/`) && !isPageRequest(request)) return;
    answered.push({ path: requestPath(request), status: response.status });
  };
  events.events.on('response:mocked', onResponse);
  events.events.on('response:bypass', onResponse);
  onTestFinished(() => {
    events.events.removeListener('response:mocked', onResponse);
    events.events.removeListener('response:bypass', onResponse);
  });
  return answered;
}

/** The error body the server sends, so a faked refusal reads like a real one. */
export interface Refusal {
  status: number;
  code: string;
  message: string;
  requestId?: string;
}

/** A response in the server's error shape. */
export function refusalResponse({ status, code, message, requestId }: Refusal): Response {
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
