/** Shared helpers for the OpenData client tests: the API's base URL, answering it through the Node test network, and JSON responses. */

import { network } from '@openstudio/assistant/test/network/node';
import { logRequests, type RequestLog } from '@openstudio/assistant/test/network/request-log';
import { http } from 'msw';

export const BASE = 'https://api.example.test';

/**
 * Answers every request to the API at `BASE` with `respond` for the rest of the test.
 * @returns The log of what the client sent there.
 */
export function answerOpenData(
  respond: (request: Request) => Response | Promise<Response>,
): RequestLog {
  network.use(http.all(`${BASE}/*`, ({ request }) => respond(request)));
  return logRequests(network, (url) => url.origin === BASE);
}

export function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
}
