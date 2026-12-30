/** Guards accounts requests with setup state, browser sessions and agent tokens. */

import type { Context, MiddlewareHandler } from 'hono';
import { AppError } from '../errors';
import { backupAuthorization } from '../origin';
import { HEALTH_PATH, mcpPath, studioPath } from '../paths';
import type { AppEnv } from '../router';
import { resolveAgentToken } from './agent-tokens';
import { sessionCookieName } from './auth';
import type { AccountsDeps } from './deps';
import { CALLBACK_PATH } from './oidc/settings';
import { needsSetup } from './setup';

/** Builds the accounts guard.
 * @throws Authentication and database errors when a request cannot be authenticated.
 * @throws {AppError} When setup, a session, an agent token or CSRF is required.
 */
export function accountsGuard(deps: AccountsDeps): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    c.set('backupKey', false);
    c.set('member', null);
    c.set('session', null);
    c.set('sessionStartedAt', performance.now());
    const path = c.req.path;
    if (path === HEALTH_PATH) return next();
    if (needsSetup(deps.db)) {
      return beforeSetup(c, next);
    }
    const backup = backupAuthorization(c, deps.backupKey);
    if (backup === 'invalid') throw new AppError('signed_out');
    if (backup === 'valid') {
      c.set('backupKey', true);
      return next();
    }
    if (path === '/setup') return c.redirect('/sign-in', 303);
    if (publicPage(c, Boolean(deps.site.editorPath))) return next();
    if (mcpPath(path)) return agentRequest(deps, c, next);
    return browserRequest(deps, c, next);
  };
}

/** Resolves one unambiguous browser session and checks writes before entering the routes.
 * @throws Authentication and database errors when a session cannot be checked.
 * @throws {AppError} When the session or CSRF value is missing or invalid.
 */
async function browserRequest(deps: AccountsDeps, c: Context<AppEnv>, next: () => Promise<void>) {
  const name = sessionCookieName(deps.site.secure);
  const cookies = (c.req.header('cookie') ?? '').split(';');
  const duplicates = cookies.filter((cookie) => cookie.trim().split('=')[0] === name).length > 1;
  const signedIn = duplicates ? null : await deps.sessions.resolve(c.req.raw.headers);
  if (!signedIn) {
    if (studioPath(c.req.path)) throw new AppError('signed_out');
    return c.redirect('/sign-in', 303);
  }
  c.set('member', signedIn.member);
  c.set('session', signedIn);
  // Prepare headers before a refusal too, so a sliding session keeps its refreshed cookies.
  signedIn.responseHeaders.forEach((value, key) => {
    if (key !== 'set-cookie') c.header(key, value, { append: true });
  });
  for (const cookie of signedIn.responseHeaders.getSetCookie())
    c.header('Set-Cookie', cookie, { append: true });
  if (
    studioPath(c.req.path) &&
    c.req.method !== 'GET' &&
    c.req.method !== 'HEAD' &&
    !deps.sessions.csrfMatches(signedIn, c.req.header('x-openstudio-token'))
  )
    throw new AppError('csrf');
  return next();
}

/** Resolves an agent bearer independently of browser credentials.
 * @throws {AppError} When the bearer is missing, expired or invalid.
 * @throws Database errors when the token cannot be checked.
 */
function agentRequest(deps: AccountsDeps, c: Context<AppEnv>, next: () => Promise<void>) {
  const bearer = c.req.header('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  const member = bearer ? resolveAgentToken(deps.db, bearer, deps.clock.now()) : null;
  if (!member)
    throw new AppError(
      'signed_out',
      undefined,
      'Check the bearer token in your MCP client. You can create a new one under Agent tokens in OpenStudio.',
    );
  c.set('member', member);
  return next();
}

/** Identifies account pages that do not require a browser session; before setup none are. */
function publicPage(c: Context<AppEnv>, demo: boolean): boolean {
  const { path, method } = c.req;
  if (demo && (path === '/request-access' || /^\/request\/[^/]+$/.test(path))) return true;
  return (
    path === '/sign-in' ||
    path === '/sign-in/oidc' ||
    path === CALLBACK_PATH ||
    (method === 'GET' &&
      (path === '/opendata-callback.html' || path === '/openrouter-callback.html') &&
      // Hono decodes percent escapes in req.path.
      new URL(c.req.url).pathname === path) ||
    path.startsWith('/invite/') ||
    path.startsWith('/reset/') ||
    (method === 'GET' && path.startsWith('/_pages/fonts/'))
  );
}

/** Restricts an unconfigured server to setup and the health probe.
 * @throws {AppError} When an API is requested before setup.
 */
function beforeSetup(c: Context<AppEnv>, next: () => Promise<void>) {
  if (c.req.method === 'GET' && c.req.path.startsWith('/_pages/fonts/')) return next();
  if (studioPath(c.req.path) || mcpPath(c.req.path)) throw new AppError('setup_required');
  return c.req.path === '/setup' ? next() : c.redirect('/setup', 303);
}
