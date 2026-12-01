/**
 * Anthropic Messages adapter with direct browser access enabled.
 * Uses the official `@anthropic-ai/sdk` SDK (spike gzipped chunk: 84.25 KiB, under the 100 kB limit).
 */

import type { ClientOptions, ModelClient } from '../model-client';
import type { ProviderProfile } from '../providers';

/**
 * Creates a `ModelClient` speaking the Anthropic Messages streaming API.
 * @throws {Error} Stub throws `'not implemented'` until lane 2/c implements the adapter.
 */
export function createAnthropicClient(
  profile: ProviderProfile,
  options: ClientOptions,
): ModelClient {
  void profile;
  void options;
  throw new Error('not implemented');
}
