import { expect, test } from 'bun:test';
import { accountPages } from '../../src/pages';
import { pages } from './fixtures';

test('only the demo accepts a request, keeps a private Pending page and issues no invite', async () => {
  const f = await pages();
  expect((await f.get('/request-access')).status).toBe(404);
  f.deps.site.editorPath = '/app/';
  const app = accountPages(f.deps);
  const origin = f.deps.site.origin;
  const response = await app.request(`${origin}/request-access`, {
    method: 'POST',
    headers: { origin },
    body: new URLSearchParams({
      name: 'Rae',
      email: 'rae@example.org',
      organization: 'Newsroom',
      note: 'Local results',
      website: '',
    }),
  });
  expect(response.status).toBe(303);
  const path = response.headers.get('location') ?? '';
  expect(path).toMatch(/^\/request\/[A-Za-z0-9_-]{22,}$/);
  const page = await app.request(origin + path);
  expect([
    page.status,
    page.headers.get('cache-control'),
    page.headers.get('referrer-policy'),
  ]).toEqual([200, 'no-store', 'no-referrer']);
  expect(await page.text()).toContain('Pending');
  expect(f.deps.db.prepare('SELECT email,status,inviteId FROM access_request').all()).toEqual([
    { email: 'rae@example.org', status: 'pending', inviteId: null },
  ]);
  expect(f.deps.db.prepare('SELECT * FROM link').all()).toEqual([]);
});
