/** The request an attached command sends each minute, so its server doesn't stop as idle. */
import { createRoute } from '@hono/zod-openapi';
import { errorResponse } from '../errors';
import { createRouter } from '../router';
import { emptyQuery } from '../routes/openapi';
import type { Activity } from './idle';

/** Where attached commands send their beats. */
export const BEAT_PATH = '/_studio/v1/beat';

const beat = createRoute({
  method: 'post',
  path: BEAT_PATH,
  operationId: 'beat',
  request: { query: emptyQuery },
  responses: {
    204: { description: 'A command is attached to this server (empty body)' },
    400: errorResponse('Unknown query key'),
    403: { description: 'Missing or invalid local token or Origin (empty body)' },
    421: { description: 'Non-loopback Host (empty body)' },
  },
});

/** Builds the beat endpoint over the server's activity. */
export function beatRoutes(activity: Pick<Activity, 'beat'>) {
  return createRouter().openapi(beat, (c) => {
    activity.beat();
    return c.body(null, 204);
  });
}
