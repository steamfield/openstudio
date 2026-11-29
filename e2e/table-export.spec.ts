import { expect, test } from '@playwright/test';
import { chooseSample } from './support/data';
import { bytesOf, throttle } from './support/fixtures';
import { exportAs } from './support/publish';
import { notice, openEditor, setPreviewWidth } from './support/shell';
import { decodePng, previewWidth, showAllRows } from './support/table-export';

// Boundary: a real file download, decoded by the browser's own image decoder.

test.beforeEach(async ({ page }, info) => {
  await throttle(page, info);
  await openEditor(page);
});

for (const [preset, px] of [
  ['Phone', 320],
  ['Desktop', 1280],
] as const) {
  test(`at the ${preset} preview a table exports its first page as a PNG twice the preview width`, async ({
    page,
  }, info) => {
    // The width controls exist from `lg` up only. The phone project keeps its own viewport width for both cases.
    const onPhone = info.project.name === 'studio-phone';
    await chooseSample(page, 'The details matter');
    if (!onPhone) await setPreviewWidth(page, px);
    const width = await previewWidth(page);

    const firstPage = await decodePng(page, await bytesOf(await exportAs(page, 'png')));
    await expect(notice(page).getByText('Your PNG export is ready.', { exact: true })).toBeVisible();
    expect(firstPage.width, 'PNG width').toBe(width * 2);
    expect(firstPage.colors, 'distinct colors').toBeGreaterThan(2);

    // Near miss for "first page": the same table with every row on one page draws taller.
    await showAllRows(page);
    const allRows = await decodePng(page, await bytesOf(await exportAs(page, 'png')));
    expect(allRows.width, 'All rows PNG width').toBe(width * 2);
    expect(firstPage.height, 'first page height against All rows').toBeLessThan(allRows.height);
  });
}
