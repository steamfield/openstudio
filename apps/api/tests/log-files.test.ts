import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { multistream } from 'pino';
import { createApp } from '../src/app';
import { openLogFiles } from '../src/log-files';
import { createLogger } from '../src/logging';
import { startServer } from '../src/server';
import { failingReadStore, mcpTestApp } from './helpers/mcp-client';
import { processHarness } from './helpers/process';
import { until } from './helpers/until';

function normalizeRecord(record: Record<string, unknown>): Record<string, unknown> {
  const normalized = { ...record };
  for (const key of ['time', 'pid', 'hostname', 'durationMs', 'requestId']) {
    if (key in normalized) {
      expect(typeof normalized[key]).toBe(
        key === 'pid' || key === 'durationMs' ? 'number' : 'string',
      );
      normalized[key] = `<${key}>`;
    }
  }
  return normalized;
}

const folders: string[] = [];
afterEach(async () => {
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});

test('startup rotation retains exactly five generations of each log', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-logs-'));
  folders.push(folder);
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

const processes = processHarness();
afterEach(async () => processes.cleanup());

test('server writes request, failure and tool records without token or arguments', async () => {
  const root = resolve(import.meta.dirname, '../../..');
  const folder = await processes.temp();
  const token = 'private-log-test-token';
  const logs = await openLogFiles(folder, { level: 'info', now: Date.now });
  const fixture = mcpTestApp({ store: failingReadStore() });
  const app = createApp({
    mode: 'local',
    folder,
    token,
    version: 'test',
    assets: { dir: resolve(root, 'apps/api/tests/fixtures/assets') },
    store: fixture.store,
    mcp: fixture.context,
    logger: createLogger('info', multistream(logs.streams)),
  });
  const running = await startServer(app, 0);
  try {
    const response = await fetch(`http://127.0.0.1:${running.port}/mcp`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'x-request-id': 'log-request-1',
        'MCP-Protocol-Version': '2025-11-25',
        'Mcp-Method': 'tools/call',
        'Mcp-Name': 'list_charts',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'list_charts', arguments: { query: token } },
      }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      jsonrpc: '2.0',
      id: 1,
      result: {
        content: [
          {
            type: 'text',
            text: 'OpenStudio could not finish that. The server log has the details.',
          },
        ],
        isError: true,
      },
    });
    const dir = join(folder, '.openstudio/logs');
    const files = ['server.log', 'errors.log', 'mcp.log'];
    await until('all three log files contain records', async () => {
      try {
        const lines = await Promise.all(files.map((file) => readFile(join(dir, file), 'utf8')));
        if (!lines.every((text) => text.endsWith('\n'))) return false;
        try {
          const parsed = lines.map((text) =>
            text
              .trim()
              .split('\n')
              .map((line) => JSON.parse(line)),
          );
          return (
            parsed[0].some((record) => record.msg === 'request') &&
            parsed[1].some((record) => record.msg === 'MCP tool failed') &&
            parsed[2].some((record) => record.event === 'mcp.tool')
          );
        } catch (error) {
          if (error instanceof SyntaxError) return false;
          throw error;
        }
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
        throw error;
      }
    });
    const contents = await Promise.all(files.map((file) => readFile(join(dir, file), 'utf8')));
    expect(contents.every((text) => !text.includes(token))).toBe(true);
    const records = contents.map((text) =>
      text
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line)),
    );
    const failure = {
      level: 'error',
      time: '<time>',
      requestId: '<requestId>',
      cause: { type: 'Error', message: 'Injected store read failure', stack: expect.any(String) },
      msg: 'MCP tool failed',
    };
    const tool = {
      level: 'info',
      time: '<time>',
      requestId: '<requestId>',
      event: 'mcp.tool',
      tool: 'list_charts',
      client: 'An agent',
      era: 'legacy',
      chartId: null,
      revisionBefore: null,
      revisionAfter: null,
      outcome: 'error',
      error: 'OpenStudio could not finish that. The server log has the details.',
      durationMs: '<durationMs>',
      resultChars: 'OpenStudio could not finish that. The server log has the details.'.length,
      imageBytes: 0,
      msg: 'mcp.tool',
    };
    const request = {
      level: 'info',
      time: '<time>',
      requestId: '<requestId>',
      method: 'POST',
      route: '/mcp',
      status: 200,
      durationMs: '<durationMs>',
      mcpProtocolVersion: '2025-11-25',
      mcpMethod: 'tools/call',
      mcpName: 'list_charts',
      msg: 'request',
    };
    expect(records.map((file) => file.map(normalizeRecord))).toEqual([
      [failure, tool, request],
      [failure],
      [tool],
    ]);
    const rejected = await fetch(`http://127.0.0.1:${running.port}/mcp`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-11-25',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'change_chart', arguments: { operations: 'nope' } },
      }),
    });
    expect(await rejected.json()).toEqual({
      jsonrpc: '2.0',
      id: 2,
      result: {
        isError: true,
        content: [
          {
            type: 'text',
            text: 'Input validation error: Invalid arguments for tool change_chart: operations: Invalid input: expected array, received string',
          },
        ],
      },
    });
    expect(
      (await readFile(join(dir, 'mcp.log'), 'utf8'))
        .trim()
        .split('\n')
        .map((line) => normalizeRecord(JSON.parse(line))),
    ).toEqual([
      tool,
      {
        level: 'info',
        time: '<time>',
        requestId: '<requestId>',
        event: 'mcp.tool',
        tool: 'change_chart',
        client: 'An agent',
        era: 'legacy',
        chartId: null,
        revisionBefore: null,
        revisionAfter: null,
        outcome: 'rejected',
        durationMs: '<durationMs>',
        resultChars: 0,
        imageBytes: 0,
        msg: 'mcp.tool',
      },
    ]);
  } finally {
    await running.close();
    await logs.close();
  }
});

test('argument logging is opt-in and limits its preview to 4 KiB', async () => {
  const root = resolve(import.meta.dirname, '../../..');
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

test('a write over the injected size limit rotates before writing the new record', async () => {
  const { openLogFiles } = await import('../src/log-files');
  const { default: pino } = await import('pino');
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-log-size-'));
  folders.push(folder);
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
  const secondFolder = await mkdtemp(join(tmpdir(), 'openstudio-log-warn-'));
  folders.push(secondFolder);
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

test('watcher failures from logFailure reach errors.log', async () => {
  const root = resolve(import.meta.dirname, '../../..');
  const folder = await processes.temp();
  await processes.startLocal(
    (port) => [
      process.execPath,
      resolve(root, 'apps/api/src/main.ts'),
      'local',
      folder,
      '--port',
      String(port),
      '--no-open',
    ],
    root,
    { ...process.env, OPENSTUDIO_ASSETS: resolve(root, 'apps/api/tests/fixtures/assets') },
  );
  await rm(join(folder, 'charts'), { recursive: true });
  const path = join(folder, '.openstudio/logs/errors.log');
  let contents = '';
  await until('watcher failure in errors.log', async () => {
    try {
      contents = await readFile(path, 'utf8');
      return contents.endsWith('\n') && contents.includes('chart watcher failed');
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
      throw error;
    }
  });
  const records = contents
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  expect(records.map((record) => [record.level, record.msg, record.errorClass])).toEqual([
    ['error', 'chart watcher failed', 'Error'],
  ]);
  expect(records[0].stack).toEqual(expect.any(String));
});

test('argument logging never writes the actual bearer token', async () => {
  const root = resolve(import.meta.dirname, '../../..');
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

test('restarting the server preserves the previous run in the first generation', async () => {
  const root = resolve(import.meta.dirname, '../../..');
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

test('file level is configurable while stderr still records warnings', async () => {
  const root = resolve(import.meta.dirname, '../../..');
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
      '--log-level',
      'error',
    ],
    root,
    { ...process.env, OPENSTUDIO_ASSETS: resolve(root, 'apps/api/tests/fixtures/assets') },
  );
  const response = await fetch(`http://127.0.0.1:${running.port}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: '{',
  });
  expect(response.status).toBe(400);
  const dir = join(folder, '.openstudio/logs');
  await until('warning in stderr and errors log', async () => {
    try {
      return (
        running.output().stderr.includes('Malformed JSON-RPC request body') &&
        (await readFile(join(dir, 'errors.log'), 'utf8')).includes(
          'Malformed JSON-RPC request body',
        )
      );
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
      throw error;
    }
  });
  const records = (text: string) =>
    text.trim()
      ? text
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line).msg)
      : [];
  expect(records(await readFile(join(dir, 'server.log'), 'utf8'))).toEqual([]);
  expect(records(await readFile(join(dir, 'errors.log'), 'utf8'))).toEqual([
    'Malformed JSON-RPC request body',
  ]);
  expect(records(running.output().stderr)).toEqual(['Malformed JSON-RPC request body']);
});
