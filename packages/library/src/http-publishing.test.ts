/** A refused publication must never silently retry as a CSRF failure. */
import { network } from '@openstudio/test-network/node';
import { logRequests } from '@openstudio/test-network/request-log';
import { studioRoute } from '@openstudio/test-network/studio';
import { expect, it } from 'vitest';
import { StoreUnavailableError } from './errors';
import { createHttpPublishing } from './http-publishing';

const origin = 'https://studio.example.org';
function client() {
  return createHttpPublishing({
    base: origin,
    fetch: globalThis.fetch,
    token: {
      currentToken: () => 'token',
      async refreshToken() {
        throw new Error('Unexpected refresh');
      },
    },
  });
}
it('sends the saved revision and publication version and preserves a publishing-off refusal', async () => {
  const log = logRequests(network, (url) => url.origin === origin);
  network.use(
    studioRoute(origin, () => {
      return Response.json(
        { error: { code: 'publish_off', message: 'Publishing is off.' } },
        { status: 403 },
      );
    }),
  );
  await expect(
    client().publish('chart-1', 3, { expectedVersion: 1, noindex: true }),
  ).rejects.toMatchObject({
    name: 'PublishRefusedError',
    reason: 'publish_off',
    message: 'Publishing is off.',
  });
  expect(await log.sent()).toEqual([
    {
      method: 'POST',
      url: `${origin}/_studio/v1/charts/chart-1/publish`,
      headers: {
        accept: '*/*',
        'cache-control': 'no-cache',
        origin,
        pragma: 'no-cache',
        'if-match': '"3"',
        'x-openstudio-token': 'token',
        'content-type': 'application/json',
      },
      body: { expectedVersion: 1, noindex: true },
    },
  ]);
});
it.each(['status', 'list'] as const)(
  'refuses a partial %s response before rendering it',
  async (method) => {
    network.use(
      studioRoute(origin, () =>
        Response.json({ published: true, enabled: true, charts: [{ chartId: 'x' }] }),
      ),
    );
    await expect(
      method === 'status' ? client().status('x') : client().list(),
    ).rejects.toBeInstanceOf(StoreUnavailableError);
  },
);
