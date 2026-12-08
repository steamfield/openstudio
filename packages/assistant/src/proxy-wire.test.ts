/** Exercises proxy frames through the public formatter and byte-stream reader. */
import { expect, it } from 'vitest';
import { sseResponse } from '../test/sse';
import { ProviderError } from './model-client';
import { formatTurnFrame, PROXY_HEARTBEAT, readTurnFrames, type TurnFrame } from './proxy-wire';

const frames: TurnFrame[] = [
  { type: 'text', delta: 'Hello café' },
  { type: 'toolCall', id: 'call-1', name: 'inspect', input: { column: 'Total' } },
  { type: 'usage', inputTokens: 123, outputTokens: 45, costUsd: 0.5 },
  {
    type: 'done',
    stop: 'toolCalls',
    native: { provider: 'anthropic', message: { signed: 'opaque' } },
  },
  { type: 'error', kind: 'organization', message: 'Ask an admin.' },
];

async function read(body: ReadableStream<Uint8Array>, signal = new AbortController().signal) {
  const result: TurnFrame[] = [];
  for await (const frame of readTurnFrames(body, 'anthropic', signal)) result.push(frame);
  return result;
}

it('frames round trip when JSON and UTF-8 characters cross chunk boundaries', async () => {
  const wire = frames.map(formatTurnFrame).join('');
  expect(formatTurnFrame(frames[0])).toBe('data: {"type":"text","delta":"Hello café"}\n\n');
  const bytes = new TextEncoder().encode(wire);
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
  expect(await read(body)).toEqual(frames);
});

it('heartbeat comments between frames produce no events', async () => {
  expect(PROXY_HEARTBEAT).toBe(': ping\n\n');
  const response = sseResponse([
    PROXY_HEARTBEAT,
    formatTurnFrame(frames[0]),
    ': another comment\r\n\r\n',
    formatTurnFrame(frames[4]),
    PROXY_HEARTBEAT,
  ]);
  if (!response.body) throw new Error('Missing stream');
  expect(await read(response.body)).toEqual([frames[0], frames[4]]);
});

it.each([
  '{',
  'null',
  '[]',
  '{}',
  '{"type":"newEvent"}',
  '{"type":"text","delta":5}',
  '{"type":"toolCall","id":"a","name":"x"}',
  '{"type":"usage","inputTokens":"1","outputTokens":2}',
  '{"type":"done","stop":"unknown","native":{"provider":"openai","message":{}}}',
  '{"type":"done","stop":"end","native":{"provider":"other","message":{}}}',
  '{"type":"error","kind":"unknown","message":"No"}',
])('a malformed frame is a network refusal: %s', async (data) => {
  const response = sseResponse([`data: ${data}\n\n`]);
  if (!response.body) throw new Error('Missing stream');
  const result = read(response.body);
  await expect(result).rejects.toBeInstanceOf(ProviderError);
  await expect(result).rejects.toMatchObject({
    name: 'ProviderError',
    kind: 'network',
    provider: 'anthropic',
    message: 'The server sent an assistant event it could not read.',
  } satisfies Partial<ProviderError>);
});

it('an abort before reading is rethrown unchanged', async () => {
  const controller = new AbortController();
  controller.abort(new DOMException('Stopped by the author', 'AbortError'));
  const response = sseResponse([]);
  if (!response.body) throw new Error('Missing stream');
  await expect(read(response.body, controller.signal)).rejects.toBe(controller.signal.reason);
});

it('an abort releases a pending stream read and rethrows the abort', async () => {
  const controller = new AbortController();
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    cancel() {
      cancelled = true;
    },
  });
  const result = read(body, controller.signal);
  controller.abort(new DOMException('Stopped while waiting', 'AbortError'));
  await expect(result).rejects.toBe(controller.signal.reason);
  expect(cancelled).toBe(true);
});
