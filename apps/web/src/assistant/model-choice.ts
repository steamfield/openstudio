/** Remembers the author's model choice separately for each provider. */
import type { ProviderId } from '@openstudio/assistant/model-client';

import type { Connection } from './assistant-session';

const MODEL_CHOICE_KEY = 'openstudio.assistant.modelChoice';

function readChoices(): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(MODEL_CHOICE_KEY) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value))
      : {};
  } catch {
    return {};
  }
}

/** Reads a provider's choice; unreadable storage counts as no choice. */
export function readModelChoice(provider: ProviderId): string | undefined {
  const choice = readChoices()[provider];
  return typeof choice === 'string' ? choice : undefined;
}

/** Stores a provider's choice; refused storage leaves it remembered only in this page. */
export function writeModelChoice(provider: ProviderId, model: string): void {
  try {
    localStorage.setItem(MODEL_CHOICE_KEY, JSON.stringify({ ...readChoices(), [provider]: model }));
  } catch {
    // Storage is optional for remembering the choice across page loads.
  }
}

/** The preview and all reply modes use the same catalog entry. */
export function outputCeiling(connection: Connection) {
  if (connection.state === 'connected')
    return connection.models.find((model) => model.id === connection.model)?.maxOutputTokens;
}
