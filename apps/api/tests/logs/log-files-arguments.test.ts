/** Covers opt-in argument logging in the log files and that bearer tokens are never written. */
import { afterEach, expect, test } from 'bun:test';
import { readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { until } from '../helpers/until';
import { folders, processes } from './log-files.test-support';

afterEach(async () => {
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});

afterEach(async () => processes.cleanup());

test('argument logging is opt-in and limits its preview to 4 KiB', async () => {
  const root = resolve(import.meta.dirname, '../../../..');
  const folder = await processes.temp();
  const running = await processes.startLocal(
    (port) => [
      process.execPath,
      resolve(root, 'apps/api/src/main.ts'),
      'local',
      folder,
      '--port',
      String(port),
      '--no-open',
      '--log-mcp-args',
    ],
    root,
    { ...process.env, OPENSTUDIO_ASSETS: resolve(root, 'apps/api/tests/fixtures/assets') },
  );
  const response = await fetch(`http://127.0.0.1:${running.port}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'list_charts', arguments: { query: 'x'.repeat(5000) } },
    }),
  });
  expect(response.status).toBe(200);
  const path = join(folder, '.openstudio/logs/mcp.log');
  let contents = '';
  await until('argument log record', async () => {
    try {
      contents = await readFile(path, 'utf8');
      return contents.endsWith('\n');
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
      throw error;
    }
  });
  const records = contents
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  expect(records.map((record) => record.arguments)).toEqual([`{"query":"${'x'.repeat(4086)}`]);
});

test('argument logging never writes the actual bearer token', async () => {
  const root = resolve(import.meta.dirname, '../../../..');
  const folder = await processes.temp();
  const running = await processes.startLocal(
    (port) => [
      process.execPath,
      resolve(root, 'apps/api/src/main.ts'),
      'local',
      folder,
      '--port',
      String(port),
      '--no-open',
      '--token',
      '--log-mcp-args',
    ],
    root,
    { ...process.env, OPENSTUDIO_ASSETS: resolve(root, 'apps/api/tests/fixtures/assets') },
  );
  const token = await readFile(join(folder, '.openstudio/token'), 'utf8');
  const response = await fetch(`http://127.0.0.1:${running.port}/mcp`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'list_charts', arguments: { query: token } },
    }),
  });
  expect(response.status).toBe(200);
  const dir = join(folder, '.openstudio/logs');
  let contents = '';
  await until('argument-bearing record', async () => {
    try {
      contents = await readFile(join(dir, 'mcp.log'), 'utf8');
      return contents.endsWith('\n');
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
      throw error;
    }
  });
  expect(
    contents
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line).event),
  ).toEqual(['mcp.tool']);
  const logs = await Promise.all(
    ['server.log', 'errors.log', 'mcp.log'].map((name) => readFile(join(dir, name), 'utf8')),
  );
  expect(logs.map((log) => log.includes(token))).toEqual([false, false, false]);
});
