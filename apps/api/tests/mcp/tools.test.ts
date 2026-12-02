import { expect, test } from 'bun:test';
import { z } from '@hono/zod-openapi';
import { parseComputeInput } from '@openstudio/core/assistant/compute';
import { textResult } from '../../src/mcp/results';
import { MCP_TOOLS, type McpTool, runTool } from '../../src/mcp/tools';
import { mcpClient, mcpTestApp } from '../helpers/mcp-client';

function booleanItemPaths(value: unknown, path: string): string[] {
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) => {
    const next = `${path}.${key}`;
    if (key === 'items' && typeof child === 'boolean') return [next];
    return booleanItemPaths(child, next);
  });
}

test('published tool arrays use portable object item schemas', () => {
  const problems = MCP_TOOLS.flatMap((tool) =>
    booleanItemPaths(z.toJSONSchema(tool.inputSchema), tool.name),
  );
  expect(problems).toEqual([]);
});

test('computation schema accepts the core window sort default', () => {
  const input = {
    transforms: [
      { window: [{ op: 'cumsum', field: 'value', as: 'running' }], sort: [{ field: 'date' }] },
    ],
  };
  expect(parseComputeInput(input)).toEqual({
    transforms: [
      {
        window: [{ op: 'cumsum', field: 'value', as: 'running' }],
        sort: [{ field: 'date' }],
        groupby: undefined,
      },
    ],
  });
  const tool = MCP_TOOLS.find(({ name }) => name === 'compute_rows');
  if (!tool) throw new Error('Missing compute_rows tool.');
  expect<unknown>(tool.inputSchema.safeParse(input)).toEqual({ success: true, data: input });
});

function schemaFor(name: string) {
  const tool = MCP_TOOLS.find((tool) => tool.name === name);
  if (!tool) throw new Error(`Missing ${name} tool.`);
  return tool.inputSchema;
}

test.each(['create_chart', 'replace_data'])('%s accepts exactly one of csv or rows', (name) => {
  const schema = schemaFor(name);
  for (const input of [
    { csv: 'region,value\nNorth,12' },
    { rows: [{ region: 'North', value: 12 }] },
  ])
    expect<unknown>(schema.safeParse(input)).toEqual({ success: true, data: input });
  for (const input of [{}, { csv: 'region,value\nNorth,12', rows: [] }]) {
    const parsed = schema.safeParse(input);
    expect(parsed.success).toBe(false);
    if (!parsed.success)
      expect(parsed.error.issues.map(({ message }) => message)).toEqual([
        'Supply exactly one of csv or rows.',
      ]);
  }
});

test('list_charts accepts the planned title query', () => {
  expect<unknown>(schemaFor('list_charts').safeParse({ query: 'Revenue' })).toEqual({
    success: true,
    data: { query: 'Revenue' },
  });
});

test('change_chart accepts operation calls under operations', () => {
  const input = { operations: [{ name: 'chrome.setTitle', input: { text: 'Revenue' } }] };
  expect<unknown>(schemaFor('change_chart').safeParse(input)).toEqual({
    success: true,
    data: input,
  });
});

test.each([
  'change_chart',
  'replace_data',
])('%s requires a positive safe revision when supplied', (name) => {
  const schema = schemaFor(name);
  const valid =
    name === 'change_chart'
      ? { operations: [{ name: 'chrome.setTitle', input: { text: 'Revenue' } }] }
      : { csv: 'value\n12' };
  expect<unknown>(schema.safeParse({ ...valid, revision: 1 })).toEqual({
    success: true,
    data: { ...valid, revision: 1 },
  });
  for (const revision of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])
    expect(schema.safeParse({ ...valid, revision }).success).toBe(false);
});

test('successful tool calls log outcome and text/image sizes without arguments', async () => {
  const { context, records } = mcpTestApp();
  const result = {
    content: [
      { type: 'text' as const, text: 'Drawn' },
      { type: 'image' as const, data: 'AQIDBA==', mimeType: 'image/png' },
    ],
  };
  const tool: McpTool = {
    name: 'example',
    description: 'Example.',
    inputSchema: z.strictObject({}),
    handler: async () => result,
  };
  expect(
    await runTool(
      tool,
      { id: 'chart-1', data: 'private rows' },
      { ...context, era: 'modern', requestId: 'request-1' },
    ),
  ).toEqual(result);
  expect(records).toEqual([
    {
      time: expect.any(String),
      level: 'info',
      msg: 'mcp.tool',
      event: 'mcp.tool',
      requestId: 'request-1',
      tool: 'example',
      client: 'An agent',
      era: 'modern',
      chartId: 'chart-1',
      outcome: 'ok',
      durationMs: expect.any(Number),
      resultChars: 5,
      imageBytes: 4,
    },
  ]);
});

test.each(['x', '界'])('argument logging is opt-in and cut to 4 KiB (%s)', async (letter) => {
  const { context, records } = mcpTestApp({ logArgs: true });
  const input = { data: letter.repeat(5000) };
  const tool: McpTool = {
    name: 'example',
    description: 'Example.',
    inputSchema: z.strictObject({}),
    handler: async () => textResult('OK'),
  };
  await runTool(tool, input, { ...context, era: 'legacy' });
  expect(records).toEqual([
    {
      time: expect.any(String),
      level: 'info',
      msg: 'mcp.tool',
      event: 'mcp.tool',
      tool: 'example',
      client: 'An agent',
      era: 'legacy',
      chartId: null,
      outcome: 'ok',
      durationMs: expect.any(Number),
      resultChars: 2,
      imageBytes: 0,
      arguments: letter === 'x' ? `{"data":"${'x'.repeat(4087)}` : `{"data":"${'界'.repeat(1362)}`,
    },
  ]);
});

test('app option enables argument logging on the registered tool path', async () => {
  const { client, records } = await mcpClient({ era: 'modern', logArgs: true });
  try {
    await client.callTool({ name: 'list_charts', arguments: { query: 'Revenue' } });
    expect(
      records.filter((record) => record.event === 'mcp.tool').map((record) => record.arguments),
    ).toEqual(['{"query":"Revenue"}']);
  } finally {
    await client.close();
  }
});
