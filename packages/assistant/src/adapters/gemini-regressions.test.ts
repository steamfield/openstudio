/** Exercises Gemini replay, refusal and discovery boundaries through the public client. */

import { afterEach, expect, it, vi } from 'vitest';
import { sseResponse } from '../../test/sse';
import { ProviderError, type TurnEvent, type TurnRequest } from '../model-client';
import { createModelClient, PROVIDERS } from '../providers';
import { createGeminiClient } from './gemini';

const request: TurnRequest = {
  model: 'gemini-3.8-flash',
  system: 'Edit the chart.',
  messages: [],
  tools: [],
  maxTokens: 100,
};
const signal = () => new AbortController().signal;
const frame = (payload: unknown) => `data: ${JSON.stringify(payload)}\n\n`;

async function collect(
  client: ReturnType<typeof createGeminiClient>,
  turn = request,
): Promise<TurnEvent[]> {
  const events: TurnEvent[] = [];
  for await (const event of client.streamTurn(turn, signal())) events.push(event);
  return events;
}

afterEach(() => vi.unstubAllGlobals());

it('preserves signed thoughts and additional native fields through the lazy factory and replay', async () => {
  const native = {
    role: 'model',
    parts: [
      { thought: true, text: 'Consider the labels.', thoughtSignature: 'signed-thought' },
      { text: 'Done.', thoughtSignature: 'signed-text', partMetadata: { source: 'model' } },
    ],
    continuationToken: 'opaque-token',
  };
  const contents: unknown[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const outgoing = new Request(input, init);
    const body = await outgoing.json();
    contents.push(body.contents);
    return sseResponse([frame({ candidates: [{ content: native, finishReason: 'STOP' }] })]);
  });
  const client = await createModelClient('gemini', { key: 'test-key' });
  const expected: TurnEvent[] = [
    { type: 'text', delta: 'Done.' },
    { type: 'usage', inputTokens: 0, outputTokens: 0 },
    { type: 'done', stop: 'end', native: { provider: 'gemini', message: native } },
  ];
  const events = await collect(client);
  expect(events).toEqual(expected);
  const done = events.at(-1);
  if (done?.type !== 'done') throw new Error('Expected a completed turn');
  expect(await collect(client, { ...request, messages: [done.native] })).toEqual(expected);
  expect(contents).toEqual([[], [native]]);
  expect(events).toEqual(expected);
});

it('withholds pending calls after refusal and uses the final usage snapshot including thoughts', async () => {
  const call = { functionCall: { id: 'call-1', name: 'text_set', args: { value: 'Title' } } };
  vi.stubGlobal('fetch', async () =>
    sseResponse([
      frame({
        candidates: [{ content: { role: 'model', parts: [call, { text: 'Partial answer' }] } }],
        usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 1, thoughtsTokenCount: 2 },
      }),
      frame({
        candidates: [{ finishReason: 'SAFETY' }],
        usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 4, thoughtsTokenCount: 3 },
      }),
    ]),
  );
  expect(await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }))).toEqual([
    { type: 'text', delta: 'Partial answer' },
    { type: 'usage', inputTokens: 8, outputTokens: 7 },
    {
      type: 'done',
      stop: 'refusal',
      native: {
        provider: 'gemini',
        message: {
          role: 'model',
          parts: [call, { text: 'Partial answer' }],
        },
      },
    },
  ]);
});

it.each([
  'checkKey',
  'listModels',
] as const)('%s preserves network causes and preflight abort reasons', async (method) => {
  const cause = new TypeError('Connection lost');
  vi.stubGlobal('fetch', async () => {
    throw cause;
  });
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  const failed = client[method](signal());
  await expect(failed).rejects.toBeInstanceOf(ProviderError);
  await expect(failed).rejects.toMatchObject({
    provider: 'gemini',
    kind: 'network',
    cause,
    message: 'The Gemini request or response stream failed. Please try again.',
  });
  const controller = new AbortController();
  const reason = new Error('Stopped discovery');
  controller.abort(reason);
  await expect(client[method](controller.signal)).rejects.toBe(reason);
});

it('discovers all pages at the configured endpoint and keeps tested generation models in profile order', async () => {
  const urls: string[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const outgoing = new Request(input, init);
    urls.push(outgoing.url);
    const pageToken = new URL(outgoing.url).searchParams.get('pageToken');
    return Response.json(
      pageToken
        ? {
            models: [
              {
                name: 'models/gemini-3.8-flash',
                displayName: 'Flash',
                supportedGenerationMethods: ['generateContent'],
              },
              { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['embedContent'] },
            ],
          }
        : {
            models: [
              {
                name: 'models/gemini-4-neon',
                displayName: 'Neon',
                supportedGenerationMethods: ['generateContent'],
              },
              { name: 'models/untested', supportedGenerationMethods: ['generateContent'] },
            ],
            nextPageToken: 'next',
          },
    );
  });
  const client = createGeminiClient(PROVIDERS.gemini, {
    key: 'test-key',
    baseUrl: 'https://gemini.example',
  });
  expect(await client.listModels(signal())).toEqual([
    { id: 'gemini-3.8-flash', label: 'Flash', tested: true },
    { id: 'gemini-4-neon', label: 'Neon', tested: true },
  ]);
  expect(urls).toEqual([
    'https://gemini.example/v1beta/models',
    'https://gemini.example/v1beta/models?pageToken=next',
  ]);
});
