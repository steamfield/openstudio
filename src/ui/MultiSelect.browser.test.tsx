/** MultiSelect acceptance through ValuesPicker; the specimen has no MultiSelect section. */
import { expect, test } from 'vitest';
import { goToTab, importData } from '../test/data-step';
import { renderStudio } from '../test/studio';
import { preview, type Studio } from '../test/visualize-step';

const companies = ['Apple', 'Microsoft', 'Alphabet', 'Amazon', 'Meta'];
const wide =
  'year,Apple,Microsoft,Alphabet,Amazon,Meta\n2023-01-01,383,212,307,575,135\n2024-01-01,391,245,350,638,164';

function trigger(studio: Studio) {
  return studio
    .getByRole('tabpanel')
    .getByRole('button', { name: /(^|\s)Values(?:, \d+ columns?)?$/ });
}

async function openValues() {
  const studio = await renderStudio();
  await importData(studio, wide);
  await goToTab(studio, 'Chart type');
  await trigger(studio).click();
  await expect
    .element(studio.getByRole('listbox', { name: 'Values', exact: true }))
    .toHaveAttribute('aria-multiselectable', 'true');
  return studio;
}

async function expectSelection(studio: Studio, selected: readonly string[]) {
  const options = studio.getByRole('listbox', { name: 'Values', exact: true }).getByRole('option');
  await expect.element(options).toHaveLength(companies.length);
  for (const [index, company] of companies.entries()) {
    await expect.element(options.nth(index)).toHaveAccessibleName(company);
    await expect
      .element(options.nth(index))
      .toHaveAttribute('aria-selected', String(selected.includes(company)));
  }
  const lines = preview(studio).getByLabelText(/^(?:.*: line|Line) with \d+ data points$/);
  await expect
    .poll(() =>
      lines
        .elements()
        .map((line) => line.getAttribute('aria-label'))
        .sort(),
    )
    .toEqual(
      selected.length === 1
        ? ['Line with 2 data points']
        : selected.map((name) => `${name}: line with 2 data points`).sort(),
    );
}

test('keyboard toggling checks and unchecks the focused option without replacing the other selections', async () => {
  const studio = await openValues();
  const list = studio.getByRole('listbox', { name: 'Values', exact: true });
  (await list.getByRole('option', { name: 'Apple', exact: true }).findElement()).focus();
  await studio.userEvent.keyboard('{ArrowDown} ');
  await expectSelection(studio, ['Apple', 'Microsoft']);
  await studio.userEvent.keyboard(' ');
  await expectSelection(studio, ['Apple']);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(list).not.toBeInTheDocument();
  await expect.element(trigger(studio)).toHaveFocus();
  await expect.element(trigger(studio)).toHaveTextContent('Apple');
});

test('the selected count in the trigger reads "Apple, Microsoft and 3 more" and updates when a choice is removed', async () => {
  const studio = await openValues();
  const list = studio.getByRole('listbox', { name: 'Values', exact: true });
  for (const company of companies.slice(1))
    await list.getByRole('option', { name: company, exact: true }).click();
  await expectSelection(studio, companies);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(trigger(studio)).toHaveTextContent('Apple, Microsoft and 3 more');
  await trigger(studio).click();
  await list.getByRole('option', { name: 'Meta', exact: true }).click();
  await expectSelection(studio, companies.slice(0, 4));
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(trigger(studio)).toHaveTextContent('Apple, Microsoft and 2 more');
});

test('onChange supplies the full set each time, including a nonadjacent addition and a middle removal', async () => {
  const studio = await openValues();
  const list = studio.getByRole('listbox', { name: 'Values', exact: true });
  await list.getByRole('option', { name: 'Microsoft', exact: true }).click();
  await expectSelection(studio, ['Apple', 'Microsoft']);
  await list.getByRole('option', { name: 'Meta', exact: true }).click();
  await expectSelection(studio, ['Apple', 'Microsoft', 'Meta']);
  await list.getByRole('option', { name: 'Microsoft', exact: true }).click();
  await expectSelection(studio, ['Apple', 'Meta']);
  await list.getByRole('option', { name: 'Meta', exact: true }).click();
  await expectSelection(studio, ['Apple']);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(trigger(studio)).toHaveTextContent('Apple');
});
