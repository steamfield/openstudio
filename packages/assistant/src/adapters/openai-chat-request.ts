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

/**
 * One user message holding each result's PNG after a label naming its call, since Chat
 * Completions tool messages take only text.
 */
function imageMessage(results: readonly ToolResult[]): Record<string, unknown> {
  return {
    role: 'user',
    content: results.flatMap(({ id, name, pngBase64 }) => [
      { type: 'text', text: `PNG from ${name} call ${id}:` },
      { type: 'image_url', image_url: { url: `data:image/png;base64,${pngBase64}` } },
    ]),
  };
}

/**
 * Builds the native message answering a turn’s tool calls in order. Results carrying a PNG are
 * followed by one user message with those images, after every tool message.
 */
export function openAIChatToolResults(
  provider: ProviderId,
  results: readonly ToolResult[],
): NativeMessage {
  const toolMessages = results.map(({ id, content }) => ({
    role: 'tool',
    tool_call_id: id,
    content,
  }));
  const withImages = results.filter((result) => result.pngBase64 !== undefined);
  return {
    provider: provider,
    message: withImages.length ? [...toolMessages, imageMessage(withImages)] : toolMessages,
  };
}
