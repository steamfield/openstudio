/** Exercises the CLI's live key, HTTP backup and shutdown across the process boundary. */

import { afterEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join, resolve } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { readManifest } from '../../src/backup-format';
import { takeFolderLock } from '../../src/file-store/folder-lock';
import { PASSWORD } from '../helpers/accounts';
import { printedErrors, processHarness } from '../helpers/process';
import { until } from '../helpers/until';
import { upstream } from '../helpers/upstream';
import { wireUpstreams } from '../helpers/upstream.test-support';

const harness = processHarness();
afterEach(harness.cleanup);
const API = resolve(import.meta.dirname, '../..');

/** Creates a minimal editor and isolated process settings.
 * @throws Filesystem errors when creating the fixture fails.
 */
async function fixture(accounts: boolean) {
  const folder = await realpath(await harness.temp());
  const assets = join(await harness.temp(), 'assets');
  await mkdir(assets);
  await writeFile(join(assets, 'index.html'), '<html><head></head><body>Editor</body></html>');
  const env = {
    ...process.env,
    OPENSTUDIO_ACCOUNTS: accounts ? '1' : '0',
    OPENSTUDIO_SECRET: 'backup-process-secret-with-at-least-32-characters',
    OPENSTUDIO_TOKEN: '',
    OPENSTUDIO_PUBLIC_URL: '',
    OPENSTUDIO_TRUST_PROXY: '0',
    OPENSTUDIO_DOCKER: '0',
    OPENSTUDIO_ASSETS: assets,
    OPENSTUDIO_BACKUP_DIR: join(folder, 'snapshots'),
  };
  return { folder, assets, env };
}

test.each(['', 'private-router-key-for-backup-process-tests'])(
  'running accounts CLI backs up through HTTP and removes its private key with origin guard %s',
  async (secret) => {
    const { folder, env } = await fixture(true);
    const routed: Record<string, string> = secret ? { 'x-openstudio-origin': secret } : {};
    await mkdir(join(folder, 'charts'));
    await writeFile(join(folder, 'charts/budget.studio.json'), chartFixture('budget').body);
    const server = await harness.startLocal(
      (port) => [
        process.execPath,
        'src/main.ts',
        'local',
        folder,
        '--port',
        String(port),
        '--public-url',
        `http://127.0.0.1:${port}`,
        '--no-open',
        '--log-level',
        'debug',
      ],
      API,
      { ...env, OPENSTUDIO_ORIGIN_SECRET: secret },
    );
    const origin = `http://127.0.0.1:${server.port}`;
    const keyPath = join(folder, '.openstudio/backup-key');
    const key = JSON.parse(await readFile(keyPath, 'utf8'));
    expect({ mode: (await stat(keyPath)).mode & 0o777, credentials: key }).toEqual({
      mode: 0o600,
      credentials: { url: origin, origin, key: expect.stringMatching(/^[a-f0-9]{64}$/) },
    });
    const code = await readFile(join(folder, '.openstudio/setup-code'), 'utf8');
    const setup = await fetch(`${origin}/setup`, {
      method: 'POST',
      redirect: 'manual',
      headers: { origin, ...routed },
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
    const health = await fetch(`${origin}/_studio/v1/health`, {
      headers: { 'x-request-id': key.key },
    });
    expect([health.status, await health.json()]).toEqual([200, { version: APP_VERSION }]);
    if (secret) {
      const headers = { origin, authorization: `Bearer ${key.key}` };
      const denied = await Promise.all([
        fetch(`${origin}/sign-in`, { headers }),
        fetch(`${origin}/_studio/v1/backups`, {
          headers: { origin, authorization: 'Bearer wrong' },
          method: 'POST',
        }),
        fetch(`${origin}/_studio/v1/backups`, { headers }),
      ]);
      expect(denied.map((r) => r.status)).toEqual([403, 403, 403]);
    }
    const backedUp = await harness.command(
      [process.execPath, 'src/main.ts', 'backup', folder],
      API,
      {
        ...env,
        OPENSTUDIO_BACKUP_DIR: 'relative',
      },
    );
    const names = await readdir(env.OPENSTUDIO_BACKUP_DIR);
    expect(names).toEqual([expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/)]);
    const path = join(env.OPENSTUDIO_BACKUP_DIR, names[0]);
    expect(backedUp).toEqual({
      status: 0,
      stdout: `Backed up 1 chart to ${path}\nRestore it with: openstudio restore ${path} <empty folder>\n`,
      stderr: '',
    });
    expect((await readManifest(path))?.charts).toBe(1);
    server.child.kill('SIGTERM');
    expect(await server.exited).toBe(0);
    expect({
      key: existsSync(keyPath),
      lock: existsSync(join(folder, '.openstudio/lock')),
    }).toEqual({
      key: false,
      lock: false,
    });
    const log = await readFile(join(folder, '.openstudio/logs/server.log'), 'utf8');
    expect(log.includes(key.key)).toBe(false);
    const records: { [key: string]: unknown; msg: string; requestId?: string }[] = log
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    expect(records.filter((record) => record.msg === 'backup taken')).toEqual([
      {
        time: expect.any(String),
        level: 'info',
        msg: 'backup taken',
        name: names[0],
        charts: 1,
        bytes: expect.any(Number),
      },
    ]);
    expect(records.filter((record) => record.requestId === '[redacted]')).toEqual([
      {
        time: expect.any(String),
        level: 'debug',
        msg: 'request',
        requestId: '[redacted]',
        method: 'GET',
        route: '/_studio/v1/health',
        status: 200,
        durationMs: expect.any(Number),
      },
    ]);
  },
);

test('running local mode has no backup key and backup prints the unsupported-server refusal', async () => {
  const { folder, env } = await fixture(false);
  await mkdir(join(folder, '.openstudio'));
  await writeFile(
    join(folder, '.openstudio/backup-key'),
    '{"url":"http://127.0.0.1:1","origin":"http://127.0.0.1:1","key":"stale"}',
  );
  const server = await harness.startLocal(
    (port) => [
      process.execPath,
      'src/main.ts',
      'local',
      folder,
      '--port',
      String(port),
      '--no-open',
    ],
    API,
    env,
  );
  expect(existsSync(join(folder, '.openstudio/backup-key'))).toBe(false);
  expect(
    await harness.command([process.execPath, 'src/main.ts', 'backup', folder], API, env),
  ).toEqual({
    status: 1,
    stdout: '',
    stderr: `The server using ${folder} doesn't take backups while it runs. Stop it, then run openstudio backup again.\n`,
  });
  await writeFile(join(folder, '.openstudio/backup-key'), 'stale after startup');
  server.child.kill('SIGTERM');
  expect(await server.exited).toBe(0);
  expect(existsSync(join(folder, '.openstudio/backup-key'))).toBe(false);
});

test('accounts startup failure removes stale backup credentials before releasing the lock', async () => {
  const { folder, assets, env } = await fixture(true);
  await mkdir(join(folder, '.openstudio'));
  await writeFile(join(folder, '.openstudio/backup-key'), 'stale');
  const missing = join(assets, 'missing');
  expect(
    await harness.command(
      [
        process.execPath,
        'src/main.ts',
        'local',
        folder,
        '--public-url',
        'http://127.0.0.1:6170',
        '--no-open',
      ],
      API,
      { ...env, OPENSTUDIO_ASSETS: missing },
    ),
  ).toEqual({
    status: 1,
    stdout: '',
    stderr: `Editor files not found at ${missing}. Run bun run build or set OPENSTUDIO_ASSETS.\n`,
  });
  expect({
    key: existsSync(join(folder, '.openstudio/backup-key')),
    lock: existsSync(join(folder, '.openstudio/lock')),
  }).toEqual({ key: false, lock: false });
});

test('an HTML backup response exits with the fixed sentence and error class', async () => {
  const { folder, env } = await fixture(false);
  const lock = await takeFolderLock(folder, {
    pid: process.pid,
    hostname: hostname(),
    isRunning: () => true,
  });
  const listener = upstream({
    method: 'POST',
    url: '/_studio/v1/backups',
    respond: () => new Response('<html>private upstream error</html>'),
  }).listen();
  try {
    await writeFile(
      join(folder, '.openstudio/backup-key'),
      JSON.stringify({ url: listener.url.origin, origin: listener.url.origin, key: 'private' }),
    );
    const result = await harness.command(
      [process.execPath, 'src/main.ts', 'backup', folder],
      API,
      env,
    );
    expect(result).toEqual({
      status: 1,
      stdout: '',
      stderr: 'Backup or restore failed (SyntaxError).\n',
    });
  } finally {
    await listener.stop(true);
    await lock.release();
  }
});

test('forced shutdown removes backup credentials after the five second drain deadline', async () => {
  const { folder, env } = await fixture(false);
  const entered = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const heldUpstream = upstream({
    method: 'GET',
    url: '/held',
    async respond() {
      entered.resolve();
      await finish.promise;
      return new Response('finished');
    },
  }).listen();
  const abort = new AbortController();
  let request: Promise<unknown> | undefined;
  try {
    const server = await harness.startLocal(
      (port) => [
        process.execPath,
        'src/main.ts',
        'local',
        folder,
        '--port',
        String(port),
        '--no-open',
        '--dev-proxy',
        heldUpstream.url.origin,
      ],
      API,
      env,
    );
    const key = join(folder, '.openstudio/backup-key');
    await writeFile(key, 'stale credentials');
    request = fetch(`http://127.0.0.1:${server.port}/held`, { signal: abort.signal }).then(
      async (response) => ({ kind: 'response', body: await response.text() }),
      (error: unknown) => ({ kind: 'closed', error }),
    );
    await entered.promise;
    server.child.kill('SIGTERM');
    expect(await server.exited).toBe(1);
    expect(existsSync(key)).toBe(false);
    expect(JSON.parse(server.output().stderr)).toEqual({
      time: expect.any(String),
      level: 'error',
      errorClass: 'Error',
      stack: expect.any(String),
      msg: 'close timed out',
    });
    expect(await request).toEqual({ kind: 'closed', error: expect.any(Error) });
  } finally {
    finish.resolve();
    abort.abort();
    await request;
    await heldUpstream.stop(true);
  }
}, 15_000);

test('a server whose lock another host took exits 1 and leaves that host’s lock and backup key', async () => {
  const { folder, env } = await fixture(true);
  const server = await harness.startLocal(
    (port) => [
      process.execPath,
      'src/main.ts',
      'local',
      folder,
      '--port',
      String(port),
      '--public-url',
      `http://127.0.0.1:${port}`,
      '--no-open',
    ],
    API,
    env,
  );
  const lock = join(folder, '.openstudio/lock');
  const key = join(folder, '.openstudio/backup-key');
  const newOwner = JSON.stringify({ pid: 1, hostname: 'container-b', id: 'new-owner' });
  await writeFile(key, 'the new owner’s key');
  await writeFile(`${lock}-new`, newOwner);
  await rename(`${lock}-new`, lock);
  // The server notices at its next five second heartbeat.
  expect(await server.exited).toBe(1);
  expect({
    stderr: printedErrors(server.output().stderr),
    lock: await readFile(lock, 'utf8'),
    key: await readFile(key, 'utf8'),
  }).toEqual({
    stderr: [`Another OpenStudio took over ${folder}. Stopping so only one server writes to it.`],
    lock: newOwner,
    key: 'the new owner’s key',
  });
}, 15_000);

test('a server stopped before it notices a new owner leaves that owner’s lock and backup key', async () => {
  const { folder, env } = await fixture(true);
  const server = await harness.startLocal(
    (port) => [
      process.execPath,
      'src/main.ts',
      'local',
      folder,
      '--port',
      String(port),
      '--public-url',
      `http://127.0.0.1:${port}`,
      '--no-open',
    ],
    API,
    env,
  );
  const lock = join(folder, '.openstudio/lock');
  const key = join(folder, '.openstudio/backup-key');
  const newOwner = JSON.stringify({ pid: 1, hostname: 'container-b', id: 'new-owner' });
  const newKey = JSON.stringify({ url: 'http://127.0.0.1:1', origin: 'o', key: 'b'.repeat(64) });
  await writeFile(`${lock}-new`, newOwner);
  await rename(`${lock}-new`, lock);
  await writeFile(key, newKey);
  server.child.kill('SIGTERM');
  expect(await server.exited).toBe(0);
  expect([await readFile(lock, 'utf8'), await readFile(key, 'utf8')]).toEqual([newOwner, newKey]);
});

test('a stop signal ends the wait for another owner at once and leaves its lock', async () => {
  const { folder, env } = await fixture(false);
  const lock = join(folder, '.openstudio/lock');
  const left = JSON.stringify({ pid: 1, hostname: 'container-a', id: 'left-behind' });
  await mkdir(join(folder, '.openstudio'));
  await writeFile(lock, left);
  const server = harness.start(
    [process.execPath, 'src/main.ts', 'local', folder, '--no-open'],
    API,
    env,
  );
  const waiting = `Checking whether another OpenStudio is using ${folder}. This takes up to 20 seconds.\n`;
  await until('the wait to be announced', () => server.output().stderr === waiting);
  server.child.kill('SIGTERM');
  // The default test timeout is shorter than the 20 second window.
  expect(await server.exited).toBe(0);
  expect(server.output()).toEqual({ stdout: '', stderr: waiting });
  expect(await readdir(join(folder, '.openstudio'))).toEqual(['lock']);
  expect(await readFile(lock, 'utf8')).toBe(left);
});

test('a server restarted in place by bun --watch takes its own lock back without waiting', async () => {
  const { folder, env } = await fixture(false);
  const entry = join(await harness.temp(), 'entry.ts');
  const source = `import { run } from ${JSON.stringify(join(API, 'src/main.ts'))};\nawait run();\n`;
  await writeFile(entry, source);
  const lock = join(folder, '.openstudio/lock');
  const server = await harness.startLocal(
    (port) => [
      process.execPath,
      '--watch',
      entry,
      'local',
      folder,
      '--port',
      String(port),
      '--no-open',
    ],
    API,
    env,
  );
  const first = JSON.parse(await readFile(lock, 'utf8'));
  await writeFile(entry, `${source}// saved\n`);
  const starts = () => server.output().stdout.split('Press Ctrl+C to stop.\n').length - 1;
  await until('the restarted server', () => starts() === 2);
  const second = JSON.parse(await readFile(lock, 'utf8'));
  expect({ pid: second.pid, sameOwner: second.id === first.id }).toEqual({
    pid: first.pid,
    sameOwner: false,
  });
  expect(printedErrors(server.output().stderr)).toEqual([]);
}, 15_000);

test('a server refuses a folder another host is using and leaves its lock and backup key', async () => {
  const { folder, env } = await fixture(false);
  const owner = await takeFolderLock(folder, {
    pid: 1,
    hostname: 'container-a',
    isRunning: () => false,
    heartbeatMs: 5,
  });
  try {
    const lock = join(folder, '.openstudio/lock');
    const key = join(folder, '.openstudio/backup-key');
    const owned = await readFile(lock, 'utf8');
    await writeFile(key, 'the owner’s key');
    expect(
      await harness.command(
        [process.execPath, 'src/main.ts', 'local', folder, '--no-open'],
        API,
        env,
      ),
    ).toEqual({
      status: 1,
      stdout: '',
      stderr: `Checking whether another OpenStudio is using ${folder}. This takes up to 20 seconds.
Another OpenStudio on container-a is using this folder. Stop it first. Only one server can use a data folder.
`,
    });
    expect([await readFile(lock, 'utf8'), await readFile(key, 'utf8')]).toEqual([
      owned,
      'the owner’s key',
    ]);
  } finally {
    await owner.release();
  }
});

wireUpstreams();
