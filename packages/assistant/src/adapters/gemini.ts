/**
 * Streams Gemini turns through the official SDK and preserves native content for replay.
 * Network requests use header credentials and never retry automatically.
 */

import {
  ApiError,
  BlockedReason,
  type Content,
  FinishReason,
  type GenerateContentResponse,
  GoogleGenAI,
} from '@google/genai';
import {
  type ClientOptions,
  type FetchTransport,
  type ModelClient,
  type ModelInfo,
  ProviderError,
  type ProviderErrorKind,
  type TurnEvent,
  type TurnRequest,
} from '../model-client';
import type { ProviderProfile } from '../providers';
import {
  geminiAssistantMessage,
  geminiRequestBody,
  geminiToolResults,
  geminiUserMessage,
} from './gemini-request';

interface StreamedTurn {
  native: Content;
  finish?: string;
  finishMessage?: string;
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
  if (start < 0) return {};
  try {
    const payload: unknown = JSON.parse(cause.message.slice(start));
    return object(object(payload).error);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return {};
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
      /too long|too large|input token count[\s\S]*exceeds the maximum number of tokens allowed/i.test(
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
  const fallback =
    status === undefined
      ? 'The Gemini request or response stream failed. Please try again.'
      : `Gemini returned HTTP ${status}.`;
  const message =
    typeof failure.message === 'string' &&
    failure.message.trim() &&
    !failure.message.trimStart().startsWith('<') &&
    failure.message.length <= 300
      ? failure.message
      : fallback;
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
  let response: T;
  try {
    response = await request();
  } catch (cause) {
    providerFailure(cause, signal, profile);
  }
  signal.throwIfAborted();
  return response;
}

async function* sdkValues<T>(
  source: AsyncIterable<T>,
  profile: ProviderProfile,
  signal: AbortSignal,
): AsyncGenerator<T> {
  const iterator = source[Symbol.asyncIterator]();
  try {
    while (true) {
      const next = await boundary(profile, signal, () => iterator.next());
      if (next.done) return;
      yield next.value;
    }
  } finally {
    await iterator.return?.();
  }
}

function readFinishMessage(payloadText: string, turn: StreamedTurn): void {
  let payload: unknown;
  try {
    payload = JSON.parse(payloadText);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    // The SDK reports invalid JSON after yielding earlier frames in the same chunk.
    return;
  }
  const candidates = object(payload).candidates;
  const candidate = Array.isArray(candidates) ? object(candidates[0]) : {};
  if (typeof candidate.finishMessage === 'string') turn.finishMessage = candidate.finishMessage;
}

function streamTransport(turn: StreamedTurn): FetchTransport {
  return async (input, init) => {
    const response = await globalThis.fetch(input, init);
    if (!response.ok || !response.body) return response;
    const decoder = new TextDecoder();
    let pending = '';
    const encoder = new TextEncoder();
    const emitFrame = (frame: string, controller: TransformStreamDefaultController<Uint8Array>) => {
      const lines = frame.split(/\r\n|\n|\r/).map((line) => line.trim());
      const data = lines
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart());
      if (!data.length) {
        const metadataOnly = lines.every(
          (line) => !line || line.startsWith(':') || line === 'event' || line.startsWith('event:'),
        );
        if (!metadataOnly) controller.enqueue(encoder.encode(frame));
        return;
      }
      const payload = data.join('\n');
      readFinishMessage(payload, turn);
      const normalized = `data: ${payload}\n\n`;
      // The SDK requires terminated data-only frames; SSE comments and event fields are optional.
      controller.enqueue(encoder.encode(normalized));
    };
    // The installed SDK drops finishMessage from its Gemini candidate conversion.
    const body = response.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(bytes, controller) {
          pending += decoder.decode(bytes, { stream: true });
          const frames = pending.split(/\r\n\r\n|\n\n|\r\r/);
          pending = frames.pop() ?? '';
          for (const frame of frames) emitFrame(frame, controller);
        },
        flush(controller) {
          pending += decoder.decode();
          emitFrame(pending, controller);
        },
      }),
    );
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
}

function generation(request: TurnRequest, signal: AbortSignal, turn: StreamedTurn) {
  return {
    model: request.model,
    contents: { role: 'user', parts: [] },
    config: {
      abortSignal: signal,
      automaticContinuation: false,
      // extraBody preserves opaque native messages and the shared wire body.
      httpOptions: {
        fetch: streamTransport(turn),
        extraBody: geminiRequestBody(request),
      },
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
  if (candidate?.finishMessage) turn.finishMessage = candidate.finishMessage;
  const block = chunk.promptFeedback?.blockReason;
  if (block && block !== BlockedReason.BLOCKED_REASON_UNSPECIFIED) turn.blocked = true;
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

const REFUSAL_REASONS = new Set([
  'SAFETY',
  'RECITATION',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
  'LANGUAGE',
  'PUP_LIMITED_DISABLED',
  'ESCALATION',
  'OTHER',
]);
const MODEL_FAULT_REASONS = new Set([
  'MALFORMED_FUNCTION_CALL',
  'UNEXPECTED_TOOL_CALL',
  'TOO_MANY_TOOL_CALLS',
  'MALFORMED_RESPONSE',
]);

function finishStop(turn: StreamedTurn, profile: ProviderProfile): 'end' | 'maxTokens' | 'refusal' {
  if (turn.blocked) return 'refusal';
  const reason = turn.finish;
  if (!reason)
    throw new ProviderError(
      'network',
      profile.id,
      'The Gemini stream ended before a finish reason.',
    );
  if (reason === FinishReason.STOP) return 'end';
  if (reason === FinishReason.MAX_TOKENS || reason === 'CONTINUATION') return 'maxTokens';
  if (REFUSAL_REASONS.has(reason) || reason.startsWith('IMAGE_')) return 'refusal';
  if (MODEL_FAULT_REASONS.has(reason) || reason === 'MISSING_THOUGHT_SIGNATURE') {
    const message = `Gemini stopped with ${reason}.${turn.finishMessage ? ` ${turn.finishMessage}` : ''}`;
    throw new ProviderError(
      reason === 'MISSING_THOUGHT_SIGNATURE' ? 'badRequest' : 'overloaded',
      profile.id,
      message,
    );
  }
  throw new ProviderError(
    'network',
    profile.id,
    `Gemini returned an unknown finish reason: ${reason}.`,
  );
}

function completedEvents(turn: StreamedTurn, profile: ProviderProfile): TurnEvent[] {
  const stop = finishStop(turn, profile);
  const calls = stop === 'end' ? toolCalls(turn.native, profile) : [];
  return [
    ...calls,
    {
      type: 'usage',
      inputTokens: turn.usage.promptTokenCount ?? 0,
      outputTokens: (turn.usage.candidatesTokenCount ?? 0) + (turn.usage.thoughtsTokenCount ?? 0),
    },
    {
      type: 'done',
      stop: stop === 'end' && calls.length ? 'toolCalls' : stop,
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
  const turn: StreamedTurn = { native: { role: 'model', parts: [] }, blocked: false, usage: {} };
  const parameters = generation(request, signal, turn);
  const stream = await boundary(profile, signal, () =>
    sdk.models.generateContentStream(parameters),
  );
  for await (const chunk of sdkValues(stream, profile, signal)) {
    appendChunk(turn, chunk);
    for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
      signal.throwIfAborted();
      if (part.text && !part.thought) yield { type: 'text', delta: part.text };
    }
  }
  for (const event of completedEvents(turn, profile)) {
    signal.throwIfAborted();
    yield event;
  }
}

/** Whether a catalog's advertised output ceiling is a usable positive safe integer. */
function isTokenCeiling(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0;
}

async function availableModels(
  sdk: GoogleGenAI,
  profile: ProviderProfile,
  signal: AbortSignal,
): Promise<ModelInfo[]> {
  const models = new Map<string, ModelInfo>();
  const pages = await boundary(profile, signal, () =>
    sdk.models.list({ config: { abortSignal: signal } }),
  );
  for await (const model of sdkValues(pages, profile, signal)) {
    if (!model.name || !model.supportedActions?.includes('generateContent')) continue;
    const id = model.name.replace(/^models\//, '');
    const maxOutputTokens = model.outputTokenLimit;
    models.set(id, {
      id,
      label: model.displayName ?? id,
      tested: true,
      ...(isTokenCeiling(maxOutputTokens) ? { maxOutputTokens } : {}),
    });
  }
  return profile.testedModels.flatMap((id) => models.get(id) ?? []);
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
    listModels: (signal) => availableModels(sdk, profile, signal),
    streamTurn: (request, signal) => streamTurn(sdk, profile, request, signal),
    userMessage: (text) => geminiUserMessage(profile.id, text),
    assistantMessage: (text) => geminiAssistantMessage(profile.id, text),
    toolResults: (results) => geminiToolResults(profile.id, results),
  };
}
