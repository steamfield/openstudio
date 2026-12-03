import { expect, spyOn, test } from 'bun:test';
import { importDelimited } from '@openstudio/core/document';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { fixture } from '@openstudio/core/test/assistant-fixtures';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { saveChart } from '../../src/mcp/chart-target';
import { textResult, writeResult } from '../../src/mcp/results';
import { mcpClient } from '../helpers/mcp-client';

const calls = [
  { name: 'document.rename', input: { title: 'First' } },
  { name: 'axis.setTitle', input: { axis: 'y', title: 'Revenue' } },
  { name: 'document.rename', input: { title: 'Final' } },
] as const;

/** Compare persisted projects independently of ids consumed by the HTTP envelope. */
function normalize(project: StudioProject): StudioProject {
  const persisted = parseProject(serializeProject(project));
  const key = persisted.sourceKey;
  if (!key) return persisted;
  const ids = new Map(persisted.source.map((row, index) => [row[key], `row-${index + 1}`]));
  const references = (value: unknown) =>
    JSON.parse(JSON.stringify(value), (_key, item: unknown) =>
      typeof item === 'string' && ids.has(item) ? ids.get(item) : item,
    );
  return {
    ...persisted,
    source: persisted.source.map((row) => ({ ...row, [key]: ids.get(row[key]) })),
    spec: references(persisted.spec),
    ...(persisted.recipe ? { recipe: references(persisted.recipe) } : {}),
  };
}

function clean(result: { content: unknown; isError?: boolean }) {
  return {
    content: result.content,
    ...(result.isError === undefined ? {} : { isError: result.isError }),
  };
}

test.each([
  'modern',
  'legacy',
] as const)('%s applies each operation in order as one write', async (era) => {
  const { client, context, store } = await mcpClient({ era });
  try {
    let project = fixture('revenue');
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const labels: string[] = [];
    for (const call of calls) {
      const result = applyOperation(project, call, context);
      if (!result.ok) throw new Error(result.message);
      labels.push(result.label);
      project = result.project;
    }
    const result = await client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', operations: calls, image: false },
    });
    expect(clean(result)).toEqual(
      await writeResult(context, { id: 'chart-1', revision: 2, labels, project }),
    );
    const saved = await store.get('chart-1');
    if (!saved) throw new Error('Missing chart');
    expect(saved.meta.revision).toBe(2);
    expect(parseProject(saved.body)).toEqual(project);
  } finally {
    await client.close();
  }
});

test('a refused second operation preserves the entire record', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    const project = fixture('revenue');
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const before = await store.get('chart-1');
    const bad = { name: 'document.rename', input: { title: 42 } } as const;
    const failure = applyOperation(project, bad, context);
    if (failure.ok) throw new Error('Expected refusal');
    expect(
      clean(
        await client.callTool({
          name: 'change_chart',
          arguments: { id: 'chart-1', operations: [calls[0], bad] },
        }),
      ),
    ).toEqual({ ...textResult(`Call 2 (document.rename): ${failure.message}`), isError: true });
    expect(await store.get('chart-1')).toEqual(before);
  } finally {
    await client.close();
  }
});

test.each([
  'unknown.operation',
  'document.replaceSpec',
  'theme.setLocale',
])('change_chart refuses unexposed %s', async (name) => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    const project = fixture('revenue');
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const before = await store.get('chart-1');
    let input: Record<string, unknown> = {};
    if (name === 'document.replaceSpec') input = { spec: project.spec };
    if (name === 'theme.setLocale') input = { locale: 'de-DE' };
    if (name !== 'unknown.operation')
      expect(applyOperation(project, { name, input }, context).ok).toBe(true);
    const result = await client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', operations: [{ name, input }] },
    });
    expect(clean(result)).toEqual({
      ...textResult(`“${name}” is not an operation agents can use. list_operations lists them.`),
      isError: true,
    });
    expect(await store.get('chart-1')).toEqual(before);
  } finally {
    await client.close();
  }
});

test('a competing write is retained when the batch retries', async () => {
  const underlying = createMemoryStore();
  let armed = false;
  const store = {
    ...underlying,
    async put(
      record: Parameters<typeof underlying.put>[0],
      options?: Parameters<typeof underlying.put>[1],
    ) {
      if (armed) {
        armed = false;
        const current = await underlying.get(record.meta.id);
        if (!current) throw new Error('Missing chart');
        const competing = applyOperation(
          parseProject(current.body),
          { name: 'document.rename', input: { title: 'Competing' } },
          { now: () => 100, newId: () => 'id' },
        );
        if (!competing.ok) throw new Error(competing.message);
        const { serializeProject } = await import('@openstudio/core/project');
        await underlying.put(
          { ...current, body: serializeProject(competing.project) },
          { expectedRevision: current.meta.revision },
        );
      }
      return underlying.put(record, options);
    },
  };
  const { client, context } = await mcpClient({ era: 'modern', store });
  try {
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    armed = true;
    const operation = { name: 'axis.setTitle', input: { axis: 'y', title: 'Final' } } as const;
    const result = await client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', operations: [operation], image: false },
    });
    expect(result.isError).not.toBe(true);
    const saved = await underlying.get('chart-1');
    expect(saved?.meta.revision).toBe(3);
    const competing = applyOperation(
      fixture('revenue'),
      { name: 'document.rename', input: { title: 'Competing' } },
      context,
    );
    if (!competing.ok) throw new Error(competing.message);
    const expected = applyOperation(competing.project, operation, context);
    if (!expected.ok || !saved) throw new Error('Expected saved project');
    expect(parseProject(saved.body)).toEqual(expected.project);
  } finally {
    await client.close();
  }
});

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

test('a supplied stale revision refuses the batch without writing', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: 1 });
    const before = await store.get('chart-1');
    const result = await client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', revision: 1, operations: [calls[0]] },
    });
    expect(clean(result)).toEqual({
      ...textResult(
        'This chart is at revision 2, not 1. Read it again with read_chart before changing it.',
      ),
      isError: true,
    });
    expect(await store.get('chart-1')).toEqual(before);
  } finally {
    await client.close();
  }
});

test('a second competing write is refused after one retry', async () => {
  const underlying = createMemoryStore();
  let races = 0;
  const store = {
    ...underlying,
    async put(
      record: Parameters<typeof underlying.put>[0],
      options?: Parameters<typeof underlying.put>[1],
    ) {
      if (races > 0) {
        races--;
        const current = await underlying.get(record.meta.id);
        if (!current) throw new Error('Missing chart');
        await underlying.put(current, { expectedRevision: current.meta.revision });
      }
      return underlying.put(record, options);
    },
  };
  const { client, context } = await mcpClient({ era: 'modern', store });
  try {
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    races = 2;
    const result = await client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', operations: [calls[0]] },
    });
    expect(clean(result)).toEqual({
      ...textResult('This chart was changed in another tab.'),
      isError: true,
    });
    const saved = await underlying.get('chart-1');
    if (!saved) throw new Error('Missing chart');
    expect(saved.meta.revision).toBe(3);
    expect(parseProject(saved.body)).toEqual(fixture('revenue'));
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

test.each([
  'change_chart',
  'replace_data',
] as const)('%s preserves the assistant conversation', async (name) => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    const assistant = {
      sendRows: true,
      transcript: {
        entries: [{ role: 'you' as const, id: 'entry-1', text: 'Keep this conversation' }],
      },
    };
    await store.putAssistant('chart-1', assistant);
    const arguments_ =
      name === 'change_chart'
        ? { id: 'chart-1', operations: [calls[0]], image: false }
        : { id: 'chart-1', csv: 'company,year,revenue\nAmazon,2024,100', image: false };
    const result = await client.callTool({ name, arguments: arguments_ });
    expect(result.isError).not.toBe(true);
    expect(await store.getAssistant('chart-1')).toEqual(assistant);
  } finally {
    await client.close();
  }
});

test.each([
  'change_chart',
  'replace_data',
  'compute_rows',
  'check_chart',
] as const)('%s refuses a trashed chart', async (name) => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    await store.delete('chart-1', 100);
    const before = await store.get('chart-1');
    const arguments_ = {
      id: 'chart-1',
      ...(name === 'change_chart' ? { operations: [calls[0]] } : {}),
      ...(name === 'replace_data' ? { csv: 'x\n1' } : {}),
      ...(name === 'compute_rows' ? { transforms: [] } : {}),
    };
    expect(clean(await client.callTool({ name, arguments: arguments_ }))).toEqual({
      ...textResult('There is no chart chart-1.'),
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

function competingProject(
  project: Parameters<typeof applyOperation>[0],
  context: Parameters<typeof applyOperation>[2],
) {
  const result = applyOperation(
    project,
    { name: 'document.rename', input: { title: 'Competing' } },
    context,
  );
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

function replacementAfterRace(
  project: Parameters<typeof applyOperation>[0],
  context: Parameters<typeof applyOperation>[2],
) {
  const result = applyOperation(
    project,
    {
      name: 'data.replaceData',
      input: {
        imported: importDelimited('company,year,revenue\nAmazon,2024,100'),
        mapping: { company: 'company', year: 'year', revenue: 'revenue' },
      },
    },
    context,
  );
  if (!result.ok) throw new Error(result.message);
  return result;
}

test.each([
  ['change_chart', true, 1],
  ['replace_data', true, 1],
  ['replace_data', false, 2],
  ['replace_data', false, 1],
] as const)('%s handles a competing write with revision=%s and %i races', async (name, guarded, count) => {
  const underlying = createMemoryStore();
  let pending = 0;
  const store = {
    ...underlying,
    async put(
      record: Parameters<typeof underlying.put>[0],
      options?: Parameters<typeof underlying.put>[1],
    ) {
      if (pending > 0) {
        pending--;
        const current = await underlying.get(record.meta.id);
        if (!current) throw new Error('Missing chart');
        const competing = applyOperation(
          parseProject(current.body),
          { name: 'document.rename', input: { title: 'Competing' } },
          { now: () => 100, newId: () => 'id' },
        );
        if (!competing.ok) throw new Error(competing.message);
        const { serializeProject } = await import('@openstudio/core/project');
        await underlying.put(
          { ...current, body: serializeProject(competing.project) },
          { expectedRevision: current.meta.revision },
        );
      }
      return underlying.put(record, options);
    },
  };
  const { client, context } = await mcpClient({ era: 'modern', store });
  let nextRow = 0;
  const random = spyOn(crypto, 'randomUUID').mockImplementation(
    () => `00000000-0000-4000-8000-${String(++nextRow).padStart(12, '0')}`,
  );
  try {
    const project = fixture('revenue');
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    pending = count;
    const input =
      name === 'change_chart'
        ? { operations: [{ name: 'axis.setTitle', input: { axis: 'y', title: 'After race' } }] }
        : { csv: 'company,year,revenue\nAmazon,2024,100' };
    const result = await client.callTool({
      name,
      arguments: { id: 'chart-1', ...input, ...(guarded ? { revision: 1 } : {}), image: false },
    });
    const saved = await underlying.get('chart-1');
    if (!saved) throw new Error('Missing chart');
    if (guarded || count === 2) {
      expect(clean(result)).toEqual({
        ...textResult(
          guarded
            ? 'This chart is at revision 2, not 1. Read it again with read_chart before changing it.'
            : 'This chart was changed in another tab.',
        ),
        isError: true,
      });
      expect(parseProject(saved.body)).toEqual(competingProject(project, context));
      expect(saved.meta.revision).toBe(guarded ? 2 : 3);
    } else {
      nextRow = 0;
      const expected = replacementAfterRace(competingProject(project, context), context);
      expect(clean(result)).toEqual(
        await writeResult(context, {
          id: 'chart-1',
          revision: 3,
          labels: [expected.label],
          notes: expected.notice ? [expected.notice] : [],
          project: expected.project,
        }),
      );
      expect(saved.meta.revision).toBe(3);
      expect(normalize(parseProject(saved.body))).toEqual(normalize(expected.project));
    }
  } finally {
    random.mockRestore();
    await client.close();
  }
});

test('unexpected operation failures hide and log the cause once without writing', async () => {
  const cause = new Error('private failure from id generator');
  const { client, context, store, records } = await mcpClient({
    era: 'modern',
    newId: () => {
      throw cause;
    },
  });
  try {
    const project = fixture('revenue');
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const before = await store.get('chart-1');
    const call = {
      name: 'recipe.setFilter',
      input: { match: 'all', conditions: [{ column: 'revenue', op: 'gte', value: '300' }] },
    } as const;
    const operation = applyOperation(project, call, context);
    if (operation.ok || operation.reason !== 'unexpected')
      throw new Error('Expected unexpected operation failure');
    const result = await client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', operations: [call] },
    });
    expect(clean(result)).toEqual({
      ...textResult(
        'Call 1 (recipe.setFilter): OpenStudio could not finish that. The server log has the details.',
      ),
      isError: true,
    });
    expect(await store.get('chart-1')).toEqual(before);
    expect(records.filter((record) => record.level === 'error')).toEqual([
      {
        level: 'error',
        time: expect.any(String),
        msg: 'MCP operation failed',
        requestId: expect.any(String),
        cause: { type: 'Error', message: cause.message, stack: cause.stack },
      },
    ]);
  } finally {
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
  [{ operations: [] }, 'operations: Too small: expected array to have >=1 items'],
  [{ operations: 'wrong' }, 'operations: Invalid input: expected array, received string'],
  [
    { operations: [{ input: {} }] },
    'operations.0.name: Invalid input: expected string, received undefined',
  ],
  [{ operations: [calls[0]], revision: 0 }, 'revision: Too small: expected number to be >0'],
  [{ operations: [calls[0]], revision: -1 }, 'revision: Too small: expected number to be >0'],
  [
    { operations: [calls[0]], revision: 1.5 },
    'revision: Invalid input: expected int, received number',
  ],
  [
    { operations: [calls[0]], revision: Number.MAX_SAFE_INTEGER + 1 },
    'revision: Too big: expected int to be <=9007199254740991',
  ],
] as const)('change_chart rejects invalid input %#', async (arguments_, detail) => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    const baseline = await client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', operations: [calls[0]], image: false },
    });
    expect(baseline.isError).not.toBe(true);
    const before = await store.get('chart-1');
    const result = await client.callTool({
      name: 'change_chart',
      arguments: { id: 'chart-1', ...arguments_ },
    });
    expect(clean(result)).toEqual({
      ...textResult(`Input validation error: Invalid arguments for tool change_chart: ${detail}`),
      isError: true,
    });
    expect(await store.get('chart-1')).toEqual(before);
  } finally {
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
