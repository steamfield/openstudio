import { readFileSync } from 'node:fs';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ReplayFetch, replayFetch } from '../../test/sse';
import { ProviderError, type TurnEvent, type TurnRequest } from '../model-client';
import { PROVIDERS } from '../providers';
import { lowerTools } from '../schema-lowering';
import { createGeminiClient } from './gemini';

const signal = () => new AbortController().signal;

function request(): TurnRequest {
  return {
    model: 'gemini-3.8-flash',
    system: 'System instructions',
    messages: [],
    tools: [],
    maxTokens: 4096,
  };
}

async function collect(
  client: ReturnType<typeof createGeminiClient>,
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

describe('gemini adapter', () => {
  it.each<[number, 'auth' | 'credit' | 'rateLimit' | 'contextLength' | 'overloaded']>([
    [401, 'auth'],
    [402, 'credit'],
    [429, 'rateLimit'],
    [413, 'contextLength'],
    [500, 'overloaded'],
    [529, 'overloaded'],
  ])('maps HTTP %i to %s with the provider message', async (status, kind) => {
    const replay = fixture(`gemini/acceptance-http-${status}.json`);
    vi.stubGlobal('fetch', replay.fetch);
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    const turn = collect(client, signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({
      kind,
      provider: 'gemini',
      message: 'Provider refused this request',
      status,
    });
  });

  it('rethrows the abort reason before streaming', async () => {
    vi.stubGlobal('fetch', () => {
      throw new Error('Unexpected fetch for aborted turn');
    });
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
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
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    const turn = collect(client, signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({
      kind: 'network',
      provider: 'gemini',
      message: expect.stringMatching(/\S/),
    });
  });
});

describe('gemini network and credential boundaries', () => {
  it('maps an unparseable SSE data payload to a network ProviderError', async () => {
    const replay = fixture('gemini/acceptance-invalid-payload.json');
    vi.stubGlobal('fetch', replay.fetch);
    const turn = collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({
      kind: 'network',
      provider: 'gemini',
      message: expect.stringMatching(/\S/),
    });
  });

  it.each<['context' | 'bad', 'contextLength' | 'badRequest', string]>([
    ['context', 'contextLength', 'The input is too long for the model.'],
    ['bad', 'badRequest', 'The request is invalid.'],
  ])('maps 400 %s to %s', async (name, kind, message) => {
    const replay = fixture(`gemini/acceptance-400-${name}.json`);
    vi.stubGlobal('fetch', replay.fetch);
    const turn = collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({ kind, provider: 'gemini', status: 400, message });
  });

  it('classifies a stream without its terminal event as network', async () => {
    const replay = fixture('gemini/acceptance-truncated.json');
    vi.stubGlobal('fetch', replay.fetch);
    const turn = collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({ kind: 'network', provider: 'gemini' });
  });

  it('rethrows an abort between stream events', async () => {
    const replay = fixture('gemini/text.json');
    vi.stubGlobal('fetch', replay.fetch);
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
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
    const replay = fixture(`gemini/acceptance-key-${status}.json`);
    vi.stubGlobal('fetch', replay.fetch);
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    const check = client.checkKey(signal());
    await expect(check).rejects.toBeInstanceOf(ProviderError);
    await expect(check).rejects.toMatchObject({
      kind: 'auth',
      provider: 'gemini',
      message: 'Provider refused this request',
      status,
    });
  });
});

describe('Gemini streamed messages', () => {
  const firstPart = {
    functionCall: {
      id: 'call-1',
      name: 'text_set',
      args: { field: 'title', value: 'Quarterly Revenue' },
    },
    thoughtSignature: 'EjQKQnVpbHQtaW4tdGhvdWdodC1zaWduYXR1cmUtcmVkYWN0ZWQtMQ==',
  };
  const secondPart = {
    functionCall: { id: 'call-2', name: 'axis_setTitle', args: { axis: 'y', title: 'USD' } },
  };
  const calls = [
    {
      type: 'toolCall',
      id: 'call-1',
      name: 'text_set',
      input: { field: 'title', value: 'Quarterly Revenue' },
    },
    { type: 'toolCall', id: 'call-2', name: 'axis_setTitle', input: { axis: 'y', title: 'USD' } },
  ];
  const usage = { type: 'usage', inputTokens: 118, outputTokens: 24 };

  it('emits text deltas and final usage', async () => {
    const replay = fixture('gemini/text.json');
    vi.stubGlobal('fetch', replay.fetch);
    expectTurn(
      await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal()),
    ).toEqual([
      { type: 'text', delta: 'The chart shows ' },
      { type: 'text', delta: 'quarterly revenue.' },
      { type: 'usage', inputTokens: 36, outputTokens: 7 },
      {
        type: 'done',
        stop: 'end',
        native: {
          provider: 'gemini',
          message: {
            role: 'model',
            parts: [{ text: 'The chart shows ' }, { text: 'quarterly revenue.' }],
          },
        },
      },
    ]);
  });

  it.each([
    'acceptance-parallel.json',
    'acceptance-split-arguments.json',
  ])('returns parallel function calls and preserves the first thought signature: %s', async (name) => {
    const replay = fixture(`gemini/${name}`);
    vi.stubGlobal('fetch', replay.fetch);
    expectTurn(
      await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal()),
    ).toEqual([
      ...calls,
      usage,
      {
        type: 'done',
        stop: 'toolCalls',
        native: { provider: 'gemini', message: { role: 'model', parts: [firstPart, secondPart] } },
      },
    ]);
  });

  it('skips malformed SSE lines and retains the complete function call', async () => {
    const replay = fixture('gemini/acceptance-malformed-line.json');
    vi.stubGlobal('fetch', replay.fetch);
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    const events = await collect(client, signal());
    expectTurn(events).toEqual([
      {
        type: 'toolCall',
        id: 'call-1',
        name: 'text_set',
        input: { field: 'title', value: 'Quarterly Revenue' },
      },
      usage,
      {
        type: 'done',
        stop: 'toolCalls',
        native: {
          provider: 'gemini',
          message: {
            role: 'model',
            parts: [
              {
                functionCall: {
                  id: 'call-1',
                  name: 'text_set',
                  args: { field: 'title', value: 'Quarterly Revenue' },
                },
                thoughtSignature: firstPart.thoughtSignature,
              },
            ],
          },
        },
      },
    ]);
  });

  it('builds a model text message shaped like a text-only turn', async () => {
    const replay = fixture('gemini/max-tokens.json');
    vi.stubGlobal('fetch', replay.fetch);
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    const done = (await collect(client, signal())).at(-1);
    if (done?.type !== 'done') throw new Error('Missing done event');
    expect(
      client.assistantMessage('Revenue increased steadily across all four quarters, led by'),
    ).toEqual(done.native);
  });

  it('maps MAX_TOKENS', async () => {
    const replay = fixture('gemini/max-tokens.json');
    vi.stubGlobal('fetch', replay.fetch);
    const text = 'Revenue increased steadily across all four quarters, led by';
    expectTurn(
      await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal()),
    ).toEqual([
      { type: 'text', delta: text },
      { type: 'usage', inputTokens: 50, outputTokens: 16 },
      {
        type: 'done',
        stop: 'maxTokens',
        native: { provider: 'gemini', message: { role: 'model', parts: [{ text }] } },
      },
    ]);
  });

  it('preserves partial text when a candidate is blocked for SAFETY', async () => {
    const replay = fixture('gemini/acceptance-safety.json');
    vi.stubGlobal('fetch', replay.fetch);
    expectTurn(
      await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal()),
    ).toEqual([
      { type: 'text', delta: 'The chart shows ' },
      { type: 'usage', inputTokens: 36, outputTokens: 4 },
      {
        type: 'done',
        stop: 'refusal',
        native: {
          provider: 'gemini',
          message: { role: 'model', parts: [{ text: 'The chart shows ' }] },
        },
      },
    ]);
  });

  it('maps a prompt-level PROHIBITED_CONTENT block to refusal', async () => {
    const replay = fixture('gemini/acceptance-prohibited_content.json');
    vi.stubGlobal('fetch', replay.fetch);
    expectTurn(
      await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal()),
    ).toEqual([
      { type: 'usage', inputTokens: 36, outputTokens: 0 },
      {
        type: 'done',
        stop: 'refusal',
        native: { provider: 'gemini', message: { role: 'model', parts: [] } },
      },
    ]);
  });

  it('sends the signed assistant turn unchanged with the key only in the Gemini header', async () => {
    const replay = fixture('gemini/acceptance-parallel.json');
    vi.stubGlobal('fetch', replay.fetch);
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    const user = client.userMessage('Set the chart title');
    const tools = assistantTools().filter((tool) => tool.name === 'text_set');
    const first: TurnEvent[] = [];
    for await (const event of client.streamTurn(
      { ...request(), messages: [user], tools },
      signal(),
    ))
      first.push(event);
    const native = { role: 'model', parts: [firstPart, secondPart] };
    expectTurn(first).toEqual([
      ...calls,
      usage,
      { type: 'done', stop: 'toolCalls', native: { provider: 'gemini', message: native } },
    ]);

    const result = client.toolResults([
      { id: 'call-1', name: 'text_set', content: 'Title set', isError: false },
      { id: 'call-2', name: 'axis_setTitle', content: 'Axis failed', isError: true },
    ]);
    const second: TurnEvent[] = [];
    for await (const event of client.streamTurn(
      { ...request(), messages: [user, { provider: 'gemini', message: native }, result], tools },
      signal(),
    ))
      second.push(event);
    expectTurn(second).toEqual([
      { type: 'text', delta: 'Updated the title to ' },
      { type: 'text', delta: '"Quarterly Revenue".' },
      { type: 'usage', inputTokens: 164, outputTokens: 10 },
      {
        type: 'done',
        stop: 'end',
        native: {
          provider: 'gemini',
          message: {
            role: 'model',
            parts: [{ text: 'Updated the title to ' }, { text: '"Quarterly Revenue".' }],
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
    ).toEqual([[['x-goog-api-key', 'test-key']]]);
    expect(
      replay.requests.slice(1).map(({ url, method, headers, body }) => ({
        host: new URL(url).host,
        path: new URL(url).pathname.endsWith('/models/gemini-3.8-flash:streamGenerateContent'),
        alt: new URL(url).searchParams.get('alt'),
        hasKey: new URL(url).searchParams.has('key'),
        method,
        key: headers['x-goog-api-key'],
        body: Object.fromEntries(
          Object.entries(Object.assign({}, body)).filter(([key]) =>
            ['contents', 'systemInstruction', 'generationConfig', 'tools'].includes(key),
          ),
        ),
      })),
    ).toEqual([
      {
        host: 'generativelanguage.googleapis.com',
        path: true,
        alt: 'sse',
        hasKey: false,
        method: 'POST',
        key: 'test-key',
        body: {
          contents: [
            user.message,
            native,
            {
              role: 'user',
              parts: [
                {
                  functionResponse: {
                    id: 'call-1',
                    name: 'text_set',
                    response: { result: 'Title set' },
                  },
                },
                {
                  functionResponse: {
                    id: 'call-2',
                    name: 'axis_setTitle',
                    response: { error: 'Axis failed' },
                  },
                },
              ],
            },
          ],
          systemInstruction: { parts: [{ text: 'System instructions' }] },
          generationConfig: { maxOutputTokens: 4096 },
          tools: [
            {
              functionDeclarations: lowerTools(tools, 'gemini').tools.map(
                ({ name, description, input }) => ({
                  name,
                  description,
                  parametersJsonSchema: input,
                }),
              ),
            },
          ],
        },
      },
    ]);
  });
});

describe('gemini model discovery', () => {
  it('checks the key at the models endpoint using the provider header', async () => {
    const replay = fixture('gemini/acceptance-models.json');
    vi.stubGlobal('fetch', replayJson(replay));
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    await expect(client.checkKey(signal())).resolves.toBeUndefined();
    expect(
      replay.requests.map(({ url, method, headers, body }) => ({
        host: new URL(url).host,
        path: new URL(url).pathname.endsWith('/models'),
        hasKey: new URL(url).searchParams.has('key'),
        method,
        key: headers['x-goog-api-key'],
        body,
      })),
    ).toEqual([
      {
        host: 'generativelanguage.googleapis.com',
        path: true,
        hasKey: false,
        method: 'GET',
        key: 'test-key',
        body: undefined,
      },
    ]);
  });

  it('lists only available tested models', async () => {
    const replay = fixture('gemini/acceptance-models.json');
    vi.stubGlobal('fetch', replayJson(replay));
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    await expect(client.listModels(signal())).resolves.toEqual([
      { id: 'gemini-3.8-flash', label: expect.any(String), tested: true },
    ]);
  });
});

it('maps Gemini 503 UNAVAILABLE to overloaded', async () => {
  const replay = fixture('gemini/acceptance-http-503.json');
  vi.stubGlobal('fetch', replay.fetch);
  const turn = collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal());
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'overloaded',
    provider: 'gemini',
    status: 503,
    message: 'Provider refused this request',
  });
});

it.each(['stream', 'key'])('maps Gemini API_KEY_INVALID from %s to auth', async (entry) => {
  const replay = fixture(
    entry === 'key'
      ? 'gemini/acceptance-invalid-key-check.json'
      : 'gemini/acceptance-invalid-key.json',
  );
  vi.stubGlobal('fetch', replay.fetch);
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  const result = entry === 'stream' ? collect(client, signal()) : client.checkKey(signal());
  await expect(result).rejects.toBeInstanceOf(ProviderError);
  await expect(result).rejects.toMatchObject({
    kind: 'auth',
    provider: 'gemini',
    status: 400,
    message: 'API key not valid.',
  });
});

it('assigns distinct IDs to idless Gemini calls and returns those IDs in function responses', async () => {
  const replay = fixture('gemini/acceptance-no-id.json');
  vi.stubGlobal('fetch', replay.fetch);
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  const one = await collect(client, signal());
  const two = await collect(client, signal());
  const calls = [...one, ...two].filter((event) => event.type === 'toolCall');
  expect(calls).toEqual([
    {
      type: 'toolCall',
      id: expect.any(String),
      name: 'text_set',
      input: { field: 'title', value: 'Quarterly Revenue' },
    },
    {
      type: 'toolCall',
      id: expect.any(String),
      name: 'text_set',
      input: { field: 'title', value: 'Quarterly Revenue' },
    },
  ]);
  if (calls[0].type !== 'toolCall' || calls[1].type !== 'toolCall')
    throw new Error('Expected two calls');
  expect(calls[0].id).not.toBe(calls[1].id);
  function expectIdlessTurn(events: TurnEvent[], call: TurnEvent) {
    expectTurn(events).toEqual([
      call,
      { type: 'usage', inputTokens: 118, outputTokens: 24 },
      {
        type: 'done',
        stop: 'toolCalls',
        native: {
          provider: 'gemini',
          message: {
            role: 'model',
            parts: [
              {
                functionCall: {
                  name: 'text_set',
                  args: { field: 'title', value: 'Quarterly Revenue' },
                },
                thoughtSignature: 'EjQKQnVpbHQtaW4tdGhvdWdodC1zaWduYXR1cmUtcmVkYWN0ZWQtMQ==',
              },
            ],
          },
        },
      },
    ]);
  }
  expectIdlessTurn(one, calls[0]);
  expectIdlessTurn(two, calls[1]);

  const response = client.toolResults([
    { id: calls[0].id, name: 'text_set', content: 'First', isError: false },
    { id: calls[1].id, name: 'text_set', content: 'Second', isError: false },
  ]);
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn({ ...request(), messages: [response] }, signal()))
    events.push(event);
  expectTurn(events).toEqual([
    { type: 'text', delta: 'Updated the title to ' },
    { type: 'text', delta: '"Quarterly Revenue".' },
    { type: 'usage', inputTokens: 164, outputTokens: 10 },
    {
      type: 'done',
      stop: 'end',
      native: {
        provider: 'gemini',
        message: {
          role: 'model',
          parts: [{ text: 'Updated the title to ' }, { text: '"Quarterly Revenue".' }],
        },
      },
    },
  ]);
  const sent = replay.requests[2];
  expect(sent.body).toMatchObject({
    contents: [
      {
        role: 'user',
        parts: [
          {
            functionResponse: { id: calls[0].id, name: 'text_set', response: { result: 'First' } },
          },
          {
            functionResponse: { id: calls[1].id, name: 'text_set', response: { result: 'Second' } },
          },
        ],
      },
    ],
  });
});

it('includes billed thought tokens in output usage', async () => {
  const replay = fixture('gemini/acceptance-usage-thinking.json');
  vi.stubGlobal('fetch', replay.fetch);
  expectTurn(
    await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal()),
  ).toEqual([
    { type: 'text', delta: 'The chart shows ' },
    { type: 'text', delta: 'quarterly revenue.' },
    { type: 'usage', inputTokens: 36, outputTokens: 10 },
    {
      type: 'done',
      stop: 'end',
      native: {
        provider: 'gemini',
        message: {
          role: 'model',
          parts: [{ text: 'The chart shows ' }, { text: 'quarterly revenue.' }],
        },
      },
    },
  ]);
});
