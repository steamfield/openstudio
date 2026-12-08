/** Declares the administrator's System status endpoint. */
import { createRoute, z } from '@hono/zod-openapi';
import type { AccountsDeps } from '../accounts/deps';
import type { OperationsDeps } from '../app';
import { errorResponse } from '../errors';
import { createRouter } from '../router';
import { SystemStatus } from '../schemas/system';

const status = createRoute({
  method: 'get',
  path: '/admin/system',
  operationId: 'systemStatus',
  request: { query: z.strictObject({}) },
  responses: {
    200: {
      description: 'Server operational status',
      content: { 'application/json': { schema: SystemStatus } },
    },
    400: errorResponse('Invalid query'),
    401: errorResponse('Sign in again'),
    403: errorResponse('Only admins can read server status'),
    500: errorResponse('Unexpected system failure'),
    503: errorResponse('Complete server setup'),
  },
});

/** Builds the System route.
 * @throws {Error} The handler throws until System status is implemented.
 */
export function systemRoutes(_deps: {
  accounts: AccountsDeps;
  operations: OperationsDeps;
  folder: string;
  folderLabel?: string;
  version: string;
}) {
  const router = createRouter();
  router.openapi(status, () => {
    throw new Error('not implemented');
  });
  return router;
}
