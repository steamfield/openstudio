import { expect, test } from 'vitest';
import { SAMPLE_TITLE } from '../../editor/document-menu.browser';
import { renderStudio } from '../../test/studio';
import { choose, openImport } from './data.browser';

test('Start a new chart imports both rows into a new chart and keeps the original', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const original = location.hash;
  const dialog = await openImport(studio);
  await dialog
    .getByRole('textbox', { name: 'Or paste data', exact: true })
    .fill('country,value\nJapan,84.7\nBrazil,75.8');
  await choose(studio, 'Import action', 'Start a new chart', dialog);
  await dialog.getByRole('button', { name: 'Preview your data', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  for (const [index, [country, value]] of Object.entries([
    ['Japan', '84.7'],
    ['Brazil', '75.8'],
  ])) {
    const row = Number(index) + 1;
    await expect
      .element(studio.getByRole('textbox', { name: `country, row ${row}`, exact: true }))
      .toHaveValue(country);
    await expect
      .element(studio.getByRole('textbox', { name: `value, row ${row}`, exact: true }))
      .toHaveValue(value);
  }
  expect(location.hash.split('/')[2]).not.toBe(original.split('/')[2]);

  location.hash = original;
  await expect
    .element(studio.getByRole('button', { name: `${SAMPLE_TITLE}, document menu` }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'revenue, row 1', exact: true }))
    .toHaveValue('280');
});
