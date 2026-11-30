/** Portable downloads and local tabs through the real editor and OpenChart. */
import type { ChartSpec, GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import type { EmbedDocument } from '@openstudio/core/embed-document';
import type { EmbedManifest } from '@openstudio/core/embed-folder';
import { newProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { strFromU8, unzipSync } from 'fflate';
import { expect, onTestFinished, test, vi } from 'vitest';
import { embedAssetURL } from '../../editor/commands/embed-download';
import { pressChoice } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
const chart: ChartSpec = {
  mark: 'bar',
  animation: false,
  chrome: { title: 'Rates & growth' },
  data: [
    { Year: '2023', Rate: 2, Confidential: 'withheld-secret-123' },
    { Year: '2025', Rate: 4, Confidential: 'withheld-secret-456' },
  ],
  fields: { Year: { type: 'text' }, Rate: { type: 'number' }, Confidential: { type: 'text' } },
  encoding: { x: { field: 'Year', type: 'ordinal' }, y: { field: 'Rate', type: 'quantitative' } },
};
const publicChart: ChartSpec = {
  ...chart,
  data: [
    { Year: '2023', Rate: 2 },
    { Year: '2025', Rate: 4 },
  ],
  fields: { Year: { type: 'text' }, Rate: { type: 'number' } },
};
const mapSample = referencePatterns.find(({ id }) => id === 'map')?.spec;
if (!mapSample || !('type' in mapSample) || mapSample.type !== 'map')
  throw new Error('Missing sample map.');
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

function embed(studio: Studio) {
  return studio.getByRole('group', { name: 'Embed', exact: true });
}
function download(studio: Studio) {
  return embed(studio).getByRole('button', { name: 'Download embed', exact: true });
}
function captureZips() {
  const files: { name: string; bytes: Promise<Uint8Array> }[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({
      name: this.download,
      bytes: fetch(this.href).then(
        async (response) => new Uint8Array(await response.arrayBuffer()),
      ),
    });
  });
  onTestFinished(() => click.mockRestore());
  return files;
}
async function folder(studio: Studio) {
  const downloads = captureZips();
  await download(studio).click();
  await expect.poll(() => downloads.map(({ name }) => name)).toEqual(['rates-growth.zip']);
  return unzipSync(await downloads[0].bytes);
}
function readDocument(files: Record<string, Uint8Array>): EmbedDocument {
  const page = new DOMParser().parseFromString(
    strFromU8(files['rates-growth/index.html']),
    'text/html',
  );
  return JSON.parse(page.getElementById('openstudio-chart')?.textContent ?? 'null');
}

test('Publish makes Download embed primary and disables both embed actions while making the folder', async () => {
  const studio = await renderStudio({ project: newProject(chart) });
  const primary = getComputedStyle(
    await studio.getByRole('button', { name: 'Proceed', exact: true }).findElement(),
  ).backgroundColor;
  await studio
    .getByRole('navigation', { name: 'Steps' })
    .getByRole('link', { name: /^Publish/ })
    .click();
  const aside = studio.getByRole('complementary', { name: 'Publish', exact: true });
  expect(
    aside
      .getByRole('heading')
      .elements()
      .map((heading) => heading.textContent),
  ).toEqual(['Checks0 open', 'Embed', 'Image']);
  expect(getComputedStyle(await download(studio).findElement()).backgroundColor).toBe(primary);
  const image = studio.getByRole('button', { name: 'Export image', exact: true });
  await expect.element(image).toBeEnabled();
  expect(getComputedStyle(await image.findElement()).backgroundColor).not.toBe(primary);
  const local = embed(studio).getByRole('button', { name: 'Test locally', exact: true });
  const original = window.fetch.bind(window);
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const network = vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    if (String(input) === embedAssetURL('files.json')) await pending;
    return original(input, init);
  });
  onTestFinished(() => {
    release();
    network.mockRestore();
  });
  const files = captureZips();
  await download(studio).click();
  await expect
    .element(embed(studio).getByRole('button', { name: 'Making embed…', exact: true }))
    .toBeDisabled();
  await expect.element(local).toBeDisabled();
  expect(files).toEqual([]);
  release();
  await expect.poll(() => files.map(({ name }) => name)).toEqual(['rates-growth.zip']);
  await expect.element(download(studio)).toBeEnabled();
  await expect.element(local).toBeEnabled();
});

for (const kind of ['chart', 'map'] as const) {
  test(`Download embed includes the complete ${kind} folder with every withheld column removed`, async () => {
    const project = newProject(kind === 'chart' ? chart : map);
    const studio = await renderStudio({ hash: '#/publish', project });
    const manifest: EmbedManifest = await (await fetch(embedAssetURL('files.json'))).json();
    const files = await folder(studio);
    expect(Object.keys(files).sort()).toEqual(
      [
        'index.html',
        ...manifest.files.map(({ path }) => path),
        'fonts/fonts.css',
        'fonts/font-1.woff2',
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
      width: 768,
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
        `<iframe src="https://YOUR-SITE/rates-growth/index.html" title="Rates &amp; growth" width="100%" height="${bitmap.height / 2}" style="border:0"></iframe>`,
      );
    bitmap.close();
  });
}

test('A table fallback decodes at twice the reference width and reflects its first page', async () => {
  const table: TableSpec = {
    type: 'table',
    chrome: { title: 'Rates & growth' },
    data: [
      { Year: 2023, Rate: 2 },
      { Year: 2024, Rate: 3 },
      { Year: 2025, Rate: 4 },
    ],
    columns: [{ key: 'Year' }, { key: 'Rate' }],
    pagination: { pageSize: 2 },
    search: false,
  };
  const studio = await renderStudio({ hash: '#/publish', project: newProject(table) });
  const files = await folder(studio);
  const page = new DOMParser().parseFromString(
    strFromU8(files['rates-growth/index.html']),
    'text/html',
  );
  const image = page.querySelector('img');
  const png = await createImageBitmap(
    new Blob([new Uint8Array(files['rates-growth/fallback.png'])], { type: 'image/png' }),
  );
  expect({ width: png.width, height: png.height }).toEqual({
    width: 1536,
    height: Number(image?.getAttribute('height')) * 2,
  });
  expect(image?.getAttribute('width')).toBe('768');
  await pressChoice(studio, 'Code', 'Iframe');
  await expect
    .element(embed(studio).getByRole('region', { name: 'Embed code' }))
    .toHaveTextContent(
      `<iframe src="https://YOUR-SITE/rates-growth/index.html" title="Rates &amp; growth" width="100%" height="${png.height / 2}" style="border:0"></iframe>`,
    );
  png.close();
});

test('An unpublished column the chart reads refuses inline and downloads nothing', async () => {
  const studio = await renderStudio({
    hash: '#/publish',
    project: { ...newProject(chart), published: { columns: ['Year'] } },
  });
  const files = captureZips();
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  await download(studio).click();
  await expect
    .element(download(studio))
    .toHaveAccessibleDescription(
      'The chart reads the Rate column, which is not published. Publish it, or publish the columns the chart reads.',
    );
  expect(files).toEqual([]);
  expect(log.mock.calls).toEqual([]);
});

test('A manifest 404 shows one embed failure, no partial zip, and permits retry', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  const files = captureZips();
  const fetchOriginal = window.fetch.bind(window);
  const network = vi
    .spyOn(window, 'fetch')
    .mockImplementation((input, init) =>
      String(input) === embedAssetURL('files.json')
        ? Promise.resolve(new Response('', { status: 404 }))
        : fetchOriginal(input, init),
    );
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    network.mockRestore();
    log.mockRestore();
  });
  await download(studio).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('The embed could not be made. Reload the page and try again.');
  expect(log.mock.calls).toEqual([
    [
      'Embed export failed.',
      new Error(`Could not fetch ${embedAssetURL('files.json')}.`, {
        cause: new Error('HTTP 404'),
      }),
    ],
  ]);
  expect(files).toEqual([]);
  network.mockRestore();
  await download(studio).click();
  await expect.poll(() => files.map(({ name }) => name)).toEqual(['rates-growth.zip']);
});

test('Test locally reports a blocked tab inline without a download or failure notice', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const files = captureZips();
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    open.mockRestore();
    log.mockRestore();
  });
  const local = embed(studio).getByRole('button', { name: 'Test locally', exact: true });
  await local.click();
  await expect
    .element(local)
    .toHaveAccessibleDescription(
      'Your browser blocked the new tab. Allow pop-ups for this site, then try again.',
    );
  expect(files).toEqual([]);
  expect(log.mock.calls).toEqual([]);
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
});

test('A failed fallback render logs its path once and downloads no partial embed', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  await expect
    .element(studio.getByRole('button', { name: 'Export image', exact: true }))
    .toBeEnabled();
  const files = captureZips();
  const failure = new Error('Font readiness failed');
  const ready = vi
    .spyOn(document.fonts, 'ready', 'get')
    .mockImplementation(() => Promise.reject(failure));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    ready.mockRestore();
    log.mockRestore();
  });
  await download(studio).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('The embed could not be made. Reload the page and try again.');
  expect(log.mock.calls).toEqual([
    ['Embed export failed.', new Error('Could not render fallback.png.', { cause: failure })],
  ]);
  expect(files).toEqual([]);
  await expect.element(download(studio)).toBeEnabled();
});

test('Test locally draws a malicious cell as data with no injected code and revokes its blobs on leaving', async () => {
  const attack = '</script><img src=x onerror="document.documentElement.dataset.injected=1">';
  const project = newProject({ ...chart, data: [{ Year: attack, Rate: 2 }] });
  const studio = await renderStudio({ hash: '#/publish', project });
  const tabs: Window[] = [];
  const realOpen = window.open.bind(window);
  const open = vi.spyOn(window, 'open').mockImplementation((...args) => {
    const tab = realOpen(...args);
    if (tab) tabs.push(tab);
    return tab;
  });
  onTestFinished(() => {
    for (const tab of tabs) tab.close();
    open.mockRestore();
  });
  await embed(studio).getByRole('button', { name: 'Test locally', exact: true }).click();
  await expect.poll(() => tabs.length).toBe(1);
  const tab = tabs[0];
  await expect.poll(() => tab.document.querySelector('#openstudio-embed svg') !== null).toBe(true);
  expect(tab.location.protocol).toBe('blob:');
  expect(tab.opener).toBeNull();
  expect(tab.document.documentElement.dataset.injected).toBeUndefined();
  expect(tab.document.querySelector('img[src="x"]')).toBeNull();
  const inline: EmbedDocument = JSON.parse(
    tab.document.getElementById('openstudio-chart')?.textContent ?? 'null',
  );
  expect(inline.spec.data).toEqual([{ Year: attack, Rate: 2 }]);
  expect(tab.document.querySelector('#openstudio-embed > img')).toBeNull();
  const urls = [
    tab.location.href,
    ...Array.from(
      tab.document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
      (link) => link.href,
    ),
  ];
  expect(urls.every((url) => url.startsWith('blob:'))).toBe(true);
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  for (const url of urls) await expect(fetch(url)).rejects.toThrow();
});
