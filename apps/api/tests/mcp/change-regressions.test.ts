import { expect, test } from 'bun:test';
import { importDelimited } from '@openstudio/core/document';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { fixture } from '@openstudio/core/test/assistant-fixtures';
import { applyAndSave } from '../../src/mcp/change-tools';
import { saveChart } from '../../src/mcp/chart-target';
import { textResult, writeResult } from '../../src/mcp/results';
import { mcpClient, mcpTestApp } from '../helpers/mcp-client';

test('replacement refuses an absent mapped column even when the chart does not use it', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    const table = newChartFromText('year,value,Note\n2019,1,a\n2020,2,b');
    const chart = applyOperation(
      table,
      {
        name: 'chartType.choose',
        input: { type: 'line', assignment: { labels: ['year'], values: ['value'] } },
      },
      context,
    );
    if (!chart.ok) throw new Error(chart.message);
    await saveChart(context, 'chart-1', chart.project, { expectedRevision: null });
    const before = await store.get('chart-1');
    const result = await client.callTool({
      name: 'replace_data',
      arguments: {
        id: 'chart-1',
        csv: 'year,value\n2021,3\n2022,4',
        mapping: { Note: 'missing' },
      },
    });
    expect({ content: result.content, isError: result.isError }).toEqual({
      ...textResult('Map the replacement fields: Note.'),
      isError: true,
    });
    expect(await store.get('chart-1')).toEqual(before);
  } finally {
    await client.close();
  }
});

test('the saved batch retains each call label and target for subsequent editor feedback', async () => {
  const { context, store } = mcpTestApp();
  const initial = fixture('revenue');
  await saveChart(context, 'chart-1', initial, { expectedRevision: null });
  const calls = [
    { name: 'document.rename', input: { title: 'Updated revenue' } },
    { name: 'axis.setTitle', input: { axis: 'y', title: 'Sales' } },
  ] as const;
  const renamed = applyOperation(initial, calls[0], context);
  if (!renamed.ok) throw new Error(renamed.message);
  const titled = applyOperation(renamed.project, calls[1], context);
  if (!titled.ok) throw new Error(titled.message);
  expect(await applyAndSave(context, 'chart-1', calls)).toEqual({
    ok: true,
    revision: 2,
    project: titled.project,
    changes: [
      {
        operation: 'document.rename',
        label: 'Rename to “Updated revenue”',
        ref: { kind: 'chrome', key: 'title' },
      },
      {
        operation: 'axis.setTitle',
        label: 'Set the vertical axis title to “Sales”',
        ref: { kind: 'axis', axis: 'y' },
      },
    ],
  });
  const saved = await store.get('chart-1');
  if (!saved) throw new Error('Missing chart');
  expect(parseProject(saved.body)).toEqual(parseProject(serializeProject(titled.project)));
});

test('sparse replacement rows leave inherited property names empty', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const project = newChartFromText('place,toString\nNorth,A\nSouth,B');
    await saveChart(context, 'chart-1', project, {
      expectedRevision: null,
    });
    const expected = applyOperation(
      project,
      {
        name: 'data.replaceData',
        input: {
          imported: importDelimited('place,toString\nEast,C\nWest,'),
          mapping: { place: 'place', toString: 'toString' },
        },
      },
      context,
    );
    if (!expected.ok) throw new Error(expected.message);
    const result = await client.callTool({
      name: 'replace_data',
      arguments: {
        id: 'chart-1',
        rows: [{ place: 'East', toString: 'C' }, { place: 'West' }],
        image: false,
      },
    });
    expect({ content: result.content, isError: result.isError }).toEqual({
      ...writeResult(context, {
        id: 'chart-1',
        revision: 2,
        labels: ['Replace data'],
        project: expected.project,
      }),
      isError: undefined,
    });
    const computed = await client.callTool({
      name: 'compute_rows',
      arguments: { id: 'chart-1', transforms: [] },
    });
    expect({ content: computed.content, isError: computed.isError }).toEqual({
      ...textResult(
        JSON.stringify({
          columns: ['place', 'toString'],
          rows: [
            { place: 'East', toString: 'C' },
            { place: 'West', toString: null },
          ],
          totalRows: 2,
          truncated: false,
        }),
      ),
      isError: undefined,
    });
  } finally {
    await client.close();
  }
});

test.each([
  [2300, 'x'],
  [2000, 'é'.repeat(300)],
] as const)('sparse replacement rows refuse excessive CSV expansion without a write %#', async (count, value) => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    const before = await store.get('chart-1');
    const rows = Array.from({ length: count }, (_, index) => ({ [`column${index}`]: value }));
    const result = await client.callTool({
      name: 'replace_data',
      arguments: { id: 'chart-1', rows },
    });
    expect({ content: result.content, isError: result.isError }).toEqual({
      ...textResult(
        'Replacement rows expand beyond the 5 MB import limit. Use fewer columns or rows.',
      ),
      isError: true,
    });
    expect(await store.get('chart-1')).toEqual(before);
  } finally {
    await client.close();
  }
});

test.each([
  'place;region;label',
  'place\tlabel',
])('rows replacement preserves the heading %j through delimiter detection', async (field) => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const project = newChartFromText(`"${field}",value\nNorth,1\nSouth,2`);
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const expected = applyOperation(
      project,
      {
        name: 'data.replaceData',
        input: {
          imported: importDelimited(`"${field}",value\nEast,3\nWest,4`),
          mapping: { [field]: field, value: 'value' },
        },
      },
      context,
    );
    if (!expected.ok) throw new Error(expected.message);
    const rows = [
      { [field]: 'East', value: 3 },
      { [field]: 'West', value: 4 },
    ];
    const result = await client.callTool({
      name: 'replace_data',
      arguments: { id: 'chart-1', rows, image: false },
    });
    expect({ content: result.content, isError: result.isError }).toEqual({
      ...writeResult(context, {
        id: 'chart-1',
        revision: 2,
        labels: ['Replace data'],
        project: expected.project,
      }),
      isError: undefined,
    });
    const computed = await client.callTool({
      name: 'compute_rows',
      arguments: { id: 'chart-1', transforms: [], columns: [field, 'value'] },
    });
    expect({ content: computed.content, isError: computed.isError }).toEqual({
      ...textResult(
        JSON.stringify({ columns: [field, 'value'], rows, totalRows: 2, truncated: false }),
      ),
      isError: undefined,
    });
  } finally {
    await client.close();
  }
});
