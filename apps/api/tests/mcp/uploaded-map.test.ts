/**
 * A map on uploaded boundaries through the server: its shapes are in the chart file, so the
 * picture draws them without loading any bundled set, and the file is never rewritten by drawing.
 * The server's loader rejects every set, so a test that needed one would fail.
 */
import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { StaticFont } from '@opendata-ai/openchart-vanilla/static-png';
import { GeographyLoadError } from '@openstudio/core/errors';
import { DEFAULT_IMAGE_OPTIONS, imageSpec } from '@openstudio/core/export-options';
import {
  BUNDLED_GEOGRAPHY_NAMES,
  type BundledGeographyId,
  type LoadedGeography,
} from '@openstudio/core/geography/types';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import { FONT_FILES } from '@openstudio/fonts';
import { uploadedChoropleth, uploadFixture } from '@openstudio/geography/test/uploaded-project';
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

/** Rejects as `loadGeography` does when a set's atlas chunk cannot be fetched. */
const unreachable = (id: BundledGeographyId): Promise<LoadedGeography> =>
  Promise.reject(
    new GeographyLoadError(BUNDLED_GEOGRAPHY_NAMES[id], {
      cause: new TypeError('Failed to fetch'),
    }),
  );

async function workspace() {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-mcp-upload-'));
  const store = (await createFileStore(folder, { now: () => 100 })) as FileStore;
  const fixture = await mcpClient({ era: 'modern', store, render, loadGeography: unreachable });
  cleanups.push(async () => {
    await fixture.client.close();
    await store.close();
    await rm(folder, { recursive: true, force: true });
  });
  return { ...fixture, folder };
}

/** Each drawn region's name and whether it has a row, in the order the SVG draws them. */
function regionsOf(svg: string): { name: string; noData: boolean }[] {
  return [...svg.matchAll(/<path class="oc-map-feature"[^>]*>/g)].map(([tag]) => ({
    name: /data-feature-name="([^"]*)"/.exec(tag)?.[1] ?? '',
    noData: tag.includes('data-nodata="true"'),
  }));
}

test('render_chart draws a map on uploaded boundaries from its file, loading no bundled set, and leaves the file as it was', async () => {
  const { client, context, folder } = await workspace();
  const project = uploadedChoropleth(
    'wards',
    { features: uploadFixture('wards.geojson'), idField: 'name' },
    [
      { Ward: 'Riverside', Rate: 4.1 },
      { Ward: 'Old Town', Rate: 3.3 },
      { Ward: 'Harbor', Rate: 2.5 },
    ],
  );
  await saveChart(context, 'chart-1', project, { expectedRevision: null });
  const path = join(folder, 'charts', 'chart-1.studio.json');
  const before = await readFile(path, 'utf8');
  const saved = parseProject(before);
  expect(serializeProject(saved)).toBe(serializeProject(project));
  expect(JSON.parse(before).spec.geo.features).toEqual(uploadFixture('wards.geojson'));

  const drawn = await client.callTool({
    name: 'render_chart',
    arguments: { id: 'chart-1', format: 'svg' },
  });
  const { width, height } = reportSizes(saved)[0];
  const svg = render.svg(imageSpec(saved.spec, DEFAULT_IMAGE_OPTIONS), { width, height }, false);
  expect({ content: drawn.content, isError: drawn.isError }).toEqual({
    content: [{ type: 'text', text: svg }],
    isError: undefined,
  });
  expect(regionsOf(svg)).toEqual([
    { name: 'Riverside', noData: false },
    { name: 'Northgate', noData: true },
    { name: 'Old Town', noData: false },
    { name: 'Eastfield', noData: true },
    { name: 'Harbor', noData: false },
  ]);
  expect(await readFile(path, 'utf8')).toBe(before);
});
