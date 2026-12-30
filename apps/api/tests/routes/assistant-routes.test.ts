/** Checks assistant subresources through the real guarded API and HTTP adapter. */

import { expect, it } from 'bun:test';
import {
  type AssistantRecord,
  AssistantRecordError,
  parseAssistantRecord,
} from '@openstudio/library/assistant-record';
import { createHttpStore } from '@openstudio/library/http-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { type ErrorCode, ErrorEnvelope } from '../../src/errors';
import { AssistantRecordSchema } from '../../src/schemas/charts';
import { testApp } from '../helpers/app';

const assistant: AssistantRecord = {
  sendRows: false,
  transcript: { entries: [{ role: 'you', id: 'request', text: 'Private text' }] },
};
const path = '/_studio/v1/charts/chart-1/assistant';
const put = (value: unknown): RequestInit => ({
  method: 'PUT',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(value),
});

it('reads, replaces and clears assistant state without changing the project, metadata or revision', async () => {
  const { app, store } = testApp();
  const meta = await store.put(chartFixture());
  const original = await store.get(meta.id);
  if (!original) throw new Error('Expected a stored chart.');
  expect([await (await app.request(path)).json(), await store.get(meta.id)]).toEqual([
    null,
    original,
  ]);
  const response = await app.request(path, put(assistant));
  expect([response.status, await response.text()]).toEqual([204, '']);
  expect(await (await app.request(path)).json()).toEqual(assistant);
  expect(await store.get(meta.id)).toEqual({ ...original, assistant });
  expect(await (await app.request('/_studio/v1/charts/chart-1')).json()).toEqual(original);
  const cleared = await app.request(path, put(null));
  expect([
    cleared.status,
    await cleared.text(),
    await (await app.request(path)).json(),
    await store.get(meta.id),
  ]).toEqual([204, '', null, original]);
});

it('keeps an image sharing switch that is on and saves one that is off as absent', async () => {
  const { app, store } = testApp();
  await store.put(chartFixture());
  const on = { ...assistant, sendImages: true };
  expect((await app.request(path, put(on))).status).toBe(204);
  expect(await (await app.request(path)).json()).toEqual(on);
  expect((await app.request(path, put({ ...assistant, sendImages: false }))).status).toBe(204);
  const off = await (await app.request(path)).json();
  expect([off, 'sendImages' in off]).toEqual([assistant, false]);
});

it('keeps the accepted source and a reply that needs rows', async () => {
  const { app, store } = testApp();
  await store.put(chartFixture());
  const record: AssistantRecord = {
    sendRows: false,
    rowChoice: 'on',
    rowScope: {
      version: 1,
      owner: 'member',
      chart: 'chart-1',
      destination: 'openai',
      source: 'snapshot',
      via: 'public',
    },
    acceptedPublicSource: {
      datasets: ['census/income'],
      retrievedAt: '2026-12-01T00:00:00.000Z',
      fingerprint: 'a'.repeat(64),
    },
    transcript: {
      entries: [
        {
          role: 'assistant',
          id: 'a',
          text: '',
          status: 'failed',
          changes: [],
          error: 'This needs individual chart rows. They are off.',
          needs: 'rows',
        },
        {
          role: 'assistant',
          id: 'b',
          text: 'Updated.',
          status: 'stopped',
          changes: [
            { operation: 'text.set', label: 'Set the title to “Jobs”' },
            {
              operation: 'data.setColumnType',
              label: 'Read Month as text',
              notice: 'The horizontal axis still shows Month as dates.',
            },
          ],
          reversal: 'undone',
        },
      ],
    },
  };
  expect(AssistantRecordSchema.parse(record)).toEqual(record);
  expect((await app.request(path, put(record))).status).toBe(204);
  expect(await (await app.request(path)).json()).toEqual(record);
});

it('keeps an unfinished request and the marker on a local comparison', async () => {
  const { app, store } = testApp();
  await store.put(chartFixture());
  const record = {
    sendRows: false,
    requestMode: { replyId: 'a', kind: 'continuation' },
    continuation: {
      brief: ['Extend this to 48 months', 'Title it “Four years of rent”'],
      source: 'b'.repeat(64),
      rows: 48,
      columns: 2,
    },
    transcript: {
      entries: [
        { role: 'assistant', id: 'a', text: '', status: 'done', changes: [], comparison: 'local' },
      ],
    },
  };
  expect((await app.request(path, put(record))).status).toBe(204);
  expect(await (await app.request(path)).json()).toEqual(record);
});

it.each([
  ['no messages', { brief: [] }],
  ['a message that is not text', { brief: ['Add 2022', 1] }],
  ['more than 20 messages', { brief: Array(21).fill('Again') }],
  ['more than 20,000 characters', { brief: ['a'.repeat(20_001)] }],
  ['a negative row count', { rows: -1 }],
  ['no source', { source: undefined }],
])('drops an unfinished request with %s and keeps the conversation', async (_, change) => {
  const { app, store } = testApp();
  await store.put(chartFixture());
  const continuation = { brief: ['Add 2022'], source: 'b', rows: 48, columns: 2, ...change };
  expect((await app.request(path, put({ ...assistant, continuation }))).status).toBe(204);
  expect(await (await app.request(path)).json()).toEqual(assistant);
});

it.each([
  ['an accepted source that is a list', { acceptedPublicSource: [] }],
  [
    'an accepted source with a dataset that is not text',
    { acceptedPublicSource: { datasets: [1], retrievedAt: '', fingerprint: '' } },
  ],
  ['a request mode of no known kind', { requestMode: { replyId: 'a', kind: 'other' } }],
])('drops %s and keeps the conversation', async (_, damaged) => {
  const { app, store } = testApp();
  await store.put(chartFixture());
  expect((await app.request(path, put({ ...assistant, ...damaged }))).status).toBe(204);
  expect(await (await app.request(path)).json()).toEqual(assistant);
});

it('keeps a failed reply without a row offer it cannot read', async () => {
  const { app, store } = testApp();
  await store.put(chartFixture());
  const reply = { role: 'assistant', id: 'a', text: '', status: 'failed', changes: [] };
  const record = (entry: object) => ({ sendRows: true, transcript: { entries: [entry] } });
  const response = await app.request(path, put(record({ ...reply, needs: 'images' })));
  expect(response.status).toBe(204);
  expect(await (await app.request(path)).json()).toEqual(record(reply));
});

const malformedRecords: [unknown, string][] = [
  [[], 'The assistant "record" field must be an object.'],
  [{}, 'The assistant "sendRows" field must be true or false.'],
  [
    { sendRows: 'yes', transcript: { entries: [] } },
    'The assistant "sendRows" field must be true or false.',
  ],
  ...['yes', null, 1].map((sendImages): [unknown, string] => [
    { sendRows: true, sendImages, transcript: { entries: [] } },
    'The assistant "sendImages" field must be true or false.',
  ]),
  [{ sendRows: true }, 'The assistant "transcript" field must be an object.'],
  [
    { sendRows: true, transcript: { entries: {} } },
    'The assistant "transcript.entries" field must be a list.',
  ],
  [
    { sendRows: true, transcript: { entries: [null] } },
    'The assistant "transcript.entries.0" field must be an object.',
  ],
  ...[
    [{ role: 'unknown', id: 'a', text: '' }, 'role', 'must be you, assistant or divider.'],
    [{ role: 'you', text: '' }, 'id', 'must be text.'],
    [{ role: 'you', id: 'a', text: 1 }, 'text', 'must be text.'],
    [{ role: 'you', id: 'a', text: '', context: false }, 'context', 'must be text.'],
    [
      { role: 'assistant', id: 'a', text: '', status: 'unknown', changes: [] },
      'status',
      'is not a reply status.',
    ],
    [
      { role: 'assistant', id: 'a', text: '', status: 'done', changes: {} },
      'changes',
      'must be a list.',
    ],
    [
      { role: 'assistant', id: 'a', text: '', status: 'done', changes: [null] },
      'changes.0',
      'must be an object.',
    ],
    [
      { role: 'assistant', id: 'a', text: '', status: 'done', changes: [{ label: false }] },
      'changes.0.label',
      'must be text.',
    ],
    [
      {
        role: 'assistant',
        id: 'a',
        text: '',
        status: 'done',
        changes: [{ label: '', operation: 'unknown' }],
      },
      'changes.0.operation',
      'must name an operation.',
    ],
    [
      {
        role: 'assistant',
        id: 'a',
        text: '',
        status: 'done',
        changes: [{ label: '', operation: 'document.setTitle', ref: 1 }],
      },
      'changes.0.ref',
      'must be text.',
    ],
    [
      { role: 'assistant', id: 'a', text: '', status: 'done', changes: [], error: false },
      'error',
      'must be text.',
    ],
    [
      { role: 'assistant', id: 'a', text: '', status: 'failed', changes: [], detail: 1 },
      'detail',
      'must be text.',
    ],
    [
      { role: 'assistant', id: 'a', text: '', status: 'failed', changes: [], retryable: 'yes' },
      'retryable',
      'must be true or false.',
    ],
  ].map(([entry, field, requirement]): [unknown, string] => [
    { sendRows: true, transcript: { entries: [entry] } },
    `The assistant "transcript.entries.0.${field}" field ${requirement}`,
  ]),
];
it.each(malformedRecords)(
  'refuses a malformed assistant field %j with its field name',
  async (value, message) => {
    const { app, store } = testApp();
    await store.put({ ...chartFixture(), assistant });
    const original = await store.get('chart-1');
    const response = await app.request(path, put(value));
    const envelope = ErrorEnvelope.parse(await response.json());
    expect([response.status, envelope, await store.get('chart-1')]).toEqual([
      400,
      {
        error: {
          code: 'invalid_assistant',
          message,
          requestId: response.headers.get('x-request-id') ?? '',
        },
      },
      original,
    ]);
  },
);

it('rebuilds malformed wire refusals as typed format errors in the HTTP adapter', async () => {
  const { app, store } = testApp();
  await store.put(chartFixture());
  const http = createHttpStore('http://127.0.0.1', {
    fetch: Object.assign(
      async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) =>
        app.request(String(input), init),
      { preconnect: fetch.preconnect },
    ),
    token: { currentToken: () => 'test-token', refreshToken: async () => null },
  });
  const write = http.putAssistant('chart-1', JSON.parse('{"sendRows":"wrong"}'));
  await expect(write).rejects.toBeInstanceOf(AssistantRecordError);
  await expect(write).rejects.toHaveProperty(
    'message',
    'The assistant "sendRows" field must be true or false.',
  );
});

it.each(['GET', 'PUT'])('returns 404 for %s of an unknown chart assistant', async (method) => {
  const { app } = testApp();
  const response = await app.request(path, method === 'PUT' ? put(assistant) : {});
  expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
    404,
    {
      error: {
        code: 'not_found',
        message: 'There is no chart chart-1.',
        id: 'chart-1',
        requestId: response.headers.get('x-request-id') ?? '',
      },
    },
  ]);
});

const unreadableBodies: [string, string, number, ErrorCode][] = [
  ['application/json', '{', 400, 'bad_request'],
  ['text/plain', '{}', 415, 'unsupported_media_type'],
];
it.each(unreadableBodies)(
  'refuses an unreadable %s body',
  async (contentType, body, status, code) => {
    const { app } = testApp();
    const response = await app.request(path, {
      method: 'PUT',
      headers: { 'content-type': contentType },
      body,
    });
    expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
      status,
      {
        error: {
          code,
          message: code === 'bad_request' ? 'Invalid request.' : 'Expected a JSON body.',
          requestId: response.headers.get('x-request-id') ?? '',
        },
      },
    ]);
  },
);

it.each([
  ...malformedRecords.map(([value]): [unknown, boolean] => [value, false]),
  [assistant, true],
  [{ ...assistant, sendImages: true }, true],
  [
    {
      sendRows: false,
      transcript: {
        entries: [
          {
            role: 'assistant',
            id: 'a',
            text: '',
            status: 'failed',
            changes: [],
            error: 'It couldn’t finish.',
            detail: '“limit” must be a positive integer.',
            retryable: true,
          },
        ],
      },
    },
    true,
  ],
])('the HTTP assistant schema and parser agree on %j', (value, accepted) => {
  const schema = AssistantRecordSchema.safeParse(value);
  expect(schema.success).toBe(accepted);
  if (accepted) expect(schema.data).toEqual(parseAssistantRecord(value));
  else expect(() => parseAssistantRecord(value)).toThrow(AssistantRecordError);
});
