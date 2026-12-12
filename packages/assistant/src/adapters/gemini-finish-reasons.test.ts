/** Gemini adapter mapping finish reasons and blocked candidates onto turn events. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sseResponse } from '../../test/sse';
import { PROVIDERS } from '../providers';
import { expectTurn } from './adapter.test-support';
import { createGeminiClient } from './gemini';
import { collect, collectFrames, fixture, frame, signal } from './gemini.test-support';

afterEach(() => vi.unstubAllGlobals());

describe('Gemini streamed messages', () => {
  it('maps MAX_TOKENS', async () => {
    const replay = fixture('gemini/max-tokens.json');
    vi.stubGlobal('fetch', replay.fetch);
    const text = 'Revenue increased steadily across all four quarters, led by';
    expectTurn(
      await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal()),
    ).toEqual([
      { type: 'text', delta: text },
      { type: 'usage', inputTokens: 50, outputTokens: 16 },
      {
        type: 'done',
        stop: 'maxTokens',
        native: { provider: 'gemini', message: { role: 'model', parts: [{ text }] } },
      },
    ]);
  });

  it('preserves partial text when a candidate is blocked for SAFETY', async () => {
    const replay = fixture('gemini/acceptance-safety.json');
    vi.stubGlobal('fetch', replay.fetch);
    expectTurn(
      await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal()),
    ).toEqual([
      { type: 'text', delta: 'The chart shows ' },
      { type: 'usage', inputTokens: 36, outputTokens: 4 },
      {
        type: 'done',
        stop: 'refusal',
        native: {
          provider: 'gemini',
          message: { role: 'model', parts: [{ text: 'The chart shows ' }] },
        },
      },
    ]);
  });

  it('maps a prompt-level PROHIBITED_CONTENT block to refusal', async () => {
    const replay = fixture('gemini/acceptance-prohibited_content.json');
    vi.stubGlobal('fetch', replay.fetch);
    expectTurn(
      await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal()),
    ).toEqual([
      { type: 'usage', inputTokens: 36, outputTokens: 0 },
      {
        type: 'done',
        stop: 'refusal',
        native: { provider: 'gemini', message: { role: 'model', parts: [] } },
      },
    ]);
  });
});

it('includes billed thought tokens in output usage', async () => {
  const replay = fixture('gemini/acceptance-usage-thinking.json');
  vi.stubGlobal('fetch', replay.fetch);
  expectTurn(
    await collect(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }), signal()),
  ).toEqual([
    { type: 'text', delta: 'The chart shows ' },
    { type: 'text', delta: 'quarterly revenue.' },
    { type: 'usage', inputTokens: 36, outputTokens: 10 },
    {
      type: 'done',
      stop: 'end',
      native: {
        provider: 'gemini',
        message: {
          role: 'model',
          parts: [{ text: 'The chart shows ' }, { text: 'quarterly revenue.' }],
        },
      },
    },
  ]);
});

it('withholds pending calls after refusal and uses the final usage snapshot including thoughts', async () => {
  const call = { functionCall: { id: 'call-1', name: 'text_set', args: { value: 'Title' } } };
  vi.stubGlobal('fetch', async () =>
    sseResponse([
      frame({
        candidates: [{ content: { role: 'model', parts: [call, { text: 'Partial answer' }] } }],
        usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 1, thoughtsTokenCount: 2 },
      }),
      frame({
        candidates: [{ finishReason: 'SAFETY' }],
        usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 4, thoughtsTokenCount: 3 },
      }),
    ]),
  );
  expect(await collectFrames(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }))).toEqual([
    { type: 'text', delta: 'Partial answer' },
    { type: 'usage', inputTokens: 8, outputTokens: 7 },
    {
      type: 'done',
      stop: 'refusal',
      native: {
        provider: 'gemini',
        message: {
          role: 'model',
          parts: [call, { text: 'Partial answer' }],
        },
      },
    },
  ]);
});

it('does not continue a truncated turn even when the candidate carries a continuation token', async () => {
  const requests: string[] = [];
  vi.stubGlobal('fetch', async () => {
    requests.push('generation');
    return sseResponse([
      frame({
        candidates: [
          requests.length === 1 ? { continuationToken: 'opaque-token' } : { finishReason: 'STOP' },
        ],
      }),
    ]);
  });
  const client = createGeminiClient(PROVIDERS.gemini, { key: 'test-key' });
  await expect(collectFrames(client)).rejects.toMatchObject({
    kind: 'network',
    provider: 'gemini',
    message: 'The Gemini stream ended before a finish reason.',
  });
  expect(requests).toEqual(['generation']);
});

it.each([
  'RECITATION',
  'BLOCKLIST',
  'SPII',
  'LANGUAGE',
  'IMAGE_SAFETY',
  'PUP_LIMITED_DISABLED',
  'ESCALATION',
  'OTHER',
])('treats %s as a refusal and retains native calls without emitting them', async (finishReason) => {
  const native = {
    role: 'model',
    parts: [{ functionCall: { id: 'call-1', name: 'text_set', args: { value: 'Title' } } }],
  };
  vi.stubGlobal('fetch', async () =>
    sseResponse([frame({ candidates: [{ content: native, finishReason }] })]),
  );
  expect(await collectFrames(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }))).toEqual([
    { type: 'usage', inputTokens: 0, outputTokens: 0 },
    { type: 'done', stop: 'refusal', native: { provider: 'gemini', message: native } },
  ]);
});

it.each([
  ['MALFORMED_FUNCTION_CALL', 'overloaded'],
  ['UNEXPECTED_TOOL_CALL', 'overloaded'],
  ['TOO_MANY_TOOL_CALLS', 'overloaded'],
  ['MALFORMED_RESPONSE', 'overloaded'],
  ['MISSING_THOUGHT_SIGNATURE', 'badRequest'],
])('reports %s as %s with the finish message', async (finishReason, kind) => {
  vi.stubGlobal('fetch', async () =>
    sseResponse([
      frame({
        candidates: [
          {
            finishReason,
            finishMessage: 'The generated call could not be used.',
          },
        ],
      }),
    ]),
  );
  await expect(
    collectFrames(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' })),
  ).rejects.toMatchObject({
    kind,
    provider: 'gemini',
    message: `Gemini stopped with ${finishReason}. The generated call could not be used.`,
  });
});

it.each([
  'MAX_TOKENS',
  'CONTINUATION',
])('keeps native calls on %s but emits no calls from the incomplete turn', async (finishReason) => {
  const native = {
    role: 'model',
    parts: [{ functionCall: { id: 'call-1', name: 'text_set', args: { value: 'Title' } } }],
  };
  vi.stubGlobal('fetch', async () =>
    sseResponse([frame({ candidates: [{ content: native, finishReason }] })]),
  );
  expect(await collectFrames(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }))).toEqual([
    { type: 'usage', inputTokens: 0, outputTokens: 0 },
    { type: 'done', stop: 'maxTokens', native: { provider: 'gemini', message: native } },
  ]);
});

it('rejects an unknown finish reason as a network error', async () => {
  vi.stubGlobal('fetch', async () =>
    sseResponse([frame({ candidates: [{ finishReason: 'FUTURE_REASON' }] })]),
  );
  await expect(
    collectFrames(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' })),
  ).rejects.toMatchObject({
    kind: 'network',
    provider: 'gemini',
    message: 'Gemini returned an unknown finish reason: FUTURE_REASON.',
  });
});

it('treats an unspecified prompt block as unblocked', async () => {
  vi.stubGlobal('fetch', async () =>
    sseResponse([
      frame({
        candidates: [{ finishReason: 'STOP' }],
        promptFeedback: { blockReason: 'BLOCKED_REASON_UNSPECIFIED' },
      }),
    ]),
  );
  expect(await collectFrames(createGeminiClient(PROVIDERS.gemini, { key: 'test-key' }))).toEqual([
    { type: 'usage', inputTokens: 0, outputTokens: 0 },
    {
      type: 'done',
      stop: 'end',
      native: { provider: 'gemini', message: { role: 'model', parts: [] } },
    },
  ]);
});
