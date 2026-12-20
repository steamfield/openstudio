/** Host, credential, CSRF and response-header rules for local and public editors. */
import type { MiddlewareHandler } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { apiPath, HEALTH_PATH, mcpPath, studioPath } from './paths';
import type { Site } from './public-url';
import type { AppEnv } from './router';
import { signInPage } from './sign-in';
import { matchesToken } from './token';
import { clientAddress, type TokenLimit } from './token-limit';

function loopbackHost(host: string | undefined) {
  const match = host?.match(/^(127\.0\.0\.1|localhost|\[::1\])(?::([0-9]{1,5}))?$/i);
  return match && (match[2] === undefined || Number(match[2]) <= 65_535) ? match : null;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Accepts loopback or the configured public Host, then canonicalizes the transport. */
export function hostGuard(site?: Site): MiddlewareHandler<AppEnv> {
  if (site) return publicHostGuard(site);
  return async (c, next) => {
    const match = loopbackHost(c.req.header('host'));
    if (!match) return c.body(null, 421);
    if (c.req.method === 'GET' && !apiPath(c.req.path) && match[1] !== '127.0.0.1') {
      const url = new URL(c.req.url);
      return c.redirect(
        `http://127.0.0.1${match[2] ? `:${match[2]}` : ''}${url.pathname}${url.search}`,
        308,
      );
    }
    await next();
  };
}

function publicHostGuard(site: Site): MiddlewareHandler<AppEnv> {
  const expected = site.originSecret && Buffer.from(site.originSecret);
  return async (c, next) => {
    if (
      expected &&
      c.req.path !== HEALTH_PATH &&
      !localPeer(c.env?.remoteAddress) &&
      !matchesToken(c.req.header('x-openstudio-origin'), expected)
    )
      return c.body(null, 403);
    const host = c.req.header('host');
    if (!loopbackHost(host) && host?.toLowerCase() !== site.host.toLowerCase())
      return c.html(
        `<!doctype html><html lang="en"><title>OpenStudio</title><p>This OpenStudio is set up for ${escapeHtml(site.origin)}, and the request asked for ${escapeHtml(host ?? '')}.</p></html>`,
        421,
      );
    if (site.trustProxy && site.secure && c.req.header('x-forwarded-proto') === 'http') {
      const url = new URL(c.req.url);
      return c.redirect(`${site.origin}${url.pathname}${url.search}`, 308);
    }
    await next();
  };
}

function localPeer(address: string | undefined) {
  return address === '::1' || address === '127.0.0.1' || address === '::ffff:127.0.0.1';
}

/** Refuses blocked public clients before origin and credential checks, except for health. */
export function limitGuard(options: { site: Site; limit: TokenLimit }): MiddlewareHandler<AppEnv> {
  const { site, limit } = options;
  return async (c, next) => {
    if (c.req.path === HEALTH_PATH) return next();
    if (!limit.blocked(clientAddress(c, site))) return next();
    if (apiPath(c.req.path)) return c.body(null, 429);
    return signInPage(c, 'limited');
  };
}

/** Credential policy with a required shared budget for a public site. */
interface TokenGuardOptions {
  checkToken: (value: string | undefined) => boolean;
  tokenRequired: boolean;
  public?: { site: Site; limit: TokenLimit };
}

/** Enforces API credentials and the local editor cookie with the supplied public budget. */
export function tokenGuard(options: TokenGuardOptions): MiddlewareHandler<AppEnv> {
  const { checkToken, tokenRequired, public: publicSite } = options;
  const editor = editorTokenGuard(checkToken);
  const api = apiTokenGuard(options);
  return async (c, next) => {
    if (c.req.path === HEALTH_PATH) return next();
    if (apiPath(c.req.path)) return api(c, next);
    if (publicSite || !tokenRequired) return next();
    return editor(c, next);
  };
}

function apiTokenGuard(options: TokenGuardOptions): MiddlewareHandler<AppEnv> {
  const { checkToken, tokenRequired, public: publicSite } = options;
  return async (c, next) => {
    const mcp = mcpPath(c.req.path);
    if (mcp && !tokenRequired) return next();
    const credential = mcp
      ? c.req.header('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
      : c.req.header('x-openstudio-token');
    if (checkToken(credential)) return next();
    if (publicSite && credential !== undefined)
      publicSite.limit.failed(clientAddress(c, publicSite.site), credential);
    return c.body(null, 403);
  };
}

function editorTokenGuard(
  checkToken: (value: string | undefined) => boolean,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    c.header('Cache-Control', 'no-store');
    const port = new URL(`http://${c.req.header('host')}`).port || '80';
    const cookieName = `openstudio_token_${port}`;
    const query = c.req.query('token');
    if (query !== undefined && checkToken(query)) {
      setCookie(c, cookieName, query, { httpOnly: true, sameSite: 'Strict', path: '/' });
      const url = new URL(c.req.url);
      url.search = '';
      return c.redirect(url.href, 303);
    }
    if (query !== undefined || !checkToken(getCookie(c, cookieName)))
      return c.html(
        '<!doctype html><html lang="en"><title>OpenStudio</title><p>Open the link the terminal printed to use OpenStudio.</p></html>',
        401,
      );
    await next();
  };
}

function mcpOriginGuard(expectedOrigin: string): MiddlewareHandler {
  return async (c, next) => {
    const origin = c.req.header('origin');
    if (origin !== undefined && origin !== expectedOrigin) return c.body(null, 403);
    if (
      c.req.method === 'POST' &&
      c.req.header('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
    )
      return c.body(null, 415);
    await next();
  };
}

/** Checks writes and MCP requests against the configured origin without granting CORS. */
export function originGuard(site?: Site): MiddlewareHandler {
  return async (c, next) => {
    const expectedOrigin = site?.origin ?? `http://${c.req.header('host')}`;
    if (c.req.method === 'OPTIONS') return c.body(null, 405);
    if (mcpPath(c.req.path)) return mcpOriginGuard(expectedOrigin)(c, next);
    if (
      studioPath(c.req.path) &&
      c.req.method !== 'GET' &&
      c.req.header('origin') !== expectedOrigin
    )
      return c.body(null, 403);
    await next();
  };
}

/** Adds browser protections while preserving a route-specific referrer policy. */
export function securityHeaders(): MiddlewareHandler {
  return async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    if (!c.res.headers.has('Referrer-Policy')) c.header('Referrer-Policy', 'no-referrer');
    c.header('Cross-Origin-Resource-Policy', 'same-origin');
    c.header('Content-Security-Policy', "frame-ancestors 'none'");
    for (const name of [...c.res.headers.keys()]) {
      if (name.startsWith('access-control-')) c.res.headers.delete(name);
    }
  };
}
