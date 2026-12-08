/** Declares the organization assistant streaming turn endpoint. */
import { createRoute, z } from '@hono/zod-openapi';
import { ProviderError, type TurnEvent } from '@openstudio/assistant/model-client';
import { PROVIDERS } from '@openstudio/assistant/providers';
import { formatTurnFrame, PROXY_HEARTBEAT, type TurnFrame } from '@openstudio/assistant/proxy-wire';
import { bodyLimit } from 'hono/body-limit';
import { type SSEStreamingApi, streamSSE } from 'hono/streaming';
import type { AccountsDeps } from '../accounts/deps';
import { type PreparedTurn, prepareTurn } from '../assistant-proxy/turn';
import { recordUsage } from '../assistant-proxy/usage';
import { turnCostMicros, usdFromMicros } from '../assistant-proxy/week';
import { AppError, errorResponse } from '../errors';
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

/** Builds the bounded turn route, admitting requests before sending SSE headers.
 * @throws Typed admission and validation refusals before streaming begins.
 * @throws {Error} Propagates unexpected preparation failures to the app error handler.
 */
export function assistantTurnRoutes(
  deps: AccountsDeps,
  options: { logger: Logger; heartbeatMs: number },
) {
  const router = createRouter();
  router.use(
    '/assistant/turn',
    bodyLimit({
      maxSize: 4 * 1024 * 1024,
      onError: () => {
        throw new AppError('payload_too_large');
      },
    }),
  );
  router.openapi(turn, async (c) => {
    const member = c.get('member');
    if (!member) throw new AppError('signed_out');
    const body = c.req.valid('json');
    const prepared = await prepareTurn(deps, member, body, deps.clock.now());
    const fields = {
      requestId: c.get('requestId'),
      memberId: member.id,
      provider: body.provider,
      model: body.request.model,
    };
    return streamSSE(c, (stream) => relayTurn(stream, deps, { prepared, body, fields }, options));
  });
  return router;
}

/** Safe diagnostics for one admitted turn. */
interface TurnFields {
  requestId: string;
  memberId: string;
  provider: TurnBody['provider'];
  model: string;
}

/** Relays provider events and stops all writes and upstream work on disconnect. */
async function relayTurn(
  stream: SSEStreamingApi,
  deps: AccountsDeps,
  turn: { prepared: PreparedTurn; body: TurnBody; fields: TurnFields },
  options: { logger: Logger; heartbeatMs: number },
): Promise<void> {
  const { prepared, body, fields } = turn;
  const upstream = new AbortController();
  const abort = () => {
    upstream.abort();
    clearInterval(timer);
  };
  const timer = setInterval(() => {
    if (!upstream.signal.aborted) void stream.write(PROXY_HEARTBEAT);
  }, options.heartbeatMs);
  stream.onAbort(abort);
  try {
    await stream.write(PROXY_HEARTBEAT);
    for await (const event of prepared.client.streamTurn(body.request, upstream.signal)) {
      if (upstream.signal.aborted) break;
      const frame = pricedEvent(deps, event, prepared, fields);
      await stream.write(formatTurnFrame(frame));
    }
  } catch (error) {
    if (upstream.signal.aborted) return;
    const frame = streamFailure(options.logger, error, fields);
    await stream.write(formatTurnFrame(frame));
  } finally {
    clearInterval(timer);
  }
}

/** Records usage before forwarding the allowlist price in place of a provider cost.
 * @throws {Error} Propagates database failures.
 */
function pricedEvent(
  deps: AccountsDeps,
  event: TurnEvent,
  prepared: PreparedTurn,
  fields: TurnFields,
): TurnEvent {
  if (event.type !== 'usage') return event;
  const costMicros = turnCostMicros(event, prepared.price);
  recordUsage(deps.db, {
    userId: fields.memberId,
    provider: fields.provider,
    model: fields.model,
    at: deps.clock.now(),
    inputTokens: event.inputTokens,
    outputTokens: event.outputTokens,
    costMicros,
  });
  return { ...event, costUsd: usdFromMicros(costMicros) };
}

/** Logs safe diagnostics and converts an interrupted stream into one error frame. */
function streamFailure(logger: Logger, error: unknown, fields: TurnFields): TurnFrame {
  if (error instanceof ProviderError) {
    logger.warn({ ...fields, kind: error.kind, status: error.status }, 'assistant provider error');
    const label = PROVIDERS[fields.provider].label;
    if (error.kind === 'auth')
      return {
        type: 'error',
        kind: 'organization',
        message: `${label} refused this server's key. Ask an admin to check it.`,
      };
    if (error.kind === 'credit')
      return {
        type: 'error',
        kind: 'organization',
        message: `${label} declined the request: this server's account is out of credit. Ask an admin.`,
      };
    return { type: 'error', kind: error.kind, message: error.message };
  }
  logStreamError(logger, error, fields.requestId);
  return { type: 'error', kind: 'network', message: 'The assistant stopped on a server error.' };
}

/** Logs only diagnostic classes, cause codes and stack frames for an unexpected failure. */
function logStreamError(logger: Logger, error: unknown, requestId: string): void {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : undefined;
  logger.error(
    {
      requestId,
      errorClass: error instanceof Error ? error.constructor.name : typeof error,
      causeClass: cause?.constructor.name,
      causeCode:
        cause && 'code' in cause && typeof cause.code === 'string' ? cause.code : undefined,
      stack:
        error instanceof Error
          ? error.stack
              ?.split('\n')
              .filter((line) => /^\s+at\s/.test(line))
              .join('\n')
          : undefined,
    },
    'unhandled error',
  );
}
