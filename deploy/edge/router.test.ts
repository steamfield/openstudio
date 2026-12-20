/** No request may reach the private origin when the Worker has no shared secret. */
import { expect, test } from 'bun:test';
import router from './router';

test('the router fails closed before fetching a private path when only the origin is set', async () => {
  const result = await router.fetch(new Request('https://studio.example.org/request/abc'), {
    ASSETS: { fetch: async () => new Response('public asset') },
    OPENSTUDIO_ORIGIN: 'https://origin.invalid',
  });
  expect([result.status, result.headers.get('Cache-Control')]).toEqual([503, 'no-store']);
});
