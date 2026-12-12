/** Anthropic messages adapter mapping HTTP, stream and transport failures to `ProviderError`s. */

import Anthropic from '@anthropic-ai/sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sseResponse } from '../../test/sse';
import { ProviderError } from '../model-client';
import { createModelClient, PROVIDERS } from '../providers';
import { createAnthropicClient } from './anthropic-messages';
import {
  collect,
  collectFrames,
  fixture,
  frame,
  request,
  signal,
  turnFrames,
} from './anthropic-messages.test-support';

afterEach(() => vi.unstubAllGlobals());

describe('anthropic adapter', () => {
  it.each<[number, 'auth' | 'credit' | 'rateLimit' | 'contextLength' | 'overloaded']>([
    [401, 'auth'],
    [402, 'credit'],
    [429, 'rateLimit'],
    [413, 'contextLength'],
    [500, 'overloaded'],
    [529, 'overloaded'],
  ])('maps HTTP %i to %s with the provider message', async (status, kind) => {
    const replay = fixture(`anthropic/acceptance-http-${status}.json`);
    vi.stubGlobal('fetch', replay.fetch);
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
    const turn = collect(client, signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({
      kind,
      provider: 'anthropic',
      message: 'Provider refused this request',
      status,
    });
  });

  it('rethrows the abort reason before streaming', async () => {
    vi.stubGlobal('fetch', () => {
      throw new Error('Unexpected fetch for aborted turn');
    });
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
    const controller = new AbortController();
    const reason = new DOMException('Stopped', 'AbortError');
    controller.abort(reason);
    await expect(collect(client, controller.signal)).rejects.toBe(reason);
  });

  it('reports a fetch TypeError as a network error', async () => {
    const cause = new TypeError('Failed to fetch');
    vi.stubGlobal('fetch', async () => {
      throw cause;
    });
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
    const turn = collect(client, signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({
      kind: 'network',
      provider: 'anthropic',
      message: expect.stringMatching(/\S/),
    });
  });
});

describe('anthropic network and credential boundaries', () => {
  it('maps an unparseable SSE data payload to a network ProviderError', async () => {
    const replay = fixture('anthropic/acceptance-invalid-payload.json');
    vi.stubGlobal('fetch', replay.fetch);
    const turn = collect(createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' }), signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({
      kind: 'network',
      provider: 'anthropic',
      message: expect.stringMatching(/\S/),
    });
  });

  it.each<['context' | 'bad', 'contextLength' | 'badRequest', string]>([
    ['context', 'contextLength', 'The input exceeds the model context length.'],
    ['bad', 'badRequest', 'The request is invalid.'],
  ])('maps 400 %s to %s', async (name, kind, message) => {
    const replay = fixture(`anthropic/acceptance-400-${name}.json`);
    vi.stubGlobal('fetch', replay.fetch);
    const turn = collect(createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' }), signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({ kind, provider: 'anthropic', status: 400, message });
  });

  it('classifies a stream without its terminal event as network', async () => {
    const replay = fixture('anthropic/acceptance-truncated.json');
    vi.stubGlobal('fetch', replay.fetch);
    const turn = collect(createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' }), signal());
    await expect(turn).rejects.toBeInstanceOf(ProviderError);
    await expect(turn).rejects.toMatchObject({ kind: 'network', provider: 'anthropic' });
  });

  it('rethrows an abort between stream events', async () => {
    const replay = fixture('anthropic/text.json');
    vi.stubGlobal('fetch', replay.fetch);
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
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
    const replay = fixture(`anthropic/acceptance-key-${status}.json`);
    vi.stubGlobal('fetch', replay.fetch);
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
    const check = client.checkKey(signal());
    await expect(check).rejects.toBeInstanceOf(ProviderError);
    await expect(check).rejects.toMatchObject({
      kind: 'auth',
      provider: 'anthropic',
      message: 'Provider refused this request',
      status,
    });
  });
});

it('maps an Anthropic mid-stream overloaded error', async () => {
  const replay = fixture('anthropic/acceptance-stream-error.json');
  vi.stubGlobal('fetch', replay.fetch);
  const turn = collect(createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' }), signal());
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'overloaded',
    provider: 'anthropic',
    message: 'Overloaded',
  });
});

it('maps a credit-balance HTTP 400 to credit', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json(
      {
        type: 'error',
        error: { type: 'invalid_request_error', message: 'Your credit balance is too low.' },
      },
      { status: 400 },
    ),
  );
  const client = await createModelClient('anthropic', { key: 'test-key' });
  await expect(collectFrames(client)).rejects.toMatchObject({
    name: 'ProviderError',
    provider: 'anthropic',
    kind: 'credit',
    status: 400,
    message: 'Your credit balance is too low.',
  });
});

it.each([
  ['invalid_request_error', 'badRequest'],
  ['not_found_error', 'badRequest'],
  ['request_too_large', 'contextLength'],
  ['timeout_error', 'overloaded'],
  ['overloaded_error', 'overloaded'],
  ['api_error', 'overloaded'],
  ['rate_limit_error', 'rateLimit'],
  ['authentication_error', 'auth'],
  ['permission_error', 'auth'],
  ['billing_error', 'credit'],
])('maps the mid-stream error type %s to %s', async (type, kind) => {
  vi.stubGlobal('fetch', async () =>
    sseResponse([frame('error', { error: { type, message: 'Provider refused the turn.' } })]),
  );
  const client = await createModelClient('anthropic', { key: 'test-key' });
  await expect(collectFrames(client)).rejects.toMatchObject({
    name: 'ProviderError',
    provider: 'anthropic',
    kind,
    message: 'Provider refused the turn.',
    cause: expect.any(Anthropic.APIError),
  });
});

it.each([
  [401, 'authentication_error', 'auth'],
  [500, 'api_error', 'overloaded'],
])('does not classify a context-looking HTTP %i message as context length', async (status, type, kind) => {
  const message = 'The context length limit was mentioned in this failure.';
  vi.stubGlobal('fetch', async () =>
    Response.json({ type: 'error', error: { type, message } }, { status }),
  );
  const client = await createModelClient('anthropic', { key: 'test-key' });
  await expect(collectFrames(client)).rejects.toMatchObject({ kind, status, message });
});

it('uses a fixed JSON-stream error message and keeps the parsing cause', async () => {
  vi.stubGlobal('fetch', async () =>
    sseResponse(['event: content_block_delta\ndata: {private payload\n\n']),
  );
  const client = await createModelClient('anthropic', { key: 'test-key' });
  await expect(collectFrames(client)).rejects.toMatchObject({
    name: 'ProviderError',
    kind: 'network',
    provider: 'anthropic',
    message: "Anthropic sent a stream event that isn't valid JSON.",
    cause: expect.any(SyntaxError),
  });
});

it('reports a body reader TypeError mid-stream as a dropped stream and keeps its cause', async () => {
  const cause = new TypeError('Body reader lost the connection');
  const [first] = turnFrames('end_turn');
  let reads = 0;
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(
        new ReadableStream({
          pull(controller) {
            if (reads++ === 0) controller.enqueue(new TextEncoder().encode(first));
            else controller.error(cause);
          },
        }),
        { headers: { 'content-type': 'text/event-stream' } },
      ),
  );
  const client = await createModelClient('anthropic', { key: 'test-key' });
  let failure: unknown;
  try {
    await collectFrames(client);
  } catch (error) {
    failure = error;
  }
  expect(failure).toBeInstanceOf(ProviderError);
  expect(failure).toEqual(
    Object.assign(
      new ProviderError('network', 'anthropic', 'The provider response stream dropped.'),
      { cause },
    ),
  );
});

it('does not expose an HTTP error body when its provider message is missing', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json(
      { private_body: 'must not be echoed', error: { type: 'invalid_request_error' } },
      { status: 400 },
    ),
  );
  const client = await createModelClient('anthropic', { key: 'test-key' });
  await expect(collectFrames(client)).rejects.toMatchObject({
    name: 'ProviderError',
    kind: 'badRequest',
    provider: 'anthropic',
    status: 400,
    message: 'Anthropic returned HTTP 400 without an error message.',
    cause: expect.any(Anthropic.APIError),
  });
});
