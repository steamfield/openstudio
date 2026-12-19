/** A downloaded embed, served independently of the editor, retains theme assets and mode. */
import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { RENDERED_DOWNLOAD } from '../apps/web/src/test/document-menu';
import { chartBackground, drawingOf, drift, embedChart, folderOf, test } from './support/embed';
import { choose, downloadOf } from './support/fixtures';
import { createLibraryChart, openLibrary } from './support/library';
import { goToStep, paper, setPreviewWidth } from './support/shell';

const font = new URL('../packages/fonts/files/IBMPlexMono-Regular.woff2', import.meta.url);

async function startChart(page: Page) {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await openLibrary(page);
  await createLibraryChart(page, 'Embed theme', 'category,value\nA,10\nB,20');
  await page.getByRole('tab', { name: 'Layout', exact: true }).click();
}

async function downloadEmbed(page: Page) {
  await goToStep(page, 'Publish');
  await page.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  return folderOf(
    await downloadOf(page, () =>
      page.getByRole('button', { name: 'Download embed', exact: true }).click(),
    ),
  );
}

async function fallbackBackground(page: Page, bytes: Buffer) {
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The page gave no 2D canvas context to decode the PNG.');
    context.drawImage(image, 0, 0);
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
    return `rgb(${r}, ${g}, ${b})`;
  }, bytes.toString('base64'));
}

function fallback(files: Map<string, Buffer>, slug: string) {
  const png = files.get(`/${slug}/fallback.png`);
  if (!png) throw new Error('Downloaded folder has no fallback.png.');
  return png;
}

test('Dark embed serves its uploaded font and retains the editor drawing', async ({
  page,
  context,
  serve,
}) => {
  // Boundary: the downloaded folder is served to a separate reader page.
  await startChart(page);
  await page.getByRole('link', { name: 'Edit themes', exact: true }).click();
  await page.getByRole('button', { name: 'Duplicate to edit', exact: true }).click();
  await page.getByText('I may embed this font in published charts', { exact: true }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Choose files', exact: true }).click(),
  ]);
  await chooser.setFiles({
    name: 'HeraldMono-Regular.woff2',
    mimeType: 'font/woff2',
    buffer: await readFile(font),
  });
  await expect(page.getByRole('textbox', { name: 'Family for font 1', exact: true })).toHaveValue(
    'Herald Mono',
  );
  await choose(page, 'Font', 'Herald Mono');
  await page.getByRole('button', { name: 'Save theme', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save theme', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Back to the chart', exact: true }).click();
  await page.getByRole('row', { name: /Copy of Clarity/ }).click();
  await setPreviewWidth(page, 768);
  const editor = paper(page)
    .locator('svg')
    .filter({ has: page.getByRole('img', { name: /chart showing/ }) });
  await expect(editor).toBeVisible();
  const lightBackground = await chartBackground(editor);
  await choose(page, 'Dark mode', 'Dark');
  await expect.poll(() => chartBackground(editor), RENDERED_DOWNLOAD).not.toBe(lightBackground);
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          [...document.fonts]
            .filter((face) => face.family === 'Herald Mono')
            .map((face) => face.status),
        ),
      RENDERED_DOWNLOAD,
    )
    .toEqual(['loaded']);
  const alt = await editor
    .getByRole('img', { name: /chart showing/ })
    .getAttribute('aria-label');
  if (!alt) throw new Error('Editor chart has no accessible name.');
  const background = await chartBackground(editor);
  const drawing = await drawingOf(editor);
  const folder = await downloadEmbed(page);
  expect(await fallbackBackground(page, fallback(folder.files, folder.slug))).toBe(background);
  expect(
    [...folder.files.keys()].filter((path) => path.startsWith(`/${folder.slug}/fonts/`)).sort(),
  ).toEqual([
    `/${folder.slug}/fonts/font-1.woff2`,
    `/${folder.slug}/fonts/font-2.woff2`,
    `/${folder.slug}/fonts/font-3.woff2`,
    `/${folder.slug}/fonts/fonts.css`,
  ]);
  expect(folder.files.get(`/${folder.slug}/fonts/fonts.css`)?.toString()).toBe(
    [
      '@font-face { font-family: "Inter"; font-weight: 100 900; font-style: normal; src: url("font-1.woff2") format("woff2"); font-display: swap; }',
      '@font-face { font-family: "Schibsted Grotesk Variable"; font-weight: 400 900; font-style: normal; src: url("font-2.woff2") format("woff2"); font-display: swap; }',
      '@font-face { font-family: "Herald Mono"; font-weight: 400; font-style: normal; src: url("font-3.woff2") format("woff2"); font-display: swap; }',
    ].join('\n'),
  );
  expect(folder.files.get(`/${folder.slug}/fonts/font-2.woff2`)).toEqual(
    await readFile(new URL('../packages/fonts/files/SchibstedGrotesk-Variable.woff2', import.meta.url)),
  );
  expect(folder.files.get(`/${folder.slug}/fonts/font-3.woff2`)).toEqual(await readFile(font));
  const origin = await serve(folder.files);
  const reader = await context.newPage();
  await reader.setViewportSize({ width: 768, height: 900 });
  await reader.goto(`${origin}/${folder.slug}/index.html`);
  const chart = embedChart(reader, alt);
  await expect(chart).toBeVisible();
  await expect
    .poll(
      () =>
        reader.evaluate(() =>
          [...document.fonts]
            .filter((face) => face.family === 'Herald Mono')
            .map((face) => face.status),
        ),
      RENDERED_DOWNLOAD,
    )
    .toEqual(['loaded']);
  // The face can be loaded one frame before the chart remeasures its axes.
  await expect
    .poll(async () => drift(drawing.texts, (await drawingOf(chart)).texts), RENDERED_DOWNLOAD)
    .toEqual([]);
  const embedded = await drawingOf(chart);
  expect([...new Set(embedded.texts.map(({ face }) => face))]).toEqual([
    'Herald Mono',
    'Schibsted Grotesk Variable',
  ]);
  expect(embedded.texts).toHaveLength(drawing.texts.length);
  expect(embedded.marks).toEqual(drawing.marks);
  expect(await chartBackground(chart)).toBe(background);
});

test('Reader’s device embed follows changes between dark and light', async ({
  page,
  context,
  serve,
}) => {
  // Boundary: the downloaded folder runs on a separate reader page with its own device preference.
  await startChart(page);
  await setPreviewWidth(page, 768);
  const editor = paper(page)
    .locator('svg')
    .filter({ has: page.getByRole('img', { name: /chart showing/ }) });
  await expect(editor).toBeVisible();
  const alt = await editor
    .getByRole('img', { name: /chart showing/ })
    .getAttribute('aria-label');
  if (!alt) throw new Error('Editor chart has no accessible name.');
  const lightBackground = await chartBackground(editor);
  const drawing = await drawingOf(editor);
  await choose(page, 'Dark mode', 'Reader’s device');
  const folder = await downloadEmbed(page);
  expect(await fallbackBackground(page, fallback(folder.files, folder.slug))).toBe(lightBackground);
  const origin = await serve(folder.files);
  const reader = await context.newPage();
  await reader.setViewportSize({ width: 768, height: 900 });
  await reader.emulateMedia({ colorScheme: 'light' });
  await reader.goto(`${origin}/${folder.slug}/index.html`);
  const chart = embedChart(reader, alt);
  await expect(chart).toBeVisible();
  expect((await drawingOf(chart)).marks).toEqual(drawing.marks);
  expect(await chartBackground(chart)).toBe(lightBackground);
  await reader.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => chartBackground(chart), RENDERED_DOWNLOAD).not.toBe(lightBackground);
  await reader.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => chartBackground(chart), RENDERED_DOWNLOAD).toBe(lightBackground);
});
