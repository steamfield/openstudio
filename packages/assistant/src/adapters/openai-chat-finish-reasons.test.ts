/** OpenAI chat adapter mapping finish reasons, refusals and usage totals onto turn events. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProviderError, type TurnEvent } from '../model-client';
import { PROVIDERS } from '../providers';
import { expectTurn } from './adapter.test-support';
import { createOpenAIChatClient } from './openai-chat';
import {
  call,
  collect,
  collectFrames,
  completedCalls,
  fixture,
  frame,
  request,
  signal,
  terminal,
  totals,
} from './openai-chat.test-support';

afterEach(() => vi.unstubAllGlobals());

describe('OpenAI-compatible streamed messages', () => {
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
});

it('withholds pending calls from a refused turn while retaining its whole native message', async () => {
  const { index: _index, ...nativeCall } = call;
  await expect(
    collectFrames([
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
  const turn = collectFrames([frame({ role: 'assistant', refusal: 'Cannot continue.' })]);
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'network',
    provider: 'openai',
    message: 'The provider stream ended without a recognized finish_reason.',
  });
});

it('reports only the last usage totals when a provider repeats its finish chunk', async () => {
  await expect(
    collectFrames([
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

it.each(['stop', 'eos'])('finishes %s with toolCalls when calls were assembled', async (finish) => {
  const { index: _index, ...nativeCall } = call;
  await expect(collectFrames([frame({ tool_calls: [call] }, finish), terminal])).resolves.toEqual(
    completedCalls(
      [nativeCall],
      [{ id: 'call-1', name: 'text_set', input: { field: 'title', value: 'Sales' } }],
    ),
  );
});

it('accepts an unknown present finish reason without calls as end', async () => {
  await expect(collectFrames([frame({ content: 'Done' }, 'eos'), terminal])).resolves.toEqual([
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
  await expect(collectFrames([frame({ tool_calls: [call] }, 'length'), terminal])).resolves.toEqual(
    completedCalls([nativeCall], [], 'maxTokens'),
  );
});

it('classifies the OpenRouter error finish without an error object as overloaded', async () => {
  const turn = collectFrames([frame({}, 'error'), terminal], 'openrouter');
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
    collectFrames([
      frame(
        { tool_calls: [{ ...nativeCall, function: { name: 'first', arguments: argumentsText } }] },
        'tool_calls',
      ),
      terminal,
    ]),
  ).resolves.toEqual(completedCalls([nativeCall], [{ id: 'one', name: 'first', input: {} }]));
});
