/** Covers create_chart's `value`, `assignment` and `operations`: one call makes a finished chart or saves nothing. */
import { afterEach, expect, test } from 'bun:test';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { readAssignment } from '@openstudio/core/chart-types/assign';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperations } from '@openstudio/core/operations/apply';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';
import type { ChartEvent } from '@openstudio/library/events';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { textResult } from '../../src/mcp/results';
import { clean } from '../helpers/mcp-results';
import {
  cleanups,
  clientWithLoader,
  counting,
  folderStore,
  LOAD_FAILURE,
  type Loader,
  outcome,
  textOf,
  unreachable,
} from './map-loader.test-support';

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

const PRICES_CSV =
  'state,price_2019,price_2025,pct_change\nTexas,10,14,40\nOhio,8,9,12.5\nUtah,20,31,55';
const CHOROPLETH = { csv: PRICES_CSV, type: 'choropleth', geography: 'us-states' };

/** create_chart over a memory store, with the saved charts and the sets it loaded. */
async function creator(load?: Loader) {
  const store = createMemoryStore();
  const { asked, load: counted } = counting();
  const client = await clientWithLoader(store, load ?? counted);
  const create = async (args: Record<string, unknown>) =>
    clean(await client.callTool({ name: 'create_chart', arguments: { image: false, ...args } }));
  const saved = async () => {
    const record = await store.get('chart-1');
    if (!record) throw new Error('No chart was saved.');
    return parseProject(record.body);
  };
  return { asked, client, create, saved, store };
}

type Result = Awaited<ReturnType<Awaited<ReturnType<typeof creator>>['create']>>;
const paragraphs = (result: Result) => textOf(result).split('\n\n');
const showing = (result: Result) =>
  paragraphs(result).filter((line) => line.startsWith('Showing '));
const refusal = (message: string) => ({ ...textResult(message), isError: true });

/** The x and y fields of a saved chart. */
function axes({ spec }: Awaited<ReturnType<Awaited<ReturnType<typeof creator>>['saved']>>) {
  if ('type' in spec) throw new Error(`Expected a chart, got a ${spec.type}.`);
  return { x: spec.encoding.x?.field, y: spec.encoding.y?.field };
}

test('value plots its column in the named type', async () => {
  const { create, saved } = await creator();
  const created = await create({ csv: PRICES_CSV, type: 'column', value: 'price_2025' });
  expect(axes(await saved())).toEqual({ x: 'state', y: 'price_2025' });
  expect(showing(created)).toEqual([
    'Showing price_2025 by state. price_2019, pct_change are available.',
  ]);
});

test('value is kept out of the other roles while the named type is built', async () => {
  const { create, saved } = await creator();
  // Labels would take Sales first, and a line refuses its repeated 10.
  await create({ csv: 'Sales,Week\n10,1\n10,2\n20,3', type: 'line', value: 'Sales' });
  expect(axes(await saved())).toEqual({ x: 'Week', y: 'Sales' });
});

test('a misspelled value is the reason given, ahead of one the named type has', async () => {
  const { create, store } = await creator();
  const csv = 'Sales,Week\n10,1\n10,2\n20,3';
  expect(await create({ csv, type: 'line', value: 'Slaes' })).toEqual(
    refusal('There is no “Slaes” column in the data. Number columns: Sales, Week.'),
  );
  expect(await store.list()).toEqual([]);
});

test('a spec that already plots value in the named type keeps its own drawing', async () => {
  const { create, saved } = await creator();
  const spec = {
    mark: 'bar',
    width: 610,
    data: [
      { state: 'Texas', a: 1, b: 2 },
      { state: 'Ohio', a: 3, b: 5 },
    ],
    encoding: {
      x: { field: 'a', type: 'quantitative' },
      y: { field: 'state', type: 'nominal' },
    },
  };
  await create({ spec, type: 'bar', value: 'a' });
  expect((await saved()).spec).toHaveProperty('width', 610);
});

test('a table made by an operation is not called a suggestion', async () => {
  const { create, saved } = await creator();
  const operations = [{ name: 'chartType.choose', input: { type: 'table' } }];
  const created = await create({ csv: PRICES_CSV, operations });
  expect((await saved()).chartType).toBe('table');
  expect(textOf(created)).not.toContain('Studio suggested a table.');
});

test('value with no type plots its column in the suggested type', async () => {
  const { create, saved } = await creator();
  const created = await create({ csv: PRICES_CSV, value: 'pct_change' });
  expect(paragraphs(created)[0]).toStartWith('Created Bar chart ');
  expect(axes(await saved())).toEqual({ x: 'pct_change', y: 'state' });
});

test('value colors a choropleth and sizes a symbol map', async () => {
  const { create, store } = await creator();
  const colored = await create({ ...CHOROPLETH, id: 'colored', value: 'pct_change' });
  const sized = await create({
    ...CHOROPLETH,
    id: 'sized',
    type: 'symbolMap',
    value: 'pct_change',
  });
  const mapFields = async (id: string) => {
    const map = mapOf(parseProject((await store.get(id))?.body ?? '').spec);
    return { color: map?.encoding.color?.field, size: map?.points?.size?.field };
  };
  expect(await mapFields('colored')).toEqual({ color: 'pct_change', size: undefined });
  expect(await mapFields('sized')).toEqual({ color: undefined, size: 'pct_change' });
  const sentence = 'Showing pct_change by state. price_2019, price_2025 are available.';
  expect([showing(colored), showing(sized)]).toEqual([[sentence], [sentence]]);
});

test.each([
  [
    'rows',
    {
      rows: [
        { state: 'Texas', a: 1, b: 2 },
        { state: 'Ohio', a: 3, b: 5 },
      ],
    },
  ],
  [
    'columnar',
    {
      columnar: {
        columns: ['state', 'a', 'b'],
        rows: [
          ['Texas', 1, 2],
          ['Ohio', 3, 5],
        ],
      },
    },
  ],
  [
    'a spec with a type',
    {
      type: 'bar',
      spec: {
        mark: 'bar',
        data: [
          { state: 'Texas', a: 1, b: 2 },
          { state: 'Ohio', a: 3, b: 5 },
        ],
        encoding: {
          x: { field: 'a', type: 'quantitative' },
          y: { field: 'state', type: 'nominal' },
        },
      },
    },
  ],
])('value works with %s', async (_source, source) => {
  const { create, saved } = await creator();
  const created = await create({ ...source, value: 'b' });
  expect(created.isError).not.toBe(true);
  expect(axes(await saved())).toEqual({ x: 'b', y: 'state' });
});

const NUMBERS = 'Number columns: price_2019, price_2025, pct_change.';
const TABLE_SHOWS_ALL =
  'was not plotted, because a table shows every column. Leave out value, or name a chart type from list_chart_types.';
const KEEPS_DRAWING =
  'was not plotted, because a spec or JSON document sent without a type keeps its own drawing. Leave out value and use operations to change what it plots.';

test.each([
  ['an unknown value', { value: 'price' }, `There is no “price” column in the data. ${NUMBERS}`],
  ['an empty value', { value: '' }, `There is no “” column in the data. ${NUMBERS}`],
  [
    'a text value',
    { value: 'state' },
    `“state” is read as text, so it cannot be the value. ${NUMBERS}`,
  ],
  [
    'the row identity as value',
    { value: '_rowId' },
    `“_rowId” is hidden or identifies rows, so it cannot be the value. ${NUMBERS}`,
  ],
  [
    'a value for a named table',
    { type: 'table', value: 'price_2019' },
    `“price_2019” ${TABLE_SHOWS_ALL}`,
  ],
  [
    'a value where only a table fits',
    { csv: 'name\nAda\nBen', value: 'name' },
    `“name” ${TABLE_SHOWS_ALL}`,
  ],
  [
    'a value for a spec with no type',
    {
      csv: undefined,
      spec: {
        mark: 'bar',
        data: [{ name: 'Ada', a: 1, b: 2 }],
        encoding: {
          x: { field: 'a', type: 'quantitative' },
          y: { field: 'name', type: 'nominal' },
        },
      },
      value: 'b',
    },
    `“b” ${KEEPS_DRAWING}`,
  ],
  [
    'a value for a JSON document with no type',
    { csv: serializeProject(newChartFromText(PRICES_CSV)), value: 'price_2019' },
    `“price_2019” ${KEEPS_DRAWING}`,
  ],
  [
    'an operation agents cannot use',
    {
      operations: [
        { name: 'document.rename', input: { title: 'Prices' } },
        { name: 'document.replaceSpec', input: {} },
      ],
    },
    'Call 2 (document.replaceSpec): “document.replaceSpec” is not an operation agents can use. list_operations lists them.',
  ],
])('%s is refused and saves nothing', async (_case, args, message) => {
  const { create, store } = await creator();
  expect(await create({ csv: PRICES_CSV, ...args })).toEqual(refusal(message));
  expect(await store.list()).toEqual([]);
});

test('an empty operations list is refused and saves nothing', async () => {
  const { create, store } = await creator();
  const refused = await create({ csv: PRICES_CSV, operations: [] });
  expect(refused.isError).toBe(true);
  expect(textOf(refused)).toStartWith(
    'Input validation error: Invalid arguments for tool create_chart: operations: ',
  );
  expect(await store.list()).toEqual([]);
});

test('a hidden column in a saved document is refused as value and left out of the list', async () => {
  const { create, store } = await creator();
  const hidden = applyOperations(
    newChartFromText(PRICES_CSV),
    [
      { name: 'chartType.choose', input: { type: 'bar' } },
      { name: 'data.setColumnHidden', input: { column: 'pct_change', hidden: true } },
    ],
    { now: () => 100, newId: () => 'x' },
  );
  if (!hidden.ok) throw new Error(hidden.message);
  const refused = await create({
    csv: serializeProject(hidden.project),
    type: 'bar',
    value: 'pct_change',
  });
  expect(refused).toEqual(
    refusal(
      '“pct_change” is hidden or identifies rows, so it cannot be the value. Number columns: price_2019, price_2025.',
    ),
  );
  expect(await store.list()).toEqual([]);
});

test('one call with value, title and operations saves a finished map as its first revision', async () => {
  const { create, saved, store, asked } = await creator();
  const created = await create({
    ...CHOROPLETH,
    value: 'pct_change',
    title: 'Placeholder',
    operations: [
      { name: 'document.rename', input: { title: 'Prices rose most in Utah' } },
      { name: 'map.setPalette', input: { scheme: 'blue' } },
      { name: 'map.assignRegion', input: { place: 'Utah', featureId: 'Nevada' } },
    ],
  });
  expect(paragraphs(created).slice(0, 8)).toEqual([
    'Created Choropleth map "Prices rose most in Utah"',
    'Rename to “Prices rose most in Utah”',
    'Set the map palette to Blues',
    'Match “Utah” to Nevada',
    'Theme: "Clarity" (id "clarity"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
    'Showing pct_change by state. price_2019, price_2025 are available.',
    'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
    'Chart: chart-1',
  ]);
  const project = await saved();
  const color = mapOf(project.spec)?.encoding.color;
  expect({ field: color?.field, scheme: color?.scale?.scheme }).toEqual({
    field: 'pct_change',
    scheme: 'blue',
  });
  expect(project.geography?.match?.assign).toEqual({ Utah: '32' });
  expect((await store.list()).map(({ id, revision }) => ({ id, revision }))).toEqual([
    { id: 'chart-1', revision: 1 },
  ]);
  expect(asked).toEqual(['us-states']);
});

test('the first save announces what the operations changed and not the type or value', async () => {
  const { store } = await folderStore();
  const client = await clientWithLoader(store, counting().load);
  const events: ChartEvent[] = [];
  const stop = store.subscribe((event) => events.push(event));
  cleanups.unshift(async () => stop());
  await client.callTool({
    name: 'create_chart',
    arguments: {
      csv: PRICES_CSV,
      type: 'bar',
      value: 'price_2025',
      operations: [{ name: 'document.rename', input: { title: 'Prices in 2025' } }],
      image: false,
    },
  });
  expect(events).toEqual([
    {
      id: 'chart-1',
      revision: 1,
      change: {
        by: 'test',
        changes: [
          {
            operation: 'document.rename',
            label: 'Rename to “Prices in 2025”',
            ref: 'chrome:title',
          },
        ],
      },
    },
  ]);
});

test('an operation notice follows the labels', async () => {
  const { create } = await creator();
  const created = await create({
    csv: PRICES_CSV,
    type: 'bar',
    operations: [
      { name: 'sorting.setOrder', input: { axis: 'y', by: 'value', descending: true } },
      { name: 'chartType.choose', input: { type: 'histogram' } },
    ],
  });
  expect(paragraphs(created).slice(0, 4)).toEqual([
    'Created Histogram "What does your data show?"',
    expect.any(String),
    'Change chart type to Histogram',
    'Resets the state sort.',
  ]);
});

test('operations can plot several columns when the call names no type', async () => {
  const { create } = await creator();
  const created = await create({
    csv: PRICES_CSV,
    operations: [
      {
        name: 'chartType.choose',
        input: {
          type: 'grouped-bar',
          assignment: { labels: ['state'], values: ['price_2019', 'price_2025'] },
        },
      },
    ],
  });
  expect(showing(created)).toEqual(['Showing price_2019, price_2025 by state.']);
});

test('a second operation that is refused names its call and leaves no file in the folder', async () => {
  const { folder, store } = await folderStore();
  const client = await clientWithLoader(store, counting().load);
  const refused = await client.callTool({
    name: 'create_chart',
    arguments: {
      csv: PRICES_CSV,
      value: 'price_2025',
      operations: [
        { name: 'document.rename', input: { title: 'Fine' } },
        { name: 'data.setColumnHidden', input: { column: 'county', hidden: true } },
      ],
      image: false,
    },
  });
  expect(outcome(refused)).toEqual({
    isError: true,
    text: 'Call 2 (data.setColumnHidden): “county” is not in the table. Choose a column in the table to edit.',
  });
  expect(await readdir(join(folder, 'charts'))).toEqual([]);
});

test('an unknown value leaves no file in the folder', async () => {
  const { folder, store } = await folderStore();
  const client = await clientWithLoader(store, counting().load);
  const refused = await client.callTool({
    name: 'create_chart',
    arguments: { ...CHOROPLETH, value: 'price', image: false },
  });
  expect(outcome(refused)).toEqual({
    isError: true,
    text: `There is no “price” column in the data. ${NUMBERS}`,
  });
  expect(await readdir(join(folder, 'charts'))).toEqual([]);
});

test('an operation whose boundaries fail to load is refused with its call and saves nothing', async () => {
  const { create, store } = await creator(unreachable);
  const refused = await create({
    csv: PRICES_CSV,
    operations: [
      { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-states' } },
    ],
  });
  expect(refused).toEqual(refusal(`Call 1 (chartType.choose): ${LOAD_FAILURE}`));
  expect(await store.list()).toEqual([]);
});

test('the hint to pass value appears only when create_chart picked among number columns', async () => {
  const { create, client } = await creator();
  const map = await create({ ...CHOROPLETH, id: 'map' });
  expect(showing(map)).toEqual([
    'Showing price_2019 by state. price_2025, pct_change are available. Pass value to plot another.',
  ]);
  expect(showing(await create({ csv: 'state,rate\nTexas,1\nOhio,2' }))).toEqual([
    'Showing rate by state.',
  ]);
  const drawn = await create({
    spec: {
      mark: 'bar',
      data: [{ name: 'Ada', a: 1, b: 2 }],
      encoding: { x: { field: 'a', type: 'quantitative' }, y: { field: 'name', type: 'nominal' } },
    },
  });
  expect(showing(drawn)).toEqual(['Showing a by name. b is available.']);
  const read = await client.callTool({ name: 'read_chart', arguments: { id: 'map' } });
  const changed = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'map',
      operations: [{ name: 'document.rename', input: { title: 'Prices' } }],
      image: false,
    },
  });
  expect([read, changed].map((reply) => textOf(reply).includes('Pass value'))).toEqual([
    false,
    false,
  ]);
});

const WIDE_CSV = 'state,price_2019,price_2025\nTexas,10,14\nOhio,8,9\nUtah,20,31';
const WIDE = { labels: ['state'], values: ['price_2019', 'price_2025'] };
const wideAdvice = (plural: string, columns = 'price_2019, price_2025') =>
  `${plural} need Group by or several Values. Number columns: ${columns}. To plot several, send an assignment with the type that names its labels and values.`;

test.each([
  ['grouped-bar', 'Grouped bar charts'],
  ['grouped-column', 'Grouped column charts'],
  ['stacked-bar', 'Stacked bar charts'],
  ['stacked-column', 'Stacked column charts'],
  ['split-bars', 'Split bar charts'],
  ['stacked-area', 'Stacked area charts'],
])(
  'wide data refused as %s is plotted once an assignment is sent with it',
  async (type, plural) => {
    const { create, saved, store } = await creator();
    expect(await create({ csv: WIDE_CSV, type })).toEqual(refusal(wideAdvice(plural)));
    expect(await store.list()).toEqual([]);
    const created = await create({ id: 'chart-1', csv: WIDE_CSV, type, assignment: WIDE });
    expect(showing(created)).toEqual(['Showing price_2019, price_2025 by state.']);
    const project = await saved();
    expect<string>(project.chartType).toBe(type);
    expect(readAssignment(project.spec, project.recipe)).toEqual(WIDE);
  },
);

test('a value in a type that needs Group by gets the same advice', async () => {
  const { create } = await creator();
  expect(await create({ csv: WIDE_CSV, type: 'grouped-bar', value: 'price_2025' })).toEqual(
    refusal(wideAdvice('Grouped bar charts')),
  );
});

test('change_chart gives the advice for the call it refuses', async () => {
  const { client, create } = await creator();
  await create({ csv: WIDE_CSV });
  const refused = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'chartType.choose', input: { type: 'grouped-bar' } }],
    },
  });
  expect(outcome(refused)).toEqual({
    isError: true,
    text: `Call 1 (chartType.choose): ${wideAdvice('Grouped bar charts')}`,
  });
});

test('an assignment can group by a number column', async () => {
  const { create, saved } = await creator();
  const long = { labels: ['state'], values: ['a'], groupBy: ['district'] };
  await create({
    csv: 'state,district,a\nTexas,1,5\nTexas,2,6',
    type: 'grouped-bar',
    assignment: long,
  });
  const { spec, recipe } = await saved();
  expect(readAssignment(spec, recipe)).toEqual(long);
});

test('empty roles beside several values are left out', async () => {
  const { create, saved } = await creator();
  const assignment = { ...WIDE, groupBy: [], x: [] };
  await create({ csv: WIDE_CSV, type: 'grouped-bar', assignment });
  const { spec, recipe } = await saved();
  expect(readAssignment(spec, recipe)).toEqual(WIDE);
});

test('an assignment of one value names the other columns without offering value', async () => {
  const { create } = await creator();
  const assignment = { labels: ['state'], values: ['price_2025'] };
  const created = await create({ csv: PRICES_CSV, type: 'bar', assignment });
  expect(showing(created)).toEqual([
    'Showing price_2025 by state. price_2019, pct_change are available.',
  ]);
});

test.each([
  [
    'an assignment with no type',
    { assignment: WIDE },
    'Name a type with assignment, because its roles depend on the type.',
  ],
  [
    'an assignment with a value',
    { type: 'grouped-bar', assignment: WIDE, value: 'price_2025' },
    'Send value or assignment, not both. An assignment names its own values.',
  ],
  [
    'an assignment for a map',
    { type: 'choropleth', geography: 'us-states', assignment: WIDE },
    'Choropleth maps have no roles to assign. Leave out assignment.',
  ],
  [
    'an assigned column the data lacks',
    { type: 'grouped-bar', assignment: { labels: ['county'], values: WIDE.values } },
    'county is not in the data.',
  ],
  [
    'a later assigned value the data lacks',
    { type: 'grouped-bar', assignment: { labels: ['state'], values: ['price_2019', 'price'] } },
    'price is not in the data.',
  ],
  [
    'an assigned role the type lacks',
    { type: 'grouped-bar', assignment: { ...WIDE, x: ['price_2019'] } },
    'Grouped bar charts have no x role. Their roles: labels, values, groupBy.',
  ],
  [
    'several values for a type that takes one',
    { type: 'bar', assignment: WIDE },
    'Bar charts take one column for values.',
  ],
  [
    'an assignment of one value and no group',
    { type: 'grouped-bar', assignment: { labels: ['state'], values: ['price_2019'] } },
    wideAdvice('Grouped bar charts'),
  ],
])('%s is refused and nothing is saved', async (_case, args, message) => {
  const { create, store } = await creator();
  expect(await create({ csv: WIDE_CSV, ...args })).toEqual(refusal(message));
  expect(await store.list()).toEqual([]);
});
