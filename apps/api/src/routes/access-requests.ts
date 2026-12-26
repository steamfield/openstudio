/** Declares the admin's demo access-request list and decisions, mounted only on the demo. */
import { createRoute, z } from '@hono/zod-openapi';
import {
  type AccessRequest,
  decideRequest,
  deleteExpiredRequests,
  pendingRequests,
} from '../access-requests/store';
import type { AccountsDeps } from '../accounts/deps';
import { recordRequest } from '../audit';
import { AppError, errorResponse, NotFoundError } from '../errors';
import { createRouter } from '../router';
import { adminRefusals, adminWriteRefusals, emptyQuery, jsonContent } from './openapi';

const accessRequest = z
  .object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    organization: z.string(),
    note: z.string(),
    createdAt: z.number(),
    status: z.literal('pending'),
  })
  .openapi('AccessRequest');
const list = createRoute({
  method: 'get',
  path: '/admin/access-requests',
  operationId: 'listAccessRequests',
  request: { query: emptyQuery },
  responses: {
    200: {
      description: 'Undecided requests, oldest first',
      content: jsonContent(z.object({ requests: z.array(accessRequest) })),
    },
    ...adminRefusals,
  },
});

/** Declares approving or declining one pending request. */
function decisionRoute(status: 'approved' | 'declined') {
  const action = status === 'approved' ? 'approve' : 'decline';
  return createRoute({
    method: 'post',
    path: `/admin/access-requests/{id}/${action}`,
    operationId: `${action}AccessRequest`,
    request: {
      query: emptyQuery,
      params: z.strictObject({ id: z.string().regex(/^[a-f0-9]{32}$/) }),
    },
    responses: {
      200: {
        description: 'The recorded decision; no invite is created',
        content: jsonContent(z.object({ id: z.string(), status: z.literal(status) })),
      },
      ...adminWriteRefusals,
      404: errorResponse('No request with this id, or it was deleted'),
      409: errorResponse('The request was already decided'),
    },
  });
}

/** An admin tried to decide a request someone already decided. */
class RequestDecidedError extends AppError {
  constructor() {
    super('conflict', undefined, 'This request was already decided.');
  }
}

/**
 * Builds the request list and decisions; `adminRoutes` already requires an admin.
 * @throws {NotFoundError} When the request is unknown or was deleted.
 * @throws {RequestDecidedError} When the request was already approved or declined.
 * @throws Database errors.
 */
export function accessRoutes(deps: AccountsDeps) {
  const router = createRouter();
  router.openapi(list, (c) => {
    deleteExpiredRequests(deps.db, deps.clock.now());
    return c.json({ requests: pendingRequests(deps.db).map(listed) }, 200);
  });
  for (const status of ['approved', 'declined'] as const) {
    router.openapi(decisionRoute(status), (c) => {
      const { id } = c.req.valid('param');
      const now = deps.clock.now();
      deleteExpiredRequests(deps.db, now);
      const by = c.get('member')?.id ?? '';
      const request = pendingRequests(deps.db).find((pending) => pending.id === id);
      const recorded = decideRequest(deps.db, { id, status, by, at: now });
      if (recorded === 'missing') throw new NotFoundError();
      if (recorded === 'decided') throw new RequestDecidedError();
      recordRequest(deps, c, {
        action: 'access_request_decided',
        target: request?.email,
        detail: { decision: status },
      });
      return c.json({ id, status }, 200);
    });
  }
  return router;
}

/** The fields an admin sees for a pending request. */
function listed(request: AccessRequest) {
  const { id, name, email, organization, note, createdAt } = request;
  return { id, name, email, organization, note, createdAt, status: 'pending' as const };
}
