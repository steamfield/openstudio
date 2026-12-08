/** Maps expected assistant policy and credential refusals to safe API errors. */

import { PROVIDERS } from '@openstudio/assistant/providers';
import type { OrganizationProvider } from '@openstudio/assistant/proxy-wire';
import { AppError } from '../errors';

/** Refuses turns while the server assistant is unavailable by policy. */
export class AssistantOffError extends Error {
  /** Creates a refusal with a sentence suitable for members. */
  constructor(message = 'The assistant is turned off on this server. Ask an admin to turn it on.') {
    super(message);
    this.name = 'AssistantOffError';
  }
}
/** Refuses a model outside the organization's allowlist. */
export class ModelNotAllowedError extends Error {
  /** Identifies the requested model. */
  constructor(readonly model: string) {
    super(`This server doesn't offer ${model}. Choose another model.`);
    this.name = 'ModelNotAllowedError';
  }
}
/** Refuses a turn after a member has spent their weekly allowance. */
export class OverLimitError extends Error {
  /** Records the allowance and its next reset. */
  constructor(
    readonly limitMicros: number,
    readonly resetsAt: number,
  ) {
    super(
      `You've reached your weekly assistant limit of $${(limitMicros / 1_000_000).toFixed(2)}. It resets Monday at 00:00 UTC.`,
    );
    this.name = 'OverLimitError';
  }
}
/** Reports a stored credential that cannot be decrypted. */
export class KeyUnreadableError extends Error {
  /** Identifies the provider whose key must be entered again. */
  constructor(readonly provider: OrganizationProvider) {
    super(
      `The server can't read its ${PROVIDERS[provider].label} key. Ask an admin to enter it again.`,
    );
    this.name = 'KeyUnreadableError';
  }
}
/** Reports an expected failure contacting a provider. */
export class ProviderUnavailableError extends Error {
  /** Preserves the provider's safe refusal sentence. */
  constructor(
    readonly provider: OrganizationProvider,
    message: string,
  ) {
    super(message);
    this.name = 'ProviderUnavailableError';
  }
}
/** Identifies a field an administrator must correct. */
export class AssistantInputError extends Error {
  /** Preserves a field-specific corrective sentence. */
  constructor(
    readonly field:
      | 'key'
      | 'defaultModel'
      | 'defaultWeeklyLimitUsd'
      | 'weeklyUsd'
      | 'models'
      | 'week',
    message: string,
  ) {
    super(message);
    this.name = 'AssistantInputError';
  }
}
/** Converts an assistant refusal, preserving its own sentence and field issue. */
export function assistantFailure(error: unknown): AppError | null {
  if (error instanceof AssistantOffError)
    return new AppError('assistant_off', undefined, error.message);
  if (error instanceof ModelNotAllowedError)
    return new AppError(
      'model_not_allowed',
      [{ path: 'json.request.model', message: error.message }],
      error.message,
    );
  if (error instanceof OverLimitError) return new AppError('over_limit', undefined, error.message);
  if (error instanceof TooManyTurnsError)
    return new AppError('too_many_turns', undefined, error.message);
  if (error instanceof KeyUnreadableError)
    return new AppError('key_unreadable', undefined, error.message);
  if (error instanceof ProviderUnavailableError)
    return new AppError('provider_unavailable', undefined, error.message);
  if (error instanceof AssistantInputError)
    return new AppError(
      'invalid_input',
      [{ path: error.field, message: error.message }],
      error.message,
    );
  return null;
}

/** Refuses another answer while a member already has two turns in flight. */
export class TooManyTurnsError extends Error {
  /** Creates the safe refusal shown before a third provider request can start. */
  constructor() {
    super('You have two answers running. Wait for one to finish.');
    this.name = 'TooManyTurnsError';
  }
}
