/**
 * Google Gemini `generateContent` streaming adapter preserving thought signatures verbatim.
 * Uses the official `@google/genai` SDK (spike gzipped chunk: 78.56 KiB, under the 100 kB limit).
 */

import type { ClientOptions, ModelClient } from '../model-client';
import type { ProviderProfile } from '../providers';

/**
 * Creates a `ModelClient` speaking the Gemini streaming generateContent API.
 * @throws {Error} Stub throws `'not implemented'` until lane 2/d implements the adapter.
 */
export function createGeminiClient(profile: ProviderProfile, options: ClientOptions): ModelClient {
  void profile;
  void options;
  throw new Error('not implemented');
}
