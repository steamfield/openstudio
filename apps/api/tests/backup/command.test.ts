/** Verifies command output, direct SQLite snapshots and running-server refusals. */

import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { runBackupCommand } from '../../src/backup-command';
import { readManifest } from '../../src/backup-format';
import { MIGRATIONS } from '../../src/db/migrations';
import { takeFolderLock } from '../../src/file-store/folder-lock';
import { until } from '../helpers/until';
import { upstream } from '../helpers/upstream';
import { wireUpstreams } from '../helpers/upstream.test-support';
import { chart, diskAccounts, files, fixture, NOW, temp } from './backup.test-support';

const STAMP = '2026-12-08T14-03-22Z';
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

test.each([false, true])(
  'offline backup and restore report exact output, database present=%s',
  async (accounts) => {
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
  },
);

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

test.each(['missing', 'malformed', 'wrong-shape'])(
  'locked folder with %s backup credentials reports unsupported server',
  async (kind) => {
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
  },
);

test.each(['network', 'envelope'])(
  'locked server %s failure prints its corrective sentence',
  async (kind) => {
    const folder = await temp();
    const lock = await takeFolderLock(folder, {
      pid: process.pid + 1,
      hostname: hostname(),
      isRunning: () => true,
    });
    const listener = upstream({
      method: 'POST',
      url: '/_studio/v1/backups',
      respond: () =>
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
    }).listen();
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
  },
);

// In the image the server is pid 1 and the command has another pid. Two containers that share a
// hostname can both be pid 1.
test.each([
  ['another pid', process.pid + 1],
  ['our own pid', process.pid],
])('backup asks the running server while it refreshes a lock with %s', async (_name, pid) => {
  const folder = await temp();
  const lock = await takeFolderLock(folder, {
    pid,
    hostname: hostname(),
    isRunning: () => true,
    heartbeatMs: 5,
  });
  const lockPath = join(folder, '.openstudio/lock');
  const owned = await fs.readFile(lockPath, 'utf8');
  const listener = upstream({
    method: 'POST',
    url: '/_studio/v1/backups',
    respond: () =>
      Response.json({
        format: 1,
        app: 'test',
        schema: null,
        createdAt: NOW,
        charts: 3,
        deleted: 0,
        files: 4,
        bytes: 5,
        name: STAMP,
        path: '/data/backups/live',
      }),
  }).listen();
  const url = listener.url.origin;
  try {
    await fs.writeFile(
      join(folder, '.openstudio/backup-key'),
      JSON.stringify({ url, origin: url, key: 'private' }),
    );
    const claimed = (await fs.lstat(lockPath)).mtimeMs;
    await until('the first refresh', async () => (await fs.lstat(lockPath)).mtimeMs !== claimed);
    const output = io();
    expect(await runBackupCommand(['backup', folder], {}, output)).toBe(0);
    expect(output.output()).toEqual({
      stdout: [
        'Backed up 3 charts to /data/backups/live',
        'Restore it with: openstudio restore /data/backups/live <empty folder>',
      ],
      stderr: [],
    });
    expect(await fs.readFile(lockPath, 'utf8')).toBe(owned);
    expect(await files(folder)).toEqual(['.openstudio/backup-key', '.openstudio/lock']);
  } finally {
    await listener.stop(true);
    await lock.release();
  }
});

test('backup runs offline when a lock with our own pid was left behind', async () => {
  const folder = await temp();
  await fs.mkdir(join(folder, '.openstudio'));
  await fs.writeFile(
    join(folder, '.openstudio/lock'),
    JSON.stringify({ pid: process.pid, hostname: hostname(), id: 'left-behind' }),
  );
  const output = io();
  expect(
    await runBackupCommand(['backup', folder], {}, { ...output, ...{ abandonedMs: 50 } }),
  ).toBe(0);
  const path = join(folder, 'backups', STAMP);
  expect(output.output()).toEqual({
    stdout: [
      `Backed up 0 charts to ${path}`,
      `Restore it with: openstudio restore ${path} <empty folder>`,
    ],
    stderr: [],
  });
  expect(await fs.readdir(join(folder, '.openstudio'))).toEqual([]);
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

test.each(['backup', 'restore'])(
  '%s refuses flags with its own usage sentence',
  async (command) => {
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
  },
);

test.each(['backup', 'restore'])(
  '%s refuses a lock from another host without replacing it',
  async (command) => {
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
  },
);

test('server lock policy still reclaims another hostname when no command policy is requested', async () => {
  const folder = await temp();
  await fs.mkdir(join(folder, '.openstudio'));
  await fs.writeFile(
    join(folder, '.openstudio/lock'),
    JSON.stringify({ pid: 101, hostname: 'container-host' }),
  );
  const output = io();
  const lock = await takeFolderLock(folder, { ...output, abandonedMs: 50 });
  try {
    expect(JSON.parse(await fs.readFile(join(folder, '.openstudio/lock'), 'utf8'))).toEqual({
      pid: output.pid,
      hostname: output.hostname,
      id: expect.any(String),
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

wireUpstreams();
