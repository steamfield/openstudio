/** Declares weekly member and administrator assistant usage reports. */
import { createRoute, z } from '@hono/zod-openapi';
import type { AccountsDeps } from '../accounts/deps';
import { AssistantInputError } from '../assistant-proxy/errors';
import {
  memberUsage as readMemberUsage,
  workspaceUsage as readWorkspaceUsage,
} from '../assistant-proxy/usage';
import { weekStart } from '../assistant-proxy/week';
import { AppError, errorResponse } from '../errors';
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

/** Builds member reports and admin-only workspace reports for UTC calendar weeks.
 * @throws {AssistantInputError} If the requested week is not Monday at 00:00 UTC.
 * @throws {AppError} If no member is signed in or a member requests the admin report.
 * @throws {Error} Propagates database failures and invalid stored policy.
 */
export function assistantUsageRoutes(deps: AccountsDeps) {
  const router = createRouter();
  router.use('/admin/assistant/usage', async (c, next) => {
    if (c.get('member')?.role !== 'admin') throw new AppError('forbidden');
    await next();
  });
  router.openapi(memberUsage, (c) => {
    const member = c.get('member');
    if (!member) throw new AppError('signed_out');
    return c.json(readMemberUsage(deps.db, member.id, deps.clock.now()), 200);
  });
  router.openapi(workspaceUsage, (c) => {
    const start = c.req.valid('query').week ?? weekStart(deps.clock.now());
    if (start !== weekStart(start))
      throw new AssistantInputError('week', 'Choose a week starting Monday 00:00 UTC.');
    return c.json(readWorkspaceUsage(deps.db, start), 200);
  });
  return router;
}
