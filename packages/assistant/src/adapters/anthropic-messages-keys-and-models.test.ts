/** Anthropic messages adapter key checks and model listing. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReplayFetch } from '../../test/sse';
import { createModelClient, PROVIDERS } from '../providers';
import { createAnthropicClient } from './anthropic-messages';
import { fixture, signal } from './anthropic-messages.test-support';

function replayJson(replay: ReplayFetch): typeof fetch {
  return async (input, init) => {
    const response = await replay.fetch(input, init);
    return new Response(response.body, {
      status: response.status,
      headers: { 'content-type': 'application/json' },
    });
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('anthropic model discovery', () => {
  it('checks the key at the models endpoint using the provider header', async () => {
    const replay = fixture('anthropic/acceptance-models.json');
    vi.stubGlobal('fetch', replayJson(replay));
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
    await expect(client.checkKey(signal())).resolves.toBeUndefined();
    expect(
      replay.requests.map(({ url, method, headers, body }) => ({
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
    const replay = fixture('anthropic/acceptance-models.json');
    vi.stubGlobal('fetch', replayJson(replay));
    const client = createAnthropicClient(PROVIDERS.anthropic, { key: 'test-key' });
    await expect(client.listModels(signal())).resolves.toEqual([
      { id: 'claude-sonnet-5-5', label: expect.any(String), tested: true },
    ]);
  });
});

it('checks the key with Anthropic headers and no authorization header', async () => {
  const requests: { url: string; method: string; headers: Record<string, string> }[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const outgoing = new Request(input, init);
    requests.push({
      url: outgoing.url,
      method: outgoing.method,
      headers: Object.fromEntries(
        [...outgoing.headers].filter(
          ([name]) =>
            name === 'authorization' || name.startsWith('anthropic-') || name === 'x-api-key',
        ),
      ),
    });
    return Response.json({ data: [], has_more: false });
  });
  const client = await createModelClient('anthropic', { key: 'test-key' });
  await expect(client.checkKey(new AbortController().signal)).resolves.toBeUndefined();
  expect(requests).toEqual([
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
