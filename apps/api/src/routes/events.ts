/** Streams chart and member-scoped presence events until disconnect or access revocation. */
import { createRoute, z } from '@hono/zod-openapi';
import { type ChartEvent, formatChartEvent, HEARTBEAT } from '@openstudio/library/events';
import { streamSSE } from 'hono/streaming';
import type { StreamRegistry } from '../accounts/streams';
import { errorResponse } from '../errors';
import { createRouter } from '../router';
import { emptyQuery } from './openapi';

/** The chart and presence notifications a stream subscribes to. */
export interface ChartEventSource {
  /** `member` is the stream's signed-in member, or null in local and shared-token modes. */
  subscribe(listener: (event: ChartEvent) => void, member: string | null): () => void;
}

/** Stream heartbeat, server shutdown and optional accounts registrations. */
export interface EventOptions {
  heartbeatMs: number;
  signal?: AbortSignal;
  streams?: StreamRegistry;
}

const events = createRoute({
  method: 'get',
  path: '/events',
  operationId: 'chartEvents',
  request: { query: emptyQuery },
  responses: {
    200: {
      description: 'Chart writes as data: {id, revision} frames; : ping comments every 20 seconds',
      content: { 'text/event-stream': { schema: z.string() } },
    },
    400: errorResponse('Unknown query key'),
    403: { description: 'Missing or invalid local token (empty body)' },
    421: { description: 'Non-loopback Host (empty body)' },
  },
});

/** Builds the events route with cleanup on disconnect, shutdown and member revocation. */
export function eventRoutes(source: ChartEventSource, options: EventOptions) {
  return createRouter().openapi(events, (c) => {
    c.header('X-Accel-Buffering', 'no');
    return streamSSE(c, async (stream) => {
      let ended = false;
      let resolveDone = () => {};
      const done = new Promise<void>((resolve) => {
        resolveDone = resolve;
      });
      const write = (text: string) => {
        if (ended) return;
        // Hono's write handles a cancelled writer; no timer callback can reject.
        void stream.write(text).then(() => {
          if (stream.aborted) finish();
        }, finish);
      };
      const unsubscribe = source.subscribe(
        (event) => write(formatChartEvent(event)),
        c.get('member')?.id ?? null,
      );
      const timer = setInterval(() => write(HEARTBEAT), options.heartbeatMs);
      let unregister = () => {};
      const finish = () => {
        if (ended) return;
        ended = true;
        unsubscribe();
        unregister();
        clearInterval(timer);
        options.signal?.removeEventListener('abort', finish);
        resolveDone();
      };
      const session = c.get('session');
      if (session)
        unregister =
          options.streams?.register(
            {
              userId: session.member.id,
              sessionId: session.sessionId,
              startedAt: c.get('sessionStartedAt'),
              expiresAt: session.expiresAt,
            },
            finish,
          ) ?? unregister;
      if (ended) return;
      stream.onAbort(finish);
      options.signal?.addEventListener('abort', finish, { once: true });
      write(HEARTBEAT);
      if (options.signal?.aborted) finish();
      await done;
    });
  });
}
