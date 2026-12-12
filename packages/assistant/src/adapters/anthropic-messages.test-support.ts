/** Request, replay and collection helpers shared by the Anthropic messages adapter tests. */
import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { replayFetch } from '../../test/sse';
import type { ModelClient, TurnEvent, TurnRequest } from '../model-client';
import type { createAnthropicClient } from './anthropic-messages';

export const signal = () => new AbortController().signal;

export function request(): TurnRequest {
  return {
    model: 'claude-sonnet-5-5',
    system: 'System instructions',
    messages: [],
    tools: [],
    maxTokens: 4096,
  };
}

export async function collect(
  client: ReturnType<typeof createAnthropicClient>,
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
  model: 'claude-sonnet-5-5',
  system: 'Instructions',
  messages: [],
  tools: [],
  maxTokens: 4096,
};

export const call = {
  type: 'tool_use',
  id: 'call-1',
  name: 'text_set',
  input: { field: 'title', value: 'Revenue' },
};

export function frame(type: string, fields: Record<string, unknown> = {}): string {
  return `event: ${type}\ndata: ${JSON.stringify({ type, ...fields })}\n\n`;
}

export function turnFrames(stop: string, content: readonly unknown[] = [call]): string[] {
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

export async function collectFrames(
  client: ModelClient,
  signal = new AbortController().signal,
): Promise<TurnEvent[]> {
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(streamRequest, signal)) events.push(event);
  return events;
}
