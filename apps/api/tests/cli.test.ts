/** Exercises the import-safe CLI parser and real spawned local server lifecycle. */
import { afterEach, expect, test } from 'bun:test';
import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { parseLocalArgs, UsageError } from '../src/main';

const folders: string[] = [];
const processes: ChildProcessWithoutNullStreams[] = [];
const listeners: Server[] = [];
afterEach(async () => {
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

async function freePort() {
  const { server, port } = await listen();
  await new Promise<void>((done, reject) =>
    server.close((error) => (error ? reject(error) : done())),
  );
  listeners.splice(listeners.indexOf(server), 1);
  return port;
}

function launch(
  folder: string,
  port: number,
  assets: string,
  extraEnv: Record<string, string> = {},
) {
  const child = spawn(
    process.execPath,
    [
      resolve(import.meta.dirname, '../src/main.ts'),
      'local',
      folder,
      '--port',
      String(port),
      '--no-open',
    ],
    { env: { ...process.env, OPENSTUDIO_ASSETS: assets, ...extraEnv } },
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
      if (stdout.includes('Only this computer can connect. Press Ctrl+C to stop.\n')) done();
    });
    child.once('error', reject);
    child.once('close', () => reject(new Error(`Server stopped before readiness: ${stderr}`)));
  });
  // Failure cases deliberately await exit instead of readiness.
  void ready.catch(() => undefined);
  return { child, ready, exited, output: () => ({ stdout, stderr }) };
}

async function assetsIn(folder: string) {
  const assets = join(folder, 'assets');
  await mkdir(assets);
  await writeFile(join(assets, 'index.html'), '<html><head></head><body>Editor</body></html>');
  return assets;
}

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

test('invalid local arguments raise a one-line UsageError with a corrective message', () => {
  for (const host of ['::1', '0.0.0.0', 'localhost', 'evil.example']) {
    expect(() => parseLocalArgs(['local', '--host', host], {})).toThrow(
      new UsageError('Local mode listens on this computer only. Use --host 127.0.0.1.'),
    );
  }
  for (const argv of [
    [],
    ['other'],
    ['local', 'one', 'two'],
    ['local', ''],
    ['local', '--unknown'],
    ['local', '--port'],
    ...['', '0', '-1', '1.5', 'abc', '65536'].map((port) => ['local', '--port', port]),
    ...['', 'file:///tmp', 'bogus', 'http://user:pass@localhost'].map((proxy) => [
      'local',
      '--dev-proxy',
      proxy,
    ]),
  ]) {
    let caught: unknown;
    try {
      parseLocalArgs(argv, {});
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(UsageError);
    if (!(caught instanceof UsageError)) throw new Error('Expected a UsageError');
    expect(caught.message).not.toMatch(/[\r\n]/);
    expect(caught.message).toMatch(/Use|Usage|Choose/);
  }
});

test('a spawned local command prints four lines, resolves the folder and counts valid chart names', async () => {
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
  const port = await freePort();
  const running = launch(linked, port, assets, { OPENSTUDIO_FOLDER_LABEL: 'My charts' });
  await running.ready;
  const canonical = await realpath(folder);
  expect(running.output()).toEqual({
    stdout: `OpenStudio ${APP_VERSION}, local mode\nCharts   ${canonical}/charts (2 charts)\nEditor   http://127.0.0.1:${port}/\nOnly this computer can connect. Press Ctrl+C to stop.\n`,
    stderr: '',
  });
  expect(await readFile(join(folder, '.openstudio/.gitignore'), 'utf8')).toBe('*');
  const html = await (await fetch(`http://127.0.0.1:${port}/`)).text();
  expect(html).toBe(
    `<html><head><meta name="openstudio-server" content="{&quot;token&quot;:&quot;${await readFile(join(folder, '.openstudio/token'), 'utf8')}&quot;,&quot;folder&quot;:&quot;My charts&quot;,&quot;version&quot;:&quot;${APP_VERSION}&quot;}"></head><body>Editor</body></html>`,
  );
  const health = await fetch(`http://127.0.0.1:${port}/_studio/v1/health`);
  expect([health.status, await health.json()]).toEqual([200, { version: APP_VERSION }]);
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

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  test(`${signal} exits 0 and frees the listener after creating a fresh folder`, async () => {
    const folder = await temp();
    const port = await freePort();
    const running = launch(join(folder, 'fresh'), port, await assetsIn(folder));
    await running.ready;
    expect(await readFile(join(folder, 'fresh/.openstudio/.gitignore'), 'utf8')).toBe('*');
    expect(await readFile(join(folder, 'fresh/.openstudio/token'), 'utf8')).toMatch(
      /^[a-f0-9]{64}$/,
    );
    running.child.kill(signal);
    expect(await running.exited).toBe(0);
    expect(running.output()).toEqual({
      stdout: `OpenStudio ${APP_VERSION}, local mode\nCharts   ${await realpath(folder)}/fresh/charts (0 charts)\nEditor   http://127.0.0.1:${port}/\nOnly this computer can connect. Press Ctrl+C to stop.\n`,
      stderr: '',
    });
    expect((await listen(port)).port).toBe(port);
  });
}
