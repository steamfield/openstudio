/** Exercises snapshot metadata, destination validation and command dispatch through public interfaces. */
import { afterEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { accountFailure } from '../../src/accounts/http-errors';
import { BackupFailedError, BackupRunningError } from '../../src/backup';
import {
  BACKUP_FORMAT,
  BackupManifest,
  backupDirectory,
  backupKeyPath,
  COPIED_ROOTS,
  EXCLUDED_STATE,
  lastBackup,
  MANIFEST_FILE,
  readManifest,
  SNAPSHOT_NAME,
  snapshotName,
} from '../../src/backup-format';
import { envelope, errorTable } from '../../src/errors';
import { parseLocalArgs, UsageError } from '../../src/main';
import { Backup } from '../../src/schemas/system';

const folders: string[] = [];
afterEach(async () => {
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});
const manifest: BackupManifest = {
  format: 1,
  app: '0.1.0',
  schema: 1,
  createdAt: 1796738602000,
  charts: 2,
  deleted: 1,
  files: 7,
  bytes: 1024,
};

/** Creates a disposable real backup destination.
 * @throws Filesystem errors when creating the folder fails.
 */
async function temp(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-backup-format-'));
  folders.push(folder);
  return folder;
}

/** Writes a snapshot fixture with its serialized manifest.
 * @throws Filesystem errors when writing the fixture fails.
 */
async function snapshot(directory: string, name: string, value: unknown): Promise<string> {
  const path = join(directory, name);
  await mkdir(path, { recursive: true });
  await writeFile(join(path, MANIFEST_FILE), JSON.stringify(value));
  return path;
}

test('snapshot names use UTC seconds even across a local date boundary', () => {
  const previous = process.env.TZ;
  process.env.TZ = 'America/Chicago';
  try {
    expect(snapshotName(Date.parse('2026-12-08T01:03:22.999Z'))).toBe('2026-12-08T01-03-22Z');
    expect(snapshotName(Date.parse('2026-12-08T14:03:22Z'))).toBe('2026-12-08T14-03-22Z');
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test('snapshot layout and accepted completed names are fixed', () => {
  expect({
    format: BACKUP_FORMAT,
    manifest: MANIFEST_FILE,
    roots: COPIED_ROOTS,
    excluded: EXCLUDED_STATE,
  }).toEqual({
    format: 1,
    manifest: 'backup.json',
    roots: ['charts', 'themes', '.openstudio'],
    excluded: [
      'server.db',
      'server.db-wal',
      'server.db-shm',
      'token',
      'setup-code',
      'backup-key',
      'lock',
      'logs',
      'tmp',
    ],
  });
  expect(
    [
      '2026-12-08T14-03-22Z',
      '2026-12-08T14-03-22Z-2',
      '.2026-12-08T14-03-22Z.partial',
      'notes',
      '2026-12-08T14:03:22Z',
    ].map((name) => SNAPSHOT_NAME.test(name)),
  ).toEqual([true, true, false, false, false]);
  expect([
    backupDirectory('/data', undefined),
    backupDirectory('/data', ''),
    backupDirectory('/data', '/disk/backups'),
    backupKeyPath('/data'),
  ]).toEqual(['/data/backups', '/data/backups', '/disk/backups', '/data/.openstudio/backup-key']);
});

test('manifest and backup schemas preserve the full inventory including a null database schema', () => {
  expect(BackupManifest.parse(manifest)).toEqual(manifest);
  expect(BackupManifest.parse({ ...manifest, schema: null })).toEqual({
    ...manifest,
    schema: null,
  });
  const backup = {
    ...manifest,
    name: '2026-12-08T14-03-22Z-2',
    path: '/data/backups/2026-12-08T14-03-22Z-2',
  };
  expect(Backup.parse(backup)).toEqual(backup);
  expect(Backup.safeParse({ ...backup, name: '.partial' }).success).toBe(false);
});

test('manifest reads reject malformed JSON, extra keys, unknown format, missing fields and wrong types', async () => {
  const folder = await temp();
  const path = await snapshot(folder, 'valid', manifest);
  expect(await readManifest(path)).toEqual(manifest);
  const invalid = [
    null,
    {},
    { ...manifest, extra: true },
    { ...manifest, format: 2 },
    { ...manifest, charts: '2' },
    { ...manifest, schema: '1' },
    { ...manifest, app: null },
  ];
  for (const value of invalid) {
    await writeFile(join(path, MANIFEST_FILE), JSON.stringify(value));
    expect(await readManifest(path)).toBeNull();
  }
  await writeFile(join(path, MANIFEST_FILE), '{broken');
  expect(await readManifest(path)).toBeNull();
  expect(await readManifest(join(folder, 'missing'))).toBeNull();
  await writeFile(join(folder, 'file'), 'not a folder');
  expect(await readManifest(join(folder, 'file'))).toBeNull();
  await rm(join(path, MANIFEST_FILE));
  await mkdir(join(path, MANIFEST_FILE));
  expect(await readManifest(path)).toBeNull();
});

test('last backup ignores partial, invalid and unrelated entries and orders collision suffixes numerically', async () => {
  const folder = await temp();
  await snapshot(folder, '2026-12-07T14-03-22Z', manifest);
  await snapshot(folder, '2026-12-08T14-03-22Z-2', manifest);
  const name = '2026-12-08T14-03-22Z-10';
  const path = await snapshot(folder, name, { ...manifest, charts: 3 });
  await snapshot(folder, '2026-12-09T14-03-22Z', { ...manifest, extra: true });
  await snapshot(folder, '.2026-12-10T14-03-22Z.partial', manifest);
  await snapshot(folder, 'zz-not-a-snapshot', manifest);
  await writeFile(join(folder, '2026-12-11T14-03-22Z'), 'stray file');
  expect(await lastBackup(folder)).toEqual({ ...manifest, charts: 3, name, path });
  await rm(path, { recursive: true });
  expect(await lastBackup(folder)).toEqual({
    ...manifest,
    name: '2026-12-08T14-03-22Z-2',
    path: join(folder, '2026-12-08T14-03-22Z-2'),
  });
});

test('last backup returns null for a missing destination or one without a valid completed snapshot', async () => {
  const folder = await temp();
  expect(await lastBackup(join(folder, 'missing'))).toBeNull();
  expect(await lastBackup(folder)).toBeNull();
  await snapshot(folder, '.2026-12-10T14-03-22Z.partial', manifest);
  await snapshot(folder, '2026-12-09T14-03-22Z', { ...manifest, format: 2 });
  expect(await lastBackup(folder)).toBeNull();
});

test('backup refusals keep their status and corrective message without exposing the cause', () => {
  const cause = new Error('private failure');
  const failed = new BackupFailedError('/disk/backups', { cause });
  expect(failed.cause).toBe(cause);
  for (const [error, code, status, message] of [
    [
      new BackupRunningError(),
      'backup_running',
      409,
      'A backup is already running. Wait for it to finish.',
    ],
    [
      failed,
      'backup_failed',
      500,
      'Cannot write the backup to /disk/backups. Check that the folder exists and OpenStudio can write to it.',
    ],
  ] as const) {
    const failure = accountFailure(error);
    if (!failure) throw new Error('Expected a typed backup refusal');
    expect({ status: failure.status, body: envelope(failure, 'request-1') }).toEqual({
      status,
      body: { error: { code, message, requestId: 'request-1' } },
    });
  }
  expect([errorTable.backup_running, errorTable.backup_failed]).toEqual([
    { status: 409, message: 'A backup is already running. Wait for it to finish.' },
    { status: 500, message: 'The backup could not be written.' },
  ]);
  expect(accountFailure(cause)).toBeNull();
});

test('local configuration accepts an external backup directory and sibling path prefixes', () => {
  for (const directory of [
    '/disk/backups',
    '/data/backups',
    '/data/charts-old',
    '/data/.openstudio-old',
  ]) {
    expect(parseLocalArgs(['local', '/data'], { OPENSTUDIO_BACKUP_DIR: directory }).backupDir).toBe(
      directory,
    );
  }
  expect(parseLocalArgs(['local', '/data'], {}).backupDir).toBeUndefined();
  expect(
    parseLocalArgs(['local', '/data'], { OPENSTUDIO_BACKUP_DIR: '' }).backupDir,
  ).toBeUndefined();
});

test('local configuration refuses relative backup destinations and paths within charts or private state', () => {
  const refusals = [
    ['relative', 'Set OPENSTUDIO_BACKUP_DIR to an absolute path.'],
    ...[
      '/data/charts',
      '/data/charts/snapshots',
      '/data/.openstudio',
      '/data/.openstudio/snapshots',
      '/data/backups/../charts/nested',
    ].map((path) => [
      path,
      'Choose an OPENSTUDIO_BACKUP_DIR outside the charts and .openstudio folders.',
    ]),
  ];
  for (const [directory, message] of refusals) {
    expect(() => parseLocalArgs(['local', '/data'], { OPENSTUDIO_BACKUP_DIR: directory })).toThrow(
      new UsageError(message),
    );
  }
});

test.each([
  'backup',
  'restore',
])('the %s process command reaches the command stub', async (command) => {
  const child = Bun.spawn(
    [process.execPath, resolve(import.meta.dirname, '../../src/main.ts'), command],
    { stdout: 'pipe', stderr: 'pipe' },
  );
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  const record = JSON.parse(stderr);
  expect({ stdout, code, record }).toEqual({
    stdout: '',
    code: 1,
    record: {
      time: expect.any(String),
      level: 'error',
      errorClass: 'Error',
      stack: expect.stringContaining('runBackupCommand'),
      msg: 'local server failed',
    },
  });
});
