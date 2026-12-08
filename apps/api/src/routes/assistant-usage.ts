/** Declares weekly member and administrator assistant usage reports. */
import { createRoute, z } from '@hono/zod-openapi';
import type { AccountsDeps } from '../accounts/deps';
import { errorResponse } from '../errors';
import { createRouter } from '../router';
import { AssistantUsage, WorkspaceAssistantUsage } from '../schemas/assistant';

const failure = {
  400: errorResponse('Invalid query or week'),
  401: errorResponse('Sign in again'),
  500: errorResponse('Unexpected usage failure'),
  503: errorResponse('Complete server setup'),
};
const memberUsage = createRoute({
  method: 'get',
  path: '/me/assistant-usage',
  operationId: 'getMyAssistantUsage',
  request: { query: z.strictObject({}) },
  responses: {
    200: {
      description: 'Current member weekly usage',
      content: { 'application/json': { schema: AssistantUsage } },
    },
    ...failure,
  },
});
const workspaceUsage = createRoute({
  method: 'get',
  path: '/admin/assistant/usage',
  operationId: 'getWorkspaceAssistantUsage',
  request: { query: z.strictObject({ week: z.coerce.number().int().nonnegative().optional() }) },
  responses: {
    200: {
      description: 'Workspace weekly usage',
      content: { 'application/json': { schema: WorkspaceAssistantUsage } },
    },
    ...failure,
    403: errorResponse('Only admins may read workspace usage'),
  },
});

/** Builds the declared usage routes.
 * @throws {Error} Each handler throws until usage reporting is implemented.
 */
export function assistantUsageRoutes(_deps: AccountsDeps) {
  const router = createRouter();
  router.openapi(memberUsage, () => {
    throw new Error('not implemented');
  });
  router.openapi(workspaceUsage, () => {
    throw new Error('not implemented');
  });
  return router;
}
