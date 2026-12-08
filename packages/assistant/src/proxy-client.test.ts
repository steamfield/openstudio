/** Exercises proxy message building and streaming at the HTTP boundary. */
import { expect, it } from 'vitest';
import { sseResponse } from '../test/sse';
import {
  ProviderError,
  type ProviderErrorKind,
  type TurnEvent,
  type TurnRequest,
} from './model-client';
import { createModelClient } from './providers';
import { createProxyClient } from './proxy-client';
import {
  formatTurnFrame,
  ORGANIZATION_PROVIDERS,
  PROXY_HEARTBEAT,
  type ProxyTransport,
} from './proxy-wire';

const signal = new AbortController().signal;
const request: TurnRequest = {
  model: 'moonshotai/kimi-k3.1-pro',
  system: 'Help the author.',
  messages: [{ provider: 'openrouter', message: { role: 'user', content: 'Hello' } }],
  tools: [
    { name: 'inspect', description: 'Inspect a column', input: { type: 'object', properties: {} } },
  ],
  maxTokens: 123,
};
const events: TurnEvent[] = [
  { type: 'text', delta: 'Hello café' },
  { type: 'usage', inputTokens: 12, outputTokens: 3, costUsd: 0.002 },
  {
    type: 'done',
    stop: 'end',
    native: { provider: 'openrouter', message: { role: 'assistant', content: 'Hello café' } },
  },
];

function transport(response: () => Response | Promise<Response>): ProxyTransport {
  return { get: async () => response(), post: async () => response() };
}

async function collect(stream: AsyncIterable<TurnEvent>) {
  const result: TurnEvent[] = [];
  for await (const event of stream) result.push(event);
  return result;
}

async function expectFailure(
  result: Promise<unknown>,
  kind: ProviderErrorKind,
  message: string,
  status?: number,
) {
  await expect(result).rejects.toBeInstanceOf(ProviderError);
  await expect(result).rejects.toMatchObject({
    name: 'ProviderError',
    provider: 'openrouter',
    kind,
    message,
    status,
  });
}

it.each(
  ORGANIZATION_PROVIDERS,
)('%s messages equal the direct adapter for text and ordered tool results', async (provider) => {
  const direct = await createModelClient(provider, { key: 'dummy-key' });
  const proxy = createProxyClient(
    provider,
    transport(() => {
      throw new Error('Unexpected network');
    }),
  );
  const results = [
    { id: 'a', name: 'inspect', content: 'Result', isError: false },
    { id: 'b', name: 'edit', content: 'Refused', isError: true },
  ];
  expect({
    provider: proxy.provider,
    user: proxy.userMessage('Hello'),
    assistant: proxy.assistantMessage('Answer'),
    results: proxy.toolResults(results),
    empty: proxy.toolResults([]),
  }).toEqual({
    provider: direct.provider,
    user: direct.userMessage('Hello'),
    assistant: direct.assistantMessage('Answer'),
    results: direct.toolResults(results),
    empty: direct.toolResults([]),
  });
});

it('posts the exact OpenRouter turn body and yields every text, usage and done event', async () => {
  const requests: unknown[] = [];
  const proxy = createProxyClient('openrouter', {
    get: async () => {
      throw new Error('Unexpected GET');
    },
    post: async (path, body, receivedSignal) => {
      requests.push({ path, body, aborted: receivedSignal.aborted });
      return sseResponse(events.map(formatTurnFrame));
    },
  });
  expect(await collect(proxy.streamTurn(request, signal))).toEqual(events);
  expect(requests).toEqual([
    {
      path: '/assistant/turn',
      body: JSON.stringify({ provider: 'openrouter', request }),
      aborted: false,
    },
  ]);
});

it('reads JSON split across chunks and skips intervening heartbeats', async () => {
  const chunks = events.flatMap((event) => {
    const frame = formatTurnFrame(event);
    return [
      PROXY_HEARTBEAT,
      frame.slice(0, 17),
      frame.slice(17, 31),
      frame.slice(31),
      PROXY_HEARTBEAT,
    ];
  });
  const proxy = createProxyClient(
    'openrouter',
    transport(() => sseResponse(chunks)),
  );
  expect(await collect(proxy.streamTurn(request, signal))).toEqual(events);
});

it('throws an organization error frame after yielding earlier text', async () => {
  const proxy = createProxyClient(
    'openrouter',
    transport(() =>
      sseResponse([
        formatTurnFrame(events[0]),
        formatTurnFrame({ type: 'error', kind: 'organization', message: 'Ask an admin.' }),
        formatTurnFrame(events[2]),
      ]),
    ),
  );
  const stream = proxy.streamTurn(request, signal)[Symbol.asyncIterator]();
  expect(await stream.next()).toEqual({ done: false, value: events[0] });
  await expectFailure(stream.next(), 'organization', 'Ask an admin.');
});

const failures: { status: number; code: string; kind: ProviderErrorKind; message: string }[] = [
  {
    status: 409,
    code: 'assistant_off',
    kind: 'organization',
    message: 'The assistant is turned off on this server. Ask an admin to turn it on.',
  },
  {
    status: 400,
    code: 'model_not_allowed',
    kind: 'organization',
    message: "This server doesn't offer this model. Choose another model.",
  },
  {
    status: 429,
    code: 'over_limit',
    kind: 'organization',
    message: "You've reached your weekly assistant limit of $5.00. It resets Monday at 00:00 UTC.",
  },
  {
    status: 429,
    code: 'too_many_turns',
    kind: 'organization',
    message: 'You have two answers running. Wait for one to finish.',
  },
  {
    status: 503,
    code: 'key_unreadable',
    kind: 'organization',
    message: "The server can't read its OpenRouter key. Ask an admin to enter it again.",
  },
  {
    status: 413,
    code: 'payload_too_large',
    kind: 'contextLength',
    message: 'This request is too large.',
  },
  { status: 400, code: 'bad_request', kind: 'badRequest', message: 'Choose a model.' },
  { status: 400, code: 'invalid_input', kind: 'badRequest', message: 'Choose a valid model.' },
  { status: 403, code: 'csrf', kind: 'organization', message: 'Reload the page and try again.' },
  {
    status: 401,
    code: 'assistant_off',
    kind: 'organization',
    message: 'Signed out. Sign in again to use the assistant.',
  },
  {
    status: 502,
    code: 'provider_unavailable',
    kind: 'network',
    message: "OpenStudio's server is not answering. Try again in a minute.",
  },
];
it.each(failures)('maps HTTP $status $code to $kind with the exact sentence and status', async ({
  status,
  code,
  kind,
  message,
}) => {
  const response = Response.json(
    { error: { code, message: status === 401 ? 'Private message' : message } },
    { status },
  );
  const proxy = createProxyClient(
    'openrouter',
    transport(() => response),
  );
  await expectFailure(collect(proxy.streamTurn(request, signal)), kind, message, status);
  expect(response.bodyUsed).toBe(true);
});

it.each([
  '<html>Private server error</html>',
  '{}',
  '{"error":{"code":"over_limit","message":42}}',
])('maps an unreadable HTTP 500 envelope to the network sentence: %s', async (body) => {
  const proxy = createProxyClient(
    'openrouter',
    transport(() => new Response(body, { status: 500 })),
  );
  await expectFailure(
    collect(proxy.streamTurn(request, signal)),
    'network',
    "OpenStudio's server is not answering. Try again in a minute.",
    500,
  );
});

it('maps a transport TypeError to the network sentence and keeps its cause', async () => {
  const cause = new TypeError('Failed to fetch');
  const proxy = createProxyClient(
    'openrouter',
    transport(() => {
      throw cause;
    }),
  );
  const result = collect(proxy.streamTurn(request, signal));
  await expectFailure(
    result,
    'network',
    "OpenStudio's server is not answering. Try again in a minute.",
  );
  await expect(result).rejects.toHaveProperty('cause', cause);
});

it('rejects a stream ending without done after yielding its text', async () => {
  const proxy = createProxyClient(
    'openrouter',
    transport(() => sseResponse([formatTurnFrame(events[0])])),
  );
  const stream = proxy.streamTurn(request, signal)[Symbol.asyncIterator]();
  expect(await stream.next()).toEqual({ done: false, value: events[0] });
  await expectFailure(stream.next(), 'network', 'The connection to the server dropped.');
});

it.each([
  'application/json',
  'text/event-streamish',
  null,
])('rejects a 200 non-SSE content type %s', async (contentType) => {
  const proxy = createProxyClient(
    'openrouter',
    transport(
      () =>
        new Response(events.map(formatTurnFrame).join(''), {
          headers: contentType ? { 'content-type': contentType } : {},
        }),
    ),
  );
  await expectFailure(
    collect(proxy.streamTurn(request, signal)),
    'network',
    'The connection to the server dropped.',
  );
});

it('rejects an unknown frame type as a network ProviderError', async () => {
  const proxy = createProxyClient(
    'openrouter',
    transport(() => sseResponse(['data: {"type":"futureEvent"}\n\n'])),
  );
  await expectFailure(
    collect(proxy.streamTurn(request, signal)),
    'network',
    'The server sent an assistant event it could not read.',
  );
});

it('rethrows a mid-stream abort as AbortError without wrapping it', async () => {
  const controller = new AbortController();
  const proxy = createProxyClient(
    'openrouter',
    transport(() => sseResponse(events.map(formatTurnFrame), 200, controller.signal)),
  );
  const stream = proxy.streamTurn(request, controller.signal)[Symbol.asyncIterator]();
  expect(await stream.next()).toEqual({ done: false, value: events[0] });
  controller.abort();
  const result = stream.next();
  await expect(result).rejects.toBeInstanceOf(DOMException);
  await expect(result).rejects.toMatchObject({
    name: 'AbortError',
    message: controller.signal.reason.message,
  });
  await expect(result).rejects.not.toBeInstanceOf(ProviderError);
});
