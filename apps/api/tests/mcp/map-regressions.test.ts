/**
 * Maps through the MCP tools and chart routes, beyond `map.test.ts`: batches that load a set part
 * way through, servers that keep their own sets, the inspect tools when a set will not load, the
 * match line in reports, and the routes' caller-meta branch. Every test runs through the
 * in-process SDK client or the HTTP routes over the real stores and the real boundary sets; a
 * failed load is a loader that rejects as `loadGeography` does when its atlas chunk fails.
 */
import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { StaticFont } from '@opendata-ai/openchart-vanilla/static-png';
import { GeographyLoadError } from '@openstudio/core/errors';
import {
  BUNDLED_GEOGRAPHY_NAMES,
  type BundledGeographyId,
  type LoadedGeography,
  UNATTACHED_TOPOLOGY,
} from '@openstudio/core/geography/types';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { FONT_FILES } from '@openstudio/fonts';
import { loadGeography } from '@openstudio/geography/load';
import { createApp } from '../../src/app';
import { createFileStore, type FileStore } from '../../src/file-store/file-store';
import { createLogger } from '../../src/logging';
import { saveChart } from '../../src/mcp/chart-target';
import { createRenderDeps } from '../../src/mcp/render';
import { testApp } from '../helpers/app';
import { mcpClient } from '../helpers/mcp-client';

const fonts: StaticFont[] = await Promise.all(
  FONT_FILES.map(async (face) => ({
    ...face,
    data: await readFile(new URL(import.meta.resolve(`@openstudio/fonts/files/${face.file}`))),
  })),
);
const render = createRenderDeps(fonts);

const STATES_CSV = 'State,Rate\nTexas,12.5\nCalifornia,9.1\nOhio,7.3\nAtlantis,3';
const LOAD_FAILURE =
  'The US states boundaries could not be loaded on the server. Retry the call; the chart was not changed.';

type Loader = (id: BundledGeographyId) => Promise<LoadedGeography>;

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

/** Rejects as `loadGeography` does when a set's atlas chunk cannot be fetched. */
const unreachable: Loader = (id) =>
  Promise.reject(
    new GeographyLoadError(BUNDLED_GEOGRAPHY_NAMES[id], {
      cause: new TypeError('Failed to fetch'),
    }),
  );

/** The real loader, with every id it was asked for in `asked`. */
function counting() {
  const asked: BundledGeographyId[] = [];
  const load: Loader = (id) => {
    asked.push(id);
    return loadGeography(id);
  };
  return { asked, load };
}

/** A workspace folder and its file store, removed after the test. */
async function folderStore() {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-mcp-map-regressions-'));
  const store = (await createFileStore(folder, { now: () => 100 })) as FileStore;
  cleanups.push(async () => {
    await store.close();
    await rm(folder, { recursive: true, force: true });
  });
  return { folder, store };
}

/** An MCP client over a server on `store` that loads boundaries with `load`; new ids are `<idPrefix>-N`. */
async function clientWithLoader(store: FileStore, load: Loader, idPrefix = 'chart') {
  let nextId = 0;
  const app = createApp({
    mode: 'local',
    folder: '/tmp/example',
    token: 'test-token',
    version: 'test-version',
    assets: { dir: resolve(import.meta.dirname, '../fixtures/assets') },
    store,
    logger: createLogger('fatal'),
    now: () => 100,
    mcp: {
      origin: 'http://127.0.0.1',
      now: () => 100,
      newId: () => `${idPrefix}-${++nextId}`,
      render,
    },
    loadGeography: load,
  });
  const fetchApp = (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const headers = new Headers(request.headers);
    headers.set('host', '127.0.0.1');
    return Promise.resolve(app.request(new Request(request, { headers })));
  };
  const client = new Client(
    { name: 'test', version: '1.0' },
    { versionNegotiation: { mode: { pin: '2026-07-28' } } },
  );
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://127.0.0.1/mcp'), { fetch: fetchApp }),
  );
  cleanups.unshift(() => client.close());
  return client;
}

const stored = (folder: string, id: string) =>
  readFile(join(folder, 'charts', `${id}.studio.json`), 'utf8');

function textOf(result: { content: unknown }): string {
  const blocks = result.content as { type: string; text?: string }[];
  return blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n');
}

const outcome = (result: { content: unknown; isError?: unknown }) => ({
  isError: result.isError,
  text: textOf(result),
});

/** A choropleth built as the editor builds one, with the set loaded. */
async function attachedChoropleth(csv: string) {
  const loaded = await loadGeography('us-states');
  const chosen = applyOperation(
    newChartFromText(csv),
    { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-states' } },
    { now: () => 100, newId: () => 'x', geography: () => loaded },
  );
  if (!chosen.ok) throw new Error(chosen.message);
  return chosen.project;
}

test('one change_chart batch makes a map and matches a place on the set an earlier call chose, and saves it stripped', async () => {
  const { folder, store } = await folderStore();
  const { asked, load } = counting();
  const client = await clientWithLoader(store, load);
  await client.callTool({
    name: 'create_chart',
    arguments: { csv: STATES_CSV, type: 'table', image: false },
  });
  const changed = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [
        { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-states' } },
        { name: 'map.assignRegion', input: { place: 'Atlantis', featureId: '12' } },
      ],
      image: false,
    },
  });
  expect(changed.isError).toBeUndefined();
  expect(textOf(changed).split('\n\n').slice(0, 2)).toEqual([
    'Change chart type to Choropleth map',
    'Match “Atlantis” to Florida',
  ]);
  expect(asked).toEqual(['us-states']);
  const saved = JSON.parse(await stored(folder, 'chart-1'));
  expect(saved.geography).toEqual({
    source: { kind: 'bundled', id: 'us-states' },
    match: { columns: ['State'], assign: { Atlantis: '12' } },
  });
  expect(saved.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
  expect(saved.spec.data.flatMap(Object.keys)).not.toContain('Region id');
});

test('each server keeps its own sets: one that loaded US states does not lend them to one that cannot load', async () => {
  const { folder, store } = await folderStore();
  const loading = await clientWithLoader(store, loadGeography);
  const loaded = await loading.callTool({
    name: 'create_chart',
    arguments: { csv: STATES_CSV, type: 'choropleth', geography: 'us-states', image: false },
  });
  expect(loaded.isError).toBeUndefined();
  const before = await stored(folder, 'chart-1');

  const offline = await clientWithLoader(store, unreachable);
  const failed = await offline.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'map.assignRegion', input: { place: 'Atlantis', featureId: '12' } }],
    },
  });
  expect(outcome(failed)).toEqual({ isError: true, text: LOAD_FAILURE });
  expect(await stored(folder, 'chart-1')).toBe(before);
});

test('two calls that need the same set at once share one load', async () => {
  const { folder, store } = await folderStore();
  const { asked, load } = counting();
  const client = await clientWithLoader(store, load);
  const call = {
    name: 'create_chart',
    arguments: { csv: STATES_CSV, type: 'choropleth', geography: 'us-states', image: false },
  };
  const results = await Promise.all([client.callTool(call), client.callTool(call)]);
  expect(results.map(({ isError }) => isError)).toEqual([undefined, undefined]);
  expect(asked).toEqual(['us-states']);
  expect((await readdir(join(folder, 'charts'))).sort()).toEqual([
    'chart-1.studio.json',
    'chart-2.studio.json',
  ]);
});

test('check_chart and render_chart say the load failed in the server sentence and leave the file as it was', async () => {
  const { folder, store } = await folderStore();
  const loading = await clientWithLoader(store, loadGeography);
  await loading.callTool({
    name: 'create_chart',
    arguments: { csv: STATES_CSV, type: 'choropleth', geography: 'us-states', image: false },
  });
  const before = await stored(folder, 'chart-1');
  const offline = await clientWithLoader(store, unreachable);
  for (const name of ['check_chart', 'render_chart']) {
    const failed = await offline.callTool({ name, arguments: { id: 'chart-1' } });
    expect([name, outcome(failed)]).toEqual([name, { isError: true, text: LOAD_FAILURE }]);
  }
  expect(await stored(folder, 'chart-1')).toBe(before);
});

test('read_chart and a table chart need no boundaries, so they work while every set fails to load', async () => {
  const { store } = await folderStore();
  const loading = await clientWithLoader(store, loadGeography);
  await loading.callTool({
    name: 'create_chart',
    arguments: { csv: STATES_CSV, type: 'choropleth', geography: 'us-states', image: false },
  });
  const offline = await clientWithLoader(store, unreachable, 'offline');
  const read = await offline.callTool({ name: 'read_chart', arguments: { id: 'chart-1' } });
  expect(read.isError).toBeUndefined();
  expect(textOf(read)).toContain('Revision: 1');
  const table = await offline.callTool({
    name: 'create_chart',
    arguments: { csv: STATES_CSV, type: 'table', geography: 'us-states' },
  });
  expect(table.isError).toBeUndefined();
  expect(textOf(table)).not.toContain('could not be loaded');
});

test('create_chart refuses an unknown geography before anything loads or is written, listing the four ids', async () => {
  const { folder, store } = await folderStore();
  const { asked, load } = counting();
  const client = await clientWithLoader(store, load);
  const refused = await client.callTool({
    name: 'create_chart',
    arguments: { csv: STATES_CSV, type: 'choropleth', geography: 'moon' },
  });
  expect(outcome(refused)).toEqual({
    isError: true,
    text: 'Input validation error: Invalid arguments for tool create_chart: geography: Invalid option: expected one of "world-countries"|"us-states"|"us-counties"|"europe-countries"',
  });
  expect(asked).toEqual([]);
  expect(await readdir(join(folder, 'charts'))).toEqual([]);
});

test('list_chart_types lists Choropleth map under Tables and maps with the geography it needs', async () => {
  const { client } = await mcpClient({ era: 'modern' });
  cleanups.push(() => client.close());
  const listed = textOf(await client.callTool({ name: 'list_chart_types', arguments: {} }));
  expect(listed.split('\n\n').at(-1)).toBe(
    [
      'Tables and maps',
      '- table: Table. Roles: ',
      '- choropleth: Choropleth map. Roles: none. Needs geography: world-countries, us-states, us-counties or europe-countries.',
    ].join('\n'),
  );
});

test('the match line counts places left off the map and names the first five unmatched, then how many more', async () => {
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
    'Matched 8 of 14 places; 6 not matched (“Atlantis”, “Lemuria”, “Mu”, “Avalon”, “Hyperborea” and 1 more); 0 matching two regions; 1 left off the map. Fix them with map.assignRegion, or leave them off with map.ignorePlace.',
  );
});

test('the routes write a body with bundled geometry stripped for a store that takes metadata from the route', async () => {
  const attached = await attachedChoropleth(STATES_CSV);
  const withGeometry = JSON.stringify({
    ...JSON.parse(serializeProject(attached)),
    spec: attached.spec,
  });
  const { app } = testApp();
  const put = await app.request('/_studio/v1/charts/chart-1', {
    method: 'PUT',
    headers: { 'If-None-Match': '*', 'Content-Type': 'application/json' },
    body: withGeometry,
  });
  expect(put.status).toBe(200);
  const read = (await (await app.request('/_studio/v1/charts/chart-1')).json()) as { body: string };
  expect(read.body).toBe(serializeProject(attached));
  expect(parseProject(read.body).spec).toEqual(parseProject(serializeProject(attached)).spec);
});

test('saveChart writes an unattached map that core keyed with nulls without any Region id', async () => {
  const { folder, store } = await folderStore();
  const { client, context } = await mcpClient({ era: 'modern', store });
  cleanups.unshift(() => client.close());
  const unattached = parseProject(serializeProject(await attachedChoropleth(STATES_CSV)));
  const retitled = applyOperation(
    unattached,
    { name: 'document.rename', input: { title: 'Rates' } },
    context,
  );
  if (!retitled.ok) throw new Error(retitled.message);
  await saveChart(context, 'chart-1', retitled.project, { expectedRevision: null });
  expect(JSON.parse(await stored(folder, 'chart-1'))).toEqual(
    JSON.parse(serializeProject(retitled.project)),
  );
  expect(await stored(folder, 'chart-1')).not.toContain('Region id":');
});
