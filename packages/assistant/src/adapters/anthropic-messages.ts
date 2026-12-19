/** Anthropic Messages transport, native content reconstruction and provider error mapping. */

import Anthropic from '@anthropic-ai/sdk';
import type { Stream } from '@anthropic-ai/sdk/core/streaming';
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
import {
  anthropicAssistantMessage,
  anthropicRequestBody,
  anthropicToolResults,
  anthropicUserMessage,
} from './anthropic-request';

type Block = { content: Record<string, unknown>; arguments?: string };
type TurnState = {
  blocks: Map<number, Block>;
  stop: unknown;
  started: boolean;
  finished: boolean;
  usage: Record<string, unknown>;
};

const STOP_REASONS = new Map<string, Extract<TurnEvent, { type: 'done' }>['stop']>([
  ['end_turn', 'end'],
  ['stop_sequence', 'end'],
  ['pause_turn', 'end'],
  ['tool_use', 'toolCalls'],
  ['max_tokens', 'maxTokens'],
  ['model_context_window_exceeded', 'maxTokens'],
  ['refusal', 'refusal'],
]);
const DELTA_FIELDS = new Map<unknown, string>([
  ['text_delta', 'text'],
  ['thinking_delta', 'thinking'],
  ['signature_delta', 'signature'],
]);
const ERROR_KINDS = new Map<unknown, ProviderErrorKind>([
  ['invalid_request_error', 'badRequest'],
  ['not_found_error', 'badRequest'],
  ['request_too_large', 'contextLength'],
  ['timeout_error', 'overloaded'],
  ['overloaded_error', 'overloaded'],
  ['api_error', 'overloaded'],
  ['rate_limit_error', 'rateLimit'],
  ['authentication_error', 'auth'],
  ['permission_error', 'auth'],
  ['billing_error', 'credit'],
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function networkFailure(message: string): ProviderError {
  return new ProviderError('network', 'anthropic', message);
}

function errorKind(status: number | undefined, type: unknown, message: string): ProviderErrorKind {
  if (status === 400 && /credit balance/i.test(message)) return 'credit';
  if (
    (status === 400 || type === 'invalid_request_error') &&
    /context.{0,30}(length|limit|exceed)|prompt.{0,20}too long/i.test(message)
  )
    return 'contextLength';
  const kind = ERROR_KINDS.get(type);
  if (kind) return kind;
  if (status === 401 || status === 403) return 'auth';
  if (status === 402) return 'credit';
  if (status === 429) return 'rateLimit';
  if (status === 413) return 'contextLength';
  if (status !== undefined && status >= 500) return 'overloaded';
  return status === undefined ? 'network' : 'badRequest';
}

function providerFailure(cause: unknown, signal: AbortSignal): ProviderError {
  signal.throwIfAborted();
  if (!(cause instanceof Anthropic.AnthropicError)) throw cause;
  const sdkError = cause instanceof Anthropic.APIError ? cause : undefined;
  let message = cause.message;
  if (sdkError)
    message =
      sdkError.apiMessage ??
      (sdkError.status === undefined
        ? 'Anthropic request failed.'
        : `Anthropic returned HTTP ${sdkError.status} without an error message.`);
  const failure = new ProviderError(
    errorKind(sdkError?.status, sdkError?.type, message),
    'anthropic',
    message,
    sdkError?.status,
  );
  failure.cause = cause;
  return failure;
}

async function* parsedEvents(
  stream: Stream<unknown>,
  signal: AbortSignal,
): AsyncGenerator<unknown> {
  try {
    yield* stream;
  } catch (cause) {
    signal.throwIfAborted();
    // Only the body reader runs here, so a TypeError is the connection dropping mid-stream. The
    // SDK wraps that TypeError in an APIConnectionError, so the original is the cause to keep.
    const dropped =
      cause instanceof TypeError
        ? cause
        : cause instanceof Anthropic.APIConnectionError && cause.cause instanceof TypeError
          ? cause.cause
          : undefined;
    const message =
      cause instanceof SyntaxError
        ? "Anthropic sent a stream event that isn't valid JSON."
        : dropped
          ? 'The provider response stream dropped.'
          : undefined;
    if (message === undefined) throw cause;
    const failure = networkFailure(message);
    failure.cause = dropped ?? cause;
    throw failure;
  }
}

function appendDelta(block: Block, delta: Record<string, unknown>): void {
  if (delta.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
    block.arguments = (block.arguments ?? '') + delta.partial_json;
    return;
  }
  const field = DELTA_FIELDS.get(delta.type);
  if (field && typeof delta[field] === 'string') {
    block.content[field] =
      field === 'signature' ? delta[field] : String(block.content[field] ?? '') + delta[field];
  }
  if (delta.type === 'citations_delta') {
    const citations = block.content.citations;
    block.content.citations = [...(Array.isArray(citations) ? citations : []), delta.citation];
  }
}

function acceptEvent(state: TurnState, event: Record<string, unknown>): void {
  if (event.type === 'message_start' && isRecord(event.message)) {
    state.started = true;
    if (isRecord(event.message.usage)) state.usage = { ...event.message.usage };
  }
  if (
    event.type === 'content_block_start' &&
    typeof event.index === 'number' &&
    isRecord(event.content_block)
  )
    state.blocks.set(event.index, { content: structuredClone(event.content_block) });
  if (
    event.type === 'content_block_delta' &&
    typeof event.index === 'number' &&
    isRecord(event.delta)
  ) {
    const block = state.blocks.get(event.index);
    if (!block) throw networkFailure('Anthropic sent a delta without a content block.');
    appendDelta(block, event.delta);
  }
  if (event.type === 'message_delta' && isRecord(event.delta)) {
    state.stop = event.delta.stop_reason ?? state.stop;
    if (isRecord(event.usage)) {
      for (const [field, count] of Object.entries(event.usage)) {
        if (typeof count === 'number') state.usage[field] = count;
      }
    }
  }
  if (event.type === 'message_stop') state.finished = true;
}

function toolInput(argumentsJson: string): unknown {
  if (!argumentsJson.trim()) return {};
  try {
    return JSON.parse(argumentsJson);
  } catch {
    // The loop sends malformed arguments back as a tool error so the model can correct them.
    return argumentsJson;
  }
}

function toolCalls(blocks: readonly Block[]): TurnEvent[] {
  const calls: TurnEvent[] = [];
  for (const block of blocks) {
    if (block.content.type !== 'tool_use') continue;
    const { id, name } = block.content;
    if (typeof id !== 'string' || typeof name !== 'string')
      throw networkFailure('Anthropic sent a tool call without its id or name.');
    const input = block.arguments === undefined ? block.content.input : toolInput(block.arguments);
    block.content.input = isRecord(input) ? input : {};
    calls.push({ type: 'toolCall', id, name, input });
  }
  return calls;
}

function* finishTurn(state: TurnState): Generator<TurnEvent> {
  if (!state.started || !state.finished || typeof state.stop !== 'string')
    throw networkFailure('Anthropic stream closed before the completed message.');
  const blocks = [...state.blocks.entries()].sort(([a], [b]) => a - b).map(([, block]) => block);
  const calls = toolCalls(blocks);
  const stop = STOP_REASONS.get(state.stop);
  if (!stop) throw networkFailure('Anthropic sent an unknown stop reason.');
  if (stop !== 'refusal' && stop !== 'maxTokens') yield* calls;
  const content = blocks
    .map(({ content }) => content)
    .filter(
      (block) =>
        block.type !== 'text' || typeof block.text !== 'string' || block.text.trim().length > 0,
    );
  if (!content.length) content.push({ type: 'text', text: '(no reply)' });
  const tokens = (key: string) => (typeof state.usage[key] === 'number' ? state.usage[key] : 0);
  yield {
    type: 'usage',
    inputTokens:
      tokens('input_tokens') +
      tokens('cache_creation_input_tokens') +
      tokens('cache_read_input_tokens'),
    outputTokens: tokens('output_tokens'),
  };
  yield {
    type: 'done',
    stop,
    native: {
      provider: 'anthropic',
      message: { role: 'assistant', content },
    },
  };
}

async function* streamTurn(
  sdk: Anthropic,
  request: TurnRequest,
  signal: AbortSignal,
): AsyncGenerator<TurnEvent> {
  const state: TurnState = {
    blocks: new Map(),
    stop: null,
    started: false,
    finished: false,
    usage: {},
  };
  try {
    signal.throwIfAborted();
    // The SDK's public raw request API keeps opaque native messages and lowered schemas intact.
    const stream = await sdk.post<Stream<unknown>>('/v1/messages', {
      signal,
      stream: true,
      body: anthropicRequestBody(request),
    });
    for await (const event of parsedEvents(stream, signal)) {
      signal.throwIfAborted();
      if (!isRecord(event)) throw networkFailure('Anthropic sent a non-object stream event.');
      acceptEvent(state, event);
      if (
        event.type === 'content_block_delta' &&
        isRecord(event.delta) &&
        event.delta.type === 'text_delta' &&
        typeof event.delta.text === 'string'
      )
        yield { type: 'text', delta: event.delta.text };
      if (state.finished) break;
    }
    signal.throwIfAborted();
    for (const event of finishTurn(state)) {
      signal.throwIfAborted();
      yield event;
    }
  } catch (cause) {
    throw providerFailure(cause, signal);
  }
}

/**
 * Creates an Anthropic client with header-only credentials and direct browser access.
 * @throws {ProviderError} Returned methods reject provider and transport failures.
 * @throws {DOMException} Returned async methods rethrow an aborted signal's reason.
 */
export function createAnthropicClient(
  profile: ProviderProfile,
  options: ClientOptions,
): ModelClient {
  const sdk = new Anthropic({
    apiKey: options.key,
    authToken: null,
    webhookKey: null,
    baseURL: options.baseUrl ?? profile.baseUrl,
    dangerouslyAllowBrowser: true,
    maxRetries: 0,
    logLevel: 'off',
    // SDK 1.x defaults to Bearer auth; this wire format uses only x-api-key.
    defaultHeaders: { 'x-api-key': options.key, Authorization: null },
  });
  return {
    provider: 'anthropic',
    async checkKey(signal) {
      try {
        signal.throwIfAborted();
        await sdk.models.list({}, { signal });
        signal.throwIfAborted();
      } catch (cause) {
        throw providerFailure(cause, signal);
      }
    },
    async listModels(signal) {
      try {
        signal.throwIfAborted();
        const available = new Map<string, ModelInfo>();
        for await (const model of sdk.models.list({}, { signal })) {
          signal.throwIfAborted();
          available.set(model.id, {
            id: model.id,
            label: model.display_name ?? model.id,
            tested: true,
            ...(isTokenCeiling(model.max_tokens) ? { maxOutputTokens: model.max_tokens } : {}),
          });
        }
        signal.throwIfAborted();
        return profile.testedModels.flatMap((id) => available.get(id) ?? []);
      } catch (cause) {
        throw providerFailure(cause, signal);
      }
    },
    streamTurn: (request, signal) => streamTurn(sdk, request, signal),
    userMessage: anthropicUserMessage,
    assistantMessage: anthropicAssistantMessage,
    toolResults: (results) => anthropicToolResults(results),
  };
}
