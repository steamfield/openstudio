/**
 * Streams OpenAI Chat Completions for OpenAI, OpenRouter and custom endpoints.
 * The SDK handles transport; native deltas retain provider extension fields.
 */

import OpenAI from 'openai';
import type { Stream } from 'openai/streaming';
import {
  type ClientOptions,
  type ModelClient,
  type ModelInfo,
  ProviderError,
  type ProviderErrorKind,
  type TurnEvent,
  type TurnRequest,
} from '../model-client';
import type { ProviderProfile } from '../providers';
import { lowerTools } from '../schema-lowering';

type Fields = Record<string, unknown>;
type Stop = Extract<TurnEvent, { type: 'done' }>['stop'];

function fields(value: unknown): Fields {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
}

function mergeArray(previous: unknown, fragments: unknown[]): unknown[] {
  const entries = new Map<number, unknown>();
  if (Array.isArray(previous)) {
    for (const [position, entry] of previous.entries()) {
      const index = fields(entry).index;
      entries.set(typeof index === 'number' ? index : position, entry);
    }
  }
  for (const [position, fragment] of fragments.entries()) {
    const index = fields(fragment).index;
    const slot = typeof index === 'number' ? index : position;
    entries.set(slot, mergeValue('', entries.get(slot), fragment));
  }
  return [...entries].sort(([a], [b]) => a - b).map(([, entry]) => entry);
}

function mergeValue(name: string, previous: unknown, fragment: unknown): unknown {
  if (fragment === null && previous !== undefined) return previous;
  if (Array.isArray(fragment)) return mergeArray(previous, fragment);
  if (fragment !== null && typeof fragment === 'object') {
    return mergeDelta(fields(previous), fields(fragment));
  }
  if (typeof fragment === 'string' && !['role', 'id', 'type', 'format'].includes(name)) {
    return typeof previous === 'string' ? previous + fragment : fragment;
  }
  return fragment;
}

function mergeDelta(previous: Fields, delta: Fields): Fields {
  return {
    ...previous,
    ...Object.fromEntries(
      Object.entries(delta).map(([name, fragment]) => [
        name,
        mergeValue(name, previous[name], fragment),
      ]),
    ),
  };
}

function errorKind(status: number | undefined, error: Fields): ProviderErrorKind {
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
    (status !== undefined && status >= 500) ||
    /overloaded|server_error|provider_unavailable/i.test(discriminator)
  ) {
    return 'overloaded';
  }
  return status !== undefined ? 'badRequest' : 'network';
}

function providerFailure(cause: unknown, profile: ProviderProfile, signal: AbortSignal): never {
  signal.throwIfAborted();
  if (cause instanceof ProviderError) throw cause;
  const error = cause instanceof OpenAI.APIError ? fields(cause.error) : {};
  const status = cause instanceof OpenAI.APIError ? cause.status : undefined;
  const wireStatus = typeof error.code === 'number' ? error.code : status;
  const message =
    typeof error.message === 'string'
      ? error.message
      : cause instanceof Error
        ? cause.message
        : 'The provider request failed.';
  const failure = new ProviderError(errorKind(wireStatus, error), profile.id, message, status);
  failure.cause = cause;
  throw failure;
}

function requestBody(request: TurnRequest, profile: ProviderProfile): Fields {
  return {
    model: request.model,
    messages: [
      { role: 'system', content: request.system },
      ...request.messages.flatMap(({ message }) => (Array.isArray(message) ? message : [message])),
    ],
    tools: lowerTools(request.tools, 'openai').tools.map(({ name, description, input }) => ({
      type: 'function',
      function: { name, description, parameters: input },
    })),
    stream: true,
    stream_options: { include_usage: true },
    ...(profile.id === 'openai'
      ? { max_completion_tokens: request.maxTokens }
      : { max_tokens: request.maxTokens }),
  };
}

function stopReason(finish: unknown, assistant: Fields): Stop {
  if (!['stop', 'length', 'tool_calls', 'content_filter'].includes(String(finish))) {
    throw new Error('The provider stream ended without a recognized finish_reason.');
  }
  if (assistant.refusal || finish === 'content_filter') return 'refusal';
  if (finish === 'length') return 'maxTokens';
  if (finish === 'tool_calls') return 'toolCalls';
  return 'end';
}

function parseArguments(argumentsText: string): unknown {
  try {
    return JSON.parse(argumentsText);
  } catch (cause) {
    if (cause instanceof SyntaxError) return argumentsText;
    throw cause;
  }
}

function toolEvents(assistant: Fields): TurnEvent[] {
  if (!Array.isArray(assistant.tool_calls)) return [];
  return assistant.tool_calls.map((entry) => {
    const call = fields(entry);
    const fn = fields(call.function);
    if (
      typeof call.id !== 'string' ||
      typeof fn.name !== 'string' ||
      typeof fn.arguments !== 'string'
    ) {
      throw new Error('The provider stream returned an incomplete tool call.');
    }
    return { type: 'toolCall', id: call.id, name: fn.name, input: parseArguments(fn.arguments) };
  });
}

function nativeAssistant(assistant: Fields): Fields {
  if (!Array.isArray(assistant.tool_calls)) return assistant;
  return {
    ...assistant,
    tool_calls: assistant.tool_calls.map((entry) => {
      const { index: _index, ...call } = fields(entry);
      return call;
    }),
  };
}

function* completionEvents(
  assistant: Fields,
  finish: unknown,
  usage: Fields,
  profile: ProviderProfile,
  signal: AbortSignal,
): Iterable<TurnEvent> {
  const stop = stopReason(finish, assistant);
  if (stop !== 'refusal') {
    for (const event of toolEvents(assistant)) {
      signal.throwIfAborted();
      yield event;
    }
  }
  yield {
    type: 'usage',
    inputTokens: typeof usage.prompt_tokens === 'number' ? usage.prompt_tokens : 0,
    outputTokens: typeof usage.completion_tokens === 'number' ? usage.completion_tokens : 0,
    ...(typeof usage.cost === 'number' ? { costUsd: usage.cost } : {}),
  };
  signal.throwIfAborted();
  yield {
    type: 'done',
    stop,
    native: { provider: profile.id, message: nativeAssistant(assistant) },
  };
}

async function* streamTurn(
  sdk: OpenAI,
  profile: ProviderProfile,
  request: TurnRequest,
  signal: AbortSignal,
): AsyncIterable<TurnEvent> {
  try {
    signal.throwIfAborted();
    // The public SDK transport accepts native extension fields without narrowing the conversation.
    const stream = await sdk.post<Stream<unknown>>('/chat/completions', {
      body: requestBody(request, profile),
      stream: true,
      signal,
    });
    let assistant: Fields = { role: 'assistant', content: null };
    let finish: unknown;
    let usage: Fields = {};
    for await (const chunk of stream) {
      signal.throwIfAborted();
      const payload = fields(chunk);
      if (payload.usage) usage = fields(payload.usage);
      const choice = Array.isArray(payload.choices) ? fields(payload.choices[0]) : {};
      const delta = fields(choice.delta);
      assistant = mergeDelta(assistant, delta);
      if (choice.finish_reason != null) finish = choice.finish_reason;
      if (typeof delta.content === 'string' && delta.content)
        yield { type: 'text', delta: delta.content };
    }
    signal.throwIfAborted();
    yield* completionEvents(assistant, finish, usage, profile, signal);
  } catch (cause) {
    providerFailure(cause, profile, signal);
  }
}

function availableModels(payload: unknown, profile: ProviderProfile): ModelInfo[] {
  const models = fields(payload).data;
  if (!Array.isArray(models)) throw new Error('The provider model list is missing its data array.');
  return models
    .flatMap((entry): ModelInfo[] => {
      const model = fields(entry);
      if (typeof model.id !== 'string')
        throw new Error('The provider returned a model without an id.');
      const tested = profile.testedModels.includes(model.id);
      if (profile.id === 'openai' && !tested) return [];
      if (
        profile.id === 'openrouter' &&
        !(Array.isArray(model.supported_parameters) && model.supported_parameters.includes('tools'))
      )
        return [];
      return [
        {
          id: model.id,
          label: typeof model.name === 'string' ? model.name : model.id,
          tested: profile.id !== 'custom' && tested,
        },
      ];
    })
    .sort((a, b) => Number(b.tested) - Number(a.tested));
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
  const sdk = new OpenAI({
    apiKey: options.key,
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
      try {
        return availableModels(payload, profile);
      } catch (cause) {
        providerFailure(cause, profile, signal);
      }
    },
    streamTurn: (request, signal) => streamTurn(sdk, profile, request, signal),
    userMessage: (text) => ({ provider: profile.id, message: { role: 'user', content: text } }),
    toolResults: (results) => ({
      provider: profile.id,
      message: results.map(({ id, content }) => ({ role: 'tool', tool_call_id: id, content })),
    }),
  };
}
