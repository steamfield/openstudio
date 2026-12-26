/** Covers the local command's argument parsing, its exact corrective usage lines and the startup line wording. */
import { afterEach, expect, test } from 'bun:test';
import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { parseLocalArgs, UsageError } from '../../src/cli/args';
import { startLines } from '../../src/cli/banner';
import { listeners, processes, releases, temp, upstreams } from './cli.test-support';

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
});

test.each(['--version', '-v'])(
  '%s prints the workspace version before local startup',
  async (flag) => {
    const folder = await temp();
    const child = spawn(
      process.execPath,
      [resolve(import.meta.dirname, '../../src/bin.ts'), flag],
      {
        cwd: folder,
        env: { ...process.env, OPENSTUDIO_ASSETS: join(folder, 'missing') },
      },
    );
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
  },
);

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

test('--port auto leaves the choice of port to the server', () => {
  expect(parseLocalArgs(['local', '/charts', '--port', 'auto'], {}).port).toBe('auto');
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
  for (const port of ['', '0', '-1', '1.5', 'abc', 'AUTO']) {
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
