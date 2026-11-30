/** Empty selections and refused Values edits through the real app. */
import { expect, test } from 'vitest';
import { goToTab, importData } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import { readDocument } from '../../../test/visualize-step';

test('MultiSelect summarizes two, one and no choices and toggles with the keyboard', async () => {
  const studio = await renderStudio({ hash: '#/specimen' });
  const section = studio.getByRole('region', { name: 'MultiSelect', exact: true });
  const trigger = section.getByRole('button', { name: /Values$/ });
  await expect.element(trigger).toHaveTextContent('Apple, Microsoft and 1 more');
  await trigger.click();
  const list = studio.getByRole('listbox', { name: 'Values', exact: true });
  await expect.element(list.getByRole('option')).toHaveLength(5);
  await list.getByRole('option', { name: 'Alphabet', exact: true }).click();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(trigger).toHaveFocus();
  await expect.element(trigger).toHaveTextContent('Apple, Microsoft');
  await trigger.click();
  (await list.getByRole('option', { name: 'Microsoft', exact: true }).findElement()).focus();
  await studio.userEvent.keyboard(' {Escape}');
  await expect.element(trigger).toHaveTextContent('Apple');
  await trigger.click();
  await list.getByRole('option', { name: 'Apple', exact: true }).click();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(trigger).toHaveTextContent('None');
  await expect
    .element(section.getByRole('status', { name: 'Values value', exact: true }))
    .toHaveTextContent('none');
});

test('unticking the last Values column reports the refusal and keeps the chart and checked state', async () => {
  const studio = await renderStudio();
  await importData(studio, 'year,Apple,Microsoft\n2023-01-01,383,212\n2024-01-01,391,245');
  await goToTab(studio, 'Chart type');
  const before = await readDocument(studio);
  await studio
    .getByRole('tabpanel')
    .getByRole('button', { name: /Values$/ })
    .click();
  const apple = studio
    .getByRole('listbox', { name: 'Values', exact: true })
    .getByRole('option', { name: 'Apple', exact: true });
  await expect.element(apple).toHaveAttribute('aria-selected', 'true');
  await apple.click();
  await expect.element(apple).toHaveAttribute('aria-selected', 'true');
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(studio.getByRole('tabpanel').getByRole('alert'))
    .toHaveTextContent('Line charts need Values.');
  expect(await readDocument(studio)).toEqual(before);
});
