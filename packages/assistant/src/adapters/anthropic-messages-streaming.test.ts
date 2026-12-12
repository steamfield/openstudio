/** Anthropic messages adapter turning streamed events into text, tool calls, usage and stop reasons. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { sseResponse } from '../../test/sse';
import type { TurnEvent, TurnRequest } from '../model-client';
import { createModelClient, PROVIDERS } from '../providers';
import { expectTurn } from './adapter.test-support';
import { createAnthropicClient } from './anthropic-messages';
import {
  call,
  collect,
  collectFrames,
  fixture,
  frame,
  signal,
  streamRequest,
  turnFrames,
} from './anthropic-messages.test-support';

afterEach(() => vi.unstubAllGlobals());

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
});

it('stops before emitting another buffered event when a tool call aborts the turn', async () => {
  vi.stubGlobal('fetch', async () =>
    sseResponse(turnFrames('tool_use', [call, { ...call, id: 'call-2' }])),
  );
  const client = await createModelClient('anthropic', { key: 'test-key' });
  const controller = new AbortController();
  const reason = new DOMException('Stopped', 'AbortError');
  const events: TurnEvent[] = [];
  const turn = (async () => {
    for await (const event of client.streamTurn(streamRequest, controller.signal)) {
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
  expect(await collectFrames(client)).toEqual([
    { type: 'usage', inputTokens: 10, outputTokens: 5 },
    {
      type: 'done',
      stop: 'refusal',
      native: { provider: 'anthropic', message: { role: 'assistant', content: [call] } },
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
  expect(await collectFrames(client)).toEqual([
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
  expect(await collectFrames(client)).toEqual([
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
  expect(await collectFrames(client)).toEqual(expected);
});

it.each([
  'new_reason',
  '__proto__',
])('refuses the unknown stop reason %s as a network failure', async (stop) => {
  vi.stubGlobal('fetch', async () => sseResponse(turnFrames(stop)));
  const client = await createModelClient('anthropic', { key: 'test-key' });
  await expect(collectFrames(client)).rejects.toMatchObject({
    name: 'ProviderError',
    provider: 'anthropic',
    kind: 'network',
    message: 'Anthropic sent an unknown stop reason.',
  });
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
        ...streamRequest,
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
  expect(await collectFrames(client)).toEqual([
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
  expect(await collectFrames(client)).toEqual([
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
