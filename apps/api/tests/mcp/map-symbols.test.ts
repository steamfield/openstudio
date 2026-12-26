/** Covers symbol maps through the MCP tools: creation, sizing, refusals and symbol names. */
import { afterEach, expect, test } from 'bun:test';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { UNATTACHED_TOPOLOGY } from '@openstudio/core/geography/types';
import { loadGeography } from '@openstudio/geography/load';
import { createMemoryStore } from '@openstudio/library/memory-store';
import {
  cleanups,
  clientWithLoader,
  counting,
  EDITOR_LINK,
  folderStore,
  LOAD_FAILURE,
  MAP_CAPTIONS,
  outcome,
  STARTER_CHECK,
  stored,
  textOf,
  unreachable,
} from './map-loader.test-support';
import { pngDimensions } from './render.test-support';

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

const SYMBOLS_CSV = 'City,Lat,Lon,Visits\nAustin,30.27,-97.74,5\nBoston,42.36,-71.06,9';

/** The chart and phone sections of a US states symbol map report: 51 regions and no join warning. */
const symbolSizes = MAP_CAPTIONS.map((size) =>
  [
    size,
    'title: "What does your data show?"; 1 line',
    'Legend: "Visits", "9", "2"',
    'Map: 51 regions',
    STARTER_CHECK,
  ].join('\n'),
).join('\n\n');

test('create_chart makes a symbol map from Lat, Lon and Visits on a base map, saved without boundaries or Region id and with the rows once', async () => {
  const { folder, store } = await folderStore();
  const client = await clientWithLoader(store, loadGeography);
  const created = await client.callTool({
    name: 'create_chart',
    arguments: { csv: SYMBOLS_CSV, type: 'symbolMap', geography: 'us-states' },
  });
  const [receipt, picture, ...rest] = created.content;
  expect(created.isError).toBeUndefined();
  expect(rest).toEqual([]);
  expect(receipt).toEqual({
    type: 'text',
    text: [
      'Created Symbol map "What does your data show?"',
      'Theme: "Clarity" (id "clarity"). Switch themes in the editor only. For example, choose Visualize > Layout > Broadsheet.',
      'Showing Visits by Lat, Lon.',
      'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
      'Chart: chart-1',
      'Revision: 1',
      EDITOR_LINK,
      'File: /tmp/example/charts/chart-1.studio.json',
      'Map showing 51 regions with 2 point markers',
      symbolSizes,
    ].join('\n\n'),
  });
  if (picture?.type !== 'image') throw new Error('Missing symbol map picture');
  expect(picture.mimeType).toBe('image/png');
  expect(pngDimensions(picture)).toEqual({ width: 1536, height: 1000 });
  const saved = JSON.parse(await stored(folder, 'chart-1'));
  const rows = [
    { City: 'Austin', Lat: 30.27, Lon: -97.74, Visits: 5 },
    { City: 'Boston', Lat: 42.36, Lon: -71.06, Visits: 9 },
  ];
  expect(saved.geography).toEqual({ source: { kind: 'bundled', id: 'us-states' } });
  expect(saved.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
  expect(saved.spec.points.data).toEqual([]);
  expect(saved.spec.data.map(({ _rowId, ...row }: Record<string, unknown>) => row)).toEqual(rows);
  expect(
    saved.spec.data.every(({ _rowId }: { _rowId?: string }) => typeof _rowId === 'string'),
  ).toBe(true);
  expect(JSON.stringify(saved)).not.toContain('Region id');
});

test('create_chart refuses a symbol map with no geography, for coordinates and for places, and writes nothing', async () => {
  const { folder, store } = await folderStore();
  const { asked, load } = counting();
  const client = await clientWithLoader(store, load);
  for (const csv of [SYMBOLS_CSV, 'State,Visits\nTexas,5\nOhio,9']) {
    const refused = await client.callTool({
      name: 'create_chart',
      arguments: { csv, type: 'symbolMap', image: false },
    });
    expect(outcome(refused)).toEqual({
      isError: true,
      text: 'Choose a geography for the map: set “geography” to world-countries, us-states, us-counties or europe-countries.',
    });
  }
  expect(asked).toEqual([]);
  expect(await readdir(join(folder, 'charts'))).toEqual([]);
});

test('change_chart sizes symbols by a column with the operation’s undo label, and render_chart draws a marker per row', async () => {
  const { folder, store } = await folderStore();
  const client = await clientWithLoader(store, loadGeography);
  await client.callTool({
    name: 'create_chart',
    arguments: { csv: SYMBOLS_CSV, type: 'symbolMap', geography: 'us-states', image: false },
  });
  const sizeCalls = (sizeField: string | null) => ({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'map.setSymbols', input: { sizeField } }],
      image: false,
    },
  });
  const oneSize = await client.callTool(sizeCalls(null));
  expect(outcome(oneSize).text.split('\n\n')[0]).toBe('Give symbols one size');
  expect(JSON.parse(await stored(folder, 'chart-1')).spec.points.size).toBeUndefined();

  const sized = await client.callTool(sizeCalls('Visits'));
  expect(outcome(sized)).toEqual({
    isError: undefined,
    text: [
      'Size symbols by Visits',
      'Chart: chart-1',
      'Revision: 3',
      EDITOR_LINK,
      'File: /tmp/example/charts/chart-1.studio.json',
      'Map showing 51 regions with 2 point markers',
      symbolSizes,
    ].join('\n\n'),
  });
  // Area proportional to value: 0 to the largest Visits, at 0 to 20 px.
  expect(JSON.parse(await stored(folder, 'chart-1')).spec.points.size).toEqual({
    field: 'Visits',
    type: 'quantitative',
    scale: { domain: [0, 9], range: [0, 20] },
  });

  // render_chart draws the sized map the steps above saved, so this stays one chain.
  const svg = textOf(
    await client.callTool({ name: 'render_chart', arguments: { id: 'chart-1', format: 'svg' } }),
  );
  const markers = [...svg.matchAll(/<circle class="oc-map-point"[^>]*>/g)].map(([tag]) => ({
    radius: /\sr="([^"]*)"/.exec(tag)?.[1],
    label: /aria-label="([^"]*)"/.exec(tag)?.[1],
  }));
  expect(markers).toEqual([
    { radius: '20', label: 'Boston' },
    // 20 × √(5 / 9): Austin's area is 5/9 of Boston's.
    { radius: '14.907', label: 'Austin' },
  ]);
  expect(svg).toContain('<g class="oc-map-points" role="list">');
});

test('check_chart and read_chart on a coordinate symbol map report no match line and no join warnings', async () => {
  const client = await clientWithLoader(createMemoryStore(), loadGeography);
  await client.callTool({
    name: 'create_chart',
    arguments: { csv: SYMBOLS_CSV, type: 'symbolMap', geography: 'us-states', image: false },
  });
  const checked = await client.callTool({ name: 'check_chart', arguments: { id: 'chart-1' } });
  expect(outcome(checked)).toEqual({
    isError: undefined,
    text: [
      'Chart: chart-1',
      'Revision: 1',
      'Map showing 51 regions with 2 point markers',
      symbolSizes,
    ].join('\n\n'),
  });
  const read = textOf(await client.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } }));
  expect(read.split('\n\n').slice(-3)).toEqual([
    'Geography: us-states (bundled boundaries, not stored in the file). Match columns: none.',
    'Revision: 1',
    EDITOR_LINK,
  ]);
  expect(read).toContain('"features":"bundled: us-states"');
});

test('change_chart refuses an invalid map.setSymbols input with core’s sentence as it is, and saves nothing', async () => {
  const { folder, store } = await folderStore();
  const client = await clientWithLoader(store, loadGeography);
  await client.callTool({
    name: 'create_chart',
    arguments: { csv: SYMBOLS_CSV, type: 'symbolMap', geography: 'us-states', image: false },
  });
  const before = await stored(folder, 'chart-1');
  const refused = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'map.setSymbols', input: { sizeField: 'City' } }],
    },
  });
  expect(outcome(refused)).toEqual({
    isError: true,
    text: 'Call 1 (map.setSymbols): City is read as text. Read it as a number to size by it.',
  });
  expect(await stored(folder, 'chart-1')).toBe(before);
});

test('a symbol map moved onto regions with a set that will not load names the call, and changes nothing', async () => {
  const { folder, store } = await folderStore();
  const loading = await clientWithLoader(store, loadGeography);
  await loading.callTool({
    name: 'create_chart',
    arguments: {
      csv: 'State,Lat,Lon,Visits\nTexas,31,-100,5\nOhio,40,-82,9',
      type: 'symbolMap',
      geography: 'us-states',
      image: false,
    },
  });
  const before = await stored(folder, 'chart-1');
  const offline = await clientWithLoader(store, unreachable);
  const failed = await offline.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [
        { name: 'text.set', input: { key: 'subtitle', text: 'Visits by state' } },
        { name: 'map.setSymbols', input: { place: 'regions' } },
      ],
    },
  });
  expect(outcome(failed)).toEqual({
    isError: true,
    text: `Call 2 (map.setSymbols): ${LOAD_FAILURE}`,
  });
  expect(await stored(folder, 'chart-1')).toBe(before);
});

/** A client over a folder holding a coordinate symbol map of `SYMBOLS_CSV` on US states as chart-1. */
async function savedSymbolMap() {
  const { folder, store } = await folderStore();
  const client = await clientWithLoader(store, loadGeography);
  await client.callTool({
    name: 'create_chart',
    arguments: { csv: SYMBOLS_CSV, type: 'symbolMap', geography: 'us-states', image: false },
  });
  return { client, folder };
}

test('change_chart swaps a symbol map’s coordinate columns', async () => {
  const { client, folder } = await savedSymbolMap();
  const swapped = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'map.setSymbols', input: { latitude: 'Lon', longitude: 'Lat' } }],
      image: false,
    },
  });
  expect(outcome(swapped).text.split('\n\n')[0]).toBe('Swap latitude and longitude');
  const points = JSON.parse(await stored(folder, 'chart-1')).spec.points;
  expect([points.latitude, points.longitude]).toEqual([
    { field: 'Lon', type: 'quantitative' },
    { field: 'Lat', type: 'quantitative' },
  ]);
});

test('change_chart refuses a text column for a symbol map’s latitude and saves nothing', async () => {
  const { client, folder } = await savedSymbolMap();
  const before = await stored(folder, 'chart-1');
  const refused = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'map.setSymbols', input: { latitude: 'City' } }],
    },
  });
  expect(outcome(refused)).toEqual({
    isError: true,
    text: 'Call 1 (map.setSymbols): City is read as text, so it cannot hold the latitude. Choose a number column.',
  });
  expect(await stored(folder, 'chart-1')).toBe(before);
});

test('render_chart names symbols no column labels Symbol N of M, and saves no such names', async () => {
  const { folder, store } = await folderStore();
  const client = await clientWithLoader(store, loadGeography);
  await client.callTool({
    name: 'create_chart',
    arguments: {
      csv: 'Lat,Lon,Visits\n30.27,-97.74,5\n42.36,-71.06,9',
      type: 'symbolMap',
      geography: 'us-states',
      image: false,
    },
  });
  // render_chart draws the sized map the steps above saved, so this stays one chain.
  const svg = textOf(
    await client.callTool({ name: 'render_chart', arguments: { id: 'chart-1', format: 'svg' } }),
  );
  const labels = [...svg.matchAll(/<circle class="oc-map-point"[^>]*>/g)].map(
    ([tag]) => /aria-label="([^"]*)"/.exec(tag)?.[1],
  );
  expect(labels).toEqual(['Symbol 2 of 2', 'Symbol 1 of 2']);
  expect(await stored(folder, 'chart-1')).not.toContain('Symbol 1 of 2');
});

test('region symbols in the same place keep both markers without choropleth repair advice', async () => {
  const client = await clientWithLoader(createMemoryStore(), loadGeography);
  const created = await client.callTool({
    name: 'create_chart',
    arguments: {
      csv: 'State,Visits\nTexas,5\nTX,9\nCalifornia,14',
      type: 'symbolMap',
      geography: 'us-states',
      image: false,
    },
  });
  expect(textOf(created).split('\n\n').slice(-4)).toEqual([
    'Map showing 51 regions with 3 point markers',
    ...MAP_CAPTIONS.map((size) =>
      [
        size,
        'title: "What does your data show?"; 1 line',
        'Legend: "Visits", "14", "2"',
        'Map: 51 regions',
        STARTER_CHECK,
      ].join('\n'),
    ),
    'Matched 3 of 3 places; 0 not matched; 0 matching more than one region.',
  ]);
});
