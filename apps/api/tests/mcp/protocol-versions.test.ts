import { expect, test } from 'bun:test';
import { APP_VERSION } from '@openstudio/core/project-format/version';
import { ENVELOPE, mcpTestApp, TOOL_NAMES } from '../helpers/mcp-client';

const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05', '2024-10-07'];

test.each(versions)('negotiates %s and serves its tool calls', async (version) => {
  const { post } = mcpTestApp();
  const res = await post({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: version,
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0' },
    },
  });
  expect(res.status).toBe(200);
  expect(res.headers.get('mcp-session-id')).toBeNull();
  expect(await res.json()).toEqual({
    jsonrpc: '2.0',
    id: 1,
    result: {
      protocolVersion: version,
      capabilities: { tools: { listChanged: true } },
      serverInfo: { name: 'openstudio', version: APP_VERSION },
    },
  });
  const called = await post(
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_charts', arguments: {} } },
    { 'Mcp-Protocol-Version': version },
  );
  expect(called.status).toBe(200);
  expect(await called.json()).toEqual({
    jsonrpc: '2.0',
    id: 2,
    result: {
      content: [{ type: 'text', text: 'No charts in this folder.' }],
    },
  });
});

test('answers legacy traffic as application/json, not SSE', async () => {
  const res = await mcpTestApp().post(
    { jsonrpc: '2.0', id: 3, method: 'tools/list' },
    { 'Mcp-Protocol-Version': '2025-11-25' },
  );
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('application/json');
  const body = await res.json();
  expect(body.error).toBeUndefined();
  expect(Object.keys(body.result)).toEqual(['tools']);
  expect(body.result.tools.map((tool: { name: string }) => tool.name)).toEqual(TOOL_NAMES);
});

test('modern server/discover reports identity and the modern revision', async () => {
  const res = await mcpTestApp().post(
    { jsonrpc: '2.0', id: 6, method: 'server/discover', params: { _meta: ENVELOPE } },
    { 'Mcp-Protocol-Version': '2026-07-28', 'Mcp-Method': 'server/discover' },
  );
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.error).toBeUndefined();
  expect(body.result.supportedVersions).toEqual(['2026-07-28']);
  expect(body.result._meta).toEqual({
    'io.modelcontextprotocol/serverInfo': { name: 'openstudio', version: APP_VERSION },
  });
});

test('both eras expose the identical tools without legacy cache fields', async () => {
  const { post } = mcpTestApp();
  const legacy = await (
    await post(
      { jsonrpc: '2.0', id: 8, method: 'tools/list' },
      { 'Mcp-Protocol-Version': '2025-11-25' },
    )
  ).json();
  const modern = await (
    await post(
      { jsonrpc: '2.0', id: 9, method: 'tools/list', params: { _meta: ENVELOPE } },
      { 'Mcp-Protocol-Version': '2026-07-28', 'Mcp-Method': 'tools/list' },
    )
  ).json();
  expect(legacy.result).toEqual({ tools: modern.result.tools });
  expect(modern.result.tools.map((tool: { name: string }) => tool.name)).toEqual(TOOL_NAMES);
});
