import { expect, test } from 'bun:test';
import { buildAssistantContext, renderContext } from '@openstudio/core/assistant/context';
import { identityColumns } from '@openstudio/core/assistant/withheld';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { ChartNotFoundError } from '@openstudio/library/errors';
import { saveChart } from '../../src/mcp/chart-target';
import { chartLinkLine, textResult, writeResult } from '../../src/mcp/results';
import { mcpClient } from '../helpers/mcp-client';

function clean(result: { content: unknown; isError?: boolean }) {
  return {
    content: result.content,
    ...(result.isError === undefined ? {} : { isError: result.isError }),
  };
}

async function createdResult(
  context: Parameters<typeof writeResult>[0],
  project: Parameters<typeof writeResult>[1]['project'],
) {
  const meta = deriveMeta('chart-1', serializeProject(project), null, 100);
  return await writeResult(context, {
    id: 'chart-1',
    revision: 1,
    labels: [`Created ${meta.typeLabel} "${meta.title}"`],
    notes: [
      'Theme: Clarity, as new charts start. Change it with the theme operations.',
      'No editor tab is open to show it; the Editor link below opens it.',
    ],
    project,
  });
}

const csv = 'year,value\n2022,10\n2023,20\n2024,30';

/** Request ids also consume UUIDs; compare generated row identities by their source position. */
function normalizeIdentities(project: StudioProject): unknown {
  const identities = new Map<unknown, string>();
  const { rows } = identityColumns(project);
  project.source.forEach((row, index) => {
    for (const key of rows) {
      if (row[key] !== undefined) identities.set(row[key], `row-${index + 1}`);
    }
  });
  const rewrite = (value: unknown): unknown => {
    if (identities.has(value)) return identities.get(value);
    if (Array.isArray(value)) return value.map(rewrite);
    if (isPlainObject(value))
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rewrite(item)]));
    return value;
  };
  return rewrite(project);
}

test.each([
  'modern',
  'legacy',
] as const)('%s reads the complete assistant context and revision', async (era) => {
  const { client, context } = await mcpClient({ era });
  try {
    const project = newChartFromText(csv);
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    expect(
      clean(await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } })),
    ).toEqual(
      textResult(
        renderContext(buildAssistantContext(project, { sendRows: true })),
        'Revision: 1',
        chartLinkLine(context.origin, 'chart-1'),
      ),
    );
  } finally {
    await client.close();
  }
});

test.each(['missing', '../invalid'] as const)('read_chart refuses %s', async (id) => {
  const { client } = await mcpClient({ era: 'modern' });
  try {
    expect(clean(await client.callTool({ name: 'read_chart', arguments: { id } }))).toEqual({
      ...textResult(new ChartNotFoundError(id).message),
      isError: true,
    });
  } finally {
    await client.close();
  }
});

test('read_chart refuses a trashed chart', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'chart-1', newChartFromText(csv), { expectedRevision: null });
    await store.delete('chart-1', 100);
    expect(
      clean(await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } })),
    ).toEqual({
      ...textResult(new ChartNotFoundError('chart-1').message),
      isError: true,
    });
  } finally {
    await client.close();
  }
});

test('read_chart with no id explains that no editor chart is open', async () => {
  const { client } = await mcpClient({ era: 'modern' });
  try {
    expect(clean(await client.callTool({ name: 'read_chart', arguments: {} }))).toEqual({
      ...textResult('No chart is open in the editor. Name one with id.'),
      isError: true,
    });
  } finally {
    await client.close();
  }
});

test.each([
  'modern',
  'legacy',
] as const)('%s creates a suggested chart and applies its title', async (era) => {
  const { client, context, store } = await mcpClient({ era, newId: () => 'chart-1' });
  try {
    let project = newChartFromText(csv);
    for (const call of [
      { name: 'chartType.applyFirstSuggestion', input: {} },
      { name: 'document.rename', input: { title: 'Annual value' } },
    ] as const) {
      const result = applyOperation(project, call, context);
      if (!result.ok) throw new Error(result.message);
      project = result.project;
    }
    const result = await client.callTool({
      name: 'create_chart',
      arguments: { csv, title: 'Annual value', image: false },
    });
    const meta = deriveMeta('chart-1', serializeProject(project), null, 100);
    expect(clean(result)).toEqual(
      await writeResult(context, {
        id: 'chart-1',
        revision: 1,
        labels: [`Created ${meta.typeLabel} "${meta.title}"`],
        notes: [
          'Theme: Clarity, as new charts start. Change it with the theme operations.',
          'No editor tab is open to show it; the Editor link below opens it.',
        ],
        project,
      }),
    );
    const saved = await store.get('chart-1');
    expect(saved).not.toBeNull();
    if (!saved) throw new Error('Chart not saved');
    expect(normalizeIdentities(parseProject(saved.body))).toEqual(normalizeIdentities(project));
  } finally {
    await client.close();
  }
});

test('invalid JSON is refused without writing a chart', async () => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    const bad = '{"type":';
    let message = '';
    try {
      newChartFromText(bad);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      message = error.message;
    }
    expect(clean(await client.callTool({ name: 'create_chart', arguments: { csv: bad } }))).toEqual(
      {
        ...textResult(message),
        isError: true,
      },
    );
    expect(await store.list()).toEqual([]);
  } finally {
    await client.close();
  }
});

test.each([
  'modern',
  'legacy',
] as const)('%s lists chart metadata, query matches and excludes trash', async (era) => {
  let now = 100;
  const { client, context, store } = await mcpClient({ era, now: () => now });
  try {
    const first = newChartFromText(csv);
    await saveChart(context, 'first', first, { expectedRevision: null });
    now = 200;
    const second = applyOperation(
      first,
      { name: 'document.rename', input: { title: 'Revenue' } },
      context,
    );
    if (!second.ok) throw new Error(second.message);
    await saveChart(context, 'second', second.project, { expectedRevision: null });
    await saveChart(context, 'second', second.project, { expectedRevision: 1 });
    await saveChart(context, 'another', first, { expectedRevision: null });
    now = 300;
    const body = '{bad';
    const meta = deriveMeta('damaged', body, null, now);
    await store.put({ meta, body });
    await saveChart(context, 'trashed', first, { expectedRevision: null });
    await store.delete('trashed', now);
    const metas = (await store.list()).sort(
      (a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id),
    );
    const lines = metas.map(
      (item) =>
        `${item.id}  ${item.title}  ${item.typeLabel}  revision ${item.revision}${item.status === 'ok' ? '' : ` (${item.status === 'damaged' ? 'damaged' : 'newer version'}: ${item.statusReason})`}`,
    );
    expect(clean(await client.callTool({ name: 'list_charts', arguments: {} }))).toEqual(
      textResult(['4 charts', ...lines].join('\n')),
    );
    expect(
      clean(await client.callTool({ name: 'list_charts', arguments: { query: 'rEvEnUe' } })),
    ).toEqual(textResult(`1 chart\n${lines.find((line) => line.startsWith('second  '))}`));
    expect(
      clean(await client.callTool({ name: 'list_charts', arguments: { query: 'absent' } })),
    ).toEqual(textResult('No charts match "absent".'));
    expect(
      clean(
        await client.callTool({
          name: 'list_charts',
          arguments: { query: `${'x'.repeat(200)}tail` },
        }),
      ),
    ).toEqual(textResult(`No charts match "${'x'.repeat(200)}".`));
  } finally {
    await client.close();
  }
});

test.each([
  'modern',
  'legacy',
] as const)('%s lists every chart type and its roles in gallery order', async (era) => {
  const { client } = await mcpClient({ era });
  try {
    const expected = [
      'Bars',
      '- bar: Bar. Roles: Labels (text or date); Values (number)',
      '- stacked-bar: Stacked bar. Roles: Labels (text or date); Values (number); Group by (text)',
      '- grouped-bar: Grouped bar. Roles: Labels (text or date); Values (number); Group by (text)',
      '- split-bars: Split bars. Roles: Labels (text or date); Values (number); Group by (text)',
      '- lollipop: Lollipop. Roles: Labels (text); Values (number); Group by (text)',
      '- dot: Dot plot. Roles: Labels (text); Values (number); Group by (text)',
      '- range: Range plot. Roles: Labels (text); Start (number); End (number)',
      '',
      'Columns',
      '- column: Column. Roles: Labels (text or date); Values (number)',
      '- stacked-column: Stacked column. Roles: Labels (date or text); Values (number); Group by (text)',
      '- grouped-column: Grouped column. Roles: Labels (date or text); Values (number); Group by (text)',
      '',
      'Lines and areas',
      '- line: Line. Roles: Labels (date or text or number); Values (number); Group by (text)',
      '- area: Area. Roles: Labels (date or text or number); Values (number); Group by (text)',
      '- stacked-area: Stacked area. Roles: Labels (date or text or number); Values (number); Group by (text)',
      '',
      'Parts of a whole',
      '- pie: Pie. Roles: Labels (text); Values (number)',
      '- donut: Donut. Roles: Labels (text); Values (number)',
      '- election-donut: Election donut. Roles: Labels (text); Values (number)',
      '',
      'Distribution',
      '- histogram: Histogram. Roles: Values (number)',
      '',
      'Correlation',
      '- point: Scatter. Roles: X (number); Y (number); Size (number); Group by (text)',
      '',
      'Tables and maps',
      '- table: Table. Roles: ',
      '- choropleth: Choropleth map. Roles: none. Needs geography: world-countries, us-states, us-counties or europe-countries.',
      '- symbolMap: Symbol map. Roles: none. Needs latitude and longitude columns, or a place column, and a geography to draw on (set it even with coordinates): world-countries, us-states, us-counties or europe-countries.',
    ].join('\n');
    expect(clean(await client.callTool({ name: 'list_chart_types', arguments: {} }))).toEqual(
      textResult(expected),
    );
  } finally {
    await client.close();
  }
});

test('rows create the same suggested project as equivalent CSV', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern', newId: () => 'chart-1' });
  try {
    const csv = 'place,value\n"North, ""A""",10\n"South\nEast",20';
    let project = newChartFromText(csv);
    const suggestion = applyOperation(
      project,
      { name: 'chartType.applyFirstSuggestion', input: {} },
      context,
    );
    if (!suggestion.ok) throw new Error(suggestion.message);
    project = suggestion.project;
    const result = await client.callTool({
      name: 'create_chart',
      arguments: {
        rows: [
          { place: 'North, "A"', value: 10 },
          { place: 'South\nEast', value: 20 },
        ],
        image: false,
      },
    });
    expect(clean(result)).toEqual(await createdResult(context, project));
    const saved = await store.get('chart-1');
    if (!saved) throw new Error('Missing chart');
    expect(normalizeIdentities(parseProject(saved.body))).toEqual(normalizeIdentities(project));
  } finally {
    await client.close();
  }
});

test('a named chart type is chosen by the chart type operation', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern', newId: () => 'chart-1' });
  try {
    const input = 'place,value\nNorth,10\nSouth,20';
    const expected = applyOperation(
      newChartFromText(input),
      { name: 'chartType.choose', input: { type: 'bar' } },
      context,
    );
    if (!expected.ok) throw new Error(expected.message);
    const result = await client.callTool({
      name: 'create_chart',
      arguments: { csv: input, type: 'bar', image: false },
    });
    expect(clean(result)).toEqual(await createdResult(context, expected.project));
    const saved = await store.get('chart-1');
    if (!saved) throw new Error('Missing chart');
    expect(normalizeIdentities(parseProject(saved.body))).toEqual(
      normalizeIdentities(expected.project),
    );
  } finally {
    await client.close();
  }
});

test('a newer saved chart is refused with its version message', async () => {
  const { NewerProjectError } = await import('@openstudio/core/project-format/version');
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'chart-1', newChartFromText(csv), { expectedRevision: null });
    const record = await store.get('chart-1');
    if (!record) throw new Error('Missing chart');
    const envelope = JSON.parse(record.body);
    envelope.version = 3;
    const body = JSON.stringify(envelope);
    await store.put({ ...record, body });
    let message = '';
    try {
      parseProject(body);
    } catch (error) {
      if (!(error instanceof NewerProjectError)) throw error;
      message = error.message;
    }
    expect(
      clean(await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } })),
    ).toEqual({ ...textResult(message), isError: true });
  } finally {
    await client.close();
  }
});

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

test('an unbuildable named type returns the operation refusal without writing', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    const csv = 'name\nAlice\nBob';
    const refusal = applyOperation(
      newChartFromText(csv),
      { name: 'chartType.choose', input: { type: 'point' } },
      context,
    );
    if (refusal.ok) throw new Error('Expected refusal');
    const result = await client.callTool({
      name: 'create_chart',
      arguments: { csv, type: 'point' },
    });
    expect(clean(result)).toEqual({ ...textResult(refusal.message), isError: true });
    expect(await store.list()).toEqual([]);
  } finally {
    await client.close();
  }
});

test('data with no suggestion stays a table', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern', newId: () => 'chart-1' });
  try {
    const csv = 'name\nAlice\nBob';
    const expected = newChartFromText(csv);
    const result = await client.callTool({
      name: 'create_chart',
      arguments: { csv, image: false },
    });
    const meta = deriveMeta('chart-1', serializeProject(expected), null, 100);
    expect(clean(result)).toEqual(
      await writeResult(context, {
        id: 'chart-1',
        revision: 1,
        labels: [`Created ${meta.typeLabel} "${meta.title}"`],
        notes: [
          'Theme: Clarity, as new charts start. Change it with the theme operations.',
          'No chart type fits these columns, so it stays a table.',
          'No editor tab is open to show it; the Editor link below opens it.',
        ],
        project: expected,
      }),
    );
    const saved = await store.get('chart-1');
    if (!saved) throw new Error('Missing chart');
    expect(normalizeIdentities(parseProject(saved.body))).toEqual(normalizeIdentities(expected));
  } finally {
    await client.close();
  }
});

test.each([
  [{ rows: { a: 1 } }, 'rows: Invalid input: expected array, received object'],
  [{ rows: [1] }, 'rows.0: Invalid input: expected record, received number'],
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

test('read_chart withholds identity values while exposing prepared rows', async () => {
  const { fixture } = await import('@openstudio/core/test/assistant-fixtures');
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const project = fixture('revenue');
    const identity = String(project.source[0].id);
    const expected = renderContext(buildAssistantContext(project, { sendRows: true }));
    expect(expected).not.toContain(identity);
    expect(expected).toContain('Amazon');
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    expect(
      clean(await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } })),
    ).toEqual(textResult(expected, 'Revision: 1', chartLinkLine(context.origin, 'chart-1')));
  } finally {
    await client.close();
  }
});

test('unbuildable first suggestions leave repeated categories as a table', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern', newId: () => 'chart-1' });
  try {
    const csv = 'region,product,sales\nWest,A,2\nWest,B,3';
    const project = newChartFromText(csv);
    const suggestion = applyOperation(
      project,
      { name: 'chartType.applyFirstSuggestion', input: {} },
      context,
    );
    if (suggestion.ok || suggestion.message !== 'Choose a chart type.')
      throw new Error('Expected no buildable suggestion');
    const result = await client.callTool({
      name: 'create_chart',
      arguments: { csv, image: false },
    });
    const meta = deriveMeta('chart-1', serializeProject(project), null, 100);
    expect(clean(result)).toEqual(
      await writeResult(context, {
        id: 'chart-1',
        revision: 1,
        labels: [`Created ${meta.typeLabel} "${meta.title}"`],
        notes: [
          'Theme: Clarity, as new charts start. Change it with the theme operations.',
          'No chart type fits these columns, so it stays a table.',
          'No editor tab is open to show it; the Editor link below opens it.',
        ],
        project,
      }),
    );
    const saved = await store.get('chart-1');
    if (!saved) throw new Error('Missing chart');
    expect(normalizeIdentities(parseProject(saved.body))).toEqual(normalizeIdentities(project));
  } finally {
    await client.close();
  }
});
