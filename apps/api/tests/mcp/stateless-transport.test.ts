import { expect, test } from 'bun:test';
import { z } from '@hono/zod-openapi';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { MCP_TOOLS } from '../../src/mcp/tools';
import {
  ENVELOPE,
  failingReadStore,
  MCP_HEADERS,
  mcpClient,
  mcpTestApp,
  TOOL_NAMES,
} from '../helpers/mcp-client';

test.each(['modern', 'legacy'] as const)(
  '%s SDK client lists every tool and schema without a session',
  async (era) => {
    const { client, transport } = await mcpClient({ era });
    try {
      const result = await client.listTools();
      expect(result.tools.map(({ name }) => name)).toEqual(TOOL_NAMES);
      expect<unknown>(result.tools).toEqual(
        MCP_TOOLS.map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: z.toJSONSchema(tool.inputSchema),
        })),
      );
      expect(transport.sessionId).toBeUndefined();
    } finally {
      await client.close();
    }
  },
);

test('modern tools/list stands alone without initialize', async () => {
  const { post } = mcpTestApp();
  const res = await post(
    { jsonrpc: '2.0', id: 7, method: 'tools/list', params: { _meta: ENVELOPE } },
    {
      'Mcp-Protocol-Version': '2026-07-28',
      'Mcp-Method': 'tools/list',
    },
  );
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('application/json');
  expect(res.headers.get('mcp-session-id')).toBeNull();
  const body = await res.json();
  expect(body.error).toBeUndefined();
  expect({
    jsonrpc: body.jsonrpc,
    id: body.id,
    names: body.result.tools.map((tool: { name: string }) => tool.name),
  }).toEqual({ jsonrpc: '2.0', id: 7, names: TOOL_NAMES });
});

test('legacy initialize issues no session id and a stale session header is irrelevant', async () => {
  const { post } = mcpTestApp();
  const init = await post({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0' },
    },
  });
  expect(init.status).toBe(200);
  expect(init.headers.get('mcp-session-id')).toBeNull();
  const res = await post(
    { jsonrpc: '2.0', id: 9, method: 'tools/list' },
    { 'Mcp-Session-Id': 'expired' },
  );
  expect(res.status).toBe(200);
  expect(res.headers.get('mcp-session-id')).toBeNull();
  expect((await res.json()).result.tools.map((tool: { name: string }) => tool.name)).toEqual(
    TOOL_NAMES,
  );
});

test('successive requests and a fresh app return the same inventory', async () => {
  const { post } = mcpTestApp();
  const call = async (send: typeof post) => {
    const response = await send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    return response.json();
  };
  const first = await call(post);
  const rest = await Promise.all([call(post), call(post), call(mcpTestApp().post)]);
  expect(rest).toEqual([first, first, first]);
});

test.each(['GET', 'DELETE', 'PUT', 'PATCH'])(
  '%s is 405 without an event stream or session close',
  async (method) => {
    const { app } = mcpTestApp();
    const res = await app.request('/mcp', {
      method,
      headers: { ...MCP_HEADERS, 'Mcp-Session-Id': 'expired' },
    });
    expect(res.status).toBe(405);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.get('allow')).toBe('POST, OPTIONS');
    expect(await res.json()).toEqual({
      jsonrpc: '2.0',
      id: null,
      error: {
        code: -32000,
        message:
          'Method not allowed. This server is stateless: send requests as HTTP POST. There is no session to resume or terminate, and no server-initiated stream.',
      },
    });
  },
);

test('legacy requires both Accept types independently of statelessness', async () => {
  const res = await mcpTestApp().post(
    { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    { Accept: 'application/json' },
  );
  expect(res.status).toBe(406);
  expect(await res.json()).toEqual({
    jsonrpc: '2.0',
    id: null,
    error: {
      code: -32000,
      message: 'Not Acceptable: Client must accept both application/json and text/event-stream',
    },
  });
});

test.each(['modern', 'legacy'] as const)(
  '%s thrown handler is a tool error, never a protocol error',
  async (era) => {
    const { client, records } = await mcpClient({ era, store: failingReadStore() });
    try {
      expect(await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } })).toEqual({
        ...(era === 'modern'
          ? {
              _meta: {
                'io.modelcontextprotocol/serverInfo': { name: 'openstudio', version: APP_VERSION },
              },
            }
          : {}),
        content: [
          {
            type: 'text',
            text: 'OpenStudio could not finish that. The server log has the details.',
          },
        ],
        isError: true,
      });
      const calls = records.filter((record) => record.event === 'mcp.tool');
      expect(calls).toEqual([
        {
          level: 'info',
          time: expect.any(String),
          msg: 'mcp.tool',
          event: 'mcp.tool',
          requestId: expect.any(String),
          tool: 'read_chart',
          client: era === 'modern' ? 'test' : 'An agent',
          era,
          chartId: null,
          revisionBefore: null,
          revisionAfter: null,
          outcome: 'error',
          error: 'OpenStudio could not finish that. The server log has the details.',
          durationMs: expect.any(Number),
          resultChars: 65,
          imageBytes: 0,
        },
      ]);
      expect(records.filter((record) => record.level === 'error')).toEqual([
        {
          level: 'error',
          time: expect.any(String),
          requestId: expect.any(String),
          msg: 'MCP tool failed',
          cause: {
            type: 'Error',
            message: 'Injected store read failure',
            stack: expect.any(String),
          },
        },
      ]);
      expect(records.filter((record) => record.msg === 'MCP protocol error')).toEqual([]);
    } finally {
      await client.close();
    }
  },
);

test('unknown tools remain protocol errors and invalid schemas are refused by the SDK', async () => {
  const { post } = mcpTestApp();
  const unknown = await post({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'missing', arguments: {} },
  });
  expect(await unknown.json()).toEqual({
    jsonrpc: '2.0',
    id: 1,
    error: { code: -32602, message: 'Tool missing not found' },
  });
  for (const { params, message } of [
    {
      params: { name: 'render_chart', arguments: { format: 'jpeg' } },
      message: 'format: Invalid option: expected one of "png"|"svg"',
    },
    {
      params: { name: 'list_charts', arguments: { query: 42 } },
      message: 'query: Invalid input: expected string, received number',
    },
    {
      params: { name: 'create_chart', arguments: {} },
      message: 'Supply exactly one of csv, rows, columnar or spec.',
    },
  ]) {
    const res = await post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params });
    expect(await res.json()).toEqual({
      jsonrpc: '2.0',
      id: 1,
      result: {
        isError: true,
        content: [
          {
            type: 'text',
            text: `Input validation error: Invalid arguments for tool ${params.name}: ${message}`,
          },
        ],
      },
    });
  }
});
