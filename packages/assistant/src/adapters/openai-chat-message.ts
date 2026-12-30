/** Reassembles provider-native Chat Completions deltas without transport or SDK state. */

import { ProviderError, type ProviderId, type TurnEvent } from '../model-client';

/** Native message or stream payload fields, including provider extensions. */
export type Fields = Record<string, unknown>;
type Stop = Extract<TurnEvent, { type: 'done' }>['stop'];

/** Reads object fields from an optional native payload. */
export function fields(value: unknown): Fields {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
}

function completeArguments(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try {
    JSON.parse(value);
    return true;
  } catch (cause) {
    if (!(cause instanceof SyntaxError)) throw cause;
    return false;
  }
}

function mergeArray(previous: unknown, fragments: unknown[]): unknown[] {
  const entries = new Map<number, unknown>();
  if (Array.isArray(previous)) {
    for (const [position, entry] of previous.entries()) {
      const index = fields(entry).index;
      entries.set(typeof index === 'number' ? index : position, entry);
    }
  }
  for (const fragment of fragments) {
    const { index, id } = fields(fragment);
    const lastSlot = [...entries.keys()].at(-1) ?? 0;
    const previous = fields(entries.get(lastSlot));
    const hasId = typeof id === 'string' && Boolean(id.trim());
    const name = fields(fields(fragment).function).name;
    const previousFunction = fields(previous.function);
    const previousHasId = typeof previous.id === 'string' && Boolean(previous.id.trim());
    const newEntry = hasId
      ? id !== previous.id
      : !previousHasId &&
        typeof name === 'string' &&
        Boolean(name.trim()) &&
        typeof previousFunction.name === 'string' &&
        Boolean(previousFunction.name.trim()) &&
        (name !== previousFunction.name || completeArguments(previousFunction.arguments));
    const slot =
      typeof index === 'number'
        ? index
        : newEntry && entries.size
          ? Math.max(...entries.keys()) + 1
          : lastSlot;
    entries.set(slot, mergeValue('', entries.get(slot), fragment));
  }
  return [...entries].sort(([a], [b]) => a - b).map(([, entry]) => entry);
}

function mergeValue(name: string, previous: unknown, fragment: unknown): unknown {
  if (
    previous !== undefined &&
    (fragment === null || (fragment === '' && ['id', 'name', 'type', 'role'].includes(name)))
  )
    return previous;
  if (Array.isArray(fragment)) return mergeArray(previous, fragment);
  if (fragment !== null && typeof fragment === 'object') {
    return mergeDelta(fields(previous), fields(fragment));
  }
  if (
    typeof fragment === 'string' &&
    [
      'arguments',
      'content',
      'refusal',
      'text',
      'reasoning',
      'reasoning_content',
      'summary',
      'signature',
      'data',
    ].includes(name)
  ) {
    return typeof previous === 'string' ? previous + fragment : fragment;
  }
  return fragment;
}

/** Combines native message fragments without dropping provider extension fields. */
export function mergeDelta(previous: Fields, delta: Fields): Fields {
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

/**
 * Classifies a completed turn, refusing streams with no finish reason.
 * @throws {ProviderError} When truncated, or when OpenRouter reports an error finish.
 */
export function stopReason(finish: unknown, assistant: Fields, provider: ProviderId): Stop {
  if (finish == null) {
    throw new ProviderError(
      'network',
      provider,
      'The provider stream ended without a recognized finish_reason.',
    );
  }
  if (provider === 'openrouter' && finish === 'error') {
    throw new ProviderError(
      'overloaded',
      provider,
      'The provider could not complete the response.',
    );
  }
  if (finish === 'length') return 'maxTokens';
  if (assistant.refusal || finish === 'content_filter') return 'refusal';
  return Array.isArray(assistant.tool_calls) && assistant.tool_calls.length ? 'toolCalls' : 'end';
}

function parseArguments(argumentsText: string): unknown {
  try {
    return JSON.parse(argumentsText);
  } catch (cause) {
    if (cause instanceof SyntaxError) return argumentsText;
    throw cause;
  }
}

/**
 * Returns tool events from normalized native calls, retaining invalid JSON as text.
 * @throws {ProviderError} When a call lacks its id, name or argument text.
 */
export function toolEvents(assistant: Fields, provider: ProviderId): TurnEvent[] {
  if (!Array.isArray(assistant.tool_calls)) return [];
  return assistant.tool_calls.map((entry) => {
    const call = fields(entry);
    const fn = fields(call.function);
    if (
      typeof call.id !== 'string' ||
      typeof fn.name !== 'string' ||
      typeof fn.arguments !== 'string'
    ) {
      throw new ProviderError(
        'network',
        provider,
        'The provider stream returned an incomplete tool call.',
      );
    }
    return { type: 'toolCall', id: call.id, name: fn.name, input: parseArguments(fn.arguments) };
  });
}

/** Normalizes call ids and empty arguments in the message that will be sent back. */
export function nativeAssistant(assistant: Fields): Fields {
  if (!Array.isArray(assistant.tool_calls)) return assistant;
  return {
    ...assistant,
    tool_calls: assistant.tool_calls.map((entry, position) => {
      const { index, ...call } = fields(entry);
      const fn = fields(call.function);
      const argumentsText =
        fn.arguments == null || (typeof fn.arguments === 'string' && !fn.arguments.trim())
          ? '{}'
          : fn.arguments;
      return {
        ...call,
        id: typeof call.id === 'string' && call.id.trim() ? call.id : `call_${index ?? position}`,
        function: { ...fn, arguments: argumentsText },
      };
    }),
  };
}

/**
 * Completes a native assistant message with totals and any executable tool calls.
 * @throws {ProviderError} When the finish reason or tool calls are incomplete.
 */
export function completionEvents(
  assistant: Fields,
  finish: unknown,
  usage: Fields,
  provider: ProviderId,
): TurnEvent[] {
  assistant = nativeAssistant(assistant);
  const stop = stopReason(finish, assistant, provider);
  return [
    ...(stop !== 'refusal' && stop !== 'maxTokens' ? toolEvents(assistant, provider) : []),
    {
      type: 'usage',
      inputTokens: typeof usage.prompt_tokens === 'number' ? usage.prompt_tokens : 0,
      outputTokens: typeof usage.completion_tokens === 'number' ? usage.completion_tokens : 0,
      ...(typeof usage.cost === 'number' ? { costUsd: usage.cost } : {}),
    },
    { type: 'done', stop, native: { provider, message: assistant } },
  ];
}

/** Reads the separate refusal field Chat Completions can return without any text deltas. */
export function refusalMessage(message: unknown): string | undefined {
  const refusal = fields(message).refusal;
  return typeof refusal === 'string' && refusal.trim() ? refusal : undefined;
}

const TOOL_TAG =
  /<\/?(?:｜DSML｜[\w.-]+|invoke|parameter|function_calls)(?:\s+[\w:-]+\s*=[^<>]*)?\s*\/?>/g;
const TOOL_PREFIXES = ['｜DSML｜', 'invoke', 'parameter', 'function_calls'];
const MARKUP_LIMIT = 16;

function pendingTag(text: string): string {
  const tail = /<\/?([^<>]*)$/.exec(text);
  if (!tail) return '';
  if (TOOL_PREFIXES.some((prefix) => prefix.startsWith(tail[1]))) return tail[0];
  // The name is complete, but the attributes or closing bracket may still be in flight.
  return /^(?:｜DSML｜[\w.-]+|invoke|parameter|function_calls)(?:\s+[\w:-]+\s*(?:=.*)?|\s*\/?)$/s.test(
    tail[1],
  )
    ? tail[0]
    : '';
}

/**
 * Filters leaked tool tags from one turn's prose before display and native history.
 * @throws {ProviderError} When the provider streams only markup for a sustained run.
 */
export function chatText(provider: ProviderId) {
  let pending = '';
  let tags = 0;
  let hasText = false;
  return {
    push(fragment: string, hasCalls: boolean) {
      const text = pending + fragment;
      pending = pendingTag(text);
      const visible = text.slice(0, text.length - pending.length).replace(TOOL_TAG, () => {
        tags++;
        return '';
      });
      hasText ||= !!visible.trim();
      if (hasText) return visible;
      if (!hasCalls && tags >= MARKUP_LIMIT)
        throw new ProviderError(
          'network',
          provider,
          'The provider kept sending tool markup without a tool call.',
        );
      // Keep spacing in case prose follows, but don't display a page of blank lines.
      pending = visible + pending;
      return '';
    },
    finish: () => (tags && !pending.trim() ? '' : pending),
  };
}
