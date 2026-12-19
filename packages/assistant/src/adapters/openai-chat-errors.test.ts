/** OpenAI chat adapter mapping HTTP, stream and transport failures to `ProviderError`s. */

import { OPENROUTER_BASE } from '@openstudio/test-network/openai';
import { expect, it, onTestFinished, vi } from 'vitest';
import type { Recording } from '../../test/sse';
import { ProviderError, type TurnEvent } from '../model-client';
import { createModelClient, PROVIDERS } from '../providers';
import { droppedStream } from './adapter.test-support';
import { describeAdapterErrors } from './adapter-errors.test-support';
import { createOpenAIChatClient } from './openai-chat';
import {
  answerFrames,
  answerOpenAi,
  collect,
  collectFrames,
  consume,
  fixture,
  frame,
  replayExchanges,
  request,
  signal,
  streamRequest,
  totals,
} from './openai-chat.test-support';

const moderationError = {
  code: 403,
  message: 'Input was flagged.',
  metadata: {
    reasons: ['Content policy'],
    flagged_input: 'Flagged test input',
    provider_name: 'Test provider',
    model_slug: 'test-model',
  },
};

const moderationRecording: Recording = {
  provider: 'openrouter',
  transport: 'sdk',
  model: 'test-model',
  date: '2026-12-01',
  origin: 'http://localhost',
  source: 'documented',
  docs: 'https://openrouter.ai/docs/api/reference/errors-and-debugging#moderation-errors',
  exchanges: [
    {
      url: 'https://openrouter.ai/api/v1/chat/completions',
      status: 403,
      request: {},
      headers: {},
      events: [{ frame: JSON.stringify({ error: moderationError }) }],
    },
  ],
};

describeAdapterErrors({
  provider: 'openai',
  client: () => createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' }),
  fixture,
  answer: answerOpenAi,
  collect,
  request,
  abortRecording: 'openai/length.json',
  contextMessage: 'The input exceeds the model context length.',
});

it.each([401, 403])(
  'OpenRouter key check uses its key endpoint and maps HTTP %i to auth',
  async (status) => {
    const replay = fixture(`openrouter/acceptance-http-${status}.json`);
    const client = createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' });
    const check = client.checkKey(signal());
    await expect(check).rejects.toBeInstanceOf(ProviderError);
    await expect(check).rejects.toMatchObject({
      kind: 'auth',
      provider: 'openrouter',
      message: 'Provider refused this request',
      status,
    });
    expect(
      (await replay.sent()).map(({ url, method, headers, body }) => ({
        url,
        method,
        authorization: headers.authorization,
        body,
      })),
    ).toEqual([
      {
        url: 'https://openrouter.ai/api/v1/key',
        method: 'GET',
        authorization: 'Bearer test-key',
        body: undefined,
      },
    ]);
  },
);

it('maps the live OpenRouter 402 credit error', async () => {
  fixture('openrouter/error-402.json');
  const turn = collect(createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' }), signal());
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'credit',
    provider: 'openrouter',
    status: 402,
    message:
      'Your account or API key has insufficient credits. Add more credits and retry the request.',
  });
});

it.each([502, 503])(
  'maps OpenRouter HTTP %i no available providers to overloaded',
  async (status) => {
    fixture(`openrouter/acceptance-http-${status}.json`);
    const turn = collect(
      createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' }),
      signal(),
    );
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({
      kind: 'overloaded',
      provider: 'openrouter',
      status,
      message: 'No available providers',
    });
  },
);

it('maps an OpenRouter 200 stream error chunk to overloaded', async () => {
  fixture('openrouter/acceptance-stream-error.json');
  const turn = collect(createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' }), signal());
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'overloaded',
    provider: 'openrouter',
    message: 'Provider disconnected unexpectedly',
  });
});

it.each([
  ['invalid_api_key', 'auth'],
  ['rate_limit_exceeded', 'rateLimit'],
])('classifies a streamed %s discriminator without an HTTP error status', async (code, kind) => {
  const turn = collectFrames([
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

it('retains the original transport cause through the SDK network error', async () => {
  // Allowed exception to faking the network with MSW: this proves the adapter passes on the very
  // TypeError the transport threw, and MSW's `HttpResponse.error()` builds its own error instead.
  const cause = new TypeError('Connection lost');
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    throw cause;
  });
  onTestFinished(() => fetch.mockRestore());
  const client = await createModelClient('openai', { key: 'test-key' });
  const turn = (async () => {
    const events: TurnEvent[] = [];
    for await (const event of client.streamTurn(streamRequest, signal())) events.push(event);
    return events;
  })();
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'network',
    provider: 'openai',
    cause: { cause },
  });
});

it('turns a documented OpenRouter moderation 403 before output into a refusal', async () => {
  replayExchanges(moderationRecording, { base: OPENROUTER_BASE });
  const client = await createModelClient('openrouter', { key: 'test-key' });
  await expect(consume(client)).resolves.toEqual([
    totals,
    {
      type: 'done',
      stop: 'refusal',
      native: {
        provider: 'openrouter',
        message: { role: 'assistant', content: null, refusal: 'Input was flagged.' },
      },
    },
  ]);
});

it('reports moderation after partial output as badRequest', async () => {
  const events: TurnEvent[] = [];
  answerFrames(
    [frame({ content: 'Partial' }), `data: ${JSON.stringify({ error: moderationError })}\n\n`],
    OPENROUTER_BASE,
  );
  const client = await createModelClient('openrouter', { key: 'test-key' });
  const turn = (async () => {
    for await (const event of client.streamTurn(streamRequest, signal())) events.push(event);
  })();
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'badRequest',
    provider: 'openrouter',
    message: 'Input was flagged.',
  });
  expect(events).toEqual([{ type: 'text', delta: 'Partial' }]);
});

it.each([
  [
    403,
    { error: { code: 'unsupported_country_region_territory', message: 'Unsupported region' } },
    'badRequest',
    'Unsupported region',
  ],
  [408, { error: { message: 'Timed out' } }, 'overloaded', 'Timed out'],
  [504, {}, 'overloaded', 'The endpoint answered HTTP 504.'],
  [
    404,
    '<html>Proxy error with private diagnostics</html>',
    'badRequest',
    'The endpoint answered HTTP 404.',
  ],
  [400, { error: 'model not found' }, 'badRequest', 'model not found'],
  [422, { detail: 'model is required' }, 'badRequest', 'model is required'],
  [
    400,
    { error: { code: 'validation' }, detail: 'Custom validation failed' },
    'badRequest',
    'Custom validation failed',
  ],
  [
    400,
    { error: { message: 'Provider refusal' }, detail: 'Other detail' },
    'badRequest',
    'Provider refusal',
  ],
])('maps HTTP %i with body %j to a safe provider error', async (status, body, kind, message) => {
  answerOpenAi(
    () =>
      new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
        headers: { 'content-type': typeof body === 'string' ? 'text/html' : 'application/json' },
      }),
  );
  const client = await createModelClient('openai', { key: 'test-key' });
  const turn = consume(client);
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind,
    provider: 'openai',
    status,
    message,
    cause: expect.any(Error),
  });
});

it('propagates an internal TypeError while reading a native message unchanged', async () => {
  const cause = new TypeError('Native message getter failed');
  const client = await createModelClient('openai', { key: 'test-key' });
  await expect(
    consume(client, {
      ...streamRequest,
      messages: [
        {
          provider: 'openai',
          get message() {
            throw cause;
          },
        },
      ],
    }),
  ).rejects.toBe(cause);
});

it('reports malformed SSE with a fixed message rather than its payload', async () => {
  const turn = collectFrames(['data: <private diagnostic payload>\n\n']);
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'network',
    provider: 'openai',
    message: 'The provider sent malformed stream JSON.',
    cause: expect.any(SyntaxError),
  });
});

it('maps a mid-body TypeError to network while preserving the transport cause', async () => {
  const cause = new TypeError('Body reader lost the connection');
  // Allowed exception to faking the network with MSW: the adapter tells a dropped stream from a
  // failed request by the TypeError the response body reader throws, as a browser's fetch does.
  // MSW's Node interception turns a body that errors into a socket failure and cannot produce it.
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => droppedStream(frame({ content: 'Partial.' }), cause));
  onTestFinished(() => fetch.mockRestore());
  const client = await createModelClient('openai', { key: 'test-key' });
  const events: TurnEvent[] = [];
  let failure: unknown;
  try {
    for await (const event of client.streamTurn(streamRequest, signal())) events.push(event);
  } catch (error) {
    failure = error;
  }
  expect(events).toEqual([{ type: 'text', delta: 'Partial.' }]);
  expect(failure).toBeInstanceOf(ProviderError);
  expect(failure).toEqual(
    Object.assign(new ProviderError('network', 'openai', 'The provider response stream dropped.'), {
      cause,
    }),
  );
});
