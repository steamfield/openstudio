/** Covers public mode start lines and spawned public servers. */
import { afterEach, expect, test } from 'bun:test';
import { mkdir, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { parseLocalArgs, UsageError } from '../../src/cli/args';
import { startLines } from '../../src/cli/banner';
import { envToken, HOME, harness, site, today, token } from './public-config.test-support';

afterEach(harness.cleanup);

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
      resolve(import.meta.dirname, '../../src/main.ts'),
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
    resolve(import.meta.dirname, '../../../site/src/content/docs/self-hosting/docker.mdx'),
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
      resolve(import.meta.dirname, '../../src/main.ts'),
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
      OPENSTUDIO_ASSETS: resolve(import.meta.dirname, '../fixtures/assets'),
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
