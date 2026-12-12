/** Shared loader doubles, folder stores and client helpers for the boundary-loading map tests. */
import { expect } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { StaticFont } from '@opendata-ai/openchart-vanilla/static-png';
import { GeographyLoadError } from '@openstudio/core/errors';
import {
  BUNDLED_GEOGRAPHY_NAMES,
  type BundledGeographyId,
  type LoadedGeography,
} from '@openstudio/core/geography/types';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { StudioProject } from '@openstudio/core/project';
import { FONT_FILES } from '@openstudio/fonts';
import { loadGeography } from '@openstudio/geography/load';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createFileStore, type FileStore } from '../../src/file-store/file-store';
import { createRenderDeps } from '../../src/mcp/render';
import type { RouteStore } from '../../src/routes/charts';
import { mcpClient } from '../helpers/mcp-client';

export const fonts: StaticFont[] = await Promise.all(
  FONT_FILES.map(async (face) => ({
    ...face,
    data: await readFile(new URL(import.meta.resolve(`@openstudio/fonts/files/${face.file}`))),
  })),
);

export const render = createRenderDeps(fonts);

export const STATES_CSV = 'State,Rate\nTexas,12.5\nCalifornia,9.1\nOhio,7.3\nAtlantis,3';

export const LOAD_FAILURE =
  'The US states boundaries could not be loaded on the server. Retry the call; the chart was not changed.';

export const EDITOR_LINK = 'Editor: http://127.0.0.1/#/chart/chart-1';

export type Loader = (id: BundledGeographyId) => Promise<LoadedGeography>;

export const cleanups: (() => Promise<void>)[] = [];

/** Rejects as `loadGeography` does when a set's atlas chunk cannot be fetched. */
export const unreachable: Loader = (id) =>
  Promise.reject(
    new GeographyLoadError(BUNDLED_GEOGRAPHY_NAMES[id], {
      cause: new TypeError('Failed to fetch'),
    }),
  );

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
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-mcp-map-regressions-'));
  const store = (await createFileStore(folder, { now: () => 100 })) as FileStore;
  cleanups.push(async () => {
    await store.close();
    await rm(folder, { recursive: true, force: true });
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

export function textOf(result: { content: unknown }): string {
  const blocks = result.content as { type: string; text?: string }[];
  return blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n');
}

export const outcome = (result: { content: unknown; isError?: unknown }) => ({
  isError: result.isError,
  text: textOf(result),
});

/** A choropleth built as the editor builds one, with the set loaded. */
export async function attachedChoropleth(csv: string) {
  const loaded = await loadGeography('us-states');
  const chosen = applyOperation(
    newChartFromText(csv),
    { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-states' } },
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

/** The chart and phone sections of a US states map report with 51 regions drawn. */
// A new choropleth draws a continuous ramp, whose legend ticks thin out at phone width.
export const mapSizes = (
  [
    ['chart (768 x 480 px)', '"3", "4", "6", "8", "10", "12.50"'],
    ['phone (320 x 400 px)', '"3", "4", "6", "8", "12.50"'],
  ] as const
)
  .map(([size, ticks]) =>
    [
      size,
      'title: "What does your data show?"; 1 line',
      `Legend: "Rate", ${ticks}, "No data"`,
      'Map: 51 regions',
      'Map warning: 52 geo feature(s) have no matching data and will use neutral fill.',
      'Checks: none',
    ].join('\n'),
  )
  .join('\n\n');

/** The chart and phone sections of the bar chart report for `STATES_CSV`. */
export const barSizes = [
  ['chart (768 x 480 px)', 'x axis: "0", "2", "4", "6", "8", "10", "12"'],
  ['phone (320 x 400 px)', 'x axis: "0", "5", "10"'],
]
  .map(([size, axis]) =>
    [
      size,
      'title: "What does your data show?"; 1 line',
      axis,
      'y axis: "Texas", "California", "Ohio", "Atlantis"',
      'Series "Series" #1390a0: 4 marks; labels 4 drawn, 0 hidden',
      'Legend: none',
      'Checks: none',
    ].join('\n'),
  )
  .join('\n\n');

/** The last block of `check_chart` for a fresh map of `csv` on `geography`: its match line. */
export async function matchLineFor(csv: string, geography: BundledGeographyId) {
  const client = await clientWithLoader(createMemoryStore(), loadGeography);
  const created = await client.callTool({
    name: 'create_chart',
    arguments: { csv, type: 'choropleth', geography, image: false },
  });
  expect(created.isError).toBeUndefined();
  const checked = await client.callTool({ name: 'check_chart', arguments: { id: 'chart-1' } });
  return textOf(checked).split('\n\n').at(-1);
}
