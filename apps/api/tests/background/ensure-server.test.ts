/** Covers `openstudio local --ensure`: starting a folder's server, joining it, and refusing to. */
import { afterEach, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { bundleServer } from '../../scripts/bundle';
import { ensureServer } from '../../src/background/ensure';
import { startLines } from '../../src/cli/banner';
import { listen, listeners } from '../cli/cli.test-support';
import {
  chartFolder,
  EXITED_PID,
  isRunning,
  json,
  killServers,
  leave,
  lockOf,
  openstudio,
  steppedProcesses,
  unrelatedProcess,
} from './background.test-support';

afterEach(async () => {
  await killServers();
  for (const server of listeners.splice(0))
    await new Promise<void>((done, reject) =>
      server.close((error) => (error ? reject(error) : done())),
    );
});

async function ensured(folder: string, env: Record<string, string>) {
  const result = await openstudio(['local', folder, '--ensure', '--json'], env);
  expect([result.status, result.stderr]).toEqual([0, '']);
  expect(result.stdout).toMatch(/^\{[^\n]*\}\n$/);
  return JSON.parse(result.stdout);
}

test('the first command starts a server in the background and the second joins it', async () => {
  const { folder, port, env } = await chartFolder();
  const first = await ensured(folder, env);
  const url = `http://127.0.0.1:${port}`;
  expect(first).toEqual({
    url,
    pid: expect.any(Number),
    folder,
    version: APP_VERSION,
    started: true,
  });
  expect(Object.keys(first)).toEqual(['url', 'pid', 'folder', 'version', 'started']);
  expect(await json(folder, 'server.json')).toEqual({
    url,
    pid: first.pid,
    folder,
    version: APP_VERSION,
    build: 'source',
    startedBy: 'agent',
  });
  expect((await stat(join(folder, '.openstudio/server.json'))).mode & 0o777).toBe(0o600);
  const health = await fetch(`${url}/_studio/v1/health`);
  expect(await health.json()).toEqual({ version: APP_VERSION, folder, build: 'source' });
  expect(await readFile(join(folder, '.openstudio/logs/background.log'), 'utf8')).toContain(
    `Editor   ${url}/\n`,
  );
  expect(await ensured(folder, env)).toEqual({ ...first, started: false });
});

test('without --json the command prints one sentence for a person', async () => {
  const { folder, port, env } = await chartFolder();
  const result = await openstudio(['local', folder, '--ensure'], env);
  const pid = (await json(folder, 'server.json'))?.pid;
  expect(result).toEqual({
    status: 0,
    stdout: `OpenStudio is running at http://127.0.0.1:${port}/ (process ${pid}).\n`,
    stderr: '',
  });
});

test('two commands at once end with one server, and only one says it started it', async () => {
  const { folder, env } = await chartFolder();
  const both = await Promise.all([ensured(folder, env), ensured(folder, env)]);
  expect(both[0].pid).toBe(both[1].pid);
  expect(both.map(({ started }) => started).toSorted()).toEqual([false, true]);
  expect((await json(folder, 'lock'))?.pid).toBe(both[0].pid);
});

test('a restarted server keeps its port, or moves when another program has it', async () => {
  const { folder, port, env } = await chartFolder();
  await ensured(folder, env);
  await openstudio(['stop', folder]);
  expect((await ensured(folder, env)).url).toBe(`http://127.0.0.1:${port}`);
  await openstudio(['stop', folder]);

  await listen(port);
  const { url } = await ensured(folder, env);
  expect(url).not.toBe(`http://127.0.0.1:${port}`);
  const boundPort = Number(new URL(url).port);
  expect(await readFile(join(folder, '.openstudio/logs/background.log'), 'utf8')).toEndWith(
    `${startLines({ version: APP_VERSION, folder, charts: 0, port: boundPort }).join('\n')}\n`,
  );
  const created = await fetch(`${url}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'create_chart', arguments: { csv: 'city,people\nOslo,1\nBergen,2' } },
    }),
  });
  expect(await created.text()).toContain(`${url}/#/chart/`);
}, 15_000);

test('two folders get a server each', async () => {
  const one = await chartFolder();
  const two = await chartFolder();
  const servers = [await ensured(one.folder, one.env), await ensured(two.folder, two.env)];
  expect(servers.map(({ folder, started }) => [folder, started])).toEqual([
    [one.folder, true],
    [two.folder, true],
  ]);
  expect(servers[0].pid).not.toBe(servers[1].pid);
});

test.each([
  ['damaged', () => '{"url":'],
  ['of an exited process', () => ({ pid: EXITED_PID })],
  ['whose pid now belongs to another program', () => ({ pid: unrelatedProcess() })],
  ['with an address on another computer', () => ({ url: 'http://charts.example.org:80' })],
])('a record %s is replaced by a new server', async (_label, record) => {
  const { folder, port, env } = await chartFolder();
  const left = record();
  await leave(
    folder,
    'server.json',
    typeof left === 'string'
      ? left
      : {
          url: `http://127.0.0.1:${port}`,
          pid: process.pid,
          folder,
          version: APP_VERSION,
          build: 'source',
          startedBy: 'agent',
          ...left,
        },
  );
  const server = await ensured(folder, env);
  expect(server).toMatchObject({ folder, started: true });
  expect((await json(folder, 'server.json'))?.pid).toBe(server.pid);
});

test("a record that leads to another folder's server is not joined", async () => {
  const other = await chartFolder();
  const running = await ensured(other.folder, other.env);
  const { folder, env } = await chartFolder();
  await leave(folder, 'server.json', { ...(await json(other.folder, 'server.json')), folder });
  const server = await ensured(folder, env);
  expect(server).toMatchObject({ folder, started: true });
  expect(server.pid).not.toBe(running.pid);
});

test('a joined server of another version or build is refused with the way out', async () => {
  const { folder, env } = await chartFolder();
  await ensured(folder, env);
  const record = await json(folder, 'server.json');
  const refusals = [];
  for (const change of [{ version: '0.0.1' }, { build: 'abc123' }]) {
    await leave(folder, 'server.json', { ...record, ...change });
    refusals.push(await openstudio(['local', folder, '--ensure', '--json'], env));
  }
  const refusal = (running: string, own: string) => ({
    status: 1,
    stdout: '',
    stderr: `OpenStudio ${running} is running for this folder and this command is ${own}. Run openstudio stop ${folder}, then try again.\n`,
  });
  expect(refusals).toEqual([
    refusal('0.0.1', APP_VERSION),
    refusal(`${APP_VERSION} (build abc123)`, `${APP_VERSION} (build source)`),
  ]);
});

test('a folder that is being backed up is waited for, then refused with the reason', async () => {
  const { folder } = await chartFolder();
  const pid = unrelatedProcess();
  await leave(folder, 'lock', { ...lockOf(pid), purpose: 'backup' });
  await expect(ensureServer(folder, steppedProcesses())).rejects.toThrow(
    `This folder is being backed up (process ${pid}). Try again when that finishes.`,
  );
});

test('a folder held by a server that keeps no record is refused after two seconds', async () => {
  const { folder } = await chartFolder('my charts');
  const pid = unrelatedProcess();
  await leave(folder, 'lock', lockOf(pid));
  await expect(ensureServer(folder, steppedProcesses())).rejects.toThrow(
    `This folder is open in an older OpenStudio (process ${pid}). Run openstudio stop '${folder}'.`,
  );
});

test('a server that is still starting is waited for longer than an older one', async () => {
  const { folder } = await chartFolder();
  const pid = unrelatedProcess();
  await leave(folder, 'lock', lockOf(pid));
  await leave(folder, 'last-server.json', { pid, port: null });
  await expect(ensureServer(folder, steppedProcesses())).rejects.toThrow(
    `OpenStudio (process ${pid}) has this folder open but can't be joined. Run openstudio stop ${folder}, then try again.`,
  );
});

test('a server that never gets ready is given up on after ten seconds', async () => {
  const { folder } = await chartFolder();
  const started: string[][] = [];
  const processes = steppedProcesses({
    start: (args) => {
      started.push(args);
      return unrelatedProcess();
    },
  });
  await expect(ensureServer(folder, processes)).rejects.toThrow(
    `OpenStudio didn't start in 10 seconds. Its log is ${folder}/.openstudio/logs/background.log.`,
  );
  expect(started).toEqual([['local', folder, '--no-open', '--port', 'auto']]);
});

test("a server gets its ten seconds once it has taken over another host's old lock", async () => {
  const { folder } = await chartFolder();
  await leave(folder, 'lock', lockOf(EXITED_PID, 'a-container'));
  const pid = unrelatedProcess();
  const processes = steppedProcesses({ start: () => pid });
  const { now } = processes;
  let seconds = 0;
  processes.now = () => {
    seconds = now() / 1000;
    // The real server watches the old lock for twenty seconds, then writes its own.
    if (seconds === 20)
      writeFileSync(join(folder, '.openstudio/lock'), JSON.stringify(lockOf(pid)));
    return seconds * 1000;
  };
  await expect(ensureServer(folder, processes)).rejects.toThrow("OpenStudio didn't start in");
  // Ten seconds from the last look that still saw the other host's lock.
  expect(seconds).toBeGreaterThanOrEqual(29);
});

test('a server that refuses to start is reported at once, with its reason in the log', async () => {
  const { folder, env } = await chartFolder();
  await writeFile(join(folder, 'openstudio.json'), '{"server":"workspace"}');
  const log = join(folder, '.openstudio/logs/background.log');
  expect(await openstudio(['local', folder, '--ensure', '--json'], env)).toEqual({
    status: 1,
    stdout: '',
    stderr: `OpenStudio stopped while it was starting. Its log is ${log}.\n`,
  });
  expect(await readFile(log, 'utf8')).toBe(
    "This folder's charts live on a server. Update OpenStudio.\n",
  );
});

test('a folder that does not exist is refused and not created', async () => {
  const { root, env } = await chartFolder();
  const missing = join(root, 'missing');
  expect(await openstudio(['local', missing, '--ensure', '--json'], env)).toEqual({
    status: 1,
    stdout: '',
    stderr: `The chart folder ${missing} does not exist. Choose an existing folder.\n`,
  });
  expect((await readdir(root)).toSorted()).toEqual(['assets', 'charts']);
});

test.each([[[]], [['one', 'two']], [['one', '--port', '6171']]])(
  'arguments %j get the usage line',
  async (args) => {
    expect(await openstudio(['local', ...args, '--ensure', '--json'])).toEqual({
      status: 1,
      stdout: '',
      stderr: 'Use openstudio local <folder> --ensure [--json].\n',
    });
  },
);

test('the bundled program starts itself and has a build of its own', async () => {
  const { root, folder, env } = await chartFolder();
  await bundleServer(join(import.meta.dirname, '../../src/bin.ts'), join(root, 'dist'), 'main');
  const program = [join(root, 'dist/main.js')];
  const result = await openstudio(['local', folder, '--ensure', '--json'], env, program);
  const server = JSON.parse(result.stdout);
  expect([result.status, result.stderr, server.started, isRunning(server.pid)]).toEqual([
    0,
    '',
    true,
    true,
  ]);
  expect((await json(folder, 'server.json'))?.build).toMatch(/^[0-9a-f]{12}$/);
}, 20_000);
