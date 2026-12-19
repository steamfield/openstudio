/** Anthropic messages adapter mapping HTTP, stream and transport failures to `ProviderError`s. */

import Anthropic from '@anthropic-ai/sdk';
import { expect, it, onTestFinished, vi } from 'vitest';
import { sseResponse } from '../../test/sse';
import { ProviderError } from '../model-client';
import { createModelClient, PROVIDERS } from '../providers';
import { droppedStream } from './adapter.test-support';
import { describeAdapterErrors } from './adapter-errors.test-support';
import { createAnthropicClient } from './anthropic-messages';
import {
  answerAnthropic,
  collect,
  collectFrames,
  fixture,
  frame,
  request,
  signal,
  turnFrames,
} from './anthropic-messages.test-support';

describeAdapterErrors({
  provider: 'anthropic',
  client: () => createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' }),
  fixture,
  answer: answerAnthropic,
  collect,
  request,
  abortRecording: 'anthropic/text.json',
  contextMessage: 'The input exceeds the model context length.',
});

it('maps an Anthropic mid-stream overloaded error', async () => {
  fixture('anthropic/acceptance-stream-error.json');
  const turn = collect(createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' }), signal());
  await expect(turn).rejects.toBeInstanceOf(ProviderError);
  await expect(turn).rejects.toMatchObject({
    kind: 'overloaded',
    provider: 'anthropic',
    message: 'Overloaded',
  });
});

it('maps a credit-balance HTTP 400 to credit', async () => {
  answerAnthropic(() =>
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
  answerAnthropic(() =>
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
])(
  'does not classify a context-looking HTTP %i message as context length',
  async (status, type, kind) => {
    const message = 'The context length limit was mentioned in this failure.';
    answerAnthropic(() => Response.json({ type: 'error', error: { type, message } }, { status }));
    const client = await createModelClient('anthropic', { key: 'test-key' });
    await expect(collectFrames(client)).rejects.toMatchObject({ kind, status, message });
  },
);

it('uses a fixed JSON-stream error message and keeps the parsing cause', async () => {
  answerAnthropic(() => sseResponse(['event: content_block_delta\ndata: {private payload\n\n']));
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
  // Allowed exception to faking the network with MSW: the adapter tells a dropped stream from a
  // failed request by the TypeError the response body reader throws, as a browser's fetch does.
  // MSW's Node interception turns a body that errors into a socket failure and cannot produce it.
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => droppedStream(first, cause));
  onTestFinished(() => fetch.mockRestore());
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
  answerAnthropic(() =>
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
