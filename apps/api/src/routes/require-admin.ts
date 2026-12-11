/** Restricts route access to the administrator supplied by the accounts guard. */
import { ForbiddenError } from '@openstudio/library/errors';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../router';

/** Requires an administrator before running the next handler.
 * @throws {ForbiddenError} When the request has no administrator.
 */
export function requireAdmin(
  message = 'Your role does not allow this.',
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (c.get('member')?.role !== 'admin') throw new ForbiddenError(message);
    await next();
  };
}
