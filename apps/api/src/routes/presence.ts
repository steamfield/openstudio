/** Accepts editor presence reports for the request member. */

import { createRoute, z } from '@hono/zod-openapi';
import { errorResponse } from '../errors';
import type { Presence } from '../presence';
import { createRouter } from '../router';
import { emptyQuery, jsonContent } from './openapi';

const PresenceReport = z
  .strictObject({
    tab: z.string(),
    chart: z.string().nullable(),
    visible: z.boolean(),
  })
  .openapi('PresenceReport');

const reportPresence = createRoute({
  method: 'put',
  path: '/presence',
  operationId: 'reportPresence',
  request: {
    query: emptyQuery,
    body: {
      required: true,
      content: jsonContent(PresenceReport),
    },
  },
  responses: {
    204: { description: 'Presence reported (empty body)' },
    400: errorResponse('Invalid presence report'),
    403: { description: 'Missing or invalid local token or Origin (empty body)' },
    413: errorResponse('Request body too large'),
    415: errorResponse('Expected application/json'),
    421: { description: 'Non-loopback Host (empty body)' },
  },
});

/** Builds the presence endpoint using the authenticated request member. */
export function presenceRoutes(presence: Presence) {
  return createRouter().openapi(reportPresence, (c) => {
    const { tab, chart, visible } = c.req.valid('json');
    presence.report(c.get('member')?.id ?? null, tab, chart, visible);
    return c.body(null, 204);
  });
}
