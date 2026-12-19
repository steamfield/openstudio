/** SDK-free request body builder for Anthropic Messages endpoints. */

import type { NativeMessage, ToolResult, TurnRequest } from '../model-client';
import { lowerTools } from '../schema-lowering';

/**
 * Builds the JSON request body sent to Anthropic's `/v1/messages` endpoint.
 * Shared by the adapter and the editor's "See what is sent" preview without pulling in the SDK.
 * @throws Never.
 */
export function anthropicRequestBody(request: TurnRequest): Record<string, unknown> {
  return {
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
  };
}

/** Wraps an author's text as an Anthropic Messages user message. */
export function anthropicUserMessage(text: string): NativeMessage {
  return { provider: 'anthropic', message: { role: 'user', content: text } };
}

/** Builds an Anthropic assistant message holding one text block. */
export function anthropicAssistantMessage(text: string): NativeMessage {
  return {
    provider: 'anthropic',
    message: { role: 'assistant', content: [{ type: 'text', text }] },
  };
}

/** A tool result's content: its text alone, or text blocks and the PNG as an image block. */
function toolResultContent({ content, pngBase64 }: ToolResult): string | unknown[] {
  if (pngBase64 === undefined) return content;
  // Anthropic refuses an empty text block, so a PNG-only result sends the image alone.
  return [
    ...(content ? [{ type: 'text', text: content }] : []),
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: pngBase64 } },
  ];
}

/** Builds the native message answering a turn’s tool calls in order, PNGs inside their results. */
export function anthropicToolResults(results: readonly ToolResult[]): NativeMessage {
  return {
    provider: 'anthropic',
    message: {
      role: 'user',
      content: results.map((result) => ({
        type: 'tool_result',
        tool_use_id: result.id,
        content: toolResultContent(result),
        is_error: result.isError,
      })),
    },
  };
}
