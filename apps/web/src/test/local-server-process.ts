/** Node-side lifecycle shared by Vitest commands and the Playwright fixture. */
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as pollDelay } from 'node:timers/promises';
import type { ServerTag } from '@openstudio/library/location';

const root = resolve(import.meta.dirname, '../../../..');

async function freePort(): Promise<number> {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const address = probe.address();
  if (!address || typeof address === 'string') throw new Error('No free TCP port was allocated.');
  await new Promise<void>((resolve, reject) =>
    probe.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

export interface LocalServer extends ServerTag {
  origin: string;
  port: number;
  stop(): Promise<void>;
  restart(options?: { folder?: string }): Promise<void>;
  dispose(): Promise<void>;
}

/** Owns a fresh folder and a child process; callers register dispose in their finalizer. */
export async function startLocalServer(
  devProxy?: string,
  options: { assets?: string; entry?: string } = {},
): Promise<LocalServer> {
  const folder = await realpath(await mkdtemp(join(tmpdir(), 'openstudio-local-test-')));
  let activeFolder = folder;
  let child: ChildProcess | undefined;
  let exited: Promise<void> | undefined;
  let output = '';
  let spawnError: Error | undefined;
  let port: number;

  async function stop() {
    if (!child || !exited) return;
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    const deadline = setTimeout(() => child?.kill('SIGKILL'), 7_000);
    try {
      await exited;
    } finally {
      clearTimeout(deadline);
      child = undefined;
      exited = undefined;
    }
  }

  async function startAttempt() {
    output = '';
    spawnError = undefined;
    child = spawn(
      'bun',
      [
        options.entry ?? 'apps/api/src/main.ts',
        'local',
        activeFolder,
        '--port',
        String(port),
        '--no-open',
        ...(devProxy ? ['--dev-proxy', devProxy] : []),
      ],
      {
        cwd: root,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, ...(options.assets ? { OPENSTUDIO_ASSETS: options.assets } : {}) },
      },
    );
    child.stdout?.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.stderr?.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.on('error', (error) => {
      spawnError = error;
    });
    exited = new Promise<void>((resolve) => child?.once('close', () => resolve()));
    const deadline = Date.now() + 15_000;
    let lastError: unknown;
    while (Date.now() < deadline) {
      if (spawnError)
        throw new Error('Could not spawn the local test server.', { cause: spawnError });
      if (child.exitCode !== null || child.signalCode !== null)
        throw new Error(`Local test server exited before health: ${output}`);
      try {
        const response = await fetch(`http://127.0.0.1:${port}/_studio/v1/health`, {
          signal: AbortSignal.timeout(1_000),
        });
        if (response.ok && output.includes('Press Ctrl+C to stop.\n')) {
          const health: { version: string } = await response.json();
          return health.version;
        }
        lastError = new Error(`Health returned HTTP ${response.status}.`);
      } catch (error) {
        lastError = error;
      }
      // Poll a condition with a deadline; this delay never stands in for readiness.
      await pollDelay(25);
    }
    throw new Error(`Local test server did not become healthy: ${output}`, { cause: lastError });
  }

  async function start() {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await startAttempt();
      } catch (error) {
        await stop();
        if (
          output !== `Port ${port} is in use. Stop the other program or pass --port.\n` ||
          attempt === 4
        )
          throw error;
        port = await freePort();
      }
    }
    throw new Error('No local server attempt was made.');
  }

  try {
    port = await freePort();
    const version = await start();
    const token = (await readFile(join(folder, '.openstudio/token'), 'utf8')).trim();
    return {
      folder,
      port,
      token,
      version,
      origin: `http://127.0.0.1:${port}`,
      stop,
      async restart(options = {}) {
        await stop();
        activeFolder = options.folder ?? activeFolder;
        try {
          await startAttempt();
        } catch (error) {
          await stop();
          throw error;
        }
      },
      async dispose() {
        try {
          await stop();
        } finally {
          await rm(folder, { recursive: true, force: true });
        }
      },
    };
  } catch (error) {
    try {
      await stop();
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
    throw error;
  }
}
