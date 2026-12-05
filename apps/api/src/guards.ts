/** Host, credential, CSRF and response-header rules for local and public editors. */
import type { MiddlewareHandler } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import type { Site } from './public-url';
import type { AppEnv } from './router';
import { signInPage, tokenCookieName, writeTokenCookie } from './sign-in';
import { matchesToken } from './token';
import { clientAddress, createTokenLimit, type TokenLimit } from './token-limit';

const studioPath = (path: string) => path === '/_studio' || path.startsWith('/_studio/');
const mcpPath = (path: string) => path === '/mcp' || path.startsWith('/mcp/');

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
export function hostGuard(site?: Site): MiddlewareHandler {
  if (site) return publicHostGuard(site);
  return async (c, next) => {
    const match = loopbackHost(c.req.header('host'));
    if (!match) return c.body(null, 421);
    if (
      c.req.method === 'GET' &&
      !studioPath(c.req.path) &&
      !mcpPath(c.req.path) &&
      match[1] !== '127.0.0.1'
    ) {
      const url = new URL(c.req.url);
      return c.redirect(
        `http://127.0.0.1${match[2] ? `:${match[2]}` : ''}${url.pathname}${url.search}`,
        308,
      );
    }
    await next();
  };
}

function publicHostGuard(site: Site): MiddlewareHandler {
  return async (c, next) => {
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

/** Refuses blocked public clients before origin and credential checks, except for health. */
export function limitGuard(site: Site, limit: TokenLimit): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (c.req.path === '/_studio/v1/health') return next();
    if (!limit.blocked(clientAddress(c, site))) return next();
    if (studioPath(c.req.path) || mcpPath(c.req.path)) return c.body(null, 429);
    return signInPage(c, 'limited');
  };
}

/** Enforces independent API credentials and the editor cookie, sharing the public budget. */
export function tokenGuard(
  token: string,
  requireEditorToken = false,
  site?: Site,
  limit = createTokenLimit(Date.now),
): MiddlewareHandler<AppEnv> {
  const expected = Buffer.from(token);
  const editor = editorTokenGuard(token, expected, site, limit);
  const api = apiTokenGuard(expected, Boolean(site || requireEditorToken), site, limit);
  return async (c, next) => {
    if (c.req.path === '/_studio/v1/health') return next();
    const isApi = studioPath(c.req.path) || mcpPath(c.req.path);
    if (isApi) return api(c, next);
    if (!site && !requireEditorToken) return next();
    return editor(c, next);
  };
}

function apiTokenGuard(
  expected: Buffer,
  requireBearer: boolean,
  site: Site | undefined,
  limit: TokenLimit,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const mcp = mcpPath(c.req.path);
    if (mcp && !requireBearer) return next();
    const credential = mcp
      ? c.req.header('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
      : c.req.header('x-openstudio-token');
    if (matchesToken(credential, expected)) return next();
    if (site && credential !== undefined) limit.failed(clientAddress(c, site));
    return c.body(null, 403);
  };
}

function editorTokenGuard(
  token: string,
  expected: Buffer,
  site: Site | undefined,
  limit: TokenLimit,
): MiddlewareHandler<AppEnv> {
  if (site) return publicEditorTokenGuard(token, expected, site, limit);
  return async (c, next) => {
    c.header('Cache-Control', 'no-store');
    const port = new URL(`http://${c.req.header('host')}`).port || '80';
    const cookieName = `openstudio_token_${port}`;
    const query = c.req.query('token');
    if (query !== undefined && matchesToken(query, expected)) {
      setCookie(c, cookieName, token, { httpOnly: true, sameSite: 'Strict', path: '/' });
      const url = new URL(c.req.url);
      url.search = '';
      return c.redirect(url.href, 303);
    }
    if (query !== undefined || !matchesToken(getCookie(c, cookieName), expected))
      return c.html(
        '<!doctype html><html lang="en"><title>OpenStudio</title><p>Open the link the terminal printed to use OpenStudio.</p></html>',
        401,
      );
    await next();
  };
}

function publicEditorTokenGuard(
  token: string,
  expected: Buffer,
  site: Site,
  limit: TokenLimit,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (c.req.path === '/sign-in' && c.req.method === 'POST') return next();
    c.header('Cache-Control', 'no-store');
    const query = c.req.query('token');
    if (query !== undefined) {
      if (!matchesToken(query, expected)) {
        limit.failed(clientAddress(c, site));
        return signInPage(c, 'mismatch');
      }
      writeTokenCookie(c, site, token);
      return c.redirect(`${site.origin}${new URL(c.req.url).pathname}`, 303);
    }
    const cookie = getCookie(c, tokenCookieName(site));
    if (matchesToken(cookie, expected)) return next();
    if (cookie !== undefined) {
      limit.failed(clientAddress(c, site));
      writeTokenCookie(c, site, '', true);
    }
    return signInPage(c);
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
