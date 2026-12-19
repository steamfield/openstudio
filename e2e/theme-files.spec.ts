/** Real SVG download in a font-free page. */
import { readFileSync } from 'node:fs';
import { encodeFontData } from '@openstudio/core/theme/files';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { expect, type Page, test } from '@playwright/test';
import { importBackupFiles } from './support/backup';
import { bytesOf, choose, downloadOf } from './support/fixtures';
import { openFirstRun } from './support/library';
import { goToStep, paper } from './support/shell';

const title = 'Herald headline';
const regular = new Uint8Array(
  readFileSync(new URL('../packages/fonts/files/IBMPlexMono-Regular.woff2', import.meta.url)),
);
const medium = new Uint8Array(
  readFileSync(new URL('../packages/fonts/files/IBMPlexMono-Medium.woff2', import.meta.url)),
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
  await openFirstRun(page);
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
