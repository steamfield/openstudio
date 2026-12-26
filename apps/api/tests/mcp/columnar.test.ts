/** Covers the columnar data input: OpenData results passed unchanged to create_chart and replace_data. */
import { expect, onTestFinished, test } from 'bun:test';
import { ImportRefusedError } from '@openstudio/core/errors';
import { newChartFromText } from '@openstudio/core/new-chart';
import { parseProject } from '@openstudio/core/project';
import { saveChart } from '../../src/mcp/chart-target';
import { importedFromColumnar } from '../../src/mcp/columnar';
import { createChart } from '../../src/mcp/create-chart';
import { replaceData } from '../../src/mcp/replace-data';
import { textResult } from '../../src/mcp/results';
import { mcpClient } from '../helpers/mcp-client';
import { clean } from './chart-tools.test-support';

const ERAS = ['modern', 'legacy'] as const;

/** A DuckDB result whose space-separated timestamps read as dates only through their column type. */
const readings = {
  _view: 'sql-results',
  sql: 'SELECT logged_at, station, reading FROM sensors/hourly WHERE year = ?',
  sql_params: [2024],
  description: 'Hourly readings.',
  summary: '1 dataset',
  provider: 'sensors',
  dataset: 'hourly',
  sources: [{ provider: 'sensors', dataset: 'hourly' }],
  caveats: 'Preliminary.',
  executionTimeMs: 3,
  resultRef: 'ephemeral-result',
  columns: ['logged_at', 'station', 'reading'],
  types: ['TIMESTAMP', 'VARCHAR', 'DOUBLE'],
  rows: [
    ['2024-01-05 10:30:00', 'North', 1.5],
    ['2024-01-06 10:30:00', 'South', 2],
  ],
  rowCount: 2,
  truncated: false,
  warnings: [],
};

const READ_ROWS = [
  { logged_at: '2024-01-05T10:30:00.000Z', station: 'North', reading: 1.5 },
  { logged_at: '2024-01-06T10:30:00.000Z', station: 'South', reading: 2 },
];

const REDUCE =
  'Reduce it in the query instead of cutting it with LIMIT: group by the categories the chart shows, or bucket time per series (for example date_trunc by week or month) and keep each bucket’s min and max beside its value so peaks survive.';

/** Each refused result with the correction the agent reads; none reaches the importer. */
const REFUSED: [string, unknown, string][] = [
  [
    'a truncated result',
    { ...readings, truncated: true },
    `This result was truncated, so rows are missing. ${REDUCE}`,
  ],
  [
    'more than 20,000 rows',
    { columns: ['value'], rows: Array.from({ length: 20_001 }, (_, value) => [value]) },
    `Studio accepts up to 20,000 rows. ${REDUCE}`,
  ],
  [
    'a row count that disagrees',
    { ...readings, rowCount: 3 },
    'row_count and rowCount must equal the number of rows sent. Send the complete result as the query returned it.',
  ],
  [
    'two row counts that disagree',
    { ...readings, rowCount: 2, row_count: 5 },
    'row_count and rowCount must equal the number of rows sent. Send the complete result as the query returned it.',
  ],
  [
    'a short row',
    { ...readings, rows: [readings.rows[0], ['2024-01-06 10:30:00', 'South']] },
    'Row 2 does not have one value per column (3). Send each row as an array in column order.',
  ],
  [
    'a nested value',
    { ...readings, rows: [['2024-01-05 10:30:00', { name: 'private' }, 1]], rowCount: 1 },
    'Row 1 has a value that is not text, a finite number, a boolean or null. Cast nested values to text in the query.',
  ],
  [
    'only empty cells',
    { columns: ['a', 'b'], rows: [[null, '']] },
    'The result has no rows. Check the query’s filters and send a result with at least one row.',
  ],
  [
    'no rows',
    { ...readings, rows: [], rowCount: 0 },
    'The result has no rows. Check the query’s filters and send a result with at least one row.',
  ],
  [
    'a repeated heading',
    { columns: ['state', 'state '], rows: [['MD', 'UT']] },
    'Give every column a distinct, nonempty name in the query, for example with AS.',
  ],
  [
    'a blank heading',
    { columns: ['state', ' '], rows: [['MD', 1]] },
    'Give every column a distinct, nonempty name in the query, for example with AS.',
  ],
  [
    'fewer types than columns',
    { ...readings, types: ['TIMESTAMP'] },
    'Supply one type name per column, in column order, or omit types.',
  ],
  [
    'an unknown key',
    { ...readings, unknown: 'unknown' },
    'Supply columnar as the query result unchanged: { columns, rows, types, rowCount, truncated }, with columns a list of names and rows a list of arrays.',
  ],
];

test.each(ERAS)('%s create_chart keeps a columnar result’s query types', async (era) => {
  const { client, store } = await mcpClient({ era });
  onTestFinished(() => client.close());
  const result = await client.callTool({
    name: 'create_chart',
    arguments: { columnar: readings, type: 'table', image: false },
  });
  expect(result.isError).not.toBe(true);
  const saved = await store.get('chart-1');
  if (!saved) throw new Error('Missing created chart');
  expect(saved.body).not.toContain('ephemeral-result');
  const project = parseProject(saved.body);
  expect(project.source.map(({ _rowId, ...row }) => row)).toEqual(READ_ROWS);
  expect(project.spec.fields).toEqual({
    _rowId: { type: 'text', role: 'identity' },
    logged_at: expect.objectContaining({ type: 'date' }),
    station: expect.objectContaining({ type: 'text' }),
    reading: expect.objectContaining({ type: 'number' }),
  });
});

test.each(
  ERAS.flatMap((era) =>
    REFUSED.map(([name, columnar, message]) => [era, name, columnar, message] as const),
  ),
)(
  '%s create_chart refuses %s with one correction and writes nothing',
  async (era, _name, columnar, message) => {
    const { client, store } = await mcpClient({ era });
    onTestFinished(() => client.close());
    const result = await client.callTool({ name: 'create_chart', arguments: { columnar } });
    expect(clean(result)).toEqual({
      ...textResult(
        `Input validation error: Invalid arguments for tool create_chart: columnar: ${message}`,
      ),
      isError: true,
    });
    expect(await store.list({ includeDeleted: true })).toEqual([]);
  },
);

test.each(REFUSED)(
  'the create_chart handler refuses %s before any write',
  async (_name, columnar, message) => {
    const { client, context, store } = await mcpClient({ era: 'modern' });
    onTestFinished(() => client.close());
    expect(await createChart({ columnar }, context)).toEqual({
      ...textResult(message),
      isError: true,
    });
    expect(await store.list({ includeDeleted: true })).toEqual([]);
  },
);

test('a reserved heading passes the schema and is refused by the importer without a write', async () => {
  const { client, store } = await mcpClient({ era: 'modern' });
  onTestFinished(() => client.close());
  const result = await client.callTool({
    name: 'create_chart',
    arguments: { columnar: { columns: ['constructor', 'value'], rows: [['a', 1]] } },
  });
  expect(clean(result)).toEqual({
    ...textResult('Rename the reserved column heading before importing.'),
    isError: true,
  });
  expect(await store.list({ includeDeleted: true })).toEqual([]);
});

test.each([
  { csv: 'a\n1', columnar: readings },
  { rows: [{ a: 1 }], columnar: readings },
])('create_chart refuses columnar beside another data input %#', async (input) => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  onTestFinished(() => client.close());
  expect(clean(await client.callTool({ name: 'create_chart', arguments: input }))).toEqual({
    ...textResult(
      'Input validation error: Invalid arguments for tool create_chart: Supply exactly one of csv, rows, columnar or spec.',
    ),
    isError: true,
  });
  expect(await createChart(input, context)).toEqual({
    ...textResult('Supply exactly one of csv, rows, columnar or spec.'),
    isError: true,
  });
  expect(await store.list({ includeDeleted: true })).toEqual([]);
});

test('the 20,000-row limit is checked before any row is read', () => {
  const rows = new Proxy(new Array(20_001), {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/.test(key)) throw new Error('A row was read.');
      return Reflect.get(target, key, receiver);
    },
  });
  expect(() => importedFromColumnar({ columns: ['value'], rows })).toThrow(
    new ImportRefusedError(`Studio accepts up to 20,000 rows. ${REDUCE}`),
  );
});

/** A saved chart of the readings taken earlier, at revision 1. */
async function savedReadings(era: (typeof ERAS)[number]) {
  const harness = await mcpClient({ era });
  onTestFinished(() => harness.client.close());
  const csv = 'logged_at,station,reading\n2024-01-01T00:00:00Z,East,1\n2024-01-02T00:00:00Z,West,3';
  await saveChart(harness.context, 'chart-1', newChartFromText(csv), { expectedRevision: null });
  return harness;
}

test.each(ERAS)(
  '%s replace_data previews a columnar result without saving, then replaces with it',
  async (era) => {
    const { client, store } = await savedReadings(era);
    const before = await store.get('chart-1');
    const preview = await client.callTool({
      name: 'replace_data',
      arguments: { id: 'chart-1', revision: 1, columnar: readings, preview: true },
    });
    expect(preview.isError).toBeUndefined();
    expect(await store.get('chart-1')).toEqual(before);
    const saved = await client.callTool({
      name: 'replace_data',
      arguments: { id: 'chart-1', revision: 1, columnar: readings, image: false },
    });
    expect(saved.isError).not.toBe(true);
    const after = await store.get('chart-1');
    if (!after) throw new Error('Missing chart');
    expect(after.meta.revision).toBe(2);
    expect(parseProject(after.body).source.map(({ _rowId, ...row }) => row)).toEqual(READ_ROWS);
  },
);

test.each(
  ERAS.flatMap((era) =>
    REFUSED.map(([name, columnar, message]) => [era, name, columnar, message] as const),
  ),
)('%s replace_data refuses %s and leaves the chart', async (era, _name, columnar, message) => {
  const { client, store } = await savedReadings(era);
  const before = await store.get('chart-1');
  const result = await client.callTool({
    name: 'replace_data',
    arguments: { id: 'chart-1', revision: 1, columnar },
  });
  expect(clean(result)).toEqual({
    ...textResult(
      `Input validation error: Invalid arguments for tool replace_data: columnar: ${message}`,
    ),
    isError: true,
  });
  expect(await store.get('chart-1')).toEqual(before);
});

// runTool turns the handler's typed import refusal into the tool error the agent reads.
test.each(REFUSED)(
  'the replace_data handler refuses %s and leaves the chart',
  async (_name, columnar, message) => {
    const { context, store } = await savedReadings('modern');
    const before = await store.get('chart-1');
    await expect(replaceData({ id: 'chart-1', revision: 1, columnar }, context)).rejects.toThrow(
      new ImportRefusedError(message),
    );
    expect(await store.get('chart-1')).toEqual(before);
  },
);

test('replace_data refuses columnar beside csv and leaves the chart', async () => {
  const { client, context, store } = await savedReadings('modern');
  const before = await store.get('chart-1');
  const input = { id: 'chart-1', revision: 1, csv: 'a\n1', columnar: readings };
  expect(clean(await client.callTool({ name: 'replace_data', arguments: input }))).toEqual({
    ...textResult(
      'Input validation error: Invalid arguments for tool replace_data: Supply exactly one of csv, rows or columnar.',
    ),
    isError: true,
  });
  expect(clean(await replaceData(input, context))).toEqual({
    ...textResult('Supply exactly one of csv, rows or columnar.'),
    isError: true,
  });
  expect(await store.get('chart-1')).toEqual(before);
});

test.each(ERAS)('%s publishes the columnar shape for both data tools', async (era) => {
  const { client } = await mcpClient({ era });
  onTestFinished(() => client.close());
  const { tools } = await client.listTools();
  const count = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER };
  const textList = { type: 'array', items: { type: 'string' } };
  for (const name of ['create_chart', 'replace_data'])
    expect(tools.find((tool) => tool.name === name)?.inputSchema.properties?.columnar).toEqual({
      description: `An OpenData query_sql result passed unchanged: columns, array rows in column order, and its types, rowCount and truncated. Integer years in year columns become dates. At most 20,000 complete rows. ${name === 'create_chart' ? 'Supply exactly one of csv, rows, columnar or spec.' : 'Supply exactly one of csv, rows or columnar.'}`,
      type: 'object',
      properties: {
        columns: textList,
        rows: {
          type: 'array',
          items: { type: 'array', items: { type: ['string', 'number', 'boolean', 'null'] } },
        },
        types: textList,
        row_count: count,
        rowCount: count,
        truncated: { type: 'boolean' },
        warnings: textList,
        _view: {},
        sql: {},
        sql_params: {},
        description: {},
        summary: {},
        provider: {},
        dataset: {},
        sources: {},
        caveats: {},
        executionTimeMs: {},
        execution_time_ms: {},
        resultRef: {},
      },
      required: ['columns', 'rows'],
      additionalProperties: false,
    });
});

test('date and size refusals give a bounded query correction without disclosing row contents', () => {
  expect(() =>
    importedFromColumnar({ columns: ['day'.repeat(900)], types: ['DATE'], rows: [['private']] }),
  ).toThrow(
    new ImportRefusedError(
      'Row 1, column 1 needs a date. Cast the value to DATE or TIMESTAMP in the query.',
    ),
  );
  expect(() =>
    importedFromColumnar({ columns: ['details'], rows: [['x'.repeat(5_000_001)]] }),
  ).toThrow(new ImportRefusedError(`Choose a document smaller than 5 MB. ${REDUCE}`));
});

const annual = {
  columns: ['year', 'value'],
  types: ['INTEGER', 'DOUBLE'],
  rows: [
    [2022, 10],
    [2023, 11],
  ],
  execution_time_ms: 3,
};

test.each([
  ['columnar', { columnar: annual }],
  [
    'rows',
    {
      rows: [
        { year: 2022, value: 10 },
        { year: 2023, value: 11 },
      ],
    },
  ],
] as const)('%s integer years support columns and suggest a line', async (_, source) => {
  const { client, store } = await mcpClient({ era: 'modern' });
  onTestFinished(() => client.close());
  for (const type of ['column', undefined] as const) {
    const id = type ?? 'suggested';
    const reply = await client.callTool({
      name: 'create_chart',
      arguments: { id, ...source, type },
    });
    expect(reply.isError).toBeUndefined();
    const record = await store.get(id);
    if (!record) throw new Error('Missing annual chart');
    const project = parseProject(record.body);
    expect([
      project.chartType,
      project.source.map(({ _rowId, ...row }) => row),
      project.columns?.year,
    ]).toEqual([
      type ?? 'line',
      [
        { year: '2022', value: 10 },
        { year: '2023', value: 11 },
      ],
      { format: { type: 'date', date: 'YYYY' }, importedAs: 'year' },
    ]);
  }
});

test('replace_data reads declared integers as years with the REST timing key', async () => {
  const { client, context, store } = await mcpClient({ era: 'legacy' });
  onTestFinished(() => client.close());
  await saveChart(context, 'annual', newChartFromText('year,value\n2020,4'), {
    expectedRevision: null,
  });
  const reply = await client.callTool({
    name: 'replace_data',
    arguments: { id: 'annual', columnar: annual },
  });
  expect(reply.isError).toBeUndefined();
  const record = await store.get('annual');
  if (!record) throw new Error('Missing chart');
  expect(parseProject(record.body).source.map(({ _rowId, ...row }) => row)).toEqual([
    { year: '2022', value: 10 },
    { year: '2023', value: 11 },
  ]);
});

test('only whole calendar years under year headings become dates, leaving year 1 to 12 numeric', () => {
  const columns = [
    'year',
    'Fiscal_YEAR',
    'School-year',
    'value',
    'year low',
    'year high',
    'year fraction',
  ];
  const rows = Array.from({ length: 12 }, (_, i) => [
    i + 1,
    i === 0 ? null : 1000,
    2999,
    2022,
    i ? 2020 : 999,
    i ? 2020 : 3000,
    i ? 2020 : 2000.5,
  ]);
  const imported = importedFromColumnar({ columns, rows, types: columns.map(() => 'INTEGER') });
  expect(imported.fields).toEqual({
    year: 'number',
    Fiscal_YEAR: 'date',
    'School-year': 'date',
    value: 'number',
    'year low': 'number',
    'year high': 'number',
    'year fraction': 'number',
  });
  expect(imported.rows.map((row) => columns.map((key) => row[key]))).toEqual(
    rows.map(([year, fiscal, _school, ...rest]) => [
      year,
      fiscal === null ? null : '1000',
      '2999',
      ...rest,
    ]),
  );
});

test('year-like headings keep formatted numbers in their original units', () => {
  const imported = importedFromColumnar({ columns: ['year'], rows: [['2022%'], ['2023%']] });
  expect([imported.fields, imported.rows.map((row) => row.year)]).toEqual([
    { year: 'number' },
    [2022, 2023],
  ]);
  expect(imported.columns?.year?.format).toMatchObject({ type: 'number', number: { suffix: '%' } });
});

test('a year heading does not bypass validation of declared date cells', () => {
  expect(() => importedFromColumnar({ columns: ['year'], types: ['DATE'], rows: [[1]] })).toThrow(
    'Row 1, column 1 needs a date.',
  );
});
