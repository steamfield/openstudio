/**
 * Turns a visitor's request on a server path into the request sent to the origin, and the
 * origin's answer into the response the visitor gets. The origin trusts two headers only
 * when they come from this Worker, so any copy the visitor sent is dropped and replaced.
 */
import type { OriginSettings } from './origin-config';
import { isPublicServerPath } from './server-paths';

/** The header carrying the shared secret the origin checks before anything else. */
export const ORIGIN_SECRET_HEADER = 'X-OpenStudio-Origin';

/** The header carrying the visitor's address, read by the origin once the secret checks out. */
export const CLIENT_IP_HEADER = 'X-OpenStudio-Client-IP';

/**
 * Headers a visitor could send to pose as the Worker or as another address. The Tunnel adds
 * its own forwarding headers, so none from the visitor need to pass.
 */
const UNTRUSTED_HEADERS = [
  ORIGIN_SECRET_HEADER,
  CLIENT_IP_HEADER,
  'Forwarded',
  'X-Forwarded-For',
  'X-Forwarded-Host',
  'X-Forwarded-Proto',
  'X-Real-IP',
  'True-Client-IP',
  'CF-Connecting-IP',
];

/** An IPv4 or IPv6 address as Cloudflare writes CF-Connecting-IP: hex digits, dots, colons. */
const ADDRESS = /^[0-9A-Fa-f.:]{2,45}$/;

/**
 * The visitor's address from CF-Connecting-IP, which Cloudflare sets on every request and a
 * visitor can't override, or `undefined` when it is missing or not an address.
 */
export function visitorAddress(request: Request): string | undefined {
  const address = request.headers.get('CF-Connecting-IP')?.trim();
  return address && ADDRESS.test(address) ? address : undefined;
}

/**
 * The origin URL for a request: the configured origin with the request's path and query.
 * The path is set on a parsed URL, never joined as text, so a path like `//other.host/`
 * can't change the host.
 */
export function originUrl(request: Request, origin: URL): URL {
  const visitor = new URL(request.url);
  const target = new URL(origin);
  target.pathname = visitor.pathname;
  target.search = visitor.search;
  return target;
}

/**
 * The request to send the origin: same method, body and headers (cookies, Origin and the
 * CSRF token included), with the visitor's copies of the trusted headers replaced by the
 * secret and the address. Redirects come back to the visitor rather than being followed, and
 * nothing is read from or written to a cache on the way.
 */
export function originRequest(
  request: Request,
  settings: OriginSettings,
  address: string,
): Request {
  const headers = new Headers(request.headers);
  for (const name of UNTRUSTED_HEADERS) headers.delete(name);
  headers.set(ORIGIN_SECRET_HEADER, settings.secret);
  headers.set(CLIENT_IP_HEADER, address);
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  return new Request(originUrl(request, settings.origin), {
    method: request.method,
    headers,
    body: hasBody ? request.body : null,
    redirect: 'manual',
    cache: 'no-store',
  });
}

/**
 * The origin's response as the visitor gets it: status, headers (every Set-Cookie, the
 * Location of a redirect and the content security policy included) and a body passed through
 * as it streams. Responses on private server paths are marked `no-store`.
 */
export function visitorResponse(upstream: Response, pathname: string): Response {
  const headers = new Headers(upstream.headers);
  if (!isPublicServerPath(pathname)) headers.set('Cache-Control', 'no-store');
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
}
