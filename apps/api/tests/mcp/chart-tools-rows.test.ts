/** Covers rows and CSV handling in the chart tools: serialization, budgets and malformed rows. */
import { expect, test } from 'bun:test';
import { buildAssistantContext } from '@openstudio/core/assistant/context';
import { newChartFromText } from '@openstudio/core/new-chart';
import { MAX_PROJECT_BYTES, parseProject } from '@openstudio/core/project';
import { createChart } from '../../src/mcp/create-chart';
import { textResult, writeResult } from '../../src/mcp/results';
import { KEYED_ROWS_MESSAGE } from '../../src/mcp/rows-csv';
import { mcpClient } from '../helpers/mcp-client';
import { clean } from './chart-tools.test-support';

test('too many rows are refused before a chart is saved', async () => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    const rows = Array.from({ length: 20001 }, (_, value) => ({ value }));
    const result = await client.callTool({ name: 'create_chart', arguments: { rows } });
    expect(clean(result)).toEqual({
      ...textResult('Studio accepts up to 20,000 rows.'),
      isError: true,
    });
    expect(await store.list()).toEqual([]);
  } finally {
    await client.close();
  }
});

test.each([
  [{ rows: { a: 1 } }, 'rows: Invalid input: expected array, received object'],
  [
    { csv: 'a\n1', type: 'bad' },
    'type: Invalid option: expected one of "bar"|"stacked-bar"|"grouped-bar"|"split-bars"|"lollipop"|"dot"|"range"|"column"|"stacked-column"|"grouped-column"|"line"|"area"|"stacked-area"|"pie"|"donut"|"election-donut"|"histogram"|"point"|"table"|"choropleth"|"symbolMap"',
  ],
] as const)('create_chart rejects malformed rows or type %#', async (input, detail) => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    const control = await client.callTool({
      name: 'create_chart',
      arguments: { csv: 'place,value\nNorth,1\nSouth,2', image: false },
    });
    expect(control.isError).not.toBe(true);
    const before = await store.list();
    const result = await client.callTool({ name: 'create_chart', arguments: input });
    expect(clean(result)).toEqual({
      ...textResult(`Input validation error: Invalid arguments for tool create_chart: ${detail}`),
      isError: true,
    });
    expect(await store.list()).toEqual(before);
  } finally {
    await client.close();
  }
});

test.each(['modern', 'legacy'] as const)(
  'create_chart answers OpenData array rows with one columnar correction, not one error per row (%s)',
  async (era) => {
    const { client, store } = await mcpClient({ era });
    try {
      // The shape an OpenData result carries: array rows, which belong in columnar rather than rows.
      const rows = Array.from({ length: 12 }, (_, index) => [index, 'MD', 50000 + index]);
      const result = await client.callTool({ name: 'create_chart', arguments: { rows } });
      expect(clean(result)).toEqual({
        ...textResult(
          `Input validation error: Invalid arguments for tool create_chart: rows: ${KEYED_ROWS_MESSAGE}`,
        ),
        isError: true,
      });
      expect(await store.list({ includeDeleted: true })).toEqual([]);
    } finally {
      await client.close();
    }
  },
);

test('create_chart converts the OpenData columns and rows into the same chart as the CSV', async () => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    // The conversion the handoff documents: pair each OpenData column with its value in every row.
    const columns = ['state', 'year', 'median_income'];
    const sourceRows = [
      ['MD', 2019, 86738],
      ['UT', 2019, 75780],
    ];
    const rows = sourceRows.map((row) =>
      Object.fromEntries(columns.map((name, index) => [name, row[index]])),
    );
    const result = await client.callTool({
      name: 'create_chart',
      arguments: { rows, type: 'table', image: false },
    });
    expect(result.isError).not.toBe(true);
    const saved = await store.get('chart-1');
    if (!saved) throw new Error('Missing created chart');
    const expected = newChartFromText('state,year,median_income\nMD,2019,86738\nUT,2019,75780');
    expect(buildAssistantContext(parseProject(saved.body), { sendRows: true })).toEqual(
      buildAssistantContext(expected, { sendRows: true }),
    );
  } finally {
    await client.close();
  }
});

test.each(['modern', 'legacy'] as const)(
  'create_chart refuses empty rows without writing a chart (%s)',
  async (era) => {
    const { client, store } = await mcpClient({ era });
    try {
      const result = await client.callTool({ name: 'create_chart', arguments: { rows: [] } });
      expect(clean(result)).toEqual({ ...textResult('Supply at least one row.'), isError: true });
      expect(await store.list({ includeDeleted: true })).toEqual([]);
    } finally {
      await client.close();
    }
  },
);

test('a CSV over the import byte limit is refused by the HTTP body limit', async () => {
  const { client, store, post } = await mcpClient({ era: 'modern' });
  try {
    const control = await client.callTool({
      name: 'create_chart',
      arguments: { csv: 'place,value\nNorth,1\nSouth,2', image: false },
    });
    expect(control.isError).not.toBe(true);
    const before = await store.list();
    const response = await post({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'create_chart', arguments: { csv: 'x'.repeat(5_000_001) } },
    });
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Request body too large (maximum 4 MiB).' },
      id: null,
    });
    expect(await store.list()).toEqual(before);
  } finally {
    await client.close();
  }
});

test('unreadable tabular text is refused before any chart is written', async () => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    const csv = 'name,name\nAlice,Bob';
    let message = '';
    try {
      newChartFromText(csv);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      message = error.message;
    }
    if (!message) throw new Error('Expected import refusal');
    expect(clean(await client.callTool({ name: 'create_chart', arguments: { csv } }))).toEqual({
      ...textResult(message),
      isError: true,
    });
    expect(await store.list()).toEqual([]);
  } finally {
    await client.close();
  }
});

test('oversized CSV and non-plain rows are refused before import or saving', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    for (const [input, message] of [
      [{ csv: 'é'.repeat(MAX_PROJECT_BYTES / 2 + 1) }, 'Choose a document smaller than 20 MB.'],
      [{ rows: [new Date()] }, KEYED_ROWS_MESSAGE],
    ] as const) {
      expect(await createChart(input, context)).toEqual({ ...textResult(message), isError: true });
      expect(await store.list({ includeDeleted: true })).toEqual([]);
    }
  } finally {
    await client.close();
  }
});

test('row column names and sparse cells survive CSV serialization', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    const rows = [{ '{group};\t': 'North, "A"' }, { later: 'South\nEast' }];
    const result = await client.callTool({
      name: 'create_chart',
      arguments: { rows, type: 'table', image: false },
    });
    expect(result.isError).not.toBe(true);
    const saved = await store.get('chart-1');
    if (!saved) throw new Error('Missing created chart');
    const project = parseProject(saved.body);
    expect(project.source.map(({ _rowId, ...row }) => row)).toEqual([
      { '{group};': 'North, "A"', later: null },
      { '{group};': null, later: 'South\nEast' },
    ]);
    const expected = newChartFromText('"{group};\t",later\n"North, ""A""",\n,"South\nEast"');
    expect(buildAssistantContext(project, { sendRows: true })).toEqual(
      buildAssistantContext(expected, { sendRows: true }),
    );
    expect(clean(result)).toEqual(
      await writeResult(context, {
        id: 'chart-1',
        revision: 1,
        labels: [`Created ${saved.meta.typeLabel} "${saved.meta.title}"`],
        notes: [
          'Theme: "Clarity" (id "clarity"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
          'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
        ],
        project: expected,
      }),
    );
  } finally {
    await client.close();
  }
});

test('a row heading with whitespace before a brace remains tabular data', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    const expected = newChartFromText('" {group}"\nNorth');
    expect(
      clean(
        await client.callTool({
          name: 'create_chart',
          arguments: { rows: [{ ' {group}': 'North' }], image: false },
        }),
      ),
    ).toEqual(
      await writeResult(context, {
        id: 'chart-1',
        revision: 1,
        labels: ['Created Table "What does your data show?"'],
        notes: [
          'Theme: "Clarity" (id "clarity"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
          'Studio could not suggest a chart, so this stays a table. Name a type from list_chart_types to try it.',
          'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
        ],
        project: expected,
      }),
    );
    const saved = await store.get('chart-1');
    if (!saved) throw new Error('Missing created chart');
    expect(buildAssistantContext(parseProject(saved.body), { sendRows: true })).toEqual(
      buildAssistantContext(expected, { sendRows: true }),
    );
  } finally {
    await client.close();
  }
});

test('sparse rows that expand beyond the CSV budget are refused without saving', async () => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    const rows = Array.from({ length: 4500 }, (_, index) => ({ [`column-${index}`]: index }));
    expect(clean(await client.callTool({ name: 'create_chart', arguments: { rows } }))).toEqual({
      ...textResult('These rows come to more than 5 MB as CSV. Send fewer rows or columns.'),
      isError: true,
    });
    expect(await store.list({ includeDeleted: true })).toEqual([]);
  } finally {
    await client.close();
  }
});

test('row serialization stops when UTF-8 values exceed its byte budget', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    const value = 'é'.repeat(2500);
    const rows = Array.from({ length: 4000 }, () => ({ value }));
    expect(await createChart({ rows }, context)).toEqual({
      ...textResult('These rows come to more than 5 MB as CSV. Send fewer rows or columns.'),
      isError: true,
    });
    expect(await store.list({ includeDeleted: true })).toEqual([]);
  } finally {
    await client.close();
  }
});

test.each(['modern', 'legacy'] as const)(
  '%s keeps the published row schema precise for both data tools',
  async (era) => {
    const { client } = await mcpClient({ era });
    try {
      const { tools } = await client.listTools();
      for (const name of ['create_chart', 'replace_data']) {
        expect(tools.find((tool) => tool.name === name)?.inputSchema.properties?.rows).toEqual({
          description: `Rows keyed by column name. ${name === 'create_chart' ? 'Supply exactly one of csv, rows, columnar or spec.' : 'Supply exactly one of csv, rows or columnar.'}`,
          type: 'array',
          items: {
            type: 'object',
            propertyNames: { type: 'string' },
            additionalProperties: { type: ['string', 'number', 'boolean', 'null'] },
          },
        });
      }
    } finally {
      await client.close();
    }
  },
);

test.each(['modern', 'legacy'] as const)(
  '%s gives one correction for a column of nested values without echoing its name',
  async (era) => {
    const { client, store } = await mcpClient({ era });
    try {
      const rows = Array.from({ length: 12 }, () => ({
        'private column': { text: 'private value' },
      }));
      const result = await client.callTool({ name: 'create_chart', arguments: { rows } });
      expect(clean(result)).toEqual({
        ...textResult(
          'Input validation error: Invalid arguments for tool create_chart: rows: Row values must be text, finite numbers, booleans or null.',
        ),
        isError: true,
      });
      expect(await store.list({ includeDeleted: true })).toEqual([]);
    } finally {
      await client.close();
    }
  },
);
