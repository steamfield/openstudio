/** OpenAI chat adapter key checks, model listing, token parameters and custom endpoints. */
import { OPENROUTER_BASE } from '@openstudio/test-network/openai';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { ProviderError, type TurnEvent } from '../model-client';
import { createModelClient, PROVIDERS } from '../providers';
import { expectTurn } from './adapter.test-support';
import { createOpenAIChatClient } from './openai-chat';
import {
  answerFrames,
  answerOpenAi,
  collect,
  consume,
  fixture,
  frame,
  request,
  signal,
  terminal,
  totals,
} from './openai-chat.test-support';

describe('OpenAI-compatible streamed messages', () => {
  it('uses the custom endpoint base URL and sends its key in the authorization header', async () => {
    const replay = fixture('openai/length.json', { base: 'https://example.test/v1' });
    const client = createOpenAIChatClient(PROVIDERS.custom, {
      key: 'test-key',
      baseUrl: 'https://example.test/v1',
    });
    const user = client.userMessage('Hello');
    const events: TurnEvent[] = [];
    for await (const event of client.streamTurn({ ...request(), messages: [user] }, signal()))
      events.push(event);
    const content = 'Revenue increased steadily across all four quarters, led by';
    expectTurn(events).toEqual([
      { type: 'text', delta: content },
      { type: 'usage', inputTokens: 52, outputTokens: 16 },
      {
        type: 'done',
        stop: 'maxTokens',
        native: { provider: 'custom', message: { role: 'assistant', content } },
      },
    ]);
    expect(
      (await replay.sent()).map(({ url, method, headers }) => ({
        url,
        method,
        authorization: headers.authorization,
      })),
    ).toEqual([
      {
        url: 'https://example.test/v1/chat/completions',
        method: 'POST',
        authorization: 'Bearer test-key',
      },
    ]);
  });
});

describe('openai model discovery', () => {
  it('checks the key at the models endpoint using the provider header', async () => {
    const replay = fixture('openai/acceptance-models.json', { contentType: 'application/json' });
    const client = createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' });
    await expect(client.checkKey(signal())).resolves.toBeUndefined();
    expect(
      (await replay.sent()).map(({ url, method, headers, body }) => ({
        url,
        method,
        key: headers.authorization,
        body,
      })),
    ).toEqual([
      {
        url: 'https://api.openai.com/v1/models',
        method: 'GET',
        key: 'Bearer test-key',
        body: undefined,
      },
    ]);
  });

  it('lists only available tested models', async () => {
    fixture('openai/acceptance-models.json', { contentType: 'application/json' });
    const client = createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' });
    await expect(client.listModels(signal())).resolves.toEqual([
      { id: 'gpt-6.1-sol', label: expect.any(String), tested: true },
    ]);
  });
});

it('lists OpenRouter tool-capable models with tested models first', async () => {
  fixture('openrouter/acceptance-models.json', { contentType: 'application/json' });
  const client = createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' });
  await expect(client.listModels(signal())).resolves.toEqual([
    {
      id: 'moonshotai/kimi-k3.1-pro',
      label: 'Kimi',
      tested: true,
      suggested: true,
      contextLength: 262144,
      pricing: { input: 0.6, output: 2.5 },
    },
    { id: 'unlisted/tool-model', label: 'Unlisted', tested: false },
    {
      id: 'meta-llama/llama-5-scout:free',
      label: 'Meta: Llama 5 Scout (free)',
      tested: false,
      contextLength: 131072,
      pricing: { input: 0, output: 0 },
    },
  ]);
});

it('drops OpenRouter models that do not fit an interactive editor and flags suggested aliases', async () => {
  const tools = ['tools'];
  const entry = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    name: id,
    supported_parameters: tools,
    context_length: 200000,
    ...extra,
  });
  const payload = {
    data: [
      entry('vendor/dropped-batch:batch'),
      entry('vendor/kept-batch-lookalike'),
      entry('vendor/dropped-expiring', { expiration_date: '2027-01-01' }),
      entry('vendor/kept-not-expiring', { expiration_date: null }),
      entry('openrouter/auto'),
      entry('typesafe/jev-router'),
      entry('~anthropic/claude-opus-latest'),
      entry('vendor/router-in-name-only'),
      entry('vendor/dropped-image', { architecture: { output_modalities: ['text', 'image'] } }),
      entry('vendor/kept-text', { architecture: { output_modalities: ['text'] } }),
      entry('vendor/dropped-small', { context_length: 31999 }),
      entry('vendor/kept-32k', { context_length: 32000 }),
      entry('vendor/dropped-no-tools', { supported_parameters: ['temperature'] }),
    ],
  };
  answerOpenAi(() => HttpResponse.json(payload), OPENROUTER_BASE);
  const client = createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' });
  await expect(client.listModels(signal())).resolves.toEqual([
    {
      id: 'vendor/kept-batch-lookalike',
      label: 'vendor/kept-batch-lookalike',
      tested: false,
      contextLength: 200000,
    },
    {
      id: 'vendor/kept-not-expiring',
      label: 'vendor/kept-not-expiring',
      tested: false,
      contextLength: 200000,
    },
    {
      id: '~anthropic/claude-opus-latest',
      label: '~anthropic/claude-opus-latest',
      tested: false,
      suggested: true,
      contextLength: 200000,
    },
    {
      id: 'vendor/router-in-name-only',
      label: 'vendor/router-in-name-only',
      tested: false,
      contextLength: 200000,
    },
    { id: 'vendor/kept-text', label: 'vendor/kept-text', tested: false, contextLength: 200000 },
    { id: 'vendor/kept-32k', label: 'vendor/kept-32k', tested: false, contextLength: 32000 },
  ]);
});

it('lists OpenRouter advertised output ceilings and ignores malformed or missing ones', async () => {
  const model = (id: string, topProvider?: unknown) => ({
    id,
    name: id,
    supported_parameters: ['tools'],
    context_length: 1000000,
    ...(topProvider === undefined ? {} : { top_provider: topProvider }),
  });
  const payload = {
    data: [
      model('vendor/advertised', { max_completion_tokens: 128000 }),
      model('vendor/no-top-provider'),
      model('vendor/null', { max_completion_tokens: null }),
      model('vendor/zero', { max_completion_tokens: 0 }),
      model('vendor/fraction', { max_completion_tokens: 1.5 }),
      model('vendor/string', { max_completion_tokens: '8192' }),
      model('vendor/unsafe', { max_completion_tokens: 2 ** 53 }),
    ],
  };
  answerOpenAi(() => HttpResponse.json(payload), OPENROUTER_BASE);
  const client = createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' });
  const listed = (id: string) => ({ id, label: id, tested: false, contextLength: 1000000 });
  await expect(client.listModels(signal())).resolves.toEqual([
    { ...listed('vendor/advertised'), maxOutputTokens: 128000 },
    listed('vendor/no-top-provider'),
    listed('vendor/null'),
    listed('vendor/zero'),
    listed('vendor/fraction'),
    listed('vendor/string'),
    listed('vendor/unsafe'),
  ]);
});

it('leaves out an OpenRouter price given as a blank string instead of calling it free', async () => {
  const model = (id: string, pricing: Record<string, unknown>) => ({
    id,
    name: id,
    supported_parameters: ['tools'],
    context_length: 200000,
    pricing,
  });
  const payload = {
    data: [
      model('vendor/blank', { prompt: '', completion: '' }),
      model('vendor/blank-output', { prompt: '0.000001', completion: ' ' }),
      model('vendor/free', { prompt: '0', completion: '0' }),
    ],
  };
  answerOpenAi(() => HttpResponse.json(payload), OPENROUTER_BASE);
  const client = createOpenAIChatClient(PROVIDERS.openrouter, { key: 'test-key' });
  await expect(client.listModels(signal())).resolves.toEqual([
    { id: 'vendor/blank', label: 'vendor/blank', tested: false, contextLength: 200000 },
    {
      id: 'vendor/blank-output',
      label: 'vendor/blank-output',
      tested: false,
      contextLength: 200000,
    },
    {
      id: 'vendor/free',
      label: 'vendor/free',
      tested: false,
      contextLength: 200000,
      pricing: { input: 0, output: 0 },
    },
  ]);
});

it('uses max_completion_tokens for OpenAI direct', async () => {
  const replay = fixture('openai/length.json');
  const client = createOpenAIChatClient(PROVIDERS.openai, { key: 'test-key' });
  const content = 'Revenue increased steadily across all four quarters, led by';
  expectTurn(await collect(client, signal())).toEqual([
    { type: 'text', delta: content },
    { type: 'usage', inputTokens: 52, outputTokens: 16 },
    {
      type: 'done',
      stop: 'maxTokens',
      native: { provider: 'openai', message: { role: 'assistant', content } },
    },
  ]);
  expect(
    (await replay.sent()).map(({ body }) => {
      if (!body || typeof body !== 'object') throw new Error('Expected JSON body');
      const entries = Object.fromEntries(Object.entries(body));
      return {
        max_completion_tokens: entries.max_completion_tokens,
        hasMaxTokens: Object.hasOwn(body, 'max_tokens'),
      };
    }),
  ).toEqual([{ max_completion_tokens: 4096, hasMaxTokens: false }]);
});

it('lists every custom endpoint model as untested', async () => {
  fixture('openai/acceptance-models.json', {
    base: 'https://example.test/v1',
    contentType: 'application/json',
  });
  const client = createOpenAIChatClient(PROVIDERS.custom, {
    key: 'test-key',
    baseUrl: 'https://example.test/v1',
  });
  await expect(client.listModels(signal())).resolves.toEqual([
    { id: 'gpt-6.1-sol', label: expect.any(String), tested: false },
    { id: 'untested-model', label: expect.any(String), tested: false },
  ]);
});

it('streams from a keyless custom endpoint without an Authorization header', async () => {
  const sent = answerFrames(
    [frame({ content: 'Done' }, 'stop'), terminal],
    'https://example.test/v1',
  );
  const client = await createModelClient('custom', { key: '', baseUrl: 'https://example.test/v1' });
  await expect(consume(client)).resolves.toEqual([
    { type: 'text', delta: 'Done' },
    totals,
    {
      type: 'done',
      stop: 'end',
      native: { provider: 'custom', message: { role: 'assistant', content: 'Done' } },
    },
  ]);
  expect((await sent.sent()).map(({ headers }) => headers.authorization)).toEqual([undefined]);
});

it.each([
  [{}, 'The provider model list is missing its data array.'],
  [{ data: [{}] }, 'The provider returned a model without an id.'],
])('reports malformed model discovery %j as a network ProviderError', async (body, message) => {
  answerOpenAi(() => HttpResponse.json(body));
  const client = await createModelClient('openai', { key: 'test-key' });
  const discovery = client.listModels(signal());
  await expect(discovery).rejects.toBeInstanceOf(ProviderError);
  await expect(discovery).rejects.toMatchObject({ kind: 'network', provider: 'openai', message });
});
