/** Runs the real commands on temporary folders, and kills every server they leave behind. */
import { spawn } from 'node:child_process';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join, resolve } from 'node:path';
import type { ServerProcesses } from '../../src/background/ensure';
import { assetsIn, temp } from '../cli/cli.test-support';
import { freePort } from '../helpers/process';
import { until } from '../helpers/until';

const MAIN = resolve(import.meta.dirname, '../../src/main.ts');
/** Above every pid the systems we run on hand out. */
export const EXITED_PID = 2 ** 30;
const folders = new Set<string>();
const children = new Set<ReturnType<typeof spawn>>();

export function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ESRCH') return false;
    throw error;
  }
}

/** Kills the servers of every test folder and every child, and waits for them. Use in `afterEach`. */
export async function killServers() {
  for (const child of children) child.kill('SIGKILL');
  const pids: number[] = [...children].flatMap(({ pid }) => (pid === undefined ? [] : [pid]));
  children.clear();
  for (const folder of folders) {
    const pid = (await json(folder, 'last-server.json'))?.pid;
    if (typeof pid !== 'number' || pid === process.pid || !isRunning(pid)) continue;
    process.kill(pid, 'SIGKILL');
    pids.push(pid);
  }
  folders.clear();
  await until('test servers to exit', () => !pids.some(isRunning));
}

/** One of the folder's private JSON files, or null when it is missing. */
export async function json(folder: string, name: string): Promise<Record<string, unknown> | null> {
  try {
    return JSON.parse(await readFile(join(folder, '.openstudio', name), 'utf8'));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }
}

/** Writes one of the folder's private files, as JSON unless it is already text. */
export async function leave(folder: string, name: string, value: unknown) {
  await mkdir(join(folder, '.openstudio'), { recursive: true });
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  await writeFile(join(folder, '.openstudio', name), text);
}

export function lockOf(pid: number, host = hostname()) {
  return { pid, hostname: host, id: 'test-lock' };
}

/**
 * An empty chart folder and the environment its commands need. The folder remembers a free port,
 * so a test never takes 6170 from a server someone is using.
 */
export async function chartFolder(name = 'charts') {
  const root = await realpath(await temp());
  const folder = join(root, name);
  await mkdir(folder);
  folders.add(folder);
  const port = await freePort();
  await leave(folder, 'last-server.json', { pid: EXITED_PID, port });
  return { root, folder, port, env: { OPENSTUDIO_ASSETS: await assetsIn(root) } };
}

/** Runs one command to its end. */
export async function openstudio(
  args: string[],
  env: Record<string, string> = {},
  program: string[] = [MAIN],
) {
  const child = spawn(process.execPath, [...program, ...args], {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.add(child);
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (text: string) => {
    stdout += text;
  });
  child.stderr.setEncoding('utf8').on('data', (text: string) => {
    stderr += text;
  });
  const status = await new Promise<number | null>((done, reject) => {
    child.once('error', reject);
    child.once('close', done);
  });
  children.delete(child);
  return { status, stdout, stderr };
}

/** Starts a process that has nothing to do with OpenStudio and runs until the test ends. */
export function unrelatedProcess(): number {
  const child = spawn('sleep', ['600'], { stdio: 'ignore' });
  children.add(child);
  if (child.pid === undefined) throw new Error('Could not start sleep.');
  return child.pid;
}

/**
 * Process services whose clock moves a second each time it is read, for waits of many seconds.
 * Starting and stopping throw unless a test replaces them.
 */
export function steppedProcesses(overrides: Partial<ServerProcesses> = {}): ServerProcesses {
  let time = 0;
  return {
    fetch,
    now: () => {
      time += 1000;
      return time;
    },
    build: () => 'source',
    isRunning,
    stop: () => {
      throw new Error('Nothing should be stopped.');
    },
    start: () => {
      throw new Error('Nothing should be started.');
    },
    ...overrides,
  };
}
