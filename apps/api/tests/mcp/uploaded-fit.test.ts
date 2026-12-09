/**
 * `render_chart` draws a map on uploaded boundaries large, whatever the shapes' size: a city's
 * wards, a country-sized region and the world, each made by `map.uploadGeography` from a pasted
 * table and saved as the editor saves it. The server draws the stored projection, so the picture
 * an agent sees is the map the author sees.
 */
import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { StaticFont } from '@opendata-ai/openchart-vanilla/static-png';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import {
  type BoundaryGridSize,
  boundaryGrid,
  gridNames,
  gridTable,
} from '@openstudio/core/test/fixtures/boundary-grids';
import { FONT_FILES } from '@openstudio/fonts';
import { createFileStore, type FileStore } from '../../src/file-store/file-store';
import { saveChart } from '../../src/mcp/chart-target';
import { createRenderDeps } from '../../src/mcp/render';
import { mcpClient } from '../helpers/mcp-client';

const fonts: StaticFont[] = await Promise.all(
  FONT_FILES.map(async (face) => ({
    ...face,
    data: await readFile(new URL(import.meta.resolve(`@openstudio/fonts/files/${face.file}`))),
  })),
);
const render = createRenderDeps(fonts);

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

async function workspace() {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-mcp-upload-fit-'));
  const store = (await createFileStore(folder, { now: () => 100 })) as FileStore;
  const fixture = await mcpClient({ era: 'modern', store, render });
  cleanups.push(async () => {
    await fixture.client.close();
    await store.close();
    await rm(folder, { recursive: true, force: true });
  });
  return fixture;
}

/** The numbers of an SVG path's absolute commands, as x and y pairs. */
function points(d: string): [number, number][] {
  const numbers = (d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) ?? []).map(Number);
  return numbers.flatMap((value, i) =>
    i % 2 === 0 ? [[value, numbers[i + 1] ?? 0] as [number, number]] : [],
  );
}

/** The drawn regions' names, their box as a share of the picture, and each region's top. */
function coverage(svg: string) {
  const [, , width = 0, height = 0] = (/<svg[^>]*\bviewBox="([^"]*)"/.exec(svg)?.[1] ?? '')
    .split(/[\s,]+/)
    .map(Number);
  const regions = [...svg.matchAll(/<path class="oc-map-feature"[^>]*>/g)].map(([tag]) => ({
    name: /data-feature-name="([^"]*)"/.exec(tag)?.[1] ?? '',
    points: points(/\bd="([^"]*)"/.exec(tag)?.[1] ?? ''),
  }));
  const xs = regions.flatMap(({ points: shape }) => shape.map(([x]) => x));
  const ys = regions.flatMap(({ points: shape }) => shape.map(([, y]) => y));
  const top = Math.min(...ys);
  return {
    names: regions.map(({ name }) => name),
    spans: Math.max((Math.max(...xs) - Math.min(...xs)) / width, (Math.max(...ys) - top) / height),
    tops: regions.map(({ points: shape }) =>
      Math.round(Math.min(...shape.map(([, y]) => y)) - top),
    ),
  };
}

/** The SVG `render_chart` returns for the grid's uploaded map, saved with no title. */
async function renderedUpload(size: BoundaryGridSize): Promise<string> {
  const { client, context } = await workspace();
  const uploaded = applyOperation(
    newChartFromText(gridTable(size)),
    {
      name: 'map.uploadGeography',
      input: { type: 'choropleth', name: size, features: boundaryGrid(size), idField: 'name' },
    },
    { now: () => 0, newId: () => 'id' },
  );
  if (!uploaded.ok) throw new Error(uploaded.message);
  await saveChart(context, 'chart-1', uploaded.project, { expectedRevision: null });
  const drawn = await client.callTool({
    name: 'render_chart',
    arguments: { id: 'chart-1', format: 'svg' },
  });
  const [content] = drawn.content as { type: string; text: string }[];
  return content?.text ?? '';
}

for (const size of ['city', 'country', 'world'] as const) {
  test(`render_chart draws an uploaded ${size}-sized set across most of the picture`, async () => {
    const shown = coverage(await renderedUpload(size));
    expect(shown.names).toEqual(gridNames(size));
    expect(shown.spans).toBeGreaterThan(0.6);
  });
}

test('render_chart draws an uploaded city’s square wards level', async () => {
  const shown = coverage(await renderedUpload('city'));
  expect(shown.tops).toEqual([0, 0, 0, 0, 0]);
});
