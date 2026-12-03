/**
 * Static provider profiles and lazy client factory for the assistant adapters.
 */

import type { ClientOptions, ModelClient, ProviderId } from './model-client';
import { ProviderError } from './model-client';

/** Static configuration describing one supported model provider. */
export interface ProviderProfile {
  id: ProviderId;
  label: string;
  adapter: 'openai-chat' | 'anthropic-messages' | 'gemini';
  baseUrl: string;
  limitedKeyUrl?: string;
  testedModels: readonly string[];
  /**
   * Model ids the picker lists first under "Suggested", in this order. For OpenRouter these
   * include `~vendor/name-latest` aliases alongside selected specific models.
   */
  suggestedModels: readonly string[];
}

/** Registry of every provider profile, keyed by `ProviderId`. */
export const PROVIDERS: Readonly<Record<ProviderId, ProviderProfile>> = {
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
};

/**
 * Dynamically imports the provider's adapter module and constructs a `ModelClient`.
 * @throws {ProviderError} With kind `'badRequest'` when `provider` is `'custom'` and `options.baseUrl` is missing.
 */
export async function createModelClient(
  provider: ProviderId,
  options: ClientOptions,
): Promise<ModelClient> {
  if (provider === 'custom' && !options.baseUrl?.trim()) {
    throw new ProviderError('badRequest', 'custom', 'A custom endpoint needs a base URL.');
  }
  const profile = PROVIDERS[provider];
  switch (profile.adapter) {
    case 'openai-chat': {
      const { createOpenAIChatClient } = await import('./adapters/openai-chat');
      return createOpenAIChatClient(profile, options);
    }
    case 'anthropic-messages': {
      const { createAnthropicClient } = await import('./adapters/anthropic-messages');
      return createAnthropicClient(profile, options);
    }
    case 'gemini': {
      const { createGeminiClient } = await import('./adapters/gemini');
      return createGeminiClient(profile, options);
    }
  }
}
