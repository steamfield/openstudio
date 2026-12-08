/** Declares the organization assistant streaming turn endpoint. */
import { createRoute, z } from '@hono/zod-openapi';
import type { AccountsDeps } from '../accounts/deps';
import { errorResponse } from '../errors';
import type { Logger } from '../logging';
import { createRouter } from '../router';
import { TurnBody } from '../schemas/assistant';

const turn = createRoute({
  method: 'post',
  path: '/assistant/turn',
  operationId: 'assistantTurn',
  request: {
    query: z.strictObject({}),
    body: { required: true, content: { 'application/json': { schema: TurnBody } } },
  },
  responses: {
    200: {
      description: 'Streamed TurnFrame data and heartbeat comments',
      content: { 'text/event-stream': { schema: z.string() } },
    },
    400: errorResponse('Invalid turn or model not allowed'),
    401: errorResponse('Sign in again'),
    403: errorResponse('Refresh CSRF and retry'),
    409: errorResponse('Assistant off or no provider key'),
    413: errorResponse('Turn body exceeds 4 MiB'),
    415: errorResponse('Expected application/json'),
    429: errorResponse('Weekly assistant limit reached'),
    500: errorResponse('Unexpected assistant failure'),
    503: errorResponse('Complete setup or enter the provider key again'),
  },
});

/** Builds the declared streaming turn route.
 * @throws {Error} The handler throws until turn streaming is implemented.
 */
export function assistantTurnRoutes(
  _deps: AccountsDeps,
  _options: { logger: Logger; heartbeatMs: number },
) {
  const router = createRouter();
  router.openapi(turn, () => {
    throw new Error('not implemented');
  });
  return router;
}
