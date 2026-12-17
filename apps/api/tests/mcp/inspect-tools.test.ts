import { expect, test } from 'bun:test';
import { computeRows } from '@openstudio/core/assistant/compute';
import { applyOperation } from '@openstudio/core/operations/apply';
import { formatReport } from '@openstudio/core/render-report/format';
import { renderReport } from '@openstudio/core/render-report/report';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import { fixture } from '@openstudio/core/test/assistant-fixtures';
import { brokenFilterChart } from '@openstudio/core/test/fixtures/broken-recipe';
import { saveChart } from '../../src/mcp/chart-target';
import { textResult } from '../../src/mcp/results';
import { mcpClient } from '../helpers/mcp-client';
import { clean } from '../helpers/mcp-results';
import { render } from './render.test-support';

test.each(['modern', 'legacy'] as const)('%s checks the complete revenue report', async (era) => {
  const { client, context } = await mcpClient({ era });
  try {
    const project = fixture('revenue');
    await saveChart(context, 'revenue', project, { expectedRevision: null });
    const report = formatReport(renderReport(project, reportSizes(project)));
    expect(
      clean(await client.callTool({ name: 'check_chart', arguments: { id: 'revenue' } })),
    ).toEqual(textResult('Chart: revenue', 'Revision: 1', report));
  } finally {
    await client.close();
  }
});

test.each([
  'modern',
  'legacy',
] as const)('%s computes prepared rows without changing the chart', async (era) => {
  const { client, context, store } = await mcpClient({ era });
  try {
    const filtered = applyOperation(
      fixture('revenue'),
      {
        name: 'recipe.setFilter',
        input: { match: 'all', conditions: [{ column: 'revenue', op: 'gte', value: '300' }] },
      },
      context,
    );
    if (!filtered.ok) throw new Error(filtered.message);
    const project = filtered.project;
    await saveChart(context, 'revenue', project, { expectedRevision: null });
    const before = await store.get('revenue');
    const input = {
      transforms: [{ filter: { field: 'company', equal: 'Amazon' } }],
      columns: ['year', 'revenue'],
    };
    const expected = computeRows(project, input, { sendRows: true });
    const result = await client.callTool({
      name: 'compute_rows',
      arguments: { id: 'revenue', ...input },
    });
    expect(result.isError).not.toBe(true);
    expect(result.content).toEqual([{ type: 'text', text: JSON.stringify(expected) }]);
    expect(await store.get('revenue')).toEqual(before);
  } finally {
    await client.close();
  }
});

test('compute_rows refuses an invalid field', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const project = fixture('revenue');
    await saveChart(context, 'revenue', project, { expectedRevision: null });
    let message = '';
    try {
      computeRows(project, { transforms: [], columns: ['missing'] }, { sendRows: true });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      message = error.message;
    }
    if (!message) throw new Error('Expected missing field refusal');
    const result = await client.callTool({
      name: 'compute_rows',
      arguments: { id: 'revenue', transforms: [], columns: ['missing'] },
    });
    expect(clean(result)).toEqual({ ...textResult(message), isError: true });
  } finally {
    await client.close();
  }
});

test.each([
  'modern',
  'legacy',
] as const)('%s lists the complete exposed operation set and filters by area', async (era) => {
  const { assistantTools } = await import('@openstudio/core/assistant/tools');
  const { client } = await mcpClient({ era });
  try {
    for (const area of [undefined, 'axis']) {
      const expected = assistantTools()
        .filter((item) => area === undefined || item.operation.startsWith(`${area}.`))
        .map(({ operation, description, input }) => ({
          name: operation,
          description,
          inputSchema: input,
        }));
      const result = await client.callTool({
        name: 'list_operations',
        arguments: area ? { area } : {},
      });
      expect(result.isError).not.toBe(true);
      expect(result.content).toEqual([{ type: 'text', text: JSON.stringify(expected) }]);
    }
  } finally {
    await client.close();
  }
});

test('list_operations refuses an unknown area and names the areas', async () => {
  const { assistantTools } = await import('@openstudio/core/assistant/tools');
  const { client } = await mcpClient({ era: 'modern' });
  try {
    const areas = [...new Set(assistantTools().map((tool) => tool.operation.split('.')[0]))];
    const result = await client.callTool({ name: 'list_operations', arguments: { area: 'axes' } });
    expect(clean(result)).toEqual({
      content: [
        { type: 'text', text: `No operations in area “axes”. Areas: ${areas.join(', ')}.` },
      ],
      isError: true,
    });
  } finally {
    await client.close();
  }
});

test('compute_rows names the invalid transform operand', async () => {
  const { parseComputeInput } = await import('@openstudio/core/assistant/compute');
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'revenue', fixture('revenue'), { expectedRevision: null });
    const input = { transforms: [{ calculate: { op: '+', field: 'revenue' }, as: 'extra' }] };
    let message = '';
    try {
      parseComputeInput(input);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      message = error.message;
    }
    if (!message) throw new Error('Expected invalid transform');
    const result = await client.callTool({
      name: 'compute_rows',
      arguments: { id: 'revenue', ...input },
    });
    expect(clean(result)).toEqual({ ...textResult(message), isError: true });
  } finally {
    await client.close();
  }
});

test('a long unknown area has a bounded refusal', async () => {
  const { assistantTools } = await import('@openstudio/core/assistant/tools');
  const { client } = await mcpClient({ era: 'modern' });
  try {
    const areas = [...new Set(assistantTools().map((tool) => tool.operation.split('.')[0]))];
    const result = await client.callTool({
      name: 'list_operations',
      arguments: { area: 'x'.repeat(100_000) },
    });
    expect(clean(result)).toEqual({
      ...textResult(`No operations in area “${'x'.repeat(80)}…”. Areas: ${areas.join(', ')}.`),
      isError: true,
    });
  } finally {
    await client.close();
  }
});

test.each([
  'modern',
  'legacy',
] as const)('%s a pinned check refuses stale revisions even after restoring the original draft', async (era) => {
  const { client, context } = await mcpClient({ era });
  try {
    const project = fixture('revenue');
    const id = 'revenue';
    const check = async (revision: number) =>
      clean(await client.callTool({ name: 'check_chart', arguments: { id, revision } }));
    await saveChart(context, id, project, { expectedRevision: null });
    const change = applyOperation(
      project,
      { name: 'document.rename', input: { title: 'Draft B' } },
      context,
    );
    if (!change.ok) throw Error(change.message);
    await saveChart(context, id, change.project, { expectedRevision: 1 });
    const stale = {
      ...textResult('The chart has changed. Read it again with read_chart.'),
      isError: true,
    };
    expect(await check(1)).toEqual(stale);
    await saveChart(context, id, project, { expectedRevision: 2 });
    expect(await check(1)).toEqual(stale);
    expect(await check(3)).toEqual(
      textResult(
        'Chart: revenue',
        'Revision: 3',
        formatReport(renderReport(project, reportSizes(project))),
      ),
    );
  } finally {
    await client.close();
  }
});

test.each([
  'modern',
  'legacy',
] as const)('%s a revision alone cannot pin whichever chart is visible', async (era) => {
  const { client } = await mcpClient({ era });
  try {
    expect(
      clean(await client.callTool({ name: 'check_chart', arguments: { revision: 1 } })),
    ).toEqual({
      ...textResult('Supply the chart id and revision from read_chart.'),
      isError: true,
    });
  } finally {
    await client.close();
  }
});

const oldRows =
  'Showing previous data. Filter needs Region. Repair the recipe before using these rows.';

const rename = {
  revision: 1,
  operations: [{ name: 'document.rename', input: { title: 'Updated sales' } }],
};
const total = {
  transforms: [{ aggregate: [{ op: 'sum', field: 'value', as: 'total' }], groupby: [] }],
};

test.each([
  ['read_chart', { stepId: 'intro' }],
  ['check_chart', { revision: 1 }],
  ['render_chart', { format: 'svg' }],
  ['check_chart', rename],
  ['render_chart', rename],
  ['compute_rows', total],
] as const)('%s refuses previous data for %j', async (name, args) => {
  const { client, context } = await mcpClient({ era: 'modern', render });
  try {
    await saveChart(context, 'western', brokenFilterChart(), { expectedRevision: null });
    expect(clean(await client.callTool({ name, arguments: { id: 'western', ...args } }))).toEqual({
      ...textResult(oldRows),
      isError: true,
    });
  } finally {
    await client.close();
  }
});

test('a write to a broken draft keeps the receipt and a fresh read gives only the diagnosis', async () => {
  const { client, context } = await mcpClient({ era: 'legacy', render });
  try {
    const id = 'western';
    await saveChart(context, id, brokenFilterChart(), { expectedRevision: null });
    const receipt = ['Chart: western', 'Revision: 2', 'Editor: http://127.0.0.1/#/chart/western'];
    expect(
      clean(await client.callTool({ name: 'change_chart', arguments: { id, ...rename } })),
    ).toEqual(textResult('Rename to “Updated sales”', ...receipt, oldRows));
    expect(clean(await client.callTool({ name: 'read_chart', arguments: { id } }))).toEqual(
      textResult(oldRows, ...receipt),
    );
  } finally {
    await client.close();
  }
});

test('previewing a repair checks the candidate without saving it', async () => {
  const { client, context, store } = await mcpClient({ era: 'modern' });
  try {
    const id = 'western';
    const project = brokenFilterChart();
    await saveChart(context, id, project, { expectedRevision: null });
    const saved = await store.get(id);
    const call = { name: 'recipe.removeStep', input: { id: 'west' } } as const;
    const repaired = applyOperation(project, call, context);
    if (!repaired.ok) throw Error(repaired.message);
    const proposed = await client.callTool({
      name: 'check_chart',
      arguments: { id, revision: 1, operations: [call] },
    });
    expect(clean(proposed)).toEqual(
      textResult(
        'Preview only. No changes saved.',
        'Chart: western',
        'Base revision: 1',
        formatReport(renderReport(repaired.project, reportSizes(repaired.project))),
      ),
    );
    expect(await store.get(id)).toEqual(saved);
  } finally {
    await client.close();
  }
});

test('a second replacement can map a dropped filter input and compute the new total', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const id = 'western';
    await saveChart(context, id, brokenFilterChart(), { expectedRevision: null });
    const repaired = await client.callTool({
      name: 'replace_data',
      arguments: {
        id,
        revision: 1,
        csv: 'year,Area,value\n2024,West,120\n2025,East,140\n2026,West,180',
        mapping: { Region: 'Area' },
        image: false,
      },
    });
    expect(repaired.isError).toBeUndefined();
    expect(
      clean(await client.callTool({ name: 'compute_rows', arguments: { id, ...total } })),
    ).toEqual(
      textResult(
        JSON.stringify({
          columns: ['total'],
          rows: [{ total: 300 }],
          totalRows: 1,
          truncated: false,
          sources: { total: 'value' },
        }),
      ),
    );
  } finally {
    await client.close();
  }
});

test('replace_data leaves a repair unassigned when another field takes its default heading', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const id = 'western';
    await saveChart(context, id, brokenFilterChart(), { expectedRevision: null });
    const result = await client.callTool({
      name: 'replace_data',
      arguments: {
        id,
        revision: 1,
        csv: 'year,Region\n2024,7\n2025,8',
        mapping: { value: 'Region' },
        accept: ['recipe:west:missing:Region'],
        image: false,
      },
    });
    expect(clean(result)).toEqual(
      textResult(
        'Replace data',
        'Values from Region will appear under value.',
        'Filter (west) needs Region.',
        'Chart: western',
        'Revision: 2',
        'Editor: http://127.0.0.1/#/chart/western',
        oldRows,
      ),
    );
  } finally {
    await client.close();
  }
});
