/**
 * A map on uploaded boundaries through the server: its shapes are in the chart file, so the
 * picture draws them without loading any bundled set, and the file is never rewritten by drawing.
 * The server's loader rejects every set, so a test that needed one would fail.
 */

import { afterEach, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { uploadedChoropleth, uploadFixture } from '@openstudio/geography/test/uploaded-project';
import { createFileStore, type FileStore } from '../../src/file-store/file-store';
import { saveChart } from '../../src/mcp/chart-target';
import { unreachable } from '../helpers/geography';
import { mcpClient } from '../helpers/mcp-client';
import { tempFolder } from '../helpers/temp-folder';
import { expectedSvg } from './map.test-support';
import { MAP_CAPTIONS } from './map-loader.test-support';
import { pngDimensions, render } from './render.test-support';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

/** Rejects as `loadGeography` does when a set's atlas chunk cannot be fetched. */

async function workspace() {
  const folder = tempFolder('openstudio-mcp-upload-');
  const store = (await createFileStore(folder, { now: () => 100 })) as FileStore;
  const fixture = await mcpClient({ era: 'modern', store, render, loadGeography: unreachable });
  cleanups.push(async () => {
    await fixture.client.close();
    await store.close();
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
  const svg = expectedSvg(saved);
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
  // The same embedded shapes must produce the dimensions promised in the pinned check.
  const target = { id: 'chart-1', revision: 1 };
  const check = await client.callTool({ name: 'check_chart', arguments: target });
  expect(check.isError).toBeUndefined();
  expect(check.content).toEqual([
    {
      type: 'text',
      text: [
        'Chart: chart-1',
        'Revision: 1',
        'Map showing 5 regions. 3 have quantitative data. Color ranges: Less than 3; 3 inclusive to 3.50 exclusive; 3.50 inclusive to 4 exclusive; 4 or greater.',
        ...MAP_CAPTIONS.map((caption) =>
          [
            caption,
            'title: "Rate by ward"; 1 line',
            'Legend: "Rate", "3", "3.50", "4", "No data"',
            'Map: 5 regions',
          ].join('\n'),
        ),
        '3 source rows. 3 of 3 names matched. 3 regions with values.',
      ].join('\n\n'),
    },
  ]);
  const phone = async (format: 'svg' | 'png') => {
    const result = await client.callTool({
      name: 'render_chart',
      arguments: { ...target, size: 'phone', format },
    });
    expect(result.isError).toBeUndefined();
    expect(result.content.slice(1)).toEqual([]);
    return result.content[0];
  };
  const vector = await phone('svg');
  if (vector?.type !== 'text') throw new Error('Missing Phone SVG');
  expect(/viewBox="([^"]+)"/.exec(vector.text)?.[1]).toBe('0 0 320 500');
  expect(regionsOf(vector.text)).toEqual(regionsOf(svg));
  const raster = await phone('png');
  if (raster?.type !== 'image') throw new Error('Missing Phone PNG');
  expect(raster.mimeType).toBe('image/png');
  expect(pngDimensions(raster)).toEqual({ width: 640, height: 1000 });
  expect(await readFile(path, 'utf8')).toBe(before);
});
