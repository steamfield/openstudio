/** The real CLI creates accounts files, protects setup and releases resources on SIGTERM. */
import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { MIGRATIONS } from '../../src/db/migrations';
import { processHarness } from '../helpers/process';

const harness = processHarness();
afterEach(() => harness.cleanup());
const API = resolve(import.meta.dirname, '../..');
const SECRET = 'accounts-process-secret-at-least-32-characters';

/** Supplies isolated accounts settings while retaining the executable's environment. */
function environment(assets: string, docker = false) {
  return {
    ...process.env,
    OPENSTUDIO_ACCOUNTS: '1',
    OPENSTUDIO_SECRET: SECRET,
    OPENSTUDIO_TOKEN: '',
    OPENSTUDIO_PUBLIC_URL: '',
    OPENSTUDIO_TRUST_PROXY: '0',
    OPENSTUDIO_DOCKER: docker ? '1' : '0',
    OPENSTUDIO_FOLDER_LABEL: undefined,
    OPENSTUDIO_ASSETS: assets,
    BETTER_AUTH_TELEMETRY: '1',
  };
}

/** Creates the small editor build the CLI checks before listening. */
async function fixture() {
  const folder = await realpath(await harness.temp());
  const assets = join(folder, 'assets');
  await mkdir(assets);
  await writeFile(join(assets, 'index.html'), '<html><head></head><body>Editor</body></html>');
  return { folder, assets };
}

test.each([
  false,
  true,
])('accounts startup and shutdown preserve token files in Docker=%s', async (docker) => {
  const { folder, assets } = await fixture();
  const privateDir = join(folder, '.openstudio');
  // A directory cannot be read as a token; any token-file access would refuse startup.
  if (docker) await mkdir(join(privateDir, 'token'), { recursive: true });
  const running = await harness.startLocal(
    (port) => [
      process.execPath,
      'src/main.ts',
      'local',
      folder,
      '--port',
      String(port),
      '--public-url',
      `http://127.0.0.1:${port}`,
      '--no-open',
      '--log-level',
      'trace',
      ...(docker ? ['--host', '0.0.0.0'] : []),
    ],
    API,
    environment(assets, docker),
  );
  const origin = `http://127.0.0.1:${running.port}`;
  const printed = running.output().stdout.match(/with code ([a-f0-9]{8}(?:-[a-f0-9]{8}){3})\n/);
  if (!printed) throw new Error(`No setup code in startup output: ${running.output().stdout}`);
  const grouped = printed[1];
  const code = grouped.replaceAll('-', '');
  expect({
    code: await readFile(join(privateDir, 'setup-code'), 'utf8'),
    mode: (await stat(join(privateDir, 'setup-code'))).mode & 0o777,
    database: (await stat(join(privateDir, 'server.db'))).isFile(),
    token: docker
      ? (await stat(join(privateDir, 'token'))).isDirectory()
      : existsSync(join(privateDir, 'token')),
  }).toEqual({ code, mode: 0o600, database: true, token: docker });
  const response = await fetch(`${origin}/_studio/v1/charts`, {
    headers: { 'X-Request-Id': 'accounts-startup' },
  });
  const body: unknown = await response.json();
  for (const requestId of [SECRET, code, grouped]) {
    const health = await fetch(`${origin}/_studio/v1/health`, {
      headers: { 'X-Request-Id': requestId },
    });
    expect({ status: health.status, body: await health.json() }).toEqual({
      status: 200,
      body: { version: APP_VERSION },
    });
  }
  running.child.kill('SIGTERM');
  expect(await running.exited).toBe(0);
  expect(existsSync(join(privateDir, 'lock'))).toBe(false);
  const records: { route?: string; requestId?: string }[] = (
    await readFile(join(privateDir, 'logs/server.log'), 'utf8')
  )
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  expect(
    records
      .filter((record) => record.route === '/_studio/v1/health')
      .map((record) => record.requestId),
  ).toEqual(['[redacted]', '[redacted]', '[redacted]']);
  expect({ status: response.status, body }).toEqual({
    status: 503,
    body: {
      error: {
        code: 'setup_required',
        message: 'This server needs setting up. Open it in a browser.',
        requestId: 'accounts-startup',
      },
    },
  });
  expect(running.output()).toEqual({
    stdout: [
      `OpenStudio ${APP_VERSION}, accounts mode`,
      `Charts   ${folder}/charts (1 chart)`,
      `Editor   ${origin}/`,
      `Set up   ${origin}/setup with code ${grouped}`,
      'The code is also in .openstudio/setup-code.',
      `MCP      ${origin}/mcp`,
      'Each member creates an agent token from the account menu.',
      `Logs     ${folder}/.openstudio/logs`,
      'Press Ctrl+C to stop.',
      '',
    ].join('\n'),
    stderr: '',
  });
});

test('a newer accounts database exits 1 with its corrective sentence', async () => {
  const { folder, assets } = await fixture();
  await mkdir(join(folder, '.openstudio'));
  const db = new Database(join(folder, '.openstudio/server.db'), { create: true, strict: true });
  try {
    db.run(`PRAGMA user_version = ${MIGRATIONS.length + 1}`);
  } finally {
    db.close();
  }
  expect(
    await harness.command(
      [
        process.execPath,
        'src/main.ts',
        'local',
        folder,
        '--public-url',
        'http://127.0.0.1:6170',
        '--no-open',
      ],
      API,
      environment(assets),
    ),
  ).toEqual({
    status: 1,
    stdout: '',
    stderr: 'This data folder was written by a newer OpenStudio. Update this install.\n',
  });
  expect(existsSync(join(folder, '.openstudio/lock'))).toBe(false);
  expect(existsSync(join(folder, '.openstudio/token'))).toBe(false);
});
