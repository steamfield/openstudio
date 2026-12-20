/** Proves accounts startup, upgrades and resource measurements across the real image boundary. */

import { Database } from 'bun:sqlite';
import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import type { ChartMeta } from '@openstudio/library/types';
import { PASSWORD } from '../helpers/accounts';
import { dockerHarness, root } from '../helpers/docker';
import { processHarness } from '../helpers/process';

const harness = processHarness();
const containers = dockerHarness(harness);
const image = `openstudio-accounts:${randomUUID()}`;
const previous = 'ghcr.io/steamfield/openstudio:0.1.0';
const token = 'a'.repeat(64);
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

/** Starts a bind-mounted container with either accounts or shared-token authentication.
 * @throws Docker, temporary-folder or port-allocation errors.
 */
async function run(options: { folder?: string; tag?: string; accounts?: boolean } = {}) {
  const uid = process.getuid?.();
  const gid = process.getgid?.();
  if (uid === undefined || gid === undefined)
    throw new Error('Docker bind-mount tests require a Unix uid and gid.');
  const folder = options.folder ?? (await harness.temp());
  const port = await harness.freePort();
  const origin = `http://127.0.0.1:${port}`;
  const name = `openstudio-accounts-${randomUUID()}`;
  containers.track(name);
  const env =
    options.accounts === false
      ? { OPENSTUDIO_TOKEN: token }
      : {
          OPENSTUDIO_ACCOUNTS: '1',
          OPENSTUDIO_SECRET: 'docker-accounts-test-secret-at-least-32-characters',
        };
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
    '-e',
    `OPENSTUDIO_PUBLIC_URL=${origin}`,
    ...Object.entries(env).flatMap(([key, value]) => ['-e', `${key}=${value}`]),
    options.tag ?? image,
  );
  const send = (path: string, init: RequestInit = {}) =>
    fetch(`${origin}${path}`, { redirect: 'manual', ...init });
  return { folder, origin, name, send };
}

/** Reads both Docker log streams without dropping stderr diagnostics.
 * @throws Docker command errors.
 */
async function logs(name: string) {
  const result = await harness.command(['docker', 'logs', name], root);
  expect(result.status).toBe(0);
  return result.stdout + result.stderr;
}

/** Posts a real browser form and returns the session cookie.
 * @throws Network errors or failed sign-in assertions.
 */
async function form(
  server: Awaited<ReturnType<typeof run>>,
  path: string,
  values: Record<string, string>,
) {
  const response = await server.send(path, {
    method: 'POST',
    body: new URLSearchParams(values),
    headers: { origin: server.origin },
  });
  expect([response.status, response.headers.get('location'), await response.text()]).toEqual([
    303,
    '/',
    '',
  ]);
  const cookie = response.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  expect(cookie).toMatch(/^openstudio_session=/);
  return cookie;
}

/** Completes first-run setup over the published port.
 * @throws Filesystem or HTTP errors and failed setup assertions.
 */
async function setup(server: Awaited<ReturnType<typeof run>>) {
  const code = (await readFile(join(server.folder, '.openstudio/setup-code'), 'utf8')).trim();
  return form(server, '/setup', {
    code,
    name: 'Ada',
    email: 'ada@example.org',
    password: PASSWORD,
    workspace: 'Metro Desk',
  });
}

/** Prints a platform measurement and adds the same line to the CI job summary.
 * @throws Filesystem errors when the configured summary cannot be appended.
 */
async function report(label: string, value: number) {
  const line = `${label} ${containers.platform} ${value}`;
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY)
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
}

/** Samples Linux cgroup memory once a second until consecutive readings differ by under two percent.
 * @throws Docker errors, invalid measurements or failure to settle within sixty seconds.
 */
async function idleMemory(name: string) {
  const deadline = Date.now() + 60_000;
  let last: number | undefined;
  while (Date.now() < deadline) {
    const sampledAt = Date.now();
    const output = await containers.docker(
      'stats',
      '--no-stream',
      '--format',
      '{{.MemUsage}}',
      name,
    );
    const match = /^([\d.]+)(KiB|MiB|GiB|B)\s*\//.exec(output.trim());
    if (!match) throw new Error(`Unrecognized Docker memory reading: ${output}`);
    const units: Record<string, number> = { B: 1 / 1048576, KiB: 1 / 1024, MiB: 1, GiB: 1024 };
    const current = Number(match[1]) * (units[match[2] ?? ''] ?? Number.NaN);
    if (!Number.isFinite(current) || current <= 0)
      throw new Error(`Invalid Docker memory reading: ${output}`);
    if (last !== undefined && Math.abs(current - last) / last < 0.02) return current;
    last = current;
    const remaining = Math.min(1000 - (Date.now() - sampledAt), deadline - Date.now());
    if (remaining > 0) await delay(remaining);
  }
  throw new Error('Idle memory did not settle within sixty seconds.');
}

test('first accounts run writes a private setup code and serves admin System facts', async () => {
  const server = await run();
  await containers.healthy(server.name);
  const path = join(server.folder, '.openstudio/setup-code');
  const code = (await readFile(path, 'utf8')).trim();
  const grouped = code.match(/.{1,8}/g)?.join('-');
  expect([
    code,
    (await stat(path)).mode & 0o777,
    (await logs(server.name)).split('\n').filter((line) => line.startsWith('Set up   ')),
  ]).toEqual([
    expect.stringMatching(/^[a-f0-9]{32}$/),
    0o600,
    [`Set up   ${server.origin}/setup with code ${grouped}`],
  ]);
  const cookie = await setup(server);
  const response = await server.send('/_studio/v1/admin/system', { headers: { cookie } });
  const body = await response.json();
  expect([response.status, body.version, body.storage.folder, body.storage.disk]).toEqual([
    200,
    APP_VERSION,
    '/data',
    { totalBytes: expect.any(Number), freeBytes: expect.any(Number) },
  ]);
  const signedIn = await form(server, '/sign-in', { email: 'ada@example.org', password: PASSWORD });
  const page = await server.send('/', { headers: { cookie: signedIn } });
  expect([page.status, (await page.text()).includes('<html')]).toEqual([200, true]);
  await report('idle memory', await idleMemory(server.name));
}, 180_000);

test('the 0.1.0 chart survives an accounts upgrade without revision or author changes', async () => {
  await containers.docker('pull', '--platform', containers.platform, previous);
  const old = await run({ tag: previous, accounts: false });
  await containers.healthy(old.name);
  const chart = chartFixture('upgrade-chart');
  const saved = await old.send('/_studio/v1/charts/upgrade-chart', {
    method: 'PUT',
    body: chart.body,
    headers: { 'x-openstudio-token': token, origin: old.origin, 'if-none-match': '*' },
  });
  const meta = await saved.json();
  const pretty = JSON.stringify(JSON.parse(chart.body), null, 2);
  // The old image renders a 128x80 preview and only recognizes its own Clarity snapshot.
  const {
    themeId: _themeId,
    search: _search,
    ...derived
  } = deriveMeta('upgrade-chart', pretty, null, meta.updatedAt);
  expect([saved.status, meta]).toEqual([
    200,
    {
      ...derived,
      revision: 1,
      thumbnail: expect.stringMatching(/^<svg[^>]* viewBox="0 0 128 80"/),
    },
  ]);
  const before = await old.send('/_studio/v1/charts', { headers: { 'x-openstudio-token': token } });
  expect(before.status).toBe(200);
  const inventory = await before.json();
  // Both charts gain search fields and a preview rendered from their own saved body.
  const search = {
    description: 'Annual revenue, 2019–2024 · $ billions',
    notes: 'Rounded example data; fiscal-year reporting periods differ.',
    source: 'Source: Company annual reports (SEC 10-K filings)',
    byline: '',
    columns: ['year', 'revenue', 'company'],
  };
  const charts = [];
  for (const row of inventory.charts as ChartMeta[]) {
    const body = await readFile(join(old.folder, 'charts', `${row.id}.studio.json`), 'utf8');
    const { thumbnail } = deriveMeta(row.id, body, null, row.updatedAt);
    expect(thumbnail).toMatch(/^<svg[^>]* viewBox="0 0 560 350"/);
    charts.push({ ...row, search, thumbnail });
  }
  const indexed = { ...inventory, charts };
  await containers.docker('stop', old.name);
  const upgraded = await run({ folder: old.folder });
  await containers.healthy(upgraded.name);
  const cookie = await setup(upgraded);
  const listed = await upgraded.send('/_studio/v1/charts', { headers: { cookie } });
  expect([listed.status, await listed.json()]).toEqual([200, indexed]);
  const read = await upgraded.send('/_studio/v1/charts/upgrade-chart', { headers: { cookie } });
  expect([read.status, read.headers.get('etag'), await read.json()]).toEqual([
    200,
    '"1"',
    { meta: { ...meta, search, thumbnail: derived.thumbnail }, body: pretty },
  ]);
  await containers.docker('restart', upgraded.name);
  await containers.healthy(upgraded.name);
  expect(
    (await logs(upgraded.name)).split('\n').filter((line) => line.startsWith('Members  ')),
  ).toEqual(['Members  1 (1 admins)']);
}, 180_000);

test('a database written by a newer build exits one with the corrective message', async () => {
  const folder = await harness.temp();
  await mkdir(join(folder, '.openstudio'));
  const db = new Database(join(folder, '.openstudio/server.db'));
  try {
    db.run('PRAGMA user_version = 99');
  } finally {
    db.close();
  }
  const server = await run({ folder });
  expect((await containers.docker('wait', server.name)).trim()).toBe('1');
  expect(await logs(server.name)).toBe(
    'This data folder was written by a newer OpenStudio. Update this install.\n',
  );
}, 60_000);

test('the image remains within the 320 MB budget', async () => {
  const bytes = Number(
    (await containers.docker('image', 'inspect', '--format', '{{.Size}}', image)).trim(),
  );
  await report('image size', bytes);
  expect(Number.isSafeInteger(bytes) && bytes > 0 && bytes <= 320_000_000).toBe(true);
});
