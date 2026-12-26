/** MCP availability and bearer authentication across the container boundary. */

import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { processHarness } from '../helpers/process';

const root = resolve(import.meta.dirname, '../../../..');
const harness = processHarness();
const image = `openstudio-mcp-test:${randomUUID()}`;
const containers: string[] = [];
let built = false;
const platform =
  process.env.OPENSTUDIO_DOCKER_PLATFORM ?? `linux/${process.arch === 'arm64' ? 'arm64' : 'amd64'}`;
async function docker(...args: string[]) {
  const result = await harness.command(['docker', ...args], root);
  if (result.status !== 0)
    throw new Error(`docker ${args[0]} failed: ${result.stderr}\n${result.stdout}`);
  return result.stdout;
}
beforeAll(async () => {
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  await docker(
    'build',
    '--platform',
    platform,
    '--build-arg',
    `BUN_VERSION=${manifest.packageManager.slice(4)}`,
    '-t',
    image,
    '.',
  );
  built = true;
}, 300_000);
afterEach(async () => {
  try {
    for (const container of containers.splice(0)) await docker('rm', '-fv', container);
  } finally {
    await harness.cleanup();
  }
});
afterAll(async () => {
  try {
    if (built) await docker('image', 'rm', image);
  } finally {
    await harness.cleanup();
  }
});
async function run(token: boolean) {
  const uid = process.getuid?.();
  const gid = process.getgid?.();
  if (uid === undefined || gid === undefined)
    throw new Error('Docker tests require a Unix uid and gid.');
  const folder = await harness.temp();
  const port = await harness.freePort();
  const name = `openstudio-mcp-${randomUUID()}`;
  containers.push(name);
  await docker(
    'run',
    '--platform',
    platform,
    '-d',
    '--name',
    name,
    '--user',
    `${uid}:${gid}`,
    '-p',
    `127.0.0.1:${port}:6170`,
    '-v',
    `${folder}:/data`,
    image,
    ...(token ? ['local', '/data', '--host', '0.0.0.0', '--no-open', '--token'] : []),
  );
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const state = (
      await docker('inspect', '--format', '{{.State.Status}} {{.State.Health.Status}}', name)
    ).trim();
    if (state === 'running healthy') return { origin: `http://127.0.0.1:${port}`, folder };
    if (!state.startsWith('running '))
      throw new Error(`Container stopped: ${state}\n${await docker('logs', name)}`);
    await delay(200);
  }
  throw new Error(`Container health timed out after 60 seconds: ${await docker('logs', name)}`);
}
const initialize = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'docker-test', version: '1' },
  },
});
async function post(origin: string, token?: string) {
  return fetch(`${origin}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: initialize,
  });
}
test('the default container does not mount MCP', async () => {
  const { origin } = await run(false);
  const response = await post(origin);
  expect(response.status).toBe(404);
}, 120_000);
test('the token container requires a bearer token for MCP initialize', async () => {
  const { origin, folder } = await run(true);
  const token = (await readFile(join(folder, '.openstudio/token'), 'utf8')).trim();
  const denied = await post(origin);
  expect(denied.status).toBe(403);
  const response = await post(origin, token);
  expect([response.status, await response.json()]).toEqual([
    200,
    {
      jsonrpc: '2.0',
      id: 1,
      result: {
        protocolVersion: '2025-11-25',
        capabilities: { tools: { listChanged: true } },
        serverInfo: { name: 'openstudio', version: APP_VERSION },
      },
    },
  ]);
}, 120_000);
