/** Covers replace_data through MCP, including review, confirmation and concurrent edits. */
import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { importDelimited } from '@openstudio/core/document';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { fixture } from '@openstudio/core/test/assistant-fixtures';
import { brokenFilterChart } from '@openstudio/core/test/fixtures/broken-recipe';
import { filteredPublication } from '@openstudio/core/test/fixtures/phase-3-projects';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { saveChart } from '../../src/mcp/chart-target';
import { textResult, writeResult } from '../../src/mcp/results';
import { KEYED_ROWS_MESSAGE } from '../../src/mcp/rows-csv';
import { mcpClient } from '../helpers/mcp-client';
import { textOf } from '../helpers/mcp-results';
import { clean, normalize } from './change-tools.test-support';
import { ratesReport } from './receipt.test-support';

test.each(['modern', 'legacy'] as const)(
  '%s replaces data using same-named columns',
  async (era) => {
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
          labels: ['Replace data'],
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
  },
);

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
        labels: ['Replace data'],
        notes: [
          'Values from region will appear under place.',
          'Values from amount will appear under value.',
        ],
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
] as const)(
  'invalid repair target %s explains how to retry without changing the draft',
  async (target, message) => {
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
  },
);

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
    const csv = 'year,value,2025\n2021,3,7\n2022,4,9';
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
        labels: ['Replace data'],
        notes: [
          'Ignored incoming columns: 2025. Use keepExtra to retain them in Data.',
          'Removed columns: Note.',
        ],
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
        labels: ['Replace data'],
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

test.each([{}, { csv: 'a\n1', rows: [{ a: 1 }] }] as const)(
  'replace_data rejects missing or conflicting data %#',
  async (input) => {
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
          'Input validation error: Invalid arguments for tool replace_data: Supply exactly one of csv, rows or columnar.',
        ),
        isError: true,
      });
      expect(await store.get('chart-1')).toEqual(before);
    } finally {
      await client.close();
    }
  },
);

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
] as const)(
  'sparse replacement rows refuse excessive CSV expansion without a write %#',
  async (count, value) => {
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
  },
);

test.each(['place;region;label', 'place\tlabel'])(
  'rows replacement preserves the heading %j through delimiter detection',
  async (field) => {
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
  },
);

test('preview and acceptance each require an explicit chart id and revision', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  onTestFinished(() => client.close());
  const id = 'rates';
  await saveChart(context, id, filteredPublication(), { expectedRevision: null });
  const before = await store.get(id);
  for (const action of [{ preview: true }, { accept: ['recipe:north:missing:Region'] }]) {
    for (const target of [{ id }, { revision: 1 }]) {
      const result = await client.callTool({
        name: 'replace_data',
        arguments: { ...action, ...target, csv: 'Year,Rate\n2025,0.5' },
      });
      expect(clean(result)).toEqual({
        ...textResult('Supply the chart id and revision from read_chart.'),
        isError: true,
      });
      expect(await store.get(id)).toEqual(before);
    }
  }
});

test('preview and confirmation review the same year mapping and retain only selected extras', async () => {
  const { client, context, store } = await mcpClient({ era: 'legacy' });
  onTestFinished(() => client.close());
  const id = 'income';
  const original = newChartFromText('State,2024\nMaryland,90000\nUtah,91000');
  await saveChart(context, id, original, { expectedRevision: null });
  const before = await store.get(id);
  const csv = 'State,2025,Note,Extra\nMaryland,109500,A,x\nUtah,99000,B,y';
  const choices = { mapping: { '2024': '2025' }, keepExtra: ['Note'] };
  const codes = ['period:2024<-2025'];
  const replace = (args: Record<string, unknown>) =>
    client.callTool({
      name: 'replace_data',
      arguments: { id, revision: 1, csv, ...choices, ...args },
    });
  expect(clean(await replace({ preview: true, accept: codes }))).toEqual({
    ...textResult('Omit accept when previewing a replacement.'),
    isError: true,
  });
  const preview = await replace({ preview: true });
  expect(preview.isError).toBeUndefined();
  expect(preview.structuredContent).toEqual({
    id,
    revision: 1,
    codes,
    lines: [
      'Matched columns: State.',
      'Sample from 2025: Maryland · 109,500.',
      'Values from 2025 will appear under 2024.',
      'Ignored incoming columns: Extra. Use keepExtra to retain them in Data.',
      'Kept in Data only: Note.',
      'Preparation current. Base chart draws.',
      'Publish CSV: 2024, State.',
      'Embed: 2024, State.',
      'Get the data: off.',
    ],
  });
  expect(textOf(preview).split('\n\n').at(-1)).toBe(
    JSON.stringify({ id, revision: 1, accept: codes }),
  );
  expect(await store.get(id)).toEqual(before);
  for (const args of [{}, { accept: ['period:2024<-2026'] }, { accept: [...codes, ...codes] }]) {
    const refused = await replace(args);
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toEqual(preview.structuredContent);
    expect(await store.get(id)).toEqual(before);
  }
  const renameMapped = ['2024'];
  const accept = ['rename-period:2024<-2025'];
  const changed = await replace({ renameMapped, accept: codes });
  expect(changed.isError).toBe(true);
  expect(changed.structuredContent).toEqual({
    id,
    revision: 1,
    codes: accept,
    lines: expect.any(Array),
  });
  expect(await store.get(id)).toEqual(before);
  const saved = await replace({ renameMapped, accept });
  expect(saved.isError).toBeUndefined();
  const after = await store.get(id);
  if (!after) throw new Error('Missing chart');
  const expected = applyOperation(
    original,
    {
      name: 'data.replaceData',
      input: { imported: importDelimited(csv), ...choices, renameMapped },
    },
    context,
  );
  if (!expected.ok) throw new Error(expected.message);
  expect(after.meta.revision).toBe(2);
  expect(normalize(parseProject(after.body))).toEqual(normalize(expected.project));
  const stale = await replace({ renameMapped, accept });
  expect(clean(stale)).toEqual({
    ...textResult(
      'This chart is at revision 2, not 1. Read it again with read_chart before changing it.',
    ),
    isError: true,
  });
  expect(await store.get(id)).toEqual(after);
});

test('the complete current consequences are required before a broken draft can be saved', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  onTestFinished(() => client.close());
  const id = 'rates';
  const project = {
    ...filteredPublication(),
    published: { columns: 'chart' as const, getTheData: ['Note'] },
  };
  await saveChart(context, id, project, { expectedRevision: null });
  const before = await store.get(id);
  const csv = 'Year,Rate\n2026,0.7';
  const replace = (args: Record<string, unknown>) =>
    client.callTool({ name: 'replace_data', arguments: { id, csv, ...args } });
  const codes = ['getTheData:Note', 'recipe:north:missing:Region'];
  const refused = await replace({});
  expect(refused.isError).toBe(true);
  expect(refused.structuredContent).toEqual({
    id,
    revision: 1,
    codes,
    lines: expect.any(Array),
  });
  expect(await store.get(id)).toEqual(before);
  for (const args of [
    { accept: [codes[0]] },
    { accept: [...codes, 'unexpected'] },
    { accept: codes, csv: 'Year,Rate,Note,Region\n2026,0.7,ok,North' },
  ]) {
    const changed = await replace({ revision: 1, ...args });
    expect(changed.isError).toBe(true);
    expect(await store.get(id)).toEqual(before);
  }
  const saved = await replace({ revision: 1, accept: [...codes].reverse() });
  expect(saved.isError).toBeUndefined();
  expect(textOf(saved).split('\n\n').slice(-5)).toEqual([
    'Chart: rates',
    'Revision: 2',
    'Editor: http://127.0.0.1/#/chart/rates',
    'File: /tmp/example/charts/rates.studio.json',
    'Showing previous data. Filter needs Region. Repair the recipe before using these rows.',
  ]);
  expect(await store.get(id)).toMatchObject({ meta: { revision: 2 } });
});

test('a race that adds a filter stops the automatic retry before its source disappears', async () => {
  const underlying = createMemoryStore();
  const id = 'rates';
  const filtered = filteredPublication();
  let competing: Awaited<ReturnType<typeof underlying.get>> = null;
  const store = {
    ...underlying,
    async put(
      record: Parameters<typeof underlying.put>[0],
      options?: Parameters<typeof underlying.put>[1],
    ) {
      if (options?.expectedRevision === 1) {
        const current = await underlying.get(id);
        if (!current) throw new Error('Missing chart');
        await underlying.put({ ...current, body: serializeProject(filtered) }, options);
        competing = await underlying.get(id);
      }
      return underlying.put(record, options);
    },
  };
  const { client, context } = await mcpClient({ era: 'modern', store });
  onTestFinished(() => client.close());
  const base = newChartFromText('Year,Rate\n2024,0.1\n2025,0.2');
  await saveChart(context, id, base, { expectedRevision: null });
  const result = await client.callTool({
    name: 'replace_data',
    arguments: { id, csv: 'Year,Rate\n2026,0.3' },
  });
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toEqual({
    id,
    revision: 2,
    codes: ['recipe:north:missing:Region'],
    lines: expect.any(Array),
  });
  expect(await underlying.get(id)).toEqual(competing);
});

test('a hidden column omitted by the replacement is named without values in preview and receipt', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  onTestFinished(() => client.close());
  const id = 'rates';
  const project = { ...filteredPublication(), columns: { Note: { hidden: true } } };
  await saveChart(context, id, project, { expectedRevision: null });
  const before = await store.get(id);
  const csv = 'Year,Rate,Region\n2026,0.5,North';
  const args = { id, revision: 1, csv };
  const preview = await client.callTool({
    name: 'replace_data',
    arguments: { ...args, preview: true },
  });
  const lines = [
    'Matched columns: Year, Rate, Region.',
    'Note was not in the new data and was removed.',
    'Preparation current. Base chart draws.',
    'Publish CSV: Year, Rate.',
    'Embed: Year, Rate.',
    'Get the data: off.',
  ];
  expect(preview.structuredContent).toEqual({ id, revision: 1, codes: [], lines });
  expect(clean(preview)).toEqual(
    textResult(
      'Preview only. No changes saved.',
      'Chart: rates',
      'Base revision: 1',
      ...lines,
      'No confirmation required. Omit accept.',
    ),
  );
  expect(await store.get(id)).toEqual(before);
  const applied = applyOperation(
    project,
    {
      name: 'data.replaceData',
      input: { imported: importDelimited(csv), mapping: {} },
    },
    context,
  );
  if (!applied.ok) throw new Error(applied.message);
  expect(applied.notice).toBe('Note was not in the new data and was removed.');
  const written = await client.callTool({ name: 'replace_data', arguments: args });
  expect(applied.label).toBe('Replace data');
  expect(clean(written)).toEqual(
    textResult(
      'Replace data',
      'Note was not in the new data and was removed.',
      'Chart: rates',
      'Revision: 2',
      'Editor: http://127.0.0.1/#/chart/rates',
      'File: /tmp/example/charts/rates.studio.json',
      ratesReport,
    ),
  );
  expect(JSON.stringify([preview, written])).not.toMatch(/Estimate|Private|Final/);
});

test.each(['modern', 'legacy'] as const)(
  '%s replace_data answers OpenData array rows with one columnar correction and leaves the chart',
  async (era) => {
    const { client, context, store } = await mcpClient({ era });
    onTestFinished(() => client.close());
    await saveChart(context, 'chart-1', newChartFromText('place,value\nNorth,1\nSouth,2'), {
      expectedRevision: null,
    });
    const before = await store.get('chart-1');
    // The array rows an OpenData result carries, which belong in columnar rather than rows.
    const rows = Array.from({ length: 12 }, (_, index) => [index, 50000 + index]);
    const result = await client.callTool({
      name: 'replace_data',
      arguments: { id: 'chart-1', revision: 1, rows },
    });
    expect(clean(result)).toEqual({
      ...textResult(
        `Input validation error: Invalid arguments for tool replace_data: rows: ${KEYED_ROWS_MESSAGE}`,
      ),
      isError: true,
    });
    expect(await store.get('chart-1')).toEqual(before);
  },
);
