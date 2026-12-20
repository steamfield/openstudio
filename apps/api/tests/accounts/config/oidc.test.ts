/** A trusted operator supplies the only provider, before any migrations or discovery. */
import { expect, test } from 'bun:test';
import { parseLocalArgs, UsageError } from '../../../src/cli/args';

const env = {
  OPENSTUDIO_ACCOUNTS: '1',
  OPENSTUDIO_SECRET: 'accounts-secret-with-32-characters',
  OPENSTUDIO_PUBLIC_URL: 'https://studio.example.org',
  OPENSTUDIO_OIDC_ISSUER: 'https://identity.example.org/desk',
  OPENSTUDIO_OIDC_CLIENT_ID: 'desk',
  OPENSTUDIO_OIDC_CLIENT_SECRET: 'test-secret',
};
const settings = (values: Record<string, string>) =>
  parseLocalArgs(['local'], { ...env, ...values }).accounts?.oidc;

test('accepts an issuer with a path and restricts insecure discovery to a local test pair', () => {
  const creds = { clientId: 'desk', clientSecret: 'test-secret' };
  expect(settings({})).toEqual({ issuer: env.OPENSTUDIO_OIDC_ISSUER, ...creds });
  expect(
    settings({
      OPENSTUDIO_PUBLIC_URL: 'http://localhost:6170',
      OPENSTUDIO_OIDC_ISSUER: 'http://127.0.0.1:8000',
    }),
  ).toEqual({ issuer: 'http://127.0.0.1:8000', ...creds });
});
test.each([
  ['ISSUER', ''],
  ['ISSUER', 'abc'],
  ['ISSUER', 'https://u:p@test.org'],
  ['ISSUER', 'https://test.org#'],
  ['ISSUER', 'https://test.org?x=y'],
  ['ISSUER', 'http://localhost:8000'],
  ['ISSUER', 'http://provider.example.org'],
  ['CLIENT_ID', ' '],
  ['CLIENT_SECRET', ''],
])('rejects unsafe or incomplete provider %s (%s)', (field, value) => {
  expect(() => settings({ [`OPENSTUDIO_OIDC_${field}`]: value })).toThrow(UsageError);
});
