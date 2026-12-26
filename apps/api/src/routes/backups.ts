/** Declares the live backup endpoint. */

import { createRoute } from '@hono/zod-openapi';
import { ForbiddenError } from '@openstudio/library/errors';
import type { MiddlewareHandler } from 'hono';
import type { AccountsDeps } from '../accounts/deps';
import { recordRequest } from '../audit';
import type { Backups } from '../backup';
import { errorResponse } from '../errors';
import { type AppEnv, createRouter } from '../router';
import { Backup } from '../schemas/system';
import { jsonContent } from './openapi';

const take = createRoute({
  method: 'post',
  path: '/backups',
  operationId: 'takeBackup',
  responses: {
    201: { description: 'Completed snapshot', content: jsonContent(Backup) },
    401: errorResponse('Sign in again'),
    403: errorResponse('Only admins can take backups; refresh stale CSRF'),
    409: errorResponse('A backup is already running'),
    500: errorResponse('The backup could not be written'),
    503: errorResponse('Complete server setup'),
    507: errorResponse('Insufficient space for the backup'),
  },
});

/** Records each snapshot a member's request completed. The backup command's key names nobody. */
export function recordBackups(deps: AccountsDeps): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    await next();
    if (c.get('member') && c.res.status === 201) recordRequest(deps, c, { action: 'backup_taken' });
  };
}

/** Builds the live backup route.
 * @throws {ForbiddenError} When the caller is neither an admin nor the backup key holder.
 * @throws Backup errors when a snapshot cannot be taken.
 */
export function backupRoutes(backups: Backups) {
  const router = createRouter();
  router.openapi(take, async (c) => {
    if (!c.get('backupKey') && c.get('member')?.role !== 'admin')
      throw new ForbiddenError('Only admins can take backups.');
    return c.json(await backups.take(), 201);
  });
  return router;
}
