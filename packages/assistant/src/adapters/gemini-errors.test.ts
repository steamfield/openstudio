/** Gemini adapter mapping HTTP, stream and transport failures to `ProviderError`s. */
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { ProviderError, type TurnEvent } from '../model-client';
import { PROVIDERS } from '../providers';
import { createGeminiClient } from './gemini';
import {
  answerFrames,
  answerGemini,
  collect,
  collectFrames,
  fixture,
  frame,
  request,
  signal,
  streamRequest,
} from './gemini.test-support';

describe('gemini adapter', () => {
  it.each<[number, 'auth' | 'credit' | 'rateLimit' | 'contextLength' | 'overloaded']>([
    [401, 'auth'],
    [402, 'credit'],
    [429, 'rateLimit'],
    [413, 'contextLength'],
    [500, 'overloaded'],
    [529, 'overloaded'],
  ])('maps HTTP %i to %s with the provider message', async (status, kind) => {
    fixture(`gemini/acceptance-http-${status}.json`);
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    const turn = collect(client, signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({
      kind,
      provider: 'gemini',
      message: 'Provider refused this request',
      status,
    });
  });

  it('rethrows the abort reason before streaming', async () => {
    const sent = answerGemini(() => HttpResponse.error());
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    const controller = new AbortController();
    const reason = new DOMException('Stopped', 'AbortError');
    controller.abort(reason);
    await expect(collect(client, controller.signal)).rejects.toBe(reason);
    expect(await sent.sent()).toEqual([]);
  });

  it('reports a fetch TypeError as a network error', async () => {
    answerGemini(() => HttpResponse.error());
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    const turn = collect(client, signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({
      kind: 'network',
      provider: 'gemini',
      message: expect.stringMatching(/\S/),
    });
  });
});

describe('gemini network and credential boundaries', () => {
  it('maps an unparseable SSE data payload to a network ProviderError', async () => {
    fixture('gemini/acceptance-invalid-payload.json');
    const turn = collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({
      kind: 'network',
      provider: 'gemini',
      message: expect.stringMatching(/\S/),
    });
  });

  it.each<['context' | 'bad', 'contextLength' | 'badRequest', string]>([
    ['context', 'contextLength', 'The input is too long for the model.'],
    ['bad', 'badRequest', 'The request is invalid.'],
  ])('maps 400 %s to %s', async (name, kind, message) => {
    fixture(`gemini/acceptance-400-${name}.json`);
    const turn = collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({ kind, provider: 'gemini', status: 400, message });
  });

  it('classifies a stream without its terminal event as network', async () => {
    fixture('gemini/acceptance-truncated.json');
    const turn = collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({ kind: 'network', provider: 'gemini' });
  });

  it('rethrows an abort between stream events', async () => {
    fixture('gemini/text.json');
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    const controller = new AbortController();
    const reason = new DOMException('Stopped', 'AbortError');
    const turn = (async () => {
      for await (const event of client.streamTurn(request(), controller.signal)) {
        if (event.type === 'text') controller.abort(reason);
      }
    })();
    await expect(turn).rejects.toBe(reason);
  });

  it.each([401, 403])('checkKey maps HTTP %i to auth', async (status) => {
    fixture(`gemini/acceptance-key-${status}.json`);
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    const check = client.checkKey(signal());
    await expect(check).rejects.toBeInstanceOf(ProviderError);
    await expect(check).rejects.toMatchObject({
      kind: 'auth',
      provider: 'gemini',
      message: 'Provider refused this request',
      status,
    });
  });
});

it('maps Gemini 503 UNAVAILABLE to overloaded', async () => {
  fixture('gemini/acceptance-http-503.json');
  const turn = collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal());
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'overloaded',
    provider: 'gemini',
    status: 503,
    message: 'Provider refused this request',
  });
});

it.each(['stream', 'key'])('maps Gemini API_KEY_INVALID from %s to auth', async (entry) => {
  fixture(
    entry === 'key'
      ? 'gemini/acceptance-invalid-key-check.json'
      : 'gemini/acceptance-invalid-key.json',
  );
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  const result = entry === 'stream' ? collect(client, signal()) : client.checkKey(signal());
  await expect(result).rejects.toBeInstanceOf(ProviderError);
  await expect(result).rejects.toMatchObject({
    kind: 'auth',
    provider: 'gemini',
    status: 400,
    message: 'API key not valid.',
  });
});

it.each([
  ['text/html', '<html>Bad gateway</html>'],
  ['application/json', JSON.stringify({ error: { message: 'x'.repeat(301) } })],
  ['application/json', JSON.stringify({ error: { status: 'UNAVAILABLE' } })],
])('uses a status-specific fallback for unsafe or missing HTTP error messages: %s %s', async (contentType, body) => {
  answerGemini(() => new Response(body, { status: 502, headers: { 'content-type': contentType } }));
  await expect(
    collectFrames(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' })),
  ).rejects.toMatchObject({
    kind: 'overloaded',
    provider: 'gemini',
    status: 502,
    message: 'Gemini returned HTTP 502.',
  });
});

it('keeps emitted text before a mid-stream provider error and preserves the provider message', async () => {
  answerFrames([
    frame({ candidates: [{ content: { role: 'model', parts: [{ text: 'Partial answer' }] } }] }),
    frame({
      error: { code: 503, status: 'UNAVAILABLE', message: 'Model temporarily unavailable.' },
    }),
  ]);
  const events: TurnEvent[] = [];
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  const turn = (async () => {
    for await (const event of client.streamTurn(streamRequest, signal())) events.push(event);
  })();
  await expect(turn).rejects.toMatchObject({
    kind: 'overloaded',
    provider: 'gemini',
    status: 503,
    message: 'Model temporarily unavailable.',
  });
  expect(events).toEqual([{ type: 'text', delta: 'Partial answer' }]);
});

it.each([
  [
    'The input token count (1234) exceeds the maximum number of tokens allowed (1000).',
    'contextLength',
  ],
  ['The input is too large.', 'contextLength'],
  ['The input limit configuration is invalid.', 'badRequest'],
  ['The token limit configuration is invalid.', 'badRequest'],
])('classifies the 400 message "%s" as %s', async (message, kind) => {
  answerGemini(() =>
    HttpResponse.json({ error: { status: 'INVALID_ARGUMENT', message } }, { status: 400 }),
  );
  await expect(
    collectFrames(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' })),
  ).rejects.toMatchObject({
    kind,
    provider: 'gemini',
    status: 400,
    message,
  });
});

it('keeps text before an invalid JSON frame in the same network chunk', async () => {
  answerFrames([
    frame({ candidates: [{ content: { role: 'model', parts: [{ text: 'Partial answer' }] } }] }) +
      'data: {invalid JSON}\n\n',
  ]);
  const events: TurnEvent[] = [];
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  const turn = (async () => {
    for await (const event of client.streamTurn(streamRequest, signal())) events.push(event);
  })();
  await expect(turn).rejects.toMatchObject({ kind: 'network', provider: 'gemini' });
  expect(events).toEqual([{ type: 'text', delta: 'Partial answer' }]);
});

it.each([
  [429, 'RESOURCE_EXHAUSTED', 'rateLimit'],
  [503, 'UNAVAILABLE', 'overloaded'],
])('preserves text and maps a bare HTTP-200 stream error %s (%s) to %s', async (code, status, kind) => {
  answerFrames([
    frame({ candidates: [{ content: { role: 'model', parts: [{ text: 'Partial answer' }] } }] }),
    JSON.stringify({ error: { code, status, message: 'Stream refused.' } }),
  ]);
  const events: TurnEvent[] = [];
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  const turn = (async () => {
    for await (const event of client.streamTurn(streamRequest, signal())) events.push(event);
  })();
  await expect(turn).rejects.toMatchObject({
    kind,
    provider: 'gemini',
    status: code,
    message: 'Stream refused.',
  });
  expect(events).toEqual([{ type: 'text', delta: 'Partial answer' }]);
});
