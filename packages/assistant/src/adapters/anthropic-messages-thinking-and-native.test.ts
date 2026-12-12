/** Anthropic messages adapter keeping signed and redacted thinking and native messages across turns. */

import { assistantTools } from '@openstudio/core/assistant/tools';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sseResponse } from '../../test/sse';
import type { NativeMessage, TurnEvent } from '../model-client';
import { createModelClient, PROVIDERS } from '../providers';
import { lowerTools } from '../schema-lowering';
import { expectTurn } from './adapter.test-support';
import { createAnthropicClient } from './anthropic-messages';
import {
  collect,
  collectFrames,
  fixture,
  frame,
  request,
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
  expect(await collectFrames(client)).toEqual(expected);
  const nextEvents: TurnEvent[] = [];
  for await (const event of client.streamTurn(
    { ...streamRequest, messages: [native] },
    new AbortController().signal,
  ))
    nextEvents.push(event);
  expect(nextEvents).toEqual(expected);
  expect(messages).toEqual([
    {
      model: streamRequest.model,
      system: streamRequest.system,
      max_tokens: streamRequest.maxTokens,
      messages: [],
      tools: [],
      stream: true,
    },
    {
      model: streamRequest.model,
      system: streamRequest.system,
      max_tokens: streamRequest.maxTokens,
      messages: [native.message],
      tools: [],
      stream: true,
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
  expect(await collectFrames(client)).toEqual([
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
