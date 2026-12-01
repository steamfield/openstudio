/**
 * Streams Gemini turns through the official SDK and preserves native content for replay.
 * Network requests use header credentials and never retry automatically.
 */

import {
  ApiError,
  type Content,
  FinishReason,
  type GenerateContentResponse,
  GoogleGenAI,
} from '@google/genai';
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

interface StreamedTurn {
  native: Content;
  finish?: string;
  blocked: boolean;
  usage: NonNullable<GenerateContentResponse['usageMetadata']>;
}

function object(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null
    ? Object.fromEntries(Object.entries(value))
    : {};
}

function apiFailure(cause: ApiError): Record<string, unknown> {
  // Mid-stream SDK errors prefix the JSON body with a status description.
  const start = cause.message.indexOf('{');
  if (start < 0) return { message: cause.message };
  try {
    const payload: unknown = JSON.parse(cause.message.slice(start));
    return object(object(payload).error);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return { message: cause.message };
  }
}

function errorKind(status: number, failure: Record<string, unknown>): ProviderErrorKind {
  const details = Array.isArray(failure.details) ? failure.details : [];
  if (
    status === 401 ||
    status === 403 ||
    failure.status === 'UNAUTHENTICATED' ||
    failure.status === 'PERMISSION_DENIED' ||
    details.some((detail) => object(detail).reason === 'API_KEY_INVALID')
  )
    return 'auth';
  if (status === 402) return 'credit';
  if (
    status === 413 ||
    (status === 400 &&
      /(?:context|prompt|input).*(?:too long|too large|exceed|limit)|token.*(?:exceed|limit)/i.test(
        `${failure.status} ${failure.message}`,
      ))
  )
    return 'contextLength';
  if (status === 429 || failure.status === 'RESOURCE_EXHAUSTED') return 'rateLimit';
  if (status >= 500 || failure.status === 'UNAVAILABLE') return 'overloaded';
  return 'badRequest';
}

function providerFailure(cause: unknown, signal: AbortSignal, profile: ProviderProfile): never {
  signal.throwIfAborted();
  if (cause instanceof ProviderError) throw cause;
  const failure = cause instanceof ApiError ? apiFailure(cause) : {};
  const status = cause instanceof ApiError ? cause.status : undefined;
  const message =
    typeof failure.message === 'string' && failure.message.trim()
      ? failure.message
      : 'The Gemini request or response stream failed. Please try again.';
  const error = new ProviderError(
    status === undefined ? 'network' : errorKind(status, failure),
    profile.id,
    message,
    status,
  );
  error.cause = cause;
  throw error;
}

async function boundary<T>(
  profile: ProviderProfile,
  signal: AbortSignal,
  request: () => Promise<T>,
): Promise<T> {
  signal.throwIfAborted();
  try {
    const response = await request();
    signal.throwIfAborted();
    return response;
  } catch (cause) {
    providerFailure(cause, signal, profile);
  }
}

function generation(request: TurnRequest, signal: AbortSignal) {
  const tools = lowerTools(request.tools, 'gemini').tools;
  return {
    model: request.model,
    contents: { role: 'user', parts: [] },
    config: {
      abortSignal: signal,
      systemInstruction: { parts: [{ text: request.system }] },
      maxOutputTokens: request.maxTokens,
      tools: tools.length
        ? [
            {
              functionDeclarations: tools.map(({ name, description, input }) => ({
                name,
                description,
                parametersJsonSchema: input,
              })),
            },
          ]
        : undefined,
      // The SDK filters outbound fields; native messages must cross the wire unchanged.
      httpOptions: { extraBody: { contents: request.messages.map(({ message }) => message) } },
    },
  };
}

function appendChunk(turn: StreamedTurn, chunk: GenerateContentResponse): void {
  const candidate = chunk.candidates?.[0];
  const content = candidate?.content;
  if (content) {
    turn.native = {
      ...turn.native,
      ...content,
      parts: [...(turn.native.parts ?? []), ...(content.parts ?? [])],
    };
  }
  if (candidate?.finishReason && candidate.finishReason !== FinishReason.FINISH_REASON_UNSPECIFIED)
    turn.finish = candidate.finishReason;
  const block: string | undefined = chunk.promptFeedback?.blockReason;
  if (block && block !== 'BLOCKED_REASON_UNSPECIFIED' && block !== 'BLOCK_REASON_UNSPECIFIED')
    turn.blocked = true;
  if (chunk.usageMetadata) turn.usage = { ...turn.usage, ...chunk.usageMetadata };
}

function toolCalls(native: Content, profile: ProviderProfile): TurnEvent[] {
  const calls: TurnEvent[] = [];
  for (const part of native.parts ?? []) {
    const call = part.functionCall;
    if (!call) continue;
    if (!call.name)
      throw new ProviderError(
        'network',
        profile.id,
        'Gemini returned a function call without a name.',
      );
    calls.push({
      type: 'toolCall',
      id: call.id ?? crypto.randomUUID(),
      name: call.name,
      input: call.args ?? {},
    });
  }
  return calls;
}

function completedEvents(turn: StreamedTurn, profile: ProviderProfile): TurnEvent[] {
  if (!turn.finish && !turn.blocked)
    throw new ProviderError(
      'network',
      profile.id,
      'The Gemini stream ended before a finish reason.',
    );
  const refused =
    turn.blocked || (turn.finish !== FinishReason.STOP && turn.finish !== FinishReason.MAX_TOKENS);
  const calls = refused ? [] : toolCalls(turn.native, profile);
  return [
    ...calls,
    {
      type: 'usage',
      inputTokens: turn.usage.promptTokenCount ?? 0,
      outputTokens: (turn.usage.candidatesTokenCount ?? 0) + (turn.usage.thoughtsTokenCount ?? 0),
    },
    {
      type: 'done',
      stop: refused
        ? 'refusal'
        : turn.finish === FinishReason.MAX_TOKENS
          ? 'maxTokens'
          : calls.length
            ? 'toolCalls'
            : 'end',
      native: { provider: profile.id, message: turn.native },
    },
  ];
}

async function* streamTurn(
  sdk: GoogleGenAI,
  profile: ProviderProfile,
  request: TurnRequest,
  signal: AbortSignal,
): AsyncIterable<TurnEvent> {
  signal.throwIfAborted();
  try {
    const turn: StreamedTurn = { native: { role: 'model', parts: [] }, blocked: false, usage: {} };
    const stream = await sdk.models.generateContentStream(generation(request, signal));
    for await (const chunk of stream) {
      signal.throwIfAborted();
      appendChunk(turn, chunk);
      for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
        if (typeof part.text === 'string' && !part.thought)
          yield { type: 'text', delta: part.text };
        signal.throwIfAborted();
      }
    }
    signal.throwIfAborted();
    for (const event of completedEvents(turn, profile)) {
      signal.throwIfAborted();
      yield event;
    }
  } catch (cause) {
    providerFailure(cause, signal, profile);
  }
}

async function availableModels(
  sdk: GoogleGenAI,
  profile: ProviderProfile,
  signal: AbortSignal,
): Promise<ModelInfo[]> {
  const models = new Map<string, string>();
  const pages = await sdk.models.list({ config: { abortSignal: signal } });
  for await (const model of pages) {
    signal.throwIfAborted();
    if (!model.name || !model.supportedActions?.includes('generateContent')) continue;
    const id = model.name.replace(/^models\//, '');
    models.set(id, model.displayName ?? id);
  }
  return profile.testedModels.flatMap((id) => {
    const label = models.get(id);
    return label === undefined ? [] : [{ id, label, tested: true }];
  });
}

/**
 * Creates a Gemini client using header credentials and signed native content.
 * @throws {Error} When the SDK rejects the connection configuration.
 */
export function createGeminiClient(profile: ProviderProfile, options: ClientOptions): ModelClient {
  const sdk = new GoogleGenAI({
    apiKey: options.key,
    httpOptions: {
      baseUrl: options.baseUrl ?? profile.baseUrl,
      apiVersion: 'v1beta',
      fetch: (input, init) => globalThis.fetch(input, init),
      retryOptions: { attempts: 1 },
    },
  });
  return {
    provider: profile.id,
    checkKey: (signal) =>
      boundary(profile, signal, async () => {
        await sdk.models.list({ config: { abortSignal: signal } });
      }),
    listModels: (signal) => boundary(profile, signal, () => availableModels(sdk, profile, signal)),
    streamTurn: (request, signal) => streamTurn(sdk, profile, request, signal),
    userMessage: (text) => ({ provider: profile.id, message: { role: 'user', parts: [{ text }] } }),
    toolResults: (results) => ({
      provider: profile.id,
      message: {
        role: 'user',
        parts: results.map(({ id, name, content, isError }) => ({
          functionResponse: {
            id,
            name,
            response: isError ? { error: content } : { result: content },
          },
        })),
      },
    }),
  };
}
