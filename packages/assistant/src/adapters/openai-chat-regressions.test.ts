/** Exercises stream completion and error boundaries through the provider factory. */

import { afterEach, expect, it, vi } from 'vitest';
import { sseResponse } from '../../test/sse';
import { ProviderError, type TurnEvent, type TurnRequest } from '../model-client';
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

async function collect(frames: string[]): Promise<TurnEvent[]> {
  vi.stubGlobal('fetch', async () => sseResponse(frames));
  const client = await createModelClient('openai', { key: 'test-key' });
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(request, signal())) events.push(event);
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
    cause: expect.any(Error),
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
    cause: expect.any(Error),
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
