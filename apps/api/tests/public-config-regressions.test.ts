/** Extra CLI boundaries for public settings and the real process startup path. */
import { afterEach, expect, test } from 'bun:test';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { parseLocalArgs, UsageError } from '../src/cli/args';
import { startLines } from '../src/cli/banner';
import { LOG_LEVELS } from '../src/logging';
import { PublicUrlError } from '../src/public-url';
import { processHarness } from './helpers/process';

const harness = processHarness();
afterEach(harness.cleanup);
const USAGE = 'Use openstudio local [folder] [--port 6170].';
const token = 'e'.repeat(32);
const site = { origin: 'https://charts.localtest.me', host: 'charts.localtest.me', secure: true };

test.each([false, true])('local start lines hide the env token with Docker=%s', (docker) => {
  expect(
    startLines({
      version: '1.2.3',
      folder: '/srv/os',
      charts: 1,
      port: 6170,
      token,
      tokenSource: 'env',
      docker,
    }),
  ).toEqual([
    'OpenStudio 1.2.3, local mode',
    'Charts   /srv/os/charts (1 chart)',
    `Editor   http://127.0.0.1:6170/${docker ? ' (container port; use the host port you mapped)' : ''}`,
    `Sign in  http://127.0.0.1:6170/?token=<OPENSTUDIO_TOKEN>${docker ? ' (container port; use the host port you mapped)' : ''}`,
    'MCP      http://127.0.0.1:6170/mcp',
    'claude mcp add --transport http openstudio http://127.0.0.1:6170/mcp --header "Authorization: Bearer $OPENSTUDIO_TOKEN"',
    'Logs     /srv/os/.openstudio/logs',
    docker
      ? 'The container listens on all its interfaces. A -p 127.0.0.1:<host-port>:6170 mapping keeps it on this computer. Press Ctrl+C to stop.'
      : 'Only this computer can connect. Press Ctrl+C to stop.',
  ]);
});

test('Docker token guidance matches the allowed characters and printed sign-in line', async () => {
  const docs = await readFile(
    resolve(import.meta.dirname, '../../site/src/content/docs/self-hosting/docker.mdx'),
    'utf8',
  );
  expect([
    docs.match(/Use a private token.*?(?= You can omit)/)?.[0],
    docs.split('\n').find((line) => line.startsWith('| `OPENSTUDIO_TOKEN` |')),
    docs.match(/The server refuses[^`]+`[^`]+`/)?.[0],
  ]).toEqual([
    'Use a private token of at least 32 characters containing only ASCII letters, digits or `.`, `_`, `~`, `+`, `/`, `=` and `-`.',
    '| `OPENSTUDIO_TOKEN` | Shared token, at least 32 characters containing only ASCII letters, digits or `.`, `_`, `~`, `+`, `/`, `=` and `-`. Enables token mode even without a public URL; use the printed Sign in line, with your token in place of its placeholder. If unset, the folder token is used or generated. |',
    'The server refuses an invalid token with `OPENSTUDIO_TOKEN needs at least 32 letters, digits or . _ ~ + / = - characters.`',
  ]);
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

test('a public URL alone keeps authenticated MCP available inside Docker', async () => {
  const folder = await harness.temp();
  const running = await startPublic(folder, { OPENSTUDIO_DOCKER: '1' }, [
    '--no-open',
    '--host',
    '0.0.0.0',
  ]);
  const folderToken = await readFile(join(folder, '.openstudio/token'), 'utf8');
  const response = await fetch(`http://127.0.0.1:${running.port}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${folderToken}`,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'read_chart', arguments: { id: 'missing' } },
    }),
  });
  expect([response.status, await response.json()]).toEqual([
    200,
    {
      jsonrpc: '2.0',
      id: 1,
      result: { isError: true, content: [{ type: 'text', text: 'There is no chart missing.' }] },
    },
  ]);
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

test('public startup leaves an existing token file untouched and never opens a browser', async () => {
  const folder = await harness.temp();
  const state = join(folder, '.openstudio');
  await mkdir(state);
  const tokenPath = join(state, 'token');
  await writeFile(tokenPath, 'preserve this invalid file', { mode: 0o644 });
  const before = await stat(tokenPath);
  const opened = join(folder, 'opened');
  await installOpeners(folder);
  const running = await startPublic(folder, {
    OPENSTUDIO_TOKEN: token,
    OPENSTUDIO_OPENED_URL: opened,
    PATH: `${folder}:${process.env.PATH}`,
  });
  const health = await fetch(`http://127.0.0.1:${running.port}/_studio/v1/health`);
  expect([health.status, await health.json()]).toEqual([200, { version: APP_VERSION }]);
  running.child.kill('SIGINT');
  expect(await running.exited).toBe(0);
  const after = await stat(tokenPath);
  expect({
    contents: await readFile(tokenPath, 'utf8'),
    mode: after.mode,
    mtime: after.mtimeMs,
  }).toEqual({
    contents: 'preserve this invalid file',
    mode: before.mode,
    mtime: before.mtimeMs,
  });
  expect(
    await harness.command([join(folder, 'open'), 'opener probe'], folder, {
      ...process.env,
      OPENSTUDIO_OPENED_URL: opened,
    }),
  ).toEqual({ status: 0, stdout: '', stderr: '' });
  expect(await readFile(opened, 'utf8')).toBe('opener probe\n');
  expect(running.output().stderr).toBe('');
});

/** Starts the real CLI with public settings and the repository's editor fixture. */
function startPublic(folder: string, env: Record<string, string>, extra: string[] = []) {
  return harness.startLocal(
    (port) => [
      process.execPath,
      resolve(import.meta.dirname, '../src/main.ts'),
      'local',
      folder,
      '--port',
      String(port),
      ...extra,
    ],
    folder,
    {
      ...process.env,
      OPENSTUDIO_PUBLIC_URL: site.origin,
      OPENSTUDIO_TOKEN: '',
      OPENSTUDIO_ASSETS: resolve(import.meta.dirname, 'fixtures/assets'),
      ...env,
    },
  );
}

/** Makes either platform's browser opener record its URL in a managed folder. */
async function installOpeners(folder: string): Promise<void> {
  for (const opener of ['open', 'xdg-open'])
    await writeFile(
      join(folder, opener),
      '#!/bin/sh\nprintf "%s\\n" "$1" >> "$OPENSTUDIO_OPENED_URL"\n',
      { mode: 0o755 },
    );
}
