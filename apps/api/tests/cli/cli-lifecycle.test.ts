/** Covers a running local command: signals and shutdown, a second command on a live folder, first-launch seeding, trash purging and a removed folder. */
import { afterEach, expect, test } from 'bun:test';
import { chmod, readdir, readFile, realpath, rm } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { newProject, parseProject, serializeProject } from '@openstudio/core/project';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { Hono } from 'hono';
import { startLines } from '../../src/cli/banner';
import { createFileStore } from '../../src/file-store/file-store';
import { readIndex } from '../../src/file-store/index-file';
import { startServer } from '../../src/server';
import { freePort } from '../helpers/process';
import { until } from '../helpers/until';
import {
  assetsIn,
  folders,
  launch,
  launchAvailable,
  listen,
  listeners,
  processes,
  releases,
  temp,
  upstreams,
} from './cli.test-support';

afterEach(async () => {
  for (const release of releases.splice(0)) release();
  for (const child of processes.splice(0)) {
    if (child.exitCode === null && child.signalCode === null) {
      const exit = new Promise<void>((done) => child.once('exit', () => done()));
      child.kill('SIGKILL');
      await exit;
    }
  }
  for (const server of listeners.splice(0))
    await new Promise<void>((done, reject) =>
      server.close((error) => (error ? reject(error) : done())),
    );
  for (const server of upstreams.splice(0)) await server.close();
  for (const folder of folders.splice(0)) {
    await chmod(folder, 0o700);
    await rm(folder, { recursive: true, force: true });
  }
});

async function waitForListenerClose(port: number): Promise<void> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const closed = await new Promise<boolean>((done, reject) => {
      const socket = createConnection({ host: '127.0.0.1', port });
      socket.once('connect', () => {
        socket.destroy();
        done(false);
      });
      socket.once('error', (error) => {
        if ('code' in error && error.code === 'ECONNREFUSED') done(true);
        // A reset means the listener is still going away; poll again until it refuses.
        else if ('code' in error && error.code === 'ECONNRESET') done(false);
        else reject(error);
      });
    });
    if (closed) return;
  }
  throw new Error('The listener kept accepting connections after shutdown');
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  test(`${signal} drains an in-flight proxy request before exit 0 and frees the listener`, async () => {
    const folder = await temp();
    const held = Promise.withResolvers<void>();
    const started = Promise.withResolvers<void>();
    releases.push(held.resolve);
    const upstream = new Hono().all('*', async (c) => {
      started.resolve();
      await held.promise;
      return c.text('Completed before shutdown');
    });
    const server = await startServer(upstream, 0);
    upstreams.push(server);
    const running = await launchAvailable(join(folder, 'fresh'), await assetsIn(folder), {
      devProxy: `http://127.0.0.1:${server.port}`,
    });
    await running.ready;
    const { port } = running;
    expect(await readFile(join(folder, 'fresh/.openstudio/.gitignore'), 'utf8')).toBe('*');
    expect(await readFile(join(folder, 'fresh/.openstudio/token'), 'utf8')).toMatch(
      /^[a-f0-9]{64}$/,
    );
    const response = fetch(`http://127.0.0.1:${port}/slow`).then(
      async (result) => [result.status, await result.text()],
      (error: unknown) => error,
    );
    await started.promise;
    running.child.kill(signal);
    await waitForListenerClose(port);
    expect(running.child.exitCode).toBeNull();
    expect(running.child.signalCode).toBeNull();
    held.resolve();
    expect(await response).toEqual([200, 'Completed before shutdown']);
    expect(await running.exited).toBe(0);
    expect(running.output()).toEqual({
      stdout: `OpenStudio ${APP_VERSION}, local mode\nCharts   ${await realpath(folder)}/fresh/charts (1 chart)\nEditor   http://127.0.0.1:${port}/\nMCP      http://127.0.0.1:${port}/mcp\nclaude mcp add --transport http openstudio http://127.0.0.1:${port}/mcp\nLogs     ${await realpath(folder)}/fresh/.openstudio/logs\nOnly this computer can connect. Press Ctrl+C to stop.\n`,
      stderr: '',
    });
    expect((await listen(port)).port).toBe(port);
    expect((await readdir(join(folder, 'fresh'))).sort()).toEqual(['.openstudio', 'charts']);
    expect((await readdir(join(folder, 'fresh/.openstudio'))).sort()).toEqual([
      '.gitignore',
      'library.json',
      'logs',
      'thumbs',
      'tmp',
      'token',
      'trash',
    ]);
  });
}

test('a second command against a live folder refuses before listening with the exact pid line', async () => {
  const folder = await temp();
  const assets = await assetsIn(folder);
  const first = await launchAvailable(folder, assets);
  await first.ready;
  const second = launch(folder, await freePort(), assets);
  expect(await second.exited).toBe(1);
  expect(second.output()).toEqual({
    stdout: '',
    stderr: `Another OpenStudio is using this folder (process ${first.child.pid}). Stop it first.\n`,
  });
  expect(JSON.parse(await readFile(join(folder, '.openstudio/lock'), 'utf8'))).toEqual({
    pid: first.child.pid,
    hostname: hostname(),
  });
});

test('an empty folder seeds the revenue sample once at first launch', async () => {
  const folder = await temp();
  const assets = await assetsIn(folder);
  const first = await launchAvailable(folder, assets);
  await first.ready;
  const names = await readdir(join(folder, 'charts'));
  expect(names).toEqual([expect.stringMatching(/^[A-Za-z0-9-]{1,64}\.studio\.json$/)]);
  expect(parseProject(await readFile(join(folder, 'charts', names[0]), 'utf8'))).toEqual(
    parseProject(serializeProject(newProject(revenueSpec))),
  );
  expect((await readIndex(folder))?.seeded).toBe(true);
  expect(first.output()).toEqual({
    stdout: `${startLines({
      version: APP_VERSION,
      folder: await realpath(folder),
      charts: 1,
      port: first.port,
    }).join('\n')}\n`,
    stderr: '',
  });
});

test('startup purges only trash older than 30 days and counts live charts from the store', async () => {
  const folder = await temp();
  const store = await createFileStore(folder, { now: Date.now });
  try {
    await store.put(chartFixture('expired'));
    await store.put(chartFixture('recent'));
    await store.put(chartFixture('live'));
    await store.delete('expired', Date.now() - 31 * 24 * 60 * 60 * 1000);
    await store.delete('recent', Date.now());
  } finally {
    await store.close();
  }
  const running = await launchAvailable(folder, await assetsIn(folder));
  await running.ready;
  const { port } = running;
  expect((await readdir(join(folder, '.openstudio/trash'))).sort()).toEqual(['recent.studio.json']);
  expect((await readdir(join(folder, 'charts'))).sort()).toEqual(['live.studio.json']);
  expect(running.output()).toEqual({
    stdout: `${startLines({
      version: APP_VERSION,
      folder: await realpath(folder),
      charts: 1,
      port,
    }).join('\n')}\n`,
    stderr: '',
  });
});

test('removing the served folder prints one corrective line and exits 1', async () => {
  const parent = await temp();
  const folder = join(parent, 'served');
  const running = await launchAvailable(folder, await assetsIn(parent));
  const canonical = await realpath(folder);
  const stdout = running.output().stdout;
  await rm(folder, { recursive: true });
  await until('exit after served folder removal', () => running.child.exitCode !== null);
  expect([await running.exited, running.output()]).toEqual([
    1,
    { stdout, stderr: `The served folder ${canonical} is gone. Restore it and start again.\n` },
  ]);
}, 10000);
