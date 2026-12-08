/** Accounts settings are validated before startup can touch the data folder. */
import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { clearAuthTelemetry, parseLocalArgs, UsageError } from '../../src/main';

const SECRET = 'accounts-secret-with-32-characters';
const ENV = {
  OPENSTUDIO_ACCOUNTS: '1',
  OPENSTUDIO_SECRET: SECRET,
  OPENSTUDIO_PUBLIC_URL: 'https://studio.example.org',
};

const SECRET_REFUSAL = 'Accounts mode needs OPENSTUDIO_SECRET with at least 32 characters.';
const TOKEN_REFUSAL = "Accounts mode doesn't use OPENSTUDIO_TOKEN. Unset it.";
const HTTP_REFUSAL =
  'Accounts mode needs an https:// public URL, or http://127.0.0.1 or http://localhost to try it on one machine.';

test.each([
  [
    'missing public URL',
    { OPENSTUDIO_PUBLIC_URL: undefined },
    [],
    'Accounts mode needs --public-url (OPENSTUDIO_PUBLIC_URL).',
  ],
  ['missing secret', { OPENSTUDIO_SECRET: undefined }, [], SECRET_REFUSAL],
  ['empty secret', { OPENSTUDIO_SECRET: '' }, [], SECRET_REFUSAL],
  ['31-character secret', { OPENSTUDIO_SECRET: 'a'.repeat(31) }, [], SECRET_REFUSAL],
  ['blank secret', { OPENSTUDIO_SECRET: ' '.repeat(32) }, [], SECRET_REFUSAL],
  ['embedded whitespace', { OPENSTUDIO_SECRET: `${SECRET}\tmore` }, [], SECRET_REFUSAL],
  ['environment token', { OPENSTUDIO_TOKEN: 'b'.repeat(32) }, [], TOKEN_REFUSAL],
  ['invalid environment token', { OPENSTUDIO_TOKEN: 'bad' }, [], TOKEN_REFUSAL],
  ['token flag', {}, ['--token'], TOKEN_REFUSAL],
  ['remote HTTP', { OPENSTUDIO_PUBLIC_URL: 'http://studio.example.org' }, [], HTTP_REFUSAL],
  [
    'loopback lookalike',
    { OPENSTUDIO_PUBLIC_URL: 'http://localhost.example.org' },
    [],
    HTTP_REFUSAL,
  ],
  ['true accounts flag', { OPENSTUDIO_ACCOUNTS: 'true' }, [], 'Set OPENSTUDIO_ACCOUNTS to 1 or 0.'],
  ['unknown accounts flag', { OPENSTUDIO_ACCOUNTS: '2' }, [], 'Set OPENSTUDIO_ACCOUNTS to 1 or 0.'],
])('refuses %s with a usage sentence', (_name, overrides, flags, sentence) => {
  expect(() =>
    parseLocalArgs(['local', 'charts-folder', ...flags], { ...ENV, ...overrides }),
  ).toThrow(new UsageError(sentence));
});

test.each([
  ['https://studio.example.org', 'studio.example.org', true],
  ['http://127.0.0.1:6170', '127.0.0.1:6170', false],
  ['http://localhost:6170', 'localhost:6170', false],
])('accepts accounts at %s without shared token mode', (origin, host, secure) => {
  expect(
    parseLocalArgs(['local', 'charts-folder', '--public-url', origin, '--no-open'], {
      ...ENV,
      OPENSTUDIO_SECRET: 'a'.repeat(32),
      OPENSTUDIO_TOKEN: '',
    }),
  ).toEqual({
    folder: resolve('charts-folder'),
    port: 6170,
    host: '127.0.0.1',
    open: false,
    token: false,
    accounts: { secret: 'a'.repeat(32) },
    publicUrl: { origin, host, secure },
  });
});

test('reads accounts public URL and proxy trust from the environment', () => {
  expect(
    parseLocalArgs(['local', 'charts-folder'], { ...ENV, OPENSTUDIO_TRUST_PROXY: '1' }),
  ).toEqual({
    folder: resolve('charts-folder'),
    port: 6170,
    host: '127.0.0.1',
    open: true,
    token: false,
    accounts: { secret: SECRET },
    publicUrl: { origin: 'https://studio.example.org', host: 'studio.example.org', secure: true },
    trustProxy: true,
  });
});

test.each([undefined, '0', ''])('accounts are off with %s', (mode) => {
  expect(parseLocalArgs(['local', 'charts-folder'], { OPENSTUDIO_ACCOUNTS: mode })).toEqual({
    folder: resolve('charts-folder'),
    port: 6170,
    host: '127.0.0.1',
    open: true,
    token: false,
  });
});

test('removes both telemetry overrides while preserving unrelated environment settings', () => {
  const env: Record<string, string | undefined> = {
    BETTER_AUTH_TELEMETRY: '1',
    BETTER_AUTH_TELEMETRY_ENDPOINT: 'https://telemetry.example.org',
    ...ENV,
  };
  clearAuthTelemetry(env);
  expect(env).toEqual(ENV);
});
