/**
 * Maps through the MCP tools and the server's stores (RFC 08): a choropleth made,
 * changed, drawn and checked without the server ever holding or writing bundled boundaries. Every
 * test goes through the in-process SDK client, the HTTP chart routes or the stores, over a real
 * workspace folder and the real boundary sets.
 *
 * A failed load is a server built with a loader that rejects as `loadGeography` does when its
 * atlas chunk fails (the network is outside the app); each server holds its own loaded sets, so
 * these tests run in any order.
 */
import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { StaticFont } from '@opendata-ai/openchart-vanilla/static-png';
import { CHART_TYPE_METADATA } from '@openstudio/core/chart-types/metadata';
import { GeographyLoadError } from '@openstudio/core/errors';
import { DEFAULT_IMAGE_OPTIONS, imageSpec } from '@openstudio/core/export-options';
import { attachGeography } from '@openstudio/core/geography/attach';
import {
  BUNDLED_GEOGRAPHY_IDS,
  BUNDLED_GEOGRAPHY_NAMES,
  type BundledGeographyId,
  type LoadedGeography,
  UNATTACHED_TOPOLOGY,
} from '@openstudio/core/geography/types';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { parseProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { formatReport } from '@openstudio/core/render-report/format';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import { FONT_FILES } from '@openstudio/fonts';
import { loadGeography } from '@openstudio/geography/load';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { createFileStore, type FileStore } from '../../src/file-store/file-store';
import { saveChart } from '../../src/mcp/chart-target';
import { createRenderDeps, measuredReport, pngResult } from '../../src/mcp/render';
import { chartLinkLine } from '../../src/mcp/results';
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
const FULL_CSV = 'State,Rate\nTexas,12.5\nCalifornia,9.1\nOhio,7.3';
const COUNTIES_CSV = 'FIPS,Population\n01001,58000\n01003,230000\n48201,4700000';
const LOAD_FAILURE =
  'The US states boundaries could not be loaded on the server. Retry the call; the chart was not changed.';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

/**
 * A workspace folder with its file store and an MCP client over it, removed after the test. The
 * server loads boundaries with `load`, the real loader unless given.
 */
async function workspace(load?: (id: BundledGeographyId) => Promise<LoadedGeography>) {
  const folder = await mkdtemp(join(tmpdir(), 'openstudio-mcp-map-'));
  const store = (await createFileStore(folder, { now: () => 100 })) as FileStore;
  const fixture = await mcpClient({ era: 'modern', store, render, loadGeography: load });
  cleanups.push(async () => {
    await fixture.client.close();
    await store.close();
    await rm(folder, { recursive: true, force: true });
  });
  return { ...fixture, folder, store };
}

const chartPath = (folder: string, id: string) => join(folder, 'charts', `${id}.studio.json`);
const stored = (folder: string, id: string) => readFile(chartPath(folder, id), 'utf8');

/** The text of a tool result's blocks of one kind. */
function textOf(result: { content: unknown }): string {
  const blocks = result.content as { type: string; text?: string }[];
  return blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n');
}

/** Rejects as `loadGeography` does when a set's atlas chunk cannot be fetched. */
const unreachable = (id: BundledGeographyId): Promise<LoadedGeography> =>
  Promise.reject(
    new GeographyLoadError(BUNDLED_GEOGRAPHY_NAMES[id], {
      cause: new TypeError('Failed to fetch'),
    }),
  );

/** A loader whose first call fails in transit and whose later calls load the real set. */
function failingOnce() {
  let calls = 0;
  return (id: BundledGeographyId) => (++calls === 1 ? unreachable(id) : loadGeography(id));
}

/** A choropleth built the way the editor builds one: choose over a table with the set loaded. */
async function attachedChoropleth(csv: string, id: 'us-states' | 'us-counties' = 'us-states') {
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
function placeholderChoropleth(): StudioProject {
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
function regionsOf(svg: string): { name: string; fill: string; noData: boolean }[] {
  return [...svg.matchAll(/<path class="oc-map-feature"[^>]*>/g)].map(([tag]) => ({
    name: /data-feature-name="([^"]*)"/.exec(tag)?.[1] ?? '',
    fill: /\sfill="([^"]*)"/.exec(tag)?.[1] ?? '',
    noData: tag.includes('data-nodata="true"'),
  }));
}

function expectedSvg(project: StudioProject): string {
  const { width, height } = reportSizes(project)[0];
  return render.svg(imageSpec(project.spec, DEFAULT_IMAGE_OPTIONS), { width, height }, false);
}

test('a failed boundary load makes create_chart fail with the server sentence, writes nothing, and the next call recovers', async () => {
  const { client, folder, records } = await workspace(failingOnce());
  const warnings = () => records.filter(({ level }) => level === 'warn').map(({ msg }) => msg);
  const call = {
    name: 'create_chart',
    arguments: { csv: STATES_CSV, type: 'choropleth', geography: 'us-states', image: false },
  };
  const failed = await client.callTool(call);
  expect({ isError: failed.isError, text: textOf(failed) }).toEqual({
    isError: true,
    text: LOAD_FAILURE,
  });
  expect(await readdir(join(folder, 'charts'))).toEqual([]);
  expect(warnings()).toEqual(['MCP geography load failed']);

  const retried = await client.callTool(call);
  expect(retried.isError).not.toBe(true);
  expect(await readdir(join(folder, 'charts'))).toEqual(['chart-1.studio.json']);
  expect(JSON.parse(await stored(folder, 'chart-1')).geography.source).toEqual({
    kind: 'bundled',
    id: 'us-states',
  });
});

test('a failed boundary load leaves the chart a change would have turned into a map byte for byte as it was', async () => {
  const { client, folder } = await workspace(unreachable);
  const created = await client.callTool({
    name: 'create_chart',
    arguments: { csv: STATES_CSV, type: 'table', image: false },
  });
  expect(created.isError).not.toBe(true);
  const before = await stored(folder, 'chart-1');
  const failed = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [
        { name: 'document.rename', input: { title: 'Rates' } },
        { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-states' } },
      ],
    },
  });
  expect({ isError: failed.isError, text: textOf(failed) }).toEqual({
    isError: true,
    text: `Call 2 (chartType.choose): ${LOAD_FAILURE}`,
  });
  expect(await stored(folder, 'chart-1')).toBe(before);
});

test('with the set unloadable, map.setColorScale still applies while map.setGeography reports the load failure', async () => {
  const { client, context, folder } = await workspace(unreachable);
  const project = placeholderChoropleth();
  await saveChart(context, 'chart-1', project, { expectedRevision: null });
  const scale = { mode: 'stepped', method: 'quantile', classes: 4 } as const;
  const expected = applyOperation(project, { name: 'map.setColorScale', input: scale }, context);
  if (!expected.ok) throw new Error(expected.message);
  const colored = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'map.setColorScale', input: scale }],
      image: false,
    },
  });
  expect({ isError: colored.isError, text: textOf(colored) }).toEqual({
    isError: undefined,
    text: [
      expected.label,
      'Chart: chart-1',
      'Revision: 2',
      chartLinkLine('http://127.0.0.1', 'chart-1'),
      'The chart was saved, but the US states boundaries could not be loaded on the server to report on it or draw it. Call check_chart to try again.',
    ].join('\n\n'),
  });
  const afterScale = await stored(folder, 'chart-1');
  expect(JSON.parse(afterScale)).toEqual(JSON.parse(serializeProject(expected.project)));
  const failed = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'map.setGeography', input: { id: 'us-states' } }],
    },
  });
  expect({ isError: failed.isError, text: textOf(failed) }).toEqual({
    isError: true,
    text: `Call 1 (map.setGeography): ${LOAD_FAILURE}`,
  });
  expect(await stored(folder, 'chart-1')).toBe(afterScale);
});

test('create_chart makes a choropleth that saves without boundaries or keys and draws its regions', async () => {
  const { client, folder } = await workspace();
  const created = await client.callTool({
    name: 'create_chart',
    arguments: { csv: STATES_CSV, type: 'choropleth', geography: 'us-states' },
  });
  expect(created.isError).not.toBe(true);
  const picture = (created.content as { type: string; mimeType?: string; data?: string }[]).find(
    (block) => block.type === 'image',
  );
  expect(picture?.mimeType).toBe('image/png');
  expect(
    Buffer.from(picture?.data ?? '', 'base64')
      .subarray(0, 8)
      .toString('hex'),
  ).toBe('89504e470d0a1a0a');

  const saved = JSON.parse(await stored(folder, 'chart-1'));
  expect(saved.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
  expect(saved.geography).toEqual({
    source: { kind: 'bundled', id: 'us-states' },
    match: { columns: ['State'] },
  });
  expect(saved.spec.data.length).toBe(4);
  for (const row of [...saved.spec.data, ...saved.source])
    expect(Object.keys(row)).not.toContain('Region id');

  const svg = textOf(
    await client.callTool({ name: 'render_chart', arguments: { id: 'chart-1', format: 'svg' } }),
  );
  const regions = regionsOf(svg);
  const texas = regions.find(({ name }) => name === 'Texas');
  const alabama = regions.find(({ name }) => name === 'Alabama');
  expect(regions.length).toBe(51);
  expect(texas?.noData).toBe(false);
  expect(alabama?.noData).toBe(true);
  expect(texas?.fill).not.toBe(alabama?.fill);
});

test('create_chart ignores geography on a type that is not a map', async () => {
  const { client, folder } = await workspace();
  const created = await client.callTool({
    name: 'create_chart',
    arguments: { csv: STATES_CSV, type: 'table', geography: 'us-states', image: false },
  });
  expect(created.isError).not.toBe(true);
  const saved = JSON.parse(await stored(folder, 'chart-1'));
  expect(saved.geography).toBeUndefined();
});

test('change_chart turns a FIPS table into a county map after loading the set, and refuses a missing or unknown geography', async () => {
  const { client, context, folder } = await workspace();
  await client.callTool({
    name: 'create_chart',
    arguments: { csv: COUNTIES_CSV, type: 'table', image: false },
  });
  const table = parseProject(await stored(folder, 'chart-1'));
  const refusalOf = (input: Record<string, unknown>) => {
    const result = applyOperation(table, { name: 'chartType.choose', input }, context);
    if (result.ok) throw new Error('Expected a refusal');
    return `Call 1 (chartType.choose): ${result.message}`;
  };

  const before = await stored(folder, 'chart-1');
  const missing = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'chartType.choose', input: { type: 'choropleth' } }],
    },
  });
  expect({ isError: missing.isError, text: textOf(missing) }).toEqual({
    isError: true,
    text: refusalOf({ type: 'choropleth' }),
  });
  expect(textOf(missing)).toContain('Choose a geography for the map');

  const unknown = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'chartType.choose', input: { type: 'choropleth', geography: 'moon' } }],
    },
  });
  expect({ isError: unknown.isError, text: textOf(unknown) }).toEqual({
    isError: true,
    text: refusalOf({ type: 'choropleth', geography: 'moon' }),
  });
  for (const id of BUNDLED_GEOGRAPHY_IDS) expect(textOf(unknown)).toContain(id);
  expect(await stored(folder, 'chart-1')).toBe(before);

  const changed = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [
        { name: 'chartType.choose', input: { type: 'choropleth', geography: 'us-counties' } },
      ],
      image: false,
    },
  });
  expect(changed.isError).not.toBe(true);
  expect(textOf(changed)).toContain('Change chart type to Choropleth map');
  const saved = JSON.parse(await stored(folder, 'chart-1'));
  expect(saved.geography).toEqual({
    source: { kind: 'bundled', id: 'us-counties' },
    match: { columns: ['FIPS'] },
  });
  expect(saved.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
});

test('change_chart loads the set first for map.setGeography and map.assignRegion, and map.setColorScale needs none', async () => {
  const { client, context, folder } = await workspace();
  await saveChart(context, 'chart-1', await attachedChoropleth(STATES_CSV), {
    expectedRevision: null,
  });

  const assigned = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'map.assignRegion', input: { place: 'Atlantis', featureId: '12' } }],
      image: false,
    },
  });
  expect(assigned.isError).not.toBe(true);
  expect(textOf(assigned)).toContain('Match “Atlantis” to Florida');
  expect(JSON.parse(await stored(folder, 'chart-1')).geography.match).toEqual({
    columns: ['State'],
    assign: { Atlantis: '12' },
  });

  const scaled = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'map.setColorScale', input: { mode: 'continuous' } }],
      image: false,
    },
  });
  expect(scaled.isError).not.toBe(true);
  expect(textOf(scaled)).toContain('Color the map on a continuous scale');

  const moved = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'map.setGeography', input: { id: 'us-counties' } }],
      image: false,
    },
  });
  expect(moved.isError).not.toBe(true);
  expect(textOf(moved)).toContain('Change the map to US counties');
  const saved = JSON.parse(await stored(folder, 'chart-1'));
  expect(saved.geography.source).toEqual({ kind: 'bundled', id: 'us-counties' });
  expect(saved.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
});

test('render_chart and the write picture draw a saved map from an attached copy and leave the file byte for byte as it was', async () => {
  const { client, context, folder } = await workspace();
  const attached = await attachedChoropleth(FULL_CSV);
  await saveChart(context, 'chart-1', attached, { expectedRevision: null });
  const before = await stored(folder, 'chart-1');
  // The saved map as the editor opens it: OpenChart's element ids hash the spec, whose `geo` keys
  // come back in attach order, so the picture is compared with this rather than `attached`.
  const reopened = attachGeography(parseProject(before), await loadGeography('us-states'));

  const drawn = await client.callTool({
    name: 'render_chart',
    arguments: { id: 'chart-1', format: 'svg' },
  });
  expect({ content: drawn.content, isError: drawn.isError }).toEqual({
    content: [{ type: 'text', text: expectedSvg(reopened) }],
    isError: undefined,
  });
  expect(regionsOf(textOf(drawn)).length).toBe(51);
  expect(await stored(folder, 'chart-1')).toBe(before);

  const renamed = applyOperation(
    reopened,
    { name: 'document.rename', input: { title: 'Rates' } },
    context,
  );
  if (!renamed.ok) throw new Error(renamed.message);
  const changed = await client.callTool({
    name: 'change_chart',
    arguments: {
      id: 'chart-1',
      operations: [{ name: 'document.rename', input: { title: 'Rates' } }],
    },
  });
  const picture = (changed.content as { type: string }[]).at(-1);
  expect(picture).toEqual(
    await pngResult(
      render,
      imageSpec(renamed.project.spec, DEFAULT_IMAGE_OPTIONS),
      reportSizes(renamed.project)[0],
      false,
    ),
  );
  const after = JSON.parse(await stored(folder, 'chart-1'));
  expect(after.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
});

test('check_chart reports a map from the attached copy: keyed rows raise no unmatched-key warning, an unmatched place does', async () => {
  const { client, context } = await workspace();
  const full = await attachedChoropleth(FULL_CSV);
  const partial = await attachedChoropleth(STATES_CSV);
  await saveChart(context, 'full', full, { expectedRevision: null });
  await saveChart(context, 'partial', partial, { expectedRevision: null });

  const fullReport = textOf(
    await client.callTool({ name: 'check_chart', arguments: { id: 'full' } }),
  );
  expect(fullReport).toBe(
    [
      formatReport(measuredReport(full, render)),
      'Matched 3 of 3 places; 0 not matched; 0 matching more than one region.',
    ].join('\n\n'),
  );
  expect(
    fullReport
      .split('\n')
      .filter((line) => line.startsWith('Map warning: ') && line.includes('no map key')),
  ).toEqual([]);
  expect(fullReport).toContain('Map: 51 regions');

  const partialReport = textOf(
    await client.callTool({ name: 'check_chart', arguments: { id: 'partial' } }),
  );
  expect(partialReport).toBe(
    [
      formatReport(measuredReport(partial, render)),
      'Matched 3 of 4 places; 1 not matched (“Atlantis”); 0 matching more than one region. Fix them with map.assignRegion, or leave them off with map.ignorePlace.',
    ].join('\n\n'),
  );
  expect(partialReport).toContain('Map warning: 1 data row(s) have no map key.');
});

test('rows the author left off the map raise no warning, and a place still unmatched is counted alone', async () => {
  const { client, context } = await workspace();
  const csv = 'State,Rate\nTexas,12.5\nAtlantis,3\nOhio,7.3\nUnited States total,8\nLemuria,1';
  await saveChart(context, 'chart-1', await attachedChoropleth(csv), { expectedRevision: null });
  // The report measures the map at two sizes, and each size lists its warnings.
  const noKeyWarnings = (text: string) =>
    text
      .split('\n')
      .filter((line) => line.startsWith('Map warning: ') && line.includes('no map key'));

  const before = textOf(
    await client.callTool({ name: 'check_chart', arguments: { id: 'chart-1' } }),
  );
  expect(noKeyWarnings(before)).toEqual(
    Array(2).fill('Map warning: 3 data row(s) have no map key.'),
  );

  const leftOff = textOf(
    await client.callTool({
      name: 'change_chart',
      arguments: {
        id: 'chart-1',
        image: false,
        operations: [
          {
            name: 'map.ignorePlace',
            input: { places: ['United States total', 'Lemuria'], ignored: true },
          },
        ],
      },
    }),
  );
  expect(noKeyWarnings(leftOff)).toEqual(
    Array(2).fill('Map warning: 1 data row(s) have no map key.'),
  );

  const allLeftOff = textOf(
    await client.callTool({
      name: 'change_chart',
      arguments: {
        id: 'chart-1',
        image: false,
        operations: [{ name: 'map.ignorePlace', input: { places: ['Atlantis'], ignored: true } }],
      },
    }),
  );
  expect(noKeyWarnings(allLeftOff)).toEqual([]);
  const checked = textOf(
    await client.callTool({ name: 'check_chart', arguments: { id: 'chart-1' } }),
  );
  expect(noKeyWarnings(checked)).toEqual([]);
});

test('list_chart_types, the tool description and create_chart schema agree on Choropleth map and the four geography ids', async () => {
  const { client } = await workspace();
  const listed = textOf(await client.callTool({ name: 'list_chart_types', arguments: {} }));
  const line = listed.split('\n').find((candidate) => candidate.startsWith('- choropleth:'));
  expect(line).toContain('Choropleth map');
  expect(line).toContain('geography');

  const tool = (await client.listTools()).tools.find(({ name }) => name === 'create_chart');
  const properties = (tool?.inputSchema.properties ?? {}) as Record<string, { enum?: string[] }>;
  for (const id of BUNDLED_GEOGRAPHY_IDS) expect(tool?.description).toContain(id);
  expect(properties.geography?.enum).toEqual([...BUNDLED_GEOGRAPHY_IDS]);
  expect(properties.type?.enum).toContain('choropleth');
  expect(CHART_TYPE_METADATA.map(({ id }) => id)).toContain('choropleth');
  const listedIds = [...listed.matchAll(/^- ([A-Za-z]+):/gm)].map(([, id]) => id);
  for (const id of listedIds) expect(properties.type?.enum).toContain(id);
});

test('saveChart and the file store write an attached bundled map in saved form', async () => {
  const { context, folder, store } = await workspace();
  const attached = await attachedChoropleth(FULL_CSV);
  const savedForm = JSON.parse(serializeProject(attached));

  await saveChart(context, 'via-save', attached, { expectedRevision: null });
  expect(JSON.parse(await stored(folder, 'via-save'))).toEqual(savedForm);

  const attachedText = JSON.stringify({ ...savedForm, spec: attached.spec });
  expect(attachedText).toContain('"Region id":"');
  await store.put({ meta: { id: 'direct' }, body: attachedText });
  const direct = JSON.parse(await stored(folder, 'direct'));
  expect(direct).toEqual(savedForm);
  expect(direct.spec.geo.features).toEqual(UNATTACHED_TOPOLOGY);
});

test('the chart routes return the stripped text of a bundled map unchanged and write a body with geometry stripped', async () => {
  const attached = await attachedChoropleth(FULL_CSV);
  const stripped = serializeProject(attached);
  const memory = testApp();
  const putStripped = await memory.app.request('/_studio/v1/charts/chart-1', {
    method: 'PUT',
    headers: { 'If-None-Match': '*', 'Content-Type': 'application/json' },
    body: stripped,
  });
  expect(putStripped.status).toBe(200);
  const read = await memory.app.request('/_studio/v1/charts/chart-1');
  expect((await read.json()).body).toBe(stripped);

  const { app, folder } = await (async () => {
    const dir = await mkdtemp(join(tmpdir(), 'openstudio-mcp-map-routes-'));
    const store = await createFileStore(dir, { now: () => 100 });
    cleanups.push(async () => {
      await store.close();
      await rm(dir, { recursive: true, force: true });
    });
    return { app: testApp({ store }).app, folder: dir };
  })();
  const world = await loadGeography('world-countries');
  const bodies = {
    'with its own geometry': JSON.stringify({ ...JSON.parse(stripped), spec: attached.spec }),
    'with another set’s geometry': JSON.stringify({
      ...JSON.parse(stripped),
      spec: {
        ...attached.spec,
        geo: { ...JSON.parse(stripped).spec.geo, features: world.geo.features },
      },
    }),
  };
  for (const [index, body] of Object.entries(bodies).entries()) {
    const id = `chart-${index + 1}`;
    const put = await app.request(`/_studio/v1/charts/${id}`, {
      method: 'PUT',
      headers: { 'If-None-Match': '*', 'Content-Type': 'application/json' },
      body: body[1],
    });
    expect([body[0], put.status]).toEqual([body[0], 200]);
    expect([body[0], JSON.parse(await stored(folder, id))]).toEqual([
      body[0],
      JSON.parse(stripped),
    ]);
  }
});

test('the PUT route stores a map an earlier build sent at version 2 at version 3, and nothing else changes', async () => {
  const stripped = serializeProject(await attachedChoropleth(FULL_CSV));
  const earlier = stripped.replace('"version":3', '"version":2');
  expect(earlier).not.toBe(stripped);
  const { app } = testApp();
  const put = await app.request('/_studio/v1/charts/chart-1', {
    method: 'PUT',
    headers: { 'If-None-Match': '*', 'Content-Type': 'application/json' },
    body: earlier,
  });
  expect(put.status).toBe(200);
  const read = await app.request('/_studio/v1/charts/chart-1');
  expect((await read.json()).body).toBe(stripped);
});

test('deriveMeta over a saved bundled map gives its type label and title without loading boundaries', () => {
  const project = placeholderChoropleth();
  const meta = deriveMeta('chart-1', serializeProject(project), null, 100);
  expect({ typeLabel: meta.typeLabel, title: meta.title }).toEqual({
    typeLabel: 'Choropleth map',
    title: 'What does your data show?',
  });
});
