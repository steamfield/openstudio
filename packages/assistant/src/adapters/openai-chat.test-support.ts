/** Request, replay and collection helpers shared by the OpenAI chat adapter tests. */
import { readFileSync } from 'node:fs';
import { expect, vi } from 'vitest';
import { replayFetch, sseResponse } from '../../test/sse';
import type {
  ClientOptions,
  ModelClient,
  ProviderId,
  TurnEvent,
  TurnRequest,
} from '../model-client';
import { createModelClient } from '../providers';
import type { createOpenAIChatClient } from './openai-chat';

export const signal = () => new AbortController().signal;

export function request(): TurnRequest {
  return {
    model: 'gpt-6.1-sol',
    system: 'System instructions',
    messages: [],
    tools: [],
    maxTokens: 4096,
  };
}

export async function collect(
  client: ReturnType<typeof createOpenAIChatClient>,
  abortSignal: AbortSignal,
): Promise<TurnEvent[]> {
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(request(), abortSignal)) events.push(event);
  return events;
}

export function fixture(path: string) {
  const recording = JSON.parse(
    readFileSync(new URL(`../../test/recordings/${path}`, import.meta.url), 'utf8'),
  );
  return replayFetch(recording);
}

export function expectTurn(events: TurnEvent[]) {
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

export const streamRequest: TurnRequest = {
  model: 'test-model',
  system: 'System',
  messages: [],
  tools: [],
  maxTokens: 4096,
};

export const call = {
  index: 0,
  id: 'call-1',
  type: 'function',
  function: { name: 'text_set', arguments: '{"field":"title","value":"Sales"}' },
};

export function frame(delta: unknown, finish: string | null = null, usage?: unknown): string {
  return `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }], usage })}\n\n`;
}

export async function collectFrames(
  frames: string[],
  provider: ProviderId = 'openai',
  options: ClientOptions = { key: 'test-key' },
): Promise<TurnEvent[]> {
  vi.stubGlobal('fetch', async () => sseResponse(frames));
  const client = await createModelClient(provider, options);
  return consume(client);
}

export async function consume(
  client: ModelClient,
  turnRequest = streamRequest,
): Promise<TurnEvent[]> {
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(turnRequest, signal())) events.push(event);
  return events;
}

export const totals = { type: 'usage', inputTokens: 0, outputTokens: 0 };

export const terminal = 'data: [DONE]\n\n';

export function completedCalls(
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
