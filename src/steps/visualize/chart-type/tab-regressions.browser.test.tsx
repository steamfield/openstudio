/** Column picker filtering and refusals through the real editor. */
import { expect, test } from 'vitest';
import { choose, goToTab, importData, select } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import { readDocument } from '../../../test/visualize-step';

test('Group by offers incompatible columns and refuses one on the tab alert line', async () => {
  const studio = await renderStudio();
  await importData(studio, 'year,company,revenue,profit\n2020,A,10,1\n2021,A,20,2');
  await goToTab(studio, 'Chart type');
  const before = await readDocument(studio);
  await select(studio, 'Group by').click();
  const options = studio.getByRole('listbox').getByRole('option');
  await expect.element(options).toHaveLength(5);
  for (const [index, name] of ['None', 'year', 'company', 'revenue', 'profit'].entries())
    await expect.element(options.nth(index)).toHaveAccessibleName(name);
  await options.nth(4).click();
  const alert = studio.getByRole('alert');
  await expect.element(alert).toHaveLength(1);
  await expect.element(alert).toHaveTextContent('Group by takes text columns. profit is number.');
  expect(await readDocument(studio)).toEqual(before);
  await expect.element(select(studio, 'Group by')).toHaveTextContent('None');
  await choose(studio, 'Group by', 'company');
  await expect.element(alert).not.toBeInTheDocument();
  await expect.element(select(studio, 'Group by')).toHaveTextContent('company');
});

test('range endpoints offer only unused numeric columns and refresh after an edit', async () => {
  const studio = await renderStudio();
  await importData(studio, 'label,low,high,other\nA,1,2,3\nB,4,5,6');
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('grid', { name: 'Bars', exact: true })
    .getByRole('row', { name: 'Range plot', exact: true })
    .click();
  await select(studio, 'End').click();
  let options = studio.getByRole('listbox').getByRole('option');
  await expect.element(options).toHaveLength(2);
  await expect.element(options.nth(0)).toHaveAccessibleName('high');
  await expect.element(options.nth(1)).toHaveAccessibleName('other');
  await options.nth(1).click();
  await expect.element(select(studio, 'End')).toHaveTextContent('other');
  await select(studio, 'Start').click();
  options = studio.getByRole('listbox').getByRole('option');
  await expect.element(options).toHaveLength(2);
  await expect.element(options.nth(0)).toHaveAccessibleName('low');
  await expect.element(options.nth(1)).toHaveAccessibleName('high');
  await studio.userEvent.keyboard('{Escape}');
  expect(await readDocument(studio)).toMatchObject({
    mark: 'range',
    encoding: { x: { field: 'low' }, x2: { field: 'other' }, y: { field: 'label' } },
  });
});
