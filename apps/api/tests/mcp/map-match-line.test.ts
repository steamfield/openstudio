/** Covers the match line and region assignment for maps built on real tables. */
import { afterEach, expect, test } from 'bun:test';
import { loadGeography } from '@openstudio/geography/load';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { mcpClient } from '../helpers/mcp-client';
import {
  cleanups,
  clientWithLoader,
  EDITOR_LINK,
  folderStore,
  matchLineFor,
  outcome,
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
    'Matched 8 of 14 places; 6 not matched (“Atlantis”, “Lemuria”, “Mu”, “Avalon”, “Hyperborea”, “Shangri-La”); 0 matching more than one region; 1 left off the map. Fix them with map.assignRegion, or leave them off with map.ignorePlace.',
  );
});

test('the match line names the regions an unmatched place likely meant, with their ids', async () => {
  const csv = 'State,Rate\nTexs,12.5\nPensylvania,9.1\nAtlantis,3\nOhio,7.3';
  expect(await matchLineFor(csv, 'us-states')).toBe(
    'Matched 1 of 4 places; 3 not matched (“Texs” (maybe Texas (48)), “Pensylvania” (maybe Pennsylvania (42)), “Atlantis”); 0 matching more than one region. Fix them with map.assignRegion, or leave them off with map.ignorePlace.',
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
    'Matched 2 of 2 places; 0 not matched; 0 matching more than one region.',
  );
});

test('the match line gives a place matching more than one region its first few candidate ids', async () => {
  const csv = 'County,Population\nLos Angeles County,9.6\nMaricopa County,4.5\nFranklin County,1.3';
  expect(await matchLineFor(csv, 'us-counties')).toBe(
    'Matched 2 of 3 places; 0 not matched; 1 matching more than one region (“Franklin County” (19069, 37069, 20059 and 21 more)). Fix them with map.assignRegion, or leave them off with map.ignorePlace.',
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
      'Map warning: 3226 geo feature(s) have no matching data and will use neutral fill.',
      'Checks: none',
    ].join('\n');
  const matchLine = 'Matched 5 of 5 places; 0 not matched; 0 matching more than one region.';
  expect(outcome(created)).toEqual({
    isError: undefined,
    text: [
      'Created Choropleth map "What does your data show?"',
      'Theme: Clarity, as new charts start. Change it with the theme operations.',
      'No editor tab is open to show it; the Editor link below opens it.',
      'Chart: chart-1',
      'Revision: 1',
      EDITOR_LINK,
      // OpenChart's own description, which counts the drawn regions and does not group digits.
      'Map showing 3142 regions. 5 have quantitative data. Color ramp from 2.20 to 6.10.',
      countySize('chart (768 x 480 px)'),
      countySize('phone (320 x 400 px)'),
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
