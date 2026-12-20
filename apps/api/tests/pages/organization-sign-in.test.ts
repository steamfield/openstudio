/** Even when enabled, an unavailable identity provider must leave passwords usable. */
import { expect, test } from 'bun:test';
import { setSignInEnabled } from '../../src/accounts/oidc/settings';
import { PASSWORD } from '../helpers/accounts';
import { pages } from './fixtures';

test('only enabled organizations offer single sign-in and an unavailable provider keeps password recovery', async () => {
  const f = await pages({ secure: false });
  f.deps.oidc = { issuer: 'http://127.0.0.1:1', clientId: 'studio', clientSecret: 'private' };
  const signIn = async () => (await f.get('/sign-in')).text();
  expect(await signIn()).not.toContain('/sign-in/oidc');
  setSignInEnabled(f.deps, true);
  expect(await signIn()).toContain('action="/sign-in/oidc"');
  expect(
    (await f.post('/sign-in/oidc', {}, { origin: 'https://elsewhere.example.org' })).status,
  ).toBe(403);
  const response = await f.post('/sign-in/oidc');
  expect(response.status).toBe(503);
  const body = await response.text();
  expect(body).toContain('action="/sign-in"');
  expect(body).not.toContain('private');
  expect((await f.post('/sign-in', { email: 'ada@example.org', password: PASSWORD })).status).toBe(
    303,
  );
  setSignInEnabled(f.deps, false);
  expect(await signIn()).not.toContain('/sign-in/oidc');
});
