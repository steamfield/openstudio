/**
 * Scripted `ModelClient` test double for driving the assistant reply loop without network calls.
 */

import type {
  ModelClient,
  ModelInfo,
  NativeMessage,
  ProviderId,
  ToolResult,
  TurnEvent,
  TurnRequest,
} from '../src/model-client';

/** A `ModelClient` that replays scripted turn event sequences and captures every request it receives. */
export interface ScriptedClient extends ModelClient {
  /** Every `TurnRequest` passed to `streamTurn`, in call order. */
  readonly requests: TurnRequest[];
}

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException('The operation was aborted.', 'AbortError');
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw abortError(signal);
}

/**
 * Creates a `ModelClient` whose `streamTurn` yields each turn from `turns` in order,
 * checking `signal` before every yielded event and recording every `TurnRequest`.
 * @throws {Error} Never on construction; `streamTurn` throws when scripted turns are exhausted or aborted.
 */
export function scriptedClient(
  turns: readonly (readonly TurnEvent[])[],
  provider: ProviderId = 'openai',
): ScriptedClient {
  const requests: TurnRequest[] = [];
  let nextTurn = 0;

  return {
    provider,
    requests,
    async checkKey(signal: AbortSignal): Promise<void> {
      throwIfAborted(signal);
    },
    async listModels(signal: AbortSignal): Promise<ModelInfo[]> {
      throwIfAborted(signal);
      return [];
    },
    async *streamTurn(request: TurnRequest, signal: AbortSignal): AsyncIterable<TurnEvent> {
      throwIfAborted(signal);
      requests.push({
        ...request,
        messages: [...request.messages],
        tools: [...request.tools],
      });
      if (nextTurn >= turns.length) {
        throw new Error(
          `Scripted client exhausted: received turn ${nextTurn + 1}, but only ${turns.length} turn(s) were scripted.`,
        );
      }
      const events = turns[nextTurn];
      nextTurn += 1;
      for (const event of events) {
        throwIfAborted(signal);
        yield event;
      }
    },
    userMessage(text: string): NativeMessage {
      return { provider, message: { role: 'user', content: text } };
    },
    assistantMessage(text: string): NativeMessage {
      return { provider, message: { role: 'assistant', content: text } };
    },
    toolResults(results: readonly ToolResult[]): NativeMessage {
      return {
        provider,
        message: { role: 'tool', results: results.map((result) => ({ ...result })) },
      };
    },
  };
}
