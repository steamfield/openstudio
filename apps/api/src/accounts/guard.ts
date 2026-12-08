/**
 * Accounts mode's request guard: setup redirects, sessions for pages and `/_studio`, agent tokens
 * for `/mcp`, and the per-session CSRF check on writes. Replaces the token and sign-in guards.
 */
import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../router';
import type { AccountsDeps } from './deps';

/** The guard middleware. Implemented by phase 2 lane a. */
export function accountsGuard(_deps: AccountsDeps): MiddlewareHandler<AppEnv> {
  throw new Error('accountsGuard is not implemented yet (phase 2 lane a).');
}
