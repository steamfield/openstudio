/** Guards accounts requests with setup state, browser sessions and agent tokens. */
import type { Context, MiddlewareHandler } from 'hono';
import { AppError } from '../errors';
import { HEALTH_PATH, mcpPath, studioPath } from '../paths';
import type { AppEnv } from '../router';
import { resolveAgentToken } from './agent-tokens';
import { sessionCookieName } from './auth';
import type { AccountsDeps } from './deps';
import type { SignedIn } from './sessions';
import { needsSetup } from './setup';

const sessions = new WeakMap<Request, SignedIn>();

/** Returns the browser session resolved for this request, when one exists. */
export function accountSession(c: Context): SignedIn | undefined {
  return sessions.get(c.req.raw);
}

/** Builds the accounts guard.
 * @throws Authentication and database errors when a request cannot be authenticated.
 * @throws {AppError} When setup, a session, an agent token or CSRF is required.
 */
export function accountsGuard(deps: AccountsDeps): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const path = c.req.path;
    if (path === HEALTH_PATH) return next();
    if (needsSetup(deps.db)) {
      return beforeSetup(c, next);
    }
    if (path === '/setup') return c.redirect('/sign-in', 303);
    if (publicPage(path)) return next();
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
  sessions.set(c.req.raw, signedIn);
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
  if (!member) throw new AppError('signed_out');
  c.set('member', member);
  return next();
}

/** Identifies account pages that do not require a browser session. */
function publicPage(path: string): boolean {
  return path === '/sign-in' || path.startsWith('/invite/') || path.startsWith('/reset/');
}

/** Restricts an unconfigured server to setup and the health probe.
 * @throws {AppError} When an API is requested before setup.
 */
function beforeSetup(c: Context<AppEnv>, next: () => Promise<void>) {
  if (studioPath(c.req.path) || mcpPath(c.req.path)) throw new AppError('setup_required');
  return c.req.path === '/setup' ? next() : c.redirect('/setup', 303);
}
