/** Covers strict schemas and invalid administrator inputs at the HTTP boundary. */

import { afterEach, beforeEach, expect, test } from 'bun:test';
import { wireUpstreams } from '../../helpers/upstream.test-support';
import { DEFAULTS, type Fixture, fixture, MODELS, POLICY, refusal, success } from './fixture';

let f: Fixture;
beforeEach(async () => {
  f = await fixture();
});
afterEach(async () => {
  await f.close();
});

const badModels = [
  {
    name: 'negative price',
    model: { ...MODELS[0], pricing: { input: -1, output: 1 } },
    path: 'json.models.0.pricing.input',
    message: 'Too small: expected number to be >=0',
  },
  {
    name: 'price over 10000',
    model: { ...MODELS[0], pricing: { input: 1, output: 10001 } },
    path: 'json.models.0.pricing.output',
    message: 'Too big: expected number to be <=10000',
  },
  {
    name: 'string price',
    model: { ...MODELS[0], pricing: { input: '1', output: 1 } },
    path: 'json.models.0.pricing.input',
    message: 'Invalid input: expected number, received string',
  },
  {
    name: 'NaN price serialized as null',
    model: { ...MODELS[0], pricing: { input: Number.NaN, output: 1 } },
    path: 'json.models.0.pricing.input',
    message: 'Invalid input: expected number, received null',
  },
  {
    name: 'empty id',
    model: { ...MODELS[0], id: '' },
    path: 'json.models.0.id',
    message: 'Too small: expected string to have >=1 characters',
  },
  {
    name: 'zero context length',
    model: { ...MODELS[0], contextLength: 0 },
    path: 'json.models.0.contextLength',
    message: 'Too small: expected number to be >0',
  },
];

test.each(badModels)(
  '$name is rejected by the allowed-model schema',
  async ({ model, path, message }) => {
    await refusal(
      await f.request('/admin/assistant/models', 'PUT', { models: [model] }),
      400,
      'bad_request',
      { message: 'Invalid request.', issues: [{ path, message }] },
    );
    await success(await f.request('/admin/assistant'), DEFAULTS);
  },
);

test('501 models are rejected by the schema', async () => {
  const models = Array.from({ length: 501 }, (_, i) => ({ ...MODELS[0], id: `model-${i}` }));
  await refusal(await f.request('/admin/assistant/models', 'PUT', { models }), 400, 'bad_request', {
    message: 'Invalid request.',
    issues: [{ path: 'json.models', message: 'Too big: expected array to have <=500 items' }],
  });
  await success(await f.request('/admin/assistant'), DEFAULTS);
});

test.each(['custom', 'x'])(
  'unknown provider %s is rejected on every provider route',
  async (provider) => {
    for (const [path, method, body] of [
      [`/admin/assistant/keys/${provider}`, 'PUT', { key: 'key' }],
      [`/admin/assistant/keys/${provider}`, 'DELETE', undefined],
      [`/admin/assistant/catalog/${provider}`, 'GET', undefined],
    ]) {
      if (typeof path !== 'string' || typeof method !== 'string')
        throw new Error('Invalid fixture route');
      await refusal(await f.request(path, method, body), 400, 'bad_request', {
        message: 'Invalid request.',
        issues: [
          {
            path: 'param.provider',
            message: 'Invalid option: expected one of "openrouter"|"openai"|"anthropic"|"gemini"',
          },
        ],
      });
    }
    expect(f.fake.requests).toEqual([]);
  },
);

test('limits supplied as strings are rejected without coercion', async () => {
  await refusal(
    await f.request('/admin/assistant', 'PUT', { ...POLICY, defaultWeeklyLimitUsd: '25' }),
    400,
    'bad_request',
    {
      message: 'Invalid request.',
      issues: [
        {
          path: 'json.defaultWeeklyLimitUsd',
          message: 'Invalid input: expected number, received string',
        },
      ],
    },
  );
  await refusal(
    await f.request(`/admin/assistant/limits/${f.bea.member.id}`, 'PUT', { weeklyUsd: '25' }),
    400,
    'bad_request',
    {
      message: 'Invalid request.',
      issues: [
        { path: 'json.weeklyUsd', message: 'Invalid input: expected number, received string' },
      ],
    },
  );
  await success(await f.request('/admin/assistant'), DEFAULTS);
});

test('unknown body keys are rejected on every settings write', async () => {
  for (const [path, body] of [
    ['/admin/assistant', { ...POLICY, unknown: true }],
    ['/admin/assistant/keys/openrouter', { key: 'key', unknown: true }],
    ['/admin/assistant/models', { models: [], unknown: true }],
    [`/admin/assistant/limits/${f.bea.member.id}`, { weeklyUsd: 10, unknown: true }],
  ]) {
    if (typeof path !== 'string') throw new Error('Invalid fixture path');
    await refusal(await f.request(path, 'PUT', body), 400, 'bad_request', {
      message: 'Invalid request.',
      issues: [{ path: 'json', message: 'Unrecognized key: "unknown"' }],
    });
  }
  await success(await f.request('/admin/assistant'), DEFAULTS);
});

test('non-JSON bodies are refused with 415 on every settings write', async () => {
  for (const path of [
    '/admin/assistant',
    '/admin/assistant/keys/openrouter',
    '/admin/assistant/models',
    `/admin/assistant/limits/${f.bea.member.id}`,
  ]) {
    await refusal(
      await f.app.request(`${f.deps.site.origin}/_studio/v1${path}`, {
        method: 'PUT',
        headers: {
          host: f.deps.site.host,
          origin: f.deps.site.origin,
          cookie: f.ada.cookie,
          'x-openstudio-token': f.ada.csrf,
          'x-request-id': 'assistant-test',
          'content-type': 'text/plain',
        },
        body: 'not json',
      }),
      415,
      'unsupported_media_type',
      'Expected a JSON body.',
    );
  }
});

test('unknown query keys are rejected on member and admin reads', async () => {
  for (const path of ['/assistant', '/admin/assistant', '/admin/assistant/catalog/openrouter']) {
    await refusal(await f.request(`${path}?unknown=1`), 400, 'bad_request', {
      message: 'Invalid request.',
      issues: [{ path: 'query', message: 'Unrecognized key: "unknown"' }],
    });
  }
});

wireUpstreams();
