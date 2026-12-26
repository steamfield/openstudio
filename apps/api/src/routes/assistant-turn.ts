/** Relays bounded organization assistant turns with admission, accounting and stream cleanup. */
import { createRoute, z } from '@hono/zod-openapi';
import { ProviderError, type TurnEvent } from '@openstudio/assistant/model-client';
import { PROVIDERS } from '@openstudio/assistant/providers';
import {
  formatTurnFrame,
  MAX_TURN_BODY_BYTES,
  PROXY_HEARTBEAT,
  type TurnFrame,
} from '@openstudio/assistant/proxy-wire';
import { bodyLimit } from 'hono/body-limit';
import { type SSEStreamingApi, streamSSE } from 'hono/streaming';
import type { AccountsDeps } from '../accounts/deps';
import { TooManyTurnsError } from '../assistant-proxy/errors';
import { type PreparedTurn, prepareTurn } from '../assistant-proxy/turn';
import { recordUsage } from '../assistant-proxy/usage';
import { turnCostMicros, usdFromMicros } from '../assistant-proxy/week';
import { AppError, errorResponse } from '../errors';
import { type Logger, logUnhandledError } from '../logging';
import { createRouter } from '../router';
import { TurnBody } from '../schemas/assistant';
import { emptyQuery, jsonContent } from './openapi';

const turn = createRoute({
  method: 'post',
  path: '/assistant/turn',
  operationId: 'assistantTurn',
  request: {
    query: emptyQuery,
    body: { required: true, content: jsonContent(TurnBody) },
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
    429: errorResponse('Weekly limit reached or two turns already running'),
    500: errorResponse('Unexpected assistant failure'),
    503: errorResponse('Complete setup or enter the provider key again'),
  },
});

/** Builds the turn route with two slots per member shared by requests to this app.
 * @throws Typed admission and validation refusals before streaming begins.
 * @throws {Error} Propagates unexpected preparation failures to the app error handler.
 */
export function assistantTurnRoutes(
  deps: AccountsDeps,
  options: { logger: Logger; heartbeatMs: number },
) {
  const router = createRouter();
  const slots = new Map<string, number>();
  router.use(
    '/assistant/turn',
    bodyLimit({
      maxSize: MAX_TURN_BODY_BYTES,
      onError: () => {
        throw new AppError('payload_too_large');
      },
    }),
  );
  router.openapi(turn, async (c) => {
    const member = c.get('member');
    if (!member) throw new AppError('signed_out');
    let release: (() => void) | undefined;
    try {
      release = takeSlot(slots, member.id);
      const body = c.req.valid('json');
      const prepared = await prepareTurn(deps, member, body, deps.clock.now());
      const fields = {
        requestId: c.get('requestId'),
        memberId: member.id,
        provider: body.provider,
        model: body.request.model,
      };
      const relay = { prepared, body, fields, release };
      c.header('X-Accel-Buffering', 'no');
      return streamSSE(c, (stream) => relayTurn(stream, deps, relay, options));
    } catch (error) {
      release?.();
      throw error;
    }
  });
  return router;
}

/** Takes one member slot and returns an idempotent release operation.
 * @throws {TooManyTurnsError} If two turns already occupy the member's slots.
 */
function takeSlot(slots: Map<string, number>, memberId: string): () => void {
  const count = slots.get(memberId) ?? 0;
  if (count >= 2) throw new TooManyTurnsError();
  slots.set(memberId, count + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const remaining = (slots.get(memberId) ?? 1) - 1;
    if (remaining) slots.set(memberId, remaining);
    else slots.delete(memberId);
  };
}

/** Safe diagnostics for one admitted turn. */
interface TurnFields {
  requestId: string;
  memberId: string;
  provider: TurnBody['provider'];
  model: string;
}
/** One admitted turn and its slot lifetime. */
interface RelayTurn {
  prepared: PreparedTurn;
  body: TurnBody;
  fields: TurnFields;
  release: () => void;
}
/** The accounting and cancellation state of an active provider request. */
interface RelayState {
  upstream: AbortController;
  usageArrived: boolean;
  outputCharacters: number;
  stalled: boolean;
}

/** Relays events, charges interrupted turns and always releases admission and timers. */
async function relayTurn(
  stream: SSEStreamingApi,
  deps: AccountsDeps,
  turn: RelayTurn,
  options: { logger: Logger; heartbeatMs: number },
): Promise<void> {
  const state: RelayState = {
    upstream: new AbortController(),
    usageArrived: false,
    outputCharacters: 0,
    stalled: false,
  };
  const stopStall = stallDeadline(state);
  const timer = setInterval(() => {
    if (!state.upstream.signal.aborted) void stream.write(PROXY_HEARTBEAT);
  }, options.heartbeatMs);
  stream.onAbort(() => {
    state.upstream.abort();
    clearInterval(timer);
    stopStall.clear();
  });
  try {
    await stream.write(PROXY_HEARTBEAT);
    await forwardEvents(stream, deps, turn, {
      state,
      reset: stopStall.reset,
      logger: options.logger,
    });
    if (state.stalled && !stream.aborted)
      await stream.write(
        formatTurnFrame({
          type: 'error',
          kind: 'overloaded',
          message: `${PROVIDERS[turn.fields.provider].label} stopped answering. Try again in a minute.`,
        }),
      );
  } finally {
    clearInterval(timer);
    stopStall.clear();
    try {
      // A member's stop is charged an estimate; a stall is a provider failure and records nothing.
      if (state.upstream.signal.aborted && !state.usageArrived && !state.stalled) {
        const usage = {
          type: 'usage',
          inputTokens: Math.ceil(JSON.stringify(turn.body.request).length / 4),
          outputTokens: Math.ceil(state.outputCharacters / 4),
        } satisfies TurnEvent;
        pricedEvent(deps, usage, turn.prepared, turn.fields);
      }
    } catch (error) {
      logUnhandledError(options.logger, error, turn.fields.requestId);
    } finally {
      turn.release();
    }
  }
}

/** Arms a provider-event deadline; heartbeat writes never reset it. */
function stallDeadline(state: RelayState) {
  const expire = () => {
    state.stalled = true;
    state.upstream.abort();
  };
  let timer = setTimeout(expire, 120_000);
  return {
    clear: () => clearTimeout(timer),
    reset: () => {
      clearTimeout(timer);
      if (!state.upstream.signal.aborted) timer = setTimeout(expire, 120_000);
    },
  };
}

/** Accounts for received events before checking whether the downstream stream was cancelled. */
async function forwardEvents(
  stream: SSEStreamingApi,
  deps: AccountsDeps,
  turn: RelayTurn,
  relay: { state: RelayState; reset: () => void; logger: Logger },
): Promise<void> {
  const { state } = relay;
  try {
    for await (const event of turn.prepared.client.streamTurn(
      turn.body.request,
      state.upstream.signal,
    )) {
      relay.reset();
      if (event.type === 'usage') state.usageArrived = true;
      if (event.type === 'text') state.outputCharacters += event.delta.length;
      if (event.type === 'toolCall') state.outputCharacters += argumentCharacters(event.input);
      const frame = pricedEvent(deps, event, turn.prepared, turn.fields);
      if (state.upstream.signal.aborted) break;
      await stream.write(formatTurnFrame(frame));
    }
  } catch (error) {
    if (state.upstream.signal.aborted) return;
    await stream.write(formatTurnFrame(streamFailure(relay.logger, error, turn.fields)));
  }
}

/** Records usage before forwarding allowlist prices in place of provider costs.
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
  logUnhandledError(logger, error, fields.requestId);
  return { type: 'error', kind: 'network', message: 'The assistant stopped on a server error.' };
}

/** Counts the serialized tool arguments used by stopped-turn token estimates. */
function argumentCharacters(input: unknown): number {
  return (typeof input === 'string' ? input : (JSON.stringify(input) ?? '')).length;
}
