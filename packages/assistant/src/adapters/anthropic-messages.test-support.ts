/** Request, replay and collection helpers shared by the Anthropic messages adapter tests. */
import { readFileSync } from 'node:fs';
import { ANTHROPIC_ORIGIN, anthropicRoute, logAnthropic } from '@openstudio/test-network/anthropic';
import { network } from '@openstudio/test-network/node';
import type { RequestLog } from '@openstudio/test-network/request-log';
import type { HttpResponseResolver } from 'msw';
import { type Recording, type ReplayOptions, replayRecording } from '../../test/sse';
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

function loadRecording(path: string): Recording {
  return JSON.parse(
    readFileSync(new URL(`../../test/recordings/${path}`, import.meta.url), 'utf8'),
  );
}

/** The stream text of the first exchange of a recording, with its frame boundaries removed. */
export function recordedStreamText(path: string): string {
  return loadRecording(path)
    .exchanges[0].events.map((event) => event.frame)
    .join('');
}

/**
 * Answers every Anthropic request with the exchanges of a recording under `test/recordings/`, in
 * order, for the rest of the test.
 * @returns The log of what the adapter sent to Anthropic.
 */
export function fixture(path: string, options?: ReplayOptions): RequestLog {
  const recording = loadRecording(path);
  network.use(replayRecording(`${ANTHROPIC_ORIGIN}/*`, recording, options));
  return logAnthropic(network);
}

/**
 * Answers every request to one Anthropic path (the messages endpoint unless `path` says otherwise)
 * with `resolver` for the rest of the test.
 * @returns The log of what the adapter sent to Anthropic.
 */
export function answerAnthropic(resolver: HttpResponseResolver, path = '/v1/messages'): RequestLog {
  network.use(anthropicRoute(path, resolver));
  return logAnthropic(network);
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
