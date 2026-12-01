/** The documented bind mount, image health and token flow across the container boundary. */
import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseProject } from '@openstudio/core/project';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { readServerTag } from '@openstudio/library/location';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { serverTagHtml } from '../../src/assets';
import { processHarness } from '../release/helpers/process';

const root = resolve(import.meta.dirname, '../../../..');
const harness = processHarness();
const image = `openstudio-test:${randomUUID()}`;
const containers: string[] = [];
let built = false;
const platform =
  process.env.OPENSTUDIO_DOCKER_PLATFORM ?? `linux/${process.arch === 'arm64' ? 'arm64' : 'amd64'}`;

async function docker(...args: string[]) {
  const result = await harness.command(['docker', ...args], root);
  if (result.status !== 0)
    throw new Error(
      `docker ${args[0]} failed (${result.status}): ${result.stderr}\n${result.stdout}`,
    );
  return result.stdout;
}

afterEach(async () => {
  const failures: unknown[] = [];
  for (const container of containers.splice(0)) {
    try {
      await docker('rm', '-fv', container);
    } catch (error) {
      failures.push(error);
    }
  }
  try {
    await harness.cleanup();
  } catch (error) {
    failures.push(error);
  }
  if (failures.length) throw new AggregateError(failures, 'Docker test cleanup failed.');
});
afterAll(async () => {
  try {
    if (built) await docker('image', 'rm', image);
  } finally {
    await harness.cleanup();
  }
});

beforeAll(async () => {
  const available = await harness.command(['docker', 'info'], root).catch((error: unknown) => {
    throw new Error('Docker is not reachable. Run ensure-docker before test:docker.', {
      cause: error,
    });
  });
  if (available.status !== 0)
    throw new Error(
      `Docker is not reachable. Run ensure-docker before test:docker.\n${available.stderr}`,
    );
  if (!['linux/amd64', 'linux/arm64'].includes(platform))
    throw new Error('OPENSTUDIO_DOCKER_PLATFORM must be linux/amd64 or linux/arm64.');
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  if (
    typeof manifest.packageManager !== 'string' ||
    !/^bun@\d+\.\d+\.\d+$/.test(manifest.packageManager)
  )
    throw new Error('package.json packageManager must pin a Bun version as bun@<version>.');
  const version = manifest.packageManager.slice(4);
  await docker(
    'build',
    '--platform',
    platform,
    '--build-arg',
    `BUN_VERSION=${version}`,
    '-t',
    image,
    '.',
  );
  built = true;
}, 300_000);

async function healthy(container: string) {
  const deadline = Date.now() + 60_000;
  let state = '';
  while (Date.now() < deadline) {
    state = await docker(
      'inspect',
      '--format',
      '{{.State.Status}} {{.State.Health.Status}}',
      container,
    );
    state = state.trim();
    if (state === 'running healthy') return;
    if (!state.startsWith('running ')) break;
    await delay(200);
  }
  const logs = await harness.command(['docker', 'logs', container], root);
  throw new Error(
    `Container did not become healthy (${state}); docker logs exited ${logs.status}: ${logs.stdout}${logs.stderr}`,
  );
}

async function run(token = false) {
  const uid = process.getuid?.();
  const gid = process.getgid?.();
  if (uid === undefined || gid === undefined)
    throw new Error('Docker bind-mount tests require a Unix uid and gid.');
  const folder = await harness.temp();
  const port = await harness.freePort();
  const name = `openstudio-test-${randomUUID()}`;
  containers.push(name);
  await docker(
    'run',
    '--platform',
    platform,
    '--rm',
    '-d',
    '--name',
    name,
    '--user',
    `${uid}:${gid}`,
    '-p',
    `127.0.0.1:${port}:6170`,
    '-v',
    `${folder}:/data`,
    '-e',
    `OPENSTUDIO_FOLDER_LABEL=${folder}`,
    '--read-only',
    '-e',
    'HOME=/no-home',
    image,
    ...(token ? ['local', '/data', '--host', '0.0.0.0', '--no-open', '--token'] : []),
  );
  await healthy(name);
  const origin = `http://127.0.0.1:${port}`;
  const health = await fetch(`${origin}/_studio/v1/health`);
  expect([health.status, await health.json()]).toEqual([200, { version: APP_VERSION }]);
  expect(await docker('exec', name, 'bun', '-e', 'console.log(process.getuid())')).toBe(`${uid}\n`);
  const original = await docker(
    'exec',
    name,
    'bun',
    '-e',
    "process.stdout.write(require('node:fs').readFileSync('/app/web/index.html'))",
  );
  return { folder, port, origin, name, original, uid };
}

function tagFrom(html: string) {
  const content = /<meta name="openstudio-server" content="([^"]+)">/.exec(html)?.[1];
  const tag = readServerTag(content?.replaceAll('&quot;', '"').replaceAll('&amp;', '&') ?? null);
  if (!tag) throw new Error('The image did not serve its local-mode server tag.');
  return tag;
}

test('the non-root image serves an owned host chart and preserves its revision across restart', async () => {
  expect(await docker('image', 'inspect', '--format', '{{.Config.User}}', image)).toBe('bun\n');
  expect(
    await docker(
      'run',
      '--platform',
      platform,
      '--rm',
      '--entrypoint',
      'bun',
      image,
      '-e',
      'console.log(process.getuid())',
    ),
  ).toBe('1000\n');
  const { folder, origin, name, original, uid } = await run();
  const response = await fetch(origin);
  const html = await response.text();
  const tag = tagFrom(html);
  expect([response.status, tag, html]).toEqual([
    200,
    {
      token: await readFile(join(folder, '.openstudio/token'), 'utf8'),
      folder,
      version: APP_VERSION,
    },
    original.replace('</head>', `${serverTagHtml(tag)}</head>`),
  ]);
  const headers = { 'x-openstudio-token': tag.token };
  const before = await (await fetch(`${origin}/_studio/v1/charts`, { headers })).json();
  const chart = chartFixture('docker-chart');
  const saved = await fetch(`${origin}/_studio/v1/charts/docker-chart`, {
    method: 'PUT',
    body: chart.body,
    headers: { ...headers, origin, 'if-none-match': '*' },
  });
  const meta = await saved.json();
  const path = join(folder, 'charts/docker-chart.studio.json');
  const pretty = JSON.stringify(JSON.parse(chart.body), null, 2);
  expect([saved.status, meta, await readFile(path, 'utf8'), (await stat(path)).uid]).toEqual([
    200,
    { ...deriveMeta('docker-chart', pretty, null, meta.updatedAt), revision: 1 },
    pretty,
    uid,
  ]);
  expect(parseProject(await readFile(path, 'utf8'))).toEqual(parseProject(chart.body));
  await docker('restart', name);
  await healthy(name);
  const listed = await fetch(`${origin}/_studio/v1/charts`, { headers });
  expect([listed.status, await listed.json()]).toEqual([
    200,
    { charts: [meta, ...before.charts], misnamed: [] },
  ]);
  const refused = await fetch(origin, { headers: { host: 'evil.example' } });
  expect([refused.status, await refused.text()]).toEqual([421, '']);
}, 120_000);

test('the token flag protects the container page and assets until the token link sets its cookie', async () => {
  const { folder, origin, name, original, port } = await run(true);
  const token = await readFile(join(folder, '.openstudio/token'), 'utf8');
  const asset = /src="([^"]*\/assets\/[^"/]+-[^"/]+\.js)"/.exec(original)?.[1];
  if (!asset) throw new Error('The built editor has no hashed JavaScript asset.');
  const denied =
    '<!doctype html><html lang="en"><title>OpenStudio</title><p>Open the link the terminal printed to use OpenStudio.</p></html>';
  for (const path of ['/', new URL(asset, origin).pathname]) {
    const response = await fetch(`${origin}${path}`);
    expect([response.status, await response.text()]).toEqual([401, denied]);
  }
  const link = await fetch(`${origin}/?token=${token}`, { redirect: 'manual' });
  const cookie = `openstudio_token_${port}=${token}`;
  expect([
    link.status,
    link.headers.get('location'),
    link.headers.get('set-cookie'),
    await link.text(),
  ]).toEqual([303, `${origin}/`, `${cookie}; Path=/; HttpOnly; SameSite=Strict`, '']);
  const response = await fetch(origin, { headers: { cookie } });
  expect([response.status, await response.text()]).toEqual([
    200,
    original.replace('</head>', `${serverTagHtml({ token, folder, version: APP_VERSION })}</head>`),
  ]);
  const resource = await fetch(new URL(asset, origin), { headers: { cookie } });
  const expected = await docker(
    'exec',
    name,
    'bun',
    '-e',
    `process.stdout.write(require('node:fs').readFileSync(${JSON.stringify(`/app/web/${asset.replace(/^\.?\//, '')}`)}, 'base64'))`,
  );
  expect([
    resource.status,
    resource.headers.get('content-type'),
    Buffer.from(await resource.arrayBuffer()).toString('base64'),
  ]).toEqual([200, 'text/javascript; charset=utf-8', expected]);
}, 120_000);

test('the default image owns its anonymous data volume and keeps app files root-owned', async () => {
  const port = await harness.freePort();
  const name = `openstudio-test-${randomUUID()}`;
  containers.push(name);
  await docker(
    'run',
    '--platform',
    platform,
    '-d',
    '--name',
    name,
    '-p',
    `127.0.0.1:${port}:6170`,
    image,
  );
  await healthy(name);
  const origin = `http://127.0.0.1:${port}`;
  const response = await fetch(origin);
  const html = await response.text();
  const tag = tagFrom(html);
  expect([response.status, tag.folder, tag.version]).toEqual([200, '/data', APP_VERSION]);
  expect(
    await docker(
      'exec',
      name,
      'bun',
      '-e',
      `
    const fs = require('node:fs');
    console.log(JSON.stringify(['/app/main.js', '/app/web/index.html'].map(path => {
      let writable = true;
      try { fs.accessSync(path, fs.constants.W_OK); }
      catch (error) { if (error.code !== 'EACCES') throw error; writable = false; }
      return { path, uid: fs.statSync(path).uid, writable };
    })));
  `,
    ),
  ).toBe(
    `${JSON.stringify([
      { path: '/app/main.js', uid: 0, writable: false },
      { path: '/app/web/index.html', uid: 0, writable: false },
    ])}\n`,
  );
  const chart = chartFixture('volume-chart');
  const saved = await fetch(`${origin}/_studio/v1/charts/volume-chart`, {
    method: 'PUT',
    body: chart.body,
    headers: { 'x-openstudio-token': tag.token, origin, 'if-none-match': '*' },
  });
  const meta = await saved.json();
  const pretty = JSON.stringify(JSON.parse(chart.body), null, 2);
  expect([saved.status, meta]).toEqual([
    200,
    { ...deriveMeta('volume-chart', pretty, null, meta.updatedAt), revision: 1 },
  ]);
  const read = await fetch(`${origin}/_studio/v1/charts/volume-chart`, {
    headers: { 'x-openstudio-token': tag.token },
  });
  expect([read.status, read.headers.get('etag'), await read.json()]).toEqual([
    200,
    '"1"',
    { meta, body: pretty },
  ]);
}, 120_000);

test('a build without BUN_VERSION fails with an instruction naming the argument', async () => {
  const result = await harness.command(['docker', 'build', '--progress=plain', '.'], root);
  expect([
    result.status,
    /BUN_VERSION: BUN_VERSION-must-be-set-from-package.json-packageManager/.test(result.stderr),
  ]).toEqual([1, true]);
}, 60_000);
