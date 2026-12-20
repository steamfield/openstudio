/** A refused publication must never silently retry as a CSRF failure. */
import { network } from '@openstudio/test-network/node';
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
  const requests: unknown[] = [];
  network.use(
    studioRoute(origin, async ({ request }) => {
      requests.push([
        request.method,
        request.url,
        request.headers.get('if-match'),
        request.headers.get('x-openstudio-token'),
        await request.json(),
      ]);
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
  expect(requests).toEqual([
    [
      'POST',
      `${origin}/_studio/v1/charts/chart-1/publish`,
      '"3"',
      'token',
      { expectedVersion: 1, noindex: true },
    ],
  ]);
});
it('refuses partial list and status responses before an editor can render them', async () => {
  network.use(
    studioRoute(origin, () =>
      Response.json({ published: true, enabled: true, charts: [{ chartId: 'x' }] }),
    ),
  );
  await expect(client().status('x')).rejects.toBeInstanceOf(StoreUnavailableError);
  await expect(client().list()).rejects.toBeInstanceOf(StoreUnavailableError);
});
