/** Request logs keep send order even when bodies finish reading in a different order. */

import { EventEmitter } from 'node:events';
import { logRequests } from '@openstudio/test-network/request-log';
import { expect, it } from 'vitest';

it('keeps a dense request list while an earlier body is still being read', async () => {
  const events = new EventEmitter();
  const log = logRequests({ events }, () => true);
  const body = Promise.withResolvers<string>();
  const first = 'http://assistant.test/v1/first';
  const second = 'http://assistant.test/v1/second';
  const headers = { 'Content-Type': 'application/json' };
  const init = {
    method: 'POST',
    headers,
    duplex: 'half',
    body: new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(new TextEncoder().encode(await body.promise));
        controller.close();
      },
    }),
  };
  events.emit('request:start', { request: new Request(first, init) });
  events.emit('request:start', {
    request: new Request(second, { method: 'POST', headers, body: '{"turn":2}' }),
  });
  try {
    await expect.poll(() => log.requests[1]?.body).toEqual({ turn: 2 });
    expect(log.requests.map(({ url }) => url)).toEqual([first, second]);
  } finally {
    body.resolve('{"turn":1}');
    await log.sent();
  }
  expect(await log.sent()).toEqual([
    {
      method: 'POST',
      url: first,
      headers: { 'content-type': 'application/json' },
      body: { turn: 1 },
    },
    {
      method: 'POST',
      url: second,
      headers: { 'content-type': 'application/json' },
      body: { turn: 2 },
    },
  ]);
});
