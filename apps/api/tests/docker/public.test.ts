/** Public URL mode across the container boundary, and the documented compose file. */
import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { serverTagHtml } from '../../src/assets';
import { dockerHarness, root } from '../helpers/docker';
import { processHarness } from '../helpers/process';
import { until } from '../helpers/until';

const harness = processHarness();
const containers = dockerHarness(harness);
const tag = `test-${randomUUID()}`;
const image = `ghcr.io/steamfield/openstudio:${tag}`;
const HOST = 'charts.localtest.me';
const ORIGIN = `https://${HOST}`;
const TOKEN = 'd'.repeat(48);
let built = false;

beforeAll(async () => {
  await containers.build(image);
  built = true;
}, 300_000);
afterEach(async () => {
  try {
    await containers.cleanup();
  } finally {
    await harness.cleanup();
  }
});
afterAll(async () => {
  if (built) await containers.docker('image', 'rm', image);
});

function ids() {
  const uid = process.getuid?.();
  const gid = process.getgid?.();
  if (uid === undefined || gid === undefined)
    throw new Error('Docker bind-mount tests require a Unix uid and gid.');
  return { uid, gid };
}

async function runPublic(env: Record<string, string>) {
  const { uid, gid } = ids();
  const folder = await harness.temp();
  const port = await harness.freePort();
  const name = `openstudio-public-${randomUUID()}`;
  containers.track(name);
  await containers.docker(
    'run',
    '--platform',
    containers.platform,
    '-d',
    '--name',
    name,
    '--user',
    `${uid}:${gid}`,
    '-p',
    `127.0.0.1:${port}:6170`,
    '-v',
    `${folder}:/data`,
    ...Object.entries(env).flatMap(([key, value]) => ['-e', `${key}=${value}`]),
    image,
  );
  await containers.healthy(name);
  const send = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) =>
    fetch(`http://127.0.0.1:${port}${path}`, {
      redirect: 'manual',
      ...init,
      headers: { host: HOST, ...init.headers },
    });
  return { send, name };
}

test('a public container answers only its host and signs in with the token', async () => {
  const { send, name } = await runPublic({
    OPENSTUDIO_PUBLIC_URL: ORIGIN,
    OPENSTUDIO_TOKEN: TOKEN,
    OPENSTUDIO_TRUST_PROXY: '1',
  });
  const refused = await send('/', { headers: { host: 'evil.test' } });
  expect([refused.status, await refused.text()]).toEqual([
    421,
    `<!doctype html><html lang="en"><title>OpenStudio</title><p>This OpenStudio is set up for ${ORIGIN}, and the request asked for evil.test.</p></html>`,
  ]);
  const unsigned = await send('/');
  expect([unsigned.status, unsigned.headers.get('referrer-policy')]).toEqual([401, 'same-origin']);
  await unsigned.text();
  const signedIn = await send('/sign-in', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN },
    body: new URLSearchParams({ token: TOKEN }).toString(),
  });
  expect([
    signedIn.status,
    signedIn.headers.get('location'),
    signedIn.headers.get('set-cookie'),
  ]).toEqual([
    303,
    `${ORIGIN}/`,
    `__Host-openstudio_token=${TOKEN}; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax`,
  ]);
  const original = await containers.docker(
    'exec',
    name,
    'bun',
    '-e',
    "process.stdout.write(require('node:fs').readFileSync('/app/web/index.html'))",
  );
  const editor = await send('/', { headers: { cookie: `__Host-openstudio_token=${TOKEN}` } });
  expect([editor.status, await editor.text()]).toEqual([
    200,
    original.replace(
      '</head>',
      `${serverTagHtml({ token: TOKEN, folder: '/data', version: APP_VERSION })}</head>`,
    ),
  ]);
  const proxied = await send('/charts?x=1', { headers: { 'x-forwarded-proto': 'http' } });
  expect([proxied.status, proxied.headers.get('location')]).toEqual([308, `${ORIGIN}/charts?x=1`]);
}, 120_000);

test('a public container answers a probe on any host and logs its requests to stdout', async () => {
  const { send, name } = await runPublic({
    OPENSTUDIO_PUBLIC_URL: ORIGIN,
    OPENSTUDIO_TOKEN: TOKEN,
    OPENSTUDIO_TRUST_PROXY: '1',
  });
  const probe = await send('/_studio/v1/health', {
    headers: { host: '10.0.0.1', 'x-forwarded-proto': 'http' },
  });
  expect([probe.status, await probe.json()]).toEqual([200, { version: APP_VERSION }]);
  const charts = await send('/_studio/v1/charts', {
    headers: { 'x-openstudio-token': TOKEN, 'x-request-id': 'collected' },
  });
  expect(charts.status).toBe(200);
  await charts.text();
  let output = { stdout: '', stderr: '' };
  await until('the request record in docker logs', async () => {
    output = await harness.command(['docker', 'logs', name], root);
    return output.stdout.includes('"requestId":"collected"');
  });
  // The probes log at debug, so the image's default level leaves only the charts request.
  // A nearly full test host adds its own disk warning.
  expect(
    output.stdout
      .split('\n')
      .filter((line) => line.startsWith('{'))
      .map((line) => JSON.parse(line))
      .filter((record) => record.msg !== 'disk almost full'),
  ).toEqual([
    {
      level: 'info',
      time: expect.any(String),
      requestId: 'collected',
      method: 'GET',
      route: '/_studio/v1/charts',
      status: 200,
      durationMs: expect.any(Number),
      msg: 'request',
    },
  ]);
  expect(output.stderr).toBe('');
}, 120_000);

test('a public container serves MCP to the bearer token only', async () => {
  const { send } = await runPublic({ OPENSTUDIO_PUBLIC_URL: ORIGIN, OPENSTUDIO_TOKEN: TOKEN });
  const call = (headers: Record<string, string>) =>
    send('/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        origin: ORIGIN,
        ...headers,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'read_chart', arguments: { id: 'missing' } },
      }),
    });
  const refused = await call({});
  expect([refused.status, await refused.text()]).toEqual([403, '']);
  const answered = await call({ authorization: `Bearer ${TOKEN}` });
  expect([answered.status, await answered.json()]).toEqual([
    200,
    {
      jsonrpc: '2.0',
      id: 1,
      result: { isError: true, content: [{ type: 'text', text: 'There is no chart missing.' }] },
    },
  ]);
}, 120_000);

test('a short OPENSTUDIO_TOKEN stops the container at start with the fix', async () => {
  const name = `openstudio-public-${randomUUID()}`;
  containers.track(name);
  const result = await harness.command(
    [
      'docker',
      'run',
      '--platform',
      containers.platform,
      '--name',
      name,
      '-e',
      `OPENSTUDIO_PUBLIC_URL=${ORIGIN}`,
      '-e',
      'OPENSTUDIO_TOKEN=short',
      image,
    ],
    root,
  );
  expect([result.status, result.stdout, result.stderr]).toEqual([
    1,
    '',
    'OPENSTUDIO_TOKEN needs at least 32 letters, digits or . _ ~ + / = - characters.\n',
  ]);
}, 60_000);

test('the documented compose file runs the image with its data folder on loopback', async () => {
  const { uid, gid } = ids();
  const project = await harness.temp();
  for (const file of ['compose.yaml', 'Caddyfile'])
    await copyFile(join(root, 'deploy', file), join(project, file));
  await mkdir(join(project, 'data'));
  const port = await harness.freePort();
  const example = await readFile(join(root, 'deploy/.env.example'), 'utf8');
  await writeFile(
    join(project, '.env'),
    [
      example.replace('OPENSTUDIO_SECRET=\n', `OPENSTUDIO_SECRET=${'s'.repeat(64)}\n`),
      `OPENSTUDIO_VERSION=${tag}`,
      `OPENSTUDIO_UID=${uid}`,
      `OPENSTUDIO_GID=${gid}`,
      `OPENSTUDIO_PORT=${port}`,
    ].join('\n'),
  );
  const env = { ...process.env, COMPOSE_PROJECT_NAME: `openstudio-${randomUUID()}` };
  const compose = (...args: string[]) =>
    harness.command(['docker', 'compose', ...args], project, env);
  const proxyConfig = await compose('--profile', 'proxy', 'config', '--quiet');
  expect([proxyConfig.status, proxyConfig.stderr]).toEqual([0, '']);
  try {
    const up = await compose('up', '-d', '--wait', '--pull', 'never');
    expect(up.status).toBe(0);
    const health = await fetch(`http://127.0.0.1:${port}/_studio/v1/health`);
    expect([health.status, await health.json()]).toEqual([200, { version: APP_VERSION }]);
    const listed = await compose('ps', '--services', '--status', 'running');
    expect(listed.stdout).toBe('openstudio\n');
    const logs = await compose('logs', '--no-log-prefix', 'openstudio');
    expect(logs.stdout).toContain('https://charts.example.org/setup');
    expect(logs.stdout + logs.stderr).not.toContain("doesn't read");
  } finally {
    await compose('down', '-v');
  }
}, 180_000);
