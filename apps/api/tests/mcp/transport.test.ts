/** Covers MCP transport details: client names, legacy requests, dev client tokens, log failures and usage refusals. */
import { expect, test } from 'bun:test';
import * as fs from 'node:fs';
import { realpath, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { multistream } from 'pino';
import { createApp } from '../../src/app';
import { parseLocalArgs, UsageError } from '../../src/cli/args';
import { startLines } from '../../src/cli/banner';
import { openLogFiles } from '../../src/log-files';
import { createLogger } from '../../src/logging';
import { clientName } from '../../src/mcp/client-name';
import { startServer } from '../../src/server';
import { ENVELOPE, failingReadStore, mcpTestApp, TOOL_NAMES } from '../helpers/mcp-client';
import { processHarness } from '../helpers/process';

const call = (meta: object) => ({
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/call',
  params: { name: 'list_charts', arguments: {}, _meta: meta },
});

test('modern client title and name are recorded per request', async () => {
  const { post, records } = mcpTestApp();
  for (const info of [
    { name: 'claude-code', title: 'Claude Code', version: '2.1.332' },
    { name: 'Example Client', version: '1.0' },
    { name: 'ignored', title: `  Multi\nline\t${'title '.repeat(30)}  `, version: '1.0' },
  ]) {
    const response = await post(call({ ...ENVELOPE, 'io.modelcontextprotocol/clientInfo': info }), {
      'Mcp-Protocol-Version': '2026-07-28',
      'Mcp-Method': 'tools/call',
      'Mcp-Name': 'list_charts',
    });
    expect(response.status).toBe(200);
    expect((await response.json()).result).toEqual({
      content: [{ type: 'text', text: 'No charts in this folder.' }],
      resultType: 'complete',
      _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'openstudio', version: APP_VERSION } },
    });
  }
  expect(
    records.filter((record) => record.event === 'mcp.tool').map((record) => record.client),
  ).toEqual([
    'Claude Code',
    'Example Client',
    `${`Multi line ${'title '.repeat(30)}`.trim().slice(0, 60)}…`,
  ]);
});

test('legacy user agents supply a per-request name and unknown clients fall back', async () => {
  const { post, records } = mcpTestApp();
  for (const agent of ['claude-code/2.1.332 (test)', 'unknown/1.0']) {
    const response = await post(
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'list_charts', arguments: {} },
      },
      { 'User-Agent': agent },
    );
    expect(response.status).toBe(200);
    expect((await response.json()).result).toEqual({
      content: [{ type: 'text', text: 'No charts in this folder.' }],
    });
  }
  expect(
    records.filter((record) => record.event === 'mcp.tool').map((record) => record.client),
  ).toEqual(['Claude Code', 'An agent']);
});

test('legacy GET on the localhost MCP endpoint is a method refusal without an editor redirect', async () => {
  const { app } = mcpTestApp();
  const response = await app.request('/mcp', {
    headers: { host: 'localhost:6171', 'MCP-Protocol-Version': '2025-11-25' },
  });
  expect([
    response.status,
    response.headers.get('allow'),
    response.headers.get('location'),
    await response.json(),
  ]).toEqual([
    405,
    'POST, OPTIONS',
    null,
    {
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message:
          'Method not allowed. This server is stateless: send requests as HTTP POST. There is no session to resume or terminate, and no server-initiated stream.',
      },
      id: null,
    },
  ]);
});

test('an explicit endpoint does not receive the default dev token', async () => {
  const harness = processHarness();
  const folder = await harness.temp();
  const preload = join(folder, 'token.ts');
  await writeFile(
    preload,
    `
    import fs from 'node:fs/promises';
    import { mock } from 'bun:test';
    const read = fs.readFile;
    mock.module('node:fs/promises', () => ({ ...fs, readFile: (...args) =>
      String(args[0]).endsWith('.openstudio/token')
        ? Promise.resolve('private-dev-token') : read(...args) }));
  `,
  );
  const fixture = mcpTestApp();
  const credentials = new Set<string | null>();
  const server = await startServer(
    {
      fetch: (request) => {
        credentials.add(request.headers.get('authorization'));
        return fixture.app.fetch(request);
      },
    },
    0,
  );
  try {
    const result = await harness.command(
      [
        process.execPath,
        '--preload',
        preload,
        resolve(import.meta.dirname, '../../scripts/mcp.ts'),
        'tools',
        '--url',
        `http://127.0.0.1:${server.port}/mcp`,
        '--era',
        'modern',
      ],
      process.cwd(),
    );
    expect({ ...result, credentials: [...credentials] }).toEqual({
      status: 0,
      stdout: `${TOOL_NAMES.join('\n')}\n`,
      stderr: '',
      credentials: [null],
    });
  } finally {
    await server.close();
    await harness.cleanup();
  }
});

test.each(['write', 'rotation'])(
  'a failed log %s preserves the tool result and reports each disabled file',
  async (failure) => {
    const harness = processHarness();
    const folder = await harness.temp();
    const errors: [string, unknown][] = [];
    const error = Object.assign(new Error('Injected disk failure'), { code: 'ENOSPC' });
    const logs = await openLogFiles(folder, {
      level: 'info',
      now: () => 0,
      maxBytes: failure === 'rotation' ? 1 : undefined,
      fs: {
        ...fs,
        writeSync:
          failure === 'write'
            ? () => {
                throw error;
              }
            : fs.writeSync,
        renameSync:
          failure === 'rotation'
            ? () => {
                throw error;
              }
            : fs.renameSync,
      },
      onError: (cause, name) => errors.push([name, cause]),
    });
    const fixture = mcpTestApp({ store: failingReadStore() });
    const app = createApp({
      mode: 'local',
      folder,
      token: 'token',
      version: 'test',
      assets: { dir: resolve(import.meta.dirname, '../fixtures/assets') },
      store: fixture.store,
      mcp: fixture.context,
      logger: createLogger('info', multistream(logs.streams)),
    });
    try {
      const results = [];
      for (let id = 1; id <= 2; id++) {
        const response = await app.request('/mcp', {
          method: 'POST',
          headers: {
            host: '127.0.0.1',
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
          },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id,
            method: 'tools/call',
            params: { name: 'list_charts', arguments: {} },
          }),
        });
        results.push([response.status, await response.json()]);
      }
      expect(results).toEqual(
        [1, 2].map((id) => [
          200,
          {
            jsonrpc: '2.0',
            id,
            result: {
              content: [
                {
                  type: 'text',
                  text: 'OpenStudio could not finish that. The server log has the details.',
                },
              ],
              isError: true,
            },
          },
        ]),
      );
      expect(
        errors.map(([name, cause]) => [name, cause instanceof Error ? cause.message : cause]),
      ).toEqual([
        ['server.log', 'Injected disk failure'],
        ['errors.log', 'Injected disk failure'],
        ['mcp.log', 'Injected disk failure'],
      ]);
    } finally {
      await logs.close();
      await harness.cleanup();
    }
  },
);

test('log flush failures exit through the stderr fallback without writing to closed logs', async () => {
  const harness = processHarness();
  const folder = await harness.temp();
  const preload = join(folder, 'sync-failure.ts');
  await writeFile(
    preload,
    `
    import fs from 'node:fs';
    import { mock } from 'bun:test';
    mock.module('node:fs', () => ({ ...fs, fsyncSync: () => { throw new Error('Injected flush failure'); } }));
  `,
  );
  try {
    const running = await harness.startLocal(
      (port) => [
        process.execPath,
        '--preload',
        preload,
        resolve(import.meta.dirname, '../helpers/redirected-provider-main.ts'),
        'local',
        join(folder, 'charts'),
        '--port',
        String(port),
        '--no-open',
      ],
      process.cwd(),
      {
        ...process.env,
        OPENSTUDIO_TEST_DISK_USED: '0.5',
        OPENSTUDIO_ASSETS: resolve(import.meta.dirname, '../fixtures/assets'),
      },
    );
    running.child.kill('SIGTERM');
    expect(await running.exited).toBe(1);
    const records = running
      .output()
      .stderr.trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    expect(records).toEqual([
      {
        level: 'error',
        time: expect.any(String),
        errorClass: 'AggregateError',
        stack: expect.any(String),
        msg: 'close failed',
      },
    ]);
    expect(running.output().stdout).toBe(
      `${startLines({ version: APP_VERSION, folder: await realpath(join(folder, 'charts')), charts: 0, port: running.port }).join('\n')}\n`,
    );
  } finally {
    await harness.cleanup();
  }
});

test('client names tolerate malformed metadata and empty titles without storing identity', () => {
  const request = new Request('http://127.0.0.1/mcp');
  const bodies: unknown[] = [
    null,
    { params: null },
    { params: { _meta: { 'io.modelcontextprotocol/clientInfo': 42 } } },
    {
      params: { _meta: { 'io.modelcontextprotocol/clientInfo': { title: ' ', name: 'Example' } } },
    },
    { params: { _meta: { 'io.modelcontextprotocol/clientInfo': { title: [], name: false } } } },
  ];
  expect(bodies.map((body) => clientName(request, body))).toEqual([
    'An agent',
    'An agent',
    'An agent',
    'Example',
    'An agent',
  ]);
});

test('an unknown file log level is a corrective usage refusal', () => {
  expect(() => parseLocalArgs(['local', '--log-level', 'verbose'], {})).toThrow(
    new UsageError(
      'Choose --log-level trace|debug|info|warn|error|fatal|silent. Use openstudio local [folder] [--port 6170].',
    ),
  );
});

test.each(['null', '[]'])(
  'dev client refuses non-object arguments %s before connecting',
  async (raw) => {
    const harness = processHarness();
    const result = await harness.command(
      [process.execPath, `${import.meta.dirname}/../../scripts/mcp.ts`, 'call', 'list_charts', raw],
      process.cwd(),
    );
    expect(result).toEqual({
      status: 2,
      stdout: '',
      stderr: "MCP client: Tool arguments must be a JSON object, such as '{}'.\n",
    });
  },
);
