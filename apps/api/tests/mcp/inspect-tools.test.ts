import { expect, test } from 'bun:test';
import { computeRows } from '@openstudio/core/assistant/compute';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { formatReport } from '@openstudio/core/render-report/format';
import { renderReport } from '@openstudio/core/render-report/report';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import { fixture } from '@openstudio/core/test/assistant-fixtures';
import { brokenFilterChart } from '@openstudio/core/test/fixtures/broken-recipe';
import { saveChart } from '../../src/mcp/chart-target';
import { textResult } from '../../src/mcp/results';
import { mcpClient } from '../helpers/mcp-client';
import { clean, textOf } from '../helpers/mcp-results';
import { revenueReport } from './receipt.test-support';
import { render } from './render.test-support';

test.each(['modern', 'legacy'] as const)('%s checks the complete revenue report', async (era) => {
  const { client, context } = await mcpClient({ era });
  try {
    const project = fixture('revenue');
    await saveChart(context, 'revenue', project, { expectedRevision: null });
    const report = revenueReport(
      'Amazon pulls away from its peers',
      'Revenue · $ billions',
      '2 lines',
    );
    expect(
      clean(await client.callTool({ name: 'check_chart', arguments: { id: 'revenue' } })),
    ).toEqual(textResult('Chart: revenue', 'Revision: 1', report));
  } finally {
    await client.close();
  }
});

test.each(['modern', 'legacy'] as const)(
  '%s computes prepared rows without changing the chart',
  async (era) => {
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
  },
);

test('compute_rows refuses an invalid field', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const project = fixture('revenue');
    await saveChart(context, 'revenue', project, { expectedRevision: null });
    const message =
      '“columns[0]” names unknown column “missing”. Available columns: year, revenue, company.';
    const result = await client.callTool({
      name: 'compute_rows',
      arguments: { id: 'revenue', transforms: [], columns: ['missing'] },
    });
    expect(clean(result)).toEqual({ ...textResult(message), isError: true });
  } finally {
    await client.close();
  }
});

test.each(['modern', 'legacy'] as const)('%s lists the full entries of one area', async (era) => {
  const { client } = await mcpClient({ era });
  try {
    const expected = assistantTools()
      .filter((item) => item.operation.startsWith('axis.'))
      .map(({ operation, description, input }) => ({
        name: operation,
        description,
        inputSchema: input,
      }));
    const result = await client.callTool({
      name: 'list_operations',
      arguments: { area: 'axis' },
    });
    expect(result.isError).not.toBe(true);
    expect(result.content).toEqual([{ type: 'text', text: JSON.stringify(expected) }]);
  } finally {
    await client.close();
  }
});

test('compute_rows names the invalid transform operand', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    await saveChart(context, 'revenue', fixture('revenue'), { expectedRevision: null });
    const input = { transforms: [{ calculate: { op: '+', field: 'revenue' }, as: 'extra' }] };
    const message =
      '“transforms[0].calculate” uses + and needs one of field2 or value; it has neither. Add field2 for another column or value for a number.';
    const result = await client.callTool({
      name: 'compute_rows',
      arguments: { id: 'revenue', ...input },
    });
    expect(clean(result)).toEqual({ ...textResult(message), isError: true });
    const corrected = await client.callTool({
      name: 'compute_rows',
      arguments: {
        id: 'revenue',
        transforms: [{ calculate: { op: '+', field: 'revenue', value: 1 }, as: 'extra' }],
        columns: ['extra'],
        limit: 1,
      },
    });
    expect(corrected.isError).toBeUndefined();
    expect(JSON.parse(textOf(corrected)).rows).toEqual([{ extra: 281 }]);
  } finally {
    await client.close();
  }
});

const AREAS = [
  ...new Set(assistantTools().map(({ operation }) => operation.slice(0, operation.indexOf('.')))),
].join(', ');

test('list_operations refuses an object area without coercing its properties to text', async () => {
  const { client } = await mcpClient({ era: 'modern' });
  try {
    const result = await client.callTool({
      name: 'list_operations',
      arguments: { area: { toString: null } },
    });
    expect(clean(result)).toEqual({
      ...textResult(
        `Input validation error: Invalid arguments for tool list_operations: area: Choose an area by name. Areas: ${AREAS}.`,
      ),
      isError: true,
    });
  } finally {
    await client.close();
  }
});

test.each([
  ['modern', 'axes', 'axes'],
  ['legacy', 'axes', 'axes'],
  ['modern', 'x'.repeat(100_000), `${'x'.repeat(80)}…`],
] as const)(
  '%s list_operations refuses an unknown area with a bounded name and every area',
  async (era, area, shown) => {
    const { client, records } = await mcpClient({ era });
    try {
      const result = await client.callTool({ name: 'list_operations', arguments: { area } });
      expect(clean(result)).toEqual({
        ...textResult(
          `Input validation error: Invalid arguments for tool list_operations: area: No operations in area “${shown}”. Areas: ${AREAS}.`,
        ),
        isError: true,
      });
      expect(records.filter((record) => record.event === 'mcp.tool').map((r) => r.outcome)).toEqual(
        ['rejected'],
      );
    } finally {
      await client.close();
    }
  },
);

test.each(['modern', 'legacy'] as const)(
  '%s the text area lists the source credit operations in one lookup',
  async (era) => {
    const { client } = await mcpClient({ era });
    try {
      const result = await client.callTool({
        name: 'list_operations',
        arguments: { area: 'text' },
      });
      expect(result.isError).not.toBe(true);
      expect(
        (JSON.parse(textOf(result)) as { name: string; description: string }[]).map(
          ({ name, description }) => ({ name, description }),
        ),
      ).toEqual([
        {
          name: 'text.set',
          description:
            'Set the title, subtitle (description), source, byline or footer (notes) text. Empty text clears the selected text.',
        },
        {
          name: 'text.setAltText',
          description:
            'Set the accessible description of the visualization. Empty or whitespace-only text restores automatic alt text.',
        },
        {
          name: 'text.setSourceLink',
          description:
            'Link the existing source name to an http:// or https:// URL; adding a link is refused when there is no source name yet. Empty or whitespace-only href removes the link and keeps the source name.',
        },
      ]);
    } finally {
      await client.close();
    }
  },
);

test.each(['modern', 'legacy'] as const)(
  '%s a pinned check refuses stale revisions even after restoring the original draft',
  async (era) => {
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
  },
);

test.each(['modern', 'legacy'] as const)(
  '%s a revision alone cannot pin whichever chart is visible',
  async (era) => {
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
  },
);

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

test('a write to a broken draft keeps the receipt and a fresh read identifies the step to repair without rows', async () => {
  const { client, context } = await mcpClient({ era: 'legacy', render });
  try {
    const id = 'western';
    await saveChart(context, id, brokenFilterChart(), { expectedRevision: null });
    const receipt = ['Chart: western', 'Revision: 2', 'Editor: http://127.0.0.1/#/chart/western'];
    expect(
      clean(await client.callTool({ name: 'change_chart', arguments: { id, ...rename } })),
    ).toEqual(
      textResult(
        'Rename to “Updated sales”',
        ...receipt,
        'File: /tmp/example/charts/western.studio.json',
        oldRows,
      ),
    );
    const read = await client.callTool({ name: 'read_chart', arguments: { id } });
    expect(clean(read)).toEqual(
      textResult(oldRows, 'Broken step: {"id":"west","kind":"filter"}', ...receipt),
    );
    const [, step, chart, revision] = textOf(read).split('\n\n');
    const target = chart.slice('Chart: '.length);
    const { id: stepId } = JSON.parse(step.slice('Broken step: '.length));
    const repair = await client.callTool({
      name: 'change_chart',
      arguments: {
        id: target,
        revision: Number(revision.slice('Revision: '.length)),
        image: false,
        operations: [{ name: 'recipe.removeStep', input: { id: stepId } }],
      },
    });
    expect(repair.isError).toBeUndefined();
    expect(textOf(repair).split('\n\n').slice(0, 3)).toEqual([
      'Remove the step “Filtered: Region = West”',
      'Chart: western',
      'Revision: 3',
    ]);
    const computed = await client.callTool({
      name: 'compute_rows',
      arguments: { id: target, ...total },
    });
    expect(JSON.parse(textOf(computed))).toEqual({
      columns: ['total'],
      rows: [{ total: 24 }],
      totalRows: 1,
      truncated: false,
      sources: { total: 'value' },
    });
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
        'File: /tmp/example/charts/western.studio.json',
        oldRows,
      ),
    );
  } finally {
    await client.close();
  }
});

test('sequence discovery names the required fields and the entrance alternative', async () => {
  const { client } = await mcpClient({ era: 'modern' });
  try {
    const response = await client.callTool({
      name: 'list_operations',
      arguments: { area: 'sequence' },
    });
    const operations = JSON.parse(textOf(response)) as { name: string; description: string }[];
    expect(operations.find(({ name }) => name === 'sequence.set')?.description).toBe(
      'Set or replace the timed sequence a chart plays. A timed sequence needs a single-panel line chart without layers, with dates on x, numbers on y and a series field for color. For an entrance effect use layout.setMotion. Use absolute nonoverlapping milliseconds, repeat every desired override per step, use spec {} to restore the base and replace only with explicit approval.',
    );
  } finally {
    await client.close();
  }
});

test.each(['modern', 'legacy'] as const)(
  '%s previews a sampled line without changing the source',
  async (era) => {
    const { client, context, store } = await mcpClient({ era });
    try {
      await saveChart(
        context,
        'visits',
        newChartFromText('Month,Visits\n1,1\n2,4\n3,2\n4,3\n5,5'),
        {
          expectedRevision: null,
        },
      );
      const before = await store.get('visits');
      const result = await client.callTool({
        name: 'compute_rows',
        arguments: {
          id: 'visits',
          transforms: [{ downsample: { points: 3, x: 'Month', y: 'Visits' } }],
          columns: ['Month', 'Visits'],
        },
      });
      expect(clean(result)).toEqual(
        textResult(
          JSON.stringify({
            columns: ['Month', 'Visits'],
            rows: [
              { Month: 1, Visits: 1 },
              { Month: 2, Visits: 4 },
              { Month: 5, Visits: 5 },
            ],
            totalRows: 3,
            truncated: false,
          }),
        ),
      );
      expect(await store.get('visits')).toEqual(before);
    } finally {
      await client.close();
    }
  },
);
