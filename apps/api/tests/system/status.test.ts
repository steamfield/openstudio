/** Checks complete System facts and refusals through the accounts HTTP boundary. */
import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MIGRATIONS } from '../../src/db/migrations';
import { readDiskSpace } from '../../src/system';
import { accountsDeps, addMember, setUp, signIn } from '../helpers/accounts';
import { systemFixture } from './fixture';

const accounts = accountsDeps();
let cookie: string;
let memberCookie: string;
let fixture: Awaited<ReturnType<typeof systemFixture>>;
beforeAll(async () => {
  await setUp(accounts);
  cookie = (await signIn(accounts, 'ada@example.org')).cookie;
  await addMember(accounts, { name: 'Lin', email: 'lin@example.org' });
  memberCookie = (await signIn(accounts, 'lin@example.org')).cookie;
});
afterAll(() => accounts.db.close());
afterEach(async () => {
  if (fixture) await fixture.cleanup();
});

/** Returns deterministic API headers, including the request id in refusal envelopes. */
function headers(session = cookie) {
  return { host: accounts.site.host, cookie: session, 'x-request-id': 'system-test' };
}

test('Ada reads the whole System status with no backups and the current schema', async () => {
  fixture = await systemFixture(accounts);
  const response = await fixture
    .app({ folderLabel: 'The charts' })
    .request('/_studio/v1/admin/system', { headers: headers() });
  expect([response.status, await response.json()]).toEqual([
    200,
    {
      version: 'system-test',
      url: { configured: accounts.site.origin, current: 'http://studio.example.org' },
      storage: {
        folder: 'The charts',
        usedBytes: 3,
        disk: { totalBytes: 1000, freeBytes: 500 },
        warning: null,
      },
      backups: {
        directory: fixture.backupDirectory,
        command: `openstudio backup ${fixture.folder}`,
        last: null,
      },
      database: {
        schema: MIGRATIONS.length,
        bytes:
          (accounts.db.query<{ page_count: number }, []>('PRAGMA page_count').get()?.page_count ??
            0) * 4096,
      },
      process: { startedAt: 1000, rssBytes: 52428800 },
    },
  ]);
});

test('a failed OS disk read reaches System as unknown space without a warning', async () => {
  fixture = await systemFixture(accounts);
  const disk = await readDiskSpace(join(fixture.folder, 'missing-disk-path'));
  const response = await fixture
    .app({ disk })
    .request('/_studio/v1/admin/system', { headers: headers() });
  expect([response.status, (await response.json()).storage]).toEqual([
    200,
    { folder: fixture.folder, usedBytes: 3, disk: null, warning: null },
  ]);
});

test.each([
  [{ totalBytes: 1000, freeBytes: 100 }, 'low'],
  [{ totalBytes: 1000, freeBytes: 101 }, null],
  [null, null],
] as const)('disk capacity %j gives warning %s', async (disk, warning) => {
  fixture = await systemFixture(accounts);
  const response = await fixture
    .app({ disk })
    .request('/_studio/v1/admin/system', { headers: headers() });
  const body = await response.json();
  expect([response.status, body.storage]).toEqual([
    200,
    { folder: fixture.folder, usedBytes: 3, disk, warning },
  ]);
});

test.each([
  ['member', 403, 'forbidden', 'Your role does not allow this.'],
  ['signed out', 401, 'signed_out', 'Signed out. Sign in again to save.'],
  ['before setup', 503, 'setup_required', 'This server needs setting up. Open it in a browser.'],
] as const)('%s cannot read System facts', async (kind, status, code, message) => {
  const deps = kind === 'before setup' ? accountsDeps() : accounts;
  try {
    fixture = await systemFixture(deps);
    const response = await fixture.app().request('/_studio/v1/admin/system', {
      headers: headers(kind === 'member' ? memberCookie : ''),
    });
    expect([response.status, await response.json()]).toEqual([
      status,
      { error: { code, message, requestId: 'system-test' } },
    ]);
  } finally {
    if (deps !== accounts) deps.db.close();
  }
});

test('System rejects unknown query keys', async () => {
  fixture = await systemFixture(accounts);
  const response = await fixture
    .app()
    .request('/_studio/v1/admin/system?x=1', { headers: headers() });
  expect([response.status, await response.json()]).toEqual([
    400,
    {
      error: {
        code: 'bad_request',
        message: 'Invalid request.',
        requestId: 'system-test',
        issues: [{ path: 'query', message: 'Unrecognized key: "x"' }],
      },
    },
  ]);
});

test.each([
  [true, 'https', 'https://studio.example.org'],
  [true, 'ftp', 'http://studio.example.org'],
  [false, 'https', 'http://studio.example.org'],
] as const)('current URL with trustProxy %s and forwarded %s', async (trustProxy, proto, current) => {
  fixture = await systemFixture({ ...accounts, site: { ...accounts.site, trustProxy } });
  const response = await fixture
    .app()
    .request('/_studio/v1/admin/system', { headers: { ...headers(), 'x-forwarded-proto': proto } });
  expect([response.status, (await response.json()).url]).toEqual([
    200,
    { configured: accounts.site.origin, current },
  ]);
});

test('loopback URL without a proxy uses the request scheme and Host', async () => {
  const deps = accountsDeps({ secure: false });
  try {
    await setUp(deps);
    const browser = await signIn(deps, 'ada@example.org');
    fixture = await systemFixture(deps);
    const response = await fixture.app().request('/_studio/v1/admin/system', {
      headers: { host: deps.site.host, cookie: browser.cookie },
    });
    expect([response.status, (await response.json()).url]).toEqual([
      200,
      { configured: 'http://127.0.0.1:6170', current: 'http://127.0.0.1:6170' },
    ]);
  } finally {
    deps.db.close();
  }
});

test('a missing Host is refused by the site guard', async () => {
  fixture = await systemFixture(accounts);
  const response = await fixture.app().request('/_studio/v1/admin/system', { headers: { cookie } });
  expect([response.status, await response.text()]).toEqual([
    421,
    `<!doctype html><html lang="en"><title>OpenStudio</title><p>This OpenStudio is set up for ${accounts.site.origin}, and the request asked for .</p></html>`,
  ]);
});

test('an empty backup directory reports no completed snapshot', async () => {
  fixture = await systemFixture(accounts);
  await mkdir(fixture.backupDirectory);
  const response = await fixture.app().request('/_studio/v1/admin/system', { headers: headers() });
  expect([response.status, (await response.json()).backups]).toEqual([
    200,
    {
      directory: fixture.backupDirectory,
      command: `openstudio backup ${fixture.folder}`,
      last: null,
    },
  ]);
});

test('System OpenAPI exposes the systemStatus operation', async () => {
  fixture = await systemFixture(accounts);
  const response = await fixture.app().request('/openapi.json', { headers: headers() });
  const doc = await response.json();
  expect([response.status, doc.paths['/_studio/v1/admin/system'].get.operationId]).toEqual([
    200,
    'systemStatus',
  ]);
});

test('the newest valid backup is reported while snapshots are excluded from used bytes', async () => {
  fixture = await systemFixture(accounts);
  const manifest = {
    format: 1,
    app: '0.1.0',
    schema: 1,
    createdAt: 2000,
    charts: 2,
    deleted: 1,
    files: 5,
    bytes: 999,
  };
  const newest = '2026-12-08T02-00-00Z';
  for (const name of [
    '2026-12-08T01-00-00Z',
    newest,
    '2026-12-08T03-00-00Z',
    '2026-12-08T04-00-00Z.partial',
  ]) {
    await mkdir(join(fixture.backupDirectory, name), { recursive: true });
    await writeFile(
      join(fixture.backupDirectory, name, 'backup.json'),
      name === '2026-12-08T03-00-00Z' ? '{bad' : JSON.stringify(manifest),
    );
  }
  await writeFile(join(fixture.backupDirectory, 'stray'), 'stray');
  const response = await fixture
    .app({ docker: true })
    .request('/_studio/v1/admin/system', { headers: headers() });
  const body = await response.json();
  expect([response.status, body.backups, body.storage.usedBytes]).toEqual([
    200,
    {
      directory: fixture.backupDirectory,
      command: 'docker compose exec openstudio bun /app/main.js backup /data',
      last: { ...manifest, name: newest, path: join(fixture.backupDirectory, newest) },
    },
    3,
  ]);
});

test('a folder removed before accounting returns a logged internal failure', async () => {
  fixture = await systemFixture(accounts);
  await rm(fixture.folder, { recursive: true });
  const response = await fixture.app().request('/_studio/v1/admin/system', { headers: headers() });
  expect([response.status, await response.json()]).toEqual([
    500,
    { error: { code: 'internal', message: 'Internal server error.', requestId: 'system-test' } },
  ]);
  expect(fixture.records.filter((record) => record.msg === 'unhandled error')).toEqual([
    {
      time: expect.any(String),
      level: 'error',
      msg: 'unhandled error',
      requestId: 'system-test',
      errorClass: 'Error',
      stack: expect.any(String),
    },
  ]);
});

test.each([
  'with spaces',
  "with'quote",
  'with;$HOME',
])('backup command shell-quotes a folder %s', async (suffix) => {
  fixture = await systemFixture(accounts, suffix);
  const response = await fixture.app().request('/_studio/v1/admin/system', { headers: headers() });
  const body = await response.json();
  const shell = Bun.spawn(['sh', '-c', `set -- ${body.backups.command}; printf '%s\\0' "$@"`], {
    stdout: 'pipe',
    stderr: 'pipe',
  });
  expect([
    response.status,
    await shell.exited,
    await new Response(shell.stdout).text(),
    await new Response(shell.stderr).text(),
  ]).toEqual([200, 0, ['openstudio', 'backup', fixture.folder, ''].join('\0'), '']);
});
