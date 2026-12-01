import { readdir, readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import type { EmbedManifest } from '@openstudio/core/embed-folder';
import { expect } from '@playwright/test';
import {
  downloadedEmbed,
  embedChart,
  hostPage,
  pixelDifference,
  test,
  underPath,
} from './support/embed';
import { paper } from './support/shell';

for (const host of [
  { name: 'root', prefix: '', directoryIndex: true },
  { name: 'subpath', prefix: '/news/charts', directoryIndex: true },
  { name: 'object storage', prefix: '/bucket/charts', directoryIndex: false },
]) {
  test(`Built runtime on ${host.name} draws across origins, sizes its iframe and redraws at 390px`, async ({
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
    const articleOrigin = await serve(hostPage(folder.snippet, `${assetOrigin}${host.prefix}`));
    expect(articleOrigin).not.toBe(assetOrigin);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('response', (response) => {
      if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
    });
    await page.goto(articleOrigin);
    const iframe = page.getByRole('document').locator('iframe');
    await expect(iframe).toHaveAttribute('src', `${base}index.html`);
    const frame = page.frameLocator('iframe');
    const chart = embedChart(frame, folder.alt);
    await expect(chart).toBeVisible();
    await expect(chart.locator('text')).toHaveText(folder.text);
    await expect(
      frame.getByRole('img', { name: folder.alt }).and(frame.locator('img')),
    ).toHaveCount(0);
    const wideViewBox = await chart.getAttribute('viewBox');
    expect(wideViewBox?.split(' ').slice(0, 3)).toEqual(['0', '0', '768']);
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
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => (await chart.getAttribute('viewBox'))?.split(' ')[2]).toBe('390');
    await expect.poll(async () => (await iframe.boundingBox())?.width).toBe(390);
    await expectFittedHeight();
    expect(await chart.getAttribute('viewBox')).not.toBe(wideViewBox);
    expect(await frame.locator('body').evaluate((body) => body.scrollWidth)).toBe(390);
    expect(errors).toEqual([]);
  });
}

test('No-script page displays the downloaded fallback and its complete alt text', async ({
  page,
  browser,
  serve,
}, info) => {
  // Boundary: a second browser context with JavaScript disabled loads the downloaded HTML.
  const folder = await downloadedEmbed(page, info.outputPath('folder'));
  const origin = await serve(folder.files);
  const context = await browser.newContext({ javaScriptEnabled: false });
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
      height: bitmap.height,
      cssWidth: 768,
      cssHeight: Math.ceil(bitmap.height / 2),
    });
    expect(bitmap.height).toBeGreaterThan(0);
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
    body: JSON.stringify(difference),
    contentType: 'application/json',
  });
  expect(difference.actual).toEqual(difference.expected);
  // At most 0.5% of pixels may differ beyond the YIQ anti-aliasing tolerance.
  expect(difference.ratio).toBeLessThanOrEqual(0.005);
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
  expect(await readFile('apps/web/dist/embed/files.json', 'utf8')).toBe(await response.text());
  expect(manifest).toMatchObject({
    loader: 'embed.js',
    entry: 'runtime/runtime.js',
    styles: 'runtime/openchart.css',
  });
  expect(manifest.runtime).toMatch(/^[a-f0-9]{64}$/);
  const entries = await readdir('apps/web/dist/embed', { recursive: true, withFileTypes: true });
  expect(manifest.files.map(({ path }) => path).sort()).toEqual(
    entries
      .filter((entry) => entry.isFile() && entry.name !== 'files.json')
      .map((entry) => `${entry.parentPath}/${entry.name}`.split('apps/web/dist/embed/')[1])
      .sort(),
  );
  expect(manifest.files.map(({ path }) => path)).toEqual(
    expect.arrayContaining([manifest.loader, manifest.entry, manifest.styles]),
  );
  const sizes: Record<string, number> = {};
  for (const file of manifest.files) {
    const asset = await request.get(new URL(file.path, manifestURL).href);
    expect(asset.status(), file.path).toBe(200);
    const bytes = await asset.body();
    expect(bytes, file.path).toEqual(await readFile(`apps/web/dist/embed/${file.path}`));
    expect({ bytes: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length }, file.path).toEqual({
      bytes: file.bytes,
      gzip: file.gzip,
    });
    sizes[file.path] = file.gzip;
  }
  // Measured gzip bytes: loader 770 (URL parameter forwarding), entry 229510, CSS 10324, all files 375187.
  // Ratchets round those measurements up by less than 5%; lower them after size reductions.
  expect(sizes[manifest.loader]).toBeLessThanOrEqual(800);
  expect(sizes[manifest.entry]).toBeLessThanOrEqual(239000);
  expect(sizes[manifest.styles]).toBeLessThanOrEqual(10700);
  expect(Object.values(sizes).reduce((sum, size) => sum + size, 0)).toBeLessThanOrEqual(390000);
  const origin = await serve(folder.files);
  await page.goto(`${origin}/${folder.slug}/index.html`);
  const chart = embedChart(page, folder.alt);
  await expect(chart).toBeVisible();
  // This OpenChart token is defined only by openchart.css, with no SVG attribute fallback.
  expect(
    await chart.evaluate((element) =>
      getComputedStyle(element).getPropertyValue('--oc-title-tracking').trim(),
    ),
  ).toBe('-.022em');
  await expect(page.getByText('Amazon pulls away from its peers', { exact: true })).toHaveCSS(
    'letter-spacing',
    '-0.572px',
  );
});
