/** The public-mode sign-in page and the form post that trades the token for a cookie. */
import type { Hono } from 'hono';
import type { Site } from './public-url';
import type { TokenLimit } from './token-limit';

/** Serves `POST /sign-in` and renders the sign-in page the token guard answers 401 with. */
export function signInRoutes(_options: { token: string; site: Site; limit: TokenLimit }): Hono {
  throw new Error('not implemented');
}
