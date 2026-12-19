/** Covers MCP tools acting on the chart the editor reports as open, and the change labels they emit. */
import { expect, onTestFinished, test } from 'bun:test';
import { identityColumns } from '@openstudio/core/assistant/withheld';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject } from '@openstudio/core/project';
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { fixture } from '@openstudio/core/test/assistant-fixtures';
import { createFileStore } from '../../src/file-store/file-store';
import { saveChart } from '../../src/mcp/chart-target';
import { textResult } from '../../src/mcp/results';
import { mcpClient } from '../helpers/mcp-client';
import { clean, textOf } from '../helpers/mcp-results';
import { tempFolder } from '../helpers/temp-folder';

async function report(
  app: Awaited<ReturnType<typeof mcpClient>>['app'],
  chart: string | null,
  visible = true,
) {
  const response = await app.request('/_studio/v1/presence', {
    method: 'PUT',
    headers: {
      host: '127.0.0.1',
      origin: 'http://127.0.0.1',
      'x-openstudio-token': 'test-token',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ tab: 'tab-1', chart, visible }),
  });
  expect(response.status).toBe(204);
}

function normalize(project: ReturnType<typeof parseProject>): unknown {
  const ids = new Map<unknown, string>();
  const { rows } = identityColumns(project);
  project.source.forEach((row, index) => {
    for (const key of rows) if (row[key] !== undefined) ids.set(row[key], `row-${index}`);
  });
  const visit = (value: unknown): unknown => {
    if (ids.has(value)) return ids.get(value);
    if (Array.isArray(value)) return value.map(visit);
    if (isPlainObject(value))
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, visit(item)]));
    return value;
  };
  return visit(project);
}

test.each([
  ...(['modern', 'legacy'] as const).flatMap(
    (era) =>
      [
        [era, 'read_chart', {}],
        [era, 'check_chart', {}],
        [
          era,
          'change_chart',
          {
            operations: [{ name: 'axis.setTitle', input: { axis: 'y', title: 'Amount' } }],
            image: false,
          },
        ],
        [era, 'replace_data', { csv: 'company,year,revenue\nAmazon,2024,100', image: false }],
      ] as const,
  ),
])('%s %s uses the chart reported by the editor', async (era, name, args) => {
  const { app, client, context, store } = await mcpClient({ era });
  onTestFinished(() => client.close());
  const control = await mcpClient({ era });
  onTestFinished(() => control.client.close());
  await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
  await saveChart(context, 'chart-2', fixture('revenue'), { expectedRevision: null });
  await saveChart(control.context, 'chart-2', fixture('revenue'), { expectedRevision: null });
  const untouched = await store.get('chart-1');
  if (name === 'read_chart') {
    const absent = await client.callTool({ name, arguments: {} });
    expect({ content: absent.content, isError: absent.isError }).toEqual({
      ...textResult(
        'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
      ),
      isError: true,
    });
  }
  await report(app, 'chart-2');
  const expected = await control.client.callTool({ name, arguments: { ...args, id: 'chart-2' } });
  const result = await client.callTool({ name, arguments: args });
  expect(result.isError).not.toBe(true);
  expect(result.content).toEqual(expected.content);
  const saved = await store.get('chart-2');
  expect(saved?.meta.revision).toBe(name === 'change_chart' || name === 'replace_data' ? 2 : 1);
  expect(await store.get('chart-1')).toEqual(untouched);
  if (!saved) throw new Error('Missing chart');
  const project = parseProject(saved.body);
  const expectedSaved = await control.store.get('chart-2');
  if (!expectedSaved) throw new Error('Missing control chart');
  expect(normalize(project)).toEqual(normalize(parseProject(expectedSaved.body)));
  if (name === 'change_chart')
    expect(project.spec).toMatchObject({ encoding: { y: { axis: { title: 'Amount' } } } });
  if (name === 'replace_data')
    expect(project.source.map(({ company, revenue }) => ({ company, revenue }))).toEqual([
      { company: 'Amazon', revenue: 100 },
    ]);
});

test.each(['check_chart', 'change_chart', 'replace_data'] as const)(
  '%s refuses an absent target when no editor tab is visible',
  async (name) => {
    const { client } = await mcpClient({ era: 'modern' });
    onTestFinished(() => client.close());
    let args: Record<string, unknown> = {};
    if (name === 'change_chart')
      args = { operations: [{ name: 'axis.setTitle', input: { axis: 'y', title: 'Amount' } }] };
    if (name === 'replace_data') args = { csv: 'x\n1' };
    const result = await client.callTool({ name, arguments: args });
    expect({ content: result.content, isError: result.isError }).toEqual({
      ...textResult(
        'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
      ),
      isError: true,
    });
  },
);

test.each(['modern', 'legacy'] as const)(
  '%s list_charts marks only the visible target',
  async (era) => {
    const { app, client, context } = await mcpClient({ era });
    onTestFinished(() => client.close());
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    await saveChart(context, 'chart-2', fixture('revenue'), { expectedRevision: null });
    const before = await client.callTool({ name: 'list_charts', arguments: {} });
    await report(app, 'chart-2');
    const after = await client.callTool({ name: 'list_charts', arguments: {} });
    const listing =
      '2 charts\nchart-1  Amazon pulls away from its peers  Line chart  revision 1\nchart-2  Amazon pulls away from its peers  Line chart  revision 1';
    expect(before.content).toEqual(textResult(listing).content);
    expect(after.content).toEqual(textResult(`${listing}  (visible in the editor)`).content);
  },
);

test.each(
  (['modern', 'legacy'] as const).flatMap(
    (era) =>
      [
        [era, 'change_chart'],
        [era, 'replace_data'],
      ] as const,
  ),
)(
  '%s %s carries its client name, operation label and target in the file event',
  async (era, name) => {
    const folder = tempFolder('studio-agent-origin-');
    const store = await createFileStore(folder, { now: () => 100 });
    onTestFinished(() => store.close());
    const { client, context } = await mcpClient({ era, store });
    onTestFinished(() => client.close());
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    const events: unknown[] = [];
    onTestFinished(store.subscribe((event) => events.push(event)));
    if (name === 'replace_data') {
      const before = await store.get('chart-1');
      const preview = await client.callTool({
        name,
        arguments: {
          id: 'chart-1',
          revision: 1,
          csv: 'company,year,revenue\nAmazon,2024,100',
          preview: true,
        },
      });
      expect(preview.isError).toBeUndefined();
      expect(preview.structuredContent).toEqual({
        id: 'chart-1',
        revision: 1,
        codes: [],
        lines: expect.any(Array),
      });
      expect(events).toEqual([]);
      expect(await store.get('chart-1')).toEqual(before);
    }
    const result = await client.callTool({
      name,
      arguments:
        name === 'change_chart'
          ? {
              id: 'chart-1',
              operations: [{ name: 'axis.setTitle', input: { axis: 'y', title: 'Amount' } }],
              image: false,
            }
          : { id: 'chart-1', csv: 'company,year,revenue\nAmazon,2024,100', image: false },
    });
    expect(result.isError).not.toBe(true);
    expect(events).toEqual([
      {
        id: 'chart-1',
        revision: 2,
        change: {
          by: era === 'modern' ? 'test' : 'An agent',
          changes:
            name === 'change_chart'
              ? [
                  {
                    operation: 'axis.setTitle',
                    label: 'Set the vertical axis title to “Amount”',
                    ref: 'axis:y',
                  },
                ]
              : [{ operation: 'data.replaceData', label: 'Replace data' }],
        },
      },
    ]);
  },
);

test.each(['modern', 'legacy'] as const)(
  '%s creating a chart requests an open only when enabled and an editor tab is visible',
  async (era) => {
    const folder = tempFolder('studio-open-');
    const store = await createFileStore(folder, { now: () => 100 });
    onTestFinished(() => store.close());
    const { app, client } = await mcpClient({ era, store });
    onTestFinished(() => client.close());
    await report(app, 'chart-existing');
    const stream = await app.request('/_studio/v1/events', {
      headers: { host: '127.0.0.1', 'x-openstudio-token': 'test-token' },
    });
    if (!stream.body) throw new Error('Missing event stream');
    const reader = stream.body.getReader();
    onTestFinished(() => reader.cancel());
    const decoder = new TextDecoder();
    expect(decoder.decode((await reader.read()).value)).toBe(': ping\n\n');
    const noOpen = await client.callTool({
      name: 'create_chart',
      arguments: { csv: 'year,value\n2022,10\n2023,20', open: false, image: false },
    });
    expect(noOpen.isError).not.toBe(true);
    const created = await client.callTool({
      name: 'create_chart',
      arguments: { csv: 'year,value\n2022,10\n2023,20', image: false },
    });
    expect(created.isError).not.toBe(true);
    expect(JSON.stringify(created.content)).not.toContain('No visible editor tab.');
    const barrier = await client.callTool({
      name: 'create_chart',
      arguments: { csv: 'year,value\n2022,10\n2023,20', open: false, image: false },
    });
    expect(barrier.isError).not.toBe(true);
    // The first two frames are chart writes; the next is the single targeted open request.
    expect(decoder.decode((await reader.read()).value)).toBe(
      'data: {"id":"chart-1","revision":1}\n\n',
    );
    expect(decoder.decode((await reader.read()).value)).toBe(
      'data: {"id":"chart-2","revision":1}\n\n',
    );
    expect(decoder.decode((await reader.read()).value)).toBe(
      'data: {"type":"open","id":"chart-2","tab":"tab-1"}\n\n',
    );
    expect(decoder.decode((await reader.read()).value)).toBe(
      'data: {"id":"chart-3","revision":1}\n\n',
    );
  },
);

test('a batch emits every change label and formatted target in operation order', async () => {
  const folder = tempFolder('studio-agent-batch-');
  const store = await createFileStore(folder, { now: () => 100 });
  onTestFinished(() => store.close());
  const { client, context } = await mcpClient({ era: 'modern', store });
  onTestFinished(() => client.close());
  await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
  const events: unknown[] = [];
  onTestFinished(store.subscribe((event) => events.push(event)));
  const result = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [
        { name: 'document.rename', input: { title: 'Edited' } },
        { name: 'axis.setTitle', input: { axis: 'y', title: 'Amount' } },
      ],
      image: false,
    },
  });
  expect(result.isError).not.toBe(true);
  expect(events).toEqual([
    {
      id: 'chart-1',
      revision: 2,
      change: {
        by: 'test',
        changes: [
          { operation: 'document.rename', label: 'Rename to “Edited”', ref: 'chrome:title' },
          {
            operation: 'axis.setTitle',
            label: 'Set the vertical axis title to “Amount”',
            ref: 'axis:y',
          },
        ],
      },
    },
  ]);
});

test.each(['modern', 'legacy'] as const)(
  '%s an explicit id and revision keep editing the named chart while the editor hides and switches charts',
  async (era) => {
    const { app, client, context, store } = await mcpClient({ era });
    onTestFinished(() => client.close());
    await saveChart(context, 'chart-1', fixture('revenue'), { expectedRevision: null });
    await saveChart(context, 'chart-2', fixture('revenue'), { expectedRevision: null });
    const call = async (name: string, args: Record<string, unknown>) =>
      clean(await client.callTool({ name, arguments: args }));
    const rename = (title: string, revision: number) => ({
      id: 'chart-2',
      revision,
      operations: [{ name: 'document.rename' as const, input: { title } }],
      image: false,
    });
    await report(app, 'chart-2');
    const visible = await call('read_chart', {});
    expect(visible.isError).toBeUndefined();
    expect(visible).toEqual(await call('read_chart', { id: 'chart-2' }));
    await report(app, 'chart-2', false);
    expect(await call('read_chart', {})).toEqual({
      ...textResult(
        'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
      ),
      isError: true,
    });
    expect(await call('change_chart', { operations: rename('Hidden', 1).operations })).toEqual({
      ...textResult(
        'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
      ),
      isError: true,
    });
    expect(textOf(await client.callTool({ name: 'list_charts', arguments: {} }))).toBe(
      '2 charts\nchart-1  Amazon pulls away from its peers  Line chart  revision 1\nchart-2  Amazon pulls away from its peers  Line chart  revision 1',
    );
    const untouched = await store.get('chart-1');
    expect((await call('change_chart', rename('Background edit', 1))).isError).toBeUndefined();
    await report(app, 'chart-1');
    expect((await call('change_chart', rename('Pinned edit', 2))).isError).toBeUndefined();
    const before = await store.get('chart-2');
    expect(await call('change_chart', rename('Stale edit', 2))).toEqual({
      ...textResult(
        'This chart is at revision 3, not 2. Read it again with read_chart before changing it.',
      ),
      isError: true,
    });
    expect(await store.get('chart-2')).toEqual(before);
    let expected = fixture('revenue');
    for (const title of ['Background edit', 'Pinned edit']) {
      const renamed = applyOperation(expected, rename(title, 1).operations[0], context);
      if (!renamed.ok) throw new Error(renamed.message);
      expected = renamed.project;
    }
    expect(before?.meta.revision).toBe(3);
    expect(parseProject(before?.body ?? '')).toEqual(expected);
    expect(await store.get('chart-1')).toEqual(untouched);
  },
);
