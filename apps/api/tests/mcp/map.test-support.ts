/** Shared workspace, loader doubles and map fixtures for the MCP map tests. */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { DEFAULT_IMAGE_OPTIONS, imageSpec } from '@openstudio/core/export-options';
import {
  type BundledGeographyId,
  type LoadedGeography,
  UNATTACHED_TOPOLOGY,
} from '@openstudio/core/geography/types';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { StudioProject } from '@openstudio/core/project';
import { loadGeography } from '@openstudio/geography/load';
import { createFileStore, type FileStore } from '../../src/file-store/file-store';
import { saveChart } from '../../src/mcp/chart-target';
import { unreachable } from '../helpers/geography';
import { mcpClient } from '../helpers/mcp-client';
import { tempFolder } from '../helpers/temp-folder';
import { render } from './render.test-support';

export { unreachable } from '../helpers/geography';
export { textOf } from '../helpers/mcp-results';
export { fonts, render } from './render.test-support';

export const STATES_CSV = 'State,Rate\nTexas,12.5\nCalifornia,9.1\nOhio,7.3\nAtlantis,3';

export const FULL_CSV = 'State,Rate\nTexas,12.5\nCalifornia,9.1\nOhio,7.3';

export const COUNTIES_CSV = 'FIPS,Population\n01001,58000\n01003,230000\n48201,4700000';

export const LOAD_FAILURE =
  'The US states boundaries could not be loaded on the server. Retry the call; the chart was not changed.';

export const cleanups: (() => Promise<void>)[] = [];

/**
 * A workspace folder with its file store and an MCP client over it, removed after the test. The
 * server loads boundaries with `load`, the real loader unless given.
 */
export async function workspace(load?: (id: BundledGeographyId) => Promise<LoadedGeography>) {
  const folder = tempFolder('openstudio-mcp-map-');
  const store = (await createFileStore(folder, { now: () => 100 })) as FileStore;
  const fixture = await mcpClient({ era: 'modern', store, render, loadGeography: load });
  cleanups.push(async () => {
    await fixture.client.close();
    await store.close();
  });
  return { ...fixture, folder, store };
}

export const chartPath = (folder: string, id: string) =>
  join(folder, 'charts', `${id}.studio.json`);

export const stored = (folder: string, id: string) => readFile(chartPath(folder, id), 'utf8');

/** A loader whose first call fails in transit and whose later calls load the real set. */
export function failingOnce() {
  let calls = 0;
  return (id: BundledGeographyId) => (++calls === 1 ? unreachable(id) : loadGeography(id));
}

/** A choropleth built the way the editor builds one: choose over a table with the set loaded. */
export async function attachedChoropleth(
  csv: string,
  id: 'us-states' | 'us-counties' = 'us-states',
) {
  const loaded = await loadGeography(id);
  const chosen = applyOperation(
    newChartFromText(csv),
    { name: 'chartType.choose', input: { type: 'choropleth', geography: id } },
    { now: () => 100, newId: () => 'x', geography: () => loaded },
  );
  if (!chosen.ok) throw new Error(chosen.message);
  return chosen.project;
}

/**
 * A saved bundled choropleth made without loading any boundaries: a one-region stand-in set takes
 * the place of the real one for the build, and the saved form is the same either way.
 */
export function placeholderChoropleth(): StudioProject {
  const standIn = {
    id: 'us-states' as const,
    name: 'US states',
    keyParts: 1 as const,
    geo: {
      features: UNATTACHED_TOPOLOGY as never,
      objectKey: 'unattached',
      projection: 'albersUsa' as const,
    },
  };
  const chosen = applyOperation(
    newChartFromText(FULL_CSV),
    { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-states' } },
    { now: () => 100, newId: () => 'x', geography: () => standIn },
  );
  if (!chosen.ok) throw new Error(chosen.message);
  return chosen.project;
}

/** Each drawn region's name and fill, in the order the SVG draws them. */
export function regionsOf(svg: string): { name: string; fill: string; noData: boolean }[] {
  return [...svg.matchAll(/<path class="oc-map-feature"[^>]*>/g)].map(([tag]) => ({
    name: /data-feature-name="([^"]*)"/.exec(tag)?.[1] ?? '',
    fill: /\sfill="([^"]*)"/.exec(tag)?.[1] ?? '',
    noData: tag.includes('data-nodata="true"'),
  }));
}

export function expectedSvg(project: StudioProject): string {
  const size = { width: 768, height: 500 };
  const spec = { ...imageSpec(project.spec, DEFAULT_IMAGE_OPTIONS), ...size };
  return renderStaticSVG(spec, {
    ...size,
    darkMode: 'off',
    measureText: (text, size, weight, family, ...options) =>
      render.measure(
        text,
        size,
        weight,
        family ?? resolveTheme(spec.theme).fonts.family,
        ...options,
      ),
  });
}

/** A workspace holding a saved US states choropleth of `STATES_CSV` as chart-1. */
export async function savedStatesMap() {
  const space = await workspace();
  await saveChart(space.context, 'chart-1', await attachedChoropleth(STATES_CSV), {
    expectedRevision: null,
  });
  return space;
}
