/** The served chart and theme API as Node tests answer it. Browser tests use their real server. */
import { type HttpResponseResolver, http } from 'msw';
import { TRANSPORT_HEADERS } from './request-log';

/** Answers requests to a single Studio server, including its credential-refresh page. */
export function studioRoute(base: string, resolver: HttpResponseResolver) {
  return http.all(`${base}/*`, resolver);
}

/** The request snapshot used by served-store tests; JSON stays text to pin the exact wire body. */
export async function readStudioRequest(request: Request) {
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  return {
    url: request.url,
    method: request.method,
    headers: Object.fromEntries(
      [...request.headers].filter(([name]) => !TRANSPORT_HEADERS.has(name)),
    ),
    body: !hasBody
      ? undefined
      : request.headers.get('content-type') === 'application/octet-stream'
        ? [...new Uint8Array(await request.clone().arrayBuffer())]
        : (await request.clone().text()) || undefined,
  };
}
