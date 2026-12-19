/** Covers create_chart: suggested charts, named types, refusals and editor-open requests. */
import { expect, test } from 'bun:test';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { createFileStore } from '../../src/file-store/file-store';
import { saveChart } from '../../src/mcp/chart-target';
import { textResult, writeResult } from '../../src/mcp/results';
import { mcpClient } from '../helpers/mcp-client';
import { textOf } from '../helpers/mcp-results';
import { tempFolder } from '../helpers/temp-folder';
import { clean, createdResult, csv, normalizeIdentities } from './chart-tools.test-support';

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
    envelope.version = 6;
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
          'Theme: "Clarity" (id "clarity"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
          'No chart type fits these columns, so it stays a table.',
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
          'Theme: "Clarity" (id "clarity"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
          'No chart type fits these columns, so it stays a table.',
          'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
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

test('creating with an existing id refuses without replacing or reviving it', async () => {
  const { client, context, store } = await mcpClient({
    era: 'modern',
    newId: () => 'existing',
  });
  try {
    await saveChart(context, 'existing', newChartFromText('name\nOriginal'), {
      expectedRevision: null,
    });
    for (const trashed of [false, true]) {
      if (trashed) await store.delete('existing', 100);
      const before = await store.get('existing');
      expect(
        clean(await client.callTool({ name: 'create_chart', arguments: { csv: 'name\nNew' } })),
      ).toEqual({ ...textResult('This chart was changed in another tab.'), isError: true });
      expect(await store.get('existing')).toEqual(before);
    }
  } finally {
    await client.close();
  }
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
        'No chart type fits these columns, so it stays a table.',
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
    ).toEqual(['Showing 2023 by State. 2024 is available.']);
  } finally {
    await client.close();
  }
});
