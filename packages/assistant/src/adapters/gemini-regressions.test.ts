/** Exercises Gemini replay, refusal and discovery boundaries through the public client. */

import { afterEach, expect, it, vi } from 'vitest';
import { sseResponse } from '../../test/sse';
import { ProviderError, type TurnEvent, type TurnRequest } from '../model-client';
import { createModelClient, PROVIDERS } from '../providers';
import { createGeminiClient } from './gemini';

const request: TurnRequest = {
  model: 'gemini-3.8-flash',
  system: 'Edit the chart.',
  messages: [],
  tools: [],
  maxTokens: 100,
};
const signal = () => new AbortController().signal;
const frame = (payload: unknown) => `data: ${JSON.stringify(payload)}\n\n`;

async function collect(
  client: ReturnType<typeof createGeminiClient>,
  turn = request,
): Promise<TurnEvent[]> {
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(turn, signal())) events.push(event);
  return events;
}

afterEach(() => vi.unstubAllGlobals());

it('preserves signed thoughts and additional native fields through the lazy factory and replay', async () => {
  const native = {
    role: 'model',
    parts: [
      { thought: true, text: 'Consider the labels.', thoughtSignature: 'signed-thought' },
      { text: 'Done.', thoughtSignature: 'signed-text', partMetadata: { source: 'model' } },
    ],
    continuationToken: 'opaque-token',
  };
  const contents: unknown[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const outgoing = new Request(input, init);
    const body = await outgoing.json();
    contents.push(body.contents);
    return sseResponse([frame({ candidates: [{ content: native, finishReason: 'STOP' }] })]);
  });
  const client = await createModelClient('gemini', { key: 'test-key' });
  const expected: TurnEvent[] = [
    { type: 'text', delta: 'Done.' },
    { type: 'usage', inputTokens: 0, outputTokens: 0 },
    { type: 'done', stop: 'end', native: { provider: 'gemini', message: native } },
  ];
  const events = await collect(client);
  expect(events).toEqual(expected);
  const done = events.at(-1);
  if (done?.type !== 'done') throw new Error('Expected a completed turn');
  expect(await collect(client, { ...request, messages: [done.native] })).toEqual(expected);
  expect(contents).toEqual([[], [native]]);
});

it('withholds pending calls after refusal and uses the final usage snapshot including thoughts', async () => {
  const call = { functionCall: { id: 'call-1', name: 'text_set', args: { value: 'Title' } } };
  vi.stubGlobal('fetch', async () =>
    sseResponse([
      frame({
        candidates: [{ content: { role: 'model', parts: [call, { text: 'Partial answer' }] } }],
        usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 1, thoughtsTokenCount: 2 },
      }),
      frame({
        candidates: [{ finishReason: 'SAFETY' }],
        usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 4, thoughtsTokenCount: 3 },
      }),
    ]),
  );
  expect(await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }))).toEqual([
    { type: 'text', delta: 'Partial answer' },
    { type: 'usage', inputTokens: 8, outputTokens: 7 },
    {
      type: 'done',
      stop: 'refusal',
      native: {
        provider: 'gemini',
        message: {
          role: 'model',
          parts: [call, { text: 'Partial answer' }],
        },
      },
    },
  ]);
});

it.each([
  'checkKey',
  'listModels',
] as const)('%s preserves network causes and preflight abort reasons', async (method) => {
  const cause = new TypeError('Connection lost');
  vi.stubGlobal('fetch', async () => {
    throw cause;
  });
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  const failed = client[method](signal());
  await expect(failed).rejects.toBeInstanceOf(ProviderError);
  await expect(failed).rejects.toMatchObject({
    provider: 'gemini',
    kind: 'network',
    cause,
    message: 'The Gemini request or response stream failed. Please try again.',
  });
  const controller = new AbortController();
  const reason = new Error('Stopped discovery');
  controller.abort(reason);
  await expect(client[method](controller.signal)).rejects.toBe(reason);
});

it('discovers all pages at the configured endpoint and keeps tested generation models in profile order', async () => {
  const urls: string[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const outgoing = new Request(input, init);
    urls.push(outgoing.url);
    const pageToken = new URL(outgoing.url).searchParams.get('pageToken');
    return Response.json(
      pageToken
        ? {
            models: [
              {
                name: 'models/gemini-3.8-flash',
                displayName: 'Flash',
                supportedGenerationMethods: ['generateContent'],
              },
              { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['embedContent'] },
            ],
          }
        : {
            models: [
              {
                name: 'models/gemini-4-neon',
                displayName: 'Neon',
                supportedGenerationMethods: ['generateContent'],
              },
              { name: 'models/untested', supportedGenerationMethods: ['generateContent'] },
            ],
            nextPageToken: 'next',
          },
    );
  });
  const client = createGeminiClient(PROVIDERS.gemini, {
    key: 'test-key',
    baseUrl: 'https://gemini.example',
  });
  expect(await client.listModels(signal())).toEqual([
    { id: 'gemini-3.8-flash', label: 'Flash', tested: true },
    { id: 'gemini-4-neon', label: 'Neon', tested: true },
  ]);
  expect(
    urls.map((url) => {
      const parsed = new URL(url);
      return {
        origin: parsed.origin,
        modelsPath: parsed.pathname.endsWith('/models'),
        pageToken: parsed.searchParams.get('pageToken'),
      };
    }),
  ).toEqual([
    { origin: 'https://gemini.example', modelsPath: true, pageToken: null },
    { origin: 'https://gemini.example', modelsPath: true, pageToken: 'next' },
  ]);
});

it('does not continue a truncated turn even when the candidate carries a continuation token', async () => {
  const requests: string[] = [];
  vi.stubGlobal('fetch', async () => {
    requests.push('generation');
    return sseResponse([
      frame({
        candidates: [
          requests.length === 1 ? { continuationToken: 'opaque-token' } : { finishReason: 'STOP' },
        ],
      }),
    ]);
  });
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  await expect(collect(client)).rejects.toMatchObject({
    kind: 'network',
    provider: 'gemini',
    message: 'The Gemini stream ended before a finish reason.',
  });
  expect(requests).toEqual(['generation']);
});

it.each([
  'RECITATION',
  'BLOCKLIST',
  'SPII',
  'LANGUAGE',
  'IMAGE_SAFETY',
  'PUP_LIMITED_DISABLED',
  'ESCALATION',
  'OTHER',
])('treats %s as a refusal and retains native calls without emitting them', async (finishReason) => {
  const native = {
    role: 'model',
    parts: [{ functionCall: { id: 'call-1', name: 'text_set', args: { value: 'Title' } } }],
  };
  vi.stubGlobal('fetch', async () =>
    sseResponse([frame({ candidates: [{ content: native, finishReason }] })]),
  );
  expect(await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }))).toEqual([
    { type: 'usage', inputTokens: 0, outputTokens: 0 },
    { type: 'done', stop: 'refusal', native: { provider: 'gemini', message: native } },
  ]);
});

it.each([
  ['MALFORMED_FUNCTION_CALL', 'overloaded'],
  ['UNEXPECTED_TOOL_CALL', 'overloaded'],
  ['TOO_MANY_TOOL_CALLS', 'overloaded'],
  ['MALFORMED_RESPONSE', 'overloaded'],
  ['MISSING_THOUGHT_SIGNATURE', 'badRequest'],
])('reports %s as %s with the finish message', async (finishReason, kind) => {
  vi.stubGlobal('fetch', async () =>
    sseResponse([
      frame({
        candidates: [
          {
            finishReason,
            finishMessage: 'The generated call could not be used.',
          },
        ],
      }),
    ]),
  );
  await expect(
    collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' })),
  ).rejects.toMatchObject({
    kind,
    provider: 'gemini',
    message: `Gemini stopped with ${finishReason}. The generated call could not be used.`,
  });
});

it.each([
  'MAX_TOKENS',
  'CONTINUATION',
])('keeps native calls on %s but emits no calls from the incomplete turn', async (finishReason) => {
  const native = {
    role: 'model',
    parts: [{ functionCall: { id: 'call-1', name: 'text_set', args: { value: 'Title' } } }],
  };
  vi.stubGlobal('fetch', async () =>
    sseResponse([frame({ candidates: [{ content: native, finishReason }] })]),
  );
  expect(await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }))).toEqual([
    { type: 'usage', inputTokens: 0, outputTokens: 0 },
    { type: 'done', stop: 'maxTokens', native: { provider: 'gemini', message: native } },
  ]);
});

it('rejects an unknown finish reason as a network error', async () => {
  vi.stubGlobal('fetch', async () =>
    sseResponse([frame({ candidates: [{ finishReason: 'FUTURE_REASON' }] })]),
  );
  await expect(
    collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' })),
  ).rejects.toMatchObject({
    kind: 'network',
    provider: 'gemini',
    message: 'Gemini returned an unknown finish reason: FUTURE_REASON.',
  });
});

it.each([
  ['text/html', '<html>Bad gateway</html>'],
  ['application/json', JSON.stringify({ error: { message: 'x'.repeat(301) } })],
  ['application/json', JSON.stringify({ error: { status: 'UNAVAILABLE' } })],
])('uses a status-specific fallback for unsafe or missing HTTP error messages: %s %s', async (contentType, body) => {
  vi.stubGlobal(
    'fetch',
    async () => new Response(body, { status: 502, headers: { 'content-type': contentType } }),
  );
  await expect(
    collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' })),
  ).rejects.toMatchObject({
    kind: 'overloaded',
    provider: 'gemini',
    status: 502,
    message: 'Gemini returned HTTP 502.',
  });
});

it('keeps emitted text before a mid-stream provider error and preserves the provider message', async () => {
  vi.stubGlobal('fetch', async () =>
    sseResponse([
      frame({ candidates: [{ content: { role: 'model', parts: [{ text: 'Partial answer' }] } }] }),
      frame({
        error: { code: 503, status: 'UNAVAILABLE', message: 'Model temporarily unavailable.' },
      }),
    ]),
  );
  const events: TurnEvent[] = [];
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  const turn = (async () => {
    for await (const event of client.streamTurn(request, signal())) events.push(event);
  })();
  await expect(turn).rejects.toMatchObject({
    kind: 'overloaded',
    provider: 'gemini',
    status: 503,
    message: 'Model temporarily unavailable.',
  });
  expect(events).toEqual([{ type: 'text', delta: 'Partial answer' }]);
});

it.each([
  [
    'The input token count (1234) exceeds the maximum number of tokens allowed (1000).',
    'contextLength',
  ],
  ['The input is too large.', 'contextLength'],
  ['The input limit configuration is invalid.', 'badRequest'],
  ['The token limit configuration is invalid.', 'badRequest'],
])('classifies the 400 message "%s" as %s', async (message, kind) => {
  vi.stubGlobal('fetch', async () =>
    Response.json({ error: { status: 'INVALID_ARGUMENT', message } }, { status: 400 }),
  );
  await expect(
    collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' })),
  ).rejects.toMatchObject({
    kind,
    provider: 'gemini',
    status: 400,
    message,
  });
});

it('skips empty text deltas while preserving the empty native part', async () => {
  const native = { role: 'model', parts: [{ text: '' }, { text: 'Answer' }] };
  vi.stubGlobal('fetch', async () =>
    sseResponse([frame({ candidates: [{ content: native, finishReason: 'STOP' }] })]),
  );
  expect(await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }))).toEqual([
    { type: 'text', delta: 'Answer' },
    { type: 'usage', inputTokens: 0, outputTokens: 0 },
    { type: 'done', stop: 'end', native: { provider: 'gemini', message: native } },
  ]);
});

it('treats an unspecified prompt block as unblocked', async () => {
  vi.stubGlobal('fetch', async () =>
    sseResponse([
      frame({
        candidates: [{ finishReason: 'STOP' }],
        promptFeedback: { blockReason: 'BLOCKED_REASON_UNSPECIFIED' },
      }),
    ]),
  );
  expect(await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }))).toEqual([
    { type: 'usage', inputTokens: 0, outputTokens: 0 },
    {
      type: 'done',
      stop: 'end',
      native: { provider: 'gemini', message: { role: 'model', parts: [] } },
    },
  ]);
});

it('lets adapter exceptions from tool lowering propagate unchanged', async () => {
  const cause = new Error('Broken tool declaration');
  const turn: TurnRequest = {
    ...request,
    tools: [
      {
        name: 'broken',
        description: 'Broken declaration',
        get input(): never {
          throw cause;
        },
      },
    ],
  };
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  await expect(collect(client, turn)).rejects.toBe(cause);
});

it('keeps text before an invalid JSON frame in the same network chunk', async () => {
  vi.stubGlobal('fetch', async () =>
    sseResponse([
      frame({ candidates: [{ content: { role: 'model', parts: [{ text: 'Partial answer' }] } }] }) +
        'data: {invalid JSON}\n\n',
    ]),
  );
  const events: TurnEvent[] = [];
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  const turn = (async () => {
    for await (const event of client.streamTurn(request, signal())) events.push(event);
  })();
  await expect(turn).rejects.toMatchObject({ kind: 'network', provider: 'gemini' });
  expect(events).toEqual([{ type: 'text', delta: 'Partial answer' }]);
});

it.each([
  ['', '', false],
  ['', '\n\n', true],
  [': keepalive\nevent: message\n', '\n\n', false],
  [': keepalive\r\nevent: message\r\n', '', false],
])('retains finish diagnostics with SSE prefix %j and terminator %j', async (prefix, suffix, multiline) => {
  const payload = JSON.stringify({
    candidates: [
      { finishReason: 'MALFORMED_FUNCTION_CALL', finishMessage: 'Invalid function arguments.' },
    ],
  });
  vi.stubGlobal('fetch', async () =>
    sseResponse([
      `${prefix}data: ${multiline ? payload.replace(',"finishMessage"', ',\ndata: "finishMessage"') : payload}${suffix}`,
    ]),
  );
  await expect(
    collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' })),
  ).rejects.toMatchObject({
    kind: 'overloaded',
    provider: 'gemini',
    message: 'Gemini stopped with MALFORMED_FUNCTION_CALL. Invalid function arguments.',
  });
});

it.each([
  [429, 'RESOURCE_EXHAUSTED', 'rateLimit'],
  [503, 'UNAVAILABLE', 'overloaded'],
])('preserves text and maps a bare HTTP-200 stream error %s (%s) to %s', async (code, status, kind) => {
  vi.stubGlobal('fetch', async () =>
    sseResponse([
      frame({ candidates: [{ content: { role: 'model', parts: [{ text: 'Partial answer' }] } }] }),
      JSON.stringify({ error: { code, status, message: 'Stream refused.' } }),
    ]),
  );
  const events: TurnEvent[] = [];
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  const turn = (async () => {
    for await (const event of client.streamTurn(request, signal())) events.push(event);
  })();
  await expect(turn).rejects.toMatchObject({
    kind,
    provider: 'gemini',
    status: code,
    message: 'Stream refused.',
  });
  expect(events).toEqual([{ type: 'text', delta: 'Partial answer' }]);
});

it('ignores comment-only and event-only frames between valid Gemini events', async () => {
  vi.stubGlobal('fetch', async () =>
    sseResponse([
      ': keepalive\n\n',
      'event: message\n\n',
      frame({ candidates: [{ content: { role: 'model', parts: [{ text: 'Ready.' }] } }] }),
      ': keepalive\r\n\r\n',
      frame({ candidates: [{ finishReason: 'STOP' }] }),
    ]),
  );
  expect(await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }))).toEqual([
    { type: 'text', delta: 'Ready.' },
    { type: 'usage', inputTokens: 0, outputTokens: 0 },
    {
      type: 'done',
      stop: 'end',
      native: { provider: 'gemini', message: { role: 'model', parts: [{ text: 'Ready.' }] } },
    },
  ]);
});
