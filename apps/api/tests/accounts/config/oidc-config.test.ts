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

test.each(['common/v2.0', 'organizations/v2.0', 'consumers/v2.0', 'common'])(
  'refuses the Microsoft issuer that takes accounts from other organizations (%s)',
  (path) => {
    expect(() =>
      settings({ OPENSTUDIO_OIDC_ISSUER: `https://login.microsoftonline.com/${path}` }),
    ).toThrow(
      new UsageError(
        'Set OPENSTUDIO_OIDC_ISSUER to https://login.microsoftonline.com/<tenant ID>/v2.0 with your own tenant ID. common, organizations and consumers let in accounts from outside your organization.',
      ),
    );
  },
);

test("accepts one Microsoft tenant's issuer", () => {
  const issuer = 'https://login.microsoftonline.com/72f988bf-86f1-41af-91ab-2d7cd011db47/v2.0';
  expect(settings({ OPENSTUDIO_OIDC_ISSUER: issuer })?.issuer).toBe(issuer);
});

test('reads who the provider may let in, with domains trimmed, lowercased and listed once', () => {
  const provider = {
    issuer: env.OPENSTUDIO_OIDC_ISSUER,
    clientId: 'desk',
    clientSecret: 'test-secret',
  };
  expect(
    settings({
      OPENSTUDIO_OIDC_TRUST_EMAIL: '1',
      OPENSTUDIO_OIDC_ALLOWED_DOMAINS: 'Example.org, news.example.org,example.org',
      OPENSTUDIO_OIDC_ONLY: '1',
    }),
  ).toEqual({
    ...provider,
    trustEmail: true,
    allowedDomains: ['example.org', 'news.example.org'],
    only: true,
  });
  expect(
    settings({
      OPENSTUDIO_OIDC_TRUST_EMAIL: '0',
      OPENSTUDIO_OIDC_ALLOWED_DOMAINS: ' ',
      OPENSTUDIO_OIDC_ONLY: '',
    }),
  ).toEqual(provider);
});

test.each([
  ['TRUST_EMAIL', 'yes', 'Set OPENSTUDIO_OIDC_TRUST_EMAIL to 1 or 0.'],
  ['ONLY', 'true', 'Set OPENSTUDIO_OIDC_ONLY to 1 or 0.'],
  ...['@example.org', '*.example.org', 'example', 'example.org,,', 'a b.org'].map(
    (value) =>
      [
        'ALLOWED_DOMAINS',
        value,
        'Set OPENSTUDIO_OIDC_ALLOWED_DOMAINS to email domains separated by commas, such as example.org,news.example.org.',
      ] as const,
  ),
])('refuses %s set to %p', (field, value, message) => {
  expect(() => settings({ [`OPENSTUDIO_OIDC_${field}`]: value })).toThrow(new UsageError(message));
});

test('refuses organization sign-in rules without a provider', () => {
  expect(() =>
    settings({
      OPENSTUDIO_OIDC_ISSUER: '',
      OPENSTUDIO_OIDC_CLIENT_ID: '',
      OPENSTUDIO_OIDC_CLIENT_SECRET: '',
      OPENSTUDIO_OIDC_ONLY: '1',
    }),
  ).toThrow(
    new UsageError(
      'Set OPENSTUDIO_OIDC_ISSUER, OPENSTUDIO_OIDC_CLIENT_ID and OPENSTUDIO_OIDC_CLIENT_SECRET to use the other organization sign-in settings.',
    ),
  );
});
