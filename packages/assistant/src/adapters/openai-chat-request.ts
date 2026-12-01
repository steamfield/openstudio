/** SDK-free request body builder for OpenAI-compatible Chat Completions endpoints. */

import type { ProviderId, TurnRequest } from '../model-client';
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
