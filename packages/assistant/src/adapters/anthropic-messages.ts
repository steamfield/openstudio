/** Anthropic Messages transport, native content reconstruction and provider error mapping. */

import Anthropic from '@anthropic-ai/sdk';
import type { Stream } from '@anthropic-ai/sdk/core/streaming';
import {
  type ClientOptions,
  type ModelClient,
  ProviderError,
  type ProviderErrorKind,
  type TurnEvent,
  type TurnRequest,
} from '../model-client';
import type { ProviderProfile } from '../providers';
import { lowerTools } from '../schema-lowering';

type Block = { content: Record<string, unknown>; arguments?: string };
type TurnState = {
  blocks: Map<number, Block>;
  stop: unknown;
  started: boolean;
  finished: boolean;
  usage: Record<string, unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function networkFailure(message: string): ProviderError {
  return new ProviderError('network', 'anthropic', message);
}

function errorKind(status: number | undefined, type: unknown, message: string): ProviderErrorKind {
  if (
    status === 401 ||
    status === 403 ||
    type === 'authentication_error' ||
    type === 'permission_error'
  )
    return 'auth';
  if (status === 402 || type === 'billing_error') return 'credit';
  if (status === 429 || type === 'rate_limit_error') return 'rateLimit';
  if (status === 413 || /context.{0,30}(length|limit|exceed)|prompt.{0,20}too long/i.test(message))
    return 'contextLength';
  if (
    (status !== undefined && status >= 500) ||
    type === 'overloaded_error' ||
    type === 'api_error'
  )
    return 'overloaded';
  return status === undefined ? 'network' : 'badRequest';
}

function providerFailure(cause: unknown, signal: AbortSignal): ProviderError {
  signal.throwIfAborted();
  if (cause instanceof ProviderError) return cause;
  const sdkError = cause instanceof Anthropic.APIError ? cause : undefined;
  const message =
    sdkError?.apiMessage ?? (cause instanceof Error ? cause.message : 'Anthropic request failed.');
  const failure = new ProviderError(
    errorKind(sdkError?.status, sdkError?.type, message),
    'anthropic',
    message,
    sdkError?.status,
  );
  failure.cause = cause;
  return failure;
}

function appendDelta(block: Block, delta: Record<string, unknown>): void {
  if (delta.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
    block.arguments = (block.arguments ?? '') + delta.partial_json;
    return;
  }
  const field =
    delta.type === 'text_delta'
      ? 'text'
      : delta.type === 'thinking_delta'
        ? 'thinking'
        : delta.type === 'signature_delta'
          ? 'signature'
          : undefined;
  if (field && typeof delta[field] === 'string') {
    block.content[field] = String(block.content[field] ?? '') + delta[field];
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
    if (isRecord(event.usage)) Object.assign(state.usage, event.usage);
  }
  if (event.type === 'message_stop') state.finished = true;
}

function toolInput(argumentsJson: string): unknown {
  try {
    return JSON.parse(argumentsJson);
  } catch (cause) {
    if (!(cause instanceof SyntaxError)) throw cause;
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
  const stop =
    state.stop === 'refusal'
      ? 'refusal'
      : state.stop === 'tool_use'
        ? 'toolCalls'
        : state.stop === 'max_tokens'
          ? 'maxTokens'
          : 'end';
  if (stop !== 'refusal') yield* calls;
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
      message: { role: 'assistant', content: blocks.map(({ content }) => content) },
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
      body: {
        model: request.model,
        max_tokens: request.maxTokens,
        system: request.system,
        stream: true,
        messages: request.messages.map(({ message }) => message),
        tools: lowerTools(request.tools, 'anthropic').tools.map(({ name, description, input }) => ({
          name,
          description,
          input_schema: input,
        })),
      },
    });
    for await (const event of stream) {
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
        const available = new Map<string, string>();
        for await (const model of sdk.models.list({}, { signal })) {
          signal.throwIfAborted();
          available.set(model.id, model.display_name);
        }
        signal.throwIfAborted();
        return profile.testedModels
          .filter((id) => available.has(id))
          .map((id) => ({ id, label: available.get(id) ?? id, tested: true }));
      } catch (cause) {
        throw providerFailure(cause, signal);
      }
    },
    streamTurn: (request, signal) => streamTurn(sdk, request, signal),
    userMessage: (text) => ({ provider: 'anthropic', message: { role: 'user', content: text } }),
    toolResults: (results) => ({
      provider: 'anthropic',
      message: {
        role: 'user',
        content: results.map(({ id, content, isError }) => ({
          type: 'tool_result',
          tool_use_id: id,
          content,
          is_error: isError,
        })),
      },
    }),
  };
}
