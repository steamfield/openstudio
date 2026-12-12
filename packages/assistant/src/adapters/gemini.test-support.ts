/** Request, replay and collection helpers shared by the Gemini adapter tests. */
import { readFileSync } from 'node:fs';
import { GEMINI_ORIGIN, geminiRoute, logGemini } from '@openstudio/test-network/gemini';
import { network } from '@openstudio/test-network/node';
import type { RequestLog } from '@openstudio/test-network/request-log';
import type { HttpResponseResolver } from 'msw';
import { type Recording, type ReplayOptions, replayRecording, sseResponse } from '../../test/sse';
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
