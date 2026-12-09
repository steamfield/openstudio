import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildAssistantContext } from '@openstudio/core/assistant/context';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { MAX_PROJECT_BYTES, parseProject, serializeProject } from '@openstudio/core/project';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { createFileStore } from '../../src/file-store/file-store';
import { saveChart } from '../../src/mcp/chart-target';
import { createChart } from '../../src/mcp/chart-tools';
import { textResult, writeResult } from '../../src/mcp/results';
import { mcpClient } from '../helpers/mcp-client';

function clean(result: { content: unknown; isError?: boolean }) {
  return {
    content: result.content,
    ...(result.isError === undefined ? {} : { isError: result.isError }),
  };
}

test('empty folders and newer charts have complete list results', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    expect(clean(await client.callTool({ name: 'list_charts', arguments: {} }))).toEqual(
      textResult('No charts in this folder.'),
    );
    const body = JSON.stringify({ format: 'openchart-studio', version: 4 });
    const meta = deriveMeta('future', body, null, context.now());
    await store.put({ meta, body });
    expect(clean(await client.callTool({ name: 'list_charts', arguments: {} }))).toEqual(
      textResult(
        `1 chart\nfuture  ${meta.title}  ${meta.typeLabel}  revision 1 (newer version: ${meta.statusReason})`,
      ),
    );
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
  const folder = await mkdtemp(join(tmpdir(), 'studio-open-result-'));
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
        'Theme: Clarity, as new charts start. Change it with the theme operations.',
        'No chart type fits these columns, so it stays a table.',
      ];
      if (index === 0)
        notes.push('No editor tab is open to show it; the Editor link below opens it.');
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
    await rm(folder, { recursive: true, force: true });
  }
});

test('oversized CSV and non-plain rows are refused before import or saving', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    for (const [input, message] of [
      [{ csv: 'é'.repeat(MAX_PROJECT_BYTES / 2 + 1) }, 'Choose a document smaller than 20 MB.'],
      [{ rows: [new Date()] }, 'Supply rows as an array of plain objects keyed by column name.'],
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
          'Theme: Clarity, as new charts start. Change it with the theme operations.',
          'No editor tab is open to show it; the Editor link below opens it.',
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
          'Theme: Clarity, as new charts start. Change it with the theme operations.',
          'No chart type fits these columns, so it stays a table.',
          'No editor tab is open to show it; the Editor link below opens it.',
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

test.each([
  { type: undefined },
  { type: 'bar' },
])('JSON projects keep their theme and apply only an explicit type: $type', async ({ type }) => {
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
        notes: ['No editor tab is open to show it; the Editor link below opens it.'],
        project: expected,
      }),
    );
    const saved = await store.get('chart-1');
    if (!saved) throw new Error('Missing created chart');
    expect(parseProject(saved.body)).toEqual(parseProject(serializeProject(expected)));
  } finally {
    await client.close();
  }
});
