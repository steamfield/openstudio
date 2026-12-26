/** Exercises tool discovery, checkout changes and the lifetime of a folder connection. */
import { expect, test } from 'bun:test';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from '@hono/zod-openapi';
import { ServerStartError } from '../../src/background/ensure';
import { MCP_TOOLS } from '../../src/mcp/tools';
import { tempFolder } from '../helpers/temp-folder';
import { configured, refused, session } from './stdio.test-support';

test('listing tools starts nothing and adds dataFile only to the two data inputs', async () => {
  const { client, starts, lookups } = await session({ roots: [] });
  const { tools } = await client.listTools();
  expect(tools.map((tool) => tool.name)).toEqual(MCP_TOOLS.map((tool) => tool.name));
  for (const [index, tool] of tools.entries()) {
    const http = MCP_TOOLS[index];
    const schema = z.toJSONSchema(http.inputSchema);
    if (tool.name !== 'create_chart' && tool.name !== 'replace_data') {
      expect<unknown>(tool).toEqual({
        name: http.name,
        description: http.description,
        inputSchema: schema,
      });
      continue;
    }
    const properties = tool.inputSchema.properties ?? {};
    expect(Object.keys(properties)).toEqual([...Object.keys(schema.properties ?? {}), 'dataFile']);
    const names = properties.spec
      ? ['csv', 'rows', 'columnar', 'spec']
      : ['csv', 'rows', 'columnar'];
    for (const key of [...names, 'dataFile']) {
      expect(properties[key]).toMatchObject({
        description: expect.stringContaining(
          `Supply exactly one of ${names.join(', ')} or dataFile.`,
        ),
      });
    }
  }
  expect({ starts, lookups: lookups() }).toEqual({ starts: [], lookups: 0 });
});

test('a client entering a worktree changes the first root for the next call', async () => {
  const main = tempFolder('main-');
  const work = tempFolder('work tree-');
  await mkdir(join(main, '.git'));
  await writeFile(join(work, '.git'), 'gitdir: elsewhere');
  for (const root of [main, work]) {
    await mkdir(join(root, 'blog'));
    await configured(join(root, 'charts'));
  }
  const roots = [join(main, 'blog'), work];
  const { client, starts, lookups, call } = await session({ roots, argument: 'charts' });
  await Promise.all([call('list_charts'), call('list_charts')]);
  roots[0] = join(work, 'blog');
  await client.sendRootsListChanged();
  await call('list_charts');
  expect({ folders: [...new Set(starts)], lookups: lookups() }).toEqual({
    folders: [join(main, 'charts'), join(work, 'charts')],
    lookups: 2,
  });
});

test('an absent folder below the cwd checkout is refused without creating it', async () => {
  const root = tempFolder('absent-');
  const cwd = join(root, 'blog');
  await mkdir(cwd);
  await mkdir(join(root, '.git'));
  const { starts, call } = await session({ cwd, argument: 'charts' });
  expect(await call('list_charts')).toEqual(
    refused(`No openstudio.json in ${join(root, 'charts')}. Run openstudio init there.`),
  );
  expect({ starts, files: (await readdir(root)).sort() }).toEqual({
    starts: [],
    files: ['.git', 'blog'],
  });
});

test('absolute folders bypass roots and reuse one authenticated attachment with minute beats', async () => {
  const folder = await configured();
  await mkdir(join(folder, '.openstudio'));
  await writeFile(join(folder, '.openstudio', 'token'), 'test-token\n');
  const { call, lookups, starts, beats, timers, requests, records, errors } = await session({
    argument: folder,
    roots: [],
  });
  const answer = await call('list_charts');
  expect(answer.content).toEqual([{ type: 'text', text: 'No charts in this folder.' }]);
  await call('list_charts', { query: 'Rain' });
  expect(timers.map((timer) => timer.delay)).toEqual([60_000]);
  timers[0].callback();
  expect({
    starts,
    beats,
    lookups: lookups(),
    requests,
    errors,
    clients: records.filter((r) => r.event === 'mcp.tool').map((r) => r.client),
  }).toEqual({
    starts: [folder, folder],
    beats: [folder, folder],
    lookups: 0,
    errors: [],
    requests: [{}, { query: 'Rain' }].map((args) => ({
      name: 'list_charts',
      arguments: args,
      token: 'Bearer test-token',
    })),
    clients: ['Test Editor', 'Test Editor'],
  });
});

test("a call after the folder's server moved goes to the new address, and so do the beats", async () => {
  const beats: string[] = [];
  const asked: string[] = [];
  const moves = [
    { url: 'http://127.0.0.1:6170', pid: 1 },
    { url: 'http://127.0.0.1:6171', pid: 2 },
  ];
  const { call, timers } = await session({
    overrides: {
      async ensureServer(folder) {
        const server = moves.shift() ?? { url: 'http://127.0.0.1:6171', pid: 2 };
        return { ...server, folder, version: '', build: '', started: false, startedBy: 'agent' };
      },
      attach: ({ url }) => ({
        async beat() {
          beats.push(url);
        },
      }),
      fetch: Object.assign(
        async (input: Parameters<typeof fetch>[0]) => {
          asked.push(String(input));
          return Response.json({ jsonrpc: '2.0', id: 1, result: { content: [] } });
        },
        { preconnect: fetch.preconnect },
      ),
    },
  });
  await call('create_chart');
  await call('create_chart');
  await call('create_chart');
  expect({ asked, beats, timers: timers.length }).toEqual({
    asked: ['6170', '6171', '6171'].map((port) => `http://127.0.0.1:${port}/mcp`),
    beats: ['http://127.0.0.1:6170', 'http://127.0.0.1:6171'],
    timers: 2,
  });
});

// Lose the reply after the app handled the request, including any save it made.
function loseReplies(count: number): typeof fetch {
  return Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const reply = await fetch(input, init);
      if (count-- > 0) {
        await reply.body?.cancel();
        throw new TypeError('Connection lost');
      }
      return reply;
    },
    { preconnect: fetch.preconnect },
  );
}

test('a dropped read rejoins once and returns the retried answer', async () => {
  const { cwd, call, requests, starts } = await session({ overrides: { fetch: loseReplies(1) } });
  expect((await call('list_charts')).content).toEqual([
    { type: 'text', text: 'No charts in this folder.' },
  ]);
  expect({ starts, requests }).toEqual({
    starts: [cwd, cwd],
    requests: Array(2).fill({ name: 'list_charts', arguments: {}, token: null }),
  });
});

test('two dropped replies stop the read after the one retry', async () => {
  const { cwd, call, requests, starts } = await session({ overrides: { fetch: loseReplies(2) } });
  expect(await call('list_charts')).toEqual(
    refused('The connection dropped again. Try the read again.'),
  );
  expect({ starts, requests }).toEqual({
    starts: [cwd, cwd],
    requests: Array(2).fill({ name: 'list_charts', arguments: {}, token: null }),
  });
});

test('a dropped write rejoins without replaying the saved chart', async () => {
  const { cwd, call, requests, starts, store } = await session({
    overrides: { fetch: loseReplies(1) },
  });
  const args = { csv: 'day,cost\nSun,3\nMon,5', type: 'table', image: false };
  expect(await call('create_chart', args)).toEqual(
    refused('The connection dropped. Read the chart before trying again.'),
  );
  expect({ starts, requests, ids: (await store.list()).map((chart) => chart.id) }).toEqual({
    starts: [cwd, cwd],
    requests: [{ name: 'create_chart', arguments: args, token: null }],
    ids: ['chart-1'],
  });
});

test('unknown tools reach HTTP unchanged and retain the protocol error', async () => {
  const { call, requests } = await session();
  const args = { dataFile: 'not a path', future: true };
  await expect(call('future_tool', args)).rejects.toMatchObject({ code: -32602 });
  expect(requests).toEqual([{ name: 'future_tool', arguments: args, token: null }]);
});

test('a failed startup is forgotten and an unexpected cause stays off the wire', async () => {
  let attempts = 0;
  const { call, errors, requests } = await session({
    overrides: {
      async ensureServer() {
        if (++attempts === 1) throw new ServerStartError('Update OpenStudio.');
        throw new Error('private detail', { cause: new TypeError('sensitive') });
      },
    },
  });
  expect(await call('list_charts')).toEqual(refused('Update OpenStudio.'));
  expect(await call('list_charts')).toEqual(
    refused('OpenStudio could not finish that. The server log has the details.'),
  );
  expect(requests).toEqual([]);
  expect(errors.map((line) => JSON.parse(line))).toEqual([
    expect.objectContaining({
      errorClass: 'Error',
      causeClass: 'TypeError',
      msg: 'unhandled error',
    }),
  ]);
  expect(errors.join('')).not.toMatch(/private detail|sensitive/);
});
