/** SDK-free request body builder for Gemini generateContent endpoints. */

import type { NativeMessage, ProviderId, ToolResult, TurnRequest } from '../model-client';
import { lowerTools } from '../schema-lowering';

function geminiFunctionDeclarations(
  request: TurnRequest,
): { name: string; description: string; parametersJsonSchema: unknown }[] {
  return lowerTools(request.tools, 'gemini').tools.map(({ name, description, input }) => ({
    name,
    description,
    parametersJsonSchema: input,
  }));
}

/**
 * Builds the JSON request body sent to Gemini's `:streamGenerateContent` endpoint.
 * Shared by the adapter and the editor's "See what is sent" preview without pulling in the SDK.
 * @throws Never.
 */
export function geminiRequestBody(request: TurnRequest): Record<string, unknown> {
  const declarations = geminiFunctionDeclarations(request);
  return {
    contents: request.messages.map(({ message }) => message),
    systemInstruction: { parts: [{ text: request.system }] },
    generationConfig: { maxOutputTokens: request.maxTokens },
    ...(declarations.length ? { tools: [{ functionDeclarations: declarations }] } : {}),
  };
}

/** Wraps an author's text as a Gemini user content entry. */
export function geminiUserMessage(provider: ProviderId, text: string): NativeMessage {
  return { provider, message: { role: 'user', parts: [{ text }] } };
}

/** Builds a Gemini model message holding one text part. */
export function geminiAssistantMessage(provider: ProviderId, text: string): NativeMessage {
  return { provider, message: { role: 'model', parts: [{ text }] } };
}

/** A label naming the call, then the PNG as inline data, for each result that carries one. */
function imageParts(results: readonly ToolResult[]): Record<string, unknown>[] {
  return results.flatMap(({ id, name, pngBase64 }) =>
    pngBase64 === undefined
      ? []
      : [
          { text: `PNG from ${name} call ${id}:` },
          { inlineData: { mimeType: 'image/png', data: pngBase64 } },
        ],
  );
}

/**
 * Builds the native message answering a turn’s tool calls in order. Function responses take
 * only JSON, so PNGs follow them as inline data parts in the same message.
 */
export function geminiToolResults(
  provider: ProviderId,
  results: readonly ToolResult[],
): NativeMessage {
  return {
    provider: provider,
    message: {
      role: 'user',
      parts: [
        ...results.map(({ id, name, content, isError }) => ({
          functionResponse: {
            id,
            name,
            response: isError ? { error: content } : { result: content },
          },
        })),
        ...imageParts(results),
      ],
    },
  };
}
