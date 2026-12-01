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

const malformedRecords: [unknown, string][] = [
  [null, 'record'],
  [[], 'record'],
  [{}, 'sendRows'],
  [{ sendRows: 'yes', transcript: { entries: [] } }, 'sendRows'],
  [{ sendRows: true }, 'transcript'],
  [{ sendRows: true, transcript: { entries: {} } }, 'transcript.entries'],
  [{ sendRows: true, transcript: { entries: [null] } }, 'transcript.entries.0'],
  ...[
    [{ role: 'unknown', id: 'a', text: '' }, 'role'],
    [{ role: 'you', text: '' }, 'id'],
    [{ role: 'you', id: 'a', text: 1 }, 'text'],
    [{ role: 'you', id: 'a', text: '', context: false }, 'context'],
    [{ role: 'assistant', id: 'a', text: '', status: 'unknown', changes: [] }, 'status'],
    [{ role: 'assistant', id: 'a', text: '', status: 'done', changes: {} }, 'changes'],
    [{ role: 'assistant', id: 'a', text: '', status: 'done', changes: [null] }, 'changes.0'],
    [
      { role: 'assistant', id: 'a', text: '', status: 'done', changes: [{ label: false }] },
      'changes.0.label',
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
    ],
    [{ role: 'assistant', id: 'a', text: '', status: 'done', changes: [], error: false }, 'error'],
  ].map(([entry, field]): [unknown, string] => [
    { sendRows: true, transcript: { entries: [entry] } },
    `transcript.entries.0.${field}`,
  ]),
];
it.each(
  malformedRecords,
)('refuses a malformed assistant field %j with its field name', async (value, field) => {
  // Null is the wire's clear operation, but is not itself an AssistantRecord.
  if (value === null) {
    expect(() => parseAssistantRecord(value)).toThrow(AssistantRecordError);
    return;
  }
  const { app, store } = testApp();
  await store.put({ ...chartFixture(), assistant });
  const original = await store.get('chart-1');
  const response = await app.request(path, put(value));
  const envelope = ErrorEnvelope.parse(await response.json());
  expect([response.status, envelope, await store.get('chart-1')]).toEqual([
    400,
    {
      error: {
        code: 'bad_request',
        message: expect.stringContaining(`"${field}"`),
        requestId: response.headers.get('x-request-id') ?? '',
      },
    },
    original,
  ]);
});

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
it.each(
  unreadableBodies,
)('refuses an unreadable %s body', async (contentType, body, status, code) => {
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
});
