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

it('formats changed metadata and open requests without changing their wire shape', () => {
  expect([
    formatChartEvent({
      type: 'changed',
      id: 'chart-1',
      revision: 2,
      change: {
        by: 'Claude Code',
        changes: [{ label: 'Set title', operation: 'chrome.set', ref: 'title' }],
      },
    }),
    formatChartEvent({ type: 'open', id: 'chart-2', tab: 'tab-1' }),
  ]).toEqual([
    'data: {"type":"changed","id":"chart-1","revision":2,"change":{"by":"Claude Code","changes":[{"label":"Set title","operation":"chrome.set","ref":"title"}]}}\n\n',
    'data: {"type":"open","id":"chart-2","tab":"tab-1"}\n\n',
  ]);
});

it('reads legacy writes, changed metadata and open requests in the same stream', async () => {
  const expected: ChartEvent[] = [
    { id: 'chart-1', revision: 2 },
    {
      type: 'changed',
      id: 'chart-1',
      revision: 3,
      change: {
        by: 'Claude Code',
        changes: [
          { label: 'Set title', operation: 'chrome.set', ref: 'title' },
          { label: 'Set theme', operation: 'theme.set' },
        ],
      },
    },
    { type: 'open', id: 'chart-2', tab: 'tab-1' },
    { type: 'changed', id: 'chart-2', revision: 1 },
    { id: 'chart-2', revision: 2, change: { by: '', changes: [] } },
  ];
  const bytes = encode(expected.map(formatChartEvent).join(''));
  expect(await events(Array.from(bytes, (byte) => new Uint8Array([byte])))).toEqual(expected);
});

it('drops unknown event kinds and malformed open requests and keeps reading', async () => {
  const invalid = [
    { type: 'unknown', id: 'chart-1', revision: 2 },
    { type: null, id: 'chart-1', revision: 2 },
    { type: 'open', id: 'chart-1' },
    { type: 'open', id: 'chart-1', tab: 1 },
    { type: 'open', id: '../outside', tab: 'tab-1' },
  ];
  const text = invalid.map((value) => `data: ${JSON.stringify(value)}\n\n`).join('');
  expect(await events([encode(`${text}${formatChartEvent({ id: 'next', revision: 4 })}`)])).toEqual(
    [{ id: 'next', revision: 4 }],
  );
});

it('drops malformed change metadata and keeps reading the following write', async () => {
  const invalid = [
    null,
    [],
    {},
    { by: 1, changes: [] },
    { by: 'Agent' },
    { by: 'Agent', changes: null },
    { by: 'Agent', changes: {} },
    ...[
      null,
      [],
      {},
      { label: 1, operation: 'chrome.set' },
      { label: 'Title', operation: null },
      { label: 'Title', operation: 'unknown' },
      { label: 'Title', operation: 'chrome.set', ref: 2 },
    ].map((change) => ({ by: 'Agent', changes: [change] })),
  ];
  const text = invalid
    .map((change) => `data: ${JSON.stringify({ id: 'chart-1', revision: 2, change })}\n\n`)
    .join('');
  expect(await events([encode(`${text}${formatChartEvent({ id: 'next', revision: 4 })}`)])).toEqual(
    [{ id: 'next', revision: 4 }],
  );
});

it('keeps named and removed editors alongside agent changes and legacy writes', async () => {
  const expected: ChartEvent[] = [
    { id: 'chart-1', revision: 2, editor: { id: 'ada', name: 'Ada' } },
    {
      type: 'changed',
      id: 'chart-1',
      revision: 3,
      editor: { id: 'bea', name: null },
      change: {
        by: 'Claude Code',
        changes: [{ label: 'Set title', operation: 'chrome.set', ref: 'title' }],
      },
    },
    { id: 'chart-1', revision: 4 },
  ];
  expect(await events([encode(expected.map(formatChartEvent).join(''))])).toEqual(expected);
});

it.each([null, [], {}, { id: 1, name: 'Ada' }, { id: 'ada' }, { id: 'ada', name: 1 }])(
  'drops a frame with malformed editor %j and keeps the following write',
  async (editor) => {
    const invalid = { id: 'chart-1', revision: 2, editor };
    const next = { id: 'next', revision: 4 };
    expect(
      await events([encode(`data: ${JSON.stringify(invalid)}\n\n${formatChartEvent(next)}`)]),
    ).toEqual([next]);
  },
);

it('reads the notices that carry no chart', async () => {
  const notices: ChartEvent[] = [{ type: 'projects' }, { type: 'folderSettings' }];
  expect(await events(notices.map((notice) => encode(formatChartEvent(notice))))).toEqual(notices);
});
