/** Covers live provider model filtering, metadata and the server price table. */

import { afterEach, beforeEach, expect, test } from 'bun:test';
import { PROVIDERS } from '@openstudio/assistant/providers';
import type { OrganizationProvider } from '@openstudio/assistant/proxy-wire';
import { wireUpstreams } from '../../helpers/upstream.test-support';
import { type Fixture, fixture, KEY, NOW, putKey, refusal, success } from './fixture';

let f: Fixture;
beforeEach(async () => {
  f = await fixture();
});
afterEach(async () => {
  await f.close();
});

test('catalog requires a key then returns only tool-capable fit models with provider metadata', async () => {
  await refusal(
    await f.request('/admin/assistant/catalog/openrouter'),
    404,
    'not_found',
    'Add an OpenRouter key first.',
  );
  await putKey(f);
  f.fake.enqueue('/api/v1/models', {
    status: 200,
    json: {
      data: [
        {
          id: 'vendor/no-tools',
          name: 'No tools',
          supported_parameters: [],
          context_length: 128000,
        },
        {
          id: 'vendor/fit',
          name: 'Fit',
          supported_parameters: ['tools'],
          context_length: 128000,
          pricing: { prompt: '0.0000003', completion: '0.0000015' },
        },
        {
          id: 'vendor/fit:batch',
          name: 'Batch',
          supported_parameters: ['tools'],
          context_length: 128000,
        },
      ],
    },
  });
  await success(await f.request('/admin/assistant/catalog/openrouter'), [
    {
      id: 'vendor/fit',
      label: 'Fit',
      tested: false,
      contextLength: 128000,
      pricing: { input: 0.3, output: 1.5 },
    },
  ]);
  expect(
    f.fake.requests.map(({ path, headers }) => ({ path, authorization: headers.authorization })),
  ).toEqual([
    { path: '/api/v1/key', authorization: `Bearer ${KEY}` },
    { path: '/api/v1/models', authorization: `Bearer ${KEY}` },
  ]);
});

test('catalog provider errors preserve their message as a 502 even for auth errors', async () => {
  await putKey(f);
  f.fake.enqueue('/api/v1/models', { status: 401, json: { error: { message: 'Key revoked' } } });
  await refusal(
    await f.request('/admin/assistant/catalog/openrouter'),
    502,
    'provider_unavailable',
    'Key revoked',
  );
});

const catalogs: {
  provider: OrganizationProvider;
  path: string;
  models: {
    id: string;
    label: string;
    tested: boolean;
    pricing: { input: number; output: number };
  }[];
}[] = [
  {
    provider: 'openai',
    path: '/api/v1/models',
    models: [
      { id: 'gpt-6.1-sol', label: 'gpt-6.1-sol', tested: true, pricing: { input: 2, output: 10 } },
      { id: 'gpt-6-astra', label: 'gpt-6-astra', tested: true, pricing: { input: 10, output: 50 } },
      { id: 'gpt-6-luna', label: 'gpt-6-luna', tested: true, pricing: { input: 0.1, output: 0.5 } },
    ],
  },
  {
    provider: 'anthropic',
    path: '/v1/models',
    models: [
      { id: 'claude-sonnet-5-5', label: 'Sonnet', tested: true, pricing: { input: 2, output: 10 } },
      { id: 'claude-opus-5-5', label: 'Opus', tested: true, pricing: { input: 4, output: 20 } },
      {
        id: 'claude-haiku-5-5',
        label: 'Haiku',
        tested: true,
        pricing: { input: 0.1, output: 0.5 },
      },
    ],
  },
  {
    provider: 'gemini',
    path: '/v1beta/models',
    models: [
      {
        id: 'gemini-3.8-flash',
        label: 'Flash',
        tested: true,
        pricing: { input: 0.75, output: 3.75 },
      },
      { id: 'gemini-4-neon', label: 'Neon', tested: true, pricing: { input: 3, output: 15 } },
      {
        id: 'gemini-2.5-flash',
        label: 'Flash 2.5',
        tested: true,
        pricing: { input: 0.3, output: 2.5 },
      },
    ],
  },
];

test.each(catalogs)(
  '$provider catalog adds list prices beside each tested model',
  async ({ provider, path, models }) => {
    const tested = PROVIDERS[provider].testedModels;
    const json =
      provider === 'gemini'
        ? {
            models: tested.map((id) => ({
              name: `models/${id}`,
              displayName: models.find((model) => model.id === id)?.label ?? id,
              supportedGenerationMethods: ['generateContent'],
            })),
          }
        : {
            data: tested.map((id) => ({
              id,
              display_name: models.find((model) => model.id === id)?.label ?? id,
            })),
            has_more: false,
          };
    f.fake.enqueue(path, { status: 200, json });
    await success(await f.request(`/admin/assistant/keys/${provider}`, 'PUT', { key: KEY }), {
      provider,
      label: '••••3f9a',
      updatedAt: NOW,
      readable: true,
    });
    f.fake.enqueue(path, { status: 200, json });
    const response = await f.request(`/admin/assistant/catalog/${provider}`);
    const body = await response.clone().json();
    expect(body).toEqual(
      tested.map((id) => ({
        id,
        label: expect.any(String),
        tested: true,
        pricing: { input: expect.any(Number), output: expect.any(Number) },
      })),
    );
    await success(response, models);
  },
);

test.each([401, 503])('catalog refusal %s masks every echoed credential', async (status) => {
  await putKey(f);
  f.fake.enqueue('/api/v1/models', {
    status,
    json: { error: { message: `Rejected "${KEY}"; retry "${KEY}".` } },
  });
  const response = await f.request('/admin/assistant/catalog/openrouter');
  expect(await response.clone().text()).not.toContain(KEY);
  await refusal(response, 502, 'provider_unavailable', 'Rejected "••••"; retry "••••".');
  expect(JSON.stringify(f.records)).not.toContain(KEY);
});

wireUpstreams();
