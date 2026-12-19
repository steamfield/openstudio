/** Gemini adapter key checks and model listing. */
import { network } from '@openstudio/test-network/node';
import { logRequests } from '@openstudio/test-network/request-log';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { ProviderError } from '../model-client';
import { PROVIDERS } from '../providers';
import { createGeminiClient } from './gemini';
import { fixture, signal } from './gemini.test-support';

describe('gemini model discovery', () => {
  it('checks the key at the models endpoint using the provider header', async () => {
    const replay = fixture('gemini/acceptance-models.json', { contentType: 'application/json' });
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    await expect(client.checkKey(signal())).resolves.toBeUndefined();
    expect(
      (await replay.sent()).map(({ url, method, headers, body }) => ({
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
    fixture('gemini/acceptance-models.json', { contentType: 'application/json' });
    const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
    await expect(client.listModels(signal())).resolves.toEqual([
      { id: 'gemini-3.8-flash', label: expect.any(String), tested: true },
    ]);
  });
});

it.each(['checkKey', 'listModels'] as const)(
  '%s preserves network causes and preflight abort reasons',
  async (method) => {
    // Allowed exception to faking the network with MSW: this proves the adapter passes on the very
    // TypeError the transport threw, and MSW's `HttpResponse.error()` builds its own error instead.
    const cause = new TypeError('Connection lost');
    vi.stubGlobal('fetch', async () => {
      throw cause;
    });
    onTestFinished(() => {
      vi.unstubAllGlobals();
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
  },
);

it('lists Gemini advertised output ceilings and ignores malformed or missing ones', async () => {
  const origin = 'https://gemini.example';
  const model = (id: string, outputTokenLimit?: unknown) => ({
    name: `models/${id}`,
    displayName: id,
    supportedGenerationMethods: ['generateContent'],
    inputTokenLimit: 1000000,
    ...(outputTokenLimit === undefined ? {} : { outputTokenLimit }),
  });
  network.use(
    http.get(`${origin}/*`, () =>
      HttpResponse.json({
        models: [
          model('gemini-3.8-flash', 65536),
          model('gemini-4-neon'),
          model('gemini-2.5-flash', -1),
        ],
      }),
    ),
  );
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key', baseUrl: origin });
  expect(await client.listModels(signal())).toEqual([
    { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash', tested: true, maxOutputTokens: 65536 },
    { id: 'gemini-4-neon', label: 'gemini-4-neon', tested: true },
    { id: 'gemini-2.5-flash', label: 'gemini-2.5-flash', tested: true },
  ]);
});

it('discovers all pages at the configured endpoint and keeps tested generation models in profile order', async () => {
  const origin = 'https://gemini.example';
  network.use(
    http.get(`${origin}/*`, ({ request }) => {
      const pageToken = new URL(request.url).searchParams.get('pageToken');
      return HttpResponse.json(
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
    }),
  );
  const log = logRequests(network, (url) => url.origin === origin);
  const client = createGeminiClient(PROVIDERS.gemini, {
    key: 'test-key',
    baseUrl: 'https://gemini.example',
  });
  expect(await client.listModels(signal())).toEqual([
    { id: 'gemini-3.8-flash', label: 'Flash', tested: true },
    { id: 'gemini-4-neon', label: 'Neon', tested: true },
  ]);
  expect(
    (await log.sent()).map(({ url }) => {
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
