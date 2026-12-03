import { readFileSync } from 'node:fs';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ReplayFetch, replayFetch } from '../../test/sse';
import { ProviderError, type TurnEvent, type TurnRequest } from '../model-client';
import { PROVIDERS } from '../providers';
import { lowerTools } from '../schema-lowering';
import { createOpenAIChatClient } from './openai-chat';

const signal = () => new AbortController().signal;

function request(): TurnRequest {
  return {
    model: 'gpt-6.1-sol',
    system: 'System instructions',
    messages: [],
    tools: [],
    maxTokens: 4096,
  };
}

async function collect(
  client: ReturnType<typeof createOpenAIChatClient>,
  abortSignal: AbortSignal,
): Promise<TurnEvent[]> {
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(request(), abortSignal)) events.push(event);
  return events;
}

function fixture(path: string) {
  const recording = JSON.parse(
    readFileSync(new URL(`../../test/recordings/${path}`, import.meta.url), 'utf8'),
  );
  return replayFetch(recording);
}

function replayJson(replay: ReplayFetch): typeof fetch {
  return async (input, init) => {
    const response = await replay.fetch(input, init);
    return new Response(response.body, {
      status: response.status,
      headers: { 'content-type': 'application/json' },
    });
  };
}

function expectTurn(events: TurnEvent[]) {
  return {
    toEqual(expected: unknown[]) {
      expect(events.filter((event) => event.type !== 'usage')).toEqual(
        expected.filter(
          (event) =>
            !(
              typeof event === 'object' &&
              event !== null &&
              'type' in event &&
              event.type === 'usage'
            ),
        ),
      );
      expect(events.filter((event) => event.type === 'usage')).toEqual(
        expected.filter(
          (event) =>
            typeof event === 'object' &&
            event !== null &&
            'type' in event &&
            event.type === 'usage',
        ),
      );
      expect(events.at(-1)).toMatchObject({ type: 'done' });
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('openai adapter', () => {
  it.each<[number, 'auth' | 'credit' | 'rateLimit' | 'contextLength' | 'overloaded']>([
    [401, 'auth'],
    [429, 'rateLimit'],
    [413, 'contextLength'],
    [500, 'overloaded'],
    [529, 'overloaded'],
  ])('maps HTTP %i to %s with the provider message', async (status, kind) => {
    const replay = fixture(`openai/acceptance-http-${status}.json`);
    vi.stubGlobal('fetch', replay.fetch);
    const client = createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' });
    const turn = collect(client, signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({
      kind,
      provider: 'openai',
      message: 'Provider refused this request',
      status,
    });
  });

  it('rethrows the abort reason before streaming', async () => {
    vi.stubGlobal('fetch', () => {
      throw new Error('Unexpected fetch for aborted turn');
    });
    const client = createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' });
    const controller = new AbortController();
    const reason = new DOMException('Stopped', 'AbortError');
    controller.abort(reason);
    await expect(collect(client, controller.signal)).rejects.toBe(reason);
  });

  it('reports a fetch TypeError as a network error', async () => {
    const cause = new TypeError('Failed to fetch');
    vi.stubGlobal('fetch', async () => {
      throw cause;
    });
    const client = createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' });
    const turn = collect(client, signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({
      kind: 'network',
      provider: 'openai',
      message: expect.stringMatching(/\S/),
    });
  });
});

it.each([
  'sdk-kimi-k3.1-pro-reasoning.json',
  'acceptance-comment.json',
])('merges and resends OpenRouter reasoning while skipping comments: %s', async (name) => {
  const replay = fixture(`openrouter/${name}`);
  vi.stubGlobal('fetch', replay.fetch);
  const client = createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' });
  const user = client.userMessage('Set the title');
  const firstRequest: TurnRequest = {
    model: 'moonshotai/kimi-k3.1-pro',
    system: 'System instructions',
    messages: [user],
    tools: assistantTools().filter((tool) => tool.name === 'text_set'),
    maxTokens: 4096,
  };
  const first: TurnEvent[] = [];
  for await (const event of client.streamTurn(firstRequest, signal())) first.push(event);
  const reasoning =
    'I need respond to user exact tool call once set_title title Provider spike. Then after tool result confirm title in one sentence. No other tools. Kimi should call set_title exactly once now.';
  const native = {
    provider: 'openrouter',
    message: {
      role: 'assistant',
      content: '',
      reasoning,
      reasoning_details: [{ type: 'reasoning.text', text: reasoning, format: 'unknown', index: 0 }],
      tool_calls: [
        {
          id: 'redacted-id-2',
          type: 'function',
          function: { name: 'set_title', arguments: '{"title":"Provider spike"}' },
        },
      ],
    },
  };
  expectTurn(first).toEqual([
    {
      type: 'toolCall',
      id: 'redacted-id-2',
      name: 'set_title',
      input: { title: 'Provider spike' },
    },
    { type: 'usage', inputTokens: 199, outputTokens: 89, costUsd: 0.00086296 },
    { type: 'done', stop: 'toolCalls', native },
  ]);
  const done = first.at(-1);
  if (!done || done.type !== 'done') throw new Error('Expected the terminal event');
  const results = client.toolResults([
    { id: 'redacted-id-2', name: 'set_title', content: 'Title set', isError: false },
  ]);
  const second: TurnEvent[] = [];
  for await (const event of client.streamTurn(
    { ...firstRequest, messages: [user, done.native, results] },
    signal(),
  ))
    second.push(event);
  const secondReasoning =
    'Now respond one sentence confirm title. "The title is set to “Provider spike”." Exactly one sentence. No tools.';
  expectTurn(second).toEqual([
    { type: 'text', delta: 'The title has been set' },
    { type: 'text', delta: ' to “Provider spike.”' },
    { type: 'usage', inputTokens: 320, outputTokens: 48, costUsd: 0.00112 },
    {
      type: 'done',
      stop: 'end',
      native: {
        provider: 'openrouter',
        message: {
          role: 'assistant',
          content: 'The title has been set to “Provider spike.”',
          reasoning: secondReasoning,
          reasoning_details: [
            { type: 'reasoning.text', text: secondReasoning, format: 'unknown', index: 0 },
          ],
        },
      },
    },
  ]);
  expect(
    replay.requests.map(({ url, method, body }) => {
      if (!body || typeof body !== 'object') throw new Error('Expected request body');
      const entries = Object.fromEntries(Object.entries(body));
      return {
        url,
        method,
        body: {
          model: entries.model,
          messages: entries.messages,
          stream: entries.stream,
          tools: entries.tools,
          maxTokens: entries.max_completion_tokens ?? entries.max_tokens,
        },
      };
    }),
  ).toEqual([
    {
      url: 'https://openrouter.ai/api/v1/chat/completions',
      method: 'POST',
      body: {
        model: firstRequest.model,
        messages: [{ role: 'system', content: firstRequest.system }, user.message],
        stream: true,
        tools: lowerTools(firstRequest.tools, 'openai').tools.map(
          ({ name, description, input }) => ({
            type: 'function',
            function: { name, description, parameters: input },
          }),
        ),
        maxTokens: 4096,
      },
    },
    {
      url: 'https://openrouter.ai/api/v1/chat/completions',
      method: 'POST',
      body: {
        model: firstRequest.model,
        messages: [
          { role: 'system', content: firstRequest.system },
          user.message,
          native.message,
          { role: 'tool', tool_call_id: 'redacted-id-2', content: 'Title set' },
        ],
        stream: true,
        tools: lowerTools(firstRequest.tools, 'openai').tools.map(
          ({ name, description, input }) => ({
            type: 'function',
            function: { name, description, parameters: input },
          }),
        ),
        maxTokens: 4096,
      },
    },
  ]);
  expect(
    replay.requests.map(({ headers }) =>
      Object.entries(headers).filter(([, value]) => value.includes('test-key')),
    ),
  ).toEqual([[['authorization', 'Bearer test-key']], [['authorization', 'Bearer test-key']]]);
  expect(
    replay.requests.map(({ url, headers }) => ({
      url: new URL(url).search,
      authorization: headers.authorization,
    })),
  ).toEqual([
    { url: '', authorization: 'Bearer test-key' },
    { url: '', authorization: 'Bearer test-key' },
  ]);
});

describe('openai network and credential boundaries', () => {
  it('maps an unparseable SSE data payload to a network ProviderError', async () => {
    const replay = fixture('openai/acceptance-invalid-payload.json');
    vi.stubGlobal('fetch', replay.fetch);
    const turn = collect(createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' }), signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({
      kind: 'network',
      provider: 'openai',
      message: expect.stringMatching(/\S/),
    });
  });

  it.each<['context' | 'bad', 'contextLength' | 'badRequest', string]>([
    ['context', 'contextLength', 'The input exceeds the model context length.'],
    ['bad', 'badRequest', 'The request is invalid.'],
  ])('maps 400 %s to %s', async (name, kind, message) => {
    const replay = fixture(`openai/acceptance-400-${name}.json`);
    vi.stubGlobal('fetch', replay.fetch);
    const turn = collect(createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' }), signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({ kind, provider: 'openai', status: 400, message });
  });

  it('classifies a stream without its terminal event as network', async () => {
    const replay = fixture('openai/acceptance-truncated.json');
    vi.stubGlobal('fetch', replay.fetch);
    const turn = collect(createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' }), signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({ kind: 'network', provider: 'openai' });
  });

  it('rethrows an abort between stream events', async () => {
    const replay = fixture('openai/length.json');
    vi.stubGlobal('fetch', replay.fetch);
    const client = createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' });
    const controller = new AbortController();
    const reason = new DOMException('Stopped', 'AbortError');
    const turn = (async () => {
      for await (const event of client.streamTurn(request(), controller.signal)) {
        if (event.type === 'text') controller.abort(reason);
      }
    })();
    await expect(turn).rejects.toBe(reason);
  });

  it.each([401, 403])('checkKey maps HTTP %i to auth', async (status) => {
    const replay = fixture(`openai/acceptance-key-${status}.json`);
    vi.stubGlobal('fetch', replay.fetch);
    const client = createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' });
    const check = client.checkKey(signal());
    await expect(check).rejects.toBeInstanceOf(ProviderError);
    await expect(check).rejects.toMatchObject({
      kind: 'auth',
      provider: 'openai',
      message: 'Provider refused this request',
      status,
    });
  });
});

describe('OpenAI-compatible streamed messages', () => {
  const parallel = [
    {
      id: 'call_redacted_1',
      type: 'function',
      function: { name: 'text_set', arguments: '{"field":"title","value":"Quarterly Revenue"}' },
    },
    {
      id: 'call_redacted_2',
      type: 'function',
      function: { name: 'axis_setTitle', arguments: '{"axis":"y","title":"USD (millions)"}' },
    },
  ];
  const calls = [
    {
      type: 'toolCall',
      id: 'call_redacted_1',
      name: 'text_set',
      input: { field: 'title', value: 'Quarterly Revenue' },
    },
    {
      type: 'toolCall',
      id: 'call_redacted_2',
      name: 'axis_setTitle',
      input: { axis: 'y', title: 'USD (millions)' },
    },
  ];
  const usage = { type: 'usage', inputTokens: 145, outputTokens: 42 };

  it.each([
    'two-parallel-calls.json',
    'acceptance-malformed-line.json',
  ])('assembles parallel calls despite split arguments or malformed lines: %s', async (name) => {
    const replay = fixture(`openai/${name}`);
    vi.stubGlobal('fetch', replay.fetch);
    expectTurn(
      await collect(createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' }), signal()),
    ).toEqual([
      ...calls,
      usage,
      {
        type: 'done',
        stop: 'toolCalls',
        native: {
          provider: 'openai',
          message: { role: 'assistant', content: null, tool_calls: parallel },
        },
      },
    ]);
  });

  it('returns unparsable streamed arguments as the raw string', async () => {
    const replay = fixture('openai/acceptance-invalid-arguments.json');
    vi.stubGlobal('fetch', replay.fetch);
    expectTurn(
      await collect(createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' }), signal()),
    ).toEqual([
      { ...calls[0], input: '{bad' },
      calls[1],
      usage,
      {
        type: 'done',
        stop: 'toolCalls',
        native: {
          provider: 'openai',
          message: {
            role: 'assistant',
            content: null,
            tool_calls: [
              { ...parallel[0], function: { name: 'text_set', arguments: '{bad' } },
              parallel[1],
            ],
          },
        },
      },
    ]);
  });

  it('maps length to maxTokens', async () => {
    const replay = fixture('openai/length.json');
    vi.stubGlobal('fetch', replay.fetch);
    const content = 'Revenue increased steadily across all four quarters, led by';
    expectTurn(
      await collect(createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' }), signal()),
    ).toEqual([
      { type: 'text', delta: content },
      { type: 'usage', inputTokens: 52, outputTokens: 16 },
      {
        type: 'done',
        stop: 'maxTokens',
        native: { provider: 'openai', message: { role: 'assistant', content } },
      },
    ]);
  });

  it('preserves refusal content in the native message', async () => {
    const replay = fixture('openai/acceptance-refusal-text.json');
    vi.stubGlobal('fetch', replay.fetch);
    expectTurn(
      await collect(createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' }), signal()),
    ).toEqual([
      { type: 'text', delta: 'Partial answer.' },
      { type: 'usage', inputTokens: 48, outputTokens: 8 },
      {
        type: 'done',
        stop: 'refusal',
        native: {
          provider: 'openai',
          message: {
            role: 'assistant',
            content: 'Partial answer.',
            refusal: 'I cannot assist with that request.',
          },
        },
      },
    ]);
  });

  it('emits partial text and no tool calls on content_filter', async () => {
    const replay = fixture('openai/acceptance-content-filter.json');
    vi.stubGlobal('fetch', replay.fetch);
    const content = 'Revenue increased steadily across all four quarters, led by';
    expectTurn(
      await collect(createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' }), signal()),
    ).toEqual([
      { type: 'text', delta: content },
      { type: 'usage', inputTokens: 52, outputTokens: 16 },
      {
        type: 'done',
        stop: 'refusal',
        native: { provider: 'openai', message: { role: 'assistant', content } },
      },
    ]);
  });

  it('accepts the live OpenRouter turn where requested reasoning is unused', async () => {
    const replay = fixture('openrouter/sdk-deepseek-v4.1-flash-reasoning-unused.json');
    vi.stubGlobal('fetch', replay.fetch);
    const client = createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' });
    const events: TurnEvent[] = [];
    for await (const event of client.streamTurn(
      { ...request(), model: 'deepseek/deepseek-v4.1-flash-1017' },
      signal(),
    ))
      events.push(event);
    expectTurn(events).toEqual([
      {
        type: 'toolCall',
        id: 'redacted-id-2',
        name: 'set_title',
        input: { title: 'Provider spike' },
      },
      { type: 'usage', inputTokens: 321, outputTokens: 40, costUsd: 0.00004329 },
      {
        type: 'done',
        stop: 'toolCalls',
        native: {
          provider: 'openrouter',
          message: {
            role: 'assistant',
            content: '',
            tool_calls: [
              {
                id: 'redacted-id-2',
                type: 'function',
                function: { name: 'set_title', arguments: '{"title": "Provider spike"}' },
              },
            ],
          },
        },
      },
    ]);
  });

  it('builds an assistant text message shaped like a text-only turn', async () => {
    const replay = fixture('openai/length.json');
    vi.stubGlobal('fetch', replay.fetch);
    const client = createOpenAIChatClient(PROVIDERS.custom, {
      key: 'test-key',
      baseUrl: 'https://example.test/v1',
    });
    const events: TurnEvent[] = [];
    for await (const event of client.streamTurn(
      { ...request(), messages: [client.userMessage('Hello')] },
      signal(),
    ))
      events.push(event);
    const done = events.at(-1);
    if (done?.type !== 'done') throw new Error('Missing done event');
    expect(
      client.assistantMessage('Revenue increased steadily across all four quarters, led by'),
    ).toEqual(done.native);
  });

  it('uses the custom endpoint base URL and sends its key in the authorization header', async () => {
    const replay = fixture('openai/length.json');
    vi.stubGlobal('fetch', replay.fetch);
    const client = createOpenAIChatClient(PROVIDERS.custom, {
      key: 'test-key',
      baseUrl: 'https://example.test/v1',
    });
    const user = client.userMessage('Hello');
    const events: TurnEvent[] = [];
    for await (const event of client.streamTurn({ ...request(), messages: [user] }, signal()))
      events.push(event);
    const content = 'Revenue increased steadily across all four quarters, led by';
    expectTurn(events).toEqual([
      { type: 'text', delta: content },
      { type: 'usage', inputTokens: 52, outputTokens: 16 },
      {
        type: 'done',
        stop: 'maxTokens',
        native: { provider: 'custom', message: { role: 'assistant', content } },
      },
    ]);
    expect(
      replay.requests.map(({ url, method, headers }) => ({
        url,
        method,
        authorization: headers.authorization,
      })),
    ).toEqual([
      {
        url: 'https://example.test/v1/chat/completions',
        method: 'POST',
        authorization: 'Bearer test-key',
      },
    ]);
  });
});

describe('openai model discovery', () => {
  it('checks the key at the models endpoint using the provider header', async () => {
    const replay = fixture('openai/acceptance-models.json');
    vi.stubGlobal('fetch', replayJson(replay));
    const client = createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' });
    await expect(client.checkKey(signal())).resolves.toBeUndefined();
    expect(
      replay.requests.map(({ url, method, headers, body }) => ({
        url,
        method,
        key: headers.authorization,
        body,
      })),
    ).toEqual([
      {
        url: 'https://api.openai.com/v1/models',
        method: 'GET',
        key: 'Bearer test-key',
        body: undefined,
      },
    ]);
  });

  it('lists only available tested models', async () => {
    const replay = fixture('openai/acceptance-models.json');
    vi.stubGlobal('fetch', replayJson(replay));
    const client = createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' });
    await expect(client.listModels(signal())).resolves.toEqual([
      { id: 'gpt-6.1-sol', label: expect.any(String), tested: true },
    ]);
  });
});

it('lists OpenRouter tool-capable models with tested models first', async () => {
  const replay = fixture('openrouter/acceptance-models.json');
  vi.stubGlobal('fetch', replayJson(replay));
  const client = createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' });
  await expect(client.listModels(signal())).resolves.toEqual([
    {
      id: 'moonshotai/kimi-k3.1-pro',
      label: 'Kimi',
      tested: true,
      suggested: true,
      contextLength: 262144,
      pricing: { input: 0.6, output: 2.5 },
    },
    { id: 'unlisted/tool-model', label: 'Unlisted', tested: false },
    {
      id: 'meta-llama/llama-5-scout:free',
      label: 'Meta: Llama 5 Scout (free)',
      tested: false,
      contextLength: 131072,
      pricing: { input: 0, output: 0 },
    },
  ]);
});

it('drops OpenRouter models that do not fit an interactive editor and flags suggested aliases', async () => {
  const tools = ['tools'];
  const entry = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    name: id,
    supported_parameters: tools,
    context_length: 200000,
    ...extra,
  });
  const payload = {
    data: [
      entry('vendor/dropped-batch:batch'),
      entry('vendor/kept-batch-lookalike'),
      entry('vendor/dropped-expiring', { expiration_date: '2027-01-01' }),
      entry('vendor/kept-not-expiring', { expiration_date: null }),
      entry('openrouter/auto'),
      entry('typesafe/jev-router'),
      entry('~anthropic/claude-opus-latest'),
      entry('vendor/router-in-name-only'),
      entry('vendor/dropped-image', { architecture: { output_modalities: ['text', 'image'] } }),
      entry('vendor/kept-text', { architecture: { output_modalities: ['text'] } }),
      entry('vendor/dropped-small', { context_length: 31999 }),
      entry('vendor/kept-32k', { context_length: 32000 }),
      entry('vendor/dropped-no-tools', { supported_parameters: ['temperature'] }),
    ],
  };
  vi.stubGlobal('fetch', async () => Response.json(payload));
  const client = createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' });
  await expect(client.listModels(signal())).resolves.toEqual([
    {
      id: 'vendor/kept-batch-lookalike',
      label: 'vendor/kept-batch-lookalike',
      tested: false,
      contextLength: 200000,
    },
    {
      id: 'vendor/kept-not-expiring',
      label: 'vendor/kept-not-expiring',
      tested: false,
      contextLength: 200000,
    },
    {
      id: '~anthropic/claude-opus-latest',
      label: '~anthropic/claude-opus-latest',
      tested: false,
      suggested: true,
      contextLength: 200000,
    },
    {
      id: 'vendor/router-in-name-only',
      label: 'vendor/router-in-name-only',
      tested: false,
      contextLength: 200000,
    },
    { id: 'vendor/kept-text', label: 'vendor/kept-text', tested: false, contextLength: 200000 },
    { id: 'vendor/kept-32k', label: 'vendor/kept-32k', tested: false, contextLength: 32000 },
  ]);
});

it('leaves out an OpenRouter price given as a blank string instead of calling it free', async () => {
  const model = (id: string, pricing: Record<string, unknown>) => ({
    id,
    name: id,
    supported_parameters: ['tools'],
    context_length: 200000,
    pricing,
  });
  const payload = {
    data: [
      model('vendor/blank', { prompt: '', completion: '' }),
      model('vendor/blank-output', { prompt: '0.000001', completion: ' ' }),
      model('vendor/free', { prompt: '0', completion: '0' }),
    ],
  };
  vi.stubGlobal('fetch', async () => Response.json(payload));
  const client = createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' });
  await expect(client.listModels(signal())).resolves.toEqual([
    { id: 'vendor/blank', label: 'vendor/blank', tested: false, contextLength: 200000 },
    {
      id: 'vendor/blank-output',
      label: 'vendor/blank-output',
      tested: false,
      contextLength: 200000,
    },
    {
      id: 'vendor/free',
      label: 'vendor/free',
      tested: false,
      contextLength: 200000,
      pricing: { input: 0, output: 0 },
    },
  ]);
});

it.each([
  401, 403,
])('OpenRouter key check uses its key endpoint and maps HTTP %i to auth', async (status) => {
  const replay = fixture(`openrouter/acceptance-http-${status}.json`);
  vi.stubGlobal('fetch', replay.fetch);
  const client = createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' });
  const check = client.checkKey(signal());
  await expect(check).rejects.toBeInstanceOf(ProviderError);
  await expect(check).rejects.toMatchObject({
    kind: 'auth',
    provider: 'openrouter',
    message: 'Provider refused this request',
    status,
  });
  expect(
    replay.requests.map(({ url, method, headers, body }) => ({
      url,
      method,
      authorization: headers.authorization,
      body,
    })),
  ).toEqual([
    {
      url: 'https://openrouter.ai/api/v1/key',
      method: 'GET',
      authorization: 'Bearer test-key',
      body: undefined,
    },
  ]);
});

it('maps the live OpenRouter 402 credit error', async () => {
  const replay = fixture('openrouter/error-402.json');
  vi.stubGlobal('fetch', replay.fetch);
  const turn = collect(createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' }), signal());
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'credit',
    provider: 'openrouter',
    status: 402,
    message:
      'Your account or API key has insufficient credits. Add more credits and retry the request.',
  });
});

it.each([
  502, 503,
])('maps OpenRouter HTTP %i no available providers to overloaded', async (status) => {
  const replay = fixture(`openrouter/acceptance-http-${status}.json`);
  vi.stubGlobal('fetch', replay.fetch);
  const turn = collect(createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' }), signal());
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'overloaded',
    provider: 'openrouter',
    status,
    message: 'No available providers',
  });
});

it('maps an OpenRouter 200 stream error chunk to overloaded', async () => {
  const replay = fixture('openrouter/acceptance-stream-error.json');
  vi.stubGlobal('fetch', replay.fetch);
  const turn = collect(createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' }), signal());
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'overloaded',
    provider: 'openrouter',
    message: 'Provider disconnected unexpectedly',
  });
});

it('uses max_completion_tokens for OpenAI direct', async () => {
  const replay = fixture('openai/length.json');
  vi.stubGlobal('fetch', replay.fetch);
  const client = createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' });
  const content = 'Revenue increased steadily across all four quarters, led by';
  expectTurn(await collect(client, signal())).toEqual([
    { type: 'text', delta: content },
    { type: 'usage', inputTokens: 52, outputTokens: 16 },
    {
      type: 'done',
      stop: 'maxTokens',
      native: { provider: 'openai', message: { role: 'assistant', content } },
    },
  ]);
  expect(
    replay.requests.map(({ body }) => {
      if (!body || typeof body !== 'object') throw new Error('Expected JSON body');
      const entries = Object.fromEntries(Object.entries(body));
      return {
        max_completion_tokens: entries.max_completion_tokens,
        hasMaxTokens: Object.hasOwn(body, 'max_tokens'),
      };
    }),
  ).toEqual([{ max_completion_tokens: 4096, hasMaxTokens: false }]);
});

it('lists every custom endpoint model as untested', async () => {
  const replay = fixture('openai/acceptance-models.json');
  vi.stubGlobal('fetch', replayJson(replay));
  const client = createOpenAIChatClient(PROVIDERS.custom, {
    key: 'test-key',
    baseUrl: 'https://example.test/v1',
  });
  await expect(client.listModels(signal())).resolves.toEqual([
    { id: 'gpt-6.1-sol', label: expect.any(String), tested: false },
    { id: 'untested-model', label: expect.any(String), tested: false },
  ]);
});

it('answers parallel OpenAI calls with ordered tool messages including an error result', async () => {
  const replay = fixture('openai/acceptance-parallel-roundtrip.json');
  vi.stubGlobal('fetch', replay.fetch);
  const client = createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' });
  const first = await collect(client, signal());
  const done = first.at(-1);
  if (!done || done.type !== 'done') throw new Error('Expected completed turn');
  const native = {
    role: 'assistant',
    content: null,
    tool_calls: [
      {
        id: 'call_redacted_1',
        type: 'function',
        function: { name: 'text_set', arguments: '{"field":"title","value":"Quarterly Revenue"}' },
      },
      {
        id: 'call_redacted_2',
        type: 'function',
        function: { name: 'axis_setTitle', arguments: '{"axis":"y","title":"USD (millions)"}' },
      },
    ],
  };
  expectTurn(first).toEqual([
    {
      type: 'toolCall',
      id: 'call_redacted_1',
      name: 'text_set',
      input: { field: 'title', value: 'Quarterly Revenue' },
    },
    {
      type: 'toolCall',
      id: 'call_redacted_2',
      name: 'axis_setTitle',
      input: { axis: 'y', title: 'USD (millions)' },
    },
    { type: 'usage', inputTokens: 145, outputTokens: 42 },
    { type: 'done', stop: 'toolCalls', native: { provider: 'openai', message: native } },
  ]);
  const results = client.toolResults([
    { id: 'call_redacted_1', name: 'text_set', content: 'Title set', isError: false },
    { id: 'call_redacted_2', name: 'axis_setTitle', content: 'Axis failed', isError: true },
  ]);
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(
    { ...request(), messages: [done.native, results] },
    signal(),
  ))
    events.push(event);
  const content = 'Revenue increased steadily across all four quarters, led by';
  expectTurn(events).toEqual([
    { type: 'text', delta: content },
    { type: 'usage', inputTokens: 52, outputTokens: 16 },
    {
      type: 'done',
      stop: 'maxTokens',
      native: { provider: 'openai', message: { role: 'assistant', content } },
    },
  ]);
  expect(replay.requests[1].body).toMatchObject({
    messages: [
      { role: 'system', content: 'System instructions' },
      native,
      { role: 'tool', tool_call_id: 'call_redacted_1', content: 'Title set' },
      { role: 'tool', tool_call_id: 'call_redacted_2', content: 'Axis failed' },
    ],
  });
});

it('retains signed and encrypted OpenRouter reasoning on the next request', async () => {
  const replay = fixture('openrouter/acceptance-reasoning-signed-encrypted.json');
  vi.stubGlobal('fetch', replay.fetch);
  const client = createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' });
  const first = await collect(client, signal());
  const native = {
    role: 'assistant',
    content: null,
    reasoning_details: [
      {
        type: 'reasoning.text',
        index: 0,
        text: 'First second',
        format: 'unknown',
        signature: 'signed',
      },
      { type: 'reasoning.encrypted', index: 1, data: 'encrypted', format: 'unknown' },
    ],
    tool_calls: [
      {
        id: 'call-1',
        type: 'function',
        function: { name: 'text_set', arguments: '{"field":"title","value":"Sales"}' },
      },
    ],
  };
  expectTurn(first).toEqual([
    { type: 'toolCall', id: 'call-1', name: 'text_set', input: { field: 'title', value: 'Sales' } },
    { type: 'usage', inputTokens: 10, outputTokens: 5 },
    { type: 'done', stop: 'toolCalls', native: { provider: 'openrouter', message: native } },
  ]);
  const results = client.toolResults([
    { id: 'call-1', name: 'text_set', content: 'Title set', isError: false },
  ]);
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(
    { ...request(), messages: [{ provider: 'openrouter', message: native }, results] },
    signal(),
  ))
    events.push(event);
  const reasoning =
    'Now respond one sentence confirm title. "The title is set to “Provider spike”." Exactly one sentence. No tools.';
  expectTurn(events).toEqual([
    { type: 'text', delta: 'The title has been set' },
    { type: 'text', delta: ' to “Provider spike.”' },
    { type: 'usage', inputTokens: 320, outputTokens: 48, costUsd: 0.00112 },
    {
      type: 'done',
      stop: 'end',
      native: {
        provider: 'openrouter',
        message: {
          role: 'assistant',
          content: 'The title has been set to “Provider spike.”',
          reasoning,
          reasoning_details: [
            { type: 'reasoning.text', text: reasoning, format: 'unknown', index: 0 },
          ],
        },
      },
    },
  ]);
  expect(replay.requests[1].body).toMatchObject({
    messages: [
      { role: 'system', content: 'System instructions' },
      native,
      { role: 'tool', tool_call_id: 'call-1', content: 'Title set' },
    ],
  });
});
