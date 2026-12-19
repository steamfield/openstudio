/** Verifies live backup and account restore across container exec and bind mounts. */
import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { readServerTag } from '@openstudio/library/location';
import { chart } from '../backup/backup.test-support';
import { PASSWORD } from '../helpers/accounts';
import { dockerHarness, root } from '../helpers/docker';
import { processHarness } from '../helpers/process';

const harness = processHarness();
const containers = dockerHarness(harness);
const image = `openstudio-backup-test:${randomUUID()}`;
const HOST = 'studio.example.org';
const ORIGIN = `https://${HOST}`;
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

/** Starts an accounts container over the given real bind mount.
 * @throws Docker and HTTP errors when startup fails.
 */
async function start(folder: string, uid: number, gid: number) {
  const name = `openstudio-backup-${randomUUID()}`;
  const port = await harness.freePort();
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
    '-e',
    'OPENSTUDIO_ACCOUNTS=1',
    '-e',
    `OPENSTUDIO_PUBLIC_URL=${ORIGIN}`,
    '-e',
    'OPENSTUDIO_TRUST_PROXY=1',
    '-e',
    'OPENSTUDIO_SECRET=docker-backup-secret-with-at-least-32-characters',
    image,
  );
  await containers.healthy(name);
  const request = (path: string, init: RequestInit = {}) =>
    fetch(`http://127.0.0.1:${port}${path}`, {
      ...init,
      redirect: 'manual',
      headers: { host: HOST, origin: ORIGIN, ...Object.fromEntries(new Headers(init.headers)) },
    });
  return { name, request };
}

/** Signs Ada in through the live form and reads the editor's CSRF token.
 * @throws HTTP, parsing and assertion errors when sign-in fails.
 */
async function signIn(request: (path: string, init?: RequestInit) => Promise<Response>) {
  const response = await request('/sign-in', {
    method: 'POST',
    body: new URLSearchParams({ email: 'ada@example.org', password: PASSWORD }),
  });
  expect([response.status, response.headers.get('location')]).toEqual([303, '/']);
  await response.text();
  const cookie = response.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  const editor = await request('/', { headers: { cookie } });
  const html = await editor.text();
  const content = /<meta name="openstudio-server" content="([^"]+)">/.exec(html)?.[1];
  const tag = readServerTag(content?.replaceAll('&quot;', '"').replaceAll('&amp;', '&') ?? null);
  if (!tag) throw new Error('No server tag after sign-in.');
  return { cookie, 'x-openstudio-token': tag.token };
}

test('container exec backs up as caller uid and a second mount restores Ada and chart revisions', async () => {
  const uid = process.getuid?.();
  const gid = process.getgid?.();
  if (uid === undefined || gid === undefined)
    throw new Error('Bind-mount tests require a Unix uid and gid.');
  const folder = await harness.temp();
  const running = await start(folder, uid, gid);
  const code = await readFile(join(folder, '.openstudio/setup-code'), 'utf8');
  const setup = await running.request('/setup', {
    method: 'POST',
    body: new URLSearchParams({
      code,
      name: 'Ada',
      email: 'ada@example.org',
      password: PASSWORD,
      workspace: 'Metro Desk',
    }),
  });
  expect([setup.status, setup.headers.get('location')]).toEqual([303, '/']);
  await setup.text();
  const headers = await signIn(running.request);
  const put = await running.request('/_studio/v1/charts/one', {
    method: 'PUT',
    headers: { ...headers, 'if-none-match': '*', 'content-type': 'text/plain' },
    body: chart(),
  });
  const meta = await put.json();
  expect([put.status, meta]).toEqual([
    200,
    {
      id: 'one',
      title: 'Original',
      updatedAt: expect.any(Number),
      createdAt: expect.any(Number),
      createdBy: { id: expect.any(String), name: 'Ada' },
      updatedBy: { id: expect.any(String), name: 'Ada' },
      revision: 1,
      bytes: expect.any(Number),
      thumbnail: expect.any(String),
      typeLabel: 'Line chart',
      themeId: 'clarity',
      status: 'ok',
      formatVersion: 2,
      search: {
        description: 'Annual revenue, 2019–2024 · $ billions',
        notes: 'Rounded example data; fiscal-year reporting periods differ.',
        source: 'Source: Company annual reports (SEC 10-K filings)',
        byline: '',
        columns: ['year', 'revenue', 'company'],
      },
    },
  ]);
  const json = { ...headers, 'content-type': 'application/json' };
  const created = await running.request('/_studio/v1/projects', {
    method: 'POST',
    headers: json,
    body: JSON.stringify({ name: 'Economy', note: 'Sunday edition' }),
  });
  expect(created.status).toBe(201);
  const project = await created.json();
  const moved = await running.request('/_studio/v1/charts/one/project', {
    method: 'PUT',
    headers: json,
    body: JSON.stringify({ projectId: project.id }),
  });
  expect(moved.status).toBe(204);
  const result = await containers.docker(
    'exec',
    running.name,
    'bun',
    '/app/main.js',
    'backup',
    '/data',
  );
  const names = await readdir(join(folder, 'backups'));
  expect(names).toEqual([expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/)]);
  const name = names[0];
  expect(result).toBe(
    `Backed up 1 chart to /data/backups/${name}\nRestore it with: openstudio restore /data/backups/${name} <empty folder>\n`,
  );
  expect((await stat(join(folder, 'backups', name))).uid).toBe(uid);
  const restored = await harness.temp();
  const restore = await harness.command(
    [
      'docker',
      'run',
      '--rm',
      '--platform',
      containers.platform,
      '--user',
      `${uid}:${gid}`,
      '-v',
      `${folder}:/data`,
      '-v',
      `${restored}:/restored`,
      image,
      'restore',
      `/data/backups/${name}`,
      '/restored',
    ],
    root,
  );
  expect(restore).toEqual({
    status: 0,
    stdout: 'Restored 1 chart to /restored\nStart it with: openstudio local /restored\n',
    stderr: '',
  });
  const restarted = await start(restored, uid, gid);
  const signedIn = await signIn(restarted.request);
  const listed = await restarted.request('/_studio/v1/charts', { headers: signedIn });
  const projects = await restarted.request('/_studio/v1/projects', { headers: signedIn });
  expect([projects.status, await projects.json()]).toEqual([200, { projects: [project] }]);
  expect([listed.status, await listed.json()]).toEqual([
    200,
    { charts: [{ ...meta, projectId: project.id }], misnamed: [] },
  ]);
}, 120_000);
