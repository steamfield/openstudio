import { expect, test } from 'bun:test';
import { ENVELOPE, mcpTestApp } from '../helpers/mcp-client';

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
      _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'openstudio', version: '0.1.0' } },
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
