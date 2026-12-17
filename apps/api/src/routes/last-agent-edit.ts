/** Declares the reviewer's read of a chart's last agent batch, kept only by a running file store. */

import { createRoute, z } from '@hono/zod-openapi';
import { isChartId } from '@openstudio/library/chart-id';
import { ChartNotFoundError } from '@openstudio/library/errors';
import type { Member } from '../accounts/types';
import { errorResponse } from '../errors';
import { createRouter } from '../router';
import { LastAgentEditSchema } from '../schemas/charts';
import type { RouteStore } from './charts';
import { jsonContent } from './openapi';

const lastAgentEdit = createRoute({
  method: 'get',
  path: '/charts/{id}/last-agent-edit',
  operationId: 'getLastAgentEdit',
  description:
    'The last agent batch this server committed to the live chart, as fixed descriptions and the client name the agent reported. Forgotten on restart, eviction, deletion or an outside replacement.',
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: {
      description: 'The last agent edit, or null when none is remembered',
      headers: { 'Cache-Control': { schema: { type: 'string' } } },
      content: jsonContent(LastAgentEditSchema),
    },
    404: errorResponse('No live chart with this id, or an invalid id'),
    500: errorResponse('Unexpected store failure'),
  },
});

/**
 * Checks the chart through the caller's own store before reading the summary from `store`, so a
 * caller learns nothing about a chart it cannot open.
 */
export function lastAgentEditRoutes(
  store: RouteStore,
  requestStore: (member: Member | null) => RouteStore,
) {
  return createRouter().openapi(lastAgentEdit, async (c) => {
    const { id } = c.req.valid('param');
    if (!isChartId(id)) throw new ChartNotFoundError(id);
    const meta = await requestStore(c.get('member')).getMeta(id);
    if (!meta || meta.deletedAt !== undefined) throw new ChartNotFoundError(id);
    c.header('Cache-Control', 'no-store');
    return c.json({ edit: store.lastAgentEdit?.(id) ?? null }, 200);
  });
}
