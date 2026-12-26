/** Covers `openstudio stop`: which process it ends, what it leaves alone and what it says. */
import { afterEach, expect, test } from 'bun:test';
import { readdir, rm } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { takeFolderLock } from '../../src/file-store/folder-lock';
import {
  chartFolder,
  EXITED_PID,
  isRunning,
  json,
  killServers,
  leave,
  lockOf,
  openstudio,
  unrelatedProcess,
} from './background.test-support';

afterEach(killServers);

const STOPPED = { status: 0, stdout: 'Stopped.\n', stderr: '' };
const NOTHING = { status: 0, stdout: 'Nothing is running for this folder.\n', stderr: '' };

async function startServer(folder: string, env: Record<string, string>): Promise<number> {
  const { stdout } = await openstudio(['local', folder, '--ensure', '--json'], env);
  return JSON.parse(stdout).pid;
}

test("stop ends the folder's server and removes its files, and then finds nothing", async () => {
  const { folder, env } = await chartFolder();
  const pid = await startServer(folder, env);
  expect(await openstudio(['stop', folder])).toEqual(STOPPED);
  expect(isRunning(pid)).toBe(false);
  expect([await json(folder, 'server.json'), await json(folder, 'lock')]).toEqual([null, null]);
  expect(await openstudio(['stop', folder])).toEqual(NOTHING);
});

test('stop finds a server without a record by its lock', async () => {
  const { folder, env } = await chartFolder();
  const pid = await startServer(folder, env);
  await rm(join(folder, '.openstudio/server.json'));
  await rm(join(folder, '.openstudio/last-server.json'));
  expect(await openstudio(['stop', folder])).toEqual(STOPPED);
  expect(isRunning(pid)).toBe(false);
}, 15_000);

test("a record copied from another folder doesn't stop that folder's server", async () => {
  const other = await chartFolder();
  const pid = await startServer(other.folder, other.env);
  const { folder } = await chartFolder();
  await leave(folder, 'server.json', { ...(await json(other.folder, 'server.json')), folder });
  expect(await openstudio(['stop', folder])).toEqual(NOTHING);
  expect(isRunning(pid)).toBe(true);
});

test("a program that was given a crashed server's pid is left running", async () => {
  const { folder } = await chartFolder();
  const pid = unrelatedProcess();
  await leave(folder, 'lock', lockOf(pid));
  expect(await openstudio(['stop', folder])).toEqual({
    status: 1,
    stdout: '',
    stderr: `Process ${pid} has this folder's lock but doesn't act like its server, so it was left running. If no OpenStudio is open, delete ${folder}/.openstudio/lock.\n`,
  });
  expect(isRunning(pid)).toBe(true);
}, 20_000);

test('a backup is left running, even while it refreshes its lock', async () => {
  const { folder } = await chartFolder();
  const lock = await takeFolderLock(folder, {
    pid: unrelatedProcess(),
    hostname: hostname(),
    isRunning,
    purpose: 'backup',
  });
  try {
    const { pid } = (await json(folder, 'lock')) ?? {};
    expect(await openstudio(['stop', folder])).toEqual({
      status: 1,
      stdout: '',
      stderr: `This folder is being backed up (process ${pid}), and no server is running for it. Nothing was stopped.\n`,
    });
    expect(isRunning(Number(pid))).toBe(true);
  } finally {
    await lock.release();
  }
});

test('a lock whose process has exited means nothing is running', async () => {
  const { folder } = await chartFolder();
  await leave(folder, 'lock', lockOf(EXITED_PID));
  expect(await openstudio(['stop', folder])).toEqual(NOTHING);
});

test("another host's server is refused, since its pid means nothing here", async () => {
  const { folder } = await chartFolder();
  const pid = unrelatedProcess();
  await leave(folder, 'lock', lockOf(pid, 'a-container'));
  const result = await openstudio(['stop', folder]);
  expect([result.status, result.stdout]).toEqual([1, '']);
  expect(result.stderr).toStartWith(
    `The server using ${folder} runs on another host (a-container). Run this command where the server runs.`,
  );
  expect(isRunning(pid)).toBe(true);
});

test("a server is still stopped after this computer's hostname changes", async () => {
  const { folder, env } = await chartFolder();
  const pid = await startServer(folder, env);
  await leave(folder, 'lock', { ...(await json(folder, 'lock')), hostname: 'old-name.local' });
  expect(await openstudio(['stop', folder])).toEqual(STOPPED);
  expect(isRunning(pid)).toBe(false);
});

test('a folder that does not exist is refused and not created', async () => {
  const { root } = await chartFolder();
  const missing = join(root, 'missing');
  expect(await openstudio(['stop', missing])).toEqual({
    status: 1,
    stdout: '',
    stderr: `The chart folder ${missing} does not exist. Choose an existing folder.\n`,
  });
  expect((await readdir(root)).toSorted()).toEqual(['assets', 'charts']);
});

test.each([[[]], [['one', 'two']], [['--all']]])(
  'arguments %j get the usage line',
  async (args) => {
    expect(await openstudio(['stop', ...args])).toEqual({
      status: 1,
      stdout: '',
      stderr: 'Use openstudio stop <folder>.\n',
    });
  },
);
