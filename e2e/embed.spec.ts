import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import type { EmbedManifest } from '@openstudio/core/embed-folder';
import { bigTechRevenue } from '@openstudio/core/samples/data/big-tech-revenue';
import { expect } from '@playwright/test';
import {
  downloadedEmbed,
  embedChart,
  hostPage,
  pixelDifference,
  test,
  underPath,
} from './support/embed';
import { downloadOf, textOf } from './support/fixtures';
import { paper } from './support/shell';

// Pixels left after pixelmatch's AA detection at 768 by 541, measured per platform with
// about 5% (macOS, the rr hosts) or 10% (Linux, CI on ubuntu-24.04) added. The runtime
// residual is the open 0.65px plot-width difference (tryopendata/openstudio#32); Linux
// text rasterizing turns the same shift into more pixels. The fallback adds the
// difference between a downscaled 2x PNG and live text. Lower these when #32 is fixed.
const LINUX = process.platform === 'linux';
// Measured 644 on macOS, 3,537 on Linux.
const RUNTIME_FIDELITY_PIXELS = LINUX ? 3900 : 680;
// Measured 706 on macOS, 1,982 on Linux.
const FALLBACK_FIDELITY_PIXELS = LINUX ? 2200 : 745;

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
  await page.mouse.move(0, 0);
  const expected = await paper(page).screenshot({ animations: 'disabled' });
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
    const actual = await image.screenshot({ animations: 'disabled' });
    await info.attach('editor-paper', { body: expected, contentType: 'image/png' });
    await info.attach('no-script-fallback', { body: actual, contentType: 'image/png' });
    const difference = await pixelDifference(page, expected, actual);
    await info.attach('fallback-diff', { body: difference.diff, contentType: 'image/png' });
    expect(difference.actual).toEqual(difference.expected);
    expect(difference.different).toBeLessThanOrEqual(FALLBACK_FIDELITY_PIXELS);
    await expect(reader.getByRole('img')).toHaveCount(1);
    await expect(reader.locator('svg')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('Built embed pixels match the editor paper at the same preview width', async ({
  page,
  context,
  serve,
}, info) => {
  // Boundary: screenshot fidelity between two independently loaded, built documents.
  const folder = await downloadedEmbed(page, info.outputPath('folder'));
  await page.mouse.move(0, 0);
  const origin = await serve(folder.files);
  const reader = await context.newPage();
  await reader.setViewportSize({ width: 768, height: 900 });
  await reader.goto(`${origin}/${folder.slug}/index.html`);
  await expect(embedChart(reader, folder.alt)).toBeVisible();
  await expect(reader.getByRole('img').and(reader.locator('img'))).toHaveCount(0);
  await reader.evaluate(() => document.fonts.ready.then(() => undefined));
  await paper(page).scrollIntoViewIfNeeded();
  const viewBox = await embedChart(reader, folder.alt).getAttribute('viewBox');
  if (!viewBox) throw new Error('The built embed has no viewBox.');
  await expect(embedChart(page, folder.alt)).toHaveAttribute('viewBox', viewBox);
  const expected = await paper(page).screenshot({ animations: 'disabled' });
  const actual = await reader.locator('body').screenshot({ animations: 'disabled' });
  await info.attach('editor-paper', { body: expected, contentType: 'image/png' });
  await info.attach('built-embed', { body: actual, contentType: 'image/png' });
  const difference = await pixelDifference(page, expected, actual);
  await info.attach('pixel-difference', {
    body: JSON.stringify({
      expected: difference.expected,
      actual: difference.actual,
      different: difference.different,
    }),
    contentType: 'application/json',
  });
  await info.attach('built-embed-diff', { body: difference.diff, contentType: 'image/png' });
  expect(difference.actual).toEqual(difference.expected);
  expect(difference.different).toBeLessThanOrEqual(RUNTIME_FIDELITY_PIXELS);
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
  // The QA server builds into a per-port directory so concurrent checkouts/shards cannot replace it.
  // rr runs gate tasks one at a time per host, so no other run rebuilds this folder meanwhile.
  const dist = path.resolve(import.meta.dirname, '../apps/web/dist/embed');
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
  // Measured gzip bytes: embed 770, chart 768, chart-export-gif 415, chunk 100293,
  // dist 18824, export-gif 2033, map 407, openchart-vanilla 136, CSS 10256,
  // runtime 229153, simulation-worker 6466, table 689, table-export 4238.
  // Allow 1% headroom, or 500 bytes for files smaller than 10 kB.
  // Hashed chunk names are normalized so a content change exercises the same budget.
  const measured: Record<string, number> = {
    'embed.js': 770,
    'runtime/chart.js': 768,
    'runtime/chart-export-gif.js': 415,
    'runtime/chunk.js': 100293,
    'runtime/dist.js': 18824,
    'runtime/export-gif.js': 2033,
    'runtime/map.js': 407,
    'runtime/openchart-vanilla.js': 136,
    'runtime/openchart.css': 10256,
    'runtime/runtime.js': 229153,
    'runtime/simulation-worker.js': 6466,
    'runtime/table.js': 689,
    'runtime/table-export.js': 4238,
  };
  const budgetNames = Object.keys(sizes).map((file) =>
    file.replace(/(?:-[A-Za-z0-9_-]{8})+(?=\.js$)/, ''),
  );
  expect(budgetNames.sort()).toEqual(Object.keys(measured).sort());
  for (const [file, size] of Object.entries(sizes)) {
    const name = file.replace(/(?:-[A-Za-z0-9_-]{8})+(?=\.js$)/, '');
    expect(measured[name], `Missing gzip budget for ${file}`).toBeDefined();
    expect(size, file).toBeLessThanOrEqual(
      measured[name] + (measured[name] < 10_000 ? 500 : Math.ceil(measured[name] * 0.01)),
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
