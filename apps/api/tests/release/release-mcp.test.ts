/** The compiled binary exposes the MCP tools outside the checkout. */
import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import { chmod, copyFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { processHarness } from '../helpers/process';

const root = resolve(import.meta.dirname, '../../../..');
const api = join(root, 'apps/api');
const harness = processHarness();
afterEach(harness.cleanup);
afterAll(harness.cleanup);
beforeAll(async () => {
  if (process.env.OPENSTUDIO_BINARY) return;
  const built = await harness.command(
    [process.execPath, 'run', '--cwd', api, 'build', '--', '--compile'],
    root,
  );
  expect(built.status).toBe(0);
}, 120_000);

test('the packed binary lists the authoring and project management tools', async () => {
  const folder = await harness.temp();
  const binary = join(folder, 'openstudio');
  await copyFile(
    process.env.OPENSTUDIO_BINARY ??
      join(api, 'dist', `openstudio-${process.platform}-${process.arch}`),
    binary,
  );
  await chmod(binary, 0o755);
  const env = { ...process.env };
  delete env.OPENSTUDIO_ASSETS;
  delete env.OPENSTUDIO_DOCKER;
  const server = await harness.startLocal(
    (port) => [binary, 'local', join(folder, 'charts'), '--port', String(port), '--no-open'],
    folder,
    env,
  );
  const client = new Client(
    { name: 'release-test', version: '1' },
    { versionNegotiation: { mode: { pin: '2026-07-28' } } },
  );
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.port}/mcp`)),
  );
  try {
    expect((await client.listTools()).tools.map((tool) => tool.name).sort()).toEqual([
      'change_chart',
      'check_chart',
      'compute_rows',
      'create_chart',
      'create_project',
      'delete_project',
      'duplicate_chart',
      'list_chart_types',
      'list_charts',
      'list_operations',
      'list_projects',
      'move_charts',
      'read_chart',
      'render_chart',
      'replace_data',
      'update_project',
    ]);
  } finally {
    await client.close();
  }
}, 30_000);
