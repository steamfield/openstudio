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

/** Exports the same table with and without pagination, at the preview width `px` (the viewport's own when null). */
async function expectAllRowsAtTwiceWidth(page: Page, px: number | null): Promise<void> {
  await openEditor(page);
  await chooseSample(page, 'The details matter');
  if (px !== null) await setPreviewWidth(page, px);
  const width = await previewWidth(page);

  const paged = await bytesOf(await exportAs(page, 'png'));
  const image = await decodePng(page, paged);
  await expect(notice(page).getByText('Your PNG export is ready.', { exact: true })).toBeVisible();
  expect(image.width, `PNG width at ${width}px`).toBe(width * 2);
  expect(image.colors, 'distinct colors').toBeGreaterThan(2);

  // Pagination changes the interactive preview only. Every pixel of the file stays the same.
  await showAllRows(page);
  const allRows = await bytesOf(await exportAs(page, 'png'));
  expect(paged.equals(allRows), 'PNG matches the unpaginated table').toBe(true);
}

test('a table exports all pages as a PNG twice the preview width', async ({ page }) => {
  const widths = page.viewportSize()!.width < LG ? [null] : DESKTOP_PRESETS;
  for (const px of widths) await expectAllRowsAtTwiceWidth(page, px);
});
