/**
 * Provider identifiers shared across the assistant adapters, key vault and editor UI.
 */

/** Every provider id the assistant supports, in display order. */
export const PROVIDER_IDS = ['openrouter', 'openai', 'anthropic', 'gemini', 'custom'] as const;

/** Identifier of a model provider the assistant can talk to. */
export type ProviderId = (typeof PROVIDER_IDS)[number];
