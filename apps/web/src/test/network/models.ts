/**
 * Custom endpoints and real model providers as tests fake them. A custom endpoint (`http://assistant.test/v1`, the
 * "Use an endpoint" setup) is a service the app doesn't own, so tests answer its model list and
 * chat turns with MSW handlers built here and read what was sent with `logCustomModel`. Replies
 * for the recorded OpenAI-compatible exchanges are built with `sseResponse` from the assistant
 * package's test helpers; the reply builders here cover the turns tests write by hand.
 */
import { sseResponse } from '@openstudio/assistant/test/sse';
import {
  createRequestLog,
  logRequests,
  type RequestEvents,
  type RequestLog,
  type SentRequest,
} from '@openstudio/test-network/request-log';
import { HttpResponse, http } from 'msw';
import { network } from './browser';

/** The origin a test connects the assistant's custom endpoint to. */
export const MODEL_ORIGIN = 'http://assistant.test';
/** The base URL typed into the endpoint form. */
export const MODEL_BASE = `${MODEL_ORIGIN}/v1`;

/** The chat request fields find-data tests assert. */
export interface ModelBody {
  messages: { role: string; content?: unknown; tool_calls?: unknown[] }[];
  tools: { function: { name: string } }[];
}
/** A reply to one chat turn, given the request's parsed body and its abort signal. */
export type ModelAnswer<Body = ModelBody> = (
  body: Body,
  signal: AbortSignal,
) => Response | Promise<Response>;

/** What a test can change about how the endpoint answers. */
export interface CustomModelOptions<Body> {
  /** Answers the model list request (a GET). Defaults to one model, `test-model`. */
  models?: (signal: AbortSignal) => Response | Promise<Response>;
  /** Answers every turn past the end of `answers`. Without it such a turn fails the request. */
  rest?: ModelAnswer<Body>;
}

/**
 * Answers the custom model endpoint through the test's MSW network: its model list, then each
 * chat turn with the next of `answers`. A turn past the last answer, or an answer that throws,
 * fails the request the way a dropped connection does. Returns the chat bodies as they arrive.
 * Composes with stubOpenData in either order.
 */
export function stubCustomModel<Body = ModelBody>(
  answers: ModelAnswer<Body>[],
  { models, rest }: CustomModelOptions<Body> = {},
) {
  const bodies: Body[] = [];
  answerHosts(hostIn('assistant.test'), async (request) => {
    if (request.method === 'GET')
      return models ? models(request.signal) : Response.json({ data: [{ id: 'test-model' }] });
    const body = (await request.json()) as Body;
    bodies.push(body);
    const answer = answers[bodies.length - 1] ?? rest;
    if (!answer) throw new Error(`Unexpected model turn ${bodies.length}`);
    return answer(body, request.signal);
  });
  return { bodies };
}

/** The find-data tests' name for {@link stubCustomModel}. */
export const stubFindDataModel = stubCustomModel;

/** Logs every request the test sends to the custom model endpoint, answered or not. */
export function logCustomModel(events: RequestEvents): RequestLog {
  return logRequests(events, (url) => url.origin === MODEL_ORIGIN);
}

/** The error an aborted request's stream ends with: the signal's own reason, else an AbortError. */
export function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException('The operation was aborted.', 'AbortError');
}

/** An OpenAI-compatible SSE turn, with the same public wire format as the recordings. */
export function modelTools(calls: { name: string; input: unknown }[]): Response {
  const frame = (delta: unknown, finish_reason: string | null) =>
    `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
  return sseResponse(
    [
      frame(
        {
          role: 'assistant',
          tool_calls: calls.map(({ name, input }, index) => ({
            index,
            id: `call-${index}`,
            type: 'function',
            function: { name, arguments: JSON.stringify(input) },
          })),
        },
        null,
      ),
      frame({}, 'tool_calls'),
      'data: [DONE]\n\n',
    ],
    200,
  );
}

/** Returns a complete text-only SSE reply. */
export function modelText(text = 'The data plan is ready.'): Response {
  return sseResponse(
    [
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: { role: 'assistant', content: text }, finish_reason: null }] })}\n\n`,
      'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n',
      'data: [DONE]\n\n',
    ],
    200,
  );
}

export type { SentRequest } from '@openstudio/test-network/request-log';

/** Whether a URL belongs to the hosts a test fakes. */
export type HostMatcher = (url: URL) => boolean;

/** Matches requests to any of the given hostnames. */
export function hostIn(...hostnames: string[]): HostMatcher {
  return (url) => hostnames.includes(url.hostname);
}

/** OpenRouter, Anthropic and Gemini: the providers the app has a key setup for besides OpenAI. */
export const KEYED_PROVIDER_HOSTS = hostIn(
  'openrouter.ai',
  'api.anthropic.com',
  'generativelanguage.googleapis.com',
);

/** Matches every request that leaves the page's own origin. */
export const ANY_OFF_ORIGIN_HOST: HostMatcher = () => true;

/**
 * Answers every request to the hosts `matches` selects with `respond`, through the test's MSW
 * network, until the test ends. Requests to the page's own origin reach the real server, and a
 * request to a host `matches` refuses has no handler, so it is refused and fails the test. A
 * responder that throws or rejects fails the request the way a dropped connection does.
 * @returns Every matching request this handler received, in order. `sent()` waits for all
 * captured bodies; each response also waits for its own snapshot before calling `respond`.
 */
export function answerHosts(
  matches: HostMatcher,
  respond: (request: Request, sent: SentRequest) => Response | Promise<Response>,
): RequestLog {
  const log = createRequestLog();
  network.use(
    http.all('*', async ({ request }) => {
      const url = new URL(request.url);
      if (url.origin === location.origin || !matches(url)) return undefined;
      const sent = await log.record(request);
      try {
        return await respond(request, sent);
      } catch {
        return HttpResponse.error();
      }
    }),
  );
  return log;
}
