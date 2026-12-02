import { expect, test } from 'bun:test';
import { newProject, serializeProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { saveChart } from '../../src/mcp/chart-target';
import { mcpClient } from '../helpers/mcp-client';

const cases = referencePatterns.flatMap(({ id, spec }) =>
  (['create_chart', 'change_chart', 'replace_data'] as const).map((name) => ({ id, spec, name })),
);

test.each(cases)('$id $name write and refusal fit the text budgets', async ({ spec, name }) => {
  let nextId = 0;
  const { client, context } = await mcpClient({
    era: 'modern',
    newId: () => `created-${++nextId}`,
  });
  try {
    const project = newProject(structuredClone(spec));
    await saveChart(context, 'chart-1', project, { expectedRevision: null });
    const rows = project.source;
    const fields = Object.keys(rows[0]);
    const quote = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;
    const csv = [
      fields.map(quote).join(','),
      ...rows.map((row) => fields.map((field) => quote(row[field])).join(',')),
    ].join('\n');
    let good: Record<string, unknown> = { id: 'chart-1', csv, image: false };
    if (name === 'create_chart') good = { csv: serializeProject(project), image: false };
    if (name === 'change_chart')
      good = {
        id: 'chart-1',
        operations: [{ name: 'document.rename', input: { title: 'Budget' } }],
        image: false,
      };
    const write = await client.callTool({ name, arguments: good });
    expect(write.isError).not.toBe(true);
    const writeText = write.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('');
    expect(writeText.length).toBeLessThan(8000);
    let bad: Record<string, unknown> = {
      id: 'chart-1',
      csv: 'name,name\nAlice,Bob',
    };
    if (name === 'create_chart') bad = { csv: '{"type":' };
    if (name === 'change_chart')
      bad = { id: 'chart-1', operations: [{ name: 'document.rename', input: { title: 42 } }] };
    const refusal = await client.callTool({ name, arguments: bad });
    expect(refusal.isError).toBe(true);
    const errorText = refusal.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('');
    expect(errorText.length).toBeLessThan(2000);
    expect(errorText).not.toBe('OpenStudio could not finish that. The server log has the details.');
  } finally {
    await client.close();
  }
});

test('a large folder lists 200 charts and a remainder, and a query narrows it', async () => {
  const store = createMemoryStore();
  const chart = chartFixture('seed');
  const ids = Array.from({ length: 205 }, (_, i) => `chart-${String(i).padStart(3, '0')}`);
  for (const id of ids) await store.put({ ...chart, meta: { ...chart.meta, id, title: id } });
  const { client } = await mcpClient({ era: 'modern', store });
  try {
    const listed = await client.callTool({ name: 'list_charts', arguments: {} });
    const line = (id: string) => `${id}  ${id}  ${chart.meta.typeLabel}  revision 1`;
    expect(listed.content).toEqual([
      {
        type: 'text',
        text: ['205 charts', ...ids.slice(0, 200).map(line), 'and 5 more; narrow with query.'].join(
          '\n',
        ),
      },
    ]);
    const narrowed = await client.callTool({
      name: 'list_charts',
      arguments: { query: 'chart-204' },
    });
    expect(narrowed.content).toEqual([{ type: 'text', text: `1 chart\n${line('chart-204')}` }]);
  } finally {
    await client.close();
  }
});

test('long chart labels keep a write under 8,000 characters', async () => {
  const { client, context } = await mcpClient({ era: 'modern' });
  try {
    const project = newProject({
      type: 'table',
      watermark: false,
      data: [{ value: 1 }],
      columns: [{ key: 'value', label: 'Long label '.repeat(1000) }],
    });
    await saveChart(context, 'long-label', project, { expectedRevision: null });
    const result = await client.callTool({
      name: 'change_chart',
      arguments: {
        id: 'long-label',
        image: false,
        operations: [{ name: 'document.rename', input: { title: 'Budget' } }],
      },
    });
    expect(result.isError).not.toBe(true);
    const text = result.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('');
    expect(text.length).toBeLessThan(8000);
    expect(text).toContain(JSON.stringify(`${'Long label '.repeat(1000).slice(0, 120)}…`));
  } finally {
    await client.close();
  }
});
