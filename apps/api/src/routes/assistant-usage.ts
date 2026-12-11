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
import { emptyQuery, jsonContent, usageRefusals } from './openapi';
import { requireAdmin } from './require-admin';

const memberUsage = createRoute({
  method: 'get',
  path: '/me/assistant-usage',
  operationId: 'getMyAssistantUsage',
  request: { query: emptyQuery },
  responses: {
    200: {
      description: 'Current member weekly usage',
      content: jsonContent(AssistantUsage),
    },
    ...usageRefusals,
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
      content: jsonContent(WorkspaceAssistantUsage),
    },
    ...usageRefusals,
    403: errorResponse('Only admins may read workspace usage'),
  },
});

/** Builds member reports and admin-only workspace reports for UTC calendar weeks.
 * @throws {AssistantInputError} If the requested week is not Monday at 00:00 UTC.
 * @throws {AppError} If no member is signed in to read their own report.
 * @throws {ForbiddenError} If the requester is not an administrator for the workspace report.
 * @throws {Error} Propagates database failures and invalid stored policy.
 */
export function assistantUsageRoutes(deps: AccountsDeps) {
  const router = createRouter();
  router.use('/admin/assistant/usage', requireAdmin());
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
