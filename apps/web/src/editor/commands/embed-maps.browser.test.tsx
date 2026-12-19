/**
 * The embed runtime on each kind of map (a choropleth, a symbol map placed by coordinates and a
 * symbol map on regions) drawn on the real US states: on the page the downloaded folder holds, at
 * every width a reader's column gives it, the map replaces the fallback image and draws as the map
 * draws by its width alone; and the data a reader downloads has the columns the author chose to
 * ship and never the internal `Region id` or row identity. It lives in the web app because only
 * apps load a bundled set.
 */
import type { DataRow } from '@opendata-ai/openchart-core';
import { exportCSV } from '@opendata-ai/openchart-vanilla';
import '@opendata-ai/openchart-vanilla/styles.css';
import { type EmbedDocument, embedDocument } from '@openstudio/core/embed-document';
import { embedFolder, embedSlug } from '@openstudio/core/embed-folder';
import { DEFAULT_IMAGE_OPTIONS, imageSpec } from '@openstudio/core/export-options';
import { applyOperations } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { shippedData } from '@openstudio/core/shipped-data';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { startEmbed } from '@openstudio/embed/runtime';
import { loadGeography } from '@openstudio/geography/load';
import { mountVisualization } from '@openstudio/mount';
import { strFromU8, unzipSync } from 'fflate';
import { expect, onTestFinished, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { captureProjectDownloadBytes, RENDERED_DOWNLOAD } from '../../test/document-menu';
import { regionMarks, symbolMarks } from '../../test/map-marks';
import { renderStudio } from '../../test/studio';

/** One kind of map: the table pasted, how it is chosen, the columns shipped and the symbols drawn. */
interface MapKind {
  name: string;
  csv: string;
  rows: DataRow[];
  type: 'choropleth' | 'symbolMap';
  columns: string[];
  symbols: number;
  /** The columns the author publishes, when not the ones the map reads. */
  published?: string[];
  /** Places the author leaves off the map. */
  leftOff?: string[];
}

const KINDS: MapKind[] = [
  {
    name: 'choropleth',
    rows: [
      { State: 'Texas', Rate: 4.2 },
      { State: 'Ohio', Rate: 3.1 },
      { State: 'California', Rate: 5.4 },
      { State: 'Washington', Rate: 4.6 },
    ],
    csv: 'State,Rate\nTexas,4.2\nOhio,3.1\nCalifornia,5.4\nWashington,4.6',
    type: 'choropleth',
    columns: ['State', 'Rate'],
    symbols: 0,
  },
  {
    name: 'symbol map by coordinates',
    rows: [
      { City: 'Austin', Lat: 30.27, Lon: -97.74, Visits: 120 },
      { City: 'Columbus', Lat: 39.96, Lon: -83, Visits: 80 },
      { City: 'Atlanta', Lat: 33.75, Lon: -84.39, Visits: 95 },
    ],
    csv: 'City,Lat,Lon,Visits\nAustin,30.27,-97.74,120\nColumbus,39.96,-83,80\nAtlanta,33.75,-84.39,95',
    type: 'symbolMap',
    columns: ['City', 'Lat', 'Lon', 'Visits'],
    symbols: 3,
  },
  {
    name: 'symbol map on regions',
    rows: [
      { State: 'Texas', Visits: 120 },
      { State: 'Ohio', Visits: 80 },
      { State: 'California', Visits: 60 },
      { State: 'Georgia', Visits: 40 },
    ],
    csv: 'State,Visits\nTexas,120\nOhio,80\nCalifornia,60\nGeorgia,40',
    type: 'symbolMap',
    columns: ['State', 'Visits'],
    symbols: 4,
  },
];

/** The widths a reader's column gives an embed, from a phone up. */
const WIDTHS = [320, 480, 640, 960];

/** The size Publish renders a map's fallback image at: the editor's 768 px preview, 500 px tall. */
const FALLBACK = { width: 768, height: 500 };

/** The project the editor holds after `kind`'s table is pasted, the map chosen and its columns shipped. */
async function projectOf(kind: MapKind): Promise<StudioProject> {
  const states = await loadGeography('us-states');
  let ids = 0;
  const calls: OperationCall[] = [
    { name: 'chartType.choose', input: { type: kind.type, geography: 'us-states' } },
    { name: 'published.setGetTheData', input: { columns: kind.columns } },
    ...(kind.published
      ? [{ name: 'published.setColumns', input: { columns: kind.published } } as const]
      : []),
    ...(kind.leftOff
      ? [{ name: 'map.ignorePlace', input: { places: kind.leftOff, ignored: true } } as const]
      : []),
  ];
  const result = applyOperations(pastedProject(dataTable(kind.rows)), calls, {
    now: () => 0,
    newId: () => `row-${++ids}`,
    geography: () => states,
  });
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

/** A fallback image of the size Publish renders, as a data address the page can load. */
function fallbackImage(): string {
  const canvas = document.createElement('canvas');
  canvas.width = FALLBACK.width;
  canvas.height = FALLBACK.height;
  return canvas.toDataURL('image/png');
}

/**
 * The downloaded folder's page for `project`, its style, fallback and inline document placed in a
 * reader's column `width` pixels wide, and removed when the test ends.
 */
async function embedPage(project: StudioProject, width: number) {
  const { spec, ...rest } = embedDocument(project, { runtime: 'test', width: FALLBACK.width });
  const chart: EmbedDocument = { ...rest, spec: { ...spec, animation: false } };
  const fallback = fallbackImage();
  const { files } = embedFolder({
    slug: 'map',
    document: chart,
    runtimeFiles: [{ path: 'style.css', bytes: new Uint8Array() }],
    loader: new Uint8Array(),
    entry: 'runtime/runtime.js',
    styles: 'runtime/style.css',
    fonts: [],
    fallback: { bytes: new Uint8Array(), ...FALLBACK },
    csv: shippedData(project).getTheData ? 'csv' : undefined,
    assetURL: (path) => (path === 'fallback.png' ? fallback : path),
  });
  const html = files.find(({ path }) => path === 'map/index.html')?.contents;
  if (typeof html !== 'string') throw new Error('The folder has no index.html.');
  const folderPage = new DOMParser().parseFromString(html, 'text/html');
  const column = document.createElement('div');
  column.style.width = `${width}px`;
  const parts = ['head > style', '#openstudio-embed', '#openstudio-chart'].map((selector) => {
    const part = folderPage.querySelector(selector);
    if (!part) throw new Error(`The folder's page has no ${selector}.`);
    return document.importNode(part, true);
  });
  const [style, host, script] = parts;
  column.append(host);
  document.head.append(style);
  document.body.append(column, script);
  onTestFinished(() => {
    for (const part of [style, column, script]) part.remove();
  });
  const image = host.querySelector('img');
  if (!image) throw new Error('The page has no fallback image.');
  await image.decode();
  return { chart, host: host as HTMLElement, image };
}

/** What a map shows: its drawn size, each region's name and paint, and each symbol's name and size. */
function observed(container: Element) {
  const svg = container.querySelector('svg');
  if (!svg) return null;
  const { width, height } = svg.getBoundingClientRect();
  return {
    size: [Math.round(width), Math.round(height)],
    regions: regionMarks(svg).map((region) => [
      region.getAttribute('aria-label'),
      getComputedStyle(region).fill.replace(/oc-pattern-\d+/, 'oc-pattern'),
    ]),
    symbols: symbolMarks(svg).map((symbol) => [
      symbol.getAttribute('aria-label'),
      symbol.getAttribute('r'),
    ]),
  };
}

/** What `chart` draws through the mount in a host `width` wide that sets no height. */
async function drawnByWidth(chart: EmbedDocument, width: number) {
  const host = document.createElement('div');
  host.style.width = `${width}px`;
  document.body.append(host);
  const mounted = mountVisualization(host, imageSpec(chart.spec, DEFAULT_IMAGE_OPTIONS), {
    darkMode: chart.darkMode,
    interaction: 'read',
    reader: false,
  });
  onTestFinished(() => {
    mounted.destroy();
    host.remove();
  });
  await mounted.whenDrawn();
  return observed(host);
}

test('Download embed packages the exact author CSV for a map without Region id', async () => {
  const project = await projectOf(KINDS[0]);
  const studio = await renderStudio({ hash: '#/publish', project });
  const downloads = captureProjectDownloadBytes();
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await studio
    .getByRole('group', { name: 'Embed', exact: true })
    .getByRole('button', { name: 'Download embed', exact: true })
    .click();
  const slug = embedSlug(project);
  await expect
    .poll(() => downloads.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual([`${slug}.zip`]);
  const files = unzipSync(await downloads[0].bytes);
  const csv = strFromU8(files[`${slug}/data.csv`]);
  expect(csv).toBe('State,Rate\nTexas,4.2\nOhio,3.1\nCalifornia,5.4\nWashington,4.6');
});

for (const kind of KINDS) {
  for (const width of WIDTHS) {
    test(`a ${kind.name} embed ${width} px wide replaces its fallback and draws by its width`, async () => {
      const errors = vi.spyOn(console, 'error');
      onTestFinished(() => errors.mockRestore());
      const { chart, host, image } = await embedPage(await projectOf(kind), width);
      const stop = await startEmbed();
      onTestFinished(stop);

      expect(errors).not.toHaveBeenCalled();
      expect(image.isConnected).toBe(false);
      const drawn = observed(host);
      expect(drawn?.regions).toHaveLength(51);
      expect(drawn?.symbols).toHaveLength(kind.symbols);
      expect(drawn?.size[0]).toBe(width);
      expect(drawn).toEqual(await drawnByWidth(chart, width));
    });
  }

  test(`the data a ${kind.name} embed offers is the shipped columns of every row and no internal column`, async () => {
    const project = await projectOf(kind);
    const { getTheData: shipped, offerableColumns } = shippedData(project);
    expect(offerableColumns).toEqual(kind.columns);
    expect(shipped?.columns).toEqual(kind.columns);
    const csv = exportCSV(shipped?.rows ?? []);
    expect(csv).toBe(kind.csv);
    expect(csv).not.toContain('Region id');
    expect(csv).not.toContain('_rowId');

    await embedPage(project, 640);
    const stop = await startEmbed();
    onTestFinished(stop);
    const link = page.getByRole('link', { name: 'Get the data' });
    await expect.element(link).toBeVisible();
    expect(
      link
        .elements()
        .map((element) => [element.getAttribute('href'), element.getAttribute('download')]),
    ).toEqual([['data.csv', 'data.csv']]);
  });
}

test('a choropleth embed offers its places with their values, without the rows left off the map', async () => {
  const project = await projectOf({
    name: 'choropleth with a total left off',
    rows: [
      { State: 'Texas', Rate: 4.2 },
      { State: 'Atlantis', Rate: 3 },
      { State: 'Ohio', Rate: 3.1 },
      { State: 'United States', Rate: 4.1 },
    ],
    csv: 'State,Rate\nTexas,4.2\nAtlantis,3\nOhio,3.1\nUnited States,4.1',
    type: 'choropleth',
    columns: ['State', 'Rate'],
    leftOff: ['United States'],
    symbols: 0,
  });
  expect(exportCSV(shippedData(project).getTheData?.rows ?? [])).toBe(
    'State,Rate\nTexas,4.2\nAtlantis,3\nOhio,3.1',
  );
  const { chart } = await embedPage(project, 640);
  expect(chart.spec.data).toEqual([
    { State: 'Texas', Rate: 4.2, 'Region id': '48' },
    { State: 'Atlantis', Rate: 3, 'Region id': null },
    { State: 'Ohio', Rate: 3.1, 'Region id': '39' },
  ]);
});

/** The names of the symbols drawn in `host`. */
function symbolNamesIn(host: Element): (string | null)[] {
  return symbolMarks(host).map((symbol) => symbol.getAttribute('aria-label'));
}

test('an embed names symbols no shipped column labels Symbol N of M, and shows no Region id', async () => {
  const project = await projectOf({
    name: 'symbol map on regions, State withheld',
    rows: [
      { State: 'Texas', Visits: 120 },
      { State: 'Ohio', Visits: 80 },
      { State: 'California', Visits: 60 },
    ],
    csv: 'State,Visits\nTexas,120\nOhio,80\nCalifornia,60',
    type: 'symbolMap',
    columns: ['Visits'],
    published: ['Visits'],
    symbols: 3,
  });
  const { chart, host } = await embedPage(project, 640);
  const stop = await startEmbed();
  onTestFinished(stop);
  expect(symbolNamesIn(host)).toEqual(['Symbol 1 of 3', 'Symbol 2 of 3', 'Symbol 3 of 3']);
  expect(JSON.stringify(chart)).not.toContain('Symbol 1 of 3');

  const [symbol] = symbolMarks(host);
  if (!symbol) throw new Error('The embed drew no symbol.');
  const tooltip = page.getByRole('tooltip');
  await expect
    .poll(async () => {
      await page.elementLocator(symbol).hover();
      return tooltip.elements().map((element) => element.textContent);
    })
    .toEqual([expect.stringContaining('Symbol 1 of 3')]);
  expect(tooltip.element().textContent).not.toContain('Region id');
});
