/** Regression coverage through the provider factory and the real SDK over streamed HTTP. */

import Anthropic from '@anthropic-ai/sdk';
import { afterEach, expect, it, vi } from 'vitest';
import { sseResponse } from '../../test/sse';
import {
  type ModelClient,
  type NativeMessage,
  ProviderError,
  type TurnEvent,
  type TurnRequest,
} from '../model-client';
import { createModelClient } from '../providers';

const request: TurnRequest = {
  model: 'claude-sonnet-5-5',
  system: 'Instructions',
  messages: [],
  tools: [],
  maxTokens: 4096,
};
const call = {
  type: 'tool_use',
  id: 'call-1',
  name: 'text_set',
  input: { field: 'title', value: 'Revenue' },
};

function frame(type: string, fields: Record<string, unknown> = {}): string {
  return `event: ${type}\ndata: ${JSON.stringify({ type, ...fields })}\n\n`;
}

function turnFrames(stop: string, content: readonly unknown[] = [call]): string[] {
  return [
    frame('message_start', {
      message: { role: 'assistant', content: [], usage: { input_tokens: 10, output_tokens: 1 } },
    }),
    ...content.flatMap((content_block, index) => [
      frame('content_block_start', { index, content_block }),
      frame('content_block_stop', { index }),
    ]),
    frame('message_delta', { delta: { stop_reason: stop }, usage: { output_tokens: 5 } }),
    frame('message_stop'),
  ];
}

async function collect(
  client: ModelClient,
  signal = new AbortController().signal,
): Promise<TurnEvent[]> {
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(request, signal)) events.push(event);
  return events;
}

afterEach(() => vi.unstubAllGlobals());

it('stops before emitting another buffered event when a tool call aborts the turn', async () => {
  vi.stubGlobal('fetch', async () =>
    sseResponse(turnFrames('tool_use', [call, { ...call, id: 'call-2' }])),
  );
  const client = await createModelClient('anthropic', { key: 'test-key' });
  const controller = new AbortController();
  const reason = new DOMException('Stopped', 'AbortError');
  const events: TurnEvent[] = [];
  const turn = (async () => {
    for await (const event of client.streamTurn(request, controller.signal)) {
      events.push(event);
      if (event.type === 'toolCall') controller.abort(reason);
    }
  })();
  await expect(turn).rejects.toBe(reason);
  expect(events).toEqual([{ type: 'toolCall', id: 'call-1', name: 'text_set', input: call.input }]);
});

it('keeps the native call but emits no executable calls when a turn is refused', async () => {
  vi.stubGlobal('fetch', async () => sseResponse(turnFrames('refusal')));
  const client = await createModelClient('anthropic', { key: 'test-key' });
  expect(await collect(client)).toEqual([
    { type: 'usage', inputTokens: 10, outputTokens: 5 },
    {
      type: 'done',
      stop: 'refusal',
      native: { provider: 'anthropic', message: { role: 'assistant', content: [call] } },
    },
  ]);
});

it('includes cache tokens and round-trips extended native blocks with thinking signatures and citations', async () => {
  const citation = {
    type: 'char_location',
    cited_text: 'Revenue',
    document_index: 0,
    start_char_index: 0,
    end_char_index: 7,
  };
  const content = [
    { type: 'thinking', thinking: '', signature: '', provider_metadata: { retained: true } },
    { type: 'text', text: '', citations: [] },
  ];
  const frames = [
    frame('message_start', {
      message: {
        role: 'assistant',
        content: [],
        usage: {
          input_tokens: 10,
          cache_creation_input_tokens: 20,
          cache_read_input_tokens: 30,
          output_tokens: 1,
        },
      },
    }),
    frame('content_block_start', { index: 0, content_block: content[0] }),
    frame('content_block_delta', {
      index: 0,
      delta: { type: 'thinking_delta', thinking: 'Check revenue.' },
    }),
    frame('content_block_delta', {
      index: 0,
      delta: { type: 'signature_delta', signature: 'signed-thinking' },
    }),
    frame('content_block_stop', { index: 0 }),
    frame('content_block_start', { index: 1, content_block: content[1] }),
    frame('content_block_delta', { index: 1, delta: { type: 'text_delta', text: 'Revenue' } }),
    frame('content_block_delta', { index: 1, delta: { type: 'citations_delta', citation } }),
    frame('content_block_stop', { index: 1 }),
    frame('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 5 } }),
    frame('message_stop'),
  ];
  const messages: unknown[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    messages.push(await new Request(input, init).json());
    return sseResponse(frames);
  });
  const client = await createModelClient('anthropic', { key: 'test-key' });
  const native: NativeMessage = {
    provider: 'anthropic',
    message: {
      role: 'assistant',
      content: [
        { ...content[0], thinking: 'Check revenue.', signature: 'signed-thinking' },
        { ...content[1], text: 'Revenue', citations: [citation] },
      ],
    },
  };
  const expected: TurnEvent[] = [
    { type: 'text', delta: 'Revenue' },
    { type: 'usage', inputTokens: 60, outputTokens: 5 },
    { type: 'done', stop: 'end', native },
  ];
  expect(await collect(client)).toEqual(expected);
  const nextEvents: TurnEvent[] = [];
  for await (const event of client.streamTurn(
    { ...request, messages: [native] },
    new AbortController().signal,
  ))
    nextEvents.push(event);
  expect(nextEvents).toEqual(expected);
  expect(messages).toEqual([
    {
      model: request.model,
      system: request.system,
      max_tokens: request.maxTokens,
      messages: [],
      tools: [],
      stream: true,
    },
    {
      model: request.model,
      system: request.system,
      max_tokens: request.maxTokens,
      messages: [native.message],
      tools: [],
      stream: true,
    },
  ]);
});

it.each([
  '',
  ' \n\t ',
])('treats an empty argument delta %j as an empty object', async (partial_json) => {
  const frames = turnFrames('tool_use', [{ ...call, input: {} }]);
  frames.splice(
    2,
    0,
    frame('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json } }),
  );
  vi.stubGlobal('fetch', async () => sseResponse(frames));
  const client = await createModelClient('anthropic', { key: 'test-key' });
  expect(await collect(client)).toEqual([
    { type: 'toolCall', id: call.id, name: call.name, input: {} },
    { type: 'usage', inputTokens: 10, outputTokens: 5 },
    {
      type: 'done',
      stop: 'toolCalls',
      native: {
        provider: 'anthropic',
        message: { role: 'assistant', content: [{ ...call, input: {} }] },
      },
    },
  ]);
});

it.each([
  {
    label: 'null',
    usage: {
      input_tokens: null,
      cache_creation_input_tokens: null,
      cache_read_input_tokens: null,
      output_tokens: null,
    },
    outputTokens: 5,
  },
  {
    label: 'nonnumeric',
    usage: {
      input_tokens: 'wrong',
      cache_creation_input_tokens: false,
      cache_read_input_tokens: {},
      output_tokens: 9,
    },
    outputTokens: 9,
  },
])('ignores $label usage deltas while updating numeric fields', async ({ usage, outputTokens }) => {
  const frames = turnFrames('end_turn', [{ type: 'text', text: 'Revenue' }]);
  frames[0] = frame('message_start', {
    message: {
      role: 'assistant',
      content: [],
      usage: {
        input_tokens: 10,
        cache_creation_input_tokens: 20,
        cache_read_input_tokens: 30,
        output_tokens: 1,
      },
    },
  });
  frames.splice(-1, 0, frame('message_delta', { delta: {}, usage }));
  vi.stubGlobal('fetch', async () => sseResponse(frames));
  const client = await createModelClient('anthropic', { key: 'test-key' });
  expect(await collect(client)).toEqual([
    { type: 'usage', inputTokens: 60, outputTokens },
    {
      type: 'done',
      stop: 'end',
      native: {
        provider: 'anthropic',
        message: { role: 'assistant', content: [{ type: 'text', text: 'Revenue' }] },
      },
    },
  ]);
});

it.each<[string, 'end' | 'toolCalls' | 'maxTokens' | 'refusal']>([
  ['end_turn', 'end'],
  ['stop_sequence', 'end'],
  ['pause_turn', 'end'],
  ['tool_use', 'toolCalls'],
  ['max_tokens', 'maxTokens'],
  ['model_context_window_exceeded', 'maxTokens'],
  ['refusal', 'refusal'],
])('maps documented stop %s to %s without executing calls from truncated turns', async (reason, stop) => {
  vi.stubGlobal('fetch', async () => sseResponse(turnFrames(reason)));
  const client = await createModelClient('anthropic', { key: 'test-key' });
  const expected: TurnEvent[] = [
    { type: 'usage', inputTokens: 10, outputTokens: 5 },
    {
      type: 'done',
      stop,
      native: { provider: 'anthropic', message: { role: 'assistant', content: [call] } },
    },
  ];
  if (stop === 'end' || stop === 'toolCalls')
    expected.unshift({ type: 'toolCall', id: call.id, name: call.name, input: call.input });
  expect(await collect(client)).toEqual(expected);
});

it.each([
  'new_reason',
  '__proto__',
])('refuses the unknown stop reason %s as a network failure', async (stop) => {
  vi.stubGlobal('fetch', async () => sseResponse(turnFrames(stop)));
  const client = await createModelClient('anthropic', { key: 'test-key' });
  await expect(collect(client)).rejects.toMatchObject({
    name: 'ProviderError',
    provider: 'anthropic',
    kind: 'network',
    message: 'Anthropic sent an unknown stop reason.',
  });
});

it('maps a credit-balance HTTP 400 to credit', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json(
      {
        type: 'error',
        error: { type: 'invalid_request_error', message: 'Your credit balance is too low.' },
      },
      { status: 400 },
    ),
  );
  const client = await createModelClient('anthropic', { key: 'test-key' });
  await expect(collect(client)).rejects.toMatchObject({
    name: 'ProviderError',
    provider: 'anthropic',
    kind: 'credit',
    status: 400,
    message: 'Your credit balance is too low.',
  });
});

it.each([
  ['invalid_request_error', 'badRequest'],
  ['not_found_error', 'badRequest'],
  ['request_too_large', 'contextLength'],
  ['timeout_error', 'overloaded'],
  ['overloaded_error', 'overloaded'],
  ['api_error', 'overloaded'],
  ['rate_limit_error', 'rateLimit'],
  ['authentication_error', 'auth'],
  ['permission_error', 'auth'],
  ['billing_error', 'credit'],
])('maps the mid-stream error type %s to %s', async (type, kind) => {
  vi.stubGlobal('fetch', async () =>
    sseResponse([frame('error', { error: { type, message: 'Provider refused the turn.' } })]),
  );
  const client = await createModelClient('anthropic', { key: 'test-key' });
  await expect(collect(client)).rejects.toMatchObject({
    name: 'ProviderError',
    provider: 'anthropic',
    kind,
    message: 'Provider refused the turn.',
    cause: expect.any(Anthropic.APIError),
  });
});

it.each([
  [401, 'authentication_error', 'auth'],
  [500, 'api_error', 'overloaded'],
])('does not classify a context-looking HTTP %i message as context length', async (status, type, kind) => {
  const message = 'The context length limit was mentioned in this failure.';
  vi.stubGlobal('fetch', async () =>
    Response.json({ type: 'error', error: { type, message } }, { status }),
  );
  const client = await createModelClient('anthropic', { key: 'test-key' });
  await expect(collect(client)).rejects.toMatchObject({ kind, status, message });
});

it('uses a fixed JSON-stream error message and keeps the parsing cause', async () => {
  vi.stubGlobal('fetch', async () =>
    sseResponse(['event: content_block_delta\ndata: {private payload\n\n']),
  );
  const client = await createModelClient('anthropic', { key: 'test-key' });
  await expect(collect(client)).rejects.toMatchObject({
    name: 'ProviderError',
    kind: 'network',
    provider: 'anthropic',
    message: "Anthropic sent a stream event that isn't valid JSON.",
    cause: expect.any(SyntaxError),
  });
});

it('reports a body reader TypeError mid-stream as a dropped stream and keeps its cause', async () => {
  const cause = new TypeError('Body reader lost the connection');
  const [first] = turnFrames('end_turn');
  let reads = 0;
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(
        new ReadableStream({
          pull(controller) {
            if (reads++ === 0) controller.enqueue(new TextEncoder().encode(first));
            else controller.error(cause);
          },
        }),
        { headers: { 'content-type': 'text/event-stream' } },
      ),
  );
  const client = await createModelClient('anthropic', { key: 'test-key' });
  let failure: unknown;
  try {
    await collect(client);
  } catch (error) {
    failure = error;
  }
  expect(failure).toBeInstanceOf(ProviderError);
  expect(failure).toEqual(
    Object.assign(
      new ProviderError('network', 'anthropic', 'The provider response stream dropped.'),
      { cause },
    ),
  );
});

it.each([
  new Error('Broken input getter'),
  new TypeError('Broken input getter'),
  new SyntaxError('Broken input getter'),
])('rethrows an application $name unchanged', async (cause) => {
  vi.stubGlobal('fetch', async () => sseResponse(turnFrames('end_turn')));
  const client = await createModelClient('anthropic', { key: 'test-key' });
  const turn = (async () => {
    const events: TurnEvent[] = [];
    for await (const event of client.streamTurn(
      {
        ...request,
        get tools(): TurnRequest['tools'] {
          throw cause;
        },
      },
      new AbortController().signal,
    ))
      events.push(event);
    return events;
  })();
  await expect(turn).rejects.toBe(cause);
});

it('does not expose an HTTP error body when its provider message is missing', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json(
      { private_body: 'must not be echoed', error: { type: 'invalid_request_error' } },
      { status: 400 },
    ),
  );
  const client = await createModelClient('anthropic', { key: 'test-key' });
  await expect(collect(client)).rejects.toMatchObject({
    name: 'ProviderError',
    kind: 'badRequest',
    provider: 'anthropic',
    status: 400,
    message: 'Anthropic returned HTTP 400 without an error message.',
    cause: expect.any(Anthropic.APIError),
  });
});

it('drops empty text blocks while retaining nonempty text and nontext blocks', async () => {
  const kept = [
    { type: 'thinking', thinking: '', signature: 'signed' },
    { type: 'text', text: ' Revenue ' },
  ];
  vi.stubGlobal('fetch', async () =>
    sseResponse(
      turnFrames('end_turn', [
        { type: 'text', text: '' },
        kept[0],
        { type: 'text', text: ' \n\t' },
        kept[1],
      ]),
    ),
  );
  const client = await createModelClient('anthropic', { key: 'test-key' });
  expect(await collect(client)).toEqual([
    { type: 'usage', inputTokens: 10, outputTokens: 5 },
    {
      type: 'done',
      stop: 'end',
      native: { provider: 'anthropic', message: { role: 'assistant', content: kept } },
    },
  ]);
});

it.each([
  { content: [] },
  {
    content: [
      { type: 'text', text: '' },
      { type: 'text', text: ' \n\t' },
    ],
  },
])('keeps a no-reply placeholder when native content $content is empty', async ({ content }) => {
  vi.stubGlobal('fetch', async () => sseResponse(turnFrames('end_turn', content)));
  const client = await createModelClient('anthropic', { key: 'test-key' });
  expect(await collect(client)).toEqual([
    { type: 'usage', inputTokens: 10, outputTokens: 5 },
    {
      type: 'done',
      stop: 'end',
      native: {
        provider: 'anthropic',
        message: { role: 'assistant', content: [{ type: 'text', text: '(no reply)' }] },
      },
    },
  ]);
});

it('replaces the native thinking signature with a signature delta', async () => {
  const frames = turnFrames('end_turn', [
    { type: 'thinking', thinking: 'Check.', signature: 'old' },
  ]);
  frames.splice(
    2,
    0,
    frame('content_block_delta', {
      index: 0,
      delta: { type: 'signature_delta', signature: 'new' },
    }),
  );
  vi.stubGlobal('fetch', async () => sseResponse(frames));
  const client = await createModelClient('anthropic', { key: 'test-key' });
  expect(await collect(client)).toEqual([
    { type: 'usage', inputTokens: 10, outputTokens: 5 },
    {
      type: 'done',
      stop: 'end',
      native: {
        provider: 'anthropic',
        message: {
          role: 'assistant',
          content: [{ type: 'thinking', thinking: 'Check.', signature: 'new' }],
        },
      },
    },
  ]);
});

it('checks the key with Anthropic headers and no authorization header', async () => {
  const requests: { url: string; method: string; headers: Record<string, string> }[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const outgoing = new Request(input, init);
    requests.push({
      url: outgoing.url,
      method: outgoing.method,
      headers: Object.fromEntries(
        [...outgoing.headers].filter(
          ([name]) =>
            name === 'authorization' || name.startsWith('anthropic-') || name === 'x-api-key',
        ),
      ),
    });
    return Response.json({ data: [], has_more: false });
  });
  const client = await createModelClient('anthropic', { key: 'test-key' });
  await expect(client.checkKey(new AbortController().signal)).resolves.toBeUndefined();
  expect(requests).toEqual([
    {
      url: 'https://api.anthropic.com/v1/models',
      method: 'GET',
      headers: {
        'x-api-key': 'test-key',
        'anthropic-version': '2026-10-21',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
    },
  ]);
});
