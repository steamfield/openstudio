/** Exercises the import-safe CLI parser and real spawned local server lifecycle. */
import { afterEach, expect, test } from 'bun:test';
import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { createConnection, createServer, type Server } from 'node:net';
import { hostname, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { newProject, parseProject, serializeProject } from '@openstudio/core/project';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { StoreFullError } from '@openstudio/library/errors';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { Hono } from 'hono';
import { parseLocalArgs, UsageError } from '../src/cli/args';
import { startLines } from '../src/cli/banner';
import { folderFailure } from '../src/cli/folder-failure';
import { createFileStore } from '../src/file-store/file-store';
import { readIndex } from '../src/file-store/index-file';
import { type RunningServer, startServer } from '../src/server';
import { freePort, withFreePort } from './helpers/process';
import { until } from './helpers/until';

const folders: string[] = [];
const processes: ChildProcessWithoutNullStreams[] = [];
const listeners: Server[] = [];
const upstreams: RunningServer[] = [];
const releases: (() => void)[] = [];
const permissionDirs: string[] = [];
afterEach(async () => {
  for (const release of releases.splice(0)) release();
  for (const child of processes.splice(0)) {
    if (child.exitCode === null && child.signalCode === null) {
      const exit = new Promise<void>((done) => child.once('exit', () => done()));
      child.kill('SIGKILL');
      await exit;
    }
  }
  for (const server of listeners.splice(0))
    await new Promise<void>((done, reject) =>
      server.close((error) => (error ? reject(error) : done())),
    );
  for (const server of upstreams.splice(0)) await server.close();
  for (const path of permissionDirs.splice(0)) await chmod(path, 0o700);
  for (const folder of folders.splice(0)) {
    await chmod(folder, 0o700);
    await rm(folder, { recursive: true, force: true });
  }
});

async function temp() {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-cli-'));
  folders.push(folder);
  return folder;
}

async function listen(port = 0) {
  const server = createServer();
  listeners.push(server);
  await new Promise<void>((done, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', done);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('Expected a TCP port');
  return { server, port: address.port };
}

function launch(
  folder: string,
  port: number,
  assets: string,
  options: {
    env?: Record<string, string>;
    devProxy?: string;
    token?: boolean;
    open?: boolean;
  } = {},
) {
  const child = spawn(
    process.execPath,
    [
      resolve(import.meta.dirname, '../src/main.ts'),
      'local',
      folder,
      '--port',
      String(port),
      ...(options.open ? [] : ['--no-open']),
      ...(options.token ? ['--token'] : []),
      ...(options.env?.OPENSTUDIO_DOCKER === '1' ? ['--host', '0.0.0.0'] : []),
      ...(options.devProxy === undefined ? [] : ['--dev-proxy', options.devProxy]),
    ],
    { env: { ...process.env, OPENSTUDIO_ASSETS: assets, ...options.env } },
  );
  processes.push(child);
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (data: string) => {
    stdout += data;
  });
  child.stderr.on('data', (data: string) => {
    stderr += data;
  });
  const exited = new Promise<number | null>((done, reject) => {
    child.once('error', reject);
    child.once('close', done);
  });
  const ready = new Promise<void>((done, reject) => {
    child.stdout.on('data', () => {
      if (stdout.includes('Press Ctrl+C to stop.\n')) done();
    });
    child.once('error', reject);
    child.once('close', () => reject(new Error(`Server stopped before readiness: ${stderr}`)));
  });
  // Failure cases deliberately await exit instead of readiness.
  void ready.catch(() => undefined);
  return { child, ready, exited, output: () => ({ stdout, stderr }) };
}

async function launchAvailable(
  folder: string,
  assets: string,
  options: Parameters<typeof launch>[3] = {},
) {
  return withFreePort((port) => launch(folder, port, assets, options));
}

async function assetsIn(folder: string) {
  const assets = join(folder, 'assets');
  await mkdir(assets);
  await writeFile(join(assets, 'index.html'), '<html><head></head><body>Editor</body></html>');
  return assets;
}

test.each([
  '--version',
  '-v',
])('%s prints the workspace version before local startup', async (flag) => {
  const folder = await temp();
  const child = spawn(process.execPath, [resolve(import.meta.dirname, '../src/bin.ts'), flag], {
    cwd: folder,
    env: { ...process.env, OPENSTUDIO_ASSETS: join(folder, 'missing') },
  });
  processes.push(child);
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (text: string) => {
    stdout += text;
  });
  child.stderr.setEncoding('utf8').on('data', (text: string) => {
    stderr += text;
  });
  const status = await new Promise<number | null>((done, reject) => {
    child.once('error', reject);
    child.once('close', done);
  });
  expect({ status, stdout, stderr, files: await readdir(folder) }).toEqual({
    status: 0,
    stdout: `${APP_VERSION}\n`,
    stderr: '',
    files: [],
  });
});

test('local arguments default to HOME/OpenStudio and the fixed loopback port', () => {
  expect(parseLocalArgs(['local'], { HOME: '/home/author' })).toEqual({
    folder: '/home/author/OpenStudio',
    port: 6170,
    open: true,
    token: false,
    host: '127.0.0.1',
  });
});

test('local arguments accept the named folder, flags, dev proxy and explicit Docker listener', () => {
  expect(
    parseLocalArgs(
      [
        'local',
        './charts folder',
        '--port',
        '43210',
        '--no-open',
        '--token',
        '--host',
        '127.0.0.1',
        '--dev-proxy',
        'http://127.0.0.1:6007',
      ],
      {},
    ),
  ).toEqual({
    folder: resolve('charts folder'),
    port: 43210,
    open: false,
    token: true,
    host: '127.0.0.1',
    devProxy: 'http://127.0.0.1:6007',
  });
  expect(
    parseLocalArgs(['local', '--host', '0.0.0.0'], {
      HOME: '/home/author',
      OPENSTUDIO_DOCKER: '1',
    }),
  ).toEqual({
    folder: '/home/author/OpenStudio',
    port: 6170,
    open: true,
    token: false,
    host: '0.0.0.0',
  });
});

const USAGE = 'Use openstudio local [folder] [--port 6170].';

test.each([
  ['bad subcommand', ['other'], `Choose the local command. ${USAGE}`],
  ['two folders', ['local', 'one', 'two'], `Choose one non-empty folder. ${USAGE}`],
  ['empty folder', ['local', ''], `Choose one non-empty folder. ${USAGE}`],
  ['unknown option', ['local', '--unknown'], `Unknown option --unknown. ${USAGE}`],
  ['missing value', ['local', '--port'], `Option --port needs a value. ${USAGE}`],
  ['bad port', ['local', '--port', '65536'], `Choose a port from 1 to 65535 with --port. ${USAGE}`],
  [
    'bad proxy',
    ['local', '--dev-proxy', 'file:///tmp'],
    `Choose an http or https origin with --dev-proxy. ${USAGE}`,
  ],
])('%s arguments report the exact corrective line', (_, argv, line) => {
  expect(() => parseLocalArgs(argv, {})).toThrow(new UsageError(line));
});

test('host, port and proxy near misses also report exact corrective lines', () => {
  for (const host of ['::1', '0.0.0.0', 'localhost', 'evil.example']) {
    expect(() => parseLocalArgs(['local', '--host', host], {})).toThrow(
      new UsageError('Local mode listens on this computer only. Use --host 127.0.0.1.'),
    );
  }
  expect(() => parseLocalArgs([], {})).toThrow(
    new UsageError(`Choose the local command. ${USAGE}`),
  );
  for (const port of ['', '0', '-1', '1.5', 'abc']) {
    const line =
      port === '-1'
        ? `Option --port needs a value. ${USAGE}`
        : `Choose a port from 1 to 65535 with --port. ${USAGE}`;
    expect(() => parseLocalArgs(['local', '--port', port], {})).toThrow(new UsageError(line));
  }
  expect(() => parseLocalArgs(['local', '--token=yes'], {})).toThrow(
    new UsageError(`Option --token does not take a value. ${USAGE}`),
  );
  for (const proxy of ['', 'bogus', 'http://user:pass@localhost']) {
    expect(() => parseLocalArgs(['local', '--dev-proxy', proxy], {})).toThrow(
      new UsageError(`Choose an http or https origin with --dev-proxy. ${USAGE}`),
    );
  }
});

test.each([0, 1, 2])('startup lines describe %i charts with the correct noun', (charts) => {
  expect(startLines({ version: '1.2.3', folder: '/author/charts', charts, port: 43210 })).toEqual([
    'OpenStudio 1.2.3, local mode',
    `Charts   /author/charts/charts (${charts} ${charts === 1 ? 'chart' : 'charts'})`,
    'Editor   http://127.0.0.1:43210/',
    'MCP      http://127.0.0.1:43210/mcp',
    'claude mcp add --transport http openstudio http://127.0.0.1:43210/mcp',
    'Logs     /author/charts/.openstudio/logs',
    'Only this computer can connect. Press Ctrl+C to stop.',
  ]);
});

test('the token flag prints and opens the folder token link', async () => {
  const folder = await temp();
  const assets = await assetsIn(folder);
  const opened = join(folder, 'opened-url');
  const opener = join(folder, process.platform === 'darwin' ? 'open' : 'xdg-open');
  await writeFile(opener, '#!/bin/sh\nprintf "%s\\n" "$1" > "$OPENSTUDIO_OPENED_URL"\n', {
    mode: 0o755,
  });
  const running = await launchAvailable(folder, assets, {
    token: true,
    open: true,
    env: { PATH: `${folder}:${process.env.PATH}`, OPENSTUDIO_OPENED_URL: opened },
  });
  await running.ready;
  const { port } = running;
  const token = await readFile(join(folder, '.openstudio/token'), 'utf8');
  const url = `http://127.0.0.1:${port}/?token=${token}`;
  expect(running.output()).toEqual({
    stdout: `OpenStudio ${APP_VERSION}, local mode\nCharts   ${await realpath(folder)}/charts (1 chart)\nEditor   ${url}\nMCP      http://127.0.0.1:${port}/mcp\nclaude mcp add --transport http openstudio http://127.0.0.1:${port}/mcp --header "Authorization: Bearer ${token}"\nLogs     ${await realpath(folder)}/.openstudio/logs\nOnly this computer can connect. Press Ctrl+C to stop.\n`,
    stderr: '',
  });
  const deadline = Date.now() + 5000;
  let openedUrl: string | undefined;
  while (Date.now() < deadline) {
    try {
      openedUrl = await readFile(opened, 'utf8');
      if (openedUrl) break;
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
    }
    await delay(100);
  }
  expect(openedUrl).toBe(`${url}\n`);
});

test('a spawned local command prints the folder label and counts valid chart names', async () => {
  const folder = await temp();
  const charts = join(folder, 'charts');
  await mkdir(charts);
  for (const name of [
    'a.studio.json',
    'Z-2.studio.json',
    'bad_name.studio.json',
    `${'a'.repeat(65)}.studio.json`,
    'a.json',
    '.DS_Store',
  ])
    await writeFile(join(charts, name), '{}');
  const assets = await assetsIn(folder);
  // Keep the alias inside another managed folder so cleanup always removes it.
  const aliases = await temp();
  const linked = join(aliases, 'charts-alias');
  await symlink(folder, linked);
  const running = await launchAvailable(linked, assets, {
    env: { OPENSTUDIO_FOLDER_LABEL: 'My charts' },
  });
  await running.ready;
  const { port } = running;
  expect(running.output()).toEqual({
    stdout: `OpenStudio ${APP_VERSION}, local mode\nCharts   My charts/charts (2 charts)\nEditor   http://127.0.0.1:${port}/\nMCP      http://127.0.0.1:${port}/mcp\nclaude mcp add --transport http openstudio http://127.0.0.1:${port}/mcp\nLogs     ${await realpath(folder)}/.openstudio/logs\nOnly this computer can connect. Press Ctrl+C to stop.\n`,
    stderr: '',
  });
  expect(await readFile(join(folder, '.openstudio/.gitignore'), 'utf8')).toBe('*');
  const html = await (await fetch(`http://127.0.0.1:${port}/`)).text();
  expect(html).toBe(
    `<html><head><meta name="openstudio-server" content="{&quot;token&quot;:&quot;${await readFile(join(folder, '.openstudio/token'), 'utf8')}&quot;,&quot;folder&quot;:&quot;My charts&quot;,&quot;version&quot;:&quot;${APP_VERSION}&quot;}"></head><body>Editor</body></html>`,
  );
  const health = await fetch(`http://127.0.0.1:${port}/_studio/v1/health`);
  expect([health.status, await health.json()]).toEqual([200, { version: APP_VERSION }]);
  const refused = await fetch(`http://127.0.0.1:${port}/`, { headers: { host: 'evil.example' } });
  expect([refused.status, await refused.text()]).toEqual([421, '']);
  running.child.kill('SIGINT');
  expect(await running.exited).toBe(0);
  expect(running.output().stdout).toBe(
    `OpenStudio ${APP_VERSION}, local mode\nCharts   My charts/charts (2 charts)\nEditor   http://127.0.0.1:${port}/\nMCP      http://127.0.0.1:${port}/mcp\nclaude mcp add --transport http openstudio http://127.0.0.1:${port}/mcp\nLogs     ${await realpath(folder)}/.openstudio/logs\nOnly this computer can connect. Press Ctrl+C to stop.\n`,
  );
  expect(
    running
      .output()
      .stderr.trim()
      .split('\n')
      .map((line) => JSON.parse(line)),
  ).toEqual([
    {
      level: 'warn',
      time: expect.any(String),
      remoteAddress: '127.0.0.1',
      status: 421,
      msg: 'local request refused',
    },
  ]);
});

test('a taken port prints the exact refusal and exits 1', async () => {
  const folder = await temp();
  const { port } = await listen();
  const running = launch(folder, port, await assetsIn(folder));
  expect(await running.exited).toBe(1);
  expect(running.output()).toEqual({
    stdout: '',
    stderr: `Port ${port} is in use. Stop the other program or pass --port.\n`,
  });
});

test('an unwritable folder prints the exact corrective line and exits 1', async () => {
  const folder = await temp();
  const assets = await assetsIn(folder);
  await chmod(folder, 0o500);
  const running = launch(folder, await freePort(), assets);
  expect(await running.exited).toBe(1);
  expect(running.output()).toEqual({
    stdout: '',
    stderr: `Cannot write to ${folder}. Choose a folder you can write to.\n`,
  });
});

test('missing editor assets print the exact corrective line and exit 1', async () => {
  const folder = await temp();
  const assets = join(folder, 'missing-assets');
  const running = launch(folder, await freePort(), assets);
  expect(await running.exited).toBe(1);
  expect(running.output()).toEqual({
    stdout: '',
    stderr: `Editor files not found at ${assets}. Run bun run build or set OPENSTUDIO_ASSETS.\n`,
  });
});

test('an unreadable token prints the exact corrective line and exits 1', async () => {
  const folder = await temp();
  await mkdir(join(folder, '.openstudio'));
  const tokenPath = join(folder, '.openstudio/token');
  await writeFile(tokenPath, 'a'.repeat(64), { mode: 0o000 });
  const running = launch(folder, await freePort(), await assetsIn(folder));
  expect(await running.exited).toBe(1);
  expect(running.output()).toEqual({
    stdout: '',
    stderr: `Cannot read ${await realpath(folder)}/.openstudio/token. Delete it or fix its permissions.\n`,
  });
});

test('unexpected startup failures log the class and stack without their message', async () => {
  const parent = await temp();
  const folder = join(parent, 'private-startup\ncontinued-secret');
  await mkdir(folder);
  await mkdir(join(folder, '.openstudio/library.json'), { recursive: true });
  const running = launch(folder, await freePort(), await assetsIn(folder));
  expect(await running.exited).toBe(1);
  expect(running.output().stdout).toBe('');
  const lines = running
    .output()
    .stderr.trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  expect(lines).toEqual([
    {
      level: 'error',
      time: expect.any(String),
      errorClass: 'Error',
      stack: expect.any(String),
      msg: 'local server failed',
    },
  ]);
  expect(running.output().stderr).not.toContain(folder);
  expect(running.output().stderr).not.toContain('continued-secret');
});

async function waitForListenerClose(port: number): Promise<void> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const closed = await new Promise<boolean>((done, reject) => {
      const socket = createConnection({ host: '127.0.0.1', port });
      socket.once('connect', () => {
        socket.destroy();
        done(false);
      });
      socket.once('error', (error) => {
        if ('code' in error && error.code === 'ECONNREFUSED') done(true);
        // A reset means the listener is still going away; poll again until it refuses.
        else if ('code' in error && error.code === 'ECONNRESET') done(false);
        else reject(error);
      });
    });
    if (closed) return;
  }
  throw new Error('The listener kept accepting connections after shutdown');
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  test(`${signal} drains an in-flight proxy request before exit 0 and frees the listener`, async () => {
    const folder = await temp();
    const held = Promise.withResolvers<void>();
    const started = Promise.withResolvers<void>();
    releases.push(held.resolve);
    const upstream = new Hono().all('*', async (c) => {
      started.resolve();
      await held.promise;
      return c.text('Completed before shutdown');
    });
    const server = await startServer(upstream, 0);
    upstreams.push(server);
    const running = await launchAvailable(join(folder, 'fresh'), await assetsIn(folder), {
      devProxy: `http://127.0.0.1:${server.port}`,
    });
    await running.ready;
    const { port } = running;
    expect(await readFile(join(folder, 'fresh/.openstudio/.gitignore'), 'utf8')).toBe('*');
    expect(await readFile(join(folder, 'fresh/.openstudio/token'), 'utf8')).toMatch(
      /^[a-f0-9]{64}$/,
    );
    const response = fetch(`http://127.0.0.1:${port}/slow`).then(
      async (result) => [result.status, await result.text()],
      (error: unknown) => error,
    );
    await started.promise;
    running.child.kill(signal);
    await waitForListenerClose(port);
    expect(running.child.exitCode).toBeNull();
    expect(running.child.signalCode).toBeNull();
    held.resolve();
    expect(await response).toEqual([200, 'Completed before shutdown']);
    expect(await running.exited).toBe(0);
    expect(running.output()).toEqual({
      stdout: `OpenStudio ${APP_VERSION}, local mode\nCharts   ${await realpath(folder)}/fresh/charts (1 chart)\nEditor   http://127.0.0.1:${port}/\nMCP      http://127.0.0.1:${port}/mcp\nclaude mcp add --transport http openstudio http://127.0.0.1:${port}/mcp\nLogs     ${await realpath(folder)}/fresh/.openstudio/logs\nOnly this computer can connect. Press Ctrl+C to stop.\n`,
      stderr: '',
    });
    expect((await listen(port)).port).toBe(port);
    expect((await readdir(join(folder, 'fresh'))).sort()).toEqual(['.openstudio', 'charts']);
    expect((await readdir(join(folder, 'fresh/.openstudio'))).sort()).toEqual([
      '.gitignore',
      'library.json',
      'logs',
      'thumbs',
      'tmp',
      'token',
      'trash',
    ]);
  });
}

test('a second command against a live folder refuses before listening with the exact pid line', async () => {
  const folder = await temp();
  const assets = await assetsIn(folder);
  const first = await launchAvailable(folder, assets);
  await first.ready;
  const second = launch(folder, await freePort(), assets);
  expect(await second.exited).toBe(1);
  expect(second.output()).toEqual({
    stdout: '',
    stderr: `Another OpenStudio is using this folder (process ${first.child.pid}). Stop it first.\n`,
  });
  expect(JSON.parse(await readFile(join(folder, '.openstudio/lock'), 'utf8'))).toEqual({
    pid: first.child.pid,
    hostname: hostname(),
  });
});

test('an empty folder seeds the revenue sample once and restart preserves an empty seeded library', async () => {
  const folder = await temp();
  const assets = await assetsIn(folder);
  const first = await launchAvailable(folder, assets);
  const firstPort = first.port;
  await first.ready;
  const names = await readdir(join(folder, 'charts'));
  expect(names).toEqual([expect.stringMatching(/^[A-Za-z0-9-]{1,64}\.studio\.json$/)]);
  expect(parseProject(await readFile(join(folder, 'charts', names[0]), 'utf8'))).toEqual(
    parseProject(serializeProject(newProject(revenueSpec))),
  );
  expect((await readIndex(folder))?.seeded).toBe(true);
  expect(first.output()).toEqual({
    stdout: `${startLines({
      version: APP_VERSION,
      folder: await realpath(folder),
      charts: 1,
      port: firstPort,
    }).join('\n')}\n`,
    stderr: '',
  });
  first.child.kill('SIGINT');
  expect(await first.exited).toBe(0);
  await unlink(join(folder, 'charts', names[0]));
  const second = await launchAvailable(folder, assets);
  const secondPort = second.port;
  await second.ready;
  expect(await readdir(join(folder, 'charts'))).toEqual([]);
  expect(await readIndex(folder)).toEqual({ seeded: true, charts: {} });
  expect(second.output()).toEqual({
    stdout: `${startLines({
      version: APP_VERSION,
      folder: await realpath(folder),
      charts: 0,
      port: secondPort,
    }).join('\n')}\n`,
    stderr: '',
  });
});

test('startup purges only trash older than 30 days and counts live charts from the store', async () => {
  const folder = await temp();
  const store = await createFileStore(folder, { now: Date.now });
  try {
    await store.put(chartFixture('expired'));
    await store.put(chartFixture('recent'));
    await store.put(chartFixture('live'));
    await store.delete('expired', Date.now() - 31 * 24 * 60 * 60 * 1000);
    await store.delete('recent', Date.now());
  } finally {
    await store.close();
  }
  const running = await launchAvailable(folder, await assetsIn(folder));
  await running.ready;
  const { port } = running;
  expect((await readdir(join(folder, '.openstudio/trash'))).sort()).toEqual(['recent.studio.json']);
  expect((await readdir(join(folder, 'charts'))).sort()).toEqual(['live.studio.json']);
  expect(running.output()).toEqual({
    stdout: `${startLines({
      version: APP_VERSION,
      folder: await realpath(folder),
      charts: 1,
      port,
    }).join('\n')}\n`,
    stderr: '',
  });
});

test('unreadable charts print one permission correction and exit 1', async () => {
  const folder = await temp();
  const charts = join(folder, 'charts');
  await mkdir(charts, { mode: 0o300 });
  permissionDirs.push(charts);
  const running = launch(folder, await freePort(), await assetsIn(folder));
  expect(await running.exited).toBe(1);
  expect(running.output()).toEqual({
    stdout: '',
    stderr: `Cannot read ${folder}/charts. Fix its permissions.\n`,
  });
});

test('startup maps StoreFullError to the exact corrective usage error and retains its cause', () => {
  const error = new StoreFullError('The disk quota was exhausted');
  let observed: unknown;
  try {
    folderFailure('/author/charts', error);
  } catch (failure) {
    observed = failure;
  }
  expect(observed).toEqual(
    new UsageError('The chart folder /author/charts is full. Free some space and start again.', {
      cause: error,
    }),
  );
});

test('a corrupt index with empty charts does not seed another sample at startup', async () => {
  const folder = await temp();
  const assets = await assetsIn(folder);
  await mkdir(join(folder, '.openstudio'));
  await mkdir(join(folder, 'charts'));
  await writeFile(join(folder, '.openstudio/library.json'), '{');
  const running = await launchAvailable(folder, assets);
  await running.ready;
  const { port } = running;
  expect(await readdir(join(folder, 'charts'))).toEqual([]);
  expect(await readIndex(folder)).toEqual({ seeded: false, charts: {} });
  expect(running.output()).toEqual({
    stdout: `${startLines({ version: APP_VERSION, folder: await realpath(folder), charts: 0, port }).join('\n')}\n`,
    stderr: '',
  });
});

test.each([
  false,
  true,
])('Docker startup prints the host label and mapping guidance (token=%s)', async (tokenFlag) => {
  const folder = await temp();
  const running = await launchAvailable(folder, await assetsIn(folder), {
    token: tokenFlag,
    env: { OPENSTUDIO_DOCKER: '1', OPENSTUDIO_FOLDER_LABEL: '/host/Charts' },
  });
  await running.ready;
  const { port } = running;
  const token = await readFile(join(folder, '.openstudio/token'), 'utf8');
  expect(running.output()).toEqual({
    stdout: `OpenStudio ${APP_VERSION}, local mode\nCharts   /host/Charts/charts (1 chart)\nEditor   http://127.0.0.1:${port}/${tokenFlag ? `?token=${token} (container port; use the host port you mapped)` : ''}\n${tokenFlag ? `MCP      http://127.0.0.1:${port}/mcp\nclaude mcp add --transport http openstudio http://127.0.0.1:${port}/mcp --header "Authorization: Bearer ${token}"` : 'MCP needs --token in Docker.'}\nLogs     /host/Charts/.openstudio/logs\nThe container listens on all its interfaces. A -p 127.0.0.1:<host-port>:${port} mapping keeps it on this computer. Press Ctrl+C to stop.\n`,
    stderr: '',
  });
});

test('removing the served folder prints one corrective line and exits 1', async () => {
  const parent = await temp();
  const folder = join(parent, 'served');
  const running = await launchAvailable(folder, await assetsIn(parent));
  const canonical = await realpath(folder);
  const stdout = running.output().stdout;
  await rm(folder, { recursive: true });
  await until('exit after served folder removal', () => running.child.exitCode !== null);
  expect([await running.exited, running.output()]).toEqual([
    1,
    { stdout, stderr: `The served folder ${canonical} is gone. Restore it and start again.\n` },
  ]);
}, 10000);

test('a probed port taken before spawn retries on another port and serves the intended folder', async () => {
  const folder = await temp();
  const assets = await assetsIn(folder);
  const { port: occupied } = await listen();
  const running = await withFreePort((port) => launch(folder, port, assets), occupied);
  const response = await fetch(`http://127.0.0.1:${running.port}/`);
  const token = await readFile(join(folder, '.openstudio/token'), 'utf8');
  expect([response.status, await response.text(), running.output()]).toEqual([
    200,
    `<html><head><meta name="openstudio-server" content="{&quot;token&quot;:&quot;${token}&quot;,&quot;folder&quot;:&quot;${await realpath(folder)}&quot;,&quot;version&quot;:&quot;${APP_VERSION}&quot;}"></head><body>Editor</body></html>`,
    {
      stdout: `${startLines({ version: APP_VERSION, folder: await realpath(folder), charts: 1, port: running.port }).join('\n')}\n`,
      stderr: '',
    },
  ]);
});

test.each([undefined, 'secret-token'])('startup advertises MCP and logs (token=%s)', (token) => {
  expect(
    startLines({ version: '1.2.3', folder: '/author', charts: 1, port: 43210, token }),
  ).toEqual([
    'OpenStudio 1.2.3, local mode',
    'Charts   /author/charts (1 chart)',
    `Editor   http://127.0.0.1:43210/${token ? '?token=secret-token' : ''}`,
    'MCP      http://127.0.0.1:43210/mcp',
    `claude mcp add --transport http openstudio http://127.0.0.1:43210/mcp${token ? ' --header "Authorization: Bearer secret-token"' : ''}`,
    'Logs     /author/.openstudio/logs',
    'Only this computer can connect. Press Ctrl+C to stop.',
  ]);
});

test.each([false, true])('Docker exposes MCP only with token (token=%s)', async (tokenFlag) => {
  const folder = await temp();
  const running = await launchAvailable(folder, await assetsIn(folder), {
    token: tokenFlag,
    env: { OPENSTUDIO_DOCKER: '1' },
  });
  const token = await readFile(join(folder, '.openstudio/token'), 'utf8');
  const response = await fetch(`http://127.0.0.1:${running.port}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  expect(response.status).toBe(tokenFlag ? 200 : 404);
  if (tokenFlag)
    expect((await response.json()).result.tools.map((tool: { name: string }) => tool.name)).toEqual(
      [
        'list_chart_types',
        'list_charts',
        'read_chart',
        'create_chart',
        'change_chart',
        'replace_data',
        'list_operations',
        'compute_rows',
        'check_chart',
        'render_chart',
      ],
    );
  const origin = `http://127.0.0.1:${running.port}`;
  const exchange = tokenFlag
    ? await fetch(`${origin}/?token=${token}`, { redirect: 'manual' })
    : undefined;
  if (exchange) expect(exchange.status).toBe(303);
  const editor = await fetch(`${origin}/`, {
    headers: exchange ? { cookie: exchange.headers.get('set-cookie') ?? '' } : {},
  });
  expect([editor.status, (await editor.text()).includes('Editor')]).toEqual([200, true]);
  expect(running.output().stdout.includes('MCP needs --token in Docker.')).toBe(!tokenFlag);
});
