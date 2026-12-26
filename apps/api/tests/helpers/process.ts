/** Real command and listener lifecycles shared by server and release tests. */
import { expect } from 'bun:test';
import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

interface Running {
  child: ChildProcessWithoutNullStreams;
  exited: Promise<number | null>;
  ready: Promise<void>;
  output: () => { stdout: string; stderr: string };
}

export function processHarness() {
  const children: Running[] = [];
  const folders: string[] = [];
  const ports: number[] = [];

  async function temp() {
    const folder = await mkdtemp(join(tmpdir(), 'openstudio-release-'));
    folders.push(folder);
    return folder;
  }

  function start(argv: string[], cwd: string, env = process.env): Running {
    const [executable, ...args] = argv;
    // Its own process group, so cleanup also stops what the command starts (bunx runs the
    // package's bin as a child that holds the port and the output pipes).
    const child = spawn(executable, args, { cwd, env, stdio: 'pipe', detached: true });
    let stdout = '';
    let stderr = '';
    const ready = Promise.withResolvers<void>();
    child.stdout.setEncoding('utf8').on('data', (data: string) => {
      stdout += data;
      if (stdout.includes('Press Ctrl+C to stop.\n')) ready.resolve();
    });
    child.stderr.setEncoding('utf8').on('data', (data: string) => {
      stderr += data;
    });
    const exited = new Promise<number | null>((done, reject) => {
      child.once('error', reject);
      child.once('close', (code) => {
        ready.reject(new Error(`Command exited before readiness: ${stderr}`));
        done(code);
      });
    });
    child.once('error', ready.reject);
    // Non-server commands await exited; only local servers use the readiness promise.
    void ready.promise.catch(() => undefined);
    const running = { child, exited, ready: ready.promise, output: () => ({ stdout, stderr }) };
    children.push(running);
    return running;
  }

  async function command(argv: string[], cwd: string, env = process.env) {
    const running = start(argv, cwd, env);
    const status = await running.exited;
    return { status, ...running.output() };
  }

  async function reservePort() {
    const port = await freePort();
    ports.push(port);
    return port;
  }

  async function startLocal(argv: (port: number) => string[], cwd: string, env = process.env) {
    const running = await withFreePort((port) => start(argv(port), cwd, env));
    ports.push(running.port);
    return running;
  }

  async function cleanup() {
    const failures: unknown[] = [];
    await stopChildren(children.splice(0), failures);
    for (const port of ports.splice(0)) {
      try {
        expect(await freePort(port)).toBe(port);
      } catch (error) {
        failures.push(error);
      }
    }
    for (const folder of folders.splice(0)) {
      try {
        await rm(folder, { recursive: true, force: true });
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length > 0) throw new AggregateError(failures, 'Release test cleanup failed.');
  }
  return { temp, start, startLocal, command, freePort: reservePort, cleanup };
}

async function stopChildren(pending: Running[], failures: unknown[]) {
  for (const running of pending) {
    try {
      if (running.child.pid !== undefined) killGroup(running.child.pid);
    } catch (error) {
      failures.push(error);
    }
  }
  for (const running of pending) {
    try {
      await running.exited;
    } catch (error) {
      failures.push(error);
    }
  }
}

/** Kills a child's process group; a group that already exited is not a failure. */
function killGroup(pid: number) {
  try {
    process.kill(-pid, 'SIGKILL');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
  }
}

/** Returns stderr without log records, such as the disk warning a nearly full host adds. */
export function printedErrors(stderr: string): string[] {
  return stderr.split('\n').filter((line) => line !== '' && !line.startsWith('{'));
}

/** Probe for CLI ports; in-process servers should bind port 0 directly. */
export async function freePort(port = 0): Promise<number> {
  const server = createServer();
  try {
    await new Promise<void>((done, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', done);
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP port');
    return address.port;
  } finally {
    if (server.listening)
      await new Promise<void>((done, reject) =>
        server.close((error) => (error ? reject(error) : done())),
      );
  }
}

/** Retry only the CLI's exact bind refusal; every attempt remains owned by its finalizer. */
export async function withFreePort<T extends Running>(
  start: (port: number) => T,
  firstPort?: number,
): Promise<T & { port: number }> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const port = attempt === 0 && firstPort !== undefined ? firstPort : await freePort();
    const running = start(port);
    try {
      await readyWithinDeadline(running);
      return Object.assign(running, { port });
    } catch (error) {
      await running.exited;
      if (
        running.output().stderr !==
          `Port ${port} is in use. Stop the other program or pass --port.\n` ||
        attempt === 4
      )
        throw error;
    }
  }
  throw new Error('No local server attempt was made.');
}

async function readyWithinDeadline(running: Running): Promise<void> {
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      running.ready,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          reject(new Error('Local server readiness timed out.'));
        }, 5000);
      }),
    ]);
  } catch (error) {
    if (!timedOut) throw error;
    running.child.kill('SIGKILL');
    await running.exited;
    const { stdout, stderr } = running.output();
    throw new Error(
      `Local server did not become ready within five seconds.\nstdout:\n${stdout}stderr:\n${stderr}`,
      { cause: error },
    );
  } finally {
    clearTimeout(timer);
  }
}
