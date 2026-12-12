/** Covers parsing public mode settings from flags and the environment, and their refusals. */
import { afterEach, expect, test } from 'bun:test';
import { parseLocalArgs, UsageError } from '../../src/cli/args';
import { LOG_LEVELS } from '../../src/logging';
import { PublicUrlError } from '../../src/public-url';
import {
  envToken,
  HOME,
  harness,
  PROXY_REFUSAL,
  site,
  TOKEN_REFUSAL,
  today,
  URL_REFUSAL,
  USAGE,
} from './public-config.test-support';

afterEach(harness.cleanup);

test('no public settings parse to exactly what local mode parsed before', () => {
  expect(parseLocalArgs(['local'], HOME)).toEqual(today);
  expect(parseLocalArgs(['local'], { ...HOME, OPENSTUDIO_TRUST_PROXY: '0' })).toEqual(today);
});

test('empty environment settings count as unset, so a compose file can pass them through', () => {
  expect(
    parseLocalArgs(['local'], {
      ...HOME,
      OPENSTUDIO_PUBLIC_URL: '',
      OPENSTUDIO_TOKEN: '',
      OPENSTUDIO_TRUST_PROXY: '',
      OPENSTUDIO_LOG_LEVEL: '',
    }),
  ).toEqual(today);
  expect(() => parseLocalArgs(['local', '--public-url', ''], HOME)).toThrow(
    new UsageError(URL_REFUSAL),
  );
});

test('OPENSTUDIO_PUBLIC_URL sets the site and turns token mode on', () => {
  expect(
    parseLocalArgs(['local'], { ...HOME, OPENSTUDIO_PUBLIC_URL: 'https://Charts.Localtest.me/' }),
  ).toEqual({ ...today, token: true, publicUrl: site });
  expect(
    parseLocalArgs(['local'], {
      ...HOME,
      OPENSTUDIO_PUBLIC_URL: 'https://charts.localtest.me:443',
    }),
  ).toEqual({ ...today, token: true, publicUrl: site });
});

test('the --public-url flag wins over the environment', () => {
  expect(
    parseLocalArgs(['local', '--public-url', 'http://lan.test:8080'], {
      ...HOME,
      OPENSTUDIO_PUBLIC_URL: 'https://charts.localtest.me',
    }),
  ).toEqual({
    ...today,
    token: true,
    publicUrl: { origin: 'http://lan.test:8080', host: 'lan.test:8080', secure: false },
  });
});

test.each([
  'https://charts.localtest.me/editor',
  'https://charts.localtest.me/?x=1',
  'https://charts.localtest.me?',
  'https://charts.localtest.me/#top',
  'https://user:pass@charts.localtest.me',
  'ftp://charts.localtest.me',
  'charts.localtest.me',
])('public URL %p is refused from the flag and the environment', (value) => {
  expect(() => parseLocalArgs(['local', '--public-url', value], HOME)).toThrow(
    new UsageError(URL_REFUSAL),
  );
  expect(() => parseLocalArgs(['local'], { ...HOME, OPENSTUDIO_PUBLIC_URL: value })).toThrow(
    new UsageError(URL_REFUSAL),
  );
});

test('OPENSTUDIO_TOKEN of 32 or more characters turns token mode on with that token', () => {
  expect(parseLocalArgs(['local'], { ...HOME, OPENSTUDIO_TOKEN: 't'.repeat(32) })).toEqual({
    ...today,
    token: true,
    tokenValue: 't'.repeat(32),
  });
  expect(
    parseLocalArgs(['local'], {
      ...HOME,
      OPENSTUDIO_TOKEN: envToken,
      OPENSTUDIO_PUBLIC_URL: 'https://charts.localtest.me',
    }),
  ).toEqual({ ...today, token: true, tokenValue: envToken, publicUrl: site });
});

test.each([
  't'.repeat(31),
  `${'t'.repeat(16)} ${'t'.repeat(16)}`,
  `${'t'.repeat(32)}\n`,
  'é'.repeat(32),
  `${'t'.repeat(31)}"`,
  `${'t'.repeat(31)}\\`,
])('OPENSTUDIO_TOKEN %p is refused', (value) => {
  expect(() => parseLocalArgs(['local'], { ...HOME, OPENSTUDIO_TOKEN: value })).toThrow(
    new UsageError(TOKEN_REFUSAL),
  );
});

test('trust proxy comes from OPENSTUDIO_TRUST_PROXY=1 or the flag, and the flag wins', () => {
  const url = { OPENSTUDIO_PUBLIC_URL: 'https://charts.localtest.me' };
  const proxied = { ...today, token: true, publicUrl: site, trustProxy: true as const };
  expect(parseLocalArgs(['local'], { ...HOME, ...url, OPENSTUDIO_TRUST_PROXY: '1' })).toEqual(
    proxied,
  );
  expect(
    parseLocalArgs(['local', '--trust-proxy'], { ...HOME, ...url, OPENSTUDIO_TRUST_PROXY: '0' }),
  ).toEqual(proxied);
});

test.each(['yes', 'true', '2'])('OPENSTUDIO_TRUST_PROXY=%p is refused', (value) => {
  expect(() => parseLocalArgs(['local'], { ...HOME, OPENSTUDIO_TRUST_PROXY: value })).toThrow(
    new UsageError(PROXY_REFUSAL),
  );
});

test('OPENSTUDIO_LOG_LEVEL sets the level and --log-level wins', () => {
  expect(parseLocalArgs(['local'], { ...HOME, OPENSTUDIO_LOG_LEVEL: 'debug' })).toEqual({
    ...today,
    logLevel: 'debug',
  });
  expect(
    parseLocalArgs(['local', '--log-level', 'warn'], { ...HOME, OPENSTUDIO_LOG_LEVEL: 'debug' }),
  ).toEqual({ ...today, logLevel: 'warn' });
  expect(() => parseLocalArgs(['local'], { ...HOME, OPENSTUDIO_LOG_LEVEL: 'loud' })).toThrow(
    new UsageError(`Choose --log-level ${LOG_LEVELS.join('|')}. ${USAGE}`),
  );
});

test.each(['flag', 'environment'])('trust proxy from the %s needs a public URL', (source) => {
  const argv = source === 'flag' ? ['local', '--trust-proxy'] : ['local'];
  const env = source === 'environment' ? { OPENSTUDIO_TRUST_PROXY: '1' } : {};
  expect(() => parseLocalArgs(argv, env)).toThrow(
    new UsageError('--trust-proxy needs --public-url (OPENSTUDIO_PUBLIC_URL).'),
  );
});

test('flags replace invalid environment settings before validation', () => {
  expect(
    parseLocalArgs(
      ['local', '/data', '--public-url', site.origin, '--trust-proxy', '--log-level', 'warn'],
      {
        OPENSTUDIO_PUBLIC_URL: 'invalid',
        OPENSTUDIO_TRUST_PROXY: 'invalid',
        OPENSTUDIO_LOG_LEVEL: 'invalid',
      },
    ),
  ).toEqual({
    folder: '/data',
    port: 6170,
    open: true,
    token: true,
    host: '127.0.0.1',
    publicUrl: site,
    trustProxy: true,
    logLevel: 'warn',
  });
});

test('public flags refuse missing values and values on the boolean flag', () => {
  const cases: [string[], string][] = [
    [['local', '--public-url'], `Option --public-url needs a value. ${USAGE}`],
    [['local', '--trust-proxy=true'], `Option --trust-proxy does not take a value. ${USAGE}`],
    [['local', '--log-level'], `Option --log-level needs a value. ${USAGE}`],
  ];
  for (const [argv, message] of cases) {
    expect(() => parseLocalArgs(argv, {})).toThrow(new UsageError(message));
  }
});

test('invalid log-level flag values keep the existing refusal', () => {
  for (const value of ['loud', '']) {
    expect(() => parseLocalArgs(['local', '--log-level', value], {})).toThrow(
      new UsageError(`Choose --log-level ${LOG_LEVELS.join('|')}. ${USAGE}`),
    );
  }
});

test('a public URL usage refusal retains the parser cause', () => {
  try {
    parseLocalArgs(['local', '--public-url', 'invalid'], {});
    throw new Error('Expected a public URL refusal.');
  } catch (error) {
    expect(error).toBeInstanceOf(UsageError);
    if (!(error instanceof UsageError)) throw error;
    expect(error.message).toBe(
      'Choose an http or https address with no path for --public-url (OPENSTUDIO_PUBLIC_URL).',
    );
    expect(error.cause).toBeInstanceOf(PublicUrlError);
    expect(error.cause).toMatchObject({
      name: 'PublicUrlError',
      message: 'invalid is not a URL.',
      cause: expect.any(TypeError),
    });
  }
});
