/** Regression coverage through the provider factory and the real SDK over streamed HTTP. */

import { afterEach, expect, it, vi } from 'vitest';
import { sseResponse } from '../../test/sse';
import type { ModelClient, NativeMessage, TurnEvent, TurnRequest } from '../model-client';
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

it('includes cache tokens and round-trips extended native blocks with split signatures and citations', async () => {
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
      delta: { type: 'signature_delta', signature: 'signed-' },
    }),
    frame('content_block_delta', {
      index: 0,
      delta: { type: 'signature_delta', signature: 'thinking' },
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
