import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { type ChartEvent, readChartEvents } from '@openstudio/library/events';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { processHarness } from '../helpers/process';
import { until } from '../helpers/until';

const cleanup: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});

test('the CLI watches files and drains an open events stream on SIGTERM', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-events-cli-'));
  cleanup.push(() => rm(folder, { recursive: true, force: true }));
  const harness = processHarness();
  cleanup.push(() => harness.cleanup());
  const running = await harness.startLocal(
    (port) => ['bun', 'apps/api/src/main.ts', 'local', folder, '--port', String(port), '--no-open'],
    resolve(import.meta.dirname, '../../../..'),
    { ...process.env, OPENSTUDIO_ASSETS: resolve(import.meta.dirname, '../fixtures/assets') },
  );
  const { child, port } = running;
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
  expect([await running.exited, child.signalCode]).toEqual([0, null]);
  await done;
  expect({
    stdout: running.output().stdout.split('\n'),
    stderr: running.output().stderr,
    events,
  }).toEqual({
    stdout: [
      `OpenStudio ${APP_VERSION}, local mode`,
      `Charts   ${join(await realpath(folder), 'charts')} (1 chart)`,
      `Editor   ${base}/`,
      `MCP      ${base}/mcp`,
      `claude mcp add --transport http openstudio ${base}/mcp`,
      `Logs     ${join(await realpath(folder), '.openstudio/logs')}`,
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
