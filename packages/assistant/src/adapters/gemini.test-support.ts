/** Request, replay and collection helpers shared by the Gemini adapter tests. */
import { readFileSync } from 'node:fs';
import { replayFetch } from '../../test/sse';
import type { TurnEvent, TurnRequest } from '../model-client';
import type { createGeminiClient } from './gemini';

export const signal = () => new AbortController().signal;

export function request(): TurnRequest {
  return {
    model: 'gemini-3.8-flash',
    system: 'System instructions',
    messages: [],
    tools: [],
    maxTokens: 4096,
  };
}

export async function collect(
  client: ReturnType<typeof createGeminiClient>,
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

export const streamRequest: TurnRequest = {
  model: 'gemini-3.8-flash',
  system: 'Edit the chart.',
  messages: [],
  tools: [],
  maxTokens: 100,
};

export const frame = (payload: unknown) => `data: ${JSON.stringify(payload)}\n\n`;

export async function collectFrames(
  client: ReturnType<typeof createGeminiClient>,
  turn = streamRequest,
): Promise<TurnEvent[]> {
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(turn, signal())) events.push(event);
  return events;
}
