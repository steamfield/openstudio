import { expect, test } from 'bun:test';
import { MCP_HEADERS, mcpTestApp, TOOL_NAMES } from '../helpers/mcp-client';

// Exact-origin rejection is added in guards.ts by the transport and tooling lane.
test.each([
  undefined,
  'http://127.0.0.1',
])('serves a native or same-origin client (%s)', async (origin) => {
  const headers = new Headers();
  if (origin) headers.set('Origin', origin);
  const res = await mcpTestApp().post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, headers);
  expect(res.status).toBe(200);
  expect((await res.json()).result.tools.map((tool: { name: string }) => tool.name)).toEqual(
    TOOL_NAMES,
  );
  expect([...res.headers.keys()].filter((name) => name.startsWith('access-control-'))).toEqual([]);
});

test('does not grant browser CORS preflights', async () => {
  const res = await mcpTestApp().app.request('/mcp', {
    method: 'OPTIONS',
    headers: {
      ...MCP_HEADERS,
      Origin: 'https://example.com',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type,mcp-protocol-version,mcp-method,mcp-name',
    },
  });
  expect(res.status).toBe(405);
  expect(await res.text()).toBe('');
  expect([...res.headers.keys()].filter((name) => name.startsWith('access-control-'))).toEqual([]);
});

test('rejects a non-loopback Host before MCP dispatch', async () => {
  const res = await mcpTestApp().post(
    { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    { host: 'example.com' },
  );
  expect(res.status).toBe(421);
  expect(await res.text()).toBe('');
});
