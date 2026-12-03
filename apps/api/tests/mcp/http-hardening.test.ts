import { expect, test } from 'bun:test';
import { ENVELOPE, MCP_HEADERS, mcpTestApp } from '../helpers/mcp-client';

test('rejects a body over 4 MiB before parsing it', async () => {
  const { app, records } = mcpTestApp();
  const res = await app.request('/mcp', {
    method: 'POST',
    headers: MCP_HEADERS,
    body: 'x'.repeat(5 * 1024 * 1024),
  });
  expect(res.status).toBe(413);
  expect(await res.json()).toEqual({
    jsonrpc: '2.0',
    id: null,
    error: { code: -32000, message: 'Request body too large (maximum 4 MiB).' },
  });
  expect(records.filter((record) => record.level === 'warn' || record.level === 'error')).toEqual(
    [],
  );
});

test('malformed JSON returns a parse error and one warn record', async () => {
  const { app, records } = mcpTestApp();
  const res = await app.request('/mcp', { method: 'POST', headers: MCP_HEADERS, body: '{broken' });
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({
    jsonrpc: '2.0',
    id: null,
    error: { code: -32700, message: 'Parse error: Invalid JSON' },
  });
  expect(records.filter((record) => record.level === 'warn' || record.level === 'error')).toEqual([
    {
      level: 'warn',
      time: expect.any(String),
      msg: 'Malformed JSON-RPC request body',
      method: 'POST',
      path: '/mcp',
      err: expect.objectContaining({ type: 'SyntaxError' }),
    },
  ]);
});

test.each(['modern', 'legacy'])('%s reads the HTTP body once', async (era) => {
  const { app } = mcpTestApp();
  const modern = era === 'modern';
  const headers = new Headers(MCP_HEADERS);
  if (modern) {
    headers.set('Mcp-Protocol-Version', '2026-07-28');
    headers.set('Mcp-Method', 'tools/list');
  }
  const body = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/list',
    ...(modern ? { params: { _meta: ENVELOPE } } : {}),
  });
  let read = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (read) throw new Error('The body was read twice.');
      read = true;
      controller.enqueue(new TextEncoder().encode(body));
      controller.close();
    },
  });
  const res = await app.request(
    new Request('http://127.0.0.1/mcp', { method: 'POST', headers, body: stream }),
  );
  expect(res.status).toBe(200);
  expect((await res.json()).error).toBeUndefined();
});
