/** The actual MCP client sees the selected sums and a static, all-rows table. */
import { afterAll, expect, test } from 'bun:test';
import { newProject } from '@openstudio/core/project';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { saveChart } from '../../src/mcp/chart-target';
import { mcpClient } from '../helpers/mcp-client';
import { render } from './render.test-support';

const fixture = await mcpClient({ era: 'modern', render });
afterAll(() => fixture.client.close());
const routes = tableSpec(
  [
    { Stop: 'Central', Trips: 500, Rate: 41 },
    { Stop: 'West', Trips: 800, Rate: 92 },
  ],
  {
    columns: [{ key: 'Stop' }, { key: 'Trips' }, { key: 'Rate' }],
    sort: { column: 'Trips', direction: 'desc' },
    totalRow: true,
    pagination: { pageSize: 1 },
    search: true,
    mobileLayout: 'priority',
  },
);
const operation = {
  name: 'table.setTotalRow',
  input: { show: true, columns: [{ ref: 'column:Trips' }] },
};

async function request(name: string, id: string, args: Record<string, unknown> = {}) {
  const result = await fixture.client.callTool({ name, arguments: { id, ...args } });
  return {
    error: result.isError,
    text: result.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n'),
    images: result.content.flatMap((part) => (part.type === 'image' ? [part.data] : [])),
  };
}

test('legacy sums and the author’s selection agree on read, write and check', async () => {
  const id = 'routes';
  await saveChart(fixture.context, id, newProject(routes), { expectedRevision: null });
  function totals(text: string) {
    return text.split('\n').find((line) => line.startsWith('Totals across'));
  }
  expect(totals((await request('read_chart', id)).text)).toBe(
    'Totals across all matching rows: "Trips" (columnIndex 1), "Rate" (columnIndex 2). Check for rates and numeric identifiers before publishing.',
  );
  const saved = await request('change_chart', id, { revision: 1, operations: [operation] });
  const expected =
    'Totals across all matching rows: "Trips" (columnIndex 1). Check for rates and numeric identifiers before publishing.';
  expect(totals(saved.text)).toBe(expected);
  expect(totals((await request('check_chart', id)).text)).toBe(expected);
  expect(totals((await request('read_chart', id)).text)).toBe(expected);
  const picture = await request('render_chart', id, { format: 'svg' });
  expect([...picture.text.matchAll(/<text\b[^>]*>([^<]+)<\/text>/g)].map((m) => m[1])).toEqual([
    'STOP',
    'TRIPS',
    'RATE',
    'West',
    '800',
    '92',
    'Central',
    '500',
    '41',
    'Total · 2 rows',
    '1,300',
    'OpenChart',
  ]);
});

test('an oversized table refuses a partial proof and keeps the successful save receipt', async () => {
  const id = 'large-routes';
  const data = Array.from({ length: 500 }, (_, i) => ({ Stop: `Stop ${i}`, Trips: i, Rate: 1 }));
  await saveChart(fixture.context, id, newProject({ ...routes, data }), { expectedRevision: null });
  const saved = await request('change_chart', id, { revision: 1, operations: [operation] });
  const reason = 'Too many rows for a table image. Filter the table or download the reader CSV.';
  expect(saved.error).toBeUndefined();
  expect(saved.images).toEqual([]);
  expect(saved.text).toContain('Chart: large-routes\n\nRevision: 2');
  const hidden =
    'Check warning table.hidden-columns: At 320 px wide, readers must open row details to see "Trips", "Rate". Use table.setPhoneLayout with scroll or tableColumn.setPriority with priority 1.; path /mobileLayout';
  expect(saved.text.split('\n\n').slice(6, 8)).toEqual(
    [
      ['chart (768 x 480 px check viewport)', 'Checks: none'],
      ['phone (320 x 400 px check viewport)', hidden],
    ].map(
      ([size, checks]) =>
        `${size}. Image unavailable. ${reason}
Legend: none
Table: 1 of 500 rows; columns "Stop", "Trips", "Rate"; phone overflow: no
${checks}`,
    ),
  );
  expect(saved.text).toEndWith(
    `The chart was saved, but its picture could not be rendered: ${reason}`,
  );
  expect(await request('render_chart', id, { revision: 2 })).toEqual({
    error: true,
    text: reason,
    images: [],
  });
});

test('the Phone picture names omitted sums and shows no blank total row', async () => {
  const id = 'phone-routes';
  await saveChart(fixture.context, id, newProject(routes), { expectedRevision: null });
  const result = await request('render_chart', id, { format: 'svg', size: 'phone' });
  expect(result.text.split('<svg')[0].trim()).toEqual(
    '2 rows in saved order, across all pages. Search is ignored. Omitted at 320 px: "Trips (including total)", "Rate (including total)".',
  );
  expect([...result.text.matchAll(/<text\b[^>]*>([^<]+)<\/text>/g)].map((m) => m[1])).toEqual([
    'STOP',
    'West',
    'Central',
    'OpenChart',
  ]);
});

test('the list of sums counts only public fields against its limit', async () => {
  const id = 'wide-routes';
  const fields = Array.from({ length: 21 }, (_, i) => `Value ${i + 1}`);
  const row = Object.fromEntries(
    ['Private', 'x'.repeat(101), ...fields].map((name, index) => [name, index]),
  );
  const spec = tableSpec([row], {
    rowKey: 'Private',
    totalRow: true,
    columns: Object.keys(row).map((key) => ({ key, type: 'quantitative' })),
  });
  await saveChart(fixture.context, id, newProject(spec), { expectedRevision: null });
  const read = await request('read_chart', id);
  const shown = fields
    .slice(0, 20)
    .map((field, i) => `"${field}" (columnIndex ${i + 2})`)
    .join(', ');
  expect(read.text.split('\n').find((line) => line.startsWith('Totals across'))).toBe(
    `Totals across all matching rows: ${shown} (incomplete, 2 omitted). Check for rates and numeric identifiers before publishing.`,
  );
});

test('a page-only table color leaves the layout checks available but marks both files unavailable', async () => {
  const id = 'page-table';
  const spec = { ...routes, theme: { colors: { background: 'var(--brand)' } } };
  await saveChart(fixture.context, id, newProject(spec), { expectedRevision: null });
  const reason =
    'Static rendering cannot resolve /theme/colors/background ("var(--brand)"): a standalone file has no page CSS. Use a concrete color, a fallback such as var(--brand, #1b7fa3), or a theme role such as var(--oc-text).';
  const result = await request('check_chart', id, { revision: 1 });
  expect(result.text.split('\n').filter((line) => line.includes('Image unavailable.'))).toEqual([
    `chart (768 x 480 px check viewport). Image unavailable. ${reason}`,
    `phone (320 x 400 px check viewport). Image unavailable. ${reason}`,
  ]);
  expect(await request('render_chart', id, { revision: 1 })).toEqual({
    error: true,
    images: [],
    text: reason,
  });
});
