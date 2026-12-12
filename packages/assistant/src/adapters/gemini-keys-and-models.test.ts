/** Gemini adapter key checks and model listing. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReplayFetch } from '../../test/sse';
import { ProviderError } from '../model-client';
import { PROVIDERS } from '../providers';
import { createGeminiClient } from './gemini';
import { fixture, signal } from './gemini.test-support';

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

describe('gemini model discovery', () => {
  it('checks the key at the models endpoint using the provider header', async () => {
    const replay = fixture('gemini/acceptance-models.json');
    vi.stubGlobal('fetch', replayJson(replay));
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    await expect(client.checkKey(signal())).resolves.toBeUndefined();
    expect(
      replay.requests.map(({ url, method, headers, body }) => ({
        host: new URL(url).host,
        path: new URL(url).pathname.endsWith('/models'),
        hasKey: new URL(url).searchParams.has('key'),
        method,
        key: headers['x-goog-api-key'],
        body,
      })),
    ).toEqual([
      {
        host: 'generativelanguage.googleapis.com',
        path: true,
        hasKey: false,
        method: 'GET',
        key: 'test-key',
        body: undefined,
      },
    ]);
  });

  it('lists only available tested models', async () => {
    const replay = fixture('gemini/acceptance-models.json');
    vi.stubGlobal('fetch', replayJson(replay));
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    await expect(client.listModels(signal())).resolves.toEqual([
      { id: 'gemini-3.8-flash', label: expect.any(String), tested: true },
    ]);
  });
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
  expect(
    urls.map((url) => {
      const parsed = new URL(url);
      return {
        origin: parsed.origin,
        modelsPath: parsed.pathname.endsWith('/models'),
        pageToken: parsed.searchParams.get('pageToken'),
      };
    }),
  ).toEqual([
    { origin: 'https://gemini.example', modelsPath: true, pageToken: null },
    { origin: 'https://gemini.example', modelsPath: true, pageToken: 'next' },
  ]);
});
