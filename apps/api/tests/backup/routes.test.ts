/** Exercises backup authentication and authorization through the complete accounts app. */

import { afterEach, expect, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../../src/app';
import { type BackupFs, createBackups } from '../../src/backup';
import { createFileStore } from '../../src/file-store/file-store';
import { createLogger } from '../../src/logging';
import { Backup } from '../../src/schemas/system';
import { accountsDeps, addMember, setUp, signIn } from '../helpers/accounts';

const NOW = Date.parse('2026-12-08T14:03:22.123Z');
const cleanups: (() => Promise<unknown> | undefined)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Creates a temporary folder and registers its cleanup.
 * @throws Filesystem errors when creating the folder fails.
 */
async function temp() {
  const folder = await fs.mkdtemp(join(tmpdir(), 'openstudio-backup-'));
  cleanups.push(() => fs.rm(folder, { recursive: true, force: true }));
  return folder;
}

/** Creates a real chart store and a fixed-clock backup service.
 * @throws Filesystem and store errors when initialization fails.
 */
async function fixture() {
  const folder = await temp();
  const store = await createFileStore(folder, { now: () => NOW });
  cleanups.push(() => store.close());
  const directory = join(folder, 'backups');
  const backups = createBackups({
    folder,
    directory,
    store,
    db: null,
    now: () => NOW,
    version: 'test',
  });
  return { folder, directory, store, backups };
}

const databases: ReturnType<typeof accountsDeps>['db'][] = [];
afterEach(() => {
  for (const db of databases.splice(0)) db.close();
});

/** Builds the real route with accounts sessions and a disk snapshot destination.
 * @throws Setup, store and database errors when preparing the fixture fails.
 */
async function server(setup = true, backupFs: BackupFs = fs) {
  const context = await fixture();
  const deps = accountsDeps();
  databases.push(deps.db);
  deps.backupKey = 'a'.repeat(64);
  if (setup) await setUp(deps);
  const backups = createBackups({
    ...context,
    db: deps.db,
    now: () => NOW,
    version: 'test',
    fs: backupFs,
  });
  const records: Record<string, unknown>[] = [];
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    store: context.store,
    folder: context.folder,
    token: '',
    version: 'test',
    assets: { embedded: new Map() },
    logger: createLogger('error', {
      write: (line) => {
        records.push(JSON.parse(line));
      },
    }),
    operations: {
      backups,
      backupDirectory: context.directory,
      docker: false,
      system: { startedAt: NOW, rssBytes: () => 0, diskSpace: async () => null },
    },
  });
  const request = (path = '/_studio/v1/backups', init: RequestInit = {}) =>
    app.request(`${deps.site.origin}${path}`, {
      ...init,
      headers: {
        host: deps.site.host,
        origin: deps.site.origin,
        'x-request-id': 'backup-test',
        ...Object.fromEntries(new Headers(init.headers)),
      },
    });
  return { ...context, app, deps, request, records };
}

/** Checks the entire typed error envelope.
 * @throws Assertion errors when the status or envelope differs.
 */
async function refusal(response: Response, status: number, code: string, message: string) {
  expect([response.status, await response.json()]).toEqual([
    status,
    { error: { code, message, requestId: 'backup-test' } },
  ]);
}

test('admin with CSRF and a private backup key each receive a complete 201 Backup', async () => {
  const { request, deps, directory } = await server();
  const admin = await signIn(deps, 'ada@example.org');
  for (const headers of [
    new Headers({ cookie: admin.cookie, 'x-openstudio-token': admin.csrf }),
    new Headers({ authorization: `Bearer ${deps.backupKey}` }),
  ]) {
    const response = await request(undefined, { method: 'POST', headers });
    const body = Backup.parse(await response.json());
    expect([response.status, body]).toEqual([
      201,
      {
        format: 1,
        app: 'test',
        schema: expect.any(Number),
        createdAt: NOW,
        charts: 0,
        deleted: 0,
        files: 3,
        bytes: expect.any(Number),
        name: expect.stringMatching(/^2026-12-08T14-03-22Z(-2)?$/),
        path: `${directory}/${body.name}`,
      },
    ]);
  }
});

test('members get forbidden and an admin without CSRF gets csrf', async () => {
  const { request, deps } = await server();
  await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  const member = await signIn(deps, 'bea@example.org');
  await refusal(
    await request(undefined, {
      method: 'POST',
      headers: { cookie: member.cookie, 'x-openstudio-token': member.csrf },
    }),
    403,
    'forbidden',
    'Only admins can take backups.',
  );
  const admin = await signIn(deps, 'ada@example.org');
  await refusal(
    await request(undefined, { method: 'POST', headers: { cookie: admin.cookie } }),
    403,
    'csrf',
    'This page is out of date. Reload it and try again.',
  );
});

test('wrong, malformed and wrong-length bearers refuse even with an admin cookie', async () => {
  const { request, deps } = await server();
  const admin = await signIn(deps, 'ada@example.org');
  for (const bearer of ['b'.repeat(64), 'short', '', 'bad bearer']) {
    await refusal(
      await request(undefined, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${bearer}`,
          cookie: admin.cookie,
          'x-openstudio-token': admin.csrf,
        },
      }),
      401,
      'signed_out',
      'Signed out. Sign in again to save.',
    );
  }
});

test('backup key cannot authenticate other paths or methods and still requires Origin', async () => {
  const { request, deps, app } = await server();
  for (const [path, method] of [
    ['/_studio/v1/charts', 'GET'],
    ['/_studio/v1/charts/x', 'PUT'],
    ['/_studio/v1/backups', 'GET'],
  ]) {
    await refusal(
      await request(path, { method, headers: { authorization: `Bearer ${deps.backupKey}` } }),
      401,
      'signed_out',
      'Signed out. Sign in again to save.',
    );
  }
  const response = await app.request(`${deps.site.origin}/_studio/v1/backups`, {
    method: 'POST',
    headers: { host: deps.site.host, authorization: `Bearer ${deps.backupKey}` },
  });
  expect([response.status, await response.text()]).toEqual([403, '']);
});

test('parallel backup requests return one 201 and one complete 409 envelope', async () => {
  const { request, deps, directory } = await server();
  const responses = await Promise.all(
    [1, 2].map(() =>
      request(undefined, {
        method: 'POST',
        headers: { authorization: `Bearer ${deps.backupKey}` },
      }),
    ),
  );
  expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
  for (const response of responses) {
    if (response.status === 409)
      await refusal(
        response,
        409,
        'backup_running',
        'A backup is already running. Wait for it to finish.',
      );
    else {
      const body = Backup.parse(await response.json());
      expect([response.status, body]).toEqual([
        201,
        {
          format: 1,
          app: 'test',
          schema: expect.any(Number),
          createdAt: NOW,
          charts: 0,
          deleted: 0,
          files: 3,
          bytes: expect.any(Number),
          name: '2026-12-08T14-03-22Z',
          path: `${directory}/2026-12-08T14-03-22Z`,
        },
      ]);
    }
  }
});

test('setup check precedes the backup key, and no configured key means signed out', async () => {
  const { request, deps } = await server(false);
  await refusal(
    await request(undefined, {
      method: 'POST',
      headers: { authorization: `Bearer ${deps.backupKey}` },
    }),
    503,
    'setup_required',
    'This server needs setting up. Open it in a browser.',
  );
  const configured = await fixture();
  await setUp(deps);
  deps.backupKey = undefined;
  const app = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    store: configured.store,
    folder: configured.folder,
    token: '',
    version: 'test',
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
  });
  const response = await app.request(`${deps.site.origin}/_studio/v1/backups`, {
    method: 'POST',
    headers: {
      host: deps.site.host,
      origin: deps.site.origin,
      authorization: `Bearer ${'a'.repeat(64)}`,
      'x-request-id': 'backup-test',
    },
  });
  await refusal(response, 401, 'signed_out', 'Signed out. Sign in again to save.');
});

test.each([
  'ENOSPC',
  'EACCES',
])('route maps snapshot %s to its complete storage envelope', async (code) => {
  const { request, deps, directory, records } = await server(true, {
    ...fs,
    writeFile: async () => {
      throw Object.assign(new Error('private destination'), { code });
    },
  });
  const response = await request(undefined, {
    method: 'POST',
    headers: { authorization: `Bearer ${deps.backupKey}` },
  });
  if (code === 'ENOSPC')
    await refusal(
      response,
      507,
      'insufficient_storage',
      `There is not enough space for the backup in ${directory}. Free some space, or set OPENSTUDIO_BACKUP_DIR to another disk.`,
    );
  else
    await refusal(
      response,
      500,
      'backup_failed',
      `Cannot write the backup to ${directory}. Check that the folder exists and OpenStudio can write to it.`,
    );
  expect(records).toEqual(
    code === 'EACCES'
      ? [
          {
            time: expect.any(String),
            level: 'error',
            msg: 'unhandled error',
            requestId: 'backup-test',
            errorClass: 'BackupFailedError',
            causeClass: 'Error',
            causeCode: code,
            stack: expect.any(String),
          },
        ]
      : [],
  );
});

test('source read failures return the internal sentence and a diagnostic record', async () => {
  const { request, deps, directory, records, folder } = await server();
  const source = join(folder, '.openstudio/.gitignore');
  const mode = (await fs.lstat(source)).mode;
  await fs.chmod(source, 0);
  try {
    await refusal(
      await request(undefined, {
        method: 'POST',
        headers: { authorization: `Bearer ${deps.backupKey}` },
      }),
      500,
      'internal',
      'Internal server error.',
    );
    expect(records).toEqual([
      {
        time: expect.any(String),
        level: 'error',
        msg: 'unhandled error',
        requestId: 'backup-test',
        errorClass: 'Error',
      },
    ]);
    expect(await fs.readdir(directory)).toEqual([]);
  } finally {
    await fs.chmod(source, mode);
  }
});
