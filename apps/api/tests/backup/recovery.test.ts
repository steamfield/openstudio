/** Verifies interrupted snapshots and failed index writes recover through public backup operations. */
import { afterEach, expect, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { createBackups } from '../../src/backup';
import { runBackupCommand } from '../../src/backup-command';
import { createFileStore } from '../../src/file-store/file-store';
import { createLogger } from '../../src/logging';

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Creates an empty temporary data folder and fixed snapshot options.
 * @throws Filesystem errors when creating or removing the folder fails.
 */
async function fixture() {
  const folder = await fs.mkdtemp(join(tmpdir(), 'openstudio-backup-recovery-'));
  cleanups.push(() => fs.rm(folder, { recursive: true, force: true }));
  return {
    folder,
    directory: join(folder, 'backups'),
    db: null,
    store: null,
    now: () => 0,
    version: 'test',
  };
}

test('the next take removes and logs abandoned partial entries without removing other files', async () => {
  const options = await fixture();
  const partial = '.1970-01-01T00-00-00Z.partial';
  await fs.mkdir(join(options.directory, partial), { recursive: true });
  await fs.writeFile(join(options.directory, partial, 'interrupted'), 'unfinished');
  await fs.writeFile(join(options.directory, '.other.partial'), 'unfinished');
  await fs.writeFile(join(options.directory, 'keep.partial'), 'keep');
  await fs.writeFile(join(options.directory, '.keep'), 'keep');
  const records: Record<string, unknown>[] = [];
  const logger = createLogger('info', {
    write: (line) => {
      records.push(JSON.parse(line));
    },
  });
  const result = await createBackups({ ...options, logger }).take();
  expect(result).toEqual({
    format: 1,
    app: 'test',
    schema: null,
    createdAt: 0,
    charts: 0,
    deleted: 0,
    files: 0,
    bytes: 0,
    name: '1970-01-01T00-00-00Z',
    path: join(options.directory, '1970-01-01T00-00-00Z'),
  });
  expect((await fs.readdir(options.directory)).sort()).toEqual([
    '.keep',
    result.name,
    'keep.partial',
  ]);
  expect(
    records
      .filter((record) => record.msg === 'removed partial backup')
      .sort((a, b) => String(a.name).localeCompare(String(b.name))),
  ).toEqual(
    [partial, '.other.partial'].map((name) => ({
      time: expect.any(String),
      level: 'info',
      msg: 'removed partial backup',
      name,
    })),
  );
});

test('a hold repairs a failed index write and a subsequent take contains the complete current index', async () => {
  const options = await fixture();
  let fail = false;
  const cause = Object.assign(new Error('index unavailable'), { code: 'EACCES' });
  const store = await createFileStore(options.folder, {
    now: () => 0,
    fs: {
      ...fs,
      writeFile: async (path, data, settings) => {
        if (fail && String(path).includes('library.json-')) {
          fail = false;
          throw cause;
        }
        await fs.writeFile(path, data, settings);
      },
    },
  });
  cleanups.push(() => store.close());
  fail = true;
  const body = JSON.stringify(newProject(structuredClone(revenueSpec)), null, 2);
  await expect(store.put({ meta: { id: 'one' }, body })).rejects.toEqual(cause);
  const { thumbnail: _thumbnail, ...meta } = deriveMeta('one', body, null, 0);
  const expected = { ...meta, revision: 1 };
  const held = store.hold(async () => {
    const record = await store.get('one');
    expect(record).toEqual({ body, meta: expected });
    return fs.readFile(join(options.folder, '.openstudio/library.json'), 'utf8');
  });
  const listed = store.list();
  const index = await held;
  const metas = await listed;
  expect(metas).toEqual([expected]);
  const backup = await createBackups({ ...options, store }).take();
  expect(await fs.readFile(join(backup.path, '.openstudio/library.json'), 'utf8')).toBe(index);
  const restored = await createFileStore(backup.path, { now: () => 0 });
  try {
    expect(await restored.list()).toEqual(metas);
  } finally {
    await restored.close();
  }
});

test('a rejected hold propagates its unexpected failure and releases the backup slot', async () => {
  const options = await fixture();
  let fail = true;
  const backups = createBackups({
    ...options,
    store: {
      hold: async (work) => {
        if (fail) {
          fail = false;
          throw new TypeError('private hold detail');
        }
        return work();
      },
    },
  });
  await expect(backups.take()).rejects.toEqual(new TypeError('private hold detail'));
  expect((await backups.take()).name).toBe('1970-01-01T00-00-00Z');
});

test('a destination programming error propagates without a filesystem refusal', async () => {
  const options = await fixture();
  await expect(
    createBackups({
      ...options,
      fs: {
        ...fs,
        mkdir: async () => {
          throw new TypeError('private programming detail');
        },
      },
    }).take(),
  ).rejects.toEqual(new TypeError('private programming detail'));
});

test('the direct command prints a fixed failure sentence and class for unexpected errors', async () => {
  const { folder } = await fixture();
  const stdout: string[] = [];
  const stderr: string[] = [];
  const result = await runBackupCommand(
    ['backup', folder],
    {},
    {
      stdout: (line) => {
        stdout.push(line);
      },
      stderr: (line) => {
        stderr.push(line);
      },
      openDatabase: () => {
        throw new TypeError('private database detail');
      },
      hostname: 'test-host',
      pid: 123,
      isRunning: () => false,
      fetch,
      now: () => 0,
    },
  );
  expect({ result, stdout, stderr }).toEqual({
    result: 1,
    stdout: [],
    stderr: ['Backup or restore failed (TypeError).'],
  });
  expect(await fs.readdir(join(folder, '.openstudio'))).toEqual([]);
});
