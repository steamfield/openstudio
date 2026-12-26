/** Covers when a background server stops by itself, on a stepped clock, and what keeps it running. */
import { afterEach, expect, onTestFinished, test } from 'bun:test';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createApp } from '../../src/app';
import { attach } from '../../src/background/ensure';
import { createActivity } from '../../src/background/idle';
import { readServerRecord } from '../../src/background/server-record';
import { createLogger } from '../../src/logging';
import { until } from '../helpers/until';
import { chartFolder, json, killServers } from './background.test-support';

afterEach(killServers);

/** A real server on a stepped clock, started by an agent or by a person. */
async function steppedServer(startedBy: 'agent' | 'person') {
  const { folder, env } = await chartFolder();
  const child = spawn(
    process.execPath,
    [
      resolve(import.meta.dirname, 'stepped-main.ts'),
      ...['local', folder, '--no-open', '--port', 'auto'],
    ],
    { env: { ...process.env, ...env, OPENSTUDIO_STARTED_BY: startedBy }, stdio: 'pipe' },
  );
  let stdout = '';
  child.stdout.setEncoding('utf8').on('data', (text: string) => {
    stdout += text;
  });
  const exited = new Promise<number | null>((done) => child.once('close', done));
  onTestFinished(async () => {
    child.kill('SIGKILL');
    await exited;
  });
  await until('the server to start', () => stdout.includes('Press Ctrl+C to stop.\n'));
  const record = await readServerRecord(folder);
  if (!record) throw new Error('The server left no record.');
  return {
    folder,
    record,
    exited,
    /** Moves the clock, and returns once the server has looked for idleness at that time. */
    async at(minutes: number) {
      child.stdin.write(`${minutes}\n`);
      await until(`minute ${minutes}`, () => stdout.includes(`at ${minutes}\n`));
    },
    /** Whether it still accepts connections. A health probe doesn't count as use. */
    listening: () =>
      fetch(`${record.url}/_studio/v1/health`).then(
        () => true,
        () => false,
      ),
  };
}

test('a server nobody uses stops after thirty minutes and leaves no record or lock', async () => {
  const server = await steppedServer('agent');
  await server.at(29);
  expect(await server.listening()).toBe(true);
  await server.at(30);
  expect(await server.exited).toBe(0);
  expect([await json(server.folder, 'server.json'), await json(server.folder, 'lock')]).toEqual([
    null,
    null,
  ]);
});

test('a server a person started never stops itself', async () => {
  const server = await steppedServer('person');
  await server.at(24 * 60);
  expect(await server.listening()).toBe(true);
});

test('an open editor keeps the server, and thirty minutes count from when it closes', async () => {
  const server = await steppedServer('agent');
  const token = await readFile(join(server.folder, '.openstudio/token'), 'utf8');
  const editor = new AbortController();
  const stream = await fetch(`${server.record.url}/_studio/v1/events`, {
    headers: { 'x-openstudio-token': token },
    signal: editor.signal,
  });
  expect(stream.status).toBe(200);
  await server.at(600);
  expect(await server.listening()).toBe(true);
  editor.abort();
  // The server notices a closed tab when the connection drops, so step until it has.
  let minute = 600;
  await until('the closed editor to stop counting', async () => {
    minute += 30;
    await server.at(minute);
    return !(await server.listening());
  });
  expect(await server.exited).toBe(0);
});

test('an attached command keeps the server until its beats have been missing for three minutes', async () => {
  const server = await steppedServer('agent');
  await server.at(20);
  await attach(server.record, { fetch }).beat();
  await server.at(52);
  expect(await server.listening()).toBe(true);
  await server.at(53);
  expect(await server.exited).toBe(0);
});

test("a beat to a server that has gone, or whose folder has, doesn't fail", async () => {
  const { folder, port } = await chartFolder();
  const record = {
    url: `http://127.0.0.1:${port}`,
    pid: 1,
    folder,
    version: '1',
    build: '1',
    startedBy: 'agent' as const,
  };
  await attach(record, { fetch }).beat();
  await attach({ ...record, folder: join(folder, 'gone') }, { fetch }).beat();
});

/** A local app whose activity started at zero, with the clock in the test's hands. */
function watchedApp() {
  const clock = { now: 0 };
  const activity = createActivity(() => clock.now);
  const app = createApp({
    mode: 'local',
    folder: '/charts',
    assets: { dir: resolve(import.meta.dirname, '../fixtures/assets') },
    store: createMemoryStore(),
    logger: createLogger('silent'),
    version: '1',
    token: 'valid',
    activity,
  });
  return { app, activity, clock };
}

const BEAT = '/_studio/v1/beat';
const TOKEN = { 'x-openstudio-token': 'valid' };
const ORIGIN = { origin: 'http://127.0.0.1' };

const JSON_BODY = { 'content-type': 'application/json' };

test.each([
  ['a chart request', { path: '/_studio/v1/charts', headers: TOKEN }, 0],
  ['an MCP request', { path: '/mcp', method: 'POST', headers: JSON_BODY }, 0],
  ['a refused chart request', { path: '/_studio/v1/charts' }, 1000],
  ['a health probe', { path: '/_studio/v1/health' }, 1000],
  ['the editor page', { path: '/' }, 1000],
  ['a beat', { path: BEAT, method: 'POST', headers: { ...TOKEN, ...ORIGIN } }, 0],
  ['a beat without the token', { path: BEAT, method: 'POST', headers: ORIGIN }, 1000],
  [
    'a beat from another site',
    { path: BEAT, method: 'POST', headers: { ...TOKEN, origin: 'http://x' } },
    1000,
  ],
])('%s leaves the server idle for the expected time', async (_label, request, idleMs) => {
  const { app, activity, clock } = watchedApp();
  clock.now = 1000;
  const { path, ...init } = { headers: {}, ...request };
  await app.request(path, { ...init, headers: { host: '127.0.0.1', ...init.headers } });
  expect(activity.idleMs()).toBe(idleMs);
});
