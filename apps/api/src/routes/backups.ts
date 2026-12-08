/** Declares the live backup endpoint. */
import { createRoute } from '@hono/zod-openapi';
import type { Backups } from '../backup';
import { errorResponse } from '../errors';
import { createRouter } from '../router';
import { Backup } from '../schemas/system';

const take = createRoute({
  method: 'post',
  path: '/backups',
  operationId: 'takeBackup',
  responses: {
    201: { description: 'Completed snapshot', content: { 'application/json': { schema: Backup } } },
    401: errorResponse('Sign in again'),
    403: errorResponse('Only admins can take backups; refresh stale CSRF'),
    409: errorResponse('A backup is already running'),
    500: errorResponse('The backup could not be written'),
    503: errorResponse('Complete server setup'),
    507: errorResponse('Insufficient space for the backup'),
  },
});

/** Builds the live backup route.
 * @throws {Error} The handler throws until live backups are implemented.
 */
export function backupRoutes(_backups: Backups) {
  const router = createRouter();
  router.openapi(take, () => {
    throw new Error('not implemented');
  });
  return router;
}
