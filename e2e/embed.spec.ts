import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import type { EmbedManifest } from '@openstudio/core/embed-folder';
import { bigTechRevenue } from '@openstudio/core/samples/data/big-tech-revenue';
import { expect } from '@playwright/test';
import {
  downloadedEmbed,
  drawingOf,
  drift,
  embedChart,
  hostPage,
  test,
  underPath,
} from './support/embed';
import { downloadOf, textOf } from './support/fixtures';
import { downloadedMapEmbed } from './support/map-embed';
import { paper } from './support/shell';

for (const host of [
  { name: 'root', prefix: '', directoryIndex: true },
  { name: 'subpath', prefix: '/news/charts', directoryIndex: true },
  { name: 'object storage', prefix: '/bucket/charts', directoryIndex: false },
]) {
  test(`Built runtime on ${host.name} loads its assets across sites and draws the editor text`, async ({
    page,
    serve,
    request,
  }, info) => {
    // Boundary: a real download hosted separately from both the editor and the article.
    const folder = await downloadedEmbed(page, info.outputPath('folder'));
    const assetOrigin = await serve(underPath(folder.files, host.prefix), host.directoryIndex);
    const base = `${assetOrigin}${host.prefix}/${folder.slug}/`;
    expect((await request.get(base, { maxRedirects: 0 })).status()).toBe(
      host.directoryIndex ? 200 : 404,
    );
    const articleOrigin = (
      await serve(hostPage(folder.snippet, `${assetOrigin}${host.prefix}`))
    ).replace('127.0.0.1', 'localhost');
    expect(new URL(articleOrigin).hostname).not.toBe(new URL(assetOrigin).hostname);
    expect((await request.get(`${base}%65mbed.js`)).status()).toBe(200);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('response', (response) => {
      if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
    });
    await page.goto(articleOrigin);
    const iframe = page.getByTitle(folder.title, { exact: true }).and(page.locator('iframe'));
    await expect(iframe).toHaveAttribute('src', `${base}index.html`);
    const frame = iframe.contentFrame();
    const chart = embedChart(frame, folder.alt);
    await expect(chart).toBeVisible();
    await expect(chart.locator('text')).toHaveText(folder.text);
    await expect(frame.locator('img')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('Object-storage embed fits its iframe and changes height when redrawn at 390px', async ({
  page,
  serve,
}, info) => {
  // Boundary: cross-site postMessage sizing and a real iframe viewport resize.
  const folder = await downloadedEmbed(page, info.outputPath('folder'));
  const prefix = '/bucket/charts';
  const assetOrigin = await serve(underPath(folder.files, prefix), false);
  const articleOrigin = (await serve(hostPage(folder.snippet, `${assetOrigin}${prefix}`))).replace(
    '127.0.0.1',
    'localhost',
  );
  expect(new URL(articleOrigin).hostname).not.toBe(new URL(assetOrigin).hostname);
  await page.goto(articleOrigin);
  const iframe = page.getByTitle(folder.title, { exact: true }).and(page.locator('iframe'));
  const frame = iframe.contentFrame();
  const chart = embedChart(frame, folder.alt);
  await expect(chart).toBeVisible();
  await expect
    .poll(async () => (await chart.getAttribute('viewBox'))?.split(' ').slice(0, 3))
    .toEqual(['0', '0', '768']);
  async function expectFittedHeight() {
    await expect
      .poll(async () => {
        const content = await frame
          .locator('body')
          .evaluate((body) => body.getBoundingClientRect().height);
        const box = await iframe.boundingBox();
        return box ? Math.abs(box.height - Math.ceil(content)) : Infinity;
      })
      .toBeLessThanOrEqual(1);
  }
  await expectFittedHeight();
  const wideHeight = (await iframe.boundingBox())?.height;
  expect(wideHeight).toBeGreaterThan(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await chart.getAttribute('viewBox'))?.split(' ')[2]).toBe('390');
  await expect.poll(async () => (await iframe.boundingBox())?.width).toBe(390);
  await expectFittedHeight();
  await expect.poll(async () => (await iframe.boundingBox())?.height).not.toBe(wideHeight);
  expect(await frame.locator('body').evaluate((body) => body.scrollWidth)).toBe(390);
});

test('Get the data downloads every shipped CSV row from a cross-site object-storage iframe', async ({
  page,
  serve,
}, info) => {
  // Boundary: Publish opt-in, a hosted cross-site iframe and a real reader download.
  const folder = await downloadedEmbed(page, info.outputPath('folder'), true);
  const csv = [
    'year,revenue,company',
    ...bigTechRevenue.data.map(({ year, revenue, company }) => `${year},${revenue},${company}`),
  ].join('\n');
  expect(folder.files.get(`/${folder.slug}/data.csv`)?.toString('utf8')).toBe(csv);
  const prefix = '/bucket/charts';
  const assetOrigin = await serve(underPath(folder.files, prefix), false);
  const articleOrigin = (await serve(hostPage(folder.snippet, `${assetOrigin}${prefix}`))).replace(
    '127.0.0.1',
    'localhost',
  );
  expect(new URL(articleOrigin).hostname).not.toBe(new URL(assetOrigin).hostname);
  await page.goto(articleOrigin);
  const frame = page
    .getByTitle(folder.title, { exact: true })
    .and(page.locator('iframe'))
    .contentFrame();
  await expect(embedChart(frame, folder.alt)).toBeVisible();
  const download = await downloadOf(page, () =>
    frame.getByRole('link', { name: 'Get the data', exact: true }).click(),
  );
  expect(await download.failure()).toBeNull();
  expect(download.suggestedFilename()).toBe('data.csv');
  expect(await textOf(download)).toBe(csv);
});

test('No-script page displays the downloaded fallback and its complete alt text', async ({
  page,
  browser,
  serve,
}, info) => {
  // Boundary: a second browser context with JavaScript disabled loads the downloaded HTML.
  const folder = await downloadedEmbed(page, info.outputPath('folder'));
  const origin = await serve(folder.files);
  const paperBox = await paper(page).boundingBox();
  if (!paperBox) throw new Error('The editor paper has no dimensions.');
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 768, height: 900 },
    deviceScaleFactor: 1,
  });
  try {
    const reader = await context.newPage();
    await reader.goto(`${origin}/${folder.slug}/index.html`);
    const image = reader.getByRole('img', { name: folder.alt, exact: true });
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute('src', 'fallback.png');
    const bitmap = await image.evaluate((element: HTMLImageElement) => ({
      complete: element.complete,
      width: element.naturalWidth,
      height: element.naturalHeight,
      cssWidth: element.width,
      cssHeight: element.height,
    }));
    expect(bitmap).toEqual({
      complete: true,
      width: 1536,
      height: Math.floor(paperBox.height * 2),
      cssWidth: 768,
      cssHeight: Math.ceil(paperBox.height),
    });
    await expect(reader.getByRole('img')).toHaveCount(1);
    await expect(reader.locator('svg')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('Built embed draws the same texts, marks and loaded font as the editor paper', async ({
  page,
  context,
  serve,
}, info) => {
  // Boundary: two independently loaded, built documents drawing one chart.
  const folder = await downloadedEmbed(page, info.outputPath('folder'));
  await page.mouse.move(0, 0);
  const origin = await serve(folder.files);
  const reader = await context.newPage();
  await reader.setViewportSize({ width: 768, height: 900 });
  await reader.goto(`${origin}/${folder.slug}/index.html`);
  const embedded = embedChart(reader, folder.alt);
  await expect(embedded).toBeVisible();
  await expect(reader.locator('img')).toHaveCount(0);
  await reader.evaluate(() => document.fonts.ready.then(() => undefined));
  const editor = embedChart(page, folder.alt);
  await expect(editor).toHaveAttribute('viewBox', (await embedded.getAttribute('viewBox')) ?? '');
  const expected = await drawingOf(editor);
  const actual = await drawingOf(embedded);
  expect(expected.texts.map(({ text }) => text)).toEqual(folder.text);
  // Both draw with the bundled Inter file: the editor registers it under the stack's first
  // name, the embed's own @font-face under its second.
  expect([...new Set(expected.texts.map(({ face }) => face))]).toEqual(['Inter Variable']);
  expect([...new Set(actual.texts.map(({ face }) => face))]).toEqual(['Inter']);
  expect(actual.texts).toHaveLength(expected.texts.length);
  expect(drift(expected.texts, actual.texts)).toEqual([]);
  expect(actual.marks).toEqual(expected.marks);
});

test('Deployment manifest serves every built file, applies OpenChart CSS and stays within gzip budgets', async ({
  page,
  request,
  serve,
}, info) => {
  // Boundary: the editor's deployed artifact, build manifest and real stylesheet cascade.
  const folder = await downloadedEmbed(page, info.outputPath('folder'));
  const manifestURL = new URL('embed/files.json', page.url());
  const response = await request.get(manifestURL.href);
  expect(response.status()).toBe(200);
  const manifest: EmbedManifest = await response.json();
  // The QA server serves the run-owned build that playwright.config.ts names.
  const served = process.env.STUDIO_TEST_DIST;
  if (!served) throw new Error('STUDIO_TEST_DIST is not set; playwright.config.ts sets it.');
  const dist = path.join(served, 'embed');
  expect(await readFile(path.join(dist, 'files.json'), 'utf8')).toBe(await response.text());
  expect(manifest).toMatchObject({
    loader: 'embed.js',
    entry: 'runtime/runtime.js',
    styles: 'runtime/openchart.css',
  });
  expect(manifest.runtime).toMatch(/^[a-f0-9]{64}$/);
  const entries = await readdir(dist, { recursive: true, withFileTypes: true });
  expect(manifest.files.map(({ path }) => path).sort()).toEqual(
    entries
      .filter((entry) => entry.isFile() && entry.name !== 'files.json')
      .map((entry) =>
        path.relative(dist, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'),
      )
      .sort(),
  );
  expect(manifest.files.map(({ path }) => path)).toEqual(
    expect.arrayContaining([manifest.loader, manifest.entry, manifest.styles]),
  );
  const hash = createHash('sha256');
  const sizes: Record<string, number> = {};
  for (const file of [...manifest.files].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  )) {
    const asset = await request.get(new URL(file.path, manifestURL).href);
    expect(asset.status(), file.path).toBe(200);
    const bytes = await asset.body();
    expect(bytes, file.path).toEqual(await readFile(path.join(dist, file.path)));
    expect({ bytes: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length }, file.path).toEqual({
      bytes: file.bytes,
      gzip: file.gzip,
    });
    sizes[file.path] = file.gzip;
    if (file.path.startsWith('runtime/')) hash.update(file.path).update('\0').update(bytes);
  }
  expect(hash.digest('hex')).toBe(manifest.runtime);
  // Measured gzip bytes on OpenChart 9.7.1: embed 770, chart 770, chart-export-gif 412,
  // chunk 101897, dist 20112, export-gif 2031, map 406, openchart-vanilla 136, CSS 10256,
  // runtime 236907, simulation-worker 6466, table 692, table-export 4237.
  // Allow 10% headroom, or 2 kB for files smaller than 10 kB: OpenStudio does not optimize size yet
  // (a performance pass comes before public launch), so this only catches an accidental large jump.
  // Hashed chunk names are normalized so a content change exercises the same budget.
  const measured: Record<string, number> = {
    'embed.js': 770,
    'runtime/chart.js': 770,
    'runtime/chart-export-gif.js': 412,
    'runtime/chunk.js': 101897,
    'runtime/dist.js': 20112,
    'runtime/export-gif.js': 2031,
    'runtime/map.js': 406,
    'runtime/openchart-vanilla.js': 136,
    'runtime/openchart.css': 10256,
    'runtime/runtime.js': 236907,
    'runtime/simulation-worker.js': 6466,
    'runtime/table.js': 692,
    'runtime/table-export.js': 4237,
  };
  const budgetNames = Object.keys(sizes).map((file) =>
    file.replace(/(?:-[A-Za-z0-9_-]{8})+(?=\.js$)/, ''),
  );
  expect(budgetNames.sort()).toEqual(Object.keys(measured).sort());
  for (const [file, size] of Object.entries(sizes)) {
    const name = file.replace(/(?:-[A-Za-z0-9_-]{8})+(?=\.js$)/, '');
    expect(measured[name], `Missing gzip budget for ${file}`).toBeDefined();
    expect(size, file).toBeLessThanOrEqual(
      measured[name] + (measured[name] < 10_000 ? 2_000 : Math.ceil(measured[name] * 0.1)),
    );
  }
  const origin = await serve(folder.files);
  await page.goto(`${origin}/${folder.slug}/index.html`);
  const chart = embedChart(page, folder.alt);
  await expect(chart).toBeVisible();
  // CSS and the inline fallback spell this equivalent token differently. Blocking the
  // stylesheet proves its declaration wins, rather than just checking the fallback.
  const tracking = () =>
    chart.evaluate((element) =>
      getComputedStyle(element).getPropertyValue('--oc-title-tracking').trim(),
    );
  expect(await tracking()).toBe('-.022em');
  const title = page.getByText(folder.title, { exact: true });
  await expect(title).toHaveCSS('letter-spacing', '-0.572px');
  await page.route('**/runtime/openchart.css', (route) => route.abort());
  await page.reload();
  await expect(chart).toBeVisible();
  expect(await tracking()).not.toBe('-.022em');
});

test('A map embed page draws its regions and its CSV download has the author columns and no Region id', async ({
  page,
  serve,
}) => {
  // Boundary: a real downloaded folder served on its own origin, and a real reader download.
  const { files, slug } = await downloadedMapEmbed(page);
  const author = 'State,Rate\nTexas,4.2\nOhio,3.1\nCalifornia,5.4\nWashington,4.6';
  expect(files.get(`/${slug}/data.csv`)?.toString('utf8')).toBe(author);
  const origin = await serve(files);
  const reader = await page.context().newPage();
  await reader.setViewportSize({ width: 768, height: 900 });
  await reader.goto(`${origin}/${slug}/index.html`);
  await expect(reader.locator('svg.oc-map')).toBeVisible();
  await expect(reader.getByRole('listitem', { name: 'Texas: 4.20', exact: true })).toBeVisible();
  await expect(reader.getByRole('listitem', { name: 'Ohio: 3.10', exact: true })).toBeVisible();
  await expect(reader.getByRole('listitem', { name: 'Alabama: no data', exact: true })).toBeVisible();
  await expect(reader.locator('img')).toHaveCount(0);
  const download = await downloadOf(reader, () =>
    reader.getByRole('link', { name: 'Get the data', exact: true }).click(),
  );
  expect(await download.failure()).toBeNull();
  expect(download.suggestedFilename()).toBe('data.csv');
  const csv = await textOf(download);
  expect(csv).toBe(author);
  expect(csv).not.toContain('Region id');
});
