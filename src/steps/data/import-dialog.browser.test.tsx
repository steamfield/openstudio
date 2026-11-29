/** Importing a separate chart on the Data step, including refused writes. */

import { expect, test } from 'vitest';
import { choose, openImport } from '../../test/data-step';
import { SAMPLE_TITLE } from '../../test/document-menu';
import { failChartWrites, holdChartWrites, restoreChartWrites } from '../../test/storage';
import { renderStudio } from '../../test/studio';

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

test('Start a new chart reads a pasted CSV whose first heading has a brace as a table', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const dialog = await openImport(studio);
  await dialog
    .getByRole('textbox', { name: 'Or paste data', exact: true })
    .fill('{group},value\nJapan,84.7');
  await choose(studio, 'Import action', 'Start a new chart', dialog);
  await dialog.getByRole('button', { name: 'Preview your data', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('textbox', { name: '{group}, row 1', exact: true }))
    .toHaveValue('Japan');
  await expect
    .element(studio.getByRole('textbox', { name: 'value, row 1', exact: true }))
    .toHaveValue('84.7');
});

test('an import keeps its dialog open and input locked until the write completes', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const dialog = await openImport(studio);
  const paste = dialog.getByRole('textbox', { name: 'Or paste data', exact: true });
  const submit = dialog.getByRole('button', { name: 'Preview your data', exact: true });
  await paste.fill('country,value\nJapan,84.7');

  const release = await holdChartWrites();
  try {
    await submit.click();
    await expect.element(submit, { timeout: 3000 }).toBeDisabled();
    await studio.userEvent.keyboard('{Escape}');
    await expect.element(dialog, { timeout: 3000 }).toBeVisible();
    await expect.element(paste, { timeout: 3000 }).toBeDisabled();
  } finally {
    await release();
  }

  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('textbox', { name: 'country, row 1', exact: true }))
    .toHaveValue('Japan');
});

test('a refused chart import keeps the pasted data and shows the reason for retry', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const dialog = await openImport(studio);
  const paste = dialog.getByRole('textbox', { name: 'Or paste data', exact: true });
  const submit = dialog.getByRole('button', { name: 'Preview your data', exact: true });
  const source = 'country,value\nJapan,84.7\nBrazil,75.8';
  await paste.fill(source);
  failChartWrites();
  await submit.click();

  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent(
      'This browser could not create the chart. This browser is out of space. Download a project or delete charts to free space.',
    );
  await expect
    .element(studio.getByRole('region', { name: 'Notification' }))
    .not.toBeInTheDocument();
  await expect.element(paste).toHaveValue(source);

  await dialog.getByRole('button', { name: 'Close Start with your data', exact: true }).click();
  await openImport(studio);
  await expect.element(paste).toHaveValue(source);
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent(
      'This browser could not create the chart. This browser is out of space. Download a project or delete charts to free space.',
    );

  restoreChartWrites();
  await submit.click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('textbox', { name: 'country, row 2', exact: true }))
    .toHaveValue('Brazil');
});
