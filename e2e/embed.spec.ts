import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { EmbedManifest } from '@openstudio/core/embed-folder';
import { bigTechRevenue } from '@openstudio/core/samples/data/big-tech-revenue';
import { expect } from '@playwright/test';
import {
  folderOf,
  drawingOf,
  drift,
  embedChart,
  hostPage,
  test,
  underPath,
} from './support/embed';
import { downloadOf, textOf } from './support/fixtures';
import { goToStep } from './support/shell';

for (const host of [
  { name: 'subpath', prefix: '/news/charts', directoryIndex: true },
  { name: 'object storage', prefix: '/bucket/charts', directoryIndex: false },
]) {
  test(`Built runtime on ${host.name} loads its assets across sites and draws the editor text`, async ({
    page,
    serve,
    request,
    embedFolder: folder,
  }) => {
    // Boundary: a real download hosted separately from both the editor and the article.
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
    if (!host.directoryIndex) {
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
    }
    expect(errors).toEqual([]);
  });
}

test('Get the data downloads every shipped CSV row from a cross-site object-storage iframe', async ({
  page,
  serve,
  embedFolder: folder,
}) => {
  // Boundary: Publish opt-in, a hosted cross-site iframe and a real reader download.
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
  browser,
  serve,
  embedFolder: folder,
}) => {
  // Boundary: a second browser context with JavaScript disabled loads the downloaded HTML.
  const origin = await serve(folder.files);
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
      height: Math.floor(folder.paperHeight * 2),
      cssWidth: 768,
      // The responsive image uses the intrinsic aspect ratio of the 2x bitmap.
      cssHeight: Math.round(Math.floor(folder.paperHeight * 2) / 2),
    });
    await expect(reader.getByRole('img')).toHaveCount(1);
    await expect(reader.locator('svg')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('Built embed draws the same texts, marks and loaded font as the editor paper', async ({
  context,
  serve,
  embedFolder: folder,
}) => {
  // Boundary: two independently loaded, built documents drawing one chart.
  const origin = await serve(folder.files);
  const reader = await context.newPage();
  await reader.setViewportSize({ width: 768, height: 900 });
  await reader.goto(`${origin}/${folder.slug}/index.html`);
  const embedded = embedChart(reader, folder.alt);
  await expect(embedded).toBeVisible();
  await expect(reader.locator('img')).toHaveCount(0);
  await reader.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect(embedded).toHaveAttribute('viewBox', folder.viewBox);
  const expected = folder.drawing;
  const actual = await drawingOf(embedded);
  expect(expected.texts.map(({ text }) => text)).toEqual(folder.text);
  // Both draw with the bundled Inter file: the editor registers it under the stack's first
  // name, the embed's own @font-face under its second.
  expect([...new Set(expected.texts.map(({ face }) => face))]).toEqual([
    'Inter Variable',
    'Schibsted Grotesk Variable',
  ]);
  expect([...new Set(actual.texts.map(({ face }) => face))]).toEqual([
    'Inter',
    'Schibsted Grotesk Variable',
  ]);
  expect(actual.texts).toHaveLength(expected.texts.length);
  expect(drift(expected.texts, actual.texts)).toEqual([]);
  expect(actual.marks).toEqual(expected.marks);
});

// Boundary: the deployed artifact served over HTTP. The manifest's contents, hashes and gzip
// budgets are checked against the build in packages/embed/test/embed-build.test.ts.
test('Deployment serves every file its manifest lists, byte for byte as built', async ({
  request,
  embedFolder: folder,
}) => {
  const manifestURL = new URL(folder.manifestURL);
  const response = await request.get(manifestURL.href);
  expect(response.status()).toBe(200);
  const manifest: EmbedManifest = await response.json();
  // The QA server serves the run-owned build that playwright.config.ts names.
  const built = process.env.STUDIO_TEST_DIST;
  if (!built) throw new Error('STUDIO_TEST_DIST is not set; playwright.config.ts sets it.');
  const dist = path.join(built, 'embed');
  expect(await readFile(path.join(dist, 'files.json'), 'utf8')).toBe(await response.text());
  const served = await Promise.all(
    manifest.files.map(async ({ path: file }) => {
      const asset = await request.get(new URL(file, manifestURL).href);
      return { file, status: asset.status(), body: await asset.body() };
    }),
  );
  expect(served.map(({ file, status }) => ({ file, status }))).toEqual(
    manifest.files.map(({ path: file }) => ({ file, status: 200 })),
  );
  for (const { file, body } of served) {
    expect(body.equals(await readFile(path.join(dist, file))), file).toBe(true);
  }
});

// Boundary: the real stylesheet cascade in a browser.
test('The embed respects title tracking supplied by the publisher stylesheet', async ({
  page,
  serve,
  embedFolder: folder,
}) => {
  const origin = await serve(folder.files);
  await page.goto(`${origin}/${folder.slug}/index.html`);
  const chart = embedChart(page, folder.alt);
  await expect(chart).toBeVisible();
  // In v10 public variables are host inputs. Check the actual text with and
  // without a publisher preference in the served stylesheet.
  const title = page.getByText(folder.title, { exact: true });
  await expect(title).toHaveCSS('letter-spacing', '-0.572px');
  await page.route('**/runtime/openchart.css', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: (await response.text()) + '\n:root { --oc-title-tracking: 0.05em; }',
    });
  });
  await page.reload();
  await expect(chart).toBeVisible();
  await expect(title).toHaveCSS('letter-spacing', '1.3px');
});

// Boundary: save in the library, reload the editor and serve the real downloaded ZIP independently.
test('retimed Zoom survives reload and matches the downloaded sequence at eight seconds', async ({
  page,
  serve,
}) => {
  const project = execFileSync(
    'bun',
    [
      '-e',
      `
      import { monthlyRates, springSequence } from '@openstudio/core/test/generate/sequence';
      import { saveChart } from './apps/api/src/mcp/chart-target';
      import { mcpClient } from './apps/api/tests/helpers/mcp-client';

      const { client, context, store } = await mcpClient({ era: 'modern' });
      try {
        const base = monthlyRates();
        const id = 'rates';
        const chart = { ...base, spec: { ...base.spec, animation: true } };
        const { revision } = await saveChart(context, id, chart, { expectedRevision: null });
        const sequence = { ...springSequence(), start: 'manual' };
        const operations = [{ name: 'sequence.set', input: { sequence } }];
        for (const name of ['check_chart', 'change_chart']) {
          const result = await client.callTool({ name, arguments: { id, revision, operations } });
          if (result.isError) throw new Error(JSON.stringify(result.content));
        }
        process.stdout.write((await store.get(id)).body);
      } finally {
        await client.close();
      }
      `,
    ],
    { encoding: 'utf8' },
  );
  expect(JSON.parse(project).version).toBe(4);
  await page.goto('./#/');
  await page.getByRole('link', { name: 'New chart', exact: true }).click();
  await page.getByRole('textbox', { name: 'Your data', exact: true }).fill(project);
  await page.getByRole('button', { name: 'Create chart', exact: true }).click();
  await goToStep(page, 'Visualize');
  const open = page.getByRole('button', { name: 'Steps', exact: true });
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Sequence steps' });
  await dialog.getByRole('button', { name: 'Zoom to spring' }).click();
  await dialog.getByLabel('Start in seconds', { exact: true }).fill('7.5');
  await page.keyboard.press('Enter');
  await expect(dialog.getByText('7.5–8.5 s', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Saved');
  await page.reload();
  await open.click();
  await expect(dialog.getByText('7.5–8.5 s', { exact: true })).toBeVisible();
  await expect(dialog.getByText('10–10.9 s', { exact: true })).toBeVisible();
  await dialog.getByRole('radiogroup', { name: 'Chart width' }).getByText('Phone').click();
  await dialog.getByRole('button', { name: 'Zoom to spring' }).click();
  await expect(dialog.getByText('April low', { exact: true })).toBeVisible();
  const seek = dialog.getByLabel('Sequence time value', { exact: true });
  await seek.fill('8');
  await page.keyboard.press('Enter');
  await expect(seek).toHaveValue('8');
  const plot = dialog.locator('svg').filter({ hasText: 'Monthly rates' });
  await expect.poll(async () => (await plot.getAttribute('viewBox'))?.split(' ')[2]).toBe('320');
  const frame = async (chart: import('@playwright/test').Locator) =>
    chart.evaluate((svg) => ({
      lines: [...svg.querySelectorAll('path')].map((path) => [
        path.getAttribute('d'),
        getComputedStyle(path).stroke,
        getComputedStyle(path).opacity,
      ]),
      labels: [...svg.querySelectorAll('text')].map((label) => [
        label.textContent,
        label.getAttribute('transform'),
        getComputedStyle(label).opacity,
      ]),
      bands: [...svg.querySelectorAll('rect')].map((band) => [
        band.getAttribute('x'),
        band.getAttribute('width'),
        getComputedStyle(band).opacity,
      ]),
    }));
  const middle = await frame(plot);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await goToStep(page, 'Publish');
  await page.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const download = await downloadOf(page, () =>
    page.getByRole('button', { name: 'Download embed', exact: true }).click(),
  );
  const { files, slug } = await folderOf(download);
  const origin = await serve(files);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(origin + '/' + slug + '/index.html');
  const slider = page.getByRole('slider', { name: 'Sequence time' });
  await expect(slider).toBeVisible();
  await slider.evaluate((el: HTMLInputElement) => {
    el.value = '8000';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const reader = page.locator('svg').filter({ hasText: 'Monthly rates' });
  await expect(page.getByRole('status')).toHaveText('Zoom to spring');
  await expect.poll(() => frame(reader)).toEqual(middle);
  await page.getByRole('button', { name: 'Replay' }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(slider).toHaveValue('10900', { timeout: 20000 });
  await expect(page.getByLabel('South: line with 12 data points', { exact: true })).toBeVisible();
  await expect(page.getByText('April low', { exact: true })).toHaveCount(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(slider).toBeHidden();
  await page.getByRole('button', { name: 'Previous step' }).click();
  await expect(page.getByRole('status')).toHaveText('Zoom to spring');
  await expect(page.getByText('April low', { exact: true })).toBeVisible();
});
