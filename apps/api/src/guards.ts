/** Loopback, CSRF and response-header rules for the local editor. */
import { timingSafeEqual } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';

const studioPath = (path: string) => path === '/_studio' || path.startsWith('/_studio/');
const mcpPath = (path: string) => path === '/mcp' || path.startsWith('/mcp/');

export function hostGuard(): MiddlewareHandler {
  return async (c, next) => {
    const host = c.req.header('host');
    const match = host?.match(/^(127\.0\.0\.1|localhost|\[::1\])(?::([0-9]{1,5}))?$/i);
    if (!match || (match[2] !== undefined && Number(match[2]) > 65_535)) {
      return c.body(null, 421);
    }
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

export function tokenGuard(token: string, requireEditorToken = false): MiddlewareHandler {
  const expected = Buffer.from(token);
  const editor = editorTokenGuard(token, expected);
  return async (c, next) => {
    if (mcpPath(c.req.path)) {
      if (
        requireEditorToken &&
        !matchesToken(c.req.header('authorization')?.match(/^Bearer (\S+)$/i)?.[1], expected)
      )
        return c.body(null, 403);
      return next();
    }
    if (studioPath(c.req.path)) {
      if (
        c.req.path !== '/_studio/v1/health' &&
        !matchesToken(c.req.header('x-openstudio-token'), expected)
      )
        return c.body(null, 403);
      return next();
    }
    if (!requireEditorToken) return next();
    return editor(c, next);
  };
}

function editorTokenGuard(token: string, expected: Buffer): MiddlewareHandler {
  return async (c, next) => {
    c.header('Cache-Control', 'no-store');
    const port = new URL(`http://${c.req.header('host')}`).port || '80';
    const cookieName = `openstudio_token_${port}`;
    const query = c.req.query('token');
    if (query !== undefined && matchesToken(query, expected)) {
      setCookie(c, cookieName, token, {
        httpOnly: true,
        sameSite: 'Strict',
        path: '/',
      });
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

function matchesToken(value: string | undefined, expected: Buffer): boolean {
  if (value === undefined) return false;
  const actual = Buffer.from(value);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function originGuard(): MiddlewareHandler {
  return async (c, next) => {
    if (c.req.method === 'OPTIONS') return c.body(null, 405);
    if (mcpPath(c.req.path)) {
      const origin = c.req.header('origin');
      if (origin !== undefined && origin !== `http://${c.req.header('host')}`)
        return c.body(null, 403);
      if (
        c.req.method === 'POST' &&
        c.req.header('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
      )
        return c.body(null, 415);
      return next();
    }
    if (
      studioPath(c.req.path) &&
      c.req.method !== 'GET' &&
      c.req.header('origin') !== `http://${c.req.header('host')}`
    ) {
      return c.body(null, 403);
    }
    await next();
  };
}

export function securityHeaders(): MiddlewareHandler {
  return async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'no-referrer');
    c.header('Cross-Origin-Resource-Policy', 'same-origin');
    c.header('Content-Security-Policy', "frame-ancestors 'none'");
    for (const name of [...c.res.headers.keys()]) {
      if (name.startsWith('access-control-')) c.res.headers.delete(name);
    }
  };
}
