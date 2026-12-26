/** Covers OPENSTUDIO_LOG_STDOUT: which terminal stream gets log records, at what level, redacted. */
import { afterEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { parseLocalArgs, UsageError } from '../../src/cli/args';
import { normalizeRecord, processes } from './log-files.test-support';

afterEach(async () => processes.cleanup());

const ROOT = resolve(import.meta.dirname, '../../../..');
const TOKEN = 'stdout-log-token-with-at-least-32-characters';
const REFUSAL = 'Set OPENSTUDIO_LOG_STDOUT to 1 or 0.';

const command = (folder: string, port: number, level?: string) => [
  process.execPath,
  resolve(ROOT, 'apps/api/src/main.ts'),
  'local',
  folder,
  '--port',
  String(port),
  '--no-open',
  ...(level ? ['--log-level', level] : []),
];

const environment = (logStdout: string | undefined) => ({
  ...process.env,
  OPENSTUDIO_ASSETS: resolve(ROOT, 'apps/api/tests/fixtures/assets'),
  OPENSTUDIO_PUBLIC_URL: 'https://charts.localtest.me',
  OPENSTUDIO_TOKEN: TOKEN,
  OPENSTUDIO_LOG_LEVEL: undefined,
  OPENSTUDIO_LOG_STDOUT: logStdout,
});

const parseRecords = (lines: string[]) => lines.map((line) => normalizeRecord(JSON.parse(line)));

/**
 * Runs a server through a probe, a refused request and a read whose request id is the token,
 * then stops it so both streams are complete.
 */
async function serveRequests(options: { logStdout?: string; level?: string }) {
  const folder = await processes.temp();
  const running = await processes.startLocal(
    (port) => command(folder, port, options.level),
    ROOT,
    environment(options.logStdout),
  );
  const get = async (path: string, headers: Record<string, string> = {}) => {
    const response = await fetch(`http://127.0.0.1:${running.port}${path}`, { headers });
    await response.text();
    return response.status;
  };
  const statuses = [
    await get('/_studio/v1/health', { 'x-request-id': 'probe' }),
    await get('/_studio/v1/charts'),
    await get('/_studio/v1/charts', { 'x-openstudio-token': TOKEN, 'x-request-id': TOKEN }),
  ];
  expect(statuses).toEqual([200, 403, 200]);
  running.child.kill('SIGTERM');
  expect(await running.exited).toBe(0);
  const { stdout, stderr } = running.output();
  const file = await readFile(join(folder, '.openstudio/logs/server.log'), 'utf8');
  return {
    startup: stdout.split('\n').filter((line) => line && !line.startsWith('{')),
    logged: recordLines(stdout),
    stderr: recordLines(stderr),
    file: recordLines(file),
  };
}

/** The JSON lines a server wrote, without the disk warning a nearly full test host adds. */
function recordLines(text: string) {
  return text
    .split('\n')
    .filter((line) => line.startsWith('{') && JSON.parse(line).msg !== 'disk almost full');
}

const refusedWarning = {
  level: 'warn',
  time: '<time>',
  remoteAddress: '127.0.0.1',
  status: 403,
  msg: 'request refused',
};
const requestRecord = (level: string, route: string) => ({
  level,
  time: '<time>',
  requestId: '<requestId>',
  method: 'GET',
  route,
  status: 200,
  durationMs: '<durationMs>',
  msg: 'request',
});
const chartsRequest = requestRecord('info', '/_studio/v1/charts');

test('stdout gets one redacted JSON line per request and warning, and stderr gets nothing', async () => {
  const output = await serveRequests({ logStdout: '1' });
  expect(parseRecords(output.logged)).toEqual([refusedWarning, chartsRequest]);
  expect(output.stderr).toEqual([]);
  expect(JSON.parse(output.logged[1]).requestId).toBe('[redacted]');
  expect(output.file).toEqual(output.logged);
  expect([output.startup[0], output.startup.at(-1)]).toEqual([
    `OpenStudio ${APP_VERSION}, public mode`,
    'Anyone with the token can use this server. Press Ctrl+C to stop.',
  ]);
});

test.each([
  ['debug', [requestRecord('debug', '/_studio/v1/health'), refusedWarning, chartsRequest]],
  ['warn', [refusedWarning]],
  ['silent', []],
])('stdout follows --log-level %s', async (level, expected) => {
  const output = await serveRequests({ logStdout: '1', level });
  expect(parseRecords(output.logged)).toEqual(expected);
  expect(output.stderr).toEqual([]);
});

test.each([undefined, '0'])(
  'with OPENSTUDIO_LOG_STDOUT=%p only warnings reach the terminal, on stderr',
  async (logStdout) => {
    const output = await serveRequests({ logStdout });
    expect(output.logged).toEqual([]);
    expect(parseRecords(output.stderr)).toEqual([refusedWarning]);
    expect(parseRecords(output.file)).toEqual([refusedWarning, chartsRequest]);
  },
);

test('a failure before the log files open is still reported on stderr', async () => {
  const folder = await processes.temp();
  await mkdir(join(folder, '.openstudio'));
  await writeFile(join(folder, '.openstudio/logs'), 'a file where the log folder goes');
  const port = await processes.freePort();
  const result = await processes.command(command(folder, port), ROOT, environment('1'));
  expect([result.status, result.stdout]).toEqual([1, '']);
  expect(parseRecords(result.stderr.trim().split('\n'))).toEqual([
    {
      level: 'error',
      time: '<time>',
      errorClass: expect.any(String),
      stack: expect.any(String),
      msg: 'local server failed',
    },
  ]);
});

test('OPENSTUDIO_LOG_STDOUT parses 1 as on, and 0 or empty as unset', () => {
  const env = { HOME: '/home/author' };
  const unset = parseLocalArgs(['local'], env);
  expect(parseLocalArgs(['local'], { ...env, OPENSTUDIO_LOG_STDOUT: '1' })).toEqual({
    ...unset,
    logStdout: true,
  });
  for (const value of ['0', ''])
    expect(parseLocalArgs(['local'], { ...env, OPENSTUDIO_LOG_STDOUT: value })).toEqual(unset);
  expect(unset).not.toHaveProperty('logStdout');
});

test('any other OPENSTUDIO_LOG_STDOUT value stops the server before it touches the folder', async () => {
  for (const value of ['yes', 'true', ' 1'])
    expect(() => parseLocalArgs(['local'], { OPENSTUDIO_LOG_STDOUT: value })).toThrow(
      new UsageError(REFUSAL),
    );
  const folder = join(await processes.temp(), 'charts-folder');
  const port = await processes.freePort();
  expect(await processes.command(command(folder, port), ROOT, environment('yes'))).toEqual({
    status: 1,
    stdout: '',
    stderr: `${REFUSAL}\n`,
  });
  expect(existsSync(folder)).toBe(false);
});
