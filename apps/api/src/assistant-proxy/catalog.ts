/** Reads provider catalogs and supplies list prices for providers without catalog pricing. */
import { type ModelInfo, ProviderError } from '@openstudio/assistant/model-client';
import { PROVIDERS } from '@openstudio/assistant/providers';
import type { OrganizationProvider } from '@openstudio/assistant/proxy-wire';
import type { AccountsDeps } from '../accounts/deps';
import { AppError } from '../errors';
import { ProviderUnavailableError } from './errors';
import { readProviderKey } from './store';

// List prices in USD per 1M tokens, checked 2026-12-08 against https://openai.com/api/pricing/, https://www.anthropic.com/pricing#api and https://ai.google.dev/gemini-api/docs/pricing
// Long-context tiers and scheduled changes are not modeled.
// Administrators can edit any allowed model's price.
const PRICES: Partial<
  Record<OrganizationProvider, Record<string, { input: number; output: number }>>
> = {
  openai: {
    'gpt-6.1-sol': { input: 2, output: 10 },
    'gpt-6-astra': { input: 10, output: 50 },
    'gpt-6-luna': { input: 0.1, output: 0.5 },
  },
  anthropic: {
    'claude-sonnet-5-5': { input: 2, output: 10 },
    'claude-opus-5-5': { input: 4, output: 20 },
    'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  },
  gemini: {
    'gemini-3.8-flash': { input: 0.75, output: 3.75 },
    'gemini-4-neon': { input: 3, output: 15 },
    'gemini-2.5-flash': { input: 0.3, output: 2.5 },
  },
};

/** Lists models using the stored key, preserving OpenRouter's catalog metadata.
 * @throws {AppError} When no key has been stored.
 * @throws {KeyUnreadableError} When the stored key cannot be decrypted.
 * @throws {ProviderUnavailableError} When the provider refuses, fails or ends the catalog request.
 * @throws {Error} Propagates unexpected keyring, connection and database failures.
 */
export async function providerCatalog(
  deps: AccountsDeps,
  provider: OrganizationProvider,
  signal: AbortSignal,
): Promise<ModelInfo[]> {
  const row = readProviderKey(deps.db, provider);
  if (!row)
    throw new AppError(
      'not_found',
      undefined,
      `Add ${provider === 'gemini' ? 'a' : 'an'} ${PROVIDERS[provider].label} key first.`,
    );
  const key = await deps.assistant.keyring.open(provider, row);
  try {
    const models = await (await deps.assistant.connect(provider, key)).listModels(signal);
    if (provider === 'openrouter') return models;
    return models.map((model) => {
      const pricing = PRICES[provider]?.[model.id];
      return pricing ? { ...model, pricing } : model;
    });
  } catch (cause) {
    catalogFailure(provider, key, signal, cause);
  }
}

/** Maps expected provider failures and preserves unexpected failures and their causes.
 * @throws {ProviderUnavailableError} When a provider fails or the request ends.
 * @throws {Error} Propagates unexpected failures.
 */
function catalogFailure(
  provider: OrganizationProvider,
  key: string,
  signal: AbortSignal,
  cause: unknown,
): never {
  throwIfRequestEnded(provider, signal, cause);
  if (!(cause instanceof ProviderError)) throw cause;
  const label = PROVIDERS[provider].label;
  const error = new ProviderUnavailableError(provider, cause.message.replaceAll(key, label));
  error.cause = cause;
  throw error;
}

/** Turns a provider call ended by its deadline or by the client into a provider refusal.
 * @throws {ProviderUnavailableError} When the signal has ended the request.
 */
export function throwIfRequestEnded(
  provider: OrganizationProvider,
  signal: AbortSignal,
  cause: unknown,
): void {
  const reason = signal.aborted ? signal.reason : cause;
  const timedOut = reason instanceof DOMException && reason.name === 'TimeoutError';
  if (!timedOut && !signal.aborted) return;
  const label = PROVIDERS[provider].label;
  const error = new ProviderUnavailableError(
    provider,
    timedOut ? `${label} did not answer in 15 seconds.` : `${label} request was canceled.`,
  );
  error.cause = cause;
  throw error;
}
