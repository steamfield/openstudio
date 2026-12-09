/** SDK-free request body builder for OpenAI-compatible Chat Completions endpoints. */

import type { NativeMessage, ProviderId, ToolResult, TurnRequest } from '../model-client';
import { lowerTools } from '../schema-lowering';

/**
 * Builds the JSON request body sent to an OpenAI-compatible `/chat/completions` endpoint.
 * Shared by the adapter and the editor's "See what is sent" preview without pulling in the SDK.
 * @throws Never.
 */
export function openAIChatRequestBody(
  request: TurnRequest,
  provider: ProviderId,
): Record<string, unknown> {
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
    ...(provider === 'openai'
      ? { max_completion_tokens: request.maxTokens }
      : { max_tokens: request.maxTokens }),
  };
}

/** Wraps an author's text as an OpenAI-compatible user message. */
export function openAIChatUserMessage(provider: ProviderId, text: string): NativeMessage {
  return { provider, message: { role: 'user', content: text } };
}

/** Builds an OpenAI-compatible assistant text message. */
export function openAIChatAssistantMessage(provider: ProviderId, text: string): NativeMessage {
  return { provider, message: { role: 'assistant', content: text } };
}

/** Builds the native message answering a turn’s tool calls in order. */
export function openAIChatToolResults(
  provider: ProviderId,
  results: readonly ToolResult[],
): NativeMessage {
  return {
    provider: provider,
    message: results.map(({ id, content }) => ({ role: 'tool', tool_call_id: id, content })),
  };
}
