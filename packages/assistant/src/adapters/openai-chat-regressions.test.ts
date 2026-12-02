/** Exercises stream completion and error boundaries through the provider factory. */

import { afterEach, expect, it, vi } from 'vitest';
import { type Recording, replayFetch, sseResponse } from '../../test/sse';
import {
  type ClientOptions,
  type ModelClient,
  ProviderError,
  type ProviderId,
  type TurnEvent,
  type TurnRequest,
} from '../model-client';
import { createModelClient } from '../providers';

const request: TurnRequest = {
  model: 'test-model',
  system: 'System',
  messages: [],
  tools: [],
  maxTokens: 4096,
};
const signal = () => new AbortController().signal;
const call = {
  index: 0,
  id: 'call-1',
  type: 'function',
  function: { name: 'text_set', arguments: '{"field":"title","value":"Sales"}' },
};

function frame(delta: unknown, finish: string | null = null, usage?: unknown): string {
  return `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }], usage })}\n\n`;
}

async function collect(
  frames: string[],
  provider: ProviderId = 'openai',
  options: ClientOptions = { key: 'test-key' },
): Promise<TurnEvent[]> {
  vi.stubGlobal('fetch', async () => sseResponse(frames));
  const client = await createModelClient(provider, options);
  return consume(client);
}

async function consume(client: ModelClient, turnRequest = request): Promise<TurnEvent[]> {
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(turnRequest, signal())) events.push(event);
  return events;
}

afterEach(() => vi.unstubAllGlobals());

it('withholds pending calls from a refused turn while retaining its whole native message', async () => {
  const { index: _index, ...nativeCall } = call;
  await expect(
    collect([
      frame({ role: 'assistant', content: 'Partial.', tool_calls: [call] }),
      frame({ refusal: 'Cannot continue.' }, 'content_filter', {
        prompt_tokens: 12,
        completion_tokens: 7,
      }),
      'data: [DONE]\n\n',
    ]),
  ).resolves.toEqual([
    { type: 'text', delta: 'Partial.' },
    { type: 'usage', inputTokens: 12, outputTokens: 7 },
    {
      type: 'done',
      stop: 'refusal',
      native: {
        provider: 'openai',
        message: {
          role: 'assistant',
          content: 'Partial.',
          refusal: 'Cannot continue.',
          tool_calls: [nativeCall],
        },
      },
    },
  ]);
});

it('refuses a truncated stream even when a refusal fragment has arrived', async () => {
  const turn = collect([frame({ role: 'assistant', refusal: 'Cannot continue.' })]);
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'network',
    provider: 'openai',
    message: 'The provider stream ended without a recognized finish_reason.',
  });
});

it('rejects an incomplete tool call with a network error', async () => {
  const turn = collect([
    frame({ tool_calls: [{ index: 0, id: 'call-1', type: 'function' }] }, 'tool_calls'),
    'data: [DONE]\n\n',
  ]);
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'network',
    provider: 'openai',
    message: 'The provider stream returned an incomplete tool call.',
  });
});

it.each([
  ['invalid_api_key', 'auth'],
  ['rate_limit_exceeded', 'rateLimit'],
])('classifies a streamed %s discriminator without an HTTP error status', async (code, kind) => {
  const turn = collect([
    `data: ${JSON.stringify({ error: { code, message: 'Request refused' } })}\n\n`,
  ]);
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind,
    provider: 'openai',
    message: 'Request refused',
    status: undefined,
    cause: expect.any(Error),
  });
});

it('reports only the last usage totals when a provider repeats its finish chunk', async () => {
  await expect(
    collect([
      frame({ role: 'assistant', content: 'Done' }),
      frame({}, 'stop', { prompt_tokens: 1, completion_tokens: 1 }),
      frame({}, 'stop', { prompt_tokens: 5, completion_tokens: 3, cost: 0.01 }),
      'data: [DONE]\n\n',
    ]),
  ).resolves.toEqual([
    { type: 'text', delta: 'Done' },
    { type: 'usage', inputTokens: 5, outputTokens: 3, costUsd: 0.01 },
    {
      type: 'done',
      stop: 'end',
      native: { provider: 'openai', message: { role: 'assistant', content: 'Done' } },
    },
  ]);
});

it('retains the original transport cause through the SDK network error', async () => {
  const cause = new TypeError('Connection lost');
  vi.stubGlobal('fetch', async () => {
    throw cause;
  });
  const client = await createModelClient('openai', { key: 'test-key' });
  const turn = (async () => {
    const events: TurnEvent[] = [];
    for await (const event of client.streamTurn(request, signal())) events.push(event);
    return events;
  })();
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'network',
    provider: 'openai',
    cause: { cause },
  });
});

const totals = { type: 'usage', inputTokens: 0, outputTokens: 0 };
const terminal = 'data: [DONE]\n\n';

function completedCalls(
  calls: unknown[],
  inputs: { id: string; name: string; input: unknown }[],
  stop = 'toolCalls',
) {
  return [
    ...inputs.map((input) => ({ type: 'toolCall', ...input })),
    totals,
    {
      type: 'done',
      stop,
      native: {
        provider: 'openai',
        message: { role: 'assistant', content: null, tool_calls: calls },
      },
    },
  ];
}

it('replaces a repeated full function name while appending argument fragments', async () => {
  const { index: _index, ...nativeCall } = call;
  await expect(
    collect([
      frame({
        tool_calls: [{ ...call, function: { name: 'text_set', arguments: '{"field":"title",' } }],
      }),
      frame(
        {
          tool_calls: [
            {
              index: 0,
              type: 'function',
              function: { name: 'text_set', arguments: '"value":"Sales"}' },
            },
          ],
        },
        'tool_calls',
      ),
      terminal,
    ]),
  ).resolves.toEqual(
    completedCalls(
      [nativeCall],
      [{ id: 'call-1', name: 'text_set', input: { field: 'title', value: 'Sales' } }],
    ),
  );
});

it('keeps complete parallel calls without indexes separate by their ids', async () => {
  const first = { id: 'one', type: 'function', function: { name: 'first', arguments: '{}' } };
  const second = { id: 'two', type: 'function', function: { name: 'second', arguments: '{}' } };
  await expect(
    collect([
      frame({ tool_calls: [first] }),
      frame({ tool_calls: [second] }, 'tool_calls'),
      terminal,
    ]),
  ).resolves.toEqual(
    completedCalls(
      [first, second],
      [
        { id: 'one', name: 'first', input: {} },
        { id: 'two', name: 'second', input: {} },
      ],
    ),
  );
});

it('merges an unindexed argument continuation into the last call when no id arrives', async () => {
  const first = { id: 'one', type: 'function', function: { name: 'first', arguments: '{}' } };
  const second = {
    id: 'two',
    type: 'function',
    function: { name: 'second', arguments: '{"value":' },
  };
  await expect(
    collect([
      frame({ tool_calls: [first, second] }),
      frame({ tool_calls: [{ function: { arguments: '1}' } }] }, 'tool_calls'),
      terminal,
    ]),
  ).resolves.toEqual(
    completedCalls(
      [first, { ...second, function: { name: 'second', arguments: '{"value":1}' } }],
      [
        { id: 'one', name: 'first', input: {} },
        { id: 'two', name: 'second', input: { value: 1 } },
      ],
    ),
  );
});

it.each(['stop', 'eos'])('finishes %s with toolCalls when calls were assembled', async (finish) => {
  const { index: _index, ...nativeCall } = call;
  await expect(collect([frame({ tool_calls: [call] }, finish), terminal])).resolves.toEqual(
    completedCalls(
      [nativeCall],
      [{ id: 'call-1', name: 'text_set', input: { field: 'title', value: 'Sales' } }],
    ),
  );
});

it('accepts an unknown present finish reason without calls as end', async () => {
  await expect(collect([frame({ content: 'Done' }, 'eos'), terminal])).resolves.toEqual([
    { type: 'text', delta: 'Done' },
    totals,
    {
      type: 'done',
      stop: 'end',
      native: { provider: 'openai', message: { role: 'assistant', content: 'Done' } },
    },
  ]);
});

it('withholds tool calls on a max tokens turn while preserving the native call', async () => {
  const { index: _index, ...nativeCall } = call;
  await expect(collect([frame({ tool_calls: [call] }, 'length'), terminal])).resolves.toEqual(
    completedCalls([nativeCall], [], 'maxTokens'),
  );
});

it('classifies the OpenRouter error finish without an error object as overloaded', async () => {
  const turn = collect([frame({}, 'error'), terminal], 'openrouter');
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'overloaded',
    provider: 'openrouter',
    message: 'The provider could not complete the response.',
  });
});

it.each([
  undefined,
  '   ',
])('normalizes empty tool arguments %j to an empty object in events and native messages', async (argumentsText) => {
  const nativeCall = { id: 'one', type: 'function', function: { name: 'first', arguments: '{}' } };
  await expect(
    collect([
      frame(
        { tool_calls: [{ ...nativeCall, function: { name: 'first', arguments: argumentsText } }] },
        'tool_calls',
      ),
      terminal,
    ]),
  ).resolves.toEqual(completedCalls([nativeCall], [{ id: 'one', name: 'first', input: {} }]));
});

it('writes a missing call id into the native message and matching tool result', async () => {
  const bodies: unknown[] = [];
  const nativeCall = {
    id: 'call_7',
    type: 'function',
    function: { name: 'first', arguments: '{}' },
  };
  const stubFetch: typeof fetch = async (input, init) => {
    const outbound = new Request(input, init);
    bodies.push(await outbound.json());
    return sseResponse(
      bodies.length === 1
        ? [
            frame(
              { tool_calls: [{ index: 7, type: 'function', function: nativeCall.function }] },
              'tool_calls',
            ),
            terminal,
          ]
        : [frame({ content: 'Done' }, 'stop'), terminal],
    );
  };
  vi.stubGlobal('fetch', stubFetch);
  const client = await createModelClient('openai', { key: 'test-key' });
  const first = await consume(client);
  expect(first).toEqual(completedCalls([nativeCall], [{ id: 'call_7', name: 'first', input: {} }]));
  const done = first.at(-1);
  if (!done || done.type !== 'done') throw new Error('Expected completed turn');
  await expect(
    consume(client, {
      ...request,
      messages: [
        done.native,
        client.toolResults([{ id: 'call_7', name: 'first', content: 'OK', isError: false }]),
      ],
    }),
  ).resolves.toEqual([
    { type: 'text', delta: 'Done' },
    totals,
    {
      type: 'done',
      stop: 'end',
      native: { provider: 'openai', message: { role: 'assistant', content: 'Done' } },
    },
  ]);
  expect(bodies).toEqual([
    {
      model: 'test-model',
      messages: [{ role: 'system', content: 'System' }],
      tools: [],
      stream: true,
      stream_options: { include_usage: true },
      max_completion_tokens: 4096,
    },
    {
      model: 'test-model',
      messages: [
        { role: 'system', content: 'System' },
        done.native.message,
        { role: 'tool', tool_call_id: 'call_7', content: 'OK' },
      ],
      tools: [],
      stream: true,
      stream_options: { include_usage: true },
      max_completion_tokens: 4096,
    },
  ]);
});

const moderationError = {
  code: 403,
  message: 'Input was flagged.',
  metadata: {
    reasons: ['Content policy'],
    flagged_input: 'Flagged test input',
    provider_name: 'Test provider',
    model_slug: 'test-model',
  },
};
const moderationRecording: Recording = {
  provider: 'openrouter',
  transport: 'sdk',
  model: 'test-model',
  date: '2026-12-01',
  origin: 'http://localhost',
  source: 'documented',
  docs: 'https://openrouter.ai/docs/api/reference/errors-and-debugging#moderation-errors',
  exchanges: [
    {
      url: 'https://openrouter.ai/api/v1/chat/completions',
      status: 403,
      request: {},
      headers: {},
      events: [{ frame: JSON.stringify({ error: moderationError }) }],
    },
  ],
};

it('turns a documented OpenRouter moderation 403 before output into a refusal', async () => {
  vi.stubGlobal('fetch', replayFetch(moderationRecording).fetch);
  const client = await createModelClient('openrouter', { key: 'test-key' });
  await expect(consume(client)).resolves.toEqual([
    totals,
    {
      type: 'done',
      stop: 'refusal',
      native: {
        provider: 'openrouter',
        message: { role: 'assistant', content: null, refusal: 'Input was flagged.' },
      },
    },
  ]);
});

it('reports moderation after partial output as badRequest', async () => {
  const events: TurnEvent[] = [];
  vi.stubGlobal('fetch', async () =>
    sseResponse([
      frame({ content: 'Partial' }),
      `data: ${JSON.stringify({ error: moderationError })}\n\n`,
    ]),
  );
  const client = await createModelClient('openrouter', { key: 'test-key' });
  const turn = (async () => {
    for await (const event of client.streamTurn(request, signal())) events.push(event);
  })();
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'badRequest',
    provider: 'openrouter',
    message: 'Input was flagged.',
  });
  expect(events).toEqual([{ type: 'text', delta: 'Partial' }]);
});

it.each([
  [
    403,
    { error: { code: 'unsupported_country_region_territory', message: 'Unsupported region' } },
    'badRequest',
    'Unsupported region',
  ],
  [408, { error: { message: 'Timed out' } }, 'overloaded', 'Timed out'],
  [504, {}, 'overloaded', 'The endpoint answered HTTP 504.'],
  [
    404,
    '<html>Proxy error with private diagnostics</html>',
    'badRequest',
    'The endpoint answered HTTP 404.',
  ],
  [400, { error: 'model not found' }, 'badRequest', 'model not found'],
  [422, { detail: 'model is required' }, 'badRequest', 'model is required'],
  [
    400,
    { error: { code: 'validation' }, detail: 'Custom validation failed' },
    'badRequest',
    'Custom validation failed',
  ],
  [
    400,
    { error: { message: 'Provider refusal' }, detail: 'Other detail' },
    'badRequest',
    'Provider refusal',
  ],
])('maps HTTP %i with body %j to a safe provider error', async (status, body, kind, message) => {
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
        headers: { 'content-type': typeof body === 'string' ? 'text/html' : 'application/json' },
      }),
  );
  const client = await createModelClient('openai', { key: 'test-key' });
  const turn = consume(client);
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind,
    provider: 'openai',
    status,
    message,
    cause: expect.any(Error),
  });
});

it('propagates an internal TypeError while reading a native message unchanged', async () => {
  const cause = new TypeError('Native message getter failed');
  const client = await createModelClient('openai', { key: 'test-key' });
  await expect(
    consume(client, {
      ...request,
      messages: [
        {
          provider: 'openai',
          get message() {
            throw cause;
          },
        },
      ],
    }),
  ).rejects.toBe(cause);
});

it('streams from a keyless custom endpoint without an Authorization header', async () => {
  const headers: (string | null)[] = [];
  const stubFetch: typeof fetch = async (input, init) => {
    headers.push(new Request(input, init).headers.get('authorization'));
    return sseResponse([frame({ content: 'Done' }, 'stop'), terminal]);
  };
  vi.stubGlobal('fetch', stubFetch);
  const client = await createModelClient('custom', { key: '', baseUrl: 'https://example.test/v1' });
  await expect(consume(client)).resolves.toEqual([
    { type: 'text', delta: 'Done' },
    totals,
    {
      type: 'done',
      stop: 'end',
      native: { provider: 'custom', message: { role: 'assistant', content: 'Done' } },
    },
  ]);
  expect(headers).toEqual([null]);
});

it.each([
  [{}, 'The provider model list is missing its data array.'],
  [{ data: [{}] }, 'The provider returned a model without an id.'],
])('reports malformed model discovery %j as a network ProviderError', async (body, message) => {
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } }),
  );
  const client = await createModelClient('openai', { key: 'test-key' });
  const discovery = client.listModels(signal());
  await expect(discovery).rejects.toBeInstanceOf(ProviderError);
  await expect(discovery).rejects.toMatchObject({ kind: 'network', provider: 'openai', message });
});

it('reports malformed SSE with a fixed message rather than its payload', async () => {
  const turn = collect(['data: <private diagnostic payload>\n\n']);
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'network',
    provider: 'openai',
    message: 'The provider sent malformed stream JSON.',
    cause: expect.any(SyntaxError),
  });
});

it('maps a mid-body TypeError to network while preserving the transport cause', async () => {
  const cause = new TypeError('Body reader lost the connection');
  let reads = 0;
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(
        new ReadableStream({
          pull(controller) {
            if (reads++ === 0)
              controller.enqueue(new TextEncoder().encode(frame({ content: 'Partial.' })));
            else controller.error(cause);
          },
        }),
        { headers: { 'content-type': 'text/event-stream' } },
      ),
  );
  const client = await createModelClient('openai', { key: 'test-key' });
  const events: TurnEvent[] = [];
  let failure: unknown;
  try {
    for await (const event of client.streamTurn(request, signal())) events.push(event);
  } catch (error) {
    failure = error;
  }
  expect(events).toEqual([{ type: 'text', delta: 'Partial.' }]);
  expect(failure).toBeInstanceOf(ProviderError);
  expect(failure).toEqual(
    Object.assign(new ProviderError('network', 'openai', 'The provider response stream dropped.'), {
      cause,
    }),
  );
});

it('keeps call identity when continuations send empty id, name, type and role', async () => {
  await expect(
    collect([
      frame({
        role: 'assistant',
        tool_calls: [
          {
            index: 0,
            id: 'one',
            type: 'function',
            function: { name: 'first', arguments: '{"key":' },
          },
        ],
      }),
      frame(
        {
          role: '',
          tool_calls: [
            { index: 0, id: '', type: '', function: { name: '', arguments: '"title"}' } },
          ],
        },
        'tool_calls',
      ),
      terminal,
    ]),
  ).resolves.toEqual(
    completedCalls(
      [{ id: 'one', type: 'function', function: { name: 'first', arguments: '{"key":"title"}' } }],
      [{ id: 'one', name: 'first', input: { key: 'title' } }],
    ),
  );
});

it.each([
  undefined,
  '',
  '   ',
])('keeps idless parallel calls separate with unique fallback ids (%j)', async (id) => {
  const first = {
    ...(id === undefined ? {} : { id }),
    type: 'function',
    function: { name: 'first', arguments: '{}' },
  };
  const second = {
    ...(id === undefined ? {} : { id }),
    type: 'function',
    function: { name: 'second', arguments: '{}' },
  };
  await expect(
    collect([frame({ tool_calls: [first, second] }, 'tool_calls'), terminal]),
  ).resolves.toEqual(
    completedCalls(
      [
        { ...first, id: 'call_0' },
        { ...second, id: 'call_1' },
      ],
      [
        { id: 'call_0', name: 'first', input: {} },
        { id: 'call_1', name: 'second', input: {} },
      ],
    ),
  );
});

it.each([
  'x',
  undefined,
])('joins repeated-name continuations when the first fragment has id %j', async (id) => {
  const resolved = id ?? 'call_0';
  await expect(
    collect([
      frame({
        tool_calls: [
          {
            ...(id ? { id } : {}),
            type: 'function',
            function: { name: 'first', arguments: '{"a":' },
          },
        ],
      }),
      frame({ tool_calls: [{ function: { name: 'first', arguments: '1}' } }] }, 'tool_calls'),
      terminal,
    ]),
  ).resolves.toEqual(
    completedCalls(
      [{ id: resolved, type: 'function', function: { name: 'first', arguments: '{"a":1}' } }],
      [{ id: resolved, name: 'first', input: { a: 1 } }],
    ),
  );
});

it('keeps complete idless calls to the same tool separate', async () => {
  await expect(
    collect([
      frame(
        {
          tool_calls: [
            { function: { name: 'first', arguments: '{"a":1}' } },
            { function: { name: 'first', arguments: '{"a":2}' } },
          ],
        },
        'tool_calls',
      ),
      terminal,
    ]),
  ).resolves.toEqual(
    completedCalls(
      [
        { id: 'call_0', function: { name: 'first', arguments: '{"a":1}' } },
        { id: 'call_1', function: { name: 'first', arguments: '{"a":2}' } },
      ],
      [
        { id: 'call_0', name: 'first', input: { a: 1 } },
        { id: 'call_1', name: 'first', input: { a: 2 } },
      ],
    ),
  );
});
