/** Covers replace_data through change_chart: column mapping, dropped columns, CSV rows and refusals. */
import { expect, spyOn, test } from 'bun:test';
import { importDelimited } from '@openstudio/core/document';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject } from '@openstudio/core/project';
import { fixture } from '@openstudio/core/test/assistant-fixtures';
import { brokenFilterChart } from '@openstudio/core/test/fixtures/broken-recipe';
import { saveChart } from '../../src/mcp/chart-target';
import { textResult, writeResult } from '../../src/mcp/results';
import { mcpClient } from '../helpers/mcp-client';
import { clean, normalize } from './change-tools.test-support';

test.each([
  'modern',
  'legacy',
] as const)('%s replaces data using same-named columns', async (era) => {
  const { client, context, store } = await mcpClient({ era });
  let nextRow = 0;
  const random = spyOn(crypto, 'randomUUID').mockImplementation(
    () => `00000000-0000-4000-8000-${String(++nextRow).padStart(12, '0')}`,
  );
  try {
    const project = newChartFromText('place,value\nNorth,1\nSouth,2');
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const csv = 'place,value\nEast,3\nWest,4';
    nextRow = 0;
    const expected = applyOperation(
      project,
      {
        name: 'data.replaceData',
        input: { imported: importDelimited(csv), mapping: { place: 'place', value: 'value' } },
      },
      context,
    );
    if (!expected.ok) throw new Error(expected.message);
    nextRow = 0;
    const result = await client.callTool({
      name: 'replace_data',
      arguments: { id: 'chart-1', csv, image: false },
    });
    expect(clean(result)).toEqual(
      await writeResult(context, {
        id: 'chart-1',
        revision: 2,
        labels: [expected.label],
        notes: expected.notice ? [expected.notice] : [],
        project: expected.project,
      }),
    );
    const saved = await store.get('chart-1');
    if (!saved) throw new Error('Missing chart');
    expect(normalize(parseProject(saved.body))).toEqual(normalize(expected.project));
  } finally {
    random.mockRestore();
    await client.close();
  }
});

test('replace_data honors an explicit column mapping', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  let nextRow = 0;
  const random = spyOn(crypto, 'randomUUID').mockImplementation(
    () => `00000000-0000-4000-8000-${String(++nextRow).padStart(12, '0')}`,
  );
  try {
    const project = newChartFromText('place,value\nNorth,1\nSouth,2');
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const csv = 'region,amount\nEast,3\nWest,4';
    const mapping = { place: 'region', value: 'amount' };
    nextRow = 0;
    const expected = applyOperation(
      project,
      { name: 'data.replaceData', input: { imported: importDelimited(csv), mapping } },
      context,
    );
    if (!expected.ok) throw new Error(expected.message);
    nextRow = 0;
    const result = await client.callTool({
      name: 'replace_data',
      arguments: { id: 'chart-1', csv, mapping, image: false },
    });
    expect(clean(result)).toEqual(
      await writeResult(context, {
        id: 'chart-1',
        revision: 2,
        labels: [expected.label],
        notes: expected.notice ? [expected.notice] : [],
        project: expected.project,
      }),
    );
    const saved = await store.get('chart-1');
    if (!saved) throw new Error('Missing chart');
    expect(normalize(parseProject(saved.body))).toEqual(normalize(expected.project));
  } finally {
    random.mockRestore();
    await client.close();
  }
});

test('replace_data refuses missing mapped fields without a write', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    const project = fixture('revenue');
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const before = await store.get('chart-1');
    const result = await client.callTool({
      name: 'replace_data',
      arguments: { id: 'chart-1', csv: 'company\nAmazon' },
    });
    expect(clean(result)).toEqual({
      ...textResult('Map the replacement fields: year, revenue.'),
      isError: true,
    });
    expect(await store.get('chart-1')).toEqual(before);
  } finally {
    await client.close();
  }
});

const longField = 'Total loans outstanding at the end of the previous financial year';
test.each([
  [
    'Regin',
    `Unknown mapping target “Regin”. Choose a field to replace from year, value, ${longField}, Region.`,
  ],
  ['_rowId', '“_rowId” identifies rows and cannot be mapped. Omit it from mapping.'],
] as const)('invalid repair target %s explains how to retry without changing the draft', async (target, message) => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    const id = 'western';
    const draft = brokenFilterChart();
    draft.source = draft.source.map((row) => ({
      ...row,
      Internal: 'sensitive',
      [longField]: 8500,
    }));
    draft.columns = { ...draft.columns, Internal: { hidden: true } };
    await saveChart(context, id, draft, { expectedRevision: null });
    const before = await store.get(id);
    const result = await client.callTool({
      name: 'replace_data',
      arguments: {
        id,
        revision: 1,
        csv: 'year,Area,value\n2024,West,120\n2025,East,140',
        mapping: { [target]: 'Area' },
      },
    });
    expect(clean(result)).toEqual({
      ...textResult(message),
      isError: true,
    });
    expect(await store.get(id)).toEqual(before);
  } finally {
    await client.close();
  }
});

test('a mapping to an absent imported column is refused without a write', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    const before = await store.get('chart-1');
    const result = await client.callTool({
      name: 'replace_data',
      arguments: {
        id: 'chart-1',
        csv: 'company,year,revenue\nAmazon,2024,1',
        mapping: { company: 'missing', year: 'year', revenue: 'revenue' },
      },
    });
    expect(clean(result)).toEqual({
      ...textResult('Map the replacement fields: company.'),
      isError: true,
    });
    expect(await store.get('chart-1')).toEqual(before);
  } finally {
    await client.close();
  }
});

test('replace_data reports dropped unused columns in its complete result', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  let nextRow = 0;
  const random = spyOn(crypto, 'randomUUID').mockImplementation(
    () => `00000000-0000-4000-8000-${String(++nextRow).padStart(12, '0')}`,
  );
  try {
    const table = newChartFromText('year,value,Note\n2019,1,a\n2020,2,b');
    const chosen = applyOperation(
      table,
      {
        name: 'chartType.choose',
        input: { type: 'line', assignment: { labels: ['year'], values: ['value'] } },
      },
      context,
    );
    if (!chosen.ok) throw new Error(chosen.message);
    const project = chosen.project;
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const csv = 'year,value\n2021,3\n2022,4';
    nextRow = 0;
    const expected = applyOperation(
      project,
      {
        name: 'data.replaceData',
        input: { imported: importDelimited(csv), mapping: { year: 'year', value: 'value' } },
      },
      context,
    );
    if (!expected.ok || !expected.notice) throw new Error('Expected a dropped-column notice');
    nextRow = 0;
    const result = await client.callTool({
      name: 'replace_data',
      arguments: { id: 'chart-1', csv, image: false },
    });
    expect(clean(result)).toEqual(
      await writeResult(context, {
        id: 'chart-1',
        revision: 2,
        labels: [expected.label],
        notes: [expected.notice],
        project: expected.project,
      }),
    );
    const saved = await store.get('chart-1');
    if (!saved) throw new Error('Missing chart');
    expect(normalize(parseProject(saved.body))).toEqual(normalize(expected.project));
  } finally {
    random.mockRestore();
    await client.close();
  }
});

test('rows replacement uses CSV escaping and retains the complete operation result', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  let nextRow = 0;
  const random = spyOn(crypto, 'randomUUID').mockImplementation(
    () => `00000000-0000-4000-8000-${String(++nextRow).padStart(12, '0')}`,
  );
  try {
    const project = newChartFromText('place,value\nNorth,1\nSouth,2');
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const csv = 'place,value\n"East, ""A""",3\n"West\nSide",4';
    nextRow = 0;
    const expected = applyOperation(
      project,
      {
        name: 'data.replaceData',
        input: { imported: importDelimited(csv), mapping: { place: 'place', value: 'value' } },
      },
      context,
    );
    if (!expected.ok) throw new Error(expected.message);
    nextRow = 0;
    const result = await client.callTool({
      name: 'replace_data',
      arguments: {
        id: 'chart-1',
        rows: [
          { place: 'East, "A"', value: 3 },
          { place: 'West\nSide', value: 4 },
        ],
        image: false,
      },
    });
    expect(clean(result)).toEqual(
      await writeResult(context, {
        id: 'chart-1',
        revision: 2,
        labels: [expected.label],
        notes: expected.notice ? [expected.notice] : [],
        project: expected.project,
      }),
    );
    const saved = await store.get('chart-1');
    if (!saved) throw new Error('Missing chart');
    expect(normalize(parseProject(saved.body))).toEqual(normalize(expected.project));
  } finally {
    random.mockRestore();
    await client.close();
  }
});

test.each([
  {},
  { csv: 'a\n1', rows: [{ a: 1 }] },
] as const)('replace_data rejects missing or conflicting data %#', async (input) => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    const baseline = await client.callTool({
      name: 'replace_data',
      arguments: { id: 'chart-1', csv: 'company,year,revenue\nAmazon,2024,100', image: false },
    });
    expect(baseline.isError).not.toBe(true);
    const before = await store.get('chart-1');
    expect(
      clean(
        await client.callTool({ name: 'replace_data', arguments: { id: 'chart-1', ...input } }),
      ),
    ).toEqual({
      ...textResult(
        'Input validation error: Invalid arguments for tool replace_data: Supply exactly one of csv or rows.',
      ),
      isError: true,
    });
    expect(await store.get('chart-1')).toEqual(before);
  } finally {
    await client.close();
  }
});

test.each([
  [0, 'Too small: expected number to be >0'],
  [-1, 'Too small: expected number to be >0'],
  [1.5, 'Invalid input: expected int, received number'],
  [Number.MAX_SAFE_INTEGER + 1, 'Too big: expected int to be <=9007199254740991'],
] as const)('replace_data rejects revision %s', async (revision, detail) => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    const csv = 'company,year,revenue\nAmazon,2024,100';
    const control = await client.callTool({
      name: 'replace_data',
      arguments: { id: 'chart-1', csv, image: false },
    });
    expect(control.isError).not.toBe(true);
    const before = await store.get('chart-1');
    const result = await client.callTool({
      name: 'replace_data',
      arguments: { id: 'chart-1', csv, revision },
    });
    expect(clean(result)).toEqual({
      ...textResult(
        `Input validation error: Invalid arguments for tool replace_data: revision: ${detail}`,
      ),
      isError: true,
    });
    expect(await store.get('chart-1')).toEqual(before);
  } finally {
    await client.close();
  }
});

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
      ...(await writeResult(context, {
        id: 'chart-1',
        revision: 2,
        labels: ['Replace data'],
        project: expected.project,
      })),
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
      ...textResult('These rows come to more than 5 MB as CSV. Send fewer rows or columns.'),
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
      ...(await writeResult(context, {
        id: 'chart-1',
        revision: 2,
        labels: ['Replace data'],
        project: expected.project,
      })),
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
