/** Checks the saved chart, report and actual pictures agents get in a configured folder. */

import { expect, onTestFinished, test } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { newProject, parseProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
import { createFolderSettings } from '../../src/folder-settings/watch';
import { saveChart } from '../../src/mcp/chart-target';
import { mcpClient } from '../helpers/mcp-client';
import { textOf } from '../helpers/mcp-results';
import { tempFolder } from '../helpers/temp-folder';
import { until } from '../helpers/until';
import { expectedPNG, pngDimensions, render } from './render.test-support';

const csv = 'place,value\nNorth,10\nSouth,20';
const theme = {
  format: 'openstudio-theme',
  version: 1,
  id: 'desk',
  name: 'Desk',
  fonts: [],
  config: { colors: { text: { light: '#111111', dark: '#eeeeee' } } },
  footer: { attribution: false, brand: 'City desk' },
} as const;
const settings = {
  place: '<Figure chart="{id}" key="{id}" />',
  theme: 'desk.theme.json',
  width: 680,
  height: 510,
};
const id = 'draft';
const operations = [{ name: 'chartType.choose', input: { type: 'bar' } }] as const;

async function desk(era: 'modern' | 'legacy' = 'modern', pictures = true) {
  const folder = tempFolder('studio-mcp-settings-');
  const file = join(folder, 'openstudio.json');
  await writeFile(file, JSON.stringify(settings));
  await writeFile(join(folder, settings.theme), JSON.stringify(theme));
  const folderSettings = await createFolderSettings(folder, {
    onError(error) {
      throw error;
    },
  });
  onTestFinished(() => folderSettings.close());
  const fixture = await mcpClient({
    era,
    folderSettings,
    render: pictures ? render : null,
    newId: () => 'new',
  });
  onTestFinished(() => fixture.client.close());
  const saved = async (key: string) => {
    const record = await fixture.store.get(key);
    if (!record) throw new Error('No chart saved');
    return parseProject(record.body);
  };
  return { ...fixture, file, folderSettings, saved };
}

function sizes(reply: Parameters<typeof textOf>[0]) {
  return textOf(reply)
    .split('\n')
    .filter((line) => /^(chart|phone) [·(]/.test(line));
}

test.each([
  ['csv', { csv }],
  [
    'rows',
    {
      rows: [
        { place: 'North', value: 10 },
        { place: 'South', value: 20 },
      ],
      type: 'bar',
    },
  ],
  [
    'columnar',
    {
      columnar: {
        columns: ['place', 'value'],
        rows: [
          ['North', 10],
          ['South', 20],
        ],
      },
    },
  ],
] as const)('folder defaults reach a new chart from %s', async (_, source) => {
  const { client, saved } = await desk('legacy', false);
  const reply = await client.callTool({
    name: 'create_chart',
    arguments: { ...source, open: false },
  });
  expect(reply.isError).toBeUndefined();
  const project = await saved('new');
  const { spec } = project;
  expect({
    theme: project.theme,
    config: spec.theme,
    watermark: spec.watermark,
    brand: spec.chrome?.brand,
    height: 'height' in spec && spec.height,
    width: 'width' in spec,
    sizes: sizes(reply),
  }).toEqual({
    theme: { ref: { id: 'desk', name: 'Desk' }, darkMode: 'auto' },
    config: theme.config,
    watermark: false,
    brand: 'City desk',
    height: 510,
    width: false,
    sizes: ['chart (680 x 510 px)', 'phone (320 x 510 px)'],
  });
});

test('an imported document keeps its own theme and dimensions in the report and write picture', async () => {
  const { client, saved } = await desk();
  const project = newProject({ ...revenueSpec, width: 610, height: 400, chromeLayout: 'subtract' });
  const body = serializeProject(project);
  const reply = await client.callTool({ name: 'create_chart', arguments: { csv: body } });
  expect(serializeProject(await saved('new'))).toBe(body);
  expect(sizes(reply)[0]).toBe(
    'chart · Layout input 610 x 400 px (fixed). SVG 610 x 400 px. Browser PNG at 1x 610 x 400 px. MCP PNG 1220 x 800 px.',
  );
  expect(reply.content[1]).toEqual((await expectedPNG(project, { width: 610, height: 400 })).image);
});

test('the next create receives a problem introduced after the client connected', async () => {
  const { client, file, folderSettings, saved } = await desk('modern', false);
  await writeFile(file, '{"width":675,"theme":"missing.theme.json"}');
  await until('changed width', () => folderSettings.current().settings.width === 675);
  const reply = await client.callTool({ name: 'create_chart', arguments: { csv, open: false } });
  expect(
    textOf(reply)
      .split('\n\n')
      .filter((line) => line.startsWith('openstudio.json')),
  ).toEqual(["openstudio.json: missing.theme.json isn't there. New charts use the default theme."]);
  expect(sizes(reply)).toEqual(['chart (675 x 480 px)', 'phone (320 x 400 px)']);
  expect((await saved('new')).spec.theme).toEqual(newChartFromText(csv).spec.theme);
});

test.each(['change_chart', 'duplicate_chart', 'check_chart'] as const)(
  '%s takes the folder height when a table becomes a chart',
  async (name) => {
    const { client, context, saved } = await desk('modern', false);
    const table = newChartFromText(csv);
    await saveChart(context, id, table, { expectedRevision: null });
    const reply = await client.callTool({ name, arguments: { id, revision: 1, operations } });
    expect(sizes(reply)).toEqual(['chart (680 x 510 px)', 'phone (320 x 510 px)']);
    const chosen = applyOperation(table, operations[0], { ...context, newChartHeight: 510 });
    if (!chosen.ok) throw new Error(chosen.message);
    expect(await saved(id)).toEqual(name === 'change_chart' ? chosen.project : table);
    if (name === 'duplicate_chart') expect(await saved('new')).toEqual(chosen.project);
  },
);

test('the write picture matches the folder width in the report after replacing rows', async () => {
  const { client, context, saved } = await desk();
  const chosen = applyOperation(newChartFromText(csv), operations[0], {
    ...context,
    newChartHeight: 510,
  });
  if (!chosen.ok) throw new Error(chosen.message);
  await saveChart(context, id, chosen.project, { expectedRevision: null });
  const reply = await client.callTool({
    name: 'replace_data',
    arguments: { id, csv: csv.replace('20', '22') },
  });
  const project = await saved(id);
  const png = reply.content[1];
  if (png?.type !== 'image') throw new Error(textOf(reply));
  const expected = await expectedPNG(project, { width: 680, height: 510 });
  expect(pngDimensions(png)).toEqual(pngDimensions(expected.image));
  expect(png).toEqual(expected.image);
  expect(sizes(reply)[0]).toBe(
    'chart · Layout input 680 x 510 px (fixed). SVG 680 x 510 px. Browser PNG at 1x 680 x 510 px. MCP PNG 1360 x 1020 px.',
  );
  expect('width' in project.spec).toBe(false);
});

test('a table uses the folder width for its host in check_chart and render_chart', async () => {
  const { client, context } = await desk();
  const table = newChartFromText(csv);
  await saveChart(context, id, table, { expectedRevision: null });
  const check = await client.callTool({ name: 'check_chart', arguments: { id } });
  const draw = await client.callTool({ name: 'render_chart', arguments: { id } });
  const expected = await expectedPNG(table, { width: 680, height: 480 });
  expect(sizes(check).map((line) => line.split('. ')[0])).toEqual([
    'chart · Layout input 680 px wide (row height)',
    'phone · Layout input 320 px wide (row height)',
  ]);
  expect(draw.content.at(-1)).toEqual(expected.image);
});

test('a proposed render uses the folder width without saving a width or the proposed type', async () => {
  const { client, context, saved } = await desk();
  const table = newChartFromText(csv);
  await saveChart(context, id, table, { expectedRevision: null });
  const draw = await client.callTool({
    name: 'render_chart',
    arguments: { id, revision: 1, operations, format: 'svg' },
  });
  const chosen = applyOperation(table, operations[0], { ...context, newChartHeight: 510 });
  if (!chosen.ok) throw new Error(chosen.message);
  const { svg } = await expectedPNG(chosen.project, { width: 680, height: 510 });
  expect(draw.content.at(-1)).toEqual({ type: 'text', text: svg });
  expect(await saved(id)).toEqual(table);
});

test('settled checks and pictures agree at folder and phone widths', async () => {
  const { client, context } = await desk();
  await saveChart(
    context,
    id,
    { ...monthlyRates(), sequence: springSequence() },
    { expectedRevision: null },
  );
  const step = { id, revision: 1, stepId: 'focus' };
  const check = await client.callTool({ name: 'check_chart', arguments: step });
  expect(sizes(check)).toEqual([
    'chart · Layout input 680 x 480 px (fixed). SVG 680 x 480 px.',
    'phone · Layout input 320 x 487.75 px (automatic height). SVG 320 x 507.35 px.',
  ]);
  const draw = await client.callTool({ name: 'render_chart', arguments: step });
  expect(draw.content[0]).toEqual({ type: 'text', text: sizes(check)[0] });
  expect(textOf(draw).match(/viewBox="0 0 [\d.]+ [\d.]+"/)?.[0]).toBe('viewBox="0 0 680 480"');
});

test('the folder supplies the missing theme and height of a spec', async () => {
  const { client, saved } = await desk('modern', false);
  const { theme: _theme, ...spec } = revenueSpec;
  const reply = await client.callTool({ name: 'create_chart', arguments: { spec, id: 'revenue' } });
  expect(reply.isError).toBeUndefined();
  const project = await saved('revenue');
  expect(project.theme).toEqual({ ref: { id: 'desk', name: 'Desk' }, darkMode: 'auto' });
  expect(project.spec).toEqual({
    ...spec,
    theme: theme.config,
    height: 510,
    watermark: false,
    chrome: { ...spec.chrome, brand: 'City desk' },
  });
});

test('a spec keeps its own theme and height when the folder supplies both', async () => {
  const { client, saved } = await desk('legacy', false);
  const spec = { ...revenueSpec, height: 420 };
  const reply = await client.callTool({ name: 'create_chart', arguments: { spec } });
  expect(reply.isError).toBeUndefined();
  expect(await saved('new')).toEqual(parseProject(JSON.stringify(spec)));
});

test('a named type is applied after importing a table spec', async () => {
  const { client, saved } = await desk('modern', false);
  const spec = {
    type: 'table',
    columns: [{ key: 'year' }, { key: 'value' }],
    data: [
      { year: 2022, value: 12 },
      { year: 2023, value: 13 },
    ],
  };
  const reply = await client.callTool({
    name: 'create_chart',
    arguments: { spec, type: 'column' },
  });
  expect(reply.isError).toBeUndefined();
  const project = await saved('new');
  expect([project.chartType, project.spec.data, sizes(reply)]).toEqual([
    'column',
    [
      { year: '2022', value: 12 },
      { year: '2023', value: 13 },
    ],
    ['chart (680 x 510 px)', 'phone (320 x 510 px)'],
  ]);
});

test('a named chart and its named copy get their own page lines, edits get just the file', async () => {
  const { client, saved } = await desk('modern', false);
  const lines = async (name: string, args: Record<string, unknown>) => {
    const reply = await client.callTool({ name, arguments: args });
    expect(reply.isError).toBeUndefined();
    return textOf(reply)
      .split('\n\n')
      .filter((line) => /^(File|For the page|Chart|Revision):/.test(line));
  };
  expect(await lines('create_chart', { id, csv, type: 'table' })).toEqual([
    'Chart: draft',
    'Revision: 1',
    'File: /tmp/example/charts/draft.studio.json',
    'For the page: <Figure chart="draft" key="draft" />',
  ]);
  expect(await lines('duplicate_chart', { id, newId: 'draft-2', revision: 1 })).toEqual([
    'Chart: draft-2',
    'Revision: 1',
    'File: /tmp/example/charts/draft-2.studio.json',
    'For the page: <Figure chart="draft-2" key="draft-2" />',
  ]);
  expect(await saved('draft-2')).toEqual(await saved(id));
  expect(await lines('change_chart', { id, operations })).toEqual([
    'Chart: draft',
    'Revision: 2',
    'File: /tmp/example/charts/draft.studio.json',
  ]);
  expect(await lines('replace_data', { id, csv: csv.replace('20', '22') })).toEqual([
    'Chart: draft',
    'Revision: 3',
    'File: /tmp/example/charts/draft.studio.json',
  ]);
});
