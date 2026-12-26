/** Declares the live backup endpoint. */

import { createRoute } from '@hono/zod-openapi';
import { ForbiddenError } from '@openstudio/library/errors';
import type { AccountsDeps } from '../accounts/deps';
import { recordRequest } from '../audit';
import type { Backups } from '../backup';
import { errorResponse } from '../errors';
import { createRouter } from '../router';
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

/** Builds the live backup route. A snapshot the backup command took is recorded with no actor.
 * @throws {ForbiddenError} When the caller is neither an admin nor the backup key holder.
 * @throws Backup errors when a snapshot cannot be taken.
 */
export function backupRoutes(backups: Backups, accounts: AccountsDeps) {
  const router = createRouter();
  router.openapi(take, async (c) => {
    if (!c.get('backupKey') && c.get('member')?.role !== 'admin')
      throw new ForbiddenError('Only admins can take backups.');
    const snapshot = await backups.take();
    recordRequest(accounts, c, { action: 'backup_taken' });
    return c.json(snapshot, 201);
  });
  return router;
}
