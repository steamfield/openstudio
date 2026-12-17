import { expect, test } from 'vitest';
import { goToTab, importTable } from '../../../test/data-step';
import { expectUndo } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { chooseSample, preview, readDocument, select } from '../../../test/visualize-step';
import { openColumn } from './open-column.test-support';

const tableSample = 'The details matter';
const mapSample = 'A geographic lens';

test('Let readers search removes the search box when cleared', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  const search = preview(studio).getByRole('searchbox', { name: 'Search table' });
  await expect.element(search).toBeVisible();
  const toggle = studio.getByRole('checkbox', { name: 'Let readers search', exact: true });
  (await toggle.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(search).not.toBeInTheDocument();
});

test('Rows per page limits the table to five data rows', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await select(studio, /Rows per page$/, '5');
  const table = preview(studio).getByRole('grid', { name: /^Table:/ });
  await expect.element(table.getByRole('row')).toHaveLength(6); // One header and five data rows.
});

test('the table can use Cards for its phone layout', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await select(studio, /Phone layout$/, 'Cards');
  expect(await readDocument(studio)).toMatchObject({ type: 'table', mobileLayout: 'cards' });
});

test('Column heading renames the Price column', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await openColumn(studio, 'Price');
  await studio.getByRole('textbox', { name: 'Column heading', exact: true }).fill('Share price');
  await studio.userEvent.tab();
  await expect
    .element(preview(studio).getByRole('columnheader', { name: /^Share price\b/ }))
    .toBeVisible();
});

test('Whole numbers rounds the visible Price values', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await openColumn(studio, 'Price');
  await select(studio, /Number format$/, 'Whole numbers');
  const apple = preview(studio).getByRole('row', { name: /AAPL/ });
  await expect.element(apple.getByRole('gridcell', { name: '190', exact: true })).toBeVisible();
  expect(await readDocument(studio)).toMatchObject({
    type: 'table',
    columns: expect.arrayContaining([expect.objectContaining({ key: 'price', format: ',.0f' })]),
  });
});

test('the map join report follows the feature identifier', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, mapSample);
  const report = studio.getByRole('region', { name: 'Join report', exact: true });
  const warning = report.getByText(/matched no geo feature/);
  await expect.element(report.getByText(/^30 data rows · \d+ geographic shapes$/)).toBeVisible();
  await expect.element(warning).not.toBeInTheDocument();
  await studio.getByRole('textbox', { name: 'Feature identifier', exact: true }).fill('name');
  await studio.userEvent.tab();
  await expect.element(warning).toBeVisible();
});

test('enabling reader zoom and pan adds map zoom controls', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, mapSample);
  const toggle = studio.getByRole('checkbox', { name: 'Allow reader zoom & pan', exact: true });
  const zoom = preview(studio).getByRole('button', { name: 'Zoom in', exact: true });
  await expect.element(zoom).not.toBeInTheDocument();
  (await toggle.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(zoom).toBeVisible();
});

test('percentage choices preview the selected column and Undo restores its original values', async () => {
  const studio = await renderStudio();
  await importTable(studio, 'Branch,Ratio,Rate\nEast,,92%\nWest,0.92,88%');
  await goToTab(studio, 'Refine');
  const west = preview(studio).getByRole('row', { name: /West/ });
  const cells = () =>
    west
      .getByRole('gridcell')
      .elements()
      .map((cell) => cell.textContent);
  await expect.poll(cells).toEqual(['West', '0.92', '88.0%']);
  await openColumn(studio, 'Ratio');
  await studio.getByRole('button', { name: /Number format$/ }).click();
  const options = studio.getByRole('listbox').getByRole('option');
  await expect
    .poll(() => options.elements().map((option) => option.textContent))
    .toEqual([
      'Automatic0.92',
      'Whole numbers1',
      'Two decimals0.92',
      'Percent (fraction times 100)92.0%',
      'Percentage values (0–100)0.9%',
      'US dollars$1',
      'Compact920m',
    ]);
  await studio.getByRole('option', { name: 'Percent (fraction times 100)', exact: true }).click();
  await expectUndo(studio, 'Set the Ratio column format to “.1%”');
  await expect.poll(cells).toEqual(['West', '92.0%', '88.0%']);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(cells).toEqual(['West', '0.92', '88.0%']);
});
