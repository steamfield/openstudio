import { expect, type Page, test } from '@playwright/test';
import { chooseSample } from './support/data';
import { bytesOf, throttle } from './support/fixtures';
import { exportAs } from './support/publish';
import { notice, openEditor, setPreviewWidth } from './support/shell';
import { decodePng, previewWidth, showAllRows } from './support/table-export';

// Boundary: a real file download, decoded by the browser's own image decoder.

const LG = 1024;
const DESKTOP_PRESETS = [320, 1280] as const;

test.beforeEach(async ({ page }, info) => {
  await throttle(page, info);
});

/** Exports the table's first page and then all rows, at the preview width `px` (the viewport's own when null). */
async function expectFirstPageAtTwiceWidth(page: Page, px: number | null): Promise<void> {
  await openEditor(page);
  await chooseSample(page, 'The details matter');
  // The width controls exist from `lg` up only.
  if (px !== null) await setPreviewWidth(page, px);
  const width = await previewWidth(page);

  const firstPage = await decodePng(page, await bytesOf(await exportAs(page, 'png')));
  await expect(notice(page).getByText('Your PNG export is ready.', { exact: true })).toBeVisible();
  expect(firstPage.width, `PNG width at ${width}px`).toBe(width * 2);
  expect(firstPage.colors, 'distinct colors').toBeGreaterThan(2);

  // Near miss for "first page": the same table with every row on one page draws taller.
  await showAllRows(page);
  const allRows = await decodePng(page, await bytesOf(await exportAs(page, 'png')));
  expect(allRows.width, 'All rows PNG width').toBe(width * 2);
  expect(firstPage.height, 'first page height against All rows').toBeLessThan(allRows.height);
}

test('a table exports its first page as a PNG twice the preview width', async ({ page }, info) => {
  // studio-webkit runs the same phone-width path in the browser whose canvas and download differ.
  test.skip(info.project.name === 'studio-phone', 'studio-webkit covers the phone width');
  const widths = page.viewportSize()!.width < LG ? [null] : DESKTOP_PRESETS;
  for (const px of widths) await expectFirstPageAtTwiceWidth(page, px);
});
