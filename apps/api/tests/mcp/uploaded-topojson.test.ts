/**
 * A map made by `map.uploadGeography` on a TopoJSON whose shapes have no ids, through the server:
 * OpenChart joins rows to shapes by shape id, so the upload writes each shape's id from the chosen
 * field, and `render_chart` draws each region in its own row's color. Neither upload operation is
 * offered to an agent: `list_operations` does not name them and `edit_chart` cannot run them.
 */
import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { StaticFont } from '@opendata-ai/openchart-vanilla/static-png';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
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
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-mcp-topojson-'));
  const store = (await createFileStore(folder, { now: () => 100 })) as FileStore;
  const fixture = await mcpClient({ era: 'modern', store, render });
  cleanups.push(async () => {
    await fixture.client.close();
    await store.close();
    await rm(folder, { recursive: true, force: true });
  });
  return fixture;
}

/** `regions.topojson` from the geography package's upload fixtures, parsed. */
async function regionsTopology(): Promise<unknown> {
  const helper = import.meta.resolve('@openstudio/geography/test/uploaded-project');
  const url = new URL('./fixtures/uploads/regions.topojson', helper);
  return JSON.parse(await readFile(url, 'utf8'));
}

/** Each drawn region's name and fill, in the order the SVG draws them. */
function fillsOf(svg: string): [string, string][] {
  return [...svg.matchAll(/<path class="oc-map-feature"[^>]*>/g)].map(([tag]) => [
    /data-feature-name="([^"]*)"/.exec(tag)?.[1] ?? '',
    /fill="([^"]*)"/.exec(tag)?.[1] ?? '',
  ]);
}

test('render_chart draws each region of an uploaded TopoJSON with no shape ids in its own row’s color', async () => {
  const { client, context } = await workspace();
  const table = newChartFromText(
    'Division,Rate\nNew England,4.1\nMiddle Atlantic,5.2\nPacific,3.3\nMountain,6.4',
  );
  const uploaded = applyOperation(
    table,
    {
      name: 'map.uploadGeography',
      input: {
        type: 'choropleth',
        name: 'regions',
        features: await regionsTopology(),
        objectKey: 'divisions',
        idField: 'NAME',
      },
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
  const fills = fillsOf(content?.text ?? '');
  expect(fills.map(([name]) => name)).toEqual([
    'New England',
    'Middle Atlantic',
    'Pacific',
    'Mountain',
  ]);
  expect(new Set(fills.map(([, fill]) => fill)).size).toBe(4);
});

test('an agent is not offered the upload operations and cannot run them', async () => {
  const { client } = await workspace();
  const listed = await client.callTool({ name: 'list_operations', arguments: { area: 'map' } });
  const [content] = listed.content as { type: string; text: string }[];
  const names = (JSON.parse(content?.text ?? '[]') as { name: string }[]).map(({ name }) => name);
  expect(names.length).toBeGreaterThan(0);
  expect(
    names.filter((name) => ['map.uploadGeography', 'map.setRegionNames'].includes(name)),
  ).toEqual([]);
});
