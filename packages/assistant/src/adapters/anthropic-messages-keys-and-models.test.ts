/** Anthropic messages adapter key checks and model listing. */

import { describe, expect, it } from 'vitest';
import { createModelClient, PROVIDERS } from '../providers';
import { createAnthropicClient } from './anthropic-messages';
import { answerAnthropic, fixture, signal } from './anthropic-messages.test-support';

describe('anthropic model discovery', () => {
  it('checks the key at the models endpoint using the provider header', async () => {
    const replay = fixture('anthropic/acceptance-models.json', { contentType: 'application/json' });
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
    await expect(client.checkKey(signal())).resolves.toBeUndefined();
    expect(
      (await replay.sent()).map(({ url, method, headers, body }) => ({
        url,
        method,
        key: headers['x-api-key'],
        body,
      })),
    ).toEqual([
      {
        url: 'https://api.anthropic.com/v1/models',
        method: 'GET',
        key: 'test-key',
        body: undefined,
      },
    ]);
  });

  it('lists only available tested models', async () => {
    fixture('anthropic/acceptance-models.json', { contentType: 'application/json' });
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
    await expect(client.listModels(signal())).resolves.toEqual([
      { id: 'claude-sonnet-5-5', label: expect.any(String), tested: true },
    ]);
  });
});

it('checks the key with Anthropic headers and no authorization header', async () => {
  const log = answerAnthropic(() => Response.json({ data: [], has_more: false }), '/v1/models');
  const client = await createModelClient('anthropic', { key: 'test-key' });
  await expect(client.checkKey(new AbortController().signal)).resolves.toBeUndefined();
  const sent = await log.sent();
  expect(
    sent.map(({ url, method, headers }) => ({
      url,
      method,
      headers: Object.fromEntries(
        Object.entries(headers).filter(
          ([name]) =>
            name === 'authorization' || name.startsWith('anthropic-') || name === 'x-api-key',
        ),
      ),
    })),
  ).toEqual([
    {
      url: 'https://api.anthropic.com/v1/models',
      method: 'GET',
      headers: {
        'x-api-key': 'test-key',
        'anthropic-version': '2026-10-21',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
    },
  ]);
});
