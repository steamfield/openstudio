/** Secret files, unread settings and their agreement with the configuration reference. */
import { expect, test } from 'bun:test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseLocalArgs, UsageError } from '../../src/cli/args';
import { SECRET_SETTINGS, unreadSettings, withSecretFiles } from '../../src/cli/environment';
import { tempFolder } from '../helpers/temp-folder';

const SECRET = 'a-mounted-secret-with-at-least-32-characters';
const REFERENCE = resolve(
  import.meta.dirname,
  '../../../site/src/content/docs/configuration/reference.mdx',
);

const readText = (path: string) => readFileSync(path, 'utf8');

/** Writes a mounted secret and returns its path. */
function secretFile(text: string): string {
  const path = join(tempFolder('openstudio-secret-'), 'secret');
  writeFileSync(path, text);
  return path;
}

/** Returns the refusal, so a test can check its message and cause together. */
function refusal(env: Record<string, string | undefined>): UsageError {
  try {
    withSecretFiles(env, readText);
  } catch (error) {
    if (error instanceof UsageError) return error;
    throw error;
  }
  throw new Error('Expected the environment to be refused.');
}

test.each([
  'OPENSTUDIO_SECRET',
  'OPENSTUDIO_TOKEN',
  'OPENSTUDIO_OIDC_CLIENT_SECRET',
  'OPENSTUDIO_SMTP_PASSWORD',
  'OPENSTUDIO_ORIGIN_SECRET',
  'OPENSTUDIO_S3_ACCESS_KEY_ID',
  'OPENSTUDIO_S3_SECRET_ACCESS_KEY',
  'OPENSTUDIO_CF_PURGE_TOKEN',
])('%s is read from its file and the other settings are kept', (setting) => {
  const env = { HOME: '/home/ada', [`${setting}_FILE`]: secretFile(SECRET) };
  const before = { ...env };
  expect(withSecretFiles(env, readText)).toEqual({ HOME: '/home/ada', [setting]: SECRET });
  expect(env).toEqual(before);
});

test.each([
  ['one newline is removed', `${SECRET}\n`, SECRET],
  ['one CRLF is removed', `${SECRET}\r\n`, SECRET],
  ['only the last newline is removed', `${SECRET}\n\n`, `${SECRET}\n`],
  ['spaces are kept', ` ${SECRET} \n`, ` ${SECRET} `],
  ['an inner newline is kept', `${SECRET}\nsecond\n`, `${SECRET}\nsecond`],
])('in a secret file, %s', (_rule, text, expected) => {
  expect(withSecretFiles({ OPENSTUDIO_SECRET_FILE: secretFile(text) }, readText)).toEqual({
    OPENSTUDIO_SECRET: expected,
  });
});

test("a secret file with two lines is refused by the setting's own check", () => {
  const env = withSecretFiles(
    {
      OPENSTUDIO_ACCOUNTS: '1',
      OPENSTUDIO_PUBLIC_URL: 'https://charts.example.org',
      OPENSTUDIO_SECRET_FILE: secretFile(`${SECRET}\nsecond\n`),
    },
    readText,
  );
  expect(() => parseLocalArgs(['local'], env)).toThrow(
    new UsageError('Accounts mode needs OPENSTUDIO_SECRET with at least 32 characters.'),
  );
});

test('an empty variable counts as unset in either form', () => {
  expect(
    withSecretFiles(
      {
        OPENSTUDIO_SECRET: '',
        OPENSTUDIO_SECRET_FILE: secretFile(SECRET),
        OPENSTUDIO_TOKEN: 'typed-token',
        OPENSTUDIO_TOKEN_FILE: '',
      },
      readText,
    ),
  ).toEqual({ OPENSTUDIO_SECRET: SECRET, OPENSTUDIO_TOKEN: 'typed-token' });
});

test('setting a secret both ways is refused', () => {
  expect(
    refusal({ OPENSTUDIO_SECRET: 'typed', OPENSTUDIO_SECRET_FILE: secretFile(SECRET) }).message,
  ).toBe('Set OPENSTUDIO_SECRET or OPENSTUDIO_SECRET_FILE, not both.');
});

test('a missing secret file and a directory are refused with the cause kept', () => {
  const folder = tempFolder('openstudio-secret-');
  const missing = join(folder, 'missing');
  const directory = join(folder, 'directory');
  mkdirSync(directory);
  const refusals = [missing, directory].map((path) => refusal({ OPENSTUDIO_SECRET_FILE: path }));
  expect(refusals.map(({ message, cause }) => ({ message, cause }))).toEqual([
    {
      message: `Could not read OPENSTUDIO_SECRET_FILE at ${missing}.`,
      cause: expect.objectContaining({ code: 'ENOENT' }),
    },
    {
      message: `Could not read OPENSTUDIO_SECRET_FILE at ${directory}.`,
      cause: expect.objectContaining({ code: 'EISDIR' }),
    },
  ]);
});

test.each(['', '\n', '\r\n'])('a secret file holding only %j is refused as empty', (text) => {
  const path = secretFile(text);
  expect(refusal({ OPENSTUDIO_SECRET_FILE: path }).message).toBe(
    `OPENSTUDIO_SECRET_FILE at ${path} is empty.`,
  );
});

test('unread settings are the non-empty unknown names, sorted', () => {
  const env = withSecretFiles(
    {
      PATH: '/usr/bin',
      OPENSTUDIO_VERSION: '0.2.0',
      OPENSTUDIO_PUBLIC_URL_FILE: '/run/secrets/url',
      OPENSTUDIO_ACCOUNT: '1',
      OPENSTUDIO_PORT: '',
      OPENSTUDIO_UID: undefined,
      OPENSTUDIO_ACCOUNTS: '1',
      OPENSTUDIO_SECRET_FILE: secretFile(SECRET),
    },
    readText,
  );
  expect(unreadSettings(env)).toEqual([
    'OPENSTUDIO_ACCOUNT',
    'OPENSTUDIO_PUBLIC_URL_FILE',
    'OPENSTUDIO_VERSION',
  ]);
});

test('the variables Kubernetes adds for a Service named openstudio are not reported', () => {
  expect(
    unreadSettings({
      OPENSTUDIO_SERVICE_HOST: '10.96.0.12',
      OPENSTUDIO_SERVICE_PORT: '80',
      OPENSTUDIO_SERVICE_PORT_HTTP: '80',
      OPENSTUDIO_PORT: 'tcp://10.96.0.12:80',
      OPENSTUDIO_PORT_80_TCP: 'tcp://10.96.0.12:80',
      OPENSTUDIO_PORT_80_TCP_ADDR: '10.96.0.12',
      OPENSTUDIO_PORT_80_TCP_PORT: '80',
      OPENSTUDIO_PORT_80_TCP_PROTO: 'tcp',
      OPENSTUDIO_SERVICE_HOSTNAME: 'typo',
    }),
  ).toEqual(['OPENSTUDIO_SERVICE_HOSTNAME']);
  expect(unreadSettings({ OPENSTUDIO_PORT: '6170' })).toEqual(['OPENSTUDIO_PORT']);
});

test('every server variable in the configuration reference is known', () => {
  const reference = readText(REFERENCE);
  const table = reference.slice(
    reference.indexOf('## Environment variables'),
    reference.indexOf('### Secrets from files'),
  );
  const documented = [...table.matchAll(/^\| `(OPENSTUDIO_[A-Z0-9_]+)` \|/gm)].map(
    ([, name]) => name,
  );
  expect(documented).toEqual(expect.arrayContaining(['OPENSTUDIO_DOCKER', 'OPENSTUDIO_ASSETS']));
  const env = Object.fromEntries([...documented, 'OPENSTUDIO_TYPO'].map((name) => [name, '1']));
  expect(unreadSettings(env)).toEqual(['OPENSTUDIO_TYPO']);
});

test('the configuration reference lists exactly the secrets that can come from files', () => {
  const reference = readText(REFERENCE);
  const section = reference.slice(
    reference.indexOf('### Secrets from files'),
    reference.indexOf('## Commands'),
  );
  const documented = [...section.matchAll(/^- `(OPENSTUDIO_[A-Z0-9_]+)_FILE`$/gm)].map(
    ([, name]) => name,
  );
  expect(documented.toSorted()).toEqual(SECRET_SETTINGS.toSorted());
});
