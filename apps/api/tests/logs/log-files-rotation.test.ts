/** Covers log file rotation at startup, on size and across restarts. */
import { afterEach, expect, test } from 'bun:test';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { openLogFiles } from '../../src/log-files';
import { tempFolder } from '../helpers/temp-folder';
import { processes } from './log-files.test-support';

afterEach(async () => processes.cleanup());

test('startup rotation retains exactly five generations of each log', async () => {
  const folder = tempFolder('openstudio-logs-');
  const names = ['server.log', 'errors.log', 'mcp.log'];
  for (let generation = 1; generation <= 7; generation++) {
    const logs = await openLogFiles(folder, { level: 'info', now: () => 100 });
    for (const { stream } of logs.streams)
      stream.write(`${JSON.stringify({ event: 'mcp.tool', generation })}\n`);
    await logs.close();
  }
  const logs = await openLogFiles(folder, { level: 'info', now: () => 100 });
  await logs.close();
  const dir = join(folder, '.openstudio/logs');
  expect((await readdir(dir)).sort()).toEqual(
    names
      .flatMap((name) => [
        name,
        ...Array.from({ length: 5 }, (_, index) => name.replace('.log', `.${index + 1}.log`)),
      ])
      .sort(),
  );
  for (const name of names) {
    expect(await readFile(join(dir, name), 'utf8')).toBe('');
    expect(
      await Promise.all(
        Array.from({ length: 5 }, (_, index) =>
          readFile(join(dir, name.replace('.log', `.${index + 1}.log`)), 'utf8'),
        ),
      ),
    ).toEqual(
      [7, 6, 5, 4, 3].map((generation) => `${JSON.stringify({ event: 'mcp.tool', generation })}\n`),
    );
  }
});

test('a write over the injected size limit rotates before writing the new record', async () => {
  const { openLogFiles } = await import('../../src/log-files');
  const { default: pino } = await import('pino');
  const folder = tempFolder('openstudio-log-size-');
  const { streams, close } = await openLogFiles(folder, {
    level: 'info',
    now: () => 100,
    maxBytes: 300,
  });
  const logger = pino({ base: undefined, timestamp: false }, pino.multistream(streams));
  logger.info({ event: 'mcp.tool', tool: 'first', payload: 'a'.repeat(180) }, 'mcp.tool');
  logger.info({ event: 'mcp.tool', tool: 'second', payload: 'b'.repeat(180) }, 'mcp.tool');
  await close();
  const dir = join(folder, '.openstudio/logs');
  for (const name of ['server', 'mcp']) {
    const previous = JSON.parse(await readFile(join(dir, `${name}.1.log`), 'utf8'));
    const current = JSON.parse(await readFile(join(dir, `${name}.log`), 'utf8'));
    expect([previous, current]).toEqual([
      { level: 30, event: 'mcp.tool', tool: 'first', payload: 'a'.repeat(180), msg: 'mcp.tool' },
      { level: 30, event: 'mcp.tool', tool: 'second', payload: 'b'.repeat(180), msg: 'mcp.tool' },
    ]);
  }
  const secondFolder = tempFolder('openstudio-log-warn-');
  const warnings = await openLogFiles(secondFolder, {
    level: 'info',
    now: () => 100,
    maxBytes: 300,
  });
  const warningLogger = pino(
    { base: undefined, timestamp: false },
    pino.multistream(warnings.streams),
  );
  warningLogger.warn({ payload: 'a'.repeat(180) }, 'first');
  warningLogger.error({ payload: 'b'.repeat(180) }, 'second');
  await warnings.close();
  const errors = join(secondFolder, '.openstudio/logs');
  expect([
    JSON.parse(await readFile(join(errors, 'errors.1.log'), 'utf8')),
    JSON.parse(await readFile(join(errors, 'errors.log'), 'utf8')),
  ]).toEqual([
    { level: 40, payload: 'a'.repeat(180), msg: 'first' },
    { level: 50, payload: 'b'.repeat(180), msg: 'second' },
  ]);
});

test('restarting the server preserves the previous run in the first generation', async () => {
  const root = resolve(import.meta.dirname, '../../../..');
  const folder = await processes.temp();
  const launch = (port: number) => [
    process.execPath,
    resolve(root, 'apps/api/src/main.ts'),
    'local',
    folder,
    '--port',
    String(port),
    '--no-open',
  ];
  const env = {
    ...process.env,
    OPENSTUDIO_ASSETS: resolve(root, 'apps/api/tests/fixtures/assets'),
  };
  const first = await processes.startLocal(launch, root, env);
  const response = await fetch(`http://127.0.0.1:${first.port}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'list_charts', arguments: { query: 'missing-log-chart' } },
    }),
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    jsonrpc: '2.0',
    id: 1,
    result: { content: [{ type: 'text', text: 'No charts match "missing-log-chart".' }] },
  });
  const malformed = await fetch(`http://127.0.0.1:${first.port}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: '{',
  });
  expect([malformed.status, await malformed.json()]).toEqual([
    400,
    { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: Invalid JSON' } },
  ]);
  first.child.kill('SIGTERM');
  expect(await first.exited).toBe(0);
  const dir = join(folder, '.openstudio/logs');
  const names = ['server', 'errors', 'mcp'];
  const before = await Promise.all(names.map((name) => readFile(join(dir, `${name}.log`), 'utf8')));
  expect(before.every((text) => text.length > 0)).toBe(true);
  await processes.startLocal(launch, root, env);
  expect(
    await Promise.all(names.map((name) => readFile(join(dir, `${name}.1.log`), 'utf8'))),
  ).toEqual(before);
});

test('the audit log keeps growing across restarts and rotates only by size', async () => {
  const folder = tempFolder('openstudio-audit-log-');
  const dir = join(folder, '.openstudio/logs');
  const line = (run: number) => `${JSON.stringify({ event: 'audit', run, pad: 'a'.repeat(80) })}\n`;
  for (const run of [1, 2, 3]) {
    const logs = await openLogFiles(folder, {
      level: 'silent',
      now: () => 100,
      maxBytes: 250,
      audit: true,
    });
    logs.audit?.write(line(run));
    await logs.close();
  }
  expect(await readFile(join(dir, 'audit.1.log'), 'utf8')).toBe(line(1) + line(2));
  expect(await readFile(join(dir, 'audit.log'), 'utf8')).toBe(line(3));
});
