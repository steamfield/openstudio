import { expect, test } from '@playwright/test';
import { openLibrary } from './support/library';
import { goToStep, openEditor, paper } from './support/shell';

// Boundary: a real reload. The default theme must come back from IndexedDB on a fresh page load,
// not from state the first page load still holds.
test('the default theme set in Layout applies to a chart pasted after a real reload', async ({ page }) => {
  await openEditor(page, '#/visualize/layout');
  const list = page.getByRole('grid', { name: 'Theme', exact: true });
  await page.getByRole('button', { name: 'More for Broadsheet', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Use for new charts', exact: true }).click();
  await expect(list.getByRole('row', { name: 'Broadsheet Default for new charts', exact: true })).toBeVisible();

  await page.reload();
  await openLibrary(page);
  await page.getByRole('link', { name: 'New chart', exact: true }).click();
  await page.getByRole('textbox', { name: 'Or paste data', exact: true }).fill('country,value\nJapan,84.7\nBrazil,75.8');
  await page.getByRole('button', { name: 'Create chart', exact: true }).click();
  await goToStep(page, 'Visualize');
  await page.getByRole('tab', { name: 'Layout', exact: true }).click();

  const rows = page.getByRole('grid', { name: 'Theme', exact: true }).getByRole('row');
  await expect(rows).toHaveText(['Clarity', 'BroadsheetIn use · Default for new charts', 'Wire', 'High contrast']);
  await expect(page.getByRole('row', { name: /^Broadsheet/ })).toHaveAttribute('aria-selected', 'true');
  const title = paper(page).getByText('What does your data show?', { exact: true });
  await expect.poll(() => title.evaluate((el) => getComputedStyle(el).fontFamily)).toContain('Source Serif 4');
});
