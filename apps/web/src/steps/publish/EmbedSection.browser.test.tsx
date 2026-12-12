/** Portable downloads and local tabs through the real editor and OpenChart. */
import type { ChartSpec, GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import type { EmbedDocument } from '@openstudio/core/embed-document';
import type { EmbedManifest } from '@openstudio/core/embed-folder';
import { DEFAULT_IMAGE_OPTIONS } from '@openstudio/core/export-options';
import { newProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { strFromU8, unzipSync } from 'fflate';
import { StrictMode } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { App } from '../../app/App';
import { embedAssetURL } from '../../editor/commands/embed-download';
import { measureImage, withImage } from '../../editor/commands/image-export';
import { captureProjectDownloadBytes, RENDERED_DOWNLOAD } from '../../test/document-menu';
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

test('Publish lists Checks, Embed and Image, with Download embed as the one primary action', async () => {
  const studio = await renderStudio({ project: newProject(chart) });
  const primary = getComputedStyle(
    await studio.getByRole('button', { name: 'Proceed', exact: true }).findElement(),
  ).backgroundColor;
  await studio
    .getByRole('navigation', { name: 'Steps' })
    .getByRole('link', { name: /^Publish/ })
    .click();
  const aside = studio.getByRole('complementary', { name: 'Publish', exact: true });
  await expect.element(download(studio)).toBeEnabled();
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
});

test('Making the embed folder disables every export action, across leaving Publish, until the zip lands', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  const image = studio.getByRole('button', { name: 'Export image', exact: true });
  const local = embed(studio).getByRole('button', { name: 'Test locally', exact: true });
  await expect.element(download(studio)).toBeEnabled();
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
  const files = captureProjectDownloadBytes();
  await download(studio).click();
  await expect
    .element(embed(studio).getByRole('button', { name: 'Making embed…', exact: true }))
    .toBeDisabled();
  await expect.element(local).toBeDisabled();
  await expect
    .element(studio.getByRole('button', { name: 'Exporting…', exact: true }))
    .toBeDisabled();
  await studio
    .getByRole('navigation', { name: 'Steps' })
    .getByRole('link', { name: 'Visualize', exact: true })
    .click();
  await studio
    .getByRole('navigation', { name: 'Steps' })
    .getByRole('link', { name: /^Publish/ })
    .click();
  await expect.element(download(studio)).toBeDisabled();
  expect(files).toEqual([]);
  release();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['rates-growth.zip']);
  await expect.element(download(studio)).toBeEnabled();
  await expect.element(local).toBeEnabled();
  await expect.element(image).toBeEnabled();
});

test('An image export disables both embed actions until the image lands', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  const image = studio.getByRole('button', { name: 'Export image', exact: true });
  const local = embed(studio).getByRole('button', { name: 'Test locally', exact: true });
  await expect.element(download(studio)).toBeEnabled();
  await expect.element(local).toBeEnabled();
  const files = captureProjectDownloadBytes();
  let finishImage = () => {};
  const readyPromise = new Promise<FontFaceSet>((resolve) => {
    finishImage = () => resolve(document.fonts);
  });
  const ready = vi.spyOn(document.fonts, 'ready', 'get').mockReturnValue(readyPromise);
  onTestFinished(() => {
    finishImage();
    ready.mockRestore();
  });
  await image.click();
  await expect.element(download(studio)).toBeDisabled();
  await expect.element(local).toBeDisabled();
  finishImage();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['rates-growth.png']);
  await expect.element(download(studio)).toBeEnabled();
  await expect.element(local).toBeEnabled();
});

for (const kind of ['chart', 'map'] as const) {
  test(`Download embed includes the complete ${kind} folder with every withheld column removed`, async () => {
    const project = newProject(kind === 'chart' ? chart : map);
    const studio = await renderStudio({ hash: '#/publish', project });
    const manifest: EmbedManifest = await (await fetch(embedAssetURL('files.json'))).json();
    expect(manifest.files.length).toBeGreaterThan(0);
    const files = await folder(studio);
    for (const path of ['embed.js', 'runtime/runtime.js', 'runtime/openchart.css'])
      expect(files[`rates-growth/${path}`]).toBeDefined();
    for (const { path } of manifest.files.filter(({ path }) => path.startsWith('runtime/'))) {
      const served = new Uint8Array(await (await fetch(embedAssetURL(path))).arrayBuffer());
      expect(files[`rates-growth/${path}`]).toEqual(served);
    }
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
        `<iframe src="https://YOUR-SITE/rates-growth/index.html" title="Rates &amp; growth" width="100%" height="${Math.ceil(bitmap.height / 2)}" style="border:0"></iframe>`,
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
    height: png.height,
  });
  expect(image?.getAttribute('width')).toBe('768');
  expect(Number(image?.getAttribute('height'))).toBe(Math.ceil(png.height / 2));
  const allRows = await withImage(
    { ...table, pagination: false },
    DEFAULT_IMAGE_OPTIONS,
    768,
    new AbortController().signal,
    { darkMode: 'off' },
    async (mounted) => {
      const exported = await mounted.export({ format: 'png', scale: 2 });
      if (typeof exported === 'string') throw new Error('Expected a PNG.');
      return createImageBitmap(exported);
    },
  );
  expect(png.height).toBeLessThan(allRows.height);
  allRows.close();
  await pressChoice(studio, 'Code', 'Iframe');
  await expect
    .element(embed(studio).getByRole('region', { name: 'Embed code' }))
    .toHaveTextContent(
      `<iframe src="https://YOUR-SITE/rates-growth/index.html" title="Rates &amp; growth" width="100%" height="${Math.ceil(png.height / 2)}" style="border:0"></iframe>`,
    );
  png.close();
});

test('A manifest 404 shows one embed failure, no partial zip, and permits retry', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  const files = captureProjectDownloadBytes();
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
    .toHaveTextContent("The embed couldn't be made.Try again.Try again");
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
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['rates-growth.zip']);
});

test('Test locally reports a blocked tab inline without a download or failure notice', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const files = captureProjectDownloadBytes();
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
  const files = captureProjectDownloadBytes();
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
    .toHaveTextContent("The embed couldn't be made.Try again.Try again");
  expect(log.mock.calls).toEqual([
    ['Embed export failed.', new Error('Could not render fallback.png.', { cause: failure })],
  ]);
  expect(files).toEqual([]);
  await expect.element(download(studio)).toBeEnabled();
});

test('Test locally draws a malicious cell as data with no injected code and revokes its blobs on leaving', async () => {
  const attack = "</script><img src=x onerror='document.documentElement.dataset.injected=1'>";
  const project = newProject({
    ...chart,
    chrome: { title: attack },
    data: [{ Year: attack, Rate: 2 }],
  });
  project.published = { columns: 'chart', getTheData: ['Year'] };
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
  await expect
    .poll(() => tab.location.protocol === 'blob:' && tab.document.readyState === 'complete')
    .toBe(true);
  expect(tab.location.protocol).toBe('blob:');
  expect(tab.opener).toBeNull();
  expect.soft(tab.document.documentElement.dataset.injected).toBeUndefined();
  expect.soft(tab.document.querySelector('img[src="x"]')).toBeNull();
  await expect.poll(() => tab.document.querySelector('#openstudio-embed svg') !== null).toBe(true);
  const inline: EmbedDocument = JSON.parse(
    tab.document.getElementById('openstudio-chart')?.textContent ?? 'null',
  );
  expect(inline.spec.data).toEqual([{ Year: attack, Rate: 2 }]);
  expect(tab.document.querySelector('#openstudio-embed > img')).toBeNull();
  const source = new DOMParser().parseFromString(
    await (await fetch(tab.location.href)).text(),
    'text/html',
  );
  const fallbackURL = source.querySelector('img')?.src;
  const fontSheet = source.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')[1];
  const css = await (await fetch(fontSheet?.href ?? '')).text();
  const fontURL = css.match(/url\("([^"]+)"\)/)?.[1];
  expect(fallbackURL?.startsWith('blob:')).toBe(true);
  expect(fontURL?.startsWith('blob:')).toBe(true);
  expect(
    source.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content'),
  ).toBe(
    `script-src ${embedAssetURL('runtime/')}; object-src 'none'; base-uri 'none'; style-src * blob: data: 'unsafe-inline'; font-src * blob: data:; img-src * blob: data:`,
  );
  const urls = [
    tab.location.href,
    ...Array.from(
      tab.document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
      (link) => link.href,
    ),
  ];
  expect(urls.every((url) => url.startsWith('blob:'))).toBe(true);
  if (!fallbackURL || !fontURL) throw new Error('Missing fallback or font URL.');
  const csvURL = tab.document.querySelector<HTMLAnchorElement>('a[download="data.csv"]')?.href;
  if (!csvURL) throw new Error('Missing first preview CSV.');
  const firstURLs = [...urls, fallbackURL, fontURL, csvURL];
  const firstStyles = await (await fetch(urls[1])).text();
  await embed(studio).getByRole('button', { name: 'Test locally', exact: true }).click();
  await expect.poll(() => tabs.length).toBe(2);
  await expect
    .poll(() => tabs[1].document.querySelector('#openstudio-embed svg') !== null)
    .toBe(true);
  for (const url of firstURLs) expect((await fetch(url)).ok).toBe(true);
  expect(await (await fetch(csvURL)).text()).toBe(`Year\n${attack}`);
  expect(await (await fetch(urls[1])).text()).toBe(firstStyles);
  const secondPage = new DOMParser().parseFromString(
    await (await fetch(tabs[1].location.href)).text(),
    'text/html',
  );
  const secondSheets = Array.from(
    secondPage.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
    (link) => link.href,
  );
  const secondCSS = await (await fetch(secondSheets[1])).text();
  const secondFont = secondCSS.match(/url\("([^"]+)"\)/)?.[1];
  const secondFallback = secondPage.querySelector('img')?.src;
  if (!secondFont || !secondFallback) throw new Error('Missing second preview assets.');
  const secondURLs = [tabs[1].location.href, ...secondSheets, secondFont, secondFallback];
  tabs[0].close();
  await expect
    .poll(async () => {
      try {
        await fetch(firstURLs[0]);
        return false;
      } catch {
        return true;
      }
    })
    .toBe(true);
  for (const url of firstURLs) await expect(fetch(url)).rejects.toThrow();
  for (const url of secondURLs) expect((await fetch(url)).ok).toBe(true);
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  for (const url of [...firstURLs, ...secondURLs]) await expect(fetch(url)).rejects.toThrow();
});

test('Initial table export keeps every row when pagination is off', async () => {
  const spec: TableSpec = {
    type: 'table',
    data: [{ Name: 'Alpha' }, { Name: 'Beta' }, { Name: 'Gamma' }],
    columns: [{ key: 'Name' }],
    pagination: false,
    search: false,
    watermark: false,
  };
  const texts = await withImage(
    spec,
    DEFAULT_IMAGE_OPTIONS,
    768,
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
    project: { ...newProject(chart), published: { columns: ['Year'] } },
  });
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
});

test('Leaving the chart cancels a pending download without a later zip or error notice', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  const original = window.fetch.bind(window);
  let release = () => {};
  let signal: AbortSignal | null | undefined;
  let finished = false;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const network = vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    if (String(input) === embedAssetURL('files.json')) {
      signal = init?.signal;
      await gate;
      try {
        return await original(input, init);
      } finally {
        finished = true;
      }
    }
    return original(input, init);
  });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    release();
    network.mockRestore();
    log.mockRestore();
  });
  const files = captureProjectDownloadBytes();
  await download(studio).click();
  await expect.poll(() => signal !== undefined).toBe(true);
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect.poll(() => signal?.aborted).toBe(true);
  release();
  await expect.poll(() => finished).toBe(true);
  expect(files).toEqual([]);
  expect(log.mock.calls).toEqual([]);
});

test('A failed iframe measurement replaces measuring text with inline help and can switch to Responsive', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  await expect
    .element(studio.getByRole('button', { name: 'Export image', exact: true }))
    .toBeEnabled();
  const error = new Error('Font measurement unavailable');
  let rejectReady = (_error: Error) => {};
  const ready = vi.spyOn(document.fonts, 'ready', 'get').mockImplementation(
    () =>
      new Promise((_, reject) => {
        rejectReady = reject;
      }),
  );
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => {
    ready.mockRestore();
    log.mockRestore();
  });
  await pressChoice(studio, 'Code', 'Iframe');
  await expect
    .element(embed(studio).getByText('Measuring iframe height…', { exact: true }))
    .toBeVisible();
  await expect
    .element(embed(studio).getByRole('button', { name: 'Copy', exact: true }))
    .not.toBeInTheDocument();
  rejectReady(error);
  await expect
    .element(
      embed(studio).getByText(
        'The iframe height could not be measured. Use Responsive, or try again.',
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(log.mock.calls).toEqual([['Could not measure iframe for rates-growth at 768px.', error]]);
  await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  await pressChoice(studio, 'Code', 'Responsive');
  await expect
    .element(embed(studio).getByRole('region', { name: 'Embed code' }))
    .toHaveTextContent(
      '<div data-openstudio="https://YOUR-SITE/rates-growth/" title="Rates &amp; growth"></div> <script async src="https://YOUR-SITE/rates-growth/embed.js"></script>',
    );
});

test('A tall unpaginated fallback drops to 1x while keeping its reference CSS width', async () => {
  const table: TableSpec = {
    type: 'table',
    chrome: { title: 'Rates & growth' },
    columns: [{ key: 'Name' }],
    data: Array.from({ length: 160 }, (_, index) => ({ Name: `Row ${index}` })),
    pagination: false,
    search: false,
    watermark: false,
  };
  const studio = await renderStudio({ hash: '#/publish', project: newProject(table) });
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
    rasterWidth: 768,
    cssWidth: 768,
    cssHeight: Math.ceil(
      (
        await measureImage(table, DEFAULT_IMAGE_OPTIONS, 768, new AbortController().signal, {
          darkMode: 'off',
        })
      ).height,
    ),
  });
  expect(png.width * png.height * 4).toBeGreaterThan(16_777_216);
  expect(png.width * png.height).toBeLessThanOrEqual(16_777_216);
  png.close();
});

for (const body of ['json', 'arrayBuffer'] as const) {
  test(`An asset ${body} failure reports its URL and produces no zip`, async () => {
    const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
    const original = window.fetch.bind(window);
    const path = embedAssetURL(body === 'json' ? 'files.json' : 'runtime/runtime.js');
    const failure = new Error('Response body disconnected');
    const network = vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
      if (String(input) !== path) return original(input, init);
      const response = await original(input, init);
      vi.spyOn(response, body).mockRejectedValue(failure);
      return response;
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    onTestFinished(() => {
      network.mockRestore();
      log.mockRestore();
    });
    const files = captureProjectDownloadBytes();
    await download(studio).click();
    await expect
      .element(studio.getByRole('alert'))
      .toHaveTextContent("The embed couldn't be made.Try again.Try again");
    expect(log.mock.calls).toEqual([
      ['Embed export failed.', new Error(`Could not fetch ${path}.`, { cause: failure })],
    ]);
    expect(files).toEqual([]);
  });
}

test('A StrictMode remount still downloads with a live chart export session', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  await studio.rerender(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  await expect.element(download(studio)).toBeEnabled();
  const files = await folder(studio);
  expect(readDocument(files).spec).toEqual(publicChart);
});

test('The local CSP refuses inline scripts while the absolute runtime draws', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  let tab: Window | null = null;
  const realOpen = window.open.bind(window);
  const open = vi.spyOn(window, 'open').mockImplementation((...args) => {
    tab = realOpen(...args);
    return tab;
  });
  onTestFinished(() => {
    tab?.close();
    open.mockRestore();
  });
  await embed(studio).getByRole('button', { name: 'Test locally', exact: true }).click();
  await expect
    .poll(
      () =>
        tab?.document.querySelector('#openstudio-embed svg') !== null &&
        tab?.location.protocol === 'blob:',
    )
    .toBe(true);
  if (!tab) throw new Error('No local tab.');
  const local: Window = tab;
  const violations: string[] = [];
  local.addEventListener('securitypolicyviolation', (event) =>
    violations.push(`${event.effectiveDirective}:${event.blockedURI}`),
  );
  const script = local.document.createElement('script');
  script.textContent = "document.documentElement.dataset.cspProbe = 'ran'";
  local.document.body.append(script);
  expect(local.document.documentElement.dataset.cspProbe).toBeUndefined();
  await expect.poll(() => violations).toEqual(['script-src-elem:inline']);
});

test('Test locally offers the chosen CSV from a blob download link', async () => {
  const project = {
    ...newProject(chart),
    published: { columns: 'chart' as const, getTheData: ['Year'] },
  };
  const studio = await renderStudio({ hash: '#/publish', project });
  let tab: Window | null = null;
  const realOpen = window.open.bind(window);
  const open = vi.spyOn(window, 'open').mockImplementation((...args) => {
    tab = realOpen(...args);
    return tab;
  });
  onTestFinished(() => {
    tab?.close();
    open.mockRestore();
  });
  await embed(studio).getByRole('button', { name: 'Test locally', exact: true }).click();
  await expect
    .poll(() => tab?.document.querySelector('a[download="data.csv"]')?.getAttribute('href'))
    .toMatch(/^blob:/);
  if (!tab) throw new Error('No local tab.');
  const local: Window = tab;
  const link = local.document.querySelector<HTMLAnchorElement>('a[download="data.csv"]');
  if (!link) throw new Error('Missing data link.');
  expect(link.textContent).toBe('Get the data');
  const response = await fetch(link.href);
  expect(response.headers.get('content-type')).toBe('text/csv');
  expect(await response.text()).toBe('Year\n2023\n2025');
});

test('Site address fills both snippets, survives reopening the app and clears to the placeholder', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  const snippets = embed(studio).getByRole('region', { name: 'Embed code' });
  const address = embed(studio).getByRole('textbox', { name: 'Site address', exact: true });
  const responsive = (site: string) =>
    `<div data-openstudio="${site}/rates-growth/" title="Rates &amp; growth"></div> <script async src="${site}/rates-growth/embed.js"></script>`;
  await expect.element(address).toHaveValue('');
  await expect.element(snippets).toHaveTextContent(responsive('https://YOUR-SITE'));
  await address.fill('https://graphics.example.org/charts');
  await expect
    .element(snippets)
    .toHaveTextContent(responsive('https://graphics.example.org/charts'));
  // Recreate all app state while keeping the browser's storage, as a reload does.
  await studio.rerender(<p>Reloading</p>);
  await expect.element(studio.getByText('Reloading', { exact: true })).toBeVisible();
  await studio.rerender(<App />);
  await expect.element(address).toHaveValue('https://graphics.example.org/charts');
  await expect
    .element(snippets)
    .toHaveTextContent(responsive('https://graphics.example.org/charts'));
  await pressChoice(studio, 'Code', 'Iframe');
  const size = await measureImage(
    publicChart,
    DEFAULT_IMAGE_OPTIONS,
    768,
    new AbortController().signal,
    { darkMode: 'off' },
  );
  const iframe = (site: string) =>
    `<iframe src="${site}/rates-growth/index.html" title="Rates &amp; growth" width="100%" height="${Math.ceil(size.height)}" style="border:0"></iframe>`;
  await expect.element(snippets).toHaveTextContent(iframe('https://graphics.example.org/charts'));
  await address.fill('');
  await expect.element(snippets).toHaveTextContent(iframe('https://YOUR-SITE'));
});

test('Iframe includes a data link row when the chart has no source line', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(chart) });
  await embed(studio).getByText('Get the data', { exact: true }).click();
  await pressChoice(studio, 'Code', 'Iframe');
  const size = await measureImage(
    publicChart,
    DEFAULT_IMAGE_OPTIONS,
    768,
    new AbortController().signal,
    { darkMode: 'off' },
  );
  await expect
    .element(embed(studio).getByRole('region', { name: 'Embed code' }))
    .toHaveTextContent(
      `<iframe src="https://YOUR-SITE/rates-growth/index.html" title="Rates &amp; growth" width="100%" height="${Math.ceil(size.height) + 26}" style="border:0"></iframe>`,
    );
});
