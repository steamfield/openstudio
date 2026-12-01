/** Real command and listener lifecycles shared by the distribution tests. */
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
    const child = spawn(executable, args, { cwd, env, stdio: 'pipe' });
    let stdout = '';
    let stderr = '';
    const ready = Promise.withResolvers<void>();
    child.stdout.setEncoding('utf8').on('data', (data: string) => {
      stdout += data;
      if (stdout.includes('Only this computer can connect. Press Ctrl+C to stop.\n'))
        ready.resolve();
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

  async function freePort() {
    const port = await probe();
    ports.push(port);
    return port;
  }

  async function cleanup() {
    const failures: unknown[] = [];
    await stopChildren(children.splice(0), failures);
    for (const port of ports.splice(0)) {
      try {
        expect(await probe(port)).toBe(port);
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
  return { temp, start, command, freePort, cleanup };
}

async function stopChildren(pending: Running[], failures: unknown[]) {
  for (const running of pending) {
    try {
      if (running.child.exitCode === null && running.child.signalCode === null)
        running.child.kill('SIGKILL');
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

async function probe(port = 0): Promise<number> {
  const server = createServer();
  try {
    await new Promise<void>((done, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', done);
    });
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('Expected a TCP port');
    return address.port;
  } finally {
    if (server.listening)
      await new Promise<void>((done, reject) =>
        server.close((error) => (error ? reject(error) : done())),
      );
  }
}
