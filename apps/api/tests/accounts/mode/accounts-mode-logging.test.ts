/** Checks refusal logging through real responses without trusting arbitrary JSON bodies. */
import { expect, test } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../../src/app';
import { createLogger } from '../../../src/logging';

test.each([
  ['non-envelope JSON', JSON.stringify({ error: { code: 'forbidden', message: 'Other refusal' } })],
  ['malformed JSON', '{'],
])('a 403 with %s keeps its response and logs no envelope code', async (_label, body) => {
  const records: Record<string, unknown>[] = [];
  const app = createApp({
    mode: 'local',
    folder: '/charts',
    token: 'test-token',
    version: 'test',
    store: createMemoryStore(),
    assets: { embedded: new Map() },
    logger: createLogger('info', {
      write: (line: string) => {
        records.push(JSON.parse(line));
      },
    }),
  });
  app.get('/_studio/v1/other-refusal', (c) =>
    c.body(body, 403, { 'content-type': 'application/json' }),
  );
  const response = await app.request('/_studio/v1/other-refusal', {
    headers: {
      host: '127.0.0.1',
      'x-openstudio-token': 'test-token',
      'x-request-id': 'other-refusal',
    },
  });
  expect([response.status, await response.text(), records]).toEqual([
    403,
    body,
    [
      {
        level: 'info',
        time: expect.any(String),
        msg: 'request',
        requestId: 'other-refusal',
        method: 'GET',
        route: '/_studio/v1/other-refusal',
        status: 403,
        durationMs: expect.any(Number),
      },
    ],
  ]);
});
