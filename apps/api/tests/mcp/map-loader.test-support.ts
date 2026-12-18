/** Shared loader doubles, folder stores and client helpers for the boundary-loading map tests. */

import { expect } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BundledGeographyId, LoadedGeography } from '@openstudio/core/geography/types';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { StudioProject } from '@openstudio/core/project';
import { loadGeography } from '@openstudio/geography/load';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createFileStore, type FileStore } from '../../src/file-store/file-store';
import { saveChart } from '../../src/mcp/chart-target';
import type { RouteStore } from '../../src/routes/charts';
import { unreachable } from '../helpers/geography';
import { mcpClient } from '../helpers/mcp-client';
import { textOf } from '../helpers/mcp-results';
import { tempFolder } from '../helpers/temp-folder';
import { render } from './render.test-support';

export { unreachable } from '../helpers/geography';
export { textOf } from '../helpers/mcp-results';
export { fonts, render } from './render.test-support';

export const STATES_CSV = 'State,Rate\nTexas,12.5\nCalifornia,9.1\nOhio,7.3\nAtlantis,3';

export const LOAD_FAILURE =
  'The US states boundaries could not be loaded on the server. Retry the call; the chart was not changed.';

export const EDITOR_LINK = 'Editor: http://127.0.0.1/#/chart/chart-1';

export type Loader = (id: BundledGeographyId) => Promise<LoadedGeography>;

export const cleanups: (() => Promise<void>)[] = [];

/** The real loader, with every id it was asked for in `asked`. */
export function counting() {
  const asked: BundledGeographyId[] = [];
  const load: Loader = (id) => {
    asked.push(id);
    return loadGeography(id);
  };
  return { asked, load };
}

/** The real loader held until `release`, with every id it was asked for in `asked`. */
export function holding() {
  const asked: BundledGeographyId[] = [];
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const load: Loader = async (id) => {
    asked.push(id);
    await gate;
    return loadGeography(id);
  };
  return { asked, load, release: () => release() };
}

/** Unreachable on the first load, the real loader after. */
export function failingOnce(): Loader {
  let calls = 0;
  return (id) => (++calls === 1 ? unreachable(id) : loadGeography(id));
}

/** A workspace folder and its file store, removed after the test. */
export async function folderStore() {
  const folder = tempFolder('openstudio-mcp-map-regressions-');
  const store = (await createFileStore(folder, { now: () => 100 })) as FileStore;
  cleanups.push(async () => {
    await store.close();
  });
  return { folder, store };
}

/** An MCP server on `store` that loads boundaries with `load`, its client and its app; new ids are `<idPrefix>-N`. */
export async function serverWithLoader(store: RouteStore, load: Loader, idPrefix = 'chart') {
  let nextId = 0;
  const newId = () => `${idPrefix}-${++nextId}`;
  const server = await mcpClient({ era: 'modern', store, render, newId, loadGeography: load });
  cleanups.unshift(() => server.client.close());
  return server;
}

export async function clientWithLoader(store: RouteStore, load: Loader, idPrefix = 'chart') {
  return (await serverWithLoader(store, load, idPrefix)).client;
}

export const stored = (folder: string, id: string) =>
  readFile(join(folder, 'charts', `${id}.studio.json`), 'utf8');

export async function storedProject(store: RouteStore, id: string) {
  const record = await store.get(id);
  if (!record) throw new Error(`Chart ${id} is missing.`);
  return JSON.parse(record.body);
}

export const outcome = (result: { content: unknown; isError?: unknown }) => ({
  isError: result.isError,
  text: textOf(result),
});

/** A choropleth built as the editor builds one, with the set loaded. */
export async function attachedChoropleth(csv: string, geography: BundledGeographyId = 'us-states') {
  const loaded = await loadGeography(geography);
  const chosen = applyOperation(
    newChartFromText(csv),
    { name: 'chartType.choose', input: { type: 'choropleth', geography } },
    { now: () => 100, newId: () => 'x', geography: () => loaded },
  );
  if (!chosen.ok) throw new Error(chosen.message);
  return chosen.project;
}

/** `project`, a US states map, carrying the world's geometry under its us-states name. */
export async function withWorldGeometry(project: StudioProject): Promise<Record<string, unknown>> {
  const world = (await loadGeography('world-countries')).geo;
  const sent = JSON.parse(JSON.stringify(project));
  sent.spec.geo = { ...sent.spec.geo, features: world.features, objectKey: world.objectKey };
  return sent;
}

/** A width-only Phone map uses a 500 px canvas. The 400 px viewport is for checks only. */
export const MAP_CAPTIONS = [
  'chart · Layout input 768 x 500 px (fixed). Projected output · SVG 768 x 500 px. Browser PNG at 1x 768 x 500 px. MCP PNG 1536 x 1000 px.',
  'phone · Layout input 320 x 500 px (fixed). Projected output · SVG 320 x 500 px. Browser PNG at 1x 320 x 500 px. MCP PNG 640 x 1000 px.',
] as const;

/** The imported map or table still has its initial public headline. */
export const STARTER_CHECK =
  'Check warning title.starter: Readers will see the starter title “What does your data show?”; path /chrome/title';

/** The chart and phone sections of a US states map report with 51 regions drawn. */
// A new choropleth draws a continuous ramp, whose legend ticks thin out at phone width.
export const mapSizes = (
  [
    [MAP_CAPTIONS[0], '"3", "4", "6", "8", "10", "12.50"'],
    [MAP_CAPTIONS[1], '"3", "4", "6", "8", "12.50"'],
  ] as const
)
  .map(([size, ticks]) =>
    [
      size,
      'title: "What does your data show?"; 1 line',
      `Legend: "Rate", ${ticks}, "No data"`,
      'Map: 51 regions',
      STARTER_CHECK,
    ].join('\n'),
  )
  .join('\n\n');

/** The chart and phone sections of the bar chart report for `STATES_CSV`. */
export const barSizes = [
  [
    'chart · Layout input 768 x 480 px (fixed). Projected output · SVG 768 x 480 px. Browser PNG at 1x 768 x 480 px. MCP PNG 1536 x 960 px.',
    'x axis: "0", "2", "4", "6", "8", "10", "12"',
  ],
  [
    'phone · Layout input 320 x 467.75 px (automatic height). Projected output · SVG 320 x 467.75 px. Browser PNG at 1x 320 x 467 px. MCP PNG 640 x 936 px.',
    'x axis: "0", "5", "10"',
  ],
]
  .map(([size, axis]) =>
    [
      size,
      'title: "What does your data show?"; 1 line',
      axis,
      'y axis: "Texas", "California", "Ohio", "Atlantis"',
      'Series "Series" #2278ae: 4 marks; labels 4 drawn, 0 hidden',
      'Legend: none',
      STARTER_CHECK,
    ].join('\n'),
  )
  .join('\n\n');

/** The last block of `check_chart` for a fresh map of `csv` on `geography`: its match line. */
export async function matchLineFor(csv: string, geography: BundledGeographyId) {
  // Seed through the real operation and store. create_chart also compiles both report sizes,
  // which made checking ambiguous names draw the entire county atlas twice.
  const { client, context } = await serverWithLoader(createMemoryStore(), loadGeography);
  await saveChart(context, 'chart-1', await attachedChoropleth(csv, geography), {
    expectedRevision: null,
  });
  const checked = await client.callTool({ name: 'check_chart', arguments: { id: 'chart-1' } });
  expect(checked.isError).toBeUndefined();
  return textOf(checked).split('\n\n').at(-1);
}
