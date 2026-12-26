/** The real CLI creates accounts files, protects setup and releases resources on SIGTERM. */

import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { readServerTag } from '@openstudio/library/location';
import { MIGRATIONS } from '../../../src/db/migrations';
import { PASSWORD } from '../../helpers/accounts';
import { processHarness } from '../../helpers/process';
import { upstream } from '../../helpers/upstream';
import { wireUpstreams } from '../../helpers/upstream.test-support';

const harness = processHarness();
const listeners: ReturnType<typeof Bun.serve>[] = [];
afterEach(async () => {
  try {
    await harness.cleanup();
  } finally {
    await Promise.all(listeners.splice(0).map((server) => server.stop(true)));
  }
});
const API = resolve(import.meta.dirname, '../../..');
const SECRET = 'accounts-process-secret-at-least-32-characters';

/** Supplies isolated accounts settings while retaining the executable's environment. */
function environment(assets: string, docker = false, telemetryEndpoint?: string) {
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
    NODE_ENV: 'production',
    TEST: '',
    BETTER_AUTH_TELEMETRY: '1',
    BETTER_AUTH_TELEMETRY_ENDPOINT: telemetryEndpoint,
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

test.each(['false', 'true'])(
  'accounts startup and shutdown preserve token files in Docker=%s',
  async (mode) => {
    const docker = mode === 'true';
    const network = upstream();
    const telemetry = network.listen();
    listeners.push(telemetry);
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
      environment(assets, docker, telemetry.url.origin),
    );
    const origin = `http://127.0.0.1:${running.port}`;
    const printed = running.output().stdout.match(/with code ([a-f0-9]{8}(?:-[a-f0-9]{8}){3})\n/);
    if (!printed) throw new Error(`No setup code in startup output: ${running.output().stdout}`);
    const grouped = printed[1];
    const code = grouped.replaceAll('-', '');
    expect({
      code: await readFile(join(privateDir, 'setup-code'), 'utf8'),
      mode: (await stat(join(privateDir, 'setup-code'))).mode & 0o777,
      database: await Promise.all(
        ['server.db', 'server.db-wal', 'server.db-shm'].map(
          async (name) => (await stat(join(privateDir, name))).mode & 0o777,
        ),
      ),
      token: docker
        ? (await stat(join(privateDir, 'token'))).isDirectory()
        : existsSync(join(privateDir, 'token')),
      themeAssets: (await stat(join(folder, 'themes/assets'))).isDirectory(),
    }).toEqual({
      code,
      mode: 0o600,
      database: [0o600, 0o600, 0o600],
      token: docker,
      themeAssets: true,
    });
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
    const session = await connectAgent(origin, code);
    const themes = await fetch(`${origin}/_studio/v1/themes`, {
      headers: { origin, cookie: session.cookie, 'x-openstudio-token': session.tag.token },
    });
    expect({ status: themes.status, body: await themes.json() }).toEqual({
      status: 200,
      body: { themes: [] },
    });
    running.child.kill('SIGTERM');
    expect(await running.exited).toBe(0);
    expect(await network.sent()).toEqual([]);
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
        `Charts   ${folder}/charts (0 charts)`,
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
  },
);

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

/** Completes setup and uses a member-created bearer over the live MCP transport.
 * @throws Fetch, parsing and assertion failures when the account flow cannot complete.
 */
async function connectAgent(origin: string, code: string) {
  const setup = await fetch(`${origin}/setup`, {
    method: 'POST',
    redirect: 'manual',
    headers: { origin },
    body: new URLSearchParams({
      code,
      name: 'Ada',
      email: 'ada@example.org',
      password: PASSWORD,
      workspace: 'Metro Desk',
    }),
  });
  expect([setup.status, setup.headers.get('location')]).toEqual([303, '/']);
  const cookie = setup.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  const page = await fetch(`${origin}/`, { headers: { cookie } });
  const html = await page.text();
  const content = /<meta name="openstudio-server" content="([^"]+)">/.exec(html)?.[1];
  const tag = readServerTag(content?.replaceAll('&quot;', '"').replaceAll('&amp;', '&') ?? null);
  if (!tag) throw new Error(`No account tag in editor page: ${html}`);
  const created = await fetch(`${origin}/_studio/v1/me/tokens`, {
    method: 'POST',
    headers: {
      origin,
      cookie,
      'x-openstudio-token': tag.token,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ name: 'CLI agent', expiresAt: null }),
  });
  const issued = await created.json();
  expect([created.status, issued]).toEqual([
    201,
    {
      token: expect.any(String),
      info: {
        id: expect.any(String),
        name: 'CLI agent',
        createdAt: expect.any(Number),
        lastUsedAt: null,
        expiresAt: null,
      },
    },
  ]);
  const response = await fetch(`${origin}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${issued.token}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  const body = await response.json();
  expect([
    response.status,
    body.jsonrpc,
    body.id,
    body.error,
    body.result?.tools.map((tool: { name: string }) => tool.name),
  ]).toEqual([
    200,
    '2.0',
    1,
    undefined,
    [
      'list_chart_types',
      'list_charts',
      'read_chart',
      'create_chart',
      'change_chart',
      'duplicate_chart',
      'replace_data',
      'list_operations',
      'compute_rows',
      'check_chart',
      'render_chart',
      'list_projects',
      'create_project',
      'update_project',
      'delete_project',
      'move_charts',
    ],
  ]);
  return { cookie, tag };
}

wireUpstreams();
