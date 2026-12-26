/** Enabling a provider only applies to the trusted issuer and client the admin reviewed. */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { addMember } from '../../helpers/accounts';
import { type Fixture, fixture, success } from './fixture';

let f: Fixture;
const path = '/admin/sign-in';
const provider = {
  issuer: 'https://identity.example.org',
  clientId: 'studio',
  clientSecret: 'private',
};
beforeEach(async () => {
  f = await fixture();
});
afterEach(() => f.deps.db.close());
test('sign-in settings expose the callback, never credentials, and default to password only', async () => {
  const callback = `${f.deps.site.origin}/sign-in/oidc/callback`;
  await success(await f.request(path), 200, {
    issuer: null,
    enabled: false,
    only: false,
    callback,
  });
  expect((await f.request(path, 'PUT', { enabled: true })).status).toBe(400);
  f.deps.oidc = provider;
  const expected = { only: false, issuer: provider.issuer, callback };
  await success(await f.request(path), 200, { ...expected, enabled: false });
  await success(await f.request(path, 'PUT', { enabled: true }), 200, {
    ...expected,
    enabled: true,
  });
  await success(await f.request(path), 200, { ...expected, enabled: true });
  f.deps.oidc = { ...provider, clientId: 'another' };
  await success(await f.request(path), 200, { ...expected, enabled: false });
  f.deps.oidc = provider;
  await success(await f.request(path, 'PUT', { enabled: false }), 200, {
    ...expected,
    enabled: false,
  });
  await success(await f.request(path), 200, { ...expected, enabled: false });
});
test('rejects malformed switches and enforces admin access before validation', async () => {
  f.deps.oidc = provider;
  for (const body of [{}, { enabled: 1 }, { enabled: 'false' }, { enabled: true, issuer: 'other' }])
    expect((await f.request(path, 'PUT', body)).status).toBe(400);
  f.actAs(await addMember(f.deps, { name: 'Bo', email: 'bo@example.org' }));
  expect((await f.request(path)).status).toBe(403);
  expect((await f.request(path, 'PUT', {})).status).toBe(403);
});
