/** Shared child-process, folder and listener helpers for the local command tests. */
import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:net';
import { join, resolve } from 'node:path';
import type { RunningServer } from '../../src/server';
import { withFreePort } from '../helpers/process';
import { tempFolder } from '../helpers/temp-folder';

export const processes: ChildProcessWithoutNullStreams[] = [];

export const listeners: Server[] = [];

export const upstreams: RunningServer[] = [];

export const releases: (() => void)[] = [];

export async function temp() {
  const folder = tempFolder('openstudio-cli-');
  return folder;
}

export async function listen(port = 0) {
  const server = createServer();
  listeners.push(server);
  await new Promise<void>((done, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', done);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('Expected a TCP port');
  return { server, port: address.port };
}

export function launch(
  folder: string,
  port: number,
  assets: string,
  options: {
    env?: Record<string, string>;
    devProxy?: string;
    token?: boolean;
    open?: boolean;
  } = {},
) {
  const child = spawn(
    process.execPath,
    [
      // Startup output should not depend on how full the test runner's disk is.
      resolve(import.meta.dirname, '../helpers/redirected-provider-main.ts'),
      'local',
      folder,
      '--port',
      String(port),
      ...(options.open ? [] : ['--no-open']),
      ...(options.token ? ['--token'] : []),
      ...(options.env?.OPENSTUDIO_DOCKER === '1' ? ['--host', '0.0.0.0'] : []),
      ...(options.devProxy === undefined ? [] : ['--dev-proxy', options.devProxy]),
    ],
    {
      env: {
        ...process.env,
        OPENSTUDIO_ASSETS: assets,
        OPENSTUDIO_TEST_DISK_USED: '0.5',
        ...options.env,
      },
    },
  );
  processes.push(child);
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (data: string) => {
    stdout += data;
  });
  child.stderr.on('data', (data: string) => {
    stderr += data;
  });
  const exited = new Promise<number | null>((done, reject) => {
    child.once('error', reject);
    child.once('close', done);
  });
  const ready = new Promise<void>((done, reject) => {
    child.stdout.on('data', () => {
      if (stdout.includes('Press Ctrl+C to stop.\n')) done();
    });
    child.once('error', reject);
    child.once('close', () => reject(new Error(`Server stopped before readiness: ${stderr}`)));
  });
  // Failure cases deliberately await exit instead of readiness.
  void ready.catch(() => undefined);
  return { child, ready, exited, output: () => ({ stdout, stderr }) };
}

export async function launchAvailable(
  folder: string,
  assets: string,
  options: Parameters<typeof launch>[3] = {},
) {
  return withFreePort((port) => launch(folder, port, assets, options));
}

export async function assetsIn(folder: string) {
  const assets = join(folder, 'assets');
  await mkdir(assets);
  await writeFile(join(assets, 'index.html'), '<html><head></head><body>Editor</body></html>');
  return assets;
}
