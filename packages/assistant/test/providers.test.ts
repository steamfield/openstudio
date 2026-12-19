import { describe, expect, it } from 'vitest';
import { ProviderError } from '../src/model-client';
import { PROVIDER_IDS, type ProviderId } from '../src/provider-id';
import { createModelClient, PROVIDERS } from '../src/providers';

describe('PROVIDERS and createModelClient', () => {
  it('defines a profile for every ProviderId with expected adapters, base URLs and tested models', () => {
    expect(Object.keys(PROVIDERS)).toEqual([...PROVIDER_IDS]);
    expect(PROVIDERS).toEqual({
      openrouter: {
        id: 'openrouter',
        label: 'OpenRouter',
        adapter: 'openai-chat',
        baseUrl: 'https://openrouter.ai/api/v1',
        limitedKeyUrl: 'https://openrouter.ai/settings/keys',
        testedModels: ['deepseek/deepseek-v4.1-flash-1017', 'moonshotai/kimi-k3.1-pro'],
        suggestedModels: [
          '~anthropic/claude-opus-latest',
          '~anthropic/claude-sonnet-latest',
          '~openai/gpt-sol-latest',
          '~google/gemini-neon-latest',
          '~deepseek/deepseek-pro-latest',
          'moonshotai/kimi-k3.1-pro',
          'deepseek/deepseek-v4.1-flash-1017',
        ],
      },
      openai: {
        id: 'openai',
        label: 'OpenAI',
        adapter: 'openai-chat',
        baseUrl: 'https://api.openai.com/v1',
        limitedKeyUrl: 'https://platform.openai.com/settings/organization/limits',
        testedModels: ['gpt-6.1-sol', 'gpt-6-astra', 'gpt-6-luna'],
        suggestedModels: [],
      },
      anthropic: {
        id: 'anthropic',
        label: 'Anthropic',
        adapter: 'anthropic-messages',
        baseUrl: 'https://api.anthropic.com',
        limitedKeyUrl: 'https://platform.claude.com/settings/keys',
        testedModels: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'],
        suggestedModels: [],
      },
      gemini: {
        id: 'gemini',
        label: 'Google Gemini',
        adapter: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com',
        limitedKeyUrl: 'https://aistudio.google.com/api-keys',
        testedModels: ['gemini-3.8-flash', 'gemini-4-neon', 'gemini-2.5-flash'],
        suggestedModels: [],
      },
      custom: {
        id: 'custom',
        label: 'Custom endpoint',
        adapter: 'openai-chat',
        baseUrl: '',
        testedModels: [],
        suggestedModels: [],
      },
    });
  });

  it('refuses a custom endpoint when baseUrl is missing or blank with a badRequest ProviderError', async () => {
    for (const options of [{ key: 'test-key' }, { key: 'test-key', baseUrl: '   ' }]) {
      const error = await createModelClient('custom', options).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(ProviderError);
      const providerError = error as ProviderError;
      expect({
        name: providerError.name,
        kind: providerError.kind,
        provider: providerError.provider,
        message: providerError.message,
        status: providerError.status,
      }).toEqual({
        name: 'ProviderError',
        kind: 'badRequest',
        provider: 'custom',
        message: 'A custom endpoint needs a base URL.',
        status: undefined,
      });
    }
  });

  describe('adapter factory resolution', () => {
    const cases: readonly { provider: ProviderId; options: { key: string; baseUrl?: string } }[] = [
      { provider: 'openrouter', options: { key: 'test-key' } },
      { provider: 'openai', options: { key: 'test-key' } },
      { provider: 'anthropic', options: { key: 'test-key' } },
      { provider: 'gemini', options: { key: 'test-key' } },
      {
        provider: 'custom',
        options: { key: 'test-key', baseUrl: 'http://localhost:11434/v1' },
      },
    ];

    it.each(cases)(
      'routes $provider to a client for that provider',
      async ({ provider, options }) => {
        const client = await createModelClient(provider, options);
        expect(client.provider).toBe(provider);
      },
    );
  });
});
