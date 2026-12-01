import { expect, it } from 'vitest';
import { type ChartEvent, formatChartEvent, HEARTBEAT, readChartEvents } from './events';

async function events(chunks: Uint8Array[]): Promise<ChartEvent[]> {
  const result: ChartEvent[] = [];
  await readChartEvents(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    }),
    (event) => result.push(event),
  );
  return result;
}
const encode = (text: string) => new TextEncoder().encode(text);

it('formats a chart event and the heartbeat as SSE frames', () => {
  expect([formatChartEvent({ id: 'chart-1', revision: 2 }), HEARTBEAT]).toEqual([
    'data: {"id":"chart-1","revision":2}\n\n',
    ': ping\n\n',
  ]);
});

it('reads the whole event list across event and UTF-8 chunk boundaries', async () => {
  const expected = [
    { id: 'chart-1', revision: 2 },
    { id: 'next', revision: 3 },
  ];
  // A split UTF-8 BOM must be decoded before the first data field is recognized.
  const bytes = encode(`\uFEFF${expected.map(formatChartEvent).join('')}`);
  expect(await events(Array.from(bytes, (byte) => new Uint8Array([byte])))).toEqual(expected);
});

it('ignores comments and other SSE fields', async () => {
  expect(await events([encode(`${HEARTBEAT}: another\r\n\r\nevent: ping\n\n`)])).toEqual([]);
});

it('drops malformed data and continues to the next valid event', async () => {
  const invalid = [
    '{bad',
    'null',
    '[]',
    '{}',
    '{"id":1,"revision":1}',
    '{"id":"","revision":1}',
    '{"id":"../outside","revision":1}',
    '{"id":"a","revision":"2"}',
    '{"id":"a","revision":null}',
    '{"id":"a","revision":0}',
    '{"id":"a","revision":-1}',
    '{"id":"a","revision":1.5}',
    '{"id":"a","revision":9007199254740992}',
  ];
  const text = invalid.map((value) => `data: ${value}\n\n`).join('');
  expect(
    await events([encode(`${text}data: {"id":"next",\r\ndata: "revision":4}\r\n\r\n`)]),
  ).toEqual([{ id: 'next', revision: 4 }]);
});

it('releases the reader and propagates a failed stream', async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.error(new Error('stream failed'));
    },
  });
  await expect(readChartEvents(body, () => {})).rejects.toThrow('stream failed');
  expect(body.locked).toBe(false);
});

it('cancels the source before releasing the reader when the event handler throws', async () => {
  const cancellations: unknown[] = [];
  const failure = new Error('handler failed');
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encode(formatChartEvent({ id: 'chart-1', revision: 1 })));
    },
    cancel(reason) {
      cancellations.push(reason);
    },
  });
  await expect(
    readChartEvents(body, () => {
      throw failure;
    }),
  ).rejects.toThrow('handler failed');
  expect([cancellations, body.locked]).toEqual([[failure], false]);
});
