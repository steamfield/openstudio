/** The assistant's error and ending copy, mapped from RFC 19's Errors table. */

import { REPLY_LIMITS, type ReplyEnding } from '@openstudio/assistant/loop';
import { ProviderError, type ProviderId } from '@openstudio/assistant/model-client';
import { PROVIDERS } from '@openstudio/assistant/providers';
import { KeyStorageError } from './keys/vault';

/** Sentence shown in place of a reply after an unexpected adapter or loop failure. */
export const UNEXPECTED_REPLY_COPY =
  'The assistant stopped unexpectedly. Your chart is as it was before this reply.';

const STOPPED_COPY = 'Stopped. The changes made before that are kept as one step you can undo.';
const REFUSED_COPY = 'The model declined this request. Rephrase it, or make the change by hand.';
const CONTEXT_LENGTH_COPY =
  'This request is too large for the model. Turn off rows, or choose a larger model.';
const FAILED_FALLBACK_COPY =
  'The assistant could not complete this change. Your chart is as it was before this reply.';

function quoteSentence(text: string): string {
  const trimmed = text.trim();
  return /[.!?]$/.test(trimmed) ? `“${trimmed}”` : `“${trimmed}”.`;
}

function hostFromUrl(baseUrl?: string): string | undefined {
  const trimmed = baseUrl?.trim();
  if (!trimmed) return undefined;
  try {
    return new URL(trimmed).host || trimmed;
  } catch {
    return trimmed;
  }
}

function providerErrorCopy(error: ProviderError, label: string): string {
  switch (error.kind) {
    case 'auth':
      return `${label} no longer accepts this key. Sign in again or paste a new key.`;
    case 'credit':
      return `${label} declined the request: out of credit. Add credit or choose another model.`;
    case 'rateLimit':
      return `${label} declined the request: rate limited. Try again in a minute, or choose another model.`;
    case 'overloaded':
    case 'network':
      return `${label} is not answering right now. Try again in a minute, or choose another model.`;
    case 'contextLength':
      return CONTEXT_LENGTH_COPY;
    case 'badRequest':
      return `${label} declined the request. Try again, or choose another model.`;
  }
}

function limitCopy(which: 'toolCalls' | 'turns' | 'maxTokens'): string {
  if (which === 'toolCalls') {
    return `Stopped after ${REPLY_LIMITS.toolCalls} edits. The changes made before that are kept as one step you can undo.`;
  }
  if (which === 'turns') {
    return `Stopped after ${REPLY_LIMITS.turns} steps. The changes made before that are kept as one step you can undo.`;
  }
  return 'The reply reached its length limit. Ask the assistant to continue, or undo the changes made so far.';
}

/**
 * Returns the sentence shown for a reply ending, or undefined when the reply finished normally.
 * @throws Never.
 */
export function endingCopy(ending: ReplyEnding, provider: ProviderId): string | undefined {
  const label = PROVIDERS[provider].label;
  switch (ending.kind) {
    case 'done':
      return undefined;
    case 'stopped':
      return STOPPED_COPY;
    case 'refused':
      return REFUSED_COPY;
    case 'failed':
      return ending.message.trim() || FAILED_FALLBACK_COPY;
    case 'limit':
      return limitCopy(ending.which);
    case 'providerError':
      return providerErrorCopy(ending.error, label);
  }
}

/**
 * Returns the setup card's message for a failed provider connection.
 * @throws Never.
 */
export function connectCopy(error: unknown, provider: ProviderId, baseUrl?: string): string {
  const label = PROVIDERS[provider].label;
  if (error instanceof KeyStorageError) return error.message;
  if (error instanceof ProviderError) {
    if (error.kind === 'auth') {
      const detail = error.message.trim();
      return detail
        ? `${label} refused this key: ${quoteSentence(detail)} Check that you copied all of it.`
        : `${label} refused this key. Check that you copied all of it.`;
    }
    if (error.kind === 'network') {
      if (provider === 'custom' || baseUrl?.trim()) {
        const host = hostFromUrl(baseUrl) ?? label;
        return `${host} did not answer this page. It may not be running, or it turns away requests from web pages. For Ollama, add this site to OLLAMA_ORIGINS. In LM Studio, turn on CORS in the server settings.`;
      }
      return `${label} is not answering right now. Try again in a minute, or choose another model.`;
    }
    if (error.kind === 'badRequest') {
      const detail = error.message.trim();
      return detail
        ? `${label} refused this connection: ${quoteSentence(detail)} Check the base URL and model name.`
        : `${label} declined this connection request.`;
    }
    return providerErrorCopy(error, label);
  }
  return `Could not connect to ${label}. Try again.`;
}
