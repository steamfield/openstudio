/** Covers create_chart: suggested charts, named types, refusals and editor-open requests. */
import { expect, onTestFinished, test } from 'bun:test';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createFileStore } from '../../src/file-store/file-store';
import { saveChart } from '../../src/mcp/chart-target';
import { createChart } from '../../src/mcp/create-chart';
import { textResult, writeResult } from '../../src/mcp/results';
import { mcpClient, mcpTestApp } from '../helpers/mcp-client';
import { textOf } from '../helpers/mcp-results';
import { tempFolder } from '../helpers/temp-folder';
import { clean, createdResult, csv, normalizeIdentities } from './chart-tools.test-support';
import { estimate, starterWarning } from './receipt.test-support';

test.each(['modern', 'legacy'] as const)(
  '%s creates a suggested chart and applies its title',
  async (era) => {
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
            'Theme: "Clarity" (id "clarity"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
            'Showing value by year.',
            'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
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
  },
);

test('invalid JSON is refused without writing a chart', async () => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    const bad = '{"type":';
    const message = 'This is not valid JSON. Check it and try again.';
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
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'chart-1', newChartFromText(csv), { expectedRevision: null });
    const record = await store.get('chart-1');
    if (!record) throw new Error('Missing chart');
    const envelope = JSON.parse(record.body);
    envelope.version = 6;
    envelope.writtenBy = '99.0.0';
    const body = JSON.stringify(envelope);
    await store.put({ ...record, body });
    const message = 'Saved by OpenStudio 99.0.0. Update this install to open it.';
    expect(
      clean(await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } })),
    ).toEqual({ ...textResult(message), isError: true });
  } finally {
    await client.close();
  }
});

test('an unbuildable named type returns the operation refusal without writing', async () => {
  const { client, store } = await mcpClient({ era: 'modern' });
  try {
    const csv = 'name\nAlice\nBob';
    const message = 'Needs one numeric column';
    const result = await client.callTool({
      name: 'create_chart',
      arguments: { csv, type: 'point' },
    });
    expect(clean(result)).toEqual({ ...textResult(message), isError: true });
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
          'Theme: "Clarity" (id "clarity"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
          'Studio could not suggest a chart, so this stays a table. Name a type from list_chart_types to try it.',
          'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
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

test('unbuildable first suggestions leave repeated categories as a table', async () => {
  const { client, store } = await mcpClient({ era: 'modern', newId: () => 'chart-1' });
  try {
    const csv = 'region,product,sales\nWest,A,2\nWest,B,3';
    const project = newChartFromText(csv);
    const result = await client.callTool({
      name: 'create_chart',
      arguments: { csv, image: false },
    });
    const view = (lines: string) =>
      [
        `title: "What does your data show?"; ${lines}`,
        'Legend: none',
        'Table: 2 of 2 rows; columns "region", "product", "sales"; phone overflow: no',
        starterWarning,
      ].join('\n');
    expect(clean(result)).toEqual(
      textResult(
        'Created Table "What does your data show?"',
        'Theme: "Clarity" (id "clarity"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
        'Studio could not build its first suggestion, so this stays a table. Try grouped-bar or grouped-column.',
        'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
        'Chart: chart-1',
        'Revision: 1',
        'Editor: http://127.0.0.1/#/chart/chart-1',
        'File: /tmp/example/charts/chart-1.studio.json',
        `${estimate}\n3 columns, 2 rows`,
        `chart (768 x 480 px)\n${view('1 line')}`,
        `phone (320 x 400 px)\n${view('2 lines')}`,
      ),
    );
    for (const type of ['grouped-bar', 'grouped-column'] as const) {
      const grouped = await client.callTool({
        name: 'create_chart',
        arguments: { id: type, csv, type, image: false },
      });
      expect(grouped.isError).toBeUndefined();
      expect(parseProject((await store.get(type))?.body ?? '').chartType).toBe(type);
    }
    const saved = await store.get('chart-1');
    if (!saved) throw new Error('Missing chart');
    expect(normalizeIdentities(parseProject(saved.body))).toEqual(normalizeIdentities(project));
  } finally {
    await client.close();
  }
});

test.each(['a.b', 'a/b', 'x'.repeat(65), ''])(
  'refuses invalid chart id %j before writing',
  async (id) => {
    const { client, store } = await mcpClient({ era: 'modern' });
    onTestFinished(() => client.close());
    for (const name of ['create_chart', 'duplicate_chart']) {
      const args = name === 'create_chart' ? { id, csv } : { id: 'source', newId: id, revision: 1 };
      expect(clean(await client.callTool({ name, arguments: args }))).toEqual({
        ...textResult(
          `Input validation error: Invalid arguments for tool ${name}: ${name === 'create_chart' ? 'id' : 'newId'}: Use 1 to 64 letters, digits or hyphens for the chart id.`,
        ),
        isError: true,
      });
    }
    expect(await store.list({ includeDeleted: true })).toEqual([]);
  },
);

test.each([false, true])(
  'a taken id is refused before import or copying (trashed=%j)',
  async (trashed) => {
    const { client, context, store } = await mcpClient({ era: 'modern' });
    onTestFinished(() => client.close());
    const id = 'existing';
    await saveChart(context, id, newChartFromText('name\nOriginal'), { expectedRevision: null });
    if (trashed) await store.delete(id, 100);
    const before = await store.get(id);
    const message = trashed
      ? 'existing is in Trash. The author can restore it in the editor, or choose another id.'
      : 'A chart called existing exists. Read it with read_chart and use change_chart.';
    for (const [name, args] of [
      ['create_chart', { id, csv: '{"type":' }],
      ['duplicate_chart', { id: 'absent', newId: id, revision: 1 }],
    ] as const) {
      expect(clean(await client.callTool({ name, arguments: args }))).toEqual({
        ...textResult(message),
        isError: true,
      });
      expect(await store.get(id)).toEqual(before);
    }
  },
);

test('a competing save after the id check wins without losing its chart', async () => {
  const library = createMemoryStore();
  const body = serializeProject(newChartFromText('name\nOriginal'));
  const store = {
    ...library,
    async put(...args: Parameters<typeof library.put>) {
      await library.put(
        { meta: deriveMeta('income', body, null, 100), body },
        { expectedRevision: null },
      );
      return library.put(...args);
    },
  };
  const { client } = await mcpClient({ era: 'modern', store });
  onTestFinished(() => client.close());
  expect(
    clean(await client.callTool({ name: 'create_chart', arguments: { id: 'income', csv } })),
  ).toEqual({
    ...textResult('A chart called income exists. Read it with read_chart and use change_chart.'),
    isError: true,
  });
  expect(await library.get('income')).toEqual({
    meta: { ...deriveMeta('income', body, null, 100), revision: 1 },
    body,
  });
});

test.each([
  [
    'two sources',
    { spec: revenueSpec, csv },
    'Input validation error: Invalid arguments for tool create_chart: Supply exactly one of csv, rows, columnar or spec.',
  ],
  [
    'a remote URL',
    { spec: { ...revenueSpec, data: { url: 'https://example.invalid/data' } } },
    'Supply the rows in the spec instead of a data.url.',
  ],
  [
    'a top-level prototype key',
    { spec: { ...revenueSpec, ['__proto__']: {} } },
    'Remove reserved keys (__proto__, constructor or prototype) from the spec.',
  ],
  [
    'a prototype key',
    {
      spec: { ...revenueSpec, data: revenueSpec.data.map((row) => ({ ...row, ['__proto__']: 1 })) },
    },
    'Remove reserved keys (__proto__, constructor or prototype) from the spec.',
  ],
  [
    'a graph',
    {
      spec: {
        type: 'graph',
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [{ source: 'a', target: 'b' }],
      },
    },
    'Studio edits single charts, tables and maps. This link holds a different kind of OpenChart graphic.',
  ],
] as const)('create_chart refuses %s in a spec without writing', async (_, args, message) => {
  const { client, store } = await mcpClient({ era: 'modern' });
  onTestFinished(() => client.close());
  expect(clean(await client.callTool({ name: 'create_chart', arguments: args }))).toEqual({
    ...textResult(message),
    isError: true,
  });
  expect(await store.list({ includeDeleted: true })).toEqual([]);
});

test('an oversized spec is refused at the import limit even for a direct call', async () => {
  const { context, store } = mcpTestApp();
  const spec = { ...revenueSpec, chrome: { title: 'é'.repeat(2_500_000) } };
  expect(await createChart({ spec }, context)).toEqual({
    ...textResult('Choose a document smaller than 5 MB.'),
    isError: true,
  });
  expect(await store.list()).toEqual([]);
});

test('a table suggested for too many categories tells the agent how to name a type', async () => {
  const { client } = await mcpClient({ era: 'modern' });
  onTestFinished(() => client.close());
  const rows = Array.from({ length: 51 }, (_, i) => ({ region: `Place ${i}`, value: i }));
  const reply = await client.callTool({ name: 'create_chart', arguments: { rows, open: false } });
  expect(
    textOf(reply)
      .split('\n\n')
      .filter((line) => line.includes('list_chart_types')),
  ).toEqual(['Studio suggested a table. Name a type from list_chart_types to try it.']);
});

test('new charts request an editor open only when enabled and report the result', async () => {
  const folder = tempFolder('studio-open-result-');
  const store = await createFileStore(folder, { now: () => 100 });
  const { app, client, context } = await mcpClient({ era: 'modern', store });
  const stream = await app.request('/_studio/v1/events', {
    headers: { host: '127.0.0.1', 'x-openstudio-token': 'test-token' },
  });
  if (!stream.body) throw new Error('Missing event stream');
  const reader = stream.body.getReader();
  const decoder = new TextDecoder();
  expect(decoder.decode((await reader.read()).value)).toBe(': ping\n\n');
  try {
    for (const [index, open] of [true, true, false].entries()) {
      const id = `chart-${index + 1}`;
      if (index === 1) {
        const reported = await app.request('/_studio/v1/presence', {
          method: 'PUT',
          headers: {
            host: '127.0.0.1',
            origin: 'http://127.0.0.1',
            'x-openstudio-token': 'test-token',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ tab: 'editor', chart: null, visible: true }),
        });
        expect([reported.status, await reported.text()]).toEqual([204, '']);
      }
      const result = clean(
        await client.callTool({
          name: 'create_chart',
          arguments: { csv: 'name\nAlice', open, image: false },
        }),
      );
      const saved = await store.get(id);
      if (!saved) throw new Error('Missing created chart');
      const notes = [
        'Theme: "Clarity" (id "clarity"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
        'Studio could not suggest a chart, so this stays a table. Name a type from list_chart_types to try it.',
      ];
      if (index === 0)
        notes.push(
          'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
        );
      expect(result).toEqual(
        await writeResult(context, {
          id,
          revision: 1,
          labels: [`Created ${saved.meta.typeLabel} "${saved.meta.title}"`],
          notes,
          project: parseProject(saved.body),
        }),
      );
    }
    // A final targeted event bounds the full sequence, including unwanted open requests.
    expect(context.requestOpen('barrier')).toBe(true);
    const frames: string[] = [];
    for (let index = 0; index < 5; index++)
      frames.push(decoder.decode((await reader.read()).value));
    expect(frames).toEqual([
      'data: {"id":"chart-1","revision":1}\n\n',
      'data: {"id":"chart-2","revision":1}\n\n',
      'data: {"type":"open","id":"chart-2","tab":"editor"}\n\n',
      'data: {"id":"chart-3","revision":1}\n\n',
      'data: {"type":"open","id":"barrier","tab":"editor"}\n\n',
    ]);
  } finally {
    await reader.cancel();
    await client.close();
    await store.close();
  }
});

test.each([{ type: undefined }, { type: 'bar' }])(
  'JSON projects keep their theme and apply only an explicit type: $type',
  async ({ type }) => {
    const { client, context, store } = await mcpClient({ era: 'modern' });
    try {
      const project = newChartFromText('name,value\nAlice,10\nBob,20');
      const csv = serializeProject({
        ...project,
        spec: {
          ...project.spec,
          theme: { colors: { background: { light: '#fafafa', dark: '#111111' } } },
        },
      });
      let expected = parseProject(csv);
      if (type !== undefined) {
        const chosen = applyOperation(
          expected,
          { name: 'chartType.choose', input: { type } },
          context,
        );
        if (!chosen.ok) throw new Error(chosen.message);
        expected = chosen.project;
      }
      const meta = deriveMeta('chart-1', serializeProject(expected), null, context.now());
      expect(
        clean(
          await client.callTool({ name: 'create_chart', arguments: { csv, type, image: false } }),
        ),
      ).toEqual(
        await writeResult(context, {
          id: 'chart-1',
          revision: 1,
          labels: [`Created ${meta.typeLabel} "${meta.title}"`],
          notes: [
            'Theme: saved snapshot with no known reference. Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
            ...(type ? ['Showing value by name.'] : []),
            'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
          ],
          project: expected,
        }),
      );
      const saved = await store.get('chart-1');
      if (!saved) throw new Error('Missing created chart');
      expect(parseProject(saved.body)).toEqual(parseProject(serializeProject(expected)));
    } finally {
      await client.close();
    }
  },
);

test('the creation receipt distinguishes the plotted year from the other available year', async () => {
  const { client } = await mcpClient({ era: 'modern' });
  try {
    const receipt = await client.callTool({
      name: 'create_chart',
      arguments: { csv: 'State,2023,2024\nMaryland,98461,101652\nUtah,91750,93421', image: false },
    });
    expect(
      textOf(receipt)
        .split('\n\n')
        .filter((line) => line.startsWith('Showing ')),
    ).toEqual(['Showing 2023 by State. 2024 is available. Pass value to plot another.']);
  } finally {
    await client.close();
  }
});
