import { afterEach, expect, test } from 'bun:test';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { type ChartEvent, readChartEvents } from '@openstudio/library/events';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';

const cleanup: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});

async function until(description: string, condition: () => boolean): Promise<void> {
  const deadline = performance.now() + 3000;
  while (!condition()) {
    if (performance.now() > deadline) throw new Error(`Timed out waiting for ${description}`);
    await setImmediate();
  }
}

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  cleanup.push(() => {
    if (!probe.listening) return;
    return new Promise<void>((resolve, reject) =>
      probe.close((error) => (error ? reject(error) : resolve())),
    );
  });
  const address = probe.address();
  if (!address || typeof address === 'string') throw new Error('No probe address');
  await new Promise<void>((resolve, reject) =>
    probe.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

test('the CLI watches files and drains an open events stream on SIGTERM', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-events-cli-'));
  cleanup.push(() => rm(folder, { recursive: true, force: true }));
  const port = await freePort();
  const child = spawn(
    'bun',
    ['apps/api/src/main.ts', 'local', folder, '--port', String(port), '--no-open'],
    {
      cwd: resolve(import.meta.dirname, '../../../..'),
      env: {
        ...process.env,
        OPENSTUDIO_ASSETS: resolve(import.meta.dirname, '../fixtures/assets'),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const exited = new Promise<{ code: number | null; signal: string | null }>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });
  cleanup.push(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await exited;
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (text: string) => {
    stdout += text;
  });
  child.stderr.setEncoding('utf8').on('data', (text: string) => {
    stderr += text;
  });
  await until('CLI startup', () => stdout.includes('Press Ctrl+C to stop.'));
  const token = (await readFile(join(folder, '.openstudio/token'), 'utf8')).trim();
  const base = `http://127.0.0.1:${port}`;
  const abort = new AbortController();
  cleanup.push(() => abort.abort());
  const response = await fetch(`${base}/_studio/v1/events`, {
    headers: { 'x-openstudio-token': token },
    signal: abort.signal,
  });
  if (!response.body) throw new Error('Missing stream');
  const events: ChartEvent[] = [];
  const done = readChartEvents(response.body, (event) => events.push(event));
  await writeFile(
    join(folder, 'charts/created-outside.studio.json'),
    chartFixture('created-outside').body,
  );
  await until('CLI chart event', () => events.length > 0);
  expect(events).toEqual([{ id: 'created-outside', revision: 1 }]);
  child.kill('SIGTERM');
  expect(await exited).toEqual({ code: 0, signal: null });
  await done;
  expect({ stdout: stdout.split('\n'), stderr, events }).toEqual({
    stdout: [
      `OpenStudio ${APP_VERSION}, local mode`,
      `Charts   ${join(await realpath(folder), 'charts')} (1 chart)`,
      `Editor   ${base}/`,
      'Only this computer can connect. Press Ctrl+C to stop.',
      '',
    ],
    stderr: '',
    events: [{ id: 'created-outside', revision: 1 }],
  });
  await expect(readFile(join(folder, '.openstudio/lock'), 'utf8')).rejects.toMatchObject({
    code: 'ENOENT',
  });
}, 10_000);
