import { readFileSync } from 'node:fs';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ReplayFetch, replayFetch } from '../../test/sse';
import { ProviderError, type TurnEvent, type TurnRequest } from '../model-client';
import { PROVIDERS } from '../providers';
import { lowerTools } from '../schema-lowering';
import { createAnthropicClient } from './anthropic-messages';

const signal = () => new AbortController().signal;

function request(): TurnRequest {
  return {
    model: 'claude-sonnet-5-5',
    system: 'System instructions',
    messages: [],
    tools: [],
    maxTokens: 4096,
  };
}

async function collect(
  client: ReturnType<typeof createAnthropicClient>,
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

describe('anthropic adapter', () => {
  it.each<[number, 'auth' | 'credit' | 'rateLimit' | 'contextLength' | 'overloaded']>([
    [401, 'auth'],
    [402, 'credit'],
    [429, 'rateLimit'],
    [413, 'contextLength'],
    [500, 'overloaded'],
    [529, 'overloaded'],
  ])('maps HTTP %i to %s with the provider message', async (status, kind) => {
    const replay = fixture(`anthropic/acceptance-http-${status}.json`);
    vi.stubGlobal('fetch', replay.fetch);
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
    const turn = collect(client, signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({
      kind,
      provider: 'anthropic',
      message: 'Provider refused this request',
      status,
    });
  });

  it('rethrows the abort reason before streaming', async () => {
    vi.stubGlobal('fetch', () => {
      throw new Error('Unexpected fetch for aborted turn');
    });
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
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
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
    const turn = collect(client, signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({
      kind: 'network',
      provider: 'anthropic',
      message: expect.stringMatching(/\S/),
    });
  });
});

describe('anthropic network and credential boundaries', () => {
  it('maps an unparseable SSE data payload to a network ProviderError', async () => {
    const replay = fixture('anthropic/acceptance-invalid-payload.json');
    vi.stubGlobal('fetch', replay.fetch);
    const turn = collect(createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' }), signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({
      kind: 'network',
      provider: 'anthropic',
      message: expect.stringMatching(/\S/),
    });
  });

  it.each<['context' | 'bad', 'contextLength' | 'badRequest', string]>([
    ['context', 'contextLength', 'The input exceeds the model context length.'],
    ['bad', 'badRequest', 'The request is invalid.'],
  ])('maps 400 %s to %s', async (name, kind, message) => {
    const replay = fixture(`anthropic/acceptance-400-${name}.json`);
    vi.stubGlobal('fetch', replay.fetch);
    const turn = collect(createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' }), signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({ kind, provider: 'anthropic', status: 400, message });
  });

  it('classifies a stream without its terminal event as network', async () => {
    const replay = fixture('anthropic/acceptance-truncated.json');
    vi.stubGlobal('fetch', replay.fetch);
    const turn = collect(createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' }), signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({ kind: 'network', provider: 'anthropic' });
  });

  it('rethrows an abort between stream events', async () => {
    const replay = fixture('anthropic/text.json');
    vi.stubGlobal('fetch', replay.fetch);
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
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
    const replay = fixture(`anthropic/acceptance-key-${status}.json`);
    vi.stubGlobal('fetch', replay.fetch);
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
    const check = client.checkKey(signal());
    await expect(check).rejects.toBeInstanceOf(ProviderError);
    await expect(check).rejects.toMatchObject({
      kind: 'auth',
      provider: 'anthropic',
      message: 'Provider refused this request',
      status,
    });
  });
});

describe('Anthropic streamed messages', () => {
  const signed = {
    role: 'assistant',
    content: [
      {
        type: 'thinking',
        thinking: 'The author wants to set the chart title to Quarterly Revenue.',
        signature: 'EqQBCgIYAhIMredactedThinkingSignature1',
      },
      {
        type: 'tool_use',
        id: 'toolu_redacted_1',
        name: 'text_set',
        input: { field: 'title', value: 'Quarterly Revenue' },
      },
    ],
  };
  const tool = {
    type: 'toolCall',
    id: 'toolu_redacted_1',
    name: 'text_set',
    input: { field: 'title', value: 'Quarterly Revenue' },
  };
  const usage = { type: 'usage', inputTokens: 120, outputTokens: 48 };

  it.each([
    'tool-call-thinking.json',
    'acceptance-malformed-line.json',
  ])('assembles split arguments and retains the signed thinking block: %s', async (name) => {
    const replay = fixture(`anthropic/${name}`);
    vi.stubGlobal('fetch', replay.fetch);
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
    expectTurn(await collect(client, signal())).toEqual([
      tool,
      usage,
      { type: 'done', stop: 'toolCalls', native: { provider: 'anthropic', message: signed } },
    ]);
  });

  it('emits text deltas and final usage', async () => {
    const replay = fixture('anthropic/text.json');
    vi.stubGlobal('fetch', replay.fetch);
    expectTurn(
      await collect(createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' }), signal()),
    ).toEqual([
      { type: 'text', delta: 'The chart shows ' },
      { type: 'text', delta: 'quarterly revenue.' },
      { type: 'usage', inputTokens: 42, outputTokens: 7 },
      {
        type: 'done',
        stop: 'end',
        native: {
          provider: 'anthropic',
          message: {
            role: 'assistant',
            content: [{ type: 'text', text: 'The chart shows quarterly revenue.' }],
          },
        },
      },
    ]);
  });

  it('returns parallel calls in order and keeps the signed thinking block', async () => {
    const replay = fixture('anthropic/acceptance-parallel.json');
    vi.stubGlobal('fetch', replay.fetch);
    expectTurn(
      await collect(createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' }), signal()),
    ).toEqual([
      tool,
      {
        type: 'toolCall',
        id: 'toolu_redacted_2',
        name: 'axis_setTitle',
        input: { axis: 'y', title: 'USD' },
      },
      usage,
      {
        type: 'done',
        stop: 'toolCalls',
        native: {
          provider: 'anthropic',
          message: {
            ...signed,
            content: [
              ...signed.content,
              {
                type: 'tool_use',
                id: 'toolu_redacted_2',
                name: 'axis_setTitle',
                input: { axis: 'y', title: 'USD' },
              },
            ],
          },
        },
      },
    ]);
  });

  it('returns the raw malformed tool arguments', async () => {
    const replay = fixture('anthropic/acceptance-invalid-arguments.json');
    vi.stubGlobal('fetch', replay.fetch);
    expectTurn(
      await collect(createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' }), signal()),
    ).toEqual([
      { ...tool, input: '{bad' },
      usage,
      {
        type: 'done',
        stop: 'toolCalls',
        native: {
          provider: 'anthropic',
          message: {
            ...signed,
            content: [
              signed.content[0],
              { type: 'tool_use', id: 'toolu_redacted_1', name: 'text_set', input: {} },
            ],
          },
        },
      },
    ]);
  });

  it('builds an assistant text message shaped like a text-only turn', async () => {
    const replay = fixture('anthropic/max-tokens.json');
    vi.stubGlobal('fetch', replay.fetch);
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
    const done = (await collect(client, signal())).at(-1);
    if (done?.type !== 'done') throw new Error('Missing done event');
    expect(
      client.assistantMessage('Revenue increased steadily across all four quarters, led by'),
    ).toEqual(done.native);
  });

  it('maps a max_tokens stop', async () => {
    const replay = fixture('anthropic/max-tokens.json');
    vi.stubGlobal('fetch', replay.fetch);
    const text = 'Revenue increased steadily across all four quarters, led by';
    expectTurn(
      await collect(createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' }), signal()),
    ).toEqual([
      { type: 'text', delta: text },
      { type: 'usage', inputTokens: 55, outputTokens: 16 },
      {
        type: 'done',
        stop: 'maxTokens',
        native: {
          provider: 'anthropic',
          message: { role: 'assistant', content: [{ type: 'text', text }] },
        },
      },
    ]);
  });

  it('emits partial text and no calls on refusal', async () => {
    const replay = fixture('anthropic/acceptance-refusal.json');
    vi.stubGlobal('fetch', replay.fetch);
    expectTurn(
      await collect(createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' }), signal()),
    ).toEqual([
      { type: 'text', delta: 'The chart shows ' },
      { type: 'text', delta: 'quarterly revenue.' },
      { type: 'usage', inputTokens: 42, outputTokens: 7 },
      {
        type: 'done',
        stop: 'refusal',
        native: {
          provider: 'anthropic',
          message: {
            role: 'assistant',
            content: [{ type: 'text', text: 'The chart shows quarterly revenue.' }],
          },
        },
      },
    ]);
  });

  it('sends the signed assistant turn unchanged with the key only in the Anthropic header', async () => {
    const replay = fixture('anthropic/tool-call-thinking.json');
    vi.stubGlobal('fetch', replay.fetch);
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
    const user = client.userMessage('Set the chart title');
    const tools = assistantTools().filter((tool) => tool.name === 'text_set');
    const events: TurnEvent[] = [];
    for await (const event of client.streamTurn(
      { ...request(), messages: [user], tools },
      signal(),
    ))
      events.push(event);
    expectTurn(events).toEqual([
      tool,
      usage,
      { type: 'done', stop: 'toolCalls', native: { provider: 'anthropic', message: signed } },
    ]);

    const results = client.toolResults([
      { id: 'toolu_redacted_1', name: 'text_set', content: 'Title set', isError: false },
    ]);
    const secondEvents: TurnEvent[] = [];
    for await (const event of client.streamTurn(
      {
        ...request(),
        messages: [user, { provider: 'anthropic', message: signed }, results],
        tools,
      },
      signal(),
    ))
      secondEvents.push(event);
    expectTurn(secondEvents).toEqual([
      { type: 'text', delta: 'Updated the title to ' },
      { type: 'text', delta: '"Quarterly Revenue".' },
      { type: 'usage', inputTokens: 185, outputTokens: 11 },
      {
        type: 'done',
        stop: 'end',
        native: {
          provider: 'anthropic',
          message: {
            role: 'assistant',
            content: [{ type: 'text', text: 'Updated the title to "Quarterly Revenue".' }],
          },
        },
      },
    ]);
    expect(
      replay.requests
        .slice(1)
        .map(({ headers }) =>
          Object.entries(headers).filter(([, value]) => value.includes('test-key')),
        ),
    ).toEqual([[['x-api-key', 'test-key']]]);
    expect(
      replay.requests.slice(1).map(({ url, method, headers, body }) => ({
        url,
        method,
        key: headers['x-api-key'],
        browser: headers['anthropic-dangerous-direct-browser-access'],
        body: Object.fromEntries(
          Object.entries(Object.assign({}, body)).filter(([key]) =>
            ['model', 'max_tokens', 'stream', 'system', 'tools', 'messages'].includes(key),
          ),
        ),
      })),
    ).toEqual([
      {
        url: 'https://api.anthropic.com/v1/messages',
        method: 'POST',
        key: 'test-key',
        browser: 'true',
        body: {
          model: 'claude-sonnet-5-5',
          max_tokens: 4096,
          stream: true,
          system: 'System instructions',
          tools: lowerTools(tools, 'anthropic').tools.map(({ name, description, input }) => ({
            name,
            description,
            input_schema: input,
          })),
          messages: [user.message, signed, results.message],
        },
      },
    ]);
  });
});

describe('anthropic model discovery', () => {
  it('checks the key at the models endpoint using the provider header', async () => {
    const replay = fixture('anthropic/acceptance-models.json');
    vi.stubGlobal('fetch', replayJson(replay));
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
    await expect(client.checkKey(signal())).resolves.toBeUndefined();
    expect(
      replay.requests.map(({ url, method, headers, body }) => ({
        url,
        method,
        key: headers['x-api-key'],
        body,
      })),
    ).toEqual([
      {
        url: 'https://api.anthropic.com/v1/models',
        method: 'GET',
        key: 'test-key',
        body: undefined,
      },
    ]);
  });

  it('lists only available tested models', async () => {
    const replay = fixture('anthropic/acceptance-models.json');
    vi.stubGlobal('fetch', replayJson(replay));
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
    await expect(client.listModels(signal())).resolves.toEqual([
      { id: 'claude-sonnet-5-5', label: expect.any(String), tested: true },
    ]);
  });
});

it('maps an Anthropic mid-stream overloaded error', async () => {
  const replay = fixture('anthropic/acceptance-stream-error.json');
  vi.stubGlobal('fetch', replay.fetch);
  const turn = collect(createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' }), signal());
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'overloaded',
    provider: 'anthropic',
    message: 'Overloaded',
  });
});

it('retains redacted thinking in the native message and the next request', async () => {
  const replay = fixture('anthropic/acceptance-redacted-thinking.json');
  vi.stubGlobal('fetch', replay.fetch);
  const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
  const first = await collect(client, signal());
  const native = {
    role: 'assistant',
    content: [
      { type: 'redacted_thinking', data: 'redacted-encrypted-thinking' },
      {
        type: 'tool_use',
        id: 'toolu_redacted_1',
        name: 'text_set',
        input: { field: 'title', value: 'Quarterly Revenue' },
      },
    ],
  };
  expectTurn(first).toEqual([
    {
      type: 'toolCall',
      id: 'toolu_redacted_1',
      name: 'text_set',
      input: { field: 'title', value: 'Quarterly Revenue' },
    },
    { type: 'usage', inputTokens: 120, outputTokens: 48 },
    { type: 'done', stop: 'toolCalls', native: { provider: 'anthropic', message: native } },
  ]);
  const result = client.toolResults([
    { id: 'toolu_redacted_1', name: 'text_set', content: 'Title set', isError: false },
  ]);
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(
    { ...request(), messages: [{ provider: 'anthropic', message: native }, result] },
    signal(),
  ))
    events.push(event);
  expectTurn(events).toEqual([
    { type: 'text', delta: 'Updated the title to ' },
    { type: 'text', delta: '"Quarterly Revenue".' },
    { type: 'usage', inputTokens: 185, outputTokens: 11 },
    {
      type: 'done',
      stop: 'end',
      native: {
        provider: 'anthropic',
        message: {
          role: 'assistant',
          content: [{ type: 'text', text: 'Updated the title to "Quarterly Revenue".' }],
        },
      },
    },
  ]);
  expect(replay.requests[1].body).toMatchObject({
    messages: [
      native,
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'toolu_redacted_1',
            content: 'Title set',
            is_error: false,
          },
        ],
      },
    ],
  });
});

it('answers both Anthropic parallel calls in one user message in order, marking the error', async () => {
  const replay = fixture('anthropic/acceptance-parallel.json');
  vi.stubGlobal('fetch', replay.fetch);
  const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
  const first = await collect(client, signal());
  const done = first.at(-1);
  if (!done || done.type !== 'done') throw new Error('Expected completed turn');
  expectTurn(first).toEqual([
    {
      type: 'toolCall',
      id: 'toolu_redacted_1',
      name: 'text_set',
      input: { field: 'title', value: 'Quarterly Revenue' },
    },
    {
      type: 'toolCall',
      id: 'toolu_redacted_2',
      name: 'axis_setTitle',
      input: { axis: 'y', title: 'USD' },
    },
    { type: 'usage', inputTokens: 120, outputTokens: 48 },
    {
      type: 'done',
      stop: 'toolCalls',
      native: {
        provider: 'anthropic',
        message: {
          role: 'assistant',
          content: [
            {
              type: 'thinking',
              thinking: 'The author wants to set the chart title to Quarterly Revenue.',
              signature: 'EqQBCgIYAhIMredactedThinkingSignature1',
            },
            {
              type: 'tool_use',
              id: 'toolu_redacted_1',
              name: 'text_set',
              input: { field: 'title', value: 'Quarterly Revenue' },
            },
            {
              type: 'tool_use',
              id: 'toolu_redacted_2',
              name: 'axis_setTitle',
              input: { axis: 'y', title: 'USD' },
            },
          ],
        },
      },
    },
  ]);
  const results = client.toolResults([
    { id: 'toolu_redacted_1', name: 'text_set', content: 'Title set', isError: false },
    { id: 'toolu_redacted_2', name: 'axis_setTitle', content: 'Axis failed', isError: true },
  ]);
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(
    { ...request(), messages: [done.native, results] },
    signal(),
  ))
    events.push(event);
  expectTurn(events).toEqual([
    { type: 'text', delta: 'Updated the title to ' },
    { type: 'text', delta: '"Quarterly Revenue".' },
    { type: 'usage', inputTokens: 185, outputTokens: 11 },
    {
      type: 'done',
      stop: 'end',
      native: {
        provider: 'anthropic',
        message: {
          role: 'assistant',
          content: [{ type: 'text', text: 'Updated the title to "Quarterly Revenue".' }],
        },
      },
    },
  ]);
  expect(replay.requests[1].body).toMatchObject({
    messages: [
      done.native.message,
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'toolu_redacted_1',
            content: 'Title set',
            is_error: false,
          },
          {
            type: 'tool_result',
            tool_use_id: 'toolu_redacted_2',
            content: 'Axis failed',
            is_error: true,
          },
        ],
      },
    ],
  });
});
