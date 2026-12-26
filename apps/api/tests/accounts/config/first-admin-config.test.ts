/** Covers the settings for session length and for creating the first admin without a setup code. */
import { expect, test } from 'bun:test';
import { parseLocalArgs, UsageError } from '../../../src/cli/args';

const env = {
  OPENSTUDIO_ACCOUNTS: '1',
  OPENSTUDIO_SECRET: 'accounts-secret-with-32-characters',
  OPENSTUDIO_PUBLIC_URL: 'https://studio.example.org',
};
const organization = {
  OPENSTUDIO_OIDC_ISSUER: 'https://identity.example.org',
  OPENSTUDIO_OIDC_CLIENT_ID: 'desk',
  OPENSTUDIO_OIDC_CLIENT_SECRET: 'test-secret',
  OPENSTUDIO_OIDC_ONLY: '1',
};
const admin = {
  OPENSTUDIO_ADMIN_EMAIL: ' Dana@Example.org ',
  OPENSTUDIO_ADMIN_PASSWORD: 'correct horse battery',
  OPENSTUDIO_WORKSPACE: ' Metro Desk ',
};
const accounts = (values: Record<string, string>) =>
  parseLocalArgs(['local'], { ...env, ...values }).accounts;

test('unset settings leave the setup code and the session length as they were', () => {
  expect(accounts({ OPENSTUDIO_SESSION_HOURS: '', OPENSTUDIO_ADMIN_EMAIL: '' })).toEqual({
    secret: env.OPENSTUDIO_SECRET,
  });
});

test('the first admin keeps a password only while passwords are on', () => {
  const created = { email: 'dana@example.org', workspace: 'Metro Desk' };
  expect(accounts(admin)?.firstAdmin).toEqual({ ...created, password: 'correct horse battery' });
  expect(accounts({ ...organization, ...admin })?.firstAdmin).toEqual(created);
  expect(
    accounts({ ...organization, ...admin, OPENSTUDIO_ADMIN_PASSWORD: '' })?.firstAdmin,
  ).toEqual(created);
});

const TOGETHER =
  'Set OPENSTUDIO_ADMIN_EMAIL, OPENSTUDIO_ADMIN_PASSWORD and OPENSTUDIO_WORKSPACE together.';
test.each([
  ['no password', { OPENSTUDIO_ADMIN_PASSWORD: '' }, TOGETHER],
  ['no workspace', { OPENSTUDIO_WORKSPACE: '' }, TOGETHER],
  ['no email', { OPENSTUDIO_ADMIN_EMAIL: '' }, TOGETHER],
  [
    'no email under organization-only sign-in',
    { ...organization, OPENSTUDIO_ADMIN_EMAIL: '' },
    'Set OPENSTUDIO_ADMIN_EMAIL and OPENSTUDIO_WORKSPACE together.',
  ],
  [
    'a malformed email',
    { OPENSTUDIO_ADMIN_EMAIL: 'dana' },
    'Set OPENSTUDIO_ADMIN_EMAIL to an email address like dana@example.org.',
  ],
  [
    'an email Better Auth would refuse',
    { OPENSTUDIO_ADMIN_EMAIL: 'dana@exa_mple.org' },
    'Set OPENSTUDIO_ADMIN_EMAIL to an email address like dana@example.org.',
  ],
  [
    'a short password',
    { OPENSTUDIO_ADMIN_PASSWORD: 'short' },
    'Set OPENSTUDIO_ADMIN_PASSWORD to a password of 12 to 256 characters.',
  ],
  [
    'a long workspace name',
    { OPENSTUDIO_WORKSPACE: 'x'.repeat(61) },
    'Set OPENSTUDIO_WORKSPACE to a name of 60 characters or fewer.',
  ],
])('refuses a first admin with %s', (_name, values, message) => {
  expect(() => accounts({ ...admin, ...values })).toThrow(new UsageError(message));
});

test('a session lasts from 1 to 720 whole hours', () => {
  expect(
    ['1', '720'].map((hours) => accounts({ OPENSTUDIO_SESSION_HOURS: hours })?.sessionHours),
  ).toEqual([1, 720]);
  for (const hours of ['0', '721', '8h', '1.5', '-1', '1e2'])
    expect(() => accounts({ OPENSTUDIO_SESSION_HOURS: hours })).toThrow(
      new UsageError('Set OPENSTUDIO_SESSION_HOURS to a whole number of hours from 1 to 720.'),
    );
});
