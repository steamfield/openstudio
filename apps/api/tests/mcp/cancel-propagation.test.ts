import { expect, test } from 'bun:test';
import { z } from '@hono/zod-openapi';
import { textResult } from '../../src/mcp/results';
import { type McpTool, runTool } from '../../src/mcp/run';
import { ENVELOPE, MCP_HEADERS, mcpTestApp } from '../helpers/mcp-client';

// Scaffold handlers have no backend yet. Exercise the public tool boundary with
// a real abort signal; transport-to-tool cancellation is completed with handlers.
test.each([
  'modern',
  'legacy',
] as const)('%s tool context carries request cancellation to work in flight', async (era) => {
  const { context } = mcpTestApp();
  const inbound = new AbortController();
  const request = new Request('http://127.0.0.1/mcp', { signal: inbound.signal });
  let started: () => void = () => {
    throw new Error('Start signal not installed.');
  };
  const called = new Promise<void>((resolve) => {
    started = resolve;
  });
  const tool: McpTool = {
    name: 'abortable',
    description: 'Wait for cancellation.',
    inputSchema: z.strictObject({}),
    handler: async (_input, toolContext) => {
      const signal = toolContext.signal;
      if (!signal) throw new Error('Missing request signal.');
      const aborted = new Promise<void>((resolve) => {
        signal.addEventListener(
          'abort',
          () => {
            resolve();
          },
          { once: true },
        );
      });
      started();
      await aborted;
      return textResult(`Cancelled: ${signal.aborted}`);
    },
  };
  const response = runTool(tool, {}, { ...context, era, signal: request.signal });
  expect(await Promise.race([called.then(() => 'started'), response.then(() => 'finished')])).toBe(
    'started',
  );
  expect(request.signal.aborted).toBe(false);
  inbound.abort();
  expect(await response).toEqual(textResult('Cancelled: true'));
});

test.each([
  'modern',
  'legacy',
] as const)('%s already-cancelled HTTP request ends without duplicate tool errors', async (era) => {
  const { app, records } = mcpTestApp();
  const inbound = new AbortController();
  inbound.abort();
  const headers = new Headers(MCP_HEADERS);
  if (era === 'modern') {
    headers.set('Mcp-Protocol-Version', '2026-07-28');
    headers.set('Mcp-Method', 'tools/call');
    headers.set('Mcp-Name', 'list_charts');
  }
  const response = await app.request(
    new Request('http://127.0.0.1/mcp', {
      method: 'POST',
      headers,
      signal: inbound.signal,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'list_charts',
          arguments: {},
          ...(era === 'modern' ? { _meta: ENVELOPE } : {}),
        },
      }),
    }),
  );
  expect(response.status).toBe(era === 'modern' ? 499 : 200);
  if (era === 'modern') expect(await response.text()).toBe('');
  else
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
  expect(
    records.filter((record) => record.level === 'error').map(({ msg, cause }) => ({ msg, cause })),
  ).toEqual(
    era === 'modern'
      ? []
      : [
          {
            msg: 'MCP tool failed',
            cause: { type: 'Error', message: 'not implemented', stack: expect.any(String) },
          },
        ],
  );
  expect(
    records
      .filter((record) => record.event === 'mcp.tool')
      .map(({ tool, outcome }) => ({ tool, outcome })),
  ).toEqual([{ tool: 'list_charts', outcome: era === 'modern' ? 'rejected' : 'error' }]);
});
