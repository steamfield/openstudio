/** Covers the match line and region assignment for maps built on real tables. */
import { afterEach, expect, test } from 'bun:test';
import { exportCSV } from '@opendata-ai/openchart-vanilla';
import { shippedData } from '@openstudio/core/shipped-data';
import { loadGeography } from '@openstudio/geography/load';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { readLiveChart, saveChart } from '../../src/mcp/chart-target';
import { mcpClient } from '../helpers/mcp-client';
import {
  attachedChoropleth,
  cleanups,
  clientWithLoader,
  EDITOR_LINK,
  folderStore,
  MAP_CAPTIONS,
  matchLineFor,
  outcome,
  STARTER_CHECK,
  serverWithLoader,
  stored,
  textOf,
} from './map-loader.test-support';

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

test('list_chart_types lists Choropleth map and Symbol map under Tables and maps with what each needs', async () => {
  const { client } = await mcpClient({ era: 'modern' });
  cleanups.push(() => client.close());
  const listed = textOf(await client.callTool({ name: 'list_chart_types', arguments: {} }));
  expect(listed.split('\n\n').at(-1)).toBe(
    [
      'Tables and maps',
      '- table: Table. Roles: ',
      '- choropleth: Choropleth map. Roles: none. Needs geography: world-countries, us-states, us-counties or europe-countries.',
      '- symbolMap: Symbol map. Roles: none. Needs latitude and longitude columns, or a place column, and a geography to draw on (set it even with coordinates): world-countries, us-states, us-counties or europe-countries.',
    ].join('\n'),
  );
});

test('the match line counts places left off the map and names every unmatched place under 20', async () => {
  const { store } = await folderStore();
  const client = await clientWithLoader(store, loadGeography);
  const csv = [
    'State,Rate',
    ...['Texas', 'Ohio', 'Utah', 'Iowa', 'Maine', 'Idaho', 'Kansas', 'Puerto Rico'].map(
      (place, row) => `${place},${row + 0.5}`,
    ),
    ...['Atlantis', 'Lemuria', 'Mu', 'Avalon', 'Thule', 'Hyperborea', 'Shangri-La'].map(
      (place) => `${place},4.5`,
    ),
  ].join('\n');
  await client.callTool({
    name: 'create_chart',
    arguments: { csv, type: 'choropleth', geography: 'us-states', image: false },
  });
  await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'map.ignorePlace', input: { places: ['Thule'], ignored: true } }],
      image: false,
    },
  });
  const report = textOf(
    await client.callTool({ name: 'check_chart', arguments: { id: 'chart-1' } }),
  );
  expect(report.split('\n\n').at(-1)).toBe(
    '15 source rows. 8 of 14 names matched. 7 regions with values.\n6 not matched (“Atlantis”, “Lemuria”, “Mu”, “Avalon”, “Hyperborea”, “Shangri-La”); 1 left off the map. Fix them with map.assignRegion, or leave them off with map.ignorePlace.\n7 of 14 places are drawn. Puerto Rico isn\'t on this map.',
  );
});

test('the match line names the regions an unmatched place likely meant, with their ids', async () => {
  const csv = 'State,Rate\nTexs,12.5\nPensylvania,9.1\nAtlantis,3\nOhio,7.3';
  expect(await matchLineFor(csv, 'us-states')).toBe(
    '4 source rows. 1 of 4 names matched. 1 region with values.\n3 not matched (“Texs” (maybe Texas (48)), “Pensylvania” (maybe Pennsylvania (42)), “Atlantis”). Fix them with map.assignRegion, or leave them off with map.ignorePlace.',
  );
});

/** Sends one `map.assignRegion` call for the misspelled place on chart-1 and returns its outcome. */
async function assignPensylvania(featureId: string) {
  const client = await clientWithLoader(createMemoryStore(), loadGeography);
  await client.callTool({
    name: 'create_chart',
    arguments: {
      csv: 'State,Rate\nPensylvania,9.1\nOhio,7.3',
      type: 'choropleth',
      geography: 'us-states',
      image: false,
    },
  });
  return outcome(
    await client.callTool({
      name: 'change_chart',
      arguments: {
        id: 'chart-1',
        image: false,
        operations: [{ name: 'map.assignRegion', input: { place: 'Pensylvania', featureId } }],
      },
    }),
  );
}

test('map.assignRegion refuses an unknown region name with an id and name to use', async () => {
  expect(await assignPensylvania('Pennsylvana')).toEqual({
    isError: true,
    text: 'Call 1 (map.assignRegion): US states has no region “Pennsylvana”. Use a region id or name from this geography, for example "Pennsylvania" or "42".',
  });
});

test('map.assignRegion takes a region by its code and matches every place', async () => {
  const named = await assignPensylvania('PA');
  expect(named.text.split('\n\n').slice(0, 1)).toEqual(['Match “Pensylvania” to Pennsylvania']);
  expect(named.text.split('\n\n').at(-1)).toBe(
    '2 source rows. 2 of 2 names matched. 2 regions with values.',
  );
});

test('the match line gives a place matching more than one region its first few candidate ids', async () => {
  const csv = 'County,Population\nLos Angeles County,9.6\nMaricopa County,4.5\nFranklin County,1.3';
  expect(await matchLineFor(csv, 'us-counties')).toBe(
    '3 source rows. 2 of 3 names matched. 2 regions with values.\n1 matching more than one region (“Franklin County” (19069, 37069, 20059 and 21 more)). Fix them with map.assignRegion, or leave them off with map.ignorePlace.\nCounties like “Franklin County” are in 24 states. Add a state column, or use 5-digit county codes (FIPS).',
  );
});

test('create_chart matches a county table on its County and State columns, so same-named counties each find their own', async () => {
  const { folder, store } = await folderStore();
  const client = await clientWithLoader(store, loadGeography);
  const csv = [
    'County,State,Rate',
    'Washington County,Oregon,3.1',
    'Washington County,PA,2.2',
    'Jefferson County,Alabama,4.8',
    'Jefferson County,TX,5.5',
    'Multnomah County,Oregon,6.1',
  ].join('\n');
  const created = await client.callTool({
    name: 'create_chart',
    arguments: { csv, type: 'choropleth', geography: 'us-counties', image: false },
  });
  const countySize = (size: string) =>
    [
      size,
      'title: "What does your data show?"; 1 line',
      'Legend: "Rate", "2.20", "3", "4", "5", "6.10", "No data"',
      'Map: 3142 regions',
      STARTER_CHECK,
    ].join('\n');
  const matchLine = '5 source rows. 5 of 5 names matched. 5 regions with values.';
  expect(outcome(created)).toEqual({
    isError: undefined,
    text: [
      'Created Choropleth map "What does your data show?"',
      'Theme: "Clarity" (id "clarity"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
      'Showing Rate by County, State.',
      'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
      'Chart: chart-1',
      'Revision: 1',
      EDITOR_LINK,
      'File: /tmp/example/charts/chart-1.studio.json',
      // OpenChart's own description, which counts the drawn regions and does not group digits.
      'Map showing 3142 regions. 5 have quantitative data. Color ramp from 2.20 to 6.10.',
      ...MAP_CAPTIONS.map(countySize),
      matchLine,
    ].join('\n\n'),
  });
  expect(JSON.parse(await stored(folder, 'chart-1')).geography).toEqual({
    source: { kind: 'bundled', id: 'us-counties' },
    match: { columns: ['County', 'State'] },
  });
  const checked = await client.callTool({ name: 'check_chart', arguments: { id: 'chart-1' } });
  expect(textOf(checked).split('\n\n').at(-1)).toBe(matchLine);
});

const applications =
  'State,Applications\nCalifornia,120\nTexs,85\nOhio,40\nOhio,60\nNew York,80\nNevada,35\nFlorida,95';

test('the regions with a value increase after assignment and again after combining identical names', async () => {
  const { client, context } = await serverWithLoader(createMemoryStore(), loadGeography);
  const created = await client.callTool({
    name: 'create_chart',
    arguments: { csv: applications, type: 'choropleth', geography: 'us-states', image: false },
  });
  const repeated =
    '1 region with more than one row (Ohio: 2 rows). Give each region one value with a summary step (data.setSummary).';
  const frames = MAP_CAPTIONS.map((size) =>
    [
      size,
      'title: "What does your data show?"; 1 line',
      'Legend: "Applications", "35", "60", "80", "100", "120", "No data"',
      'Map: 51 regions',
    ].join('\n'),
  );
  expect(textOf(created).split('\n\n').slice(-4)).toEqual([
    'Map showing 51 regions. 4 have quantitative data. Color ramp from 35 to 120.',
    ...frames.map(
      (frame) => `${frame}\nMap warning: 1 data row(s) have no map key.\n${STARTER_CHECK}`,
    ),
    [
      '7 source rows. 5 of 6 names matched. 4 regions with values.',
      '1 not matched (“Texs” (maybe Texas (48))). Fix them with map.assignRegion, or leave them off with map.ignorePlace.',
      repeated,
    ].join('\n'),
  ]);
  // Each repair must count the rows from the previous saved edit.
  const change = async (name: string, input: object) =>
    textOf(
      await client.callTool({
        name: 'change_chart',
        arguments: { id: 'chart-1', operations: [{ name, input }], image: false },
      }),
    )
      .split('\n\n')
      .slice(-4);
  expect(await change('map.assignRegion', { place: 'Texs', featureId: 'Texas' })).toEqual([
    'Map showing 51 regions. 5 have quantitative data. Color ramp from 35 to 120.',
    ...frames.map((frame) => `${frame}\n${STARTER_CHECK}`),
    `7 source rows. 6 of 6 names matched. 5 regions with values.\n${repeated}`,
  ]);
  expect(
    await change('data.setSummary', { groupby: ['State'], field: 'Applications', op: 'sum' }),
  ).toEqual([
    'Map showing 51 regions. 6 have quantitative data. Color ramp from 35 to 120.',
    ...frames.map((frame) => `${frame}\n${STARTER_CHECK}`),
    '7 source rows. 6 of 6 names matched. 6 regions with values.',
  ]);
  const { project } = await readLiveChart(context, 'chart-1');
  expect(exportCSV(shippedData(project).rows)).toBe(
    'State,Applications\nCalifornia,120\nTexs,85\nOhio,100\nNew York,80\nNevada,35\nFlorida,95',
  );
});

test('a refresh that brings back two spellings explains why the existing summary leaves Texas uncolored', async () => {
  const client = await clientWithLoader(createMemoryStore(), loadGeography);
  await client.callTool({
    name: 'create_chart',
    arguments: {
      csv: 'State,Applications\nTexas,21\nTexas,32\nCalifornia,88\nNew York,5',
      type: 'choropleth',
      geography: 'us-states',
      image: false,
    },
  });
  const summed = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [
        {
          name: 'data.setSummary',
          input: { groupby: ['State'], field: 'Applications', op: 'sum' },
        },
      ],
      image: false,
    },
  });
  expect(textOf(summed).split('\n\n').at(-1)).toBe(
    '4 source rows. 3 of 3 names matched. 3 regions with values.',
  );
  const refreshed = await client.callTool({
    name: 'replace_data',
    arguments: {
      id: 'chart-1',
      csv: 'State,Applications\nTexas,21\nTX,32\nCalifornia,88\nNew York,5',
      image: false,
    },
  });
  const expected = [
    '4 source rows. 4 of 4 names matched. 2 regions with values.',
    '1 region with more than one row (Texas: 2 rows, “Texas”, “TX”). A summary groups different spellings separately. Ask the author to open Visualize → Refine → Match → Several rows, choose Sum or Average, review the spellings and values, then Apply. If unavailable, choose Review rows in Data.',
  ].join('\n');
  expect(textOf(refreshed).split('\n\n').at(-1)).toBe(expected);
  const checked = await client.callTool({ name: 'check_chart', arguments: { id: 'chart-1' } });
  expect(textOf(checked).split('\n\n').at(-1)).toBe(expected);
});

test.each([
  ['hidden', '7 source rows. 0 of 0 names matched. 0 regions with values.'],
  ['identity', '7 source rows. 5 of 6 names matched. 3 regions with values.'],
])(
  '%s place cells stay out of match warnings, assignments and ignored places',
  async (policy, coverage) => {
    const { client, context } = await mcpClient({ era: 'legacy', loadGeography });
    cleanups.push(() => client.close());
    const map = await attachedChoropleth(
      'State,Applications\nTexas,21\nTX,32\nCalifornia,88\nNew York,5\nPrivate,13\nSecret,11\nHidden,3',
    );
    await saveChart(
      context,
      'hidden',
      {
        ...map,
        // Identity values stay in prepared rows for matching. Hidden values are removed.
        ...(policy === 'hidden'
          ? { columns: { ...map.columns, State: { hidden: true } } }
          : { sourceFields: { ...map.sourceFields, State: { role: 'identity' as const } } }),
        geography: {
          source: { kind: 'bundled', id: 'us-states' },
          match: { columns: ['State'], assign: { Private: '39' }, ignore: ['Secret'] },
        },
      },
      { expectedRevision: null },
    );
    const checked = await client.callTool({ name: 'check_chart', arguments: { id: 'hidden' } });
    expect(textOf(checked).split('\n\n').at(-1)).toBe(
      [
        coverage,
        'Place names are withheld. Ask the author to review Match in Visualize → Refine.',
        'A map needs a column of places and a column of values.',
      ].join('\n'),
    );
    const read = await client.callTool({ name: 'read_chart', arguments: { id: 'hidden' } });
    expect(textOf(read).split('\n\n').at(-3)).toBe(
      'Geography: us-states (bundled boundaries, not stored in the file). Match columns: State. Place names are withheld.',
    );
  },
);

test('a replacement preview checks the incoming places against the saved map boundaries', async () => {
  const { store } = await folderStore();
  const { context, client } = await serverWithLoader(store, loadGeography);
  const id = 'rates';
  const map = await attachedChoropleth('State,Rate\nTexas,5\nOhio,4');
  await saveChart(context, id, map, { expectedRevision: null });
  const before = await store.get(id);
  const preview = await client.callTool({
    name: 'replace_data',
    arguments: { id, revision: 1, csv: 'State,Rate\nTexas,5\nAtlantis,4', preview: true },
  });
  expect(preview.structuredContent).toEqual({
    id,
    revision: 1,
    codes: [],
    lines: [
      'Matched columns: State, Rate.',
      'Preparation current. Base chart draws.',
      '2 source rows. 1 of 2 names matched. 1 region with values.',
      '1 of 2 places matched.',
      'Publish CSV: State, Rate.',
      'Embed: State, Rate.',
      'Get the data: off.',
    ],
  });
  expect(await store.get(id)).toEqual(before);
});
