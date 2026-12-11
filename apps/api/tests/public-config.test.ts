/** Public URL mode's settings, from flags and the environment, and the lines a server prints. */
import { afterEach, expect, test } from 'bun:test';
import { mkdir, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { parseLocalArgs, UsageError } from '../src/cli/args';
import { startLines } from '../src/cli/banner';
import { LOG_LEVELS } from '../src/logging';
import { processHarness } from './helpers/process';

const USAGE = 'Use openstudio local [folder] [--port 6170].';
const URL_REFUSAL =
  'Choose an http or https address with no path for --public-url (OPENSTUDIO_PUBLIC_URL).';
const TOKEN_REFUSAL =
  'OPENSTUDIO_TOKEN needs at least 32 letters, digits or . _ ~ + / = - characters.';
const PROXY_REFUSAL = 'Set OPENSTUDIO_TRUST_PROXY to 1 or 0.';
const HOME = { HOME: '/home/author' };
const today = {
  folder: '/home/author/OpenStudio',
  port: 6170,
  open: true,
  token: false,
  host: '127.0.0.1',
};
const site = { origin: 'https://charts.localtest.me', host: 'charts.localtest.me', secure: true };
const envToken = 'abc._~+/=-'.repeat(4);

const harness = processHarness();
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

test('public mode listens on all interfaces only inside the image', () => {
  expect(
    parseLocalArgs(['local', '/data', '--host', '0.0.0.0'], {
      OPENSTUDIO_DOCKER: '1',
      OPENSTUDIO_PUBLIC_URL: 'https://charts.localtest.me',
    }),
  ).toEqual({ ...today, folder: '/data', host: '0.0.0.0', token: true, publicUrl: site });
  expect(() =>
    parseLocalArgs(['local', '--host', '0.0.0.0'], {
      ...HOME,
      OPENSTUDIO_PUBLIC_URL: 'https://charts.localtest.me',
    }),
  ).toThrow(new UsageError('Local mode listens on this computer only. Use --host 127.0.0.1.'));
});

test('public start lines with the folder token print its sign-in link and the HTTPS advice', () => {
  const token = 'f'.repeat(64);
  expect(
    startLines({
      version: '1.2.3',
      folder: '/data',
      folderLabel: '/srv/charts',
      charts: 2,
      port: 6170,
      token,
      docker: true,
      site: { ...site, trustProxy: false },
      tokenSource: 'file',
    }),
  ).toEqual([
    'OpenStudio 1.2.3, public mode',
    'Charts   /srv/charts/charts (2 charts)',
    'Editor   https://charts.localtest.me/',
    `Sign in  https://charts.localtest.me/?token=${token}`,
    'MCP      https://charts.localtest.me/mcp',
    `claude mcp add --transport http openstudio https://charts.localtest.me/mcp --header "Authorization: Bearer ${token}"`,
    'Logs     /srv/charts/.openstudio/logs',
    "The sign-in cookie needs HTTPS. Put a TLS proxy in front, such as the compose file's proxy profile, and set OPENSTUDIO_TRUST_PROXY=1.",
    'Anyone with the token can use this server. Press Ctrl+C to stop.',
  ]);
});

test('public start lines never print a token from the environment', () => {
  expect(
    startLines({
      version: '1.2.3',
      folder: '/srv/os',
      charts: 1,
      port: 6170,
      token: envToken,
      site: { ...site, trustProxy: true },
      tokenSource: 'env',
    }),
  ).toEqual([
    'OpenStudio 1.2.3, public mode',
    'Charts   /srv/os/charts (1 chart)',
    'Editor   https://charts.localtest.me/',
    'Sign in  with the token in OPENSTUDIO_TOKEN',
    'MCP      https://charts.localtest.me/mcp',
    'claude mcp add --transport http openstudio https://charts.localtest.me/mcp --header "Authorization: Bearer $OPENSTUDIO_TOKEN"',
    'Logs     /srv/os/.openstudio/logs',
    'Anyone with the token can use this server. Press Ctrl+C to stop.',
  ]);
});

test('an http public URL gets no HTTPS advice', () => {
  expect(
    startLines({
      version: '1.2.3',
      folder: '/srv/os',
      charts: 0,
      port: 6170,
      token: envToken,
      site: {
        origin: 'http://lan.test:8080',
        host: 'lan.test:8080',
        secure: false,
        trustProxy: false,
      },
      tokenSource: 'env',
    }),
  ).toEqual([
    'OpenStudio 1.2.3, public mode',
    'Charts   /srv/os/charts (0 charts)',
    'Editor   http://lan.test:8080/',
    'Sign in  with the token in OPENSTUDIO_TOKEN',
    'MCP      http://lan.test:8080/mcp',
    'claude mcp add --transport http openstudio http://lan.test:8080/mcp --header "Authorization: Bearer $OPENSTUDIO_TOKEN"',
    'Logs     /srv/os/.openstudio/logs',
    'Anyone with the token can use this server. Press Ctrl+C to stop.',
  ]);
});

async function publicServer(env: Record<string, string>, extra: string[] = []) {
  const folder = await harness.temp();
  const assets = join(folder, 'assets');
  await mkdir(assets, { recursive: true });
  await writeFile(join(assets, 'index.html'), '<html><head></head><body>Editor</body></html>');
  const data = join(folder, 'data');
  await mkdir(data);
  const running = await harness.startLocal(
    (port) => [
      process.execPath,
      resolve(import.meta.dirname, '../src/main.ts'),
      'local',
      data,
      '--port',
      String(port),
      '--no-open',
      ...extra,
    ],
    folder,
    { ...process.env, OPENSTUDIO_ASSETS: assets, ...env },
  );
  await running.ready;
  return { running, data: await realpath(data) };
}

async function logText(data: string): Promise<string> {
  const dir = join(data, '.openstudio/logs');
  const names = await readdir(dir);
  const texts = await Promise.all(names.map((name) => readFile(join(dir, name), 'utf8')));
  return texts.join('');
}

const readChartCall = (id: string) =>
  JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'read_chart', arguments: { id } },
  });

test('an OPENSTUDIO_TOKEN server uses that token, makes no token file and redacts it from logs', async () => {
  const { running, data } = await publicServer(
    {
      OPENSTUDIO_PUBLIC_URL: 'https://charts.localtest.me',
      OPENSTUDIO_TRUST_PROXY: '1',
      OPENSTUDIO_TOKEN: envToken,
    },
    ['--log-mcp-args'],
  );
  expect(running.output()).toEqual({
    stdout: `${startLines({
      version: APP_VERSION,
      folder: data,
      charts: 1,
      port: running.port,
      token: envToken,
      site: { ...site, trustProxy: true },
      tokenSource: 'env',
    }).join('\n')}\n`,
    stderr: '',
  });
  expect(await stat(join(data, '.openstudio/token')).catch((error) => error.code)).toBe('ENOENT');
  const response = await fetch(`http://127.0.0.1:${running.port}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${envToken}`,
    },
    body: readChartCall(envToken),
  });
  expect(response.status).toBe(200);
  await response.text();
  running.child.kill('SIGINT');
  expect(await running.exited).toBe(0);
  const logs = await logText(data);
  expect(logs).toContain('[redacted]');
  expect(logs).not.toContain(envToken);
});

test('without OPENSTUDIO_TOKEN a public server uses the folder token and prints its link', async () => {
  const { running, data } = await publicServer({
    OPENSTUDIO_PUBLIC_URL: 'https://charts.localtest.me',
  });
  const token = await readFile(join(data, '.openstudio/token'), 'utf8');
  expect(token).toMatch(/^[a-f0-9]{64}$/);
  expect(running.output()).toEqual({
    stdout: `${startLines({
      version: APP_VERSION,
      folder: data,
      charts: 1,
      port: running.port,
      token,
      site: { ...site, trustProxy: false },
      tokenSource: 'file',
    }).join('\n')}\n`,
    stderr: '',
  });
});

test('inside the image public mode keeps MCP on without the --token flag', async () => {
  const { running } = await publicServer(
    {
      OPENSTUDIO_DOCKER: '1',
      OPENSTUDIO_PUBLIC_URL: 'https://charts.localtest.me',
      OPENSTUDIO_TOKEN: envToken,
    },
    ['--host', '0.0.0.0'],
  );
  const call = (authorization?: string) =>
    fetch(`http://127.0.0.1:${running.port}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...(authorization ? { authorization } : {}),
      },
      body: readChartCall('missing'),
    });
  const refused = await call();
  expect([refused.status, await refused.text()]).toEqual([403, '']);
  const answered = await call(`Bearer ${envToken}`);
  expect(answered.status).toBe(200);
  await answered.text();
});
