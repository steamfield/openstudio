/** Drives the backup schedule through its clock and timers, over real snapshots on disk. */
import { afterEach, beforeEach, expect, jest, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  type BackupFs,
  BackupRunningError,
  createBackups,
  restoreSnapshot,
} from '../../src/backup';
import { lastBackup, scheduledDirectory } from '../../src/backup-format';
import { startBackupSchedule } from '../../src/backup-schedule';
import { createLogger } from '../../src/logging';
import { until } from '../helpers/until';
import { chart, files, temp } from './backup.test-support';

const SECOND = 1_000;
const HOUR = 3_600_000;
const START = Date.parse('2026-12-08T14:00:00Z');
const SOON = 10 * SECOND;
const RUNNING_RETRY = 30 * SECOND;
const TIMER_LIMIT = 2_147_483_647;

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

/** A promise the test settles when it wants held work to go on. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

/** A data folder with one chart, its backup service, and a clock the test moves. */
async function server({ directory, fs }: { directory?: string; fs?: BackupFs } = {}) {
  const folder = await temp();
  await addChart(folder);
  const clock = { now: START };
  const destination = directory ?? join(folder, 'backups');
  const records: Record<string, unknown>[] = [];
  const logger = createLogger('warn', {
    write: (line) => {
      records.push(JSON.parse(line));
    },
  });
  const service = {
    folder,
    directory: destination,
    db: null,
    store: null,
    now: () => clock.now,
    version: 'test',
  };
  const backups = createBackups({ ...service, fs });
  /** Takes a real snapshot dated `at`, as an earlier run of the server would have. */
  const takeAt = async (at: number, options?: { scheduled: true }) => {
    const current = clock.now;
    clock.now = at;
    const { name } = await createBackups(service).take(options);
    clock.now = current;
    return name;
  };
  return {
    folder,
    directory: destination,
    scheduled: scheduledDirectory(destination),
    clock,
    records,
    logger,
    service,
    backups,
    takeAt,
  };
}

/** Gives the data folder the one chart its snapshots hold. */
async function addChart(folder: string) {
  await fs.mkdir(join(folder, 'charts'));
  await fs.writeFile(join(folder, 'charts/one.studio.json'), chart());
}

/** Starts a schedule and records each wait it asks for. */
function start(
  {
    backups,
    clock,
    logger,
  }: Pick<Awaited<ReturnType<typeof server>>, 'backups' | 'clock' | 'logger'>,
  { everyMs = 24 * HOUR, keep = 7 } = {},
) {
  const waits: number[] = [];
  const audit = { taken: 0 };
  const schedule = startBackupSchedule({
    backups,
    everyMs,
    keep,
    now: () => clock.now,
    taken: () => {
      audit.taken++;
    },
    setTimeout: (callback, delay) => {
      waits.push(delay);
      return setTimeout(callback, delay);
    },
    logger,
  });
  return {
    waits,
    audit,
    stop: () => schedule.stop(),
    advance: (ms: number) => {
      clock.now += ms;
      jest.advanceTimersByTime(ms);
    },
    /** Resolves once the schedule has asked for its nth wait, so the work before it is over. */
    waiting: (count: number) => until(`wait ${count}`, () => waits.length >= count),
  };
}

const names = async (directory: string) => (await fs.readdir(directory)).sort();

/** The full error line a schedule logs, with no message or path from the failure. */
const errorLine = (msg: string, errorClass: string, code: string) => ({
  time: expect.any(String),
  level: 'error',
  msg,
  errorClass,
  code,
  stack: expect.any(String),
});

test('a server without a scheduled snapshot takes one soon after start, then one per interval', async () => {
  const app = await server();
  const run = start(app);
  await run.waiting(1);
  run.advance(SOON - 1);
  expect(await fs.readdir(app.folder)).toEqual(['charts']);
  run.advance(1);
  await run.waiting(2);
  expect(await names(app.scheduled)).toEqual(['2026-12-08T14-00-10Z']);
  run.advance(24 * HOUR);
  await run.waiting(3);
  expect(await names(app.scheduled)).toEqual(['2026-12-08T14-00-10Z', '2026-12-09T14-00-10Z']);
  expect(await names(app.directory)).toEqual(['scheduled']);
  expect({ waits: run.waits, taken: run.audit.taken, records: app.records }).toEqual({
    waits: [SOON, 24 * HOUR, 24 * HOUR],
    taken: 2,
    records: [],
  });
});

test.each([
  ['younger than the interval waits for the remainder', 5 * HOUR, 19 * HOUR],
  ['older than the interval is overdue', 30 * HOUR, SOON],
  ['dated in the future counts as taken now', -90 * HOUR, 24 * HOUR],
])('after a restart, a newest scheduled snapshot %s', async (_case, age, wait) => {
  const app = await server();
  await app.takeAt(START - 40 * HOUR, { scheduled: true });
  await app.takeAt(START - age, { scheduled: true });
  // A newer manual snapshot doesn't put the schedule off.
  await app.takeAt(START - HOUR);
  const run = start(app);
  await run.waiting(1);
  expect(run.waits).toEqual([wait]);
});

test('the interval counts from when the last snapshot was started, not from when it finished', async () => {
  const held = gate();
  const app = await server({
    fs: {
      ...fs,
      rename: async (from, to) => {
        await held.opened;
        await fs.rename(from, to);
      },
    },
  });
  const run = start(app);
  await run.waiting(1);
  run.advance(SOON);
  await until('the snapshot to be staged', async () =>
    (await files(app.folder)).some((path) => path.endsWith('.partial/backup.json')),
  );
  run.advance(2 * HOUR);
  held.open();
  await run.waiting(2);
  expect(run.waits).toEqual([SOON, 22 * HOUR]);
});

test('a wait longer than a timer allows is split without an early backup', async () => {
  const app = await server();
  await app.takeAt(START, { scheduled: true });
  const run = start(app, { everyMs: 720 * HOUR });
  await run.waiting(1);
  run.advance(TIMER_LIMIT);
  await run.waiting(2);
  expect(run.waits).toEqual([TIMER_LIMIT, 720 * HOUR - TIMER_LIMIT]);
  run.advance(720 * HOUR - TIMER_LIMIT - 1);
  expect(run.audit.taken).toBe(0);
  run.advance(1);
  await run.waiting(3);
  expect(await names(app.scheduled)).toEqual(['2026-12-08T14-00-00Z', '2027-01-07T14-00-00Z']);
});

test('pruning keeps the newest snapshots by name and leaves everything else, once a new one completed', async () => {
  const held = gate();
  const app = await server({
    fs: {
      ...fs,
      rename: async (from, to) => {
        await held.opened;
        await fs.rename(from, to);
      },
    },
  });
  const manual = await app.takeAt(START - 200 * HOUR);
  const oldest = await app.takeAt(START - 99 * HOUR, { scheduled: true });
  const sameSecond = await app.takeAt(START - 99 * HOUR, { scheduled: true });
  const newest = await app.takeAt(START - 50 * HOUR, { scheduled: true });
  // Copying a backup folder around resets folder times, so they mustn't decide what goes.
  await fs.utimes(join(app.scheduled, newest), 1, 1);
  await fs.cp(join(app.scheduled, oldest), join(app.scheduled, 'my-copy'), { recursive: true });
  await fs.writeFile(join(app.scheduled, 'notes.txt'), 'keep');
  await fs.symlink(join(app.directory, manual), join(app.scheduled, '2020-01-01T00-00-00Z'));
  await fs.mkdir(join(app.scheduled, '2020-01-02T00-00-00Z'));
  await fs.cp(join(app.scheduled, oldest), join(app.scheduled, '2027-01-03T00-00-00Z'), {
    recursive: true,
  });
  await fs.chmod(join(app.scheduled, '2027-01-03T00-00-00Z/backup.json'), 0);
  const others = [
    '2020-01-01T00-00-00Z',
    '2020-01-02T00-00-00Z',
    '2027-01-03T00-00-00Z',
    'my-copy',
    'notes.txt',
  ];
  const run = start(app, { keep: 2 });
  await run.waiting(1);
  expect(run.waits).toEqual([SOON]);
  run.advance(SOON);
  const staged = '.2026-12-08T14-00-10Z.partial';
  await until('the snapshot to be staged', async () =>
    (await files(app.scheduled)).includes(join(staged, 'backup.json')),
  );
  expect(await names(app.scheduled)).toEqual(
    [staged, oldest, sameSecond, newest, ...others].sort(),
  );
  held.open();
  await run.waiting(2);
  expect(await names(app.scheduled)).toEqual([newest, '2026-12-08T14-00-10Z', ...others].sort());
  expect(await names(app.directory)).toEqual([manual, 'scheduled']);
  expect(await names(join(app.directory, manual))).toEqual(['backup.json', 'charts']);
  expect(app.records).toEqual([]);
});

test('snapshots a wrong clock dated in the future never push out the one just taken', async () => {
  const app = await server();
  await app.takeAt(START + 900 * HOUR, { scheduled: true });
  const latest = await app.takeAt(START + 901 * HOUR, { scheduled: true });
  const run = start(app, { keep: 2 });
  await run.waiting(1);
  run.advance(24 * HOUR);
  await run.waiting(2);
  expect(await names(app.scheduled)).toEqual(['2026-12-09T14-00-00Z', latest]);
});

test('an old snapshot that cannot be deleted is logged once, and the next run finishes the job', async () => {
  const app = await server();
  const stuck = await app.takeAt(START - 99 * HOUR, { scheduled: true });
  await app.takeAt(START - 98 * HOUR, { scheduled: true });
  await fs.chmod(join(app.scheduled, stuck, 'charts'), 0o500);
  const run = start(app, { keep: 1 });
  await run.waiting(1);
  run.advance(SOON);
  await run.waiting(2);
  expect(await names(app.scheduled)).toEqual([`.${stuck}.pruned`, '2026-12-08T14-00-10Z']);
  expect({ waits: run.waits, taken: run.audit.taken, records: app.records }).toEqual({
    waits: [SOON, 24 * HOUR],
    taken: 1,
    records: [
      errorLine('old scheduled backups could not be deleted', 'AggregateError', expect.any(String)),
    ],
  });
  await fs.chmod(join(app.scheduled, `.${stuck}.pruned`, 'charts'), 0o700);
  run.advance(24 * HOUR);
  await run.waiting(3);
  expect(await names(app.scheduled)).toEqual(['2026-12-09T14-00-10Z']);
  expect(app.records).toHaveLength(1);
});

test('a backup onto a full disk logs one error, deletes nothing and is tried at the next interval', async () => {
  const disk = { full: true };
  const app = await server({
    fs: {
      ...fs,
      writeFile: async (...args) => {
        if (disk.full) throw Object.assign(new Error('ada@example.org'), { code: 'ENOSPC' });
        await fs.writeFile(...args);
      },
    },
  });
  const earlier = [
    await app.takeAt(START - 99 * HOUR, { scheduled: true }),
    await app.takeAt(START - 50 * HOUR, { scheduled: true }),
  ];
  const run = start(app, { keep: 1 });
  await run.waiting(1);
  run.advance(SOON);
  await run.waiting(2);
  expect(await names(app.scheduled)).toEqual(earlier);
  expect({ waits: run.waits, taken: run.audit.taken, records: app.records }).toEqual({
    waits: [SOON, 24 * HOUR],
    taken: 0,
    records: [errorLine('scheduled backup failed', 'StoreFullError', 'ENOSPC')],
  });
  const logged = JSON.stringify(app.records);
  expect([logged.includes('ada@example.org'), logged.includes(app.folder)]).toEqual([false, false]);
  disk.full = false;
  run.advance(24 * HOUR);
  await run.waiting(3);
  expect(await names(app.scheduled)).toEqual(['2026-12-09T14-00-10Z']);
  expect({ taken: run.audit.taken, errors: app.records.length }).toEqual({ taken: 1, errors: 1 });
});

test('a backup folder that cannot be written logs one error and waits an interval', async () => {
  const app = await server();
  await fs.mkdir(app.directory, { mode: 0o500 });
  const run = start(app);
  await run.waiting(1);
  run.advance(SOON);
  await run.waiting(2);
  expect({ waits: run.waits, records: app.records }).toEqual({
    waits: [SOON, 24 * HOUR],
    records: [errorLine('scheduled backup failed', 'BackupFailedError', 'EACCES')],
  });
});

test('a scheduled folder that cannot be listed at start logs one error and waits an interval', async () => {
  const app = await server();
  await fs.mkdir(app.scheduled, { recursive: true });
  await fs.chmod(app.scheduled, 0);
  const run = start(app);
  await run.waiting(1);
  expect({ waits: run.waits, records: app.records }).toEqual({
    waits: [24 * HOUR],
    // Bun gives a refused listing no stack frames.
    records: [
      { ...errorLine('scheduled backups could not be read', 'Error', 'EACCES'), stack: undefined },
    ],
  });
});

test('a scheduled backup that meets a manual one is retried shortly without an error', async () => {
  const held = gate();
  const app = await server();
  const backups = createBackups({
    ...app.service,
    store: { hold: (work) => held.opened.then(work) },
  });
  const run = start({ ...app, backups });
  await run.waiting(1);
  const manual = backups.take();
  run.advance(SOON);
  await run.waiting(2);
  held.open();
  const { name } = await manual;
  run.advance(RUNNING_RETRY);
  await run.waiting(3);
  expect(await names(app.directory)).toEqual([name, 'scheduled']);
  expect(await names(app.scheduled)).toEqual(['2026-12-08T14-00-40Z']);
  expect({ waits: run.waits, records: app.records }).toEqual({
    waits: [SOON, RUNNING_RETRY, 24 * HOUR],
    records: [],
  });
});

test('a manual backup is refused while a scheduled one runs', async () => {
  const { backups } = await server();
  const scheduled = backups.take({ scheduled: true });
  await expect(backups.take()).rejects.toEqual(new BackupRunningError());
  await scheduled;
});

test('stopping cancels the pending backup', async () => {
  const app = await server();
  const run = start(app);
  await run.waiting(1);
  expect(jest.getTimerCount()).toBe(1);
  run.stop();
  expect(jest.getTimerCount()).toBe(0);
});

test('stopping before the first wait is known schedules nothing', async () => {
  const app = await server();
  const looked = gate();
  const backups = {
    ...app.backups,
    // Read once, when the schedule starts looking for earlier snapshots.
    get directory() {
      looked.open();
      return app.directory;
    },
  };
  const run = start({ ...app, backups });
  await looked.opened;
  run.stop();
  // The same lookup again, so the schedule's own has had time to finish.
  for (let lookup = 0; lookup < 5; lookup++) await lastBackup(app.directory);
  expect(run.waits).toEqual([]);
});

test('a backup that finishes after stop is kept and nothing follows it', async () => {
  const held = gate();
  const app = await server();
  const earlier = await app.takeAt(START - 50 * HOUR, { scheduled: true });
  const backups = createBackups({
    ...app.service,
    store: { hold: (work) => held.opened.then(work) },
  });
  const run = start({ ...app, backups }, { keep: 1 });
  await run.waiting(1);
  run.advance(SOON);
  run.stop();
  held.open();
  await until('the snapshot to be recorded', () => run.audit.taken === 1);
  for (let lookup = 0; lookup < 5; lookup++) await lastBackup(app.directory);
  expect(await names(app.scheduled)).toEqual([earlier, '2026-12-08T14-00-10Z']);
  expect({ waits: run.waits, timers: jest.getTimerCount() }).toEqual({ waits: [SOON], timers: 0 });
});

test('a server stopped during a backup leaves no snapshot, and the next start clears both folders', async () => {
  const staged = gate();
  const app = await server({
    fs: {
      ...fs,
      // The process ends here, with every file and the manifest written but not published.
      rename: () => {
        staged.open();
        return new Promise(() => {});
      },
    },
  });
  const first = start(app);
  await first.waiting(1);
  first.advance(SOON);
  await staged.opened;
  first.stop();
  expect(await names(app.scheduled)).toEqual(['.2026-12-08T14-00-10Z.partial']);
  expect(await lastBackup(app.directory)).toBeNull();

  await fs.mkdir(join(app.directory, '.2026-12-02T00-00-00Z.partial'));
  const second = start({ ...app, backups: createBackups(app.service) });
  await second.waiting(1);
  second.advance(SOON);
  await second.waiting(2);
  expect(second.waits).toEqual([SOON, 24 * HOUR]);
  expect(await names(app.directory)).toEqual(['scheduled']);
  expect(await names(app.scheduled)).toEqual(['2026-12-08T14-00-20Z']);
});

test('a manual backup clears a scheduled leftover and works beside a file named scheduled', async () => {
  const app = await server();
  await fs.mkdir(join(app.scheduled, '.2026-12-01T00-00-00Z.partial'), { recursive: true });
  const first = await app.backups.take();
  expect(await names(app.scheduled)).toEqual([]);
  await fs.rmdir(app.scheduled);
  await fs.writeFile(app.scheduled, 'stray');
  const second = await app.backups.take();
  expect(await names(app.directory)).toEqual([first.name, second.name, 'scheduled']);
});

test.each(['directly', 'through a link'])(
  'neither kind copies a backup folder inside the data folder, reached %s',
  async (route) => {
    const outside = await temp();
    const link = join(outside, 'data');
    const app = await server();
    await fs.symlink(app.folder, link);
    await fs.mkdir(join(app.folder, 'themes'));
    await fs.writeFile(join(app.folder, 'themes/t.theme.json'), '{}');
    const backups = createBackups({
      ...app.service,
      directory: join(route === 'directly' ? app.folder : link, 'themes/backups'),
    });
    const payload = ['backup.json', 'charts/one.studio.json', 'themes/t.theme.json'];
    for (const options of [undefined, { scheduled: true }, undefined, { scheduled: true }] as const)
      expect(await files((await backups.take(options)).path)).toEqual(payload);
  },
);

test('the last backup is the newest of the manual and scheduled ones', async () => {
  const app = await server();
  const seen: (string | undefined)[] = [];
  const look = async () => {
    const last = await lastBackup(app.directory);
    seen.push(last?.path);
  };
  await look();
  const scheduled = await app.takeAt(START, { scheduled: true });
  await look();
  const manual = await app.takeAt(START + HOUR);
  await look();
  const later = await app.takeAt(START + 2 * HOUR, { scheduled: true });
  await look();
  await fs.chmod(join(app.scheduled, later, 'backup.json'), 0);
  await look();
  expect(seen).toEqual([
    undefined,
    join(app.scheduled, scheduled),
    join(app.directory, manual),
    join(app.scheduled, later),
    join(app.directory, manual),
  ]);
});

test('a scheduled snapshot restores like any other', async () => {
  const app = await server();
  const { path, ...taken } = await app.backups.take({ scheduled: true });
  const target = join(await temp(), 'restored');
  const { name, ...manifest } = taken;
  expect([basename(path), await restoreSnapshot(path, target, { knownSchema: 1 })]).toEqual([
    name,
    manifest,
  ]);
  expect(await files(target)).toEqual(['charts/one.studio.json']);
  expect(await fs.readFile(join(target, 'charts/one.studio.json'), 'utf8')).toBe(chart());
});
