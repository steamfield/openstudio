/** Request, replay and collection helpers shared by the OpenAI chat adapter tests. */
import { readFileSync } from 'node:fs';
import { network } from '@openstudio/test-network/node';
import {
  logOpenAi,
  OPENAI_BASE,
  OPENROUTER_BASE,
  openAiRoute,
} from '@openstudio/test-network/openai';
import type { RequestLog } from '@openstudio/test-network/request-log';
import type { HttpResponseResolver } from 'msw';
import { type Recording, type ReplayOptions, replayRecording, sseResponse } from '../../test/sse';
import type {
  ClientOptions,
  ModelClient,
  ProviderId,
  TurnEvent,
  TurnRequest,
} from '../model-client';
import { createModelClient, PROVIDERS } from '../providers';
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

function loadRecording(path: string): Recording {
  return JSON.parse(
    readFileSync(new URL(`../../test/recordings/${path}`, import.meta.url), 'utf8'),
  );
}

/** Where a recording or answer is served: OpenAI's base unless the test is about another host. */
export interface HostOptions {
  base?: string;
}

/**
 * Answers every request under `base` with the exchanges of a recording under `test/recordings/`,
 * in order, for the rest of the test. `base` is OpenRouter's for a recording under `openrouter/`
 * and OpenAI's otherwise.
 * @returns The log of what the adapter sent there.
 */
export function fixture(path: string, options: ReplayOptions & HostOptions = {}): RequestLog {
  const base = options.base ?? (path.startsWith('openrouter/') ? OPENROUTER_BASE : OPENAI_BASE);
  return replayExchanges(loadRecording(path), { ...options, base });
}

/** As `fixture`, for a recording built in the test instead of read from `test/recordings/`. */
export function replayExchanges(
  recording: Recording,
  options: ReplayOptions & Required<HostOptions>,
): RequestLog {
  const { base, ...replay } = options;
  network.use(replayRecording(`${base}/*`, recording, replay));
  return logOpenAi(network, [base]);
}

/**
 * Answers every request under `base` with `resolver` for the rest of the test.
 * @returns The log of what the adapter sent there.
 */
export function answerOpenAi(
  resolver: HttpResponseResolver,
  base: string = OPENAI_BASE,
): RequestLog {
  network.use(openAiRoute('/*', resolver, base));
  return logOpenAi(network, [base]);
}

/**
 * Answers every request under `base` with `frames` as a stream, each its own chunk.
 * @returns The log of what the adapter sent there.
 */
export function answerFrames(frames: readonly string[], base: string = OPENAI_BASE): RequestLog {
  return answerOpenAi(({ request }) => sseResponse(frames, 200, request.signal), base);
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
  answerFrames(frames, options.baseUrl ?? PROVIDERS[provider].baseUrl);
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
