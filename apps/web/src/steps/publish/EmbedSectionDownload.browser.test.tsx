/** The Download embed folder: its files, withheld columns and table fallback, through the real editor and OpenChart. */

import type { GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import type { EmbedDocument } from '@openstudio/core/embed-document';
import type { EmbedManifest } from '@openstudio/core/embed-folder';
import { DEFAULT_IMAGE_OPTIONS } from '@openstudio/core/export-options';
import { newProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { mountVisualization } from '@openstudio/mount';
import { strFromU8, unzipSync } from 'fflate';
import { StrictMode } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { App } from '../../app/App';
import { embedAssetURL } from '../../editor/commands/embed-download';
import { measureImage, withImage } from '../../editor/commands/image-export';
import { goToTab, importTable, openPublishedData } from '../../test/data-step';
import { captureProjectDownloadBytes, RENDERED_DOWNLOAD } from '../../test/document-menu';
import { expectUndo, pressChoice } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import { chart, download, embed, publicChart, type Studio } from './EmbedSection.test-support';

const mapSample = referencePatterns.find(({ id }) => id === 'map')?.spec;
if (!mapSample || !('type' in mapSample) || mapSample.type !== 'map')
  throw new Error('Missing sample map.');

// This authored two-layer sample tests withholding fields from both regions and overlaid points.
const map: GeoMapSpec = {
  ...mapSample,
  animation: false,
  chrome: { title: 'Rates & growth' },
  data: mapSample.data.map((row) => ({ ...row, Confidential: 'withheld-secret-123' })),
  points: {
    data: [{ lon: -87, lat: 42, value: 5, Confidential: 'withheld-secret-456' }],
    longitude: { field: 'lon', type: 'quantitative' },
    latitude: { field: 'lat', type: 'quantitative' },
    size: { field: 'value', type: 'quantitative' },
  },
};

async function folder(studio: Studio) {
  const downloads = captureProjectDownloadBytes();
  await download(studio).click();
  await expect
    .poll(() => downloads.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['rates-growth.zip']);
  return unzipSync(await downloads[0].bytes);
}

function readDocument(files: Record<string, Uint8Array>): EmbedDocument {
  const page = new DOMParser().parseFromString(
    strFromU8(files['rates-growth/index.html']),
    'text/html',
  );
  return JSON.parse(page.getElementById('openstudio-chart')?.textContent ?? 'null');
}

for (const kind of ['chart', 'map'] as const) {
  test(`Download embed includes the complete ${kind} folder with every withheld column removed`, async () => {
    const project = newProject(kind === 'chart' ? chart : map);
    const studio = await renderStudio({ hash: '#/publish', project });
    await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
    const manifest: EmbedManifest = await (await fetch(embedAssetURL('files.json'))).json();
    expect(manifest.files.length).toBeGreaterThan(0);
    const files = await folder(studio);
    for (const path of ['embed.js', 'runtime/runtime.js', 'runtime/openchart.css'])
      expect(files[`rates-growth/${path}`]).toBeDefined();
    const ordinary = manifest.files.filter((file) => !file.sequenceOnly);
    expect(manifest.files.filter((file) => file.sequenceOnly).map((file) => file.path)).toEqual([
      expect.stringMatching(/^runtime\/controls-/),
      expect.stringMatching(/^runtime\/sequence-/),
    ]);
    for (const { path } of ordinary.filter(({ path }) => path.startsWith('runtime/'))) {
      const served = new Uint8Array(await (await fetch(embedAssetURL(path))).arrayBuffer());
      expect(files[`rates-growth/${path}`]).toEqual(served);
    }
    expect(Object.keys(files).sort()).toEqual(
      [
        'index.html',
        ...ordinary.map(({ path }) => path),
        'fonts/fonts.css',
        'fonts/font-1.woff2',
        'fonts/font-2.woff2',
        'fallback.png',
      ]
        .map((path) => `rates-growth/${path}`)
        .sort(),
    );
    for (const contents of Object.values(files))
      expect(strFromU8(contents)).not.toMatch(/Confidential|withheld-secret/);
    const expectedSpec =
      kind === 'chart'
        ? publicChart
        : {
            ...map,
            data: mapSample.data,
            points: { ...map.points, data: [{ lon: -87, lat: 42, value: 5 }] },
          };
    const doc = readDocument(files);
    expect(doc).toEqual({
      format: 'openstudio-embed',
      version: 1,
      runtime: manifest.runtime,
      title: 'Rates & growth',
      alt:
        kind === 'chart'
          ? 'Bar chart showing Rates & growth across 2 categories (2 data points)'
          : 'Rates & growth',
      spec: expectedSpec,
      darkMode: 'off',
      width: 640,
      getTheData: false,
    });
    await expect
      .element(embed(studio).getByRole('region', { name: 'Embed code' }))
      .toHaveTextContent(
        '<div data-openstudio="https://YOUR-SITE/rates-growth/" title="Rates &amp; growth"></div> <script async src="https://YOUR-SITE/rates-growth/embed.js"></script>',
      );
    await pressChoice(studio, 'Code', 'Iframe');
    const bitmap = await createImageBitmap(
      new Blob([new Uint8Array(files['rates-growth/fallback.png'])], { type: 'image/png' }),
    );
    await expect
      .element(embed(studio).getByRole('region', { name: 'Embed code' }))
      .toHaveTextContent(
        `<iframe src="https://YOUR-SITE/rates-growth/index.html" title="Rates &amp; growth" width="100%" height="${Math.ceil(bitmap.height / 2)}" style="border:0"></iframe>`,
      );
    bitmap.close();
  });
}

async function liveHeight(table: TableSpec) {
  const host = document.createElement('div');
  host.style.width = '640px';
  host.className = 'studio-chart font-chart';
  document.body.append(host);
  const mounted = mountVisualization(host, structuredClone(table), {
    darkMode: 'off',
    reader: false,
    interaction: 'read',
  });
  try {
    await mounted.whenDrawn();
    return Math.ceil(mounted.size().height);
  } finally {
    mounted.destroy();
    host.remove();
  }
}

test('A table fallback decodes at twice the reference width and reflects all pages', async () => {
  const table: TableSpec = tableSpec(
    [
      { Year: 2023, Rate: 2 },
      { Year: 2024, Rate: 3 },
      { Year: 2025, Rate: 4 },
    ],
    { chrome: { title: 'Rates & growth' }, pagination: { pageSize: 2 }, search: false },
  );
  const studio = await renderStudio({ hash: '#/publish', project: newProject(table) });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const files = await folder(studio);
  const page = new DOMParser().parseFromString(
    strFromU8(files['rates-growth/index.html']),
    'text/html',
  );
  const image = page.querySelector('img');
  const png = await createImageBitmap(
    new Blob([new Uint8Array(files['rates-growth/fallback.png'])], { type: 'image/png' }),
  );
  expect(png.width).toBe(1280);
  expect(image?.getAttribute('width')).toBe('640');
  expect(Number(image?.getAttribute('height'))).toBe(Math.ceil(png.height / 2));
  const allRows = await withImage(
    { ...table, pagination: false },
    DEFAULT_IMAGE_OPTIONS,
    640,
    new AbortController().signal,
    { darkMode: 'off' },
    async (mounted) => {
      const exported = await mounted.export({ format: 'png', scale: 2 });
      if (typeof exported === 'string') throw new Error('Expected a PNG.');
      return new Uint8Array(await exported.arrayBuffer());
    },
  );
  expect(files['rates-growth/fallback.png']).toEqual(allRows);
  expect(readDocument(files).spec).toEqual(table);
  await pressChoice(studio, 'Code', 'Iframe');
  await expect
    .element(embed(studio).getByRole('region', { name: 'Embed code' }))
    .toHaveTextContent(
      `<iframe src="https://YOUR-SITE/rates-growth/index.html" title="Rates &amp; growth" width="100%" height="${await liveHeight(table)}" style="border:0"></iframe>`,
    );
  png.close();
});

// Comparing digests keeps a mismatch from diffing tens of thousands of PNG bytes.
async function pngDigest(bytes: Uint8Array) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)));
}

// 1,000 rows exceed the preflight budget. 330 relaxed rows fit the estimate but not the measured SVG.
for (const rows of [1000, 330]) {
  test(`A ${rows}-row table embeds every row and keeps the full bar scale in its sorted excerpt`, async () => {
    const data = Array.from({ length: rows }, (_, index) => {
      const rank = rows - index;
      return { Rank: rank, Score: rank <= 5 ? rank * 10 : Math.max(rank, 51) };
    });
    const table = tableSpec(data, {
      chrome: { title: 'Rates & growth', subtitle: 'Annual scores' },
      columns: [{ key: 'Rank' }, { key: 'Score', bar: {} }],
      pagination: { pageSize: 3 },
      search: true,
      totalRow: true,
      sort: { column: 'Rank', direction: 'asc' },
      density: 'relaxed',
    });
    const studio = await renderStudio({ hash: '#/publish', project: newProject(table) });
    await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
    const files = await folder(studio);
    expect(readDocument(files).spec).toEqual(table);
    const html = new DOMParser().parseFromString(
      strFromU8(files['rates-growth/index.html']),
      'text/html',
    );
    const image = html.querySelector('img');
    const excerpt = `Excerpt showing 5 of ${rows} rows. Totals omitted.`;
    expect(image?.alt).toBe(`${excerpt} Rates & growth. Annual scores`);
    // The reference has exactly five rows and an explicit maximum from the last rank.
    // With an excerpt-only scale the fifth bar would fill its cell.
    const expected = await withImage(
      {
        ...table,
        data: [10, 20, 30, 40, 50].map((Score, index) => ({ Rank: index + 1, Score })),
        columns: [{ key: 'Rank' }, { key: 'Score', bar: { maxValue: rows } }],
        totalRow: false,
        chrome: { title: 'Rates & growth', subtitle: `${excerpt} Annual scores` },
        pagination: false,
        search: false,
      },
      DEFAULT_IMAGE_OPTIONS,
      640,
      new AbortController().signal,
      { darkMode: 'off' },
      async (mounted) => {
        const png = await mounted.export({ format: 'png', scale: 2 });
        if (typeof png === 'string') throw new Error('Expected a PNG');
        return new Uint8Array(await png.arrayBuffer());
      },
    );
    expect(await pngDigest(files['rates-growth/fallback.png'])).toEqual(await pngDigest(expected));
    await pressChoice(studio, 'Code', 'Iframe');
    await expect
      .element(embed(studio).getByRole('region', { name: 'Embed code' }))
      .toHaveTextContent(
        `<iframe src="https://YOUR-SITE/rates-growth/index.html" title="Rates &amp; growth" width="100%" height="${await liveHeight(table)}" style="border:0"></iframe>`,
      );
  });
}

test('Initial table export keeps every row when pagination is off', async () => {
  const spec: TableSpec = tableSpec([{ Name: 'Alpha' }, { Name: 'Beta' }, { Name: 'Gamma' }], {
    pagination: false,
    search: false,
    watermark: false,
  });
  const texts = await withImage(
    spec,
    DEFAULT_IMAGE_OPTIONS,
    640,
    new AbortController().signal,
    { darkMode: 'off' },
    async (mounted) => {
      const exported = await mounted.export({ format: 'svg', scale: 1 });
      const svg = new DOMParser().parseFromString(
        typeof exported === 'string' ? exported : await exported.text(),
        'image/svg+xml',
      );
      return Array.from(svg.querySelectorAll('text'), (node) => node.textContent);
    },
  );
  expect(texts).toEqual(['NAME', 'Alpha', 'Beta', 'Gamma']);
});

test('An unpublished column the chart reads refuses Download embed and Test locally with no output', async () => {
  const studio = await renderStudio({
    hash: '#/publish',
    project: { ...newProject(chart), published: { columns: ['Year'], getTheData: ['Year'] } },
  });
  await openPublishedData(studio);
  const published = studio.getByRole('group', { name: 'Published data' });
  await expect
    .element(published.getByText('Publish CSV: Year column, 2 rows.', { exact: true }))
    .toBeVisible();
  await expect
    .element(
      published.getByText('Embed unavailable. Review the warning in Embed.', { exact: true }),
    )
    .toBeVisible();
  await studio.getByRole('link', { name: /^Publish/ }).click();
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await expect
    .element(
      embed(studio).getByText(
        'Once the embed is available, Get the data will offer the Year column, 2 rows.',
        { exact: true },
      ),
    )
    .toBeVisible();
  const files = captureProjectDownloadBytes();
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const open = vi.spyOn(window, 'open');
  onTestFinished(() => {
    for (const result of open.mock.results) if (result.type === 'return') result.value?.close();
    open.mockRestore();
  });
  const message =
    'The chart reads the Rate column, which is not published. Publish it, or publish the columns the chart reads.';
  await expect.element(download(studio)).toHaveAccessibleDescription(message);
  await expect
    .element(embed(studio).getByRole('status'))
    .toHaveTextContent(
      'The chart reads the Rate column, which is not published.Publish it, or publish the columns the chart reads.',
    );
  // A refusal can't succeed on a resend, so it offers no retry.
  await expect
    .element(embed(studio).getByRole('button', { name: 'Try again', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(embed(studio).getByRole('region', { name: 'Embed code' }))
    .not.toBeInTheDocument();
  await expect
    .element(embed(studio).getByRole('button', { name: 'Copy', exact: true }))
    .not.toBeInTheDocument();
  const local = embed(studio).getByRole('button', { name: 'Test locally', exact: true });
  await local.click();
  await expect.element(local).toHaveAccessibleDescription(message);
  await download(studio).click();
  await expect.element(download(studio)).toHaveAccessibleDescription(message);
  // The refusal shows at render, so the waits above can't see a wrongly started export.
  // An image export shares the one-export-at-a-time lock, so its file lands only after
  // any export the refused presses started, and nothing before it means nothing started.
  await studio.getByRole('button', { name: 'Export image', exact: true }).click();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['rates-growth.png']);
  expect(open.mock.calls).toEqual([]);
  expect(log.mock.calls).toEqual([]);
  await embed(studio).getByRole('button', { name: 'Publish the columns the chart reads' }).click();
  await expectUndo(studio, 'Publish the columns the chart reads');
  await download(studio).click();
  await expect
    .poll(() => files.map((file) => file.name), RENDERED_DOWNLOAD)
    .toEqual(['rates-growth.png', 'rates-growth.zip']);
  const restored = unzipSync(await files[1].bytes);
  expect(readDocument(restored).spec).toEqual(publicChart);
  expect(strFromU8(restored['rates-growth/data.csv'])).toBe('Year\n2023\n2025');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(download(studio)).toHaveAccessibleDescription(message);
  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.element(embed(studio).getByRole('region', { name: 'Embed code' })).toBeVisible();
});

test('A tall unpaginated fallback drops to 1x while keeping its reference CSS width', async () => {
  const table: TableSpec = tableSpec(
    Array.from({ length: 200 }, (_, index) => ({ Name: `Row ${index}` })),
    {
      chrome: { title: 'Rates & growth' },
      columns: [{ key: 'Name' }],
      pagination: false,
      search: false,
      watermark: false,
    },
  );
  const studio = await renderStudio({ hash: '#/publish', project: newProject(table) });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const files = await folder(studio);
  const png = await createImageBitmap(
    new Blob([new Uint8Array(files['rates-growth/fallback.png'])], { type: 'image/png' }),
  );
  const doc = new DOMParser().parseFromString(
    strFromU8(files['rates-growth/index.html']),
    'text/html',
  );
  const img = doc.querySelector('img');
  expect({
    rasterWidth: png.width,
    cssWidth: Number(img?.getAttribute('width')),
    cssHeight: Number(img?.getAttribute('height')),
  }).toEqual({
    rasterWidth: 640,
    cssWidth: 640,
    cssHeight: Math.ceil(
      (
        await measureImage(table, DEFAULT_IMAGE_OPTIONS, 640, new AbortController().signal, {
          darkMode: 'off',
        })
      ).height,
    ),
  });
  expect(png.width * png.height * 4).toBeGreaterThan(16_777_216);
  expect(png.width * png.height).toBeLessThanOrEqual(16_777_216);
  png.close();
});

test('A StrictMode remount still downloads with a live chart export session', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  await studio.rerender(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await expect.element(download(studio)).toBeEnabled();
  const files = await folder(studio);
  expect(readDocument(files).spec).toEqual(publicChart);
});

test('Publish explains missing city names before download and one Undo withholds them again', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(
    studio,
    'City,Lat,Lon,Visits,Email\nAustin,30.27,-97.74,120,a@example.org\nColumbus,39.96,-83,80,b@example.org\nAtlanta,33.75,-84.39,95,c@example.org',
  );
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('grid', { name: 'Tables and maps' })
    .getByRole('row', { name: 'Symbol map', exact: true })
    .click();
  await studio.getByRole('dialog').getByRole('button', { name: 'Use US states' }).click();
  await studio.getByRole('link', { name: /^Publish/ }).click();
  const warning = studio.getByText('Readers won’t see the symbol names in the City column.', {
    exact: true,
  });
  await expect.element(warning).toBeVisible();
  await studio.getByRole('button', { name: 'Include symbol names' }).click();
  await expectUndo(studio, 'Publish the Lat, Lon, Visits and City columns');
  await expect.element(warning).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Go to Embed' }).click();
  const files = captureProjectDownloadBytes();
  await download(studio).click();
  await expect.poll(() => files.length, RENDERED_DOWNLOAD).toBe(1);
  const zip = unzipSync(await files[0].bytes);
  const page = new DOMParser().parseFromString(
    strFromU8(zip[files[0].name.replace(/\.zip$/, '/index.html')]),
    'text/html',
  );
  const doc = JSON.parse(page.getElementById('openstudio-chart')?.textContent ?? 'null');
  expect(doc.spec.points.key.field).toBe('City');
  expect(doc.spec.points.data).toEqual([
    { City: 'Austin', Lat: 30.27, Lon: -97.74, Visits: 120 },
    { City: 'Columbus', Lat: 39.96, Lon: -83, Visits: 80 },
    { City: 'Atlanta', Lat: 33.75, Lon: -84.39, Visits: 95 },
  ]);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(warning).toBeVisible();
  await download(studio).click();
  await expect.poll(() => files.length, RENDERED_DOWNLOAD).toBe(2);
  const withheld = unzipSync(await files[1].bytes);
  expect(strFromU8(withheld[files[1].name.replace(/\.zip$/, '/index.html')])).not.toMatch(
    /Austin|Columbus|Atlanta|@example.org/,
  );
});
