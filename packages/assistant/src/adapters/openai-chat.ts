/**
 * Streams OpenAI Chat Completions for OpenAI, OpenRouter and custom endpoints.
 * The SDK handles transport and still reads OPENAI_CUSTOM_HEADERS from the environment.
 */

import OpenAI, { type APIError } from 'openai';
import type { Stream } from 'openai/streaming';
import {
  type ClientOptions,
  isTokenCeiling,
  type ModelClient,
  type ModelInfo,
  ProviderError,
  type ProviderErrorKind,
  type TurnEvent,
  type TurnRequest,
} from '../model-client';
import type { ProviderProfile } from '../providers';
import { chatText, completionEvents, type Fields, fields, mergeDelta } from './openai-chat-message';
import {
  openAIChatAssistantMessage,
  openAIChatRequestBody,
  openAIChatToolResults,
  openAIChatUserMessage,
} from './openai-chat-request';

function errorKind(
  status: number | undefined,
  error: Fields,
  profile: ProviderProfile,
): ProviderErrorKind {
  if (
    status === 403 &&
    (isModerationError(error, profile) || error.code === 'unsupported_country_region_territory')
  )
    return 'badRequest';
  const discriminator = `${error.code ?? ''} ${error.type ?? ''} ${error.message ?? ''}`;
  if (
    status === 401 ||
    status === 403 ||
    /invalid_api_key|authentication_error/i.test(discriminator)
  )
    return 'auth';
  if (status === 402 || /insufficient_quota|insufficient_credit/i.test(discriminator))
    return 'credit';
  if (status === 429 || /rate_limit/i.test(discriminator)) return 'rateLimit';
  if (
    status === 413 ||
    /context.{0,30}(length|long|exceed)|prompt.{0,30}(long|exceed)/i.test(discriminator)
  ) {
    return 'contextLength';
  }
  if (
    status === 408 ||
    (status !== undefined && status >= 500) ||
    /overloaded|server_error|provider_unavailable/i.test(discriminator)
  ) {
    return 'overloaded';
  }
  return status !== undefined ? 'badRequest' : 'network';
}

function isModerationError(error: Fields, profile: ProviderProfile): boolean {
  const metadata = fields(error.metadata);
  return (
    profile.id === 'openrouter' &&
    (Array.isArray(metadata.reasons) || typeof metadata.flagged_input === 'string')
  );
}

function moderationFailure(cause: unknown, profile: ProviderProfile): cause is APIError {
  if (!(cause instanceof OpenAI.APIError)) return false;
  const error = fields(cause.error);
  return (cause.status === 403 || error.code === 403) && isModerationError(error, profile);
}

function errorMessage(payload: unknown, status?: number, detail?: unknown): string {
  const error = fields(payload);
  if (typeof error.message === 'string') return error.message;
  if (typeof payload === 'string') return payload;
  if (typeof detail === 'string') return detail;
  return status === undefined
    ? 'The provider connection failed.'
    : `The endpoint answered HTTP ${status}.`;
}

class ChatSDK extends OpenAI {
  protected override makeStatusError(
    status: number,
    payload: unknown,
    _message: string | undefined,
    headers: Headers,
  ) {
    const envelope = fields(payload);
    // Preserve custom endpoint detail messages before the SDK unwraps error envelopes.
    const error = {
      ...fields(envelope.error),
      message: errorMessage(envelope.error, status, envelope.detail),
    };
    return super.makeStatusError(status, { error }, undefined, headers);
  }
}

function providerFailure(cause: unknown, profile: ProviderProfile, signal: AbortSignal): never {
  signal.throwIfAborted();
  if (cause instanceof ProviderError) throw cause;
  const streamJSONError =
    cause instanceof SyntaxError &&
    cause.message === 'Error reading response: malformed server-sent event JSON.';
  if (!(cause instanceof OpenAI.OpenAIError) && !streamJSONError) throw cause;
  const payload = cause instanceof OpenAI.APIError ? cause.error : undefined;
  const error = fields(payload);
  const status = cause instanceof OpenAI.APIError ? cause.status : undefined;
  const wireStatus = typeof error.code === 'number' ? error.code : status;
  const message = streamJSONError
    ? 'The provider sent malformed stream JSON.'
    : errorMessage(payload, status);
  const failure = new ProviderError(
    errorKind(wireStatus, error, profile),
    profile.id,
    message,
    status,
  );
  failure.cause = cause;
  throw failure;
}

async function* transportChunks(
  stream: Stream<unknown>,
  profile: ProviderProfile,
  signal: AbortSignal,
): AsyncGenerator<unknown> {
  try {
    yield* stream;
  } catch (cause) {
    signal.throwIfAborted();
    if (!(cause instanceof TypeError)) throw cause;
    const failure = new ProviderError(
      'network',
      profile.id,
      'The provider response stream dropped.',
    );
    failure.cause = cause;
    throw failure;
  }
}

function* checkedEvents(events: TurnEvent[], signal: AbortSignal): Iterable<TurnEvent> {
  for (const event of events) {
    signal.throwIfAborted();
    yield event;
  }
}

async function* streamTurn(
  sdk: OpenAI,
  profile: ProviderProfile,
  request: TurnRequest,
  signal: AbortSignal,
): AsyncIterable<TurnEvent> {
  const body = openAIChatRequestBody(request, profile.id);
  let hasOutput = false;
  try {
    signal.throwIfAborted();
    // create's parameter types reject reasoning_details/reasoning on assistant messages.
    // post sends the native messages unchanged.
    const stream = await sdk.post<Stream<unknown>>('/chat/completions', {
      body,
      stream: true,
      signal,
    });
    const text = chatText(profile.id);
    let assistant: Fields = { role: 'assistant', content: null };
    let finish: unknown;
    let usage: Fields = {};
    for await (const chunk of transportChunks(stream, profile, signal)) {
      signal.throwIfAborted();
      const payload = fields(chunk);
      if (payload.usage) usage = fields(payload.usage);
      const choice = Array.isArray(payload.choices) ? fields(payload.choices[0]) : {};
      const delta = fields(choice.delta);
      hasOutput ||= Object.entries(delta).some(
        ([name, value]) => name !== 'role' && value != null && value !== '',
      );
      if (typeof delta.content === 'string' && delta.content) {
        const hasCalls = [delta.tool_calls, assistant.tool_calls].some(
          (calls) => Array.isArray(calls) && calls.length > 0,
        );
        delta.content = text.push(delta.content, hasCalls);
      }
      assistant = mergeDelta(assistant, delta);
      if (choice.finish_reason != null) finish = choice.finish_reason;
      if (typeof delta.content === 'string' && delta.content)
        yield { type: 'text', delta: delta.content };
    }
    signal.throwIfAborted();
    const tail = text.finish();
    if (tail) {
      assistant = mergeDelta(assistant, { content: tail });
      yield { type: 'text', delta: tail };
    }
    yield* checkedEvents(completionEvents(assistant, finish, usage, profile.id), signal);
  } catch (cause) {
    signal.throwIfAborted();
    if (!hasOutput && moderationFailure(cause, profile)) {
      const refusal = errorMessage(cause.error, cause.status);
      yield* checkedEvents(
        completionEvents(
          { role: 'assistant', content: null, refusal },
          'content_filter',
          {},
          profile.id,
        ),
        signal,
      );
      return;
    }
    providerFailure(cause, profile, signal);
  }
}

const MIN_CONTEXT_LENGTH = 32000;

/**
 * Whether an OpenRouter catalog entry suits an interactive chart-editing assistant.
 * Refused: models without tool support; `:batch` ids (async batch endpoints); entries with an
 * `expiration_date` (being retired); routers that pick a model for you (`openrouter/*` and
 * ids whose model part ends in `-router`; `~` aliases are not routers); models whose output is
 * not text only (image or audio); and contexts under 32000 tokens.
 */
function isOpenRouterChatFit(model: Fields, id: string): boolean {
  if (!(Array.isArray(model.supported_parameters) && model.supported_parameters.includes('tools')))
    return false;
  if (id.endsWith(':batch')) return false;
  if (model.expiration_date != null) return false;
  if (
    id.startsWith('openrouter/') ||
    (id.split('/').pop() ?? '').replace(/:.*$/, '').endsWith('-router')
  )
    return false;
  const outputs = fields(model.architecture).output_modalities;
  if (Array.isArray(outputs) && !(outputs.length === 1 && outputs[0] === 'text')) return false;
  const contextLength = model.context_length;
  return !(typeof contextLength === 'number' && contextLength < MIN_CONTEXT_LENGTH);
}

function availableModels(payload: unknown, profile: ProviderProfile): ModelInfo[] {
  const models = fields(payload).data;
  if (!Array.isArray(models))
    throw new ProviderError(
      'network',
      profile.id,
      'The provider model list is missing its data array.',
    );
  return models
    .flatMap((entry): ModelInfo[] => {
      const model = fields(entry);
      if (typeof model.id !== 'string')
        throw new ProviderError(
          'network',
          profile.id,
          'The provider returned a model without an id.',
        );
      const tested = profile.testedModels.includes(model.id);
      if (profile.id === 'openai' && !tested) return [];
      if (profile.id === 'openrouter' && !isOpenRouterChatFit(model, model.id)) return [];
      const contextLength = model.context_length;
      const maxOutputTokens = fields(model.top_provider).max_completion_tokens;
      const pricing = perMillion(model.pricing);
      return [
        {
          id: model.id,
          label: typeof model.name === 'string' ? model.name : model.id,
          tested: profile.id !== 'custom' && tested,
          ...(profile.suggestedModels.includes(model.id) ? { suggested: true } : {}),
          ...(typeof contextLength === 'number' && contextLength > 0 ? { contextLength } : {}),
          ...(isTokenCeiling(maxOutputTokens) ? { maxOutputTokens } : {}),
          ...(pricing ? { pricing } : {}),
        },
      ];
    })
    .sort((a, b) => Number(b.tested) - Number(a.tested));
}

/**
 * Reads OpenRouter's per-token price strings as dollars per million tokens.
 * Router entries list negative prices for "varies", which read as unknown.
 */
function perMillion(value: unknown): ModelInfo['pricing'] {
  const pricing = fields(value);
  const input = Number(pricing.prompt);
  const output = Number(pricing.completion);
  // Number('') is 0, so a blank price would read as free.
  if (
    typeof pricing.prompt !== 'string' ||
    typeof pricing.completion !== 'string' ||
    !pricing.prompt.trim() ||
    !pricing.completion.trim()
  )
    return undefined;
  if (!Number.isFinite(input) || !Number.isFinite(output) || input < 0 || output < 0)
    return undefined;
  // Rounded to a ten-thousandth of a dollar so float noise never reaches the label.
  return { input: Math.round(input * 1e10) / 1e4, output: Math.round(output * 1e10) / 1e4 };
}

async function getPayload(
  sdk: OpenAI,
  profile: ProviderProfile,
  path: string,
  signal: AbortSignal,
) {
  try {
    signal.throwIfAborted();
    const payload = await sdk.get<unknown>(path, { signal });
    signal.throwIfAborted();
    return payload;
  } catch (cause) {
    providerFailure(cause, profile, signal);
  }
}

/**
 * Creates a ModelClient using the official OpenAI SDK with retries disabled.
 * @throws {ProviderError} When a custom endpoint has no base URL.
 */
export function createOpenAIChatClient(
  profile: ProviderProfile,
  options: ClientOptions,
): ModelClient {
  const baseURL = options.baseUrl?.trim() || profile.baseUrl;
  if (!baseURL)
    throw new ProviderError('badRequest', profile.id, 'A custom endpoint needs a base URL.');
  const sdk = new ChatSDK({
    apiKey: options.key || 'keyless-custom-endpoint',
    defaultHeaders: profile.id === 'custom' && !options.key ? { Authorization: null } : undefined,
    adminAPIKey: null,
    webhookSecret: null,
    organization: null,
    project: null,
    logLevel: 'warn',
    baseURL,
    maxRetries: 0,
    dangerouslyAllowBrowser: true,
    fetch: globalThis.fetch,
  });
  return {
    provider: profile.id,
    async checkKey(signal) {
      await getPayload(sdk, profile, profile.id === 'openrouter' ? '/key' : '/models', signal);
    },
    async listModels(signal) {
      const payload = await getPayload(sdk, profile, '/models', signal);
      return availableModels(payload, profile);
    },
    streamTurn: (request, signal) => streamTurn(sdk, profile, request, signal),
    userMessage: (text) => openAIChatUserMessage(profile.id, text),
    assistantMessage: (text) => openAIChatAssistantMessage(profile.id, text),
    toolResults: (results) => openAIChatToolResults(profile.id, results),
  };
}
