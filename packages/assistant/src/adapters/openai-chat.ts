/**
 * OpenAI Chat Completions adapter used by OpenRouter, OpenAI and custom OpenAI-compatible endpoints.
 * Uses the official `openai` SDK (spike gzipped chunk: 82.63 KiB, under the 100 kB limit).
 */

import type { ClientOptions, ModelClient } from '../model-client';
import type { ProviderProfile } from '../providers';

/**
 * Creates a `ModelClient` speaking the OpenAI Chat Completions streaming API.
 * @throws {Error} Stub throws `'not implemented'` until lane 2/b implements the adapter.
 */
export function createOpenAIChatClient(
  profile: ProviderProfile,
  options: ClientOptions,
): ModelClient {
  void profile;
  void options;
  throw new Error('not implemented');
}
