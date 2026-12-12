/** Request, replay and collection helpers shared by the Gemini adapter tests. */
import { GEMINI_ORIGIN, geminiRoute, logGemini } from '@openstudio/test-network/gemini';
import { network } from '@openstudio/test-network/node';
import type { RequestLog } from '@openstudio/test-network/request-log';
import type { HttpResponseResolver } from 'msw';
import { type ReplayOptions, replayRecording, sseResponse } from '../../test/sse';
import type { TurnEvent, TurnRequest } from '../model-client';
import { collectTurn, loadRecording, signal } from './adapter.test-support';
import type { createGeminiClient } from './gemini';

export { signal } from './adapter.test-support';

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
  return collectTurn(client, request(), abortSignal);
}

export { recordedStreamText } from './adapter.test-support';

/**
 * Answers every Gemini request with the exchanges of a recording under `test/recordings/`, in
 * order, for the rest of the test.
 * @returns The log of what the adapter sent to Gemini.
 */
export function fixture(path: string, options?: ReplayOptions): RequestLog {
  network.use(replayRecording(`${GEMINI_ORIGIN}/*`, loadRecording(path), options));
  return logGemini(network);
}

/**
 * Answers every request to Gemini's API with `resolver` for the rest of the test.
 * @returns The log of what the adapter sent to Gemini.
 */
export function answerGemini(resolver: HttpResponseResolver): RequestLog {
  network.use(geminiRoute('/*', resolver));
  return logGemini(network);
}

/**
 * Answers every request to Gemini's API with `frames` as a stream, each its own chunk.
 * @returns The log of what the adapter sent to Gemini.
 */
export function answerFrames(frames: readonly string[], status = 200): RequestLog {
  return answerGemini(({ request }) => sseResponse(frames, status, request.signal));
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
