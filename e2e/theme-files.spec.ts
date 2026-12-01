/** Real SVG download in a font-free page, and backup upload into a fresh browser profile. */
import { readFileSync } from 'node:fs';
import { encodeFontData } from '@openstudio/core/theme/files';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { expect, type Page, test } from '@playwright/test';
import { downloadBackupZip, importBackupFiles } from './support/backup';
import { bytesOf, choose, downloadOf } from './support/fixtures';
import { openLibrary } from './support/library';
import { goToStep, paper } from './support/shell';

const title = 'Herald headline';
const regular = new Uint8Array(
  readFileSync(new URL('../apps/web/src/assets/fonts/IBMPlexMono-Regular.woff2', import.meta.url)),
);
const medium = new Uint8Array(
  readFileSync(new URL('../apps/web/src/assets/fonts/IBMPlexMono-Medium.woff2', import.meta.url)),
);
const theme: StudioTheme = {
  format: 'openstudio-theme',
  version: 1,
  id: 'herald',
  name: 'Herald',
  config: {
    fonts: { family: '"Herald Sans", Inter, sans-serif', weights: { semibold: 500 } },
    chrome: { title: { fontWeight: 400 } },
  },
  fonts: [
    {
      family: 'Herald Sans',
      weight: '400',
      style: 'normal',
      assetId: 'regular',
      data: encodeFontData(regular),
    },
    {
      family: 'Herald Sans',
      weight: '500',
      style: 'normal',
      assetId: 'medium',
      data: encodeFontData(medium),
    },
  ],
  footer: { attribution: true },
};

async function openHerald(page: Page) {
  await openLibrary(page);
  const project = {
    mark: 'bar',
    data: [
      { country: 'Japan', value: 10 },
      { country: 'Brazil', value: 20 },
    ],
    encoding: {
      x: { field: 'country', type: 'nominal' },
      y: { field: 'value', type: 'quantitative' },
    },
    chrome: { title },
    theme: theme.config,
  };
  await importBackupFiles(page, [
    {
      name: 'herald.theme.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(theme)),
    },
    {
      name: 'headline.studio.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(project)),
    },
  ]);
  await expect(page.getByText('Imported 1 chart and 1 theme.', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: title, exact: true }).click();
}

test('a downloaded SVG embeds Herald Sans and measures the same in a fresh page without that font', async ({
  page,
  browser,
}) => {
  await openHerald(page);
  const canvasTitle = paper(page).getByText(title, { exact: true });
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.fonts]
          .filter((face) => face.family === 'Herald Sans' && face.status === 'loaded')
          .map((face) => face.weight),
      ),
    )
    .toEqual(['400', '500']);
  const canvasWidth = await canvasTitle.evaluate(
    (element) => element.getBoundingClientRect().width,
  );
  await goToStep(page, 'Publish');
  await choose(page, 'Format', 'SVG');
  const download = await downloadOf(page, () =>
    page.getByRole('button', { name: 'Export image', exact: true }).click(),
  );
  const svg = await bytesOf(download);
  const css = await page.evaluate(
    (text) =>
      new DOMParser().parseFromString(text, 'image/svg+xml').querySelector('style')?.textContent,
    svg.toString(),
  );
  expect(css).toContain("font-family: 'Herald Sans'");
  expect(css).toContain(`data:font/woff2;base64,${encodeFontData(regular)}`);
  const context = await browser.newContext();
  try {
    const reader = await context.newPage();
    await reader.route('**/exported.svg', (route) =>
      route.fulfill({ contentType: 'image/svg+xml', body: svg }),
    );
    await reader.goto(new URL('exported.svg', page.url()).href);
    await reader.evaluate(() => document.fonts.ready.then(() => undefined));
    const width = await reader
      .getByText(title, { exact: true })
      .evaluate((element) => element.getBoundingClientRect().width);
    expect(Math.abs(width - canvasWidth)).toBeLessThanOrEqual(0.5);
  } finally {
    await context.close();
  }
});

test('a downloaded backup restores themes and the default after upload in a fresh profile', async ({
  page,
  browser,
  baseURL,
}) => {
  await openHerald(page);
  await page.getByRole('tab', { name: 'Layout', exact: true }).click();
  await page.getByRole('button', { name: 'More for Herald', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Use for new charts', exact: true }).click();
  await expect(page.getByRole('row', { name: /Herald/ })).toContainText('Default for new charts');
  await openLibrary(page);
  const backup = await downloadBackupZip(page);
  const context = await browser.newContext({ baseURL });
  try {
    const fresh = await context.newPage();
    await openLibrary(fresh);
    await importBackupFiles(fresh, [
      { name: backup.name, mimeType: 'application/zip', buffer: backup.bytes },
    ]);
    await expect(fresh.getByText('Imported 2 charts and 1 theme.', { exact: true })).toBeVisible();
    await fresh.reload();
    await fresh.getByRole('link', { name: title, exact: true }).click();
    await fresh.getByRole('tab', { name: 'Layout', exact: true }).click();
    await expect(fresh.getByRole('row', { name: /Herald/ })).toContainText(
      'Default for new charts',
    );
    await expect
      .poll(() =>
        fresh.evaluate(() =>
          [...document.fonts]
            .filter((face) => face.family === 'Herald Sans' && face.status === 'loaded')
            .map((face) => face.weight),
        ),
      )
      .toEqual(['400', '500']);
  } finally {
    await context.close();
  }
});
