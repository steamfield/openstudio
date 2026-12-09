/** Verifies command output, direct SQLite snapshots and running-server refusals. */

import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { createAuth } from '../../src/accounts/auth';
import { createSessions } from '../../src/accounts/sessions';
import { createBackups } from '../../src/backup';
import { runBackupCommand } from '../../src/backup-command';
import { readManifest } from '../../src/backup-format';
import { MIGRATIONS } from '../../src/db/migrations';
import { createFileStore } from '../../src/file-store/file-store';
import { takeFolderLock } from '../../src/file-store/folder-lock';
import { accountsDeps } from '../helpers/accounts';

const NOW = Date.parse('2026-12-08T14:03:22.123Z');
const STAMP = '2026-12-08T14-03-22Z';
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

/** Creates valid chart text whose title identifies its revision. */
function chart(title = 'Original') {
  const project = newProject(structuredClone(revenueSpec));
  project.spec.chrome = { ...project.spec.chrome, title };
  return JSON.stringify(project, null, 2);
}

/** Enumerates the full regular-file payload, relative to a folder.
 * @throws Filesystem errors when enumeration fails.
 */
async function files(folder: string, prefix = ''): Promise<string[]> {
  const result: string[] = [];
  for (const entry of await fs.readdir(join(folder, prefix), { withFileTypes: true })) {
    const path = join(prefix, entry.name);
    if (entry.isDirectory()) result.push(...(await files(folder, path)));
    else result.push(path);
  }
  return result.sort();
}

/** Opens a durable migrated database with real account services.
 * @throws SQLite, filesystem and auth errors when opening fails.
 */
async function diskAccounts(folder: string, existing = false) {
  const base = accountsDeps({ secure: false });
  await fs.mkdir(join(folder, '.openstudio'), { recursive: true });
  const path = join(folder, '.openstudio/server.db');
  if (!existing) base.db.prepare('VACUUM INTO ?').run(path);
  base.db.close();
  const db = new Database(path, { strict: true });
  db.run('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0;');
  cleanups.push(() => {
    db.close();
    return undefined;
  });
  const secret = 'backup-tests-secret-with-at-least-32-characters';
  const auth = createAuth({
    database: db,
    secret,
    origin: base.site.origin,
    secure: false,
    passwords: {
      hash: (value) => Bun.password.hash(value, { algorithm: 'argon2id' }),
      verify: (value, hash) => Bun.password.verify(value, hash),
    },
  });
  const sessions = createSessions({ auth, db, backoff: base.backoff, secret, now: Date.now });
  return { ...base, db, auth, sessions };
}

/** Captures output while retaining real database access and configurable network I/O. */
function io(network: typeof fetch = fetch) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    stdout: (line: string) => {
      stdout.push(line);
    },
    stderr: (line: string) => {
      stderr.push(line);
    },
    openDatabase: (path: string) =>
      existsSync(path) ? new Database(path, { strict: true }) : null,
    hostname: hostname(),
    pid: process.pid,
    isRunning: () => true,
    fetch: network,
    now: () => NOW,
    output: () => ({ stdout, stderr }),
  };
}

test.each([
  false,
  true,
])('offline backup and restore report exact output, database present=%s', async (accounts) => {
  const { folder, store } = await fixture();
  if (accounts) await diskAccounts(folder);
  await store.put({ meta: { id: 'one' }, body: chart() });
  const output = io();
  expect(await runBackupCommand(['backup', folder], {}, output)).toBe(0);
  const path = join(folder, 'backups', STAMP);
  expect(output.output()).toEqual({
    stdout: [
      `Backed up 1 chart to ${path}`,
      `Restore it with: openstudio restore ${path} <empty folder>`,
    ],
    stderr: [],
  });
  expect((await readManifest(path))?.schema).toBe(accounts ? MIGRATIONS.length : null);
  expect((await files(path)).filter((name) => name.includes('server.db'))).toEqual(
    accounts ? ['.openstudio/server.db'] : [],
  );
  const target = join(await temp(), 'restored');
  const restored = io();
  expect(await runBackupCommand(['restore', path, target], {}, restored)).toBe(0);
  expect(restored.output()).toEqual({
    stdout: [`Restored 1 chart to ${target}`, `Start it with: openstudio local ${target}`],
    stderr: [],
  });
  expect((await files(folder)).filter((name) => name === '.openstudio/lock')).toEqual([]);
});

test.each([
  { args: ['backup', 'a', 'b'], message: 'Use openstudio backup [folder].' },
  { args: ['restore', 'one'], message: 'Use openstudio restore <backup folder> <new folder>.' },
])('wrong arguments print one refusal: $args', async ({ args, message }) => {
  const output = io();
  expect(await runBackupCommand([...args], {}, output)).toBe(1);
  expect(output.output()).toEqual({ stdout: [], stderr: [message] });
});

test('backup defaults to the local HOME folder and respects an absolute backup destination', async () => {
  const home = await temp();
  await fs.mkdir(join(home, 'OpenStudio'));
  const directory = join(home, 'archive');
  const output = io();
  expect(
    await runBackupCommand(['backup'], { HOME: home, OPENSTUDIO_BACKUP_DIR: directory }, output),
  ).toBe(0);
  expect(output.output()).toEqual({
    stdout: [
      `Backed up 0 charts to ${directory}/${STAMP}`,
      `Restore it with: openstudio restore ${directory}/${STAMP} <empty folder>`,
    ],
    stderr: [],
  });
});

test('offline backup validates relative and charts destinations and releases its lock', async () => {
  const folder = await temp();
  for (const [directory, message] of [
    ['relative', 'Set OPENSTUDIO_BACKUP_DIR to an absolute path.'],
    [
      join(folder, 'charts/backups'),
      'Choose an OPENSTUDIO_BACKUP_DIR outside the charts and .openstudio folders.',
    ],
  ]) {
    const output = io();
    expect(
      await runBackupCommand(['backup', folder], { OPENSTUDIO_BACKUP_DIR: directory }, output),
    ).toBe(1);
    expect(output.output()).toEqual({ stdout: [], stderr: [message] });
    expect(await fs.readdir(join(folder, '.openstudio'))).toEqual([]);
  }
});

test.each([
  'missing',
  'malformed',
  'wrong-shape',
])('locked folder with %s backup credentials reports unsupported server', async (kind) => {
  const folder = await temp();
  const lock = await takeFolderLock(folder, {
    pid: process.pid + 1,
    hostname: hostname(),
    isRunning: () => true,
  });
  try {
    if (kind !== 'missing')
      await fs.writeFile(
        join(folder, '.openstudio/backup-key'),
        kind === 'malformed' ? '{' : '{"key":3}',
      );
    const output = io();
    expect(await runBackupCommand(['backup', folder], {}, output)).toBe(1);
    expect(output.output()).toEqual({
      stdout: [],
      stderr: [
        `The server using ${folder} doesn't take backups while it runs. Stop it, then run openstudio backup again.`,
      ],
    });
  } finally {
    await lock.release();
  }
});

test.each([
  'network',
  'envelope',
])('locked server %s failure prints its corrective sentence', async (kind) => {
  const folder = await temp();
  const lock = await takeFolderLock(folder, {
    pid: process.pid + 1,
    hostname: hostname(),
    isRunning: () => true,
  });
  const listener = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: () =>
      Response.json(
        {
          error: {
            code: 'backup_running',
            message: 'A backup is already running. Wait for it to finish.',
            requestId: 'test',
          },
        },
        { status: 409 },
      ),
  });
  const url = listener.url.origin;
  try {
    await fs.writeFile(
      join(folder, '.openstudio/backup-key'),
      JSON.stringify({ url, origin: url, key: 'private' }),
    );
    if (kind === 'network') await listener.stop(true);
    const output = io();
    expect(
      await runBackupCommand(['backup', folder], { OPENSTUDIO_BACKUP_DIR: 'relative' }, output),
    ).toBe(1);
    expect(output.output()).toEqual({
      stdout: [],
      stderr: [
        kind === 'network'
          ? `Could not reach the server using ${folder} at ${url}. Check that it is running, or stop it and run openstudio backup again.`
          : 'A backup is already running. Wait for it to finish.',
      ],
    });
  } finally {
    await listener.stop(true);
    await lock.release();
  }
});

test('backup refuses a missing chart folder without creating it', async () => {
  const parent = await temp();
  const folder = join(parent, 'typo');
  const output = io();
  expect(await runBackupCommand(['backup', folder], {}, output)).toBe(1);
  expect(output.output()).toEqual({
    stdout: [],
    stderr: [`The chart folder ${folder} does not exist. Choose an existing folder.`],
  });
  expect(await fs.readdir(parent)).toEqual([]);
});

test.each([
  'backup',
  'restore',
])('%s refuses flags with its own usage sentence', async (command) => {
  const output = io();
  const args =
    command === 'backup' ? ['backup', '--no-open'] : ['restore', 'snapshot', '--no-open'];
  expect(await runBackupCommand(args, { HOME: await temp() }, output)).toBe(1);
  expect(output.output()).toEqual({
    stdout: [],
    stderr: [
      command === 'backup'
        ? 'Use openstudio backup [folder].'
        : 'Use openstudio restore <backup folder> <new folder>.',
    ],
  });
});

test.each([
  'backup',
  'restore',
])('%s refuses a lock from another host without replacing it', async (command) => {
  const { backups } = await fixture();
  const snapshot = await backups.take();
  const folder = await temp();
  const lock = await takeFolderLock(folder, {
    pid: 101,
    hostname: 'container-host',
    isRunning: () => false,
  });
  const lockPath = join(folder, '.openstudio/lock');
  const previous = await fs.readFile(lockPath, 'utf8');
  try {
    const output = io();
    const args = command === 'backup' ? ['backup', folder] : ['restore', snapshot.path, folder];
    expect(await runBackupCommand(args, {}, output)).toBe(1);
    expect(output.output()).toEqual({
      stdout: [],
      stderr: [
        `The server using ${folder} runs on another host (container-host). Run this command where the server runs. For Docker, run: docker compose exec openstudio bun /app/main.js backup /data`,
      ],
    });
    expect(await fs.readFile(lockPath, 'utf8')).toBe(previous);
    expect(await files(folder)).toEqual(['.openstudio/lock']);
  } finally {
    await lock.release();
  }
});

test('server lock policy still reclaims another hostname when no command policy is requested', async () => {
  const folder = await temp();
  await fs.mkdir(join(folder, '.openstudio'));
  await fs.writeFile(
    join(folder, '.openstudio/lock'),
    JSON.stringify({ pid: 101, hostname: 'container-host' }),
  );
  const output = io();
  const lock = await takeFolderLock(folder, output);
  try {
    expect(JSON.parse(await fs.readFile(join(folder, '.openstudio/lock'), 'utf8'))).toEqual({
      pid: output.pid,
      hostname: output.hostname,
    });
  } finally {
    await lock.release();
  }
  expect(await fs.readdir(join(folder, '.openstudio'))).toEqual([]);
});

test('backup refuses a file as the chart folder without changing it', async () => {
  const folder = join(await temp(), 'file');
  await fs.writeFile(folder, 'keep');
  const output = io();
  expect(await runBackupCommand(['backup', folder], {}, output)).toBe(1);
  expect(output.output()).toEqual({
    stdout: [],
    stderr: [`Choose a chart folder. ${folder} is not a folder.`],
  });
  expect(await fs.readFile(folder, 'utf8')).toBe('keep');
});
