/** Sorting rewrites the document and the complete accessible order list together. */

import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, test } from 'vitest';
import { expectUndo, pressChoice, readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { chooseSample, type Studio, sectionHead } from '../../../test/visualize-step';

const dataOrder = [
  'India',
  'China',
  'United States',
  'Indonesia',
  'Pakistan',
  'Nigeria',
  'Brazil',
  'Bangladesh',
  'Russia',
  'Ethiopia',
];
const nameOrder = [
  'Bangladesh',
  'Brazil',
  'China',
  'Ethiopia',
  'India',
  'Indonesia',
  'Nigeria',
  'Pakistan',
  'Russia',
  'United States',
];

async function expectRows(studio: Studio, names: string[], label = 'Bar order, top first') {
  const rows = studio.getByRole('grid', { name: label, exact: true }).getByRole('row');
  await expect.element(rows).toHaveLength(names.length);
  for (const [index, name] of names.entries())
    await expect.element(rows.nth(index)).toHaveAccessibleName(name);
}
async function expectSort(
  studio: Studio,
  sort: string | string[] | null,
  meta: string,
  label: string,
  rows: string[],
) {
  expect((await readChartDocument(studio)).encoding.y?.sort).toEqual(sort);
  await expectUndo(studio, label);
  await expect.element(sectionHead(studio, `Sorting ${meta}`)).toBeVisible();
  await expectRows(studio, rows);
}
test('Name, Value and Reverse each rewrite the full order', async () => {
  // One chain on purpose: each Reverse acts on the sort before it, and each switch checks that
  // the reversed state the step before left is cleared (Value reversed to Name, Name reversed to Data).
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  await expect.element(sectionHead(studio, 'Sorting Data order')).toBeVisible();
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Bar order', exact: true })
        .getByRole('radio', { name: 'Data', exact: true }),
    )
    .toBeChecked();
  await expectRows(studio, dataOrder);
  const reverse = studio.getByRole('checkbox', { name: 'Reverse the order', exact: true });
  await expect.element(reverse).not.toBeInTheDocument();
  await pressChoice(studio, 'Bar order', 'Name');
  await expectSort(studio, 'ascending', 'Name, A to Z', 'Sort the bars by name, A to Z', nameOrder);
  await expect.element(reverse).not.toBeChecked();
  await pressChoice(studio, 'Bar order', 'Value');
  await expectSort(
    studio,
    '-x',
    'Value, descending',
    'Sort the bars by value, largest first',
    dataOrder,
  );
  await expect.element(reverse).not.toBeChecked();
  await studio
    .getByRole('group', { name: 'Sorting Value, descending', exact: true })
    .getByText('Reverse the order', { exact: true })
    .click();
  await expect.element(reverse).toBeChecked();
  await expectSort(
    studio,
    'x',
    'Value, ascending',
    'Sort the bars by value, smallest first',
    [...dataOrder].reverse(),
  );
  await pressChoice(studio, 'Bar order', 'Name');
  await expect.element(reverse).not.toBeChecked();
  await studio
    .getByRole('group', { name: 'Sorting Name, A to Z', exact: true })
    .getByText('Reverse the order', { exact: true })
    .click();
  await expect.element(reverse).toBeChecked();
  await expectSort(
    studio,
    'descending',
    'Name, Z to A',
    'Sort the bars by name, Z to A',
    [...nameOrder].reverse(),
  );
  await pressChoice(studio, 'Bar order', 'Data');
  await expectSort(studio, null, 'Data order', 'Use data order for the bars', dataOrder);
  await expect.element(reverse).not.toBeInTheDocument();
});
test('Keyboard reorder writes a hand-set order', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  await pressChoice(studio, 'Bar order', 'Name');
  await expectRows(studio, nameOrder);
  (await studio.getByRole('button', { name: 'Move China', exact: true }).findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
  // React Aria starts on the gap after the row; two steps reach the preceding row's gap.
  await studio.userEvent.keyboard('{ArrowUp}{ArrowUp}');
  await studio.userEvent.keyboard('{Enter}');
  const order = ['Bangladesh', 'China', 'Brazil', ...nameOrder.slice(3)];
  await expectSort(studio, order, 'By hand', 'Put the bars in a hand-set order', order);
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Bar order', exact: true })
        .getByRole('radio', { name: 'By hand', exact: true }),
    )
    .toBeChecked();
  await expect
    .element(studio.getByRole('checkbox', { name: 'Reverse the order', exact: true }))
    .not.toBeInTheDocument();
});
test('By hand keeps the order on screen', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  await pressChoice(studio, 'Bar order', 'Value');
  await studio
    .getByRole('group', { name: 'Sorting Value, descending', exact: true })
    .getByText('Reverse the order', { exact: true })
    .click();
  const order = [...dataOrder].reverse();
  await expectRows(studio, order);
  await pressChoice(studio, 'Bar order', 'By hand');
  await expectSort(studio, order, 'By hand', 'Put the bars in a hand-set order', order);
});
test('Columns read left first', async () => {
  const studio = await renderStudio({ project: refineProject('column') });
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Column order', exact: true }))
    .toBeVisible();
  await expectRows(studio, ['Acme', 'Beta', 'Core'], 'Column order, left first');
  await pressChoice(studio, 'Column order', 'Value');
  expect((await readChartDocument(studio)).encoding.x?.sort).toBe('-y');
  await expectRows(studio, ['Core', 'Beta', 'Acme'], 'Column order, left first');
  await expectUndo(studio, 'Sort the columns by value, largest first');
});
test('Other types say Category order', async () => {
  const studio = await renderStudio({ project: refineProject('dot') });
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Category order', exact: true }))
    .toBeVisible();
  await expectRows(studio, ['Acme', 'Beta', 'Core'], 'Category order, top first');
  await pressChoice(studio, 'Category order', 'Name');
  await expectUndo(studio, 'Sort the categories by name, A to Z');
});
test('A fixed domain cannot be sorted', async () => {
  const project = authored('bar', (chart) => {
    chart.encoding.y!.scale = { domain: ['Core', 'Acme', 'Beta'] };
  });
  const studio = await renderStudio({ project });
  await expect
    .element(
      studio.getByText(
        'This axis lists its categories in a fixed order, so sorting cannot change it.',
        { exact: true },
      ),
    )
    .toBeVisible();
  const order = studio.getByRole('radiogroup', { name: 'Bar order', exact: true });
  await expect.element(order).toHaveAttribute('aria-disabled', 'true');
  await expect.element(order.getByRole('radio')).toHaveLength(4);
  for (const option of ['Data', 'Value', 'Name', 'By hand'])
    await expect.element(order.getByRole('radio', { name: option, exact: true })).toBeDisabled();
  await expectRows(studio, ['Core', 'Acme', 'Beta']);
  for (const name of ['Core', 'Acme', 'Beta'])
    await expect
      .element(studio.getByRole('button', { name: `Move ${name}`, exact: true }))
      .toBeDisabled();
});
