/** Checks the real command's negotiation, authenticated HTTP hop and shutdown on EOF. */
import { expect, onTestFinished, test } from 'bun:test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import {
  killServers,
  leave,
  lockOf,
  unrelatedProcess,
} from '../background/background.test-support';
import { TOOL_NAMES } from '../helpers/mcp-client';
import { processHarness } from '../helpers/process';
import { configured } from './stdio.test-support';

const main = resolve(import.meta.dirname, '../../src/main.ts');

test('the SDK negotiates roots and closing stdin leaves the token server running', async () => {
  const harness = processHarness();
  onTestFinished(() => harness.cleanup());
  const folder = await configured(await harness.temp());
  const server = await harness.startLocal(
    (port) => [
      process.execPath,
      main,
      'local',
      folder,
      '--port',
      String(port),
      '--token',
      '--no-open',
    ],
    folder,
    { ...process.env, OPENSTUDIO_ASSETS: resolve(import.meta.dirname, '../fixtures/assets') },
  );
  const client = new Client(
    { name: 'editor', version: '1' },
    { capabilities: { roots: { listChanged: true } } },
  );
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [main, 'mcp', '.'],
    stderr: 'pipe',
  });
  onTestFinished(() => client.close());
  const errors: Error[] = [];
  client.onerror = (error) => errors.push(error);
  client.setRequestHandler('roots/list', () => ({ roots: [{ uri: pathToFileURL(folder).href }] }));
  await client.connect(transport);
  expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual(TOOL_NAMES);
  const answer = await client.callTool({ name: 'list_charts', arguments: {} });
  expect({ content: answer.content, errors }).toEqual({
    content: [{ type: 'text', text: 'No charts in this folder.' }],
    errors: [],
  });
  const start = performance.now();
  await client.close();
  expect(performance.now() - start).toBeLessThan(1000);
  const health = await fetch(`http://127.0.0.1:${server.port}/_studio/v1/health`);
  expect(health.status).toBe(200);
  await health.body?.cancel();
}, 15_000);

test('closing stdin ends the command while a call still waits for its server', async () => {
  onTestFinished(killServers);
  const folder = await configured();
  // A server that has the folder but never answers keeps the call waiting for ten seconds.
  const pid = unrelatedProcess();
  await leave(folder, 'lock', lockOf(pid));
  await leave(folder, 'last-server.json', { pid, port: null });
  const client = new Client({ name: 'editor', version: '1' });
  onTestFinished(() => client.close());
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [main, 'mcp', folder],
      stderr: 'pipe',
    }),
  );
  const call = client.callTool({ name: 'list_charts', arguments: {} }).then(
    () => 'answered',
    () => 'dropped',
  );
  // The command handles calls in order, so an answered listing means the call before it began.
  await client.listTools();
  const start = performance.now();
  await client.close();
  expect(performance.now() - start).toBeLessThan(1000);
  expect(await call).toBe('dropped');
});
