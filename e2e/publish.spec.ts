import { expect, test } from '@playwright/test';
import { chooseSample } from './support/data';
import { textOf } from './support/fixtures';
import { checkContext, checkItems, exportAs, failedCheckCount } from './support/publish';
import { setSheet } from './support/sheet';
import { goToStep, openEditor } from './support/shell';

// No sample yields a check with a fix at any preview width, so "Preview fix" has no e2e test.

test.beforeEach(async ({ page }) => {
  await openEditor(page);
});

test("publish: a table's checks show the uncheckable notice and 0 open", async ({ page }) => {
  await chooseSample(page, 'The details matter');
  expect(await failedCheckCount(page)).toBe(0);
  await expect(checkItems(page)).toHaveCount(1);
  await expect(checkItems(page).first()).toContainText('Geometry review currently covers');
  await expect(checkContext(checkItems(page).first())).toHaveText(
    /^Needs context · default · At \d+ px$/,
  );
});

test('publish: export formats follow the document type and CSV downloads', async ({ page }) => {
  await goToStep(page, 'Publish');
  await setSheet(page, true);
  const formats = page
    .getByRole('radiogroup', { name: 'Export format', exact: true })
    .getByRole('radio');
  await expect(formats).toHaveCount(3);
  await chooseSample(page, 'The details matter');
  await goToStep(page, 'Publish');
  await expect(formats).toHaveCount(1);
  const csv = await textOf(await exportAs(page, 'csv'));
  expect(csv.split('\n')[0]).toContain('ticker');
});
